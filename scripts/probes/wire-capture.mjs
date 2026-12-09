#!/usr/bin/env node
// Hand-run, not in CI: what the real engine sends, read off the wire. A stand-in OTLP/HTTP receiver
// on a loopback port takes Claude Code's export and skyggn's records straight from a real claude
// (a fake model behind it, a throwaway config with a made-up signed-in account), decodes every
// request whole, and writes them to <out>/requests.jsonl and every attribute key it saw, with an
// example of each, to <out>/keys.json.
//   node scripts/probes/wire-capture.mjs <out> [port] [--no-account-uuid] [--oauth]
// SKYGGN_CLAUDE picks the build, as for the checks. --no-account-uuid adds
// OTEL_METRICS_INCLUDE_ACCOUNT_UUID=false to the session's settings. --oauth signs claude in with
// a made-up token instead of a fake key, as a person signed in to claude.ai is: the export then
// names the account. Every run goes in a network namespace of its own with loopback alone (unshare,
// no root needed), so nothing it starts can reach past this machine. Costs no tokens.
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

import { WORKER, asked } from '../lib/agents.mjs'
import { bashInBackground, sse } from '../lib/fake-model.mjs'
import { reportOf, settingsFor } from '../lib/grafana-check.mjs'
import { attributeRows, decode, signalOf } from '../lib/otlp.mjs'
import { CLAUDE, startSession, wait } from '../lib/session.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const out = args.find(a => !a.startsWith('--') && !/^\d+$/.test(a))
const port = Number(args.find(a => /^\d+$/.test(a)) ?? 39201)
const noUuid = args.includes('--no-account-uuid')
const oauth = args.includes('--oauth')
if (!out) {
  console.error('node scripts/probes/wire-capture.mjs <out> [port] [--no-account-uuid] [--oauth]')
  process.exit(2)
}
// into a namespace with loopback alone, as this same user, then the same command again in it
if (!process.env.SKYGGN_WIRE_NS) {
  const me = `${process.getuid()}`
  const inner = `ip link set lo up && exec unshare -U --map-user=${me} --map-group=${process.getgid()} env SKYGGN_WIRE_NS=1 "$0" "$@"`
  const r = spawnSync('unshare', ['-rn', 'sh', '-c', inner, process.execPath, fileURLToPath(import.meta.url), ...args], { stdio: 'inherit' })
  process.exit(r.status ?? 1)
}
const outside = Object.entries(networkInterfaces()).filter(([name]) => name !== 'lo')
if (outside.length) {
  console.error(`not alone on loopback: ${outside.map(([n]) => n).join(', ')}`)
  process.exit(2)
}
mkdirSync(out, { recursive: true })

// A made-up account, so the export names one as it names a signed-in person.
const ACCOUNT = {
  accountUuid: '0a0a0a0a-1111-4222-8333-0000000000a1',
  emailAddress: 'wire-check@example.invalid',
  organizationUuid: '0b0b0b0b-1111-4222-8333-0000000000b2',
  organizationName: 'Wire Check Org',
  displayName: 'Wire Check',
}
const MARK = 'WIREMARK'

// --- the stand-in receiver ---
const rows = []
let requests = 0
const server = createServer((req, res) => {
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    const signal = signalOf(req.url)
    let body = Buffer.concat(chunks)
    try {
      if (/gzip/i.test(req.headers['content-encoding'] ?? '')) body = gunzipSync(body)
      const json = /json/i.test(req.headers['content-type'] ?? '')
      if (signal) {
        const decoded = decode(signal, body, json)
        requests++
        appendFileSync(join(out, 'requests.jsonl'), `${JSON.stringify({ at: Date.now(), signal, json, encoding: req.headers['content-encoding'] ?? '', type: req.headers['content-type'] ?? '', decoded })}\n`)
        rows.push(...attributeRows(signal, decoded))
      }
    } catch (err) {
      appendFileSync(join(out, 'errors.txt'), `${req.url} ${err.message}\n`)
    }
    const json = /json/i.test(req.headers['content-type'] ?? '')
    res.writeHead(200, { 'content-type': json ? 'application/json' : 'application/x-protobuf' }).end(json ? '{}' : '')
  })
})
await new Promise((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', done))

// --- the fake model ---
const STEPS = {
  bash: { type: 'tool_use', id: 'toolu_w_bash', name: 'Bash', input: { command: 'echo wire-bash', description: `${MARK} bash` } },
  broken: { type: 'tool_use', id: 'toolu_w_broken', name: 'Bash', input: { command: 'ls /nonexistent-wire-folder', description: `${MARK} broken` } },
  agent: { type: 'tool_use', id: 'toolu_w_agent', name: 'Agent', input: { description: `${MARK} worker`, prompt: `${WORKER} work`, subagent_type: 'general-purpose', run_in_background: true } },
  workflow: {
    type: 'tool_use', id: 'toolu_w_wf', name: 'Workflow', input: {
      script: [
        `export const meta = { name: '${MARK}-flow', description: 'Two fake workers' }`,
        `await parallel([() => agent('${WORKER} one ${MARK} read the notes'), () => agent('${WORKER} two read the notes', { label: '${MARK} labeled' })])`,
      ].join('\n'),
    },
  },
  shell: bashInBackground('toolu_w_shell', 'sleep 1; echo wire-shell', `${MARK} shell`),
  fail: { type: 'tool_use', id: 'toolu_w_fail', name: 'Agent', input: { description: `${MARK} failing`, prompt: `${WORKER} fail`, subagent_type: 'general-purpose', run_in_background: true } },
  retry: { type: 'tool_use', id: 'toolu_w_retry', name: 'Bash', input: { command: 'echo wire-retry', description: `${MARK} retry` } },
}
const state = { current: '', launched: {}, answered: {}, reported: {}, failedAsked: 0, overloaded: false, shellEnded: false, tries: {} }
function answer(req, body, res) {
  if (!req.url.startsWith('/v1/messages') || req.url.includes('count_tokens')) return res.writeHead(503).end('{}')
  const parsed = JSON.parse(body)
  const text = JSON.stringify(parsed.messages ?? [])
  if (JSON.stringify(parsed.system ?? '').includes('cc_is_subagent=true')) {
    if (JSON.stringify(parsed.messages?.at(-1) ?? '').includes('Describe your most recent action')) return sse(res, [{ type: 'text', text: 'working' }], 'end_turn')
    const { who, answers } = asked(parsed.messages, state.tries)
    if (who === 'fail') {
      state.failedAsked++
      return res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: `wire probe ${MARK}: this agent fails` } }))
    }
    if (answers === 0) return sse(res, [{ type: 'tool_use', id: `toolu_w_${who}_bash`, name: 'Bash', input: { command: `echo ${who}`, description: `${who} bash` } }], 'tool_use')
    state.reported[who] = true
    return sse(res, [{ type: 'text', text: reportOf(who) }], 'end_turn')
  }
  if (!(parsed.tools ?? []).some(t => t.name === 'Bash')) return sse(res, [{ type: 'text', text: 'ok' }], 'end_turn')
  for (const block of (parsed.messages ?? []).flatMap(m => (Array.isArray(m.content) ? m.content : []))) if (block.type === 'tool_result') state.answered[block.tool_use_id] = true
  if (new RegExp(`<task-notification>(?:(?!</task-notification>).)*${MARK} shell`).test(text)) state.shellEnded = true
  const step = state.current
  if (step && !state.launched[step] && text.includes(`${MARK} ${step} go`)) {
    // one overload first, so the engine retries the request
    if (step === 'retry' && !state.overloaded) {
      state.overloaded = true
      return res.writeHead(529, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }))
    }
    state.launched[step] = true
    return sse(res, [STEPS[step]], 'tool_use')
  }
  sse(res, [{ type: 'text', text: 'ok' }], 'end_turn')
}

async function until(test, ms, what) {
  const deadline = Date.now() + ms
  while (!test()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}: ${JSON.stringify(state)}`)
    await wait(300)
  }
}

const settings = settingsFor(port)
if (noUuid) settings.env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID = 'false'
// a hook, so its records are seen
settings.hooks = { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'true' }] }] }
const flags = ['--permission-mode', 'default', '--allowedTools', 'Bash,Agent,Workflow']
const s = await startSession(ROOT, answer, flags, settings, { account: ACCOUNT, ...(oauth ? { oauthToken: 'sk-ant-oat01-wirecheck-made-up-0000000000000000' } : {}) })
let failed = ''
try {
  const run = async (step, done, ms) => {
    state.current = step
    await s.type(`${MARK} ${step} go`)
    await until(done, ms, `the ${step} step`)
  }
  await run('bash', () => state.answered[STEPS.bash.id], 30000)
  await run('broken', () => state.answered[STEPS.broken.id], 30000)
  await run('agent', () => state.reported.work, 60000)
  await run('workflow', () => state.reported.one && state.reported.two, 60000)
  await run('shell', () => state.shellEnded, 30000)
  await run('fail', () => state.failedAsked >= 1 && state.answered[STEPS.fail.id], 60000)
  await run('retry', () => state.answered[STEPS.retry.id], 60000)
  // skyggn's poller and the engine's exporters send within seconds; then /exit flushes the rest
  await wait(8000)
  await s.type('/exit')
  await s.until(screen => /Pane is dead/.test(screen), 20000, 'claude to exit').catch(() => {})
  await wait(3000)
} catch (err) {
  failed = err.message
  writeFileSync(join(out, 'screen.txt'), `${err.message}\n\n${s.capture()}`)
}
s.close()
server.close()

// every key, by signal, service, where and record kind, with how often and one example
const keys = {}
for (const r of rows) {
  const id = `${r.signal}\t${r.service}\t${r.where}\t${r.key}`
  const k = keys[id] ??= { signal: r.signal, service: r.service, where: r.where, key: r.key, count: 0, records: new Set(), examples: new Set() }
  k.count++
  if (r.record) k.records.add(r.record)
  if (k.examples.size < 4) k.examples.add(typeof r.value === 'string' ? r.value : JSON.stringify(r.value))
}
const list = Object.values(keys).map(k => ({ ...k, records: [...k.records].sort(), examples: [...k.examples] }))
  .sort((a, b) => `${a.signal}${a.service}${a.where}${a.key}`.localeCompare(`${b.signal}${b.service}${b.where}${b.key}`))
writeFileSync(join(out, 'keys.json'), JSON.stringify({ claude: CLAUDE, noUuid, oauth, requests, failed, keys: list }, null, 2))
console.log(`${failed ? `failed: ${failed}` : 'done'}: ${requests} requests, ${list.length} keys, in ${out}`)
process.exit(failed ? 1 : 0)
