#!/usr/bin/env node
// Proves the Grafana stack end to end on the real engine with no real model. It starts a stack of
// its own (offset 12000 unless SKYGGN_GRAFANA_OFFSET says otherwise, a throwaway data folder), and
// a real claude whose throwaway settings hold what `on --reports` writes, pointed at that stack.
// First Grafana must hold every file of grafana/dashboards as provisioned from that file by the
// provider skyggn, asked through its v2 API, with the file's annotations and its spec key for key.
// A scripted fake model runs a Bash call, a subagent, a workflow of two agents, a `cd` into one of
// the repo's folders, then has the mod loaded again by a change of an option, and runs a
// background shell and an agent that fails. The workflow's agents are asked a marked word, and one has no label,
// so Claude Code names it by its prompt. Then Grafana's own API must show skyggn's records of
// each, the subagent's carrying its report whole as `found`, the unlabeled agent named by its
// type and the marked word in none of them, the engine's
// records, counters and traces of the same session joined to them by id, every skyggn record under
// the project the session was opened in, the reload's own too, each record carrying the session's
// pick and start, the session's point in Prometheus under that pick, the session dashboard's
// picker offering the session by it, and still offering it, its Sessions row still naming its project and true start,
// over a range that begins after its own record, and every panel of every dashboard answering, each
// target with its data source, machine, session, run and sample filled (one left unfilled fails),
// each target a panel needs with rows of its own, and the run timeline, Run empty, drawing the
// subagent, which no workflow started;
// what the stores would carry a machine's label under and the cost counter's resets are reported as
// seen, once the series and records they are read off are shown to be there; and
// no label, field or tag that is identity (user.*, organization.*, enduser.*, in any case, and names
// such as user_email, as each store names them) in any store, though Claude Code always sends its
// user.id and a hand-made tick sends it in those spellings and in a link and an exemplar, two
// counters that differ only by it are one series in Prometheus, the two added together and rising, while
// Claude Code's user_prompt_length is still in Tempo. SKYGGN_GRAFANA_CHECK_IDENTITY=keep runs the
// stack with --identity keep and asks the opposite: each store holds some. SKYGGN_GRAFANA_CHECK_ACCOUNT=1
// signs claude in with a made-up account, so its email, account and organization are sent too; it
// runs only where loopback is the one network there is (a namespace of its own), since a sign-in
// may be checked. A web page of another site gets none of skyggn's records from Loki's live tail, on
// Loki's port or through Grafana's data source proxy, and no Access-Control-Allow-Origin from any
// HTTP port of the stack; Grafana redirects a request under another host name, and Grafana Live
// refuses that site's socket. Two made-up machines' figures, put into Prometheus under their labels as a
// remote holds them, fill the overview's machine panels each alone at its own pick and side by side
// at All. The stack is stopped and its data deleted whatever happens. It never downloads:
// without the binaries in the cache it shows as skipped. Costs no tokens.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { arch, hostname, networkInterfaces, platform, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { verdict } from './lib/background.mjs'
import { WORKER, asked } from './lib/agents.mjs'
import { bashInBackground, sse } from './lib/fake-model.mjs'
import { loadBoard, loadBoards } from './lib/dashboard-files.mjs'
import { ASKED, ASKS_AT_ONCE, FOREIGN, LOCAL_UIDS, MACHINE_PANELS, MACHINE_PICKS, MOVED_TO, MUST_HAVE_DATA, NAMES, POLL_MS, TIMELINE, TWO_MACHINES, askDashboard, configDirOf, dashboardPath, costCounterSeen, factsMissing, identityWrong, inOrder, lokiNames, machineLabelSeen, machinePanelsWrong, machineTargets, machineWrong, machinesWrong, newest, offeredBy, originAsks, originWrong, pickMissing, pickerOf, pickerRequest, plainWorkerMissing, pointWrong, proofClock, promNames, provisionedWrong, reloadSettings, reloadWrong, reportOf, recordsOf, rowsOf, seriesOf, sessionsRow, settingsFor, skyggnMissing, stackEnvOf, tempoNames, timed, tookSaid, twoMachinesBody, unfilled, workflowScript } from './lib/grafana-check.mjs'
import { identityTick, pairWrong } from './lib/grafana-alloy-check.mjs'
import { PORTS, VERSIONS, config, familyMatcher, identityIn, readContract } from './lib/grafana.mjs'
import { startSession, toolsMissing, wait } from './lib/session.mjs'

const began = Date.now()
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, '.ci')
const FLAGS = ['--permission-mode', 'default', '--allowedTools', 'Bash,Agent,Workflow', '--debug-file', join(OUT, 'grafana.debug.log')]
mkdirSync(OUT, { recursive: true })

// The stack's own environment: the person's per-port variables would point it at their own
// stack's ports, so only the cache, the config file and the settings file are taken from them.
const stackEnv = stackEnvOf(process.env, config(process.env).cache)
// what the stores get of identity, and whether claude is signed in with a made-up account
const IDENTITY = process.env.SKYGGN_GRAFANA_CHECK_IDENTITY === 'keep' ? 'keep' : 'drop'
const ACCOUNT = process.env.SKYGGN_GRAFANA_CHECK_ACCOUNT === '1'
// a config file of its own, so the person's choices (identity kept, say) neither change the check
// nor are changed by it
const confDir = mkdtempSync(join(tmpdir(), 'skyggn-grafana-check-config-'))
stackEnv.SKYGGN_GRAFANA_CONFIG = join(confDir, 'grafana.json')
writeFileSync(stackEnv.SKYGGN_GRAFANA_CONFIG, IDENTITY === 'keep' ? '{ "identity": "keep" }\n' : '{}\n')
const cfg = config(stackEnv)
const GRAFANA = `http://127.0.0.1:${cfg.ports.grafana}`
let data = ''

function stackDown() {
  // with no stack started, as at a skip, the config folder is all there is to take away
  if (!data) return rmSync(confDir, { recursive: true, force: true })
  const run = join(data, 'run')
  if (existsSync(run) && result?.status === 'failed') {
    for (const log of readdirSync(run).filter(f => f.endsWith('.log'))) copyFileSync(join(run, log), join(OUT, `grafana.${log}`))
  }
  // in a process group of its own, so a stop sent to this check's group never cuts the tear-down short
  spawnSync('node', [join(ROOT, 'scripts/grafana.mjs'), 'reset', '--yes'], { env: { ...stackEnv, SKYGGN_GRAFANA_DATA: data }, encoding: 'utf8', timeout: 60000, detached: true })
  rmSync(data, { recursive: true, force: true })
  rmSync(confDir, { recursive: true, force: true })
  data = ''
}

// what each proof found, by its name, with the ms it took since the proof before it
const proofs = {}
const clock = proofClock(proofs, began)
let result
let live
function finish(r) {
  result = r
  try {
    live?.close()
  } catch {}
  live = undefined
  stackDown()
  // the proofs' ms and afterMs, the time since the last proof, add up to the run that seconds rounds
  r = timed(r, { began, done: Date.now(), clock })
  writeFileSync(join(OUT, 'grafana.json'), JSON.stringify(r, null, 2))
  console.log(`grafana check: ${r.status}${r.why ? `: ${r.why}` : ''} (${r.seconds} s)`)
  process.exit(r.status === 'failed' ? 1 : 0)
}

process.on('uncaughtException', err => finish({ status: 'failed', why: `the check itself broke: ${String(err?.message ?? err)}` }))
// a stop of every kind tears the stack down: a Ctrl-C, and the TERM or HUP a run in lanes or a closed
// terminal sends
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => finish({ status: 'failed', why: 'interrupted' }))

const missing = toolsMissing()
if (missing) finish({ status: 'skipped', why: missing })
if (platform() !== 'linux' || arch() !== 'x64') finish({ status: 'skipped', why: `the stack runs on linux x64 only, not ${platform()} ${arch()}` })
const absent = VERSIONS.filter(v => !existsSync(join(cfg.cache, v.id, v.bin)))
if (absent.length) finish({ status: 'skipped', why: `${absent.map(v => v.id).join(', ')} not in ${cfg.cache}: node scripts/grafana.mjs up fetches them` })
if (ACCOUNT && Object.keys(networkInterfaces()).some(n => n !== 'lo')) finish({ status: 'failed', why: 'SKYGGN_GRAFANA_CHECK_ACCOUNT signs claude in with a made-up account: run it where loopback is the only network (unshare -rn), never beside one that leaves the machine' })

// --- the fake model ---

// Each step is a prompt `<MARK> <step> go`; the main loop answers it with that step's call.
const MARK = 'SKYGGN-GRAFANA'
const STEPS = {
  bash: { type: 'tool_use', id: 'toolu_g_bash', name: 'Bash', input: { command: 'echo grafana-bash', description: 'grafana bash' } },
  agent: { type: 'tool_use', id: 'toolu_g_agent', name: 'Agent', input: { description: NAMES.agent, prompt: `${WORKER} work`, subagent_type: 'general-purpose', run_in_background: true } },
  workflow: { type: 'tool_use', id: 'toolu_g_wf', name: 'Workflow', input: { script: workflowScript() } },
  move: { type: 'tool_use', id: 'toolu_g_move', name: 'Bash', input: { command: `cd ${MOVED_TO} && pwd`, description: 'grafana move' } },
  shell: bashInBackground('toolu_g_shell', 'sleep 2; echo grafana-shell', NAMES.shell),
  fail: { type: 'tool_use', id: 'toolu_g_fail', name: 'Agent', input: { description: NAMES.failing, prompt: `${WORKER} fail`, subagent_type: 'general-purpose', run_in_background: true } },
}
const state = { current: '', launched: {}, answered: {}, reported: {}, failedAsked: 0, shellEnded: false, tries: {}, movedTo: '' }
function answer(req, body, res) {
  if (!req.url.startsWith('/v1/messages') || req.url.includes('count_tokens')) {
    res.writeHead(503).end('{}')
    return
  }
  const parsed = JSON.parse(body)
  const text = JSON.stringify(parsed.messages ?? [])
  if (JSON.stringify(parsed.system ?? '').includes('cc_is_subagent=true')) {
    if (JSON.stringify(parsed.messages?.at(-1) ?? '').includes('Describe your most recent action')) return sse(res, [{ type: 'text', text: 'working' }], 'end_turn')
    const { who, answers } = asked(parsed.messages, state.tries)
    if (who === 'fail') {
      state.failedAsked++
      res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'grafana check: this agent fails' } }))
      return
    }
    if (answers === 0) return sse(res, [{ type: 'tool_use', id: `toolu_g_${who}_bash`, name: 'Bash', input: { command: `echo ${who}`, description: `${who} bash` } }], 'tool_use')
    state.reported[who] = true
    return sse(res, [{ type: 'text', text: reportOf(who) }], 'end_turn')
  }
  if (!(parsed.tools ?? []).some(t => t.name === 'Bash')) return sse(res, [{ type: 'text', text: 'ok' }], 'end_turn')
  // Every answer to a call, wherever it stands: after the reload one more message can follow it.
  for (const block of (parsed.messages ?? []).flatMap(m => (Array.isArray(m.content) ? m.content : []))) {
    if (block.type !== 'tool_result') continue
    state.answered[block.tool_use_id] = true
    // Where the move took the shell.
    if (block.tool_use_id === STEPS.move.id) state.movedTo = JSON.stringify(block.content)
  }
  // The shell's end reaches the main loop as a notification naming it.
  if (new RegExp(`<task-notification>(?:(?!</task-notification>).)*${NAMES.shell}`).test(text)) state.shellEnded = true
  const step = state.current
  if (step && !state.launched[step] && text.includes(`${MARK} ${step} go`)) {
    state.launched[step] = true
    return sse(res, [STEPS[step]], 'tool_use')
  }
  sse(res, [{ type: 'text', text: 'ok' }], 'end_turn')
}

async function until(test, ms, what) {
  const deadline = Date.now() + ms
  while (!(await test())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`)
    await wait(300)
  }
}

// --- Grafana's API ---

async function query(q, from = String(started - 60000), to = String(Date.now() + 60000)) {
  const res = await fetch(`${GRAFANA}/api/ds/query`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ from, to, queries: [{ refId: 'A', intervalMs: 60000, maxDataPoints: 500, ...q }] }),
    signal: AbortSignal.timeout(15000),
  })
  const body = await res.json().catch(() => ({}))
  const r = body.results?.[q.refId ?? 'A']
  return { error: !res.ok ? r?.error || body.message || `HTTP ${res.status}` : r?.error || '', result: r }
}
const loki = (expr, extra = {}) => query({ datasource: { type: 'loki', uid: LOCAL_UIDS.loki }, expr, queryType: 'range', maxLines: 1000, ...extra })
const prom = expr => query({ datasource: { type: 'prometheus', uid: LOCAL_UIDS.prometheus }, expr, instant: true, range: false })
const tempo = traceql => query({ datasource: { type: 'tempo', uid: LOCAL_UIDS.tempo }, queryType: 'traceql', query: traceql, tableType: 'traces', limit: 20 })

// Asks until the answer passes `test`, POLL_MS apart; hands back the last answer either way.
async function asking(ask, test, ms) {
  const deadline = Date.now() + ms
  for (;;) {
    const got = await ask().catch(err => ({ error: String(err.message ?? err) }))
    if (!got.error && test(got)) return got
    if (Date.now() > deadline) return got
    await wait(POLL_MS)
  }
}

// --- the run ---

// each line ends with the time since the proof before it
const prove = (name, status, why) => {
  const ms = clock.record(name, { status, why })
  console.log(`${status.padEnd(7)} ${name}: ${why.split('\n')[0]}${tookSaid(ms)}`)
}
let started = Date.now()

data = mkdtempSync(join(tmpdir(), 'skyggn-grafana-check-'))
const up = spawnSync('node', [join(ROOT, 'scripts/grafana.mjs'), 'up'], { env: { ...stackEnv, SKYGGN_GRAFANA_DATA: data }, encoding: 'utf8', timeout: 180000 })
if (up.status !== 0) finish({ status: 'failed', why: `the stack did not come up: ${(up.stderr || up.stdout || up.error?.message || '').trim().split('\n').at(-1)}` })
console.log(`stack up at offset ${stackEnv.SKYGGN_GRAFANA_OFFSET}: Grafana ${GRAFANA}`)

// Every dashboard file as Grafana provisioned it, asked for by its metadata.name through the v2
// API (dashboardPath), before the session: so it is proven whatever the session's steps come to.
{
  const dir = join(ROOT, 'grafana/dashboards')
  const files = readdirSync(dir).filter(f => f.endsWith('.json')).sort()
  const askFile = async name => {
    const file = JSON.parse(readFileSync(join(dir, name), 'utf8'))
    const answer = await fetch(`${GRAFANA}${dashboardPath(String(file?.metadata?.name ?? ''))}`, { signal: AbortSignal.timeout(15000) })
      .then(async res => ({ status: res.status, body: await res.json().catch(() => null) }), err => ({ error: String(err.message ?? err) }))
    return provisionedWrong(name, file, answer)
  }
  // the provider reads the folder at Grafana's start and every 10 s after
  const got = await asking(async () => ({ error: '', wrong: (await Promise.all(files.map(askFile))).flat() }), g => g.wrong.length === 0, 60000)
  const wrong = got.error ? [`the dashboard files could not be read: ${got.error}`] : got.wrong
  if (!files.length) prove('provisioned', 'failed', 'grafana/dashboards holds no dashboard file')
  else if (wrong.length) prove('provisioned', 'failed', wrong.join('; '))
  else prove('provisioned', 'passed', `Grafana provisioned all ${files.length} dashboard files (${files.join(', ')}), each from its own file by the provider skyggn, and holds each one's annotations and spec key for key as the file has them`)
}

rmSync(join(OUT, 'grafana.debug.log'), { force: true })
started = Date.now()
const settings = settingsFor(cfg.ports.otlpHttp, { identity: IDENTITY })
const account = ACCOUNT ? { account: { accountUuid: '0a0a0a0a-1111-4222-8333-0000000000a1', emailAddress: 'grafana-check@example.invalid', organizationUuid: '0b0b0b0b-1111-4222-8333-0000000000b2' }, oauthToken: 'sk-ant-oat01-grafana-check-made-up-0000000000000000' } : {}
const s = live = await startSession(ROOT, answer, FLAGS, settings, account)
// The session's settings written again with an option changed, which loads the mod again; done once
// the engine raises session.start for it a second time.
let reloadedAt = 0
async function reload() {
  const pid = Number(spawnSync('tmux', ['-L', `skyggn-ci-${process.pid}`, 'display-message', '-p', '-t', 'ci', '#{pane_pid}'], { encoding: 'utf8' }).stdout)
  const config = configDirOf(readFileSync(`/proc/${pid}/environ`, 'utf8'))
  if (!config) throw new Error('the session\'s config folder could not be found')
  const raised = () => (readFileSync(join(OUT, 'grafana.debug.log'), 'utf8').match(/session\.start: raised for skyggn/g) ?? []).length
  const before = raised()
  writeFileSync(join(config, 'settings.json'), JSON.stringify(reloadSettings(settings)))
  await until(() => raised() > before, 15000, 'the mod to load again')
  reloadedAt = Date.now()
}

const run = async (step, done, ms) => {
  state.current = step
  await s.type(`${MARK} ${step} go`)
  await until(done, ms, `the ${step} step: ${JSON.stringify(state)}\n${s.capture()}`)
}
try {
  await run('bash', () => state.answered[STEPS.bash.id], 30000)
  await run('agent', () => state.reported.work, 60000)
  await run('workflow', () => state.reported.one && state.reported.two, 60000)
  // The shell moves, and the mod is loaded again: what it is handed then is the moved folder.
  await run('move', () => state.movedTo.includes(`/${MOVED_TO}`), 30000)
  await reload()
  await run('shell', () => state.shellEnded, 30000)
  await run('fail', () => state.failedAsked >= 1 && state.answered[STEPS.fail.id], 60000)
} catch (err) {
  writeFileSync(join(OUT, 'grafana.screen.txt'), `${err.message}\n\n${s.capture()}`)
  finish({ status: 'failed', why: String(err.message).split('\n')[0] })
}

// skyggn's own records go out from the session's poller, so they are asked for before the
// session ends: an exit drops a send still under way.
const SKYGGN = '{service_name="skyggn"}'
const mine = await asking(() => loki(SKYGGN), got => skyggnMissing(recordsOf(got.result)).length === 0, 60000)
const records = recordsOf(mine.result)
const gaps = mine.error ? [mine.error] : skyggnMissing(records)
if (gaps.length) prove('skyggn records', 'failed', gaps.join('; '))
else {
  const unlabeled = newest(records.filter(r => r.event_name === 'agent' && r.workflow_run_id), 'agent_id').find(a => a.agent_name !== NAMES.labeled)
  prove('skyggn records', 'passed', `skyggn's records reached Loki: "${NAMES.agent}" done with its report as found, "${NAMES.failing}" failed with why, "${NAMES.workflow}" with 2 of 2 agents, its unlabeled agent as "${unlabeled?.agent_name}" and "${NAMES.labeled}" by its label, ${ASKED} in none of ${records.length} records (${records.filter(r => r.found !== undefined).length} carry found), the task "${NAMES.shell}" by its description, one session`)
}
const project = basename(ROOT)
const moved = mine.error ? [mine.error] : reloadWrong(records, project, reloadedAt)
if (moved.length) prove('reload', 'failed', moved.join('; '))
else prove('reload', 'passed', `after a cd into ${MOVED_TO}/ and the mod loaded again, the session's one record still reads "${records.find(r => r.event_name === 'session')?.session_pick}", and all ${records.length} records, ${records.filter(r => r.at > reloadedAt).length} sent after the reload, are under the project ${project}`)

// Every record names its session in full: a record other than the session's own carries its pick
// and its start, so any one of them in a range is enough.
const facts = mine.error ? [mine.error] : factsMissing(records)
if (facts.length) prove('session facts', 'failed', facts.join('; '))
else prove('session facts', 'passed', `all ${records.length - 1} of skyggn's records beside the session's own carry its session_pick "${records.find(r => r.event_name === 'session').session_pick}" and session_started_at ${records.find(r => r.event_name === 'session').started_at}`)

await s.type('/exit')
await until(() => /Pane is dead/.test(s.capture()), 15000, 'claude to exit').catch(() => {})
live = undefined
s.close()

const session = records.find(r => r.event_name === 'session')?.session_id ?? ''
const agents = newest(records.filter(r => r.event_name === 'agent'), 'agent_id')
const worker = agents.find(a => a.agent_name === NAMES.agent)
const runId = agents.find(a => a.workflow_run_id)?.workflow_run_id ?? ''

if (!session || !worker) prove('the join', 'failed', 'skyggn named no session or no subagent to join on')
else {
  // Claude Code's names as the contract judges them (familyMatcher): claude-code and its family
  const engine = `{${familyMatcher(readContract(ROOT), 'claude-code')}, event_name="api_request"} | session_id="${session}"`
  const joined = await asking(() => loki(`${engine} | agent_id="${worker.agent_id}"`), got => rowsOf(got.result) > 0, 60000)
  const inRun = await asking(() => loki(`${engine} | workflow_run_id="${runId}"`), got => rowsOf(got.result) > 0, 30000)
  if (joined.error || rowsOf(joined.result) === 0) prove('the join', 'failed', `no api_request of session ${session} carries the subagent's agent_id ${worker.agent_id}${joined.error ? `: ${joined.error}` : ''}`)
  else if (!runId || inRun.error || rowsOf(inRun.result) === 0) prove('the join', 'failed', `no api_request of session ${session} carries the workflow's run id ${runId || '(none)'}`)
  else if (!/getOtlpLogExporters:.*protocol=http\/protobuf/.test(readFileSync(join(OUT, 'grafana.debug.log'), 'utf8'))) prove('the join', 'failed', 'the engine\'s debug log does not say it exported logs as http/protobuf')
  else prove('the join', 'passed', `the engine's api_request records, sent as http/protobuf through the collector, carry skyggn's session.id, the subagent's agent_id (${rowsOf(joined.result)} requests) and the workflow's run id`)

  const tokens = await asking(() => prom(`sum(claude_code_token_usage_tokens_total{session_id="${session}"})`), got => rowsOf(got.result) > 0, 60000)
  const total = tokens.result?.frames?.[0]?.data?.values?.[1]?.[0]
  if (tokens.error || !(total > 0)) prove('token metric', 'failed', `no claude_code_token_usage_tokens_total for session ${session}${tokens.error ? `: ${tokens.error}` : ''}`)
  else prove('token metric', 'passed', `Prometheus holds ${total} tokens for the session`)

  const traces = await asking(() => tempo(`{ span.session.id = "${session}" }`), got => rowsOf(got.result) > 0, 90000)
  if (traces.error || rowsOf(traces.result) === 0) prove('traces', 'failed', `Tempo found no trace for session ${session}${traces.error ? `: ${traces.error}` : ''}`)
  else prove('traces', 'passed', `Tempo found ${rowsOf(traces.result)} traces for the session`)

  // The mod sends the session's point beside its records, at most once a minute: Prometheus must
  // hold it under the pick, project and start its records carry.
  const own = records.find(r => r.event_name === 'session')
  // Asked through Grafana's own Prometheus resource, as the picker is, so every label comes back.
  const promSeries = async expr => {
    const res = await fetch(`${GRAFANA}/api/datasources/uid/${LOCAL_UIDS.prometheus}/resources/api/v1/query`, { method: 'POST', body: new URLSearchParams({ query: expr, time: String(Math.ceil(Date.now() / 1000)) }), signal: AbortSignal.timeout(15000) })
    const body = await res.json().catch(() => ({}))
    return { error: res.ok ? '' : body.message || body.error || `HTTP ${res.status}`, result: body.data?.result }
  }

  // What the stores carry a machine under, here where no label is set: the token counter's series
  // and the session's records must be there first; then their labels are reported, as seen.
  {
    const counter = await asking(() => promSeries(`last_over_time(claude_code_token_usage_tokens_total{session_id="${session}"}[1h])`), got => (got.result ?? []).length > 0, 30000)
    // Claude Code's names as the contract judges them, with skyggn's own beside them
    const both = familyMatcher(readContract(ROOT), 'claude-code').replace(/"$/, '|skyggn"')
    const streams = await asking(() => loki(`{${both}} | session_id="${session}"`), got => rowsOf(got.result) > 0, 30000)
    const said = counter.error || streams.error ? { missing: counter.error || streams.error } : machineLabelSeen((counter.result ?? []).map(x => x.metric), recordsOf(streams.result))
    prove('machine label', said.missing ? 'failed' : 'seen', said.missing ?? said.seen)
  }
  // Whether the local cost counter jitters, which Prometheus counts as resets: its series of the
  // session must be there first; then the resets it counts over the last hour are reported, as
  // seen, and never as a pass, since a session of a few minutes may show none.
  {
    const count = await asking(() => prom(`count(claude_code_cost_usage_USD_total{session_id="${session}"})`), got => rowsOf(got.result) > 0, 30000)
    const resets = count.error ? count : await prom(`sum(resets(claude_code_cost_usage_USD_total{session_id="${session}"}[1h]))`)
    const said = count.error ? { missing: count.error } : costCounterSeen(count.result?.frames?.[0]?.data?.values?.[1]?.[0], resets.error ? NaN : resets.result?.frames?.[0]?.data?.values?.[1]?.[0])
    prove('cost counter', said.missing ? 'failed' : 'seen', said.missing ?? said.seen)
  }

  const point = await asking(async () => {
    const got = await promSeries(`last_over_time(skyggn_session_info{session_id="${session}"}[1h])`)
    return { error: got.error, wrong: pointWrong(got.result, own) }
  }, got => got.wrong.length === 0, 90000)
  if (point.error || point.wrong.length) prove('session point', 'failed', point.error || point.wrong.join('; '))
  else prove('session point', 'passed', `Prometheus holds the session's skyggn_session_info under its records' pick "${own.session_pick}", project ${own.project} and start ${own.session_started_at}`)

  // The session dashboard's picker must offer this one, by its records' session_pick, asked as the
  // page asks it, over the dashboard's own range: its data source resolved to the local store and
  // every variable filled (the sample hidden, every machine), or it is not sent.
  const sessionBoard = loadBoard(join(ROOT, 'grafana/dashboards/session.json'), 'session.json')
  const picker = pickerOf(sessionBoard)
  const pick = own?.session_pick ?? ''
  const askPickerOver = async (from, to) => {
    const { path, body: form, unfilled: left } = pickerRequest(picker, from, to)
    if (left.length) return { error: `${left.join(', ')} left unfilled`, options: [] }
    const res = await fetch(`${GRAFANA}${path}`, { method: 'POST', body: form, signal: AbortSignal.timeout(15000) })
    const body = await res.json().catch(() => ({}))
    return { error: res.ok ? '' : body.message || body.error || `HTTP ${res.status}`, options: offeredBy(picker, body.data?.result) }
  }
  const askPicker = () => askPickerOver(Date.now() - 6 * 3600000, Date.now())
  const picked = await asking(askPicker, got => !pickMissing(got.options, session, pick), 60000)
  const notOffered = picked.error ? `the session picker's query failed: ${picked.error}` : pickMissing(picked.options ?? [], session, pick)
  if (notOffered) prove('session picker', 'failed', notOffered)
  else prove('session picker', 'passed', `the session dashboard's picker offers the session as "${picked.options.find(o => o.value === session).text}", from its record's session_pick "${pick}"${picked.options[0].value === session ? ', first, so it opens on it' : ''}`)
  const offered = !notOffered

  // Over a range that begins after the session's own record, as for a session at work longer than
  // the range: the picker still offers it, and the overview's Sessions row keeps its project and
  // its true start, from the records in range.
  const later = Number(own?.at ?? 0) + 1
  const lateWrong = async () => {
    const wrong = []
    const got = await askPickerOver(later, Date.now() + 60000)
    const missing = got.error ? `the picker's query failed: ${got.error}` : pickMissing(got.options, session, pick)
    if (missing) wrong.push(`with the session's own record out of range, ${missing}`)
    // the row's targets filled as targetsOf fills every target: the session, the sample hidden,
    // every machine, no run, the data sources resolved; with a variable left, neither is sent
    const overview = loadBoard(join(ROOT, 'grafana/dashboards/overview.json'), 'overview.json')
    const row = sessionsRow(overview, session)
    if (row.left.length) return { wrong: [...wrong, `the overview's Sessions row was not sent: ${row.left.join(', ')}`], error: '' }
    const ask = ref => query(row.targets[ref], String(later), String(Date.now() + 60000))
    const [a, b] = [await ask('A'), await ask('B')]
    const series = got => (got.result?.frames ?? []).map(f => ({ labels: f.schema?.fields?.find(x => x.type === 'number')?.labels ?? {}, value: f.data?.values?.[f.schema.fields.findIndex(x => x.type === 'number')]?.[0] })).filter(x => x.labels.session_id === session)
    const start = series(a)[0]?.value
    const named = series(b)[0]?.labels.project
    if (a.error || String(Math.round(start)) !== own?.started_at) wrong.push(`with the session's own record out of range, its Sessions row starts at ${a.error || start}, not ${own?.started_at}`)
    if (b.error || named !== project) wrong.push(`with the session's own record out of range, its Sessions row names the project ${b.error || JSON.stringify(named)}, not ${project}`)
    return { wrong, error: '' }
  }
  const late = own ? await asking(lateWrong, got => got.wrong.length === 0, 60000) : { wrong: ['no session record'] }
  if (late.wrong.length) prove('later range', 'failed', late.wrong.join('; '))
  else prove('later range', 'passed', `over a range from just after the session's own record, the picker still offers it and its Sessions row reads ${project}, started ${new Date(Number(own.started_at)).toISOString()}`)

  // Every target of every dashboard, the variables set to this session, over the dashboards'
  // own range.
  // A session a minute old can fall between two of a range query's steps, as it would for a
  // person looking that soon, so the whole pass is asked again for a while.
  const pass = async () => {
    const wrong = offered ? [] : ['skyggn-session: the session picker does not offer the session']
    let count = 0
    let filled = 0
    let added = 0
    let named = 0
    let timeline = []
    for (const dashboard of loadBoards(ROOT)) {
      // every variable filled and every data source resolved, or the target is named and not sent;
      // a dashboard of words alone is asked nothing
      const board = await askDashboard(dashboard, session, target => query(target, dashboard.spec.timeSettings?.from ?? 'now-6h', dashboard.spec.timeSettings?.to ?? 'now').catch(err => ({ error: String(err.message ?? err) })))
      count += board.answers.length
      wrong.push(...board.wrong)
      filled += board.filled
      named += (MUST_HAVE_DATA[dashboard.name] ?? []).reduce((n, [, , refs = []]) => n + refs.length, 0)
      if (dashboard.name === 'skyggn-overview') added = board.answers.filter(a => a.id === 18).reduce((n, a) => n + a.sum, 0)
      if (dashboard.name === 'skyggn-session') timeline = recordsOf(board.results[`${TIMELINE[0]} ${TIMELINE[2]}`])
    }
    return { wrong, count, filled, named, added, timeline }
  }
  const { wrong, count, filled, named, added, timeline } = await asking(async () => ({ ...(await pass()), error: '' }), got => got.wrong.length === 0, 120000)
  if (wrong.length) prove('dashboards', 'failed', wrong.join('; '))
  else prove('dashboards', 'passed', `all ${count} targets of the dashboards answered with no error, the ${named} targets of the ${filled} panels that must show this session have rows (those with a zero branch a figure above 0), and the overview's Agent tokens adds up to ${added}`)

  // The run timeline as it opens, Run empty, draws an agent of no run: the plain worker's records
  // are among what its agent records' target answered in the pass above.
  const plain = plainWorkerMissing(timeline, worker)
  if (plain) prove('run timeline', 'failed', plain)
  else prove('run timeline', 'passed', `with Run empty, the session's ${TIMELINE[1]} holds "${NAMES.agent}", an agent of no run (${timeline.filter(r => r.agent_id === worker.agent_id).length} of its records, ${new Set(timeline.map(r => r.agent_id)).size} agents in all)`)
}

// Identity, as each store names it: none of it anywhere, though Claude Code sends its user.id on
// every record (and with a signed-in account its email, account and organization), and a hand-made
// tick (the Alloy check's) sends it in another case, as an underscore name and as enduser.*, with a
// point whose exemplar and a span whose link carry it, and two counters that differ only by it, which
// Prometheus must hold as one series, the two added together and rising (with identity kept, two);
// with identity kept, some in each store.
// Claude Code's user_prompt_length, which is no identity, is still in Tempo. Asked of the stores
// themselves, over the whole run.
{
  const get = url => fetch(url, { signal: AbortSignal.timeout(15000) }).then(r => r.json())
  const from = Math.floor((started - 120000) / 1000)
  const mark = `hand-${process.pid}`
  const postTick = tick => Promise.all(Object.entries(tick).map(([path, body]) =>
    fetch(`http://127.0.0.1:${cfg.ports.otlpHttp}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }).then(r => r.status).catch(() => 0)))
  // the tick carries the pair (two counters that differ only by an identity key), sent twice, the
  // second time with only the one that counts risen: held back, the door adds them together
  const since = Date.now()
  const pairRun = `hand-${process.pid}`
  const posted = await postTick(identityTick(mark, Date.now(), { run: pairRun, round: 0, since }))
  await new Promise(done => setTimeout(done, 3000))
  posted.push(...await postTick(identityTick(`${mark}-2`, Date.now(), { run: pairRun, round: 1, since })))
  // the tick's own records reached the stores, so their names are there to be judged
  const landed = await asking(async () => {
    const to = Math.floor(Date.now() / 1000) + 60
    const [prom, tempo] = await Promise.all([
      get(`http://127.0.0.1:${cfg.ports.prometheus}/api/v1/query?${new URLSearchParams({ query: `last_over_time(check_tick{check_mark="${mark}"}[1h])` })}`).then(b => (b.data?.result ?? []).length),
      get(`http://127.0.0.1:${cfg.ports.tempo}/api/search?${new URLSearchParams({ q: `{ span.check.mark = "${mark}" }`, start: String(from), end: String(to) })}`).then(b => (b.traces ?? []).length),
    ])
    return { prom, tempo, error: '' }
  }, g => g.prom > 0 && g.tempo > 0, 60000)
  const names = async () => {
    const to = Math.floor(Date.now() / 1000) + 60
    const [prometheus, loki, tempo] = await Promise.all([
      get(`http://127.0.0.1:${cfg.ports.prometheus}/api/v1/labels?${new URLSearchParams({ start: String(from), end: String(to) })}`).then(promNames),
      get(`http://127.0.0.1:${cfg.ports.loki}/loki/api/v1/query_range?${new URLSearchParams({ query: '{service_name=~".+"}', start: `${from}000000000`, end: `${to}000000000`, limit: '5000' })}`).then(lokiNames),
      get(`http://127.0.0.1:${cfg.ports.tempo}/api/v2/search/tags?${new URLSearchParams({ start: String(from), end: String(to) })}`).then(tempoNames),
    ].map(p => p.catch(() => [])))
    return { all: { prometheus, loki, tempo }, identity: identityIn({ prometheus, loki, tempo }) }
  }
  // what Prometheus holds of the pair: one series, the two added together and rising; with identity kept, two
  const pair = await asking(async () => {
    const q = new URLSearchParams({ query: `{__name__=~"check_pair.*", check_pair="${pairRun}"}[1h]` })
    const series = (await get(`http://127.0.0.1:${cfg.ports.prometheus}/api/v1/query?${q}`)).data?.result ?? []
    return { error: '', wrong: pairWrong(series, IDENTITY) }
  }, g => !g.wrong, 60000)
  const want = IDENTITY === 'keep' ? 'some' : 'none'
  const got = await asking(async () => { const n = await names(); return { ...n, error: '', wrong: identityWrong(n.identity, want) } }, g => !g.wrong, IDENTITY === 'keep' ? 60000 : 5000)
  const seen = Object.values(got.all ?? {}).reduce((n, l) => n + l.length, 0)
  if (posted.some(code => code !== 200)) prove('identity', 'failed', `the hand-made tick was not taken: ${posted.join(', ')}`)
  else if (landed.error || !(landed.prom > 0 && landed.tempo > 0)) prove('identity', 'failed', `the hand-made tick did not reach Prometheus and Tempo in 60 s: ${JSON.stringify(landed)}`)
  else if (!seen) prove('identity', 'failed', 'the stores named nothing at all: they were not asked')
  else if (got.wrong) prove('identity', 'failed', got.wrong)
  else if (pair.error || pair.wrong) prove('identity', 'failed', pair.error || pair.wrong)
  else if (!got.all.tempo.includes('user_prompt_length')) prove('identity', 'failed', 'Claude Code\'s user_prompt_length, which is no identity, is not in Tempo')
  else if (IDENTITY === 'keep') prove('identity', 'passed', `with --identity keep each store holds identity: ${Object.entries(got.identity).map(([st, l]) => `${st} ${l.join(', ')}`).join('; ')}; the pair of counters that differ only by an identity key is two series in Prometheus`)
  else prove('identity', 'passed', `none of the ${seen} names Prometheus, Loki and Tempo hold is identity (user.*, organization.*, identity.*, enduser.*, in any case, and names such as user_email, as each names them), with Claude Code sending user.id on every record${ACCOUNT ? ' and a signed-in account\'s email, account and organization' : ''} and a hand-made tick sending it in another case, as user_email and enduser.id, and in a link and an exemplar; a pair of counters that differ only by an identity key, sent twice, is one series in Prometheus, the two added together and rising; Claude Code's user_prompt_length is still in Tempo`)
}

// A page of another site: Loki's live tail of skyggn's records, on Loki's port and through Grafana's
// data source proxy, gives it none of them; no port of the stack answers its Origin with
// Access-Control-Allow-Origin, to a GET or to a browser's question before a POST; Grafana under its
// host name redirects to its own address; Grafana Live refuses its socket and takes Grafana's own.
// Asked with the session's records shown to be in Loki above.
{
  // a plain request, its status and the two headers judged; and a socket's upgrade with every data
  // frame's text, read for `ms`
  const ask = (url, { method = 'GET', headers = {} } = {}) => new Promise(done => {
    const req = request(url, { method, headers, timeout: 15000 }, res => {
      res.resume()
      done({ status: res.statusCode, allow: res.headers['access-control-allow-origin'], location: res.headers.location })
    })
    req.on('timeout', () => req.destroy(new Error('no answer in 15 s')))
    req.on('error', err => done({ error: String(err.message ?? err) }))
    req.end()
  })
  const socket = (url, headers, ms) => new Promise(done => {
    const req = request(url, { headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': randomBytes(16).toString('base64'), ...headers } })
    const timer = setTimeout(() => req.destroy(new Error(`no answer in ${ms} ms`)), ms)
    req.on('error', err => { clearTimeout(timer); done({ error: String(err.message ?? err) }) })
    req.on('response', res => { clearTimeout(timer); res.resume(); done({ status: res.statusCode, frames: [] }) })
    req.on('upgrade', (res, sock) => {
      clearTimeout(timer)
      const frames = []
      let closed = ''
      let buf = Buffer.alloc(0)
      sock.on('error', () => {})
      sock.on('data', d => {
        buf = Buffer.concat([buf, d])
        while (buf.length >= 2) {
          let len = buf[1] & 127
          let at = 2
          if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); at = 4 } else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); at = 10 }
          if (buf.length < at + len) return
          const [op, payload] = [buf[0] & 15, buf.subarray(at, at + len)]
          buf = buf.subarray(at + len)
          if (op === 1 || op === 2) frames.push(payload.toString())
          if (op === 8) closed = payload.subarray(2).toString()
        }
      })
      setTimeout(() => { sock.destroy(); done({ status: res.statusCode, frames, closed }) }, ms)
    })
    req.end()
  })
  const asks = originAsks(cfg.ports, started)
  // Grafana Live's two sockets, each read for its own second, beside the tails
  const liveAt = Promise.all([socket(`${GRAFANA}/api/live/ws`, { Origin: FOREIGN.origin }, 1000), socket(`${GRAFANA}/api/live/ws`, { Origin: GRAFANA }, 1000)])
  const tails = await Promise.all(asks.tails.map(async t => ({ where: t.where, ...(await socket(t.url, t.headers, t.ms)) })))
  const cors = await Promise.all(asks.cors.map(async c => ({ where: c.where, ...(await ask(c.url, { method: c.method, headers: c.headers })) })))
  const host = await ask(`${GRAFANA}/`, { headers: { Host: `${FOREIGN.host}:${cfg.ports.grafana}` } })
  const [foreign, own] = await liveAt
  const live = { foreign, own }
  const wrong = originWrong({ seen: records.length, tails, cors, host, live, grafana: GRAFANA })
  if (wrong.length) prove('another site', 'failed', wrong.join('; '))
  else prove('another site', 'passed', `a page at ${FOREIGN.origin} gets none of skyggn's ${records.length} records in Loki from the live tail, ${tails.map(t => `${t.where} (${t.status}${t.closed ? `, closed: ${t.closed}` : ''})`).join(' and ')}; ${cors.length / 2} ports (${Object.keys(cfg.ports).filter(k => asks.cors.some(c => c.where.includes(` ${k} `))).join(', ')}) answer it with no Access-Control-Allow-Origin, to a GET or a preflight; Grafana under ${FOREIGN.host} answers ${host.status} to ${host.location}; Grafana Live refuses that origin (${live.foreign.status}) and takes its own (${live.own.status})`)
}

// The machine's own figures, on by default: in Prometheus under job="machine", and no label of
// theirs names the host, by its key (host_name, host_id, net_host_*, server_*) or by this machine's
// own name as a value.
{
  const series = async () => {
    const res = await fetch(`http://127.0.0.1:${cfg.ports.prometheus}/api/v1/series?${new URLSearchParams({ 'match[]': '{job="machine"}', start: String(Math.floor(started / 1000) - 120) })}`, { signal: AbortSignal.timeout(15000) })
    return (await res.json()).data ?? []
  }
  const got = await asking(async () => { const s = await series(); return { s, error: '', wrong: machineWrong(s, hostname()) } }, g => !g.wrong, 60000)
  if (got.error) prove('machine', 'failed', got.error)
  else if (got.wrong) prove('machine', 'failed', got.wrong)
  else prove('machine', 'passed', `Prometheus holds ${got.s.length} series of the machine's own figures (${[...new Set(got.s.map(x => x.__name__))].sort().join(', ')}), none naming the host by a label or by its name`)
}

// Two machines as a remote holds them: each one's figures posted to Prometheus's own OTLP receiver
// under service.instance.id, its label, as the remote branch sends them, after the machine proof so
// that proof reads this machine's alone. Then the overview's machine panels, their targets read from
// the file, must answer at each label that machine's series alone and at All one series of each.
{
  const overview = loadBoard(join(ROOT, 'grafana/dashboards/overview.json'), 'overview.json')
  const shape = machinePanelsWrong(overview)
  const at = Date.now()
  const posted = shape.length ? { status: 0 } : await fetch(`http://127.0.0.1:${cfg.ports.prometheus}/api/v1/otlp/v1/metrics`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(twoMachinesBody([at - 60000, at - 30000, at])), signal: AbortSignal.timeout(15000) })
    .then(async r => ({ status: r.status, text: r.ok ? '' : (await r.text().catch(() => '')).trim().split('\n')[0] }), err => ({ status: 0, text: String(err.message ?? err) }))
  const pass = async () => {
    const wrong = []
    for (const machine of MACHINE_PICKS) {
      const targets = machineTargets(overview, machine)
      const answers = await inOrder(targets, ASKS_AT_ONCE, async ({ id, target }) => {
        const left = unfilled(target)
        const got = left.length ? { error: '' } : await query(target, String(at - 180000), String(Date.now() + 60000)).catch(err => ({ error: String(err.message ?? err) }))
        return { id, refId: target.refId, unfilled: left, error: got.error, series: seriesOf(got.result) }
      })
      wrong.push(...machinesWrong(machine, answers))
    }
    return { error: '', wrong }
  }
  const taken = posted.status >= 200 && posted.status < 300
  const got = shape.length || !taken ? { error: '', wrong: [] } : await asking(pass, g => g.wrong.length === 0, 10000)
  const labels = Object.keys(TWO_MACHINES)
  if (shape.length) prove('two machines', 'failed', shape.join('; '))
  else if (!taken) prove('two machines', 'failed', `Prometheus did not take the two machines' figures: ${posted.status ? `HTTP ${posted.status}` : 'no answer'}${posted.text ? `: ${posted.text}` : ''}`)
  else if (got.error || got.wrong.length) prove('two machines', 'failed', got.error || got.wrong.join('; '))
  else prove('two machines', 'passed', `with ${labels.join(' and ')} in Prometheus under their labels, as a remote holds two machines, the overview's ${MACHINE_PANELS.map(([, title]) => title).join(', ')} (${MACHINE_PANELS.reduce((n, [, , f]) => n + Object.keys(f).length, 0)} targets) answer at Machine ${labels.join(' and at ')} that machine's own figures alone, and at All one series of each`)
}

finish(verdict(proofs))
