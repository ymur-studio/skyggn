// What the cloud specs share: gcx's answers in the shape a real gcx 1.9.1 gives them, a fake gcx on
// the PATH that writes down each call and answers, fails, never answers or signs in as its folder says
// (fakeGcx), a scratch person and the command piped or at a terminal through script(1) (person, piped,
// atTerminal), a person for cloud push and for the guided sign-in (pusher, signer), and runGcx run in
// this process on a fake (withFake, interrupted). grafana-cloud.spec.mjs and
// slow/grafana-cloud-signin.spec.mjs use it. Nothing here reaches a network or a real gcx.
// Not a spec: CI runs scripts/specs/*.spec.mjs and scripts/specs/slow/*.spec.mjs, and this file only
// serves them.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { contextsArgs, runGcx } from '../lib/grafana-cloud.mjs'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const CLI = join(ROOT, 'scripts', 'grafana.mjs')
export const scratch = () => realpathSync(mkdtempSync(join(tmpdir(), 'skyggn-cloud-spec-')))
export const SCRIPT = ['/usr/bin', '/bin', ...(process.env.PATH ?? '').split(':')].map(d => join(d, 'script')).find(f => existsSync(f) && spawnSync(f, ['--version']).status === 0)
export const noScript = !SCRIPT && 'no script(1) here to give the command a terminal'

// --- gcx's answers, in the shape a real gcx 1.9.1 gives (`datasources list -o json`) ---

export const source = (uid, name, type, isDefault = false) => ({ uid, name, type, url: 'http://127.0.0.1:1', access: 'proxy', default: isDefault, readOnly: false })
// one source of each type
export const ONE = { datasources: [
  source('target-logs-a', 'Target Loki A', 'loki'),
  source('target-prom-a', 'Target Prometheus A', 'prometheus', true),
  source('target-traces-a', 'Target Tempo A', 'tempo'),
] }
// a Cloud-like stack: its own sources in Grafana Cloud's form, beside Cloud's others
export const SEVERAL = { datasources: [
  source('grafanacloud-usage', 'grafanacloud-usage', 'prometheus'),
  source('grafanacloud-ml-metrics', 'grafanacloud-ml-metrics', 'prometheus'),
  source('grafanacloud-madeupstack-prom', 'grafanacloud-madeupstack-prom', 'prometheus'),
  source('target-prom-b', 'Target Prometheus B', 'prometheus', true),
  source('grafanacloud-madeupstack-alert-state-history', 'grafanacloud-madeupstack-alert-state-history', 'loki'),
  source('grafanacloud-logs', 'grafanacloud-madeupstack-logs', 'loki'),
  source('grafanacloud-traces', 'grafanacloud-madeupstack-traces', 'tempo'),
] }
// what gcx answers for a stack with no data source at all
export const EMPTY = { datasources: [] }
export const TARGET = { metrics: { uid: 'target-prom-a' }, logs: { uid: 'target-logs-a' }, traces: { uid: 'target-traces-a' } }

// --- the command, with a fake gcx ---

// What the fake gcx answers when its folder says nothing else: one stack, probe, as gcx 1.9.1 lists
// a context it holds a server for; its view, signed in with a token; Grafana 13.3.1's health; a
// check with no errors; all five pushed.
export const STACK = 'https://stack.example.test'
export const contexts = list => JSON.stringify({ contexts: list.map(([name, server], i) => ({ current: i === 0, name, ...(server ? { server } : {}) })) })
export const TOKEN_VIEW = { version: 1, contexts: { probe: { stack: 'probe' } }, stacks: { probe: { grafana: { server: STACK, token: '**REDACTED**', 'auth-method': 'token' } } }, 'current-context': 'probe' }
export const FAKE_ANSWERS = {
  contexts: { out: contexts([['probe', STACK]]) },
  view: { out: JSON.stringify(TOKEN_VIEW) },
  path: { out: '[]' },
  health: { out: JSON.stringify({ commit: 'made-up', database: 'ok', version: '13.3.1' }) },
  validate: { out: 'No errors found.\n' },
  push: { out: '5 resources pushed, 0 errors\n' },
}

// What gcx writes as its user file where it finds none, and a fresh gcx's config.
export const GCX_FIRST_FILE = 'version: 1\ncontexts:\n  default: {}\ncurrent-context: default\n'
export const FRESH = { version: 1, contexts: { default: {} }, 'current-context': 'default' }

// A folder holding a fake gcx and what it answers. It writes down each call: its arguments, folder,
// whole environment, and which of stdin, stdout and stderr is a terminal. Its data source list
// (`datasources list`): `mode` is ok, fail, hang, hang-child or big, `listing` what ok prints. Its
// other calls answer as `answers.json` in the folder says for each (`contexts`, `view`, `path`,
// `set`, `login`, `health`, `validate`, `push`: `{ mode, code, out, err, delay }`), else as a stack
// named probe, at https://stack.example.test, signed in with a token, on Grafana 13.3.1, whose check
// finds no errors and which takes all five; `{ vanish: true }` for a call removes the fake after it,
// and `from: n` keeps an answer to the n-th call of its verb and the later ones.
// Any call's mode may also be fail, hang, hang-child, escape, big, slow-stop (at SIGINT, ends 1 s
// later and writes `stopped`), refresh (the same, 3 s later), stubborn (only SIGKILL ends it),
// stubborn-tmp (the same, after leaving gcx's temporary copy of its config), leader-child (ends at
// SIGINT, leaving a child of its own in its group that does not); each writes the signals it gets to
// `signals`, and `ready` once it waits for them. A call that fails prints, on stderr, a made-up token
// as gcx may print its config's lines. A hint line goes to stderr on every call but the sign-in.
// With `state.json` in the folder, gcx's config as an object: the contexts, the view (each secret
// redacted) and the config files listed come from it, `config set` and `login` write it (through a
// temporary copy beside the user file, then a rename), and a first call makes the user file where
// gcx would. `login` asks as gcx does, on the terminal it is given: the way (3 picks the token), the
// token unseen, and grafana.com (3 skips it, 1 is the browser, 2 a token typed unseen); its
// `answers.json` entry `{ mode, proxy }` picks token, browser, abort, wrong-server, none or fail.
export const MADE_UP_TOKEN = 'glsa_spec_MADEUP_not_a_token'
export function fakeGcx(dir, mode, listing = ONE) {
  const bin = join(dir, 'bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'gcx'), `#!${process.execPath}
const { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, symlinkSync, writeFileSync } = require('node:fs')
const { dirname, join } = require('node:path')
const here = ${JSON.stringify(bin)}
const argv = process.argv.slice(2)
const tty = [0, 1, 2].map(fd => require('node:tty').isatty(fd))
appendFileSync(join(here, 'calls.jsonl'), JSON.stringify({ argv, cwd: process.cwd(), env: process.env, pid: process.pid, ppid: process.ppid, local: existsSync('.gcx.yaml'), tty }) + '\\n')
const has = w => argv.includes(w)
const verb = argv[0] === 'login' ? 'login' : has('config') && has('set') ? 'set' : has('config') && has('view') ? 'view' : has('config') && has('path') ? 'path'
  : has('list-contexts') ? 'contexts' : has('/api/health') ? 'health' : has('validate') ? 'validate' : has('push') ? 'push' : 'list'
if (verb !== 'login') process.stderr.write('{"class":"hint","summary":"a hint line, as gcx writes one for an agent"}\\n')
const asked = existsSync(join(here, 'answers.json')) ? JSON.parse(readFileSync(join(here, 'answers.json'), 'utf8'))[verb] ?? {} : {}
// which call of its verb this is: an answer with \`from\` holds from that call on
const countAt = join(here, 'count-' + verb)
const nth = (existsSync(countAt) ? Number(readFileSync(countAt, 'utf8')) : 0) + 1
writeFileSync(countAt, String(nth))
const told = nth >= (asked.from ?? 1) ? asked : {}
const answer = { ...${JSON.stringify(FAKE_ANSWERS)}[verb], ...told }
if (verb === 'validate' || verb === 'push') {
  const folder = argv[argv.indexOf('-p') + 1]
  appendFileSync(join(here, 'folders.jsonl'), JSON.stringify({ verb, folder, files: existsSync(folder) ? readdirSync(folder).sort() : null }) + '\\n')
}
// gone from the PATH for every call after this one
if (told.vanish) require('node:fs').unlinkSync(join(here, 'gcx'))
// gcx's config, where the folder holds it: its user file in gcx's order, HOME's .config first
const statePath = join(here, 'state.json')
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : undefined
const homeFile = join(process.env.HOME, '.config', 'gcx', 'config.yaml')
const files = [homeFile, ...(process.env.XDG_CONFIG_HOME ? [join(process.env.XDG_CONFIG_HOME, 'gcx', 'config.yaml')] : [])]
const userFile = () => files.find(f => existsSync(f))
if (state && ['contexts', 'view', 'path', 'set', 'login'].includes(verb) && !userFile()) {
  mkdirSync(dirname(homeFile), { recursive: true, mode: 0o755 })
  writeFileSync(homeFile, ${JSON.stringify(GCX_FIRST_FILE)}, { mode: 0o600 })
}
const save = () => {
  const file = userFile() ?? homeFile
  const tmp = join(dirname(file), 'config.yaml-' + process.pid + '.tmp')
  writeFileSync(tmp, JSON.stringify(state, null, 2) + '\\n', { mode: 0o600 })
  renameSync(tmp, file)
  writeFileSync(statePath, JSON.stringify(state, null, 2))
}
const noted = sig => appendFileSync(join(here, 'signals'), sig + '\\n')
const ready = () => appendFileSync(join(here, 'ready'), verb + '\\n')
const mode = verb === 'list' ? readFileSync(join(here, 'mode'), 'utf8').trim() : answer.mode ?? (verb === 'login' ? 'token' : 'ok')
if (verb === 'login' && ['token', 'browser', 'abort', 'wrong-server', 'none', 'fail'].includes(mode)) signIn()
else if (mode === 'fail') { process.stderr.write('Error: Authentication failed (made up)\\ntoken: ${MADE_UP_TOKEN}\\n'); process.exit(answer.code ?? 3) }
// never answers, and ends by itself after a minute, so a run that fails leaves none behind for long
else if (mode === 'hang') { setTimeout(() => {}, 60000); ready() }
else if (mode === 'hang-child') {
  // a child of its own in gcx's group, which never answers either
  const c = require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' })
  appendFileSync(join(here, 'children'), c.pid + '\\n')
  setTimeout(() => {}, 60000)
}
else if (mode === 'escape') {
  // a child of its own in a session of its own, outside gcx's group, holding gcx's stdout and stderr
  const c = require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8000)'], { detached: true, stdio: ['ignore', 'inherit', 'inherit'] })
  appendFileSync(join(here, 'children'), c.pid + '\\n')
  setTimeout(() => {}, 60000)
}
else if (mode === 'slow-stop' || mode === 'refresh') {
  // ends a while after a SIGINT, as gcx finishes its write; a SIGTERM ends it at once
  process.on('SIGINT', () => { noted('SIGINT'); setTimeout(() => { writeFileSync(join(here, 'stopped'), verb + '\\n'); process.exit(5) }, mode === 'refresh' ? 3000 : 1000) })
  setTimeout(() => {}, 60000)
  ready()
}
else if (mode === 'stubborn' || mode === 'stubborn-tmp') {
  // a write gcx began, cut short: its temporary copy beside the user file
  if (mode === 'stubborn-tmp') { const at = dirname(userFile() ?? homeFile); mkdirSync(at, { recursive: true }); writeFileSync(join(at, 'config.yaml-123456.tmp'), 'a made-up half-written copy\\n', { mode: 0o600 }) }
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => noted(sig))
  setTimeout(() => {}, 60000)
  ready()
}
else if (mode === 'leader-child') {
  // a child of its own in gcx's group that does not end at SIGINT, while gcx does
  const c = require('node:child_process').spawn(process.execPath, ['-e', 'process.on("SIGINT", () => {}); setTimeout(() => {}, 60000)'], { stdio: 'ignore' })
  appendFileSync(join(here, 'children'), c.pid + '\\n')
  process.on('SIGINT', () => { noted('SIGINT'); process.exit(5) })
  setTimeout(() => {}, 60000)
  setTimeout(ready, 300)
}
else if (mode === 'big') process.stdout.write(Buffer.alloc(17 * 1024 * 1024, 32))
else if (verb === 'list') process.stdout.write(readFileSync(join(here, 'listing.json')))
else if (verb === 'set') {
  const [key, value] = argv.slice(argv.indexOf('set') + 1)
  if (!(key === 'diagnostics.telemetry' && value === 'disabled') && !(key === 'credentials.keychain' && value === 'off')) { process.stderr.write('Error: invalid path (made up)\\n'); process.exit(2) }
  if (state) {
    const [top, leaf] = key.split('.')
    state[top] = { ...(state[top] ?? {}), [leaf]: value }
    save()
    // the user file made a link after the write
    if (told.link) { const f = userFile(); renameSync(f, f + '.real'); symlinkSync(f + '.real', f) }
  }
  process.exit(0)
}
else if (state && ['contexts', 'view', 'path'].includes(verb) && told.out === undefined) {
  const server = c => state.stacks?.[c?.stack]?.grafana?.server
  const redacted = e => Object.fromEntries(Object.entries(e ?? {}).map(([k, v]) => [k, ['token', 'password', 'oauth-token', 'oauth-refresh-token'].includes(k) && v ? '**REDACTED**' : v]))
  const out = verb === 'contexts' ? { contexts: Object.entries(state.contexts ?? {}).map(([name, c]) => ({ name, current: state['current-context'] === name, ...(server(c) ? { server: server(c) } : {}) })) }
    : verb === 'path' ? (userFile() ? [{ path: userFile(), type: 'user', priority: 2, modified: false }] : [])
    : { ...state,
      ...(state.stacks ? { stacks: Object.fromEntries(Object.entries(state.stacks).map(([k, s]) => [k, { ...s, ...(s.grafana ? { grafana: redacted(s.grafana) } : {}) }])) } : {}),
      ...(state.cloud ? { cloud: Object.fromEntries(Object.entries(state.cloud).map(([k, c]) => [k, redacted(c)])) } : {}) }
  process.stdout.write(JSON.stringify(out), () => process.exit(0))
}
else setTimeout(() => {
  // each stream written whole before the exit
  process.stderr.write(answer.err ?? '', () => process.stdout.write(answer.out ?? '', () => process.exit(answer.code ?? 0)))
}, answer.delay ?? 0)

// gcx login <context> --server <address>, asking as gcx does on the terminal it was given
function signIn() {
  const ctx = argv[1]
  const server = argv[argv.indexOf('--server') + 1]
  const say = text => process.stderr.write(text)
  let typed = ''
  process.stdin.setEncoding('utf8')
  // one line, or with the terminal raw, what comes before Enter
  const line = raw => new Promise(done => {
    const take = () => {
      const i = raw ? typed.search(/[\\r\\n]/) : typed.indexOf('\\n')
      if (i < 0) return false
      const got = typed.slice(0, i)
      typed = typed.slice(i + 1)
      process.stdin.off('data', more)
      process.stdin.pause()
      done(got)
      return true
    }
    const more = d => { typed += d; take() }
    if (!take()) { process.stdin.on('data', more); process.stdin.resume() }
  })
  // the terminal is raw before the prompt shows, as a real password prompt has it, so a token typed
  // the moment the prompt shows is never echoed
  const unseen = async prompt => { process.stdin.setRawMode(true); say(prompt); const got = await line(true); process.stdin.setRawMode(false); say('\\n'); return got }
  const done = (at, grafana, cloud) => {
    state.contexts = { ...state.contexts, [ctx]: { stack: ctx, ...(cloud ? { cloud: ctx } : {}) } }
    state.stacks = { ...state.stacks, [ctx]: { grafana: { server: at, ...grafana } } }
    if (cloud) state.cloud = { ...state.cloud, [ctx]: cloud }
    state['current-context'] = ctx
    save()
    process.stdout.write('Logged in to ' + at + '\\n', () => process.exit(0))
  }
  ;(async () => {
    if (mode === 'fail') { say('Error: authentication failed (made up)\\n'); process.exit(3) }
    say('Creating new context "' + ctx + '"\\n')
    if (mode === 'browser') {
      say("Opening browser to authenticate...\\nIf browser doesn't open, visit:\\n  https://made-up.example.test/a/grafana-assistant-app/cli/auth\\nVerification code: MADE-UP-CODE\\n")
      await line()
      return done(server, { 'auth-method': 'oauth', 'oauth-token': 'gat_spec_MADEUP_access', 'oauth-refresh-token': 'gar_spec_MADEUP_refresh', 'oauth-token-expires-at': '2026-12-13T01:00:00Z', 'oauth-refresh-expires-at': '2027-01-13T00:00:00Z', 'proxy-endpoint': answer.proxy ?? 'https://made-up-assistant.grafana.net' })
    }
    say('Authentication method\\n  1. OAuth (browser)\\n  2. OAuth (browser on another computer)\\n  3. Service account token\\n')
    await line()
    if (mode === 'abort') { say('Aborted.\\n'); process.exit(0) }
    const token = await unseen('Service account token: ')
    say('Also log in to Grafana Cloud (grafana.com)?\\n  1. OAuth (browser)\\n  2. Paste a Cloud Access Policy token\\n  3. Skip\\n')
    const also = (await line()).trim()
    let cloud
    if (also === '1') cloud = { 'auth-method': 'oauth', 'oauth-token': 'gat_spec_MADEUP_cloud' }
    if (also === '2') cloud = { token: await unseen('Grafana Cloud API token: ') }
    done(mode === 'wrong-server' ? 'https://other.grafana.net' : server, mode === 'none' ? {} : { token, 'auth-method': 'token' }, cloud)
  })()
}
`)
  chmodSync(join(bin, 'gcx'), 0o755)
  writeFileSync(join(bin, 'mode'), mode)
  writeFileSync(join(bin, 'listing.json'), `${JSON.stringify(listing, null, 2)}\n`)
  return bin
}

export const callsOf = bin => (existsSync(join(bin, 'calls.jsonl')) ? readFileSync(join(bin, 'calls.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [])

// A scratch person: their config and cache folders, a home, a folder standing for the repository
// they run the command from (with a .gcx.yaml of its own), and a parent environment that holds
// what must never reach gcx. A gcx that never answers has 3 s; one meant to answer, with its answer or
// its failure, has 30 s and ends as soon as it answers.
export function person(mode, listing) {
  const dir = scratch()
  const bin = fakeGcx(dir, mode, listing)
  const repo = join(dir, 'repo')
  mkdirSync(repo)
  writeFileSync(join(repo, '.gcx.yaml'), 'version: 1\n')
  const env = {
    PATH: `${bin}:/usr/bin:/bin`, HOME: join(dir, 'home'), XDG_CONFIG_HOME: join(dir, 'xdg'), SHELL: '/bin/sh',
    SKYGGN_GRAFANA_CONFIG: join(dir, 'cfg', 'grafana.json'), SKYGGN_GRAFANA_CACHE: join(dir, 'cache', 'grafana'), SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json'),
    SKYGGN_GRAFANA_OFFSET: '31000', SKYGGN_GRAFANA_GCX_SECONDS: mode.startsWith('hang') ? '3' : '30',
    GRAFANA_URL: 'http://127.0.0.1:1', GCX_TELEMETRY: 'enabled', GCX_AGENT_MODE: 'true', CLAUDECODE: '1', TMPDIR: join(dir, 'tmp'),
  }
  mkdirSync(env.TMPDIR)
  return { dir, bin, repo, env, tmp: env.TMPDIR, target: join(dir, 'cfg', 'targets', 'probe.json'), push: join(dir, 'cache', 'push', 'probe') }
}

// Nothing written: no target file, no cache folder (the push folder is cloud files' alone), and the
// folder gcx ran in taken away.
export const nothingWritten = (p, what) => {
  assert.deepEqual(filesUnder(join(p.dir, 'cfg')), [], what)
  assert.ok(!existsSync(join(p.dir, 'cfg', 'targets')), `${what}: targets/ made`)
  assert.ok(!existsSync(join(p.dir, 'cache')), `${what}: the cache folder made`)
  assert.deepEqual(readdirSync(p.tmp), [], `${what}: gcx's folder left`)
}

// The command with its stdin a pipe that is closed: no terminal.
export function piped(p, args) {
  return new Promise(done => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd: p.repo, env: p.env })
    let out = ''
    let err = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('close', code => done({ code, out, err }))
    child.stdin.end()
  })
}

// The command at a terminal (script(1)). `steps` are [what the screen shows next, what is typed,
// and, for some, what must be so before it is typed], each typed once its pattern shows after the
// last one. Ends with the command's exit code; killed after `cap` ms.
export function atTerminal(p, args, steps = [], shape = c => `exec ${c}`, cap = 20000) {
  return new Promise(done => {
    const command = shape([process.execPath, CLI, ...args].map(a => `'${a}'`).join(' '))
    const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { cwd: p.repo, env: p.env })
    let out = ''
    let from = 0
    let step = 0
    let waiting = false
    const started = Date.now()
    const next = () => {
      while (step < steps.length && !waiting) {
        const m = steps[step][0].exec(out.slice(from))
        if (!m) break
        from += m.index + m[0].length
        const [, typed, ready] = steps[step]
        if (!ready) { child.stdin.write(typed); step += 1; continue }
        waiting = true
        const poll = setInterval(() => {
          if (!ready()) return
          clearInterval(poll)
          waiting = false
          child.stdin.write(typed)
          step += 1
          next()
        }, 20)
        child.on('close', () => clearInterval(poll))
      }
    }
    child.stdout.on('data', d => {
      out += d.toString().replace(/\r/g, '')
      next()
    })
    const limit = setTimeout(() => child.kill('SIGKILL'), cap)
    child.on('close', code => { clearTimeout(limit); done({ code, out, steps: step, ms: Date.now() - started }) })
  })
}

export const filesUnder = dir => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)])) : [])
export const modeOf = path => (statSync(path).mode & 0o777).toString(8)
export const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
// whether a process is gone: ended, or a zombie no one has reaped yet; waits up to two seconds
export async function gone(pid) {
  for (let i = 0; i < 40; i++) {
    let state = ''
    try { state = readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '')[0] } catch {}
    if (!alive(pid) || state === 'Z') return true
    await new Promise(r => setTimeout(r, 50))
  }
  return false
}

// --- cloud files and cloud push ---

// A target file written as learn writes it.
export function learned(p, target = TARGET) {
  mkdirSync(dirname(p.target), { recursive: true, mode: 0o700 })
  writeFileSync(p.target, `${JSON.stringify(target, null, 2)}\n`, { mode: 0o600 })
}

// A scratch person for cloud push: the fake gcx's answers for each call, and 30 s for each of its
// several calls, as person gives a gcx meant to answer.
export function pusher(answers = {}, listing = ONE, seconds = '30') {
  const p = person('ok', listing)
  p.env.SKYGGN_GRAFANA_GCX_SECONDS = seconds
  writeFileSync(join(p.bin, 'answers.json'), JSON.stringify(answers))
  return p
}

// what each gcx call was, in order, as the fake tells them apart
export const verbOf = argv => (argv[0] === 'login' ? 'login' : argv.includes('config') && argv.includes('set') ? 'set' : argv.includes('config') && argv.includes('view') ? 'view' : argv.includes('config') && argv.includes('path') ? 'path'
  : argv.includes('list-contexts') ? 'contexts' : argv.includes('/api/health') ? 'health' : argv.includes('validate') ? 'validate' : argv.includes('push') ? 'push' : 'list')
export const verbsOf = bin => callsOf(bin).map(c => verbOf(c.argv))
export const ENV = p => ({ PATH: p.env.PATH, HOME: p.env.HOME, XDG_CONFIG_HOME: p.env.XDG_CONFIG_HOME, GCX_TELEMETRY: 'disabled', GCX_NO_UPDATE_NOTIFIER: '1', GCX_AGENT_MODE: 'false' })
// gcx's words, which may hold its config's lines, never on the terminal
export const noGcxWords = out => !out.includes('a hint line') && !out.includes('Authentication failed') && !out.includes(MADE_UP_TOKEN) && !out.includes('No errors found') && !out.includes('resources pushed')
export const SURE = /edits made there included\? \[y\/N\] $/
// None of a secret's spellings is in what was shown: as it is, in lower and upper case, and its
// first and last twelve characters.
export function noSpelling(out, secret) {
  for (const s of [secret, secret.toLowerCase(), secret.toUpperCase(), secret.slice(0, 12), secret.slice(-12)]) assert.ok(!out.includes(s), `${JSON.stringify(s)} shown: ${out}`)
}

// --- the stop that waits, runGcx run directly ---

// A fake gcx for runGcx run in this process: PATH names the fake's folder and the system's alone, and
// HOME, XDG_CONFIG_HOME and XDG_STATE_HOME are scratch folders, each put back after; so no gcx of
// the machine's is ever run, and no config of a person's is read.
export async function withFake(answers, body) {
  const dir = scratch()
  const bin = fakeGcx(dir, 'ok')
  writeFileSync(join(bin, 'answers.json'), JSON.stringify(answers))
  const keys = ['PATH', 'HOME', 'XDG_CONFIG_HOME', 'XDG_STATE_HOME']
  const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]))
  try {
    Object.assign(process.env, { PATH: `${bin}:/usr/bin:/bin`, HOME: join(dir, 'home'), XDG_CONFIG_HOME: join(dir, 'xdg'), XDG_STATE_HOME: join(dir, 'state') })
    return await body({ dir, bin })
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v
    // what the fake left running, by the pids it wrote down
    for (const c of callsOf(bin)) try { process.kill(c.pid, 'SIGKILL') } catch {}
    for (const pid of existsSync(join(bin, 'children')) ? readFileSync(join(bin, 'children'), 'utf8').trim().split('\n').map(Number) : []) try { process.kill(pid, 'SIGKILL') } catch {}
    rmSync(dir, { recursive: true, force: true })
  }
}

export const until = async (ok, ms = 10000) => { for (const end = Date.now() + ms; !ok() && Date.now() < end;) await new Promise(r => setTimeout(r, 20)) }
export const readyFor = (bin, verb) => existsSync(join(bin, 'ready')) && readFileSync(join(bin, 'ready'), 'utf8').split('\n').includes(verb)
export const signalsOf = bin => (existsSync(join(bin, 'signals')) ? readFileSync(join(bin, 'signals'), 'utf8') : '')
// runGcx on gcx's contexts, and a Ctrl-C to it once the fake waits: runGcx's own SIGINT listener
// alone is called, none of this process's others
export async function interrupted(bin, run) {
  const before = process.listeners('SIGINT')
  const got = runGcx(contextsArgs(), run)
  const mine = process.listeners('SIGINT').filter(l => !before.includes(l))
  assert.equal(mine.length, 1)
  await until(() => readyFor(bin, 'contexts'))
  const started = Date.now()
  mine[0]('SIGINT')
  return { got: await got, ms: Date.now() - started }
}

// --- the guided sign-in, at a terminal ---

// A person for the guided sign-in: gcx's config as `state` (a fresh gcx's by default), its sign-in
// as `login` says (`{ mode, proxy }`), the other calls as `answers` say, and TERM as a terminal sets
// it. `gcxDir` is where gcx keeps its user file.
export function signer(login = {}, state = FRESH, answers = {}, seconds = '30') {
  const p = pusher({ ...answers, login }, ONE, seconds)
  writeFileSync(join(p.bin, 'state.json'), JSON.stringify(state))
  p.env.TERM = 'xterm-256color'
  p.gcxDir = join(p.env.HOME, '.config', 'gcx')
  return p
}

export const ADDRESS = /\(not shown as you type\): $/
export const KEEP = /keep these for context probe in .*\? \[y\/N\] $/
export const PROBE = 'https://probe.grafana.net'
// what push prints from the offer to the yes, for probe
export const OFFER = [
  "gcx has no stack yet: cloud push can start gcx's own sign-in, in this terminal",
  "your stack's address, from your browser's bar (not shown as you type): ",
  `${PROBE}, as gcx's context probe`,
  'cloud push runs these, the same as by hand:',
  '  GCX_TELEMETRY=disabled GCX_NO_UPDATE_NOTIFIER=1 gcx config set diagnostics.telemetry disabled',
  '  GCX_NO_UPDATE_NOTIFIER=1 gcx config set credentials.keychain off',
  `  GCX_NO_UPDATE_NOTIFIER=1 gcx login probe --server ${PROBE}`,
  'keychain off holds for every later gcx sign-in of yours on this machine: gcx keeps each token in its file, where any program you run can read it',
  'after the yes, gcx asks you itself: pick "Service account token", paste the token of a service account with the role Editor, then pick "Skip"; if gcx asks "Save the context anyway?", answer no',
]
