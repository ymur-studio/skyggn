// The made-up programs and the clean environment the specs of doctor, setup, status --json and the
// child runner use, and the environment every spec hands a child that runs with the caller's own.
// Not a spec: CI runs scripts/specs/*.spec.mjs and scripts/specs/slow/*.spec.mjs, and this file only
// serves them.
//
// Each of `claude`, `gcx` and `docker` is a fake written into a scratch `bin`, and a child's PATH
// is that folder alone, beside links to exactly `node`, `tar`, `script` and `sh`. The
// answers each fake gives are copied from the real programs' (gcx 1.9.1, Claude Code 2.1.318, the
// docker client with Docker Compose v5.7.0 and a daemon of 29.9.3, or with no daemon).
//
//   cleanEnv(dir, extra)          an environment built from nothing, every path in `dir`
//   ALLOWED_ENV, resolveIn(env, name)  what cleanEnv may hold; where a name on its PATH leads
//   callerEnv(extra)              the caller's environment without its CLAUDE_CONFIG_DIR, with a
//                                 settings file of the spec's own
//   NO_NETWORK, guarded(options)  the --import of no-network.mjs, which cleanEnv's NODE_OPTIONS holds,
//                                 and other NODE_OPTIONS with it before them
//   HANGS, hangProgram(bin, name, kind), endHangs(dir)  a program that never answers, each of the
//                                 three ways; every one a spec started, ended
//   fakeClaude, fakeGcx, fakeDocker    the three programs, each with its modes and a log of its calls
//   readLogger(dir, watched)      a module for NODE_OPTIONS that writes down every read of a watched path
//   quietOffset, freeOffset, giveBack, keepAnswers, fakeCache, pause  one block of ports for each
//                                 process that no one listens on, a free block of a spec's own and its
//                                 give-back, what the stores say they keep, a cache of programs, a
//                                 wait: shared with the Grafana specs
//   portsAt, heldPorts, meetsHeld, BLOCKS, TEMPORARY_FROM  a stack's ports, those of the stacks a CI run
//                                 holds (SKYGGN_SPEC_HELD_OFFSETS), whether a block meets them, the
//                                 blocks both takers give, and where the temporary ports begin
//   CLAIMS, claimsWrong(dir, st, uid), startOf, OWN_CLAIM  the shared folder of port claims; why a
//                                 folder of claims is not this user's own, or null; a process's start
//                                 time; what this process writes in a claim
//   strangerStack, stubDocker, servedStack, stackPids, endAll  a stack this command did not start, a
//                                 docker that runs a made-up compose project, the native stack with
//                                 servers in its programs' place, its pids, and an end to them, as
//                                 these specs use them (the Grafana specs' own forms, whose docker
//                                 answers more, are in grafana-fakes.mjs)
//   WAIT, world, userFile, program, doctorRun, bounded, lineOf  doctor's scratch machine and doctor run
//                                 as a program, for doctor.spec.mjs and slow/doctor-children.spec.mjs
//   ok, statusOf, ioOf            a child that answered, a stack as status --json gives it, and the io of
//                                 doctor run in the spec's own process, for the same two
//   inGroup(file, args, env, ms)  a child leading a process group of its own, its wait bounded and its
//                                 group killed whatever happens
import { spawn, spawnSync } from 'node:child_process'
import * as realFs from 'node:fs'
import { chmodSync, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer as createHttpServer } from 'node:http'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { run } from '../lib/child.mjs'
import { TESTED, WAITS } from '../lib/doctor.mjs'
import { alloyOf, ALLOY_PORT, SERVICES, versionsOf, ports } from '../lib/grafana.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const CLI = join(ROOT, 'scripts', 'grafana.mjs')
// The guard that refuses every connection off this computer (no-network.mjs), as NODE_OPTIONS loads
// it: every node child of an environment cleanEnv builds loads it, whatever the spec was run with.
export const NO_NETWORK = `--import=${pathToFileURL(join(ROOT, 'scripts', 'specs', 'no-network.mjs')).href}`
export const guarded = options => `${NO_NETWORK} ${options}`

// --- the clean environment ---

// Where a program is found on a PATH, or undefined.
export function resolveIn(env, name) {
  for (const d of String(env.PATH ?? '').split(delimiter).filter(Boolean)) {
    const f = join(d, name)
    try { if (statSync(f).isFile()) return f } catch {}
  }
  return undefined
}

// The programs a child may find besides the fakes: each linked from the PATH this spec runs with.
export const LINKED = ['node', 'tar', 'script', 'sh']
// What cleanEnv holds, and what a test may add: every other variable of the spec's own is left out.
export const ALLOWED_ENV = /^(?:PATH|HOME|TMPDIR|NODE_OPTIONS|XDG_[A-Z_]+|SKYGGN_GRAFANA_[A-Z_]+)$/

// The scratch `bin` of `dir`, made once, with its links to node, tar, script and sh.
export function binOf(dir) {
  const bin = join(dir, 'bin')
  if (!existsSync(bin)) {
    mkdirSync(bin, { recursive: true })
    for (const name of LINKED) {
      const at = name === 'node' ? process.execPath : resolveIn(process.env, name)
      if (at) symlinkSync(at, join(bin, name))
    }
  }
  return bin
}

// An environment made from nothing: PATH is `dir`'s bin alone, HOME, TMPDIR (so a temporary folder
// a child makes, and one a planted fault leaves, is in `dir`), the XDG folders and every path of
// the stack's command in `dir`, and its ports moved off the default ones, and NODE_OPTIONS loading
// the guard (NO_NETWORK) alone. GCX_CONFIG, GRAFANA_*, CLAUDE_* and DOCKER_* are absent unless
// `extra` sets them; a key of `extra` set to undefined is taken out, and a NODE_OPTIONS of `extra`
// comes after the guard's.
export function cleanEnv(dir, extra = {}) {
  const home = join(dir, 'home')
  mkdirSync(home, { recursive: true })
  mkdirSync(join(dir, 'tmp'), { recursive: true })
  const env = {
    PATH: binOf(dir),
    HOME: home,
    TMPDIR: join(dir, 'tmp'),
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_DATA_HOME: join(home, '.local', 'share'),
    XDG_CACHE_HOME: join(home, '.cache'),
    XDG_STATE_HOME: join(home, '.local', 'state'),
    SKYGGN_GRAFANA_CONFIG: join(dir, 'grafana.json'),
    SKYGGN_GRAFANA_DATA: join(dir, 'data'),
    SKYGGN_GRAFANA_CACHE: join(dir, 'cache'),
    SKYGGN_GRAFANA_SETTINGS: join(dir, 'settings.json'),
    // Claude Code's managed settings as doctor and on read them: never this machine's own
    SKYGGN_GRAFANA_MANAGED_SETTINGS: join(dir, 'managed-settings.json'),
    // never the default ports, which are a person's own stack's
    SKYGGN_GRAFANA_OFFSET: quietOffset(),
    // never the network: every node child loads the guard
    NODE_OPTIONS: NO_NETWORK,
  }
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined) delete env[k]
    else env[k] = k === 'NODE_OPTIONS' ? guarded(v) : v
  }
  return env
}

// The environment of a child that runs with the caller's own (its PATH, its tools): the caller's
// CLAUDE_CONFIG_DIR left out, and SKYGGN_GRAFANA_SETTINGS naming a settings file of the spec's own,
// in a folder made once under the temporary folder and removed when the spec ends, so the child
// never takes, nor refuses over, the caller's Claude Code settings. No SKYGGN_CI_ setting of the
// caller's goes through, so a made-up run never takes the lock, lanes or part of the run that runs
// the specs. `extra` is added after, and a key of it set to undefined is taken out.
let ownSettings
export function callerEnv(extra = {}) {
  if (!ownSettings) {
    const dir = mkdtempSync(join(tmpdir(), 'skyggn-spec-settings-'))
    process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
    ownSettings = join(dir, 'settings.json')
  }
  const env = { ...process.env, SKYGGN_GRAFANA_SETTINGS: ownSettings, ...extra }
  delete env.CLAUDE_CONFIG_DIR
  for (const k of Object.keys(env)) if (k.startsWith('SKYGGN_CI_') && !(k in extra)) delete env[k]
  for (const [k, v] of Object.entries(extra)) if (v === undefined) delete env[k]
  return env
}

// --- programs that never answer ---

// The three ways a child never answers: `node`, a program that runs on and dies at the first
// SIGTERM; `sh`, a shell whose own child holds the pipe after the shell is gone, so `close` never
// comes to a wait on the shell alone; `trap`, a program that ignores SIGTERM.
export const HANGS = ['node', 'sh', 'trap']
const SLEEP = resolveIn(process.env, 'sleep') ?? '/bin/sleep'

// Where every program that never answers writes its pid (and its sleep's): `<dir>/hang.pids`,
// beside the `bin` folder it was written into. endHangs(dir) ends each, and its group, so a spec
// whose wait never returns (a planted fault) still leaves nothing running.
const hangPids = bin => join(dirname(bin), 'hang.pids')
export function endHangs(dir) {
  let pids = []
  try { pids = readFileSync(join(dir, 'hang.pids'), 'utf8').split('\n').filter(Boolean).map(Number) } catch {}
  for (const pid of pids) {
    try { process.kill(-pid, 'SIGKILL') } catch {}
    try { process.kill(pid, 'SIGKILL') } catch {}
  }
}

// A program `name` in `bin` that never answers, the given way.
export function hangProgram(bin, name, kind) {
  const pids = JSON.stringify(hangPids(bin))
  const text = {
    node: `#!${process.execPath}\nrequire('fs').appendFileSync(${pids}, process.pid + '\\n')\nsetInterval(() => {}, 1000)\n`,
    sh: `#!/bin/sh\necho $$ >> ${pids}\n${SLEEP} 600\n`,
    trap: `#!${process.execPath}\nrequire('fs').appendFileSync(${pids}, process.pid + '\\n')\nprocess.on('SIGTERM', () => {})\nsetInterval(() => {}, 1000)\n`,
  }[kind]
  if (!text) throw new Error(`no such hang: ${kind}`)
  const file = join(bin, name)
  writeFileSync(file, text, { mode: 0o755 })
  chmodSync(file, 0o755)
  return file
}

// The part every fake shares: its log of calls (argv, cwd and environment, one JSON line a call),
// and the three hangs, written into a node program.
const common = (log, bin) => `const fs = require('fs')
const { spawn } = require('child_process')
const args = process.argv.slice(2)
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, cwd: process.cwd(), env: process.env }) + '\\n')
const hang = kind => {
  fs.appendFileSync(${JSON.stringify(hangPids(bin))}, process.pid + '\\n')
  if (kind === 'trap') process.on('SIGTERM', () => {})
  // its own child holds the pipe: this program dies at SIGTERM, the sleep goes on
  if (kind === 'sh') fs.appendFileSync(${JSON.stringify(hangPids(bin))}, spawn(${JSON.stringify(SLEEP)}, ['600'], { stdio: 'inherit' }).pid + '\\n')
  setInterval(() => {}, 1000)
}
const HANGS = ${JSON.stringify(HANGS)}
`
// The calls a fake's log holds: [{ args, cwd, env }].
const callsOf = log => () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [])

function writeProgram(file, text) {
  writeFileSync(file, text, { mode: 0o755 })
  chmodSync(file, 0o755)
}

// --- claude ---

// A `claude` whose `--version` answers as Claude Code does ("2.1.318 (Claude Code)"). `mode`: ok,
// fail (exit 1, a line on stderr), odd (an answer that is no version), or one of HANGS.
export function fakeClaude(bin, { mode = 'ok', version = '2.1.318', log = join(bin, '..', 'claude.log') } = {}) {
  writeProgram(join(bin, 'claude'), `#!${process.execPath}
${common(log, bin)}
const mode = ${JSON.stringify(mode)}
if (HANGS.includes(mode)) hang(mode)
else if (mode === 'fail') { console.error('claude: something went wrong'); process.exit(1) }
else if (mode === 'odd') { console.log('Welcome! Some made-up words that are no version at all, and more of them'); process.exit(0) }
else if (args[0] === '--version') { console.log(${JSON.stringify(version)} + ' (Claude Code)'); process.exit(0) }
else { console.error('the fake claude answers --version only'); process.exit(2) }
`)
  return { calls: callsOf(log) }
}

// --- gcx ---

export const GCX_VERSION = 'gcx version 1.9.1 built from 0123456789abcdef0123456789abcdef01234567 on 2026-01-01T00:00:00Z'
// What `gcx config view -o json` printed for a user file holding one stack and its context, the
// token redacted as gcx redacts it; the server and the context's name made up.
export const GCX_VIEW = {
  version: 1,
  stacks: { 'made-up': { grafana: { server: 'https://made-up-stack.example', token: '**REDACTED**', 'org-id': 1 } } },
  contexts: { 'made-up': { stack: 'made-up' } },
  'current-context': 'made-up',
  diagnostics: { telemetry: 'disabled' },
  credentials: { keychain: 'off' },
}
// The same for a stack signed in through the browser, as gcx 1.9.1's login keeps it: auth-method
// oauth, both sign-in fields redacted, the address gcx's sign-in goes through, and no token.
export const GCX_VIEW_BROWSER = {
  ...GCX_VIEW,
  stacks: { 'made-up': { grafana: { server: 'https://made-up-stack.example', 'auth-method': 'oauth', 'oauth-token': '**REDACTED**', 'oauth-refresh-token': '**REDACTED**', 'proxy-endpoint': 'https://made-up-assistant.grafana.net' } } },
}
// The user file gcx writes when a config command finds no layer: 61 bytes, mode 600.
export const GCX_FIRST_FILE = 'version: 1\ncontexts:\n  default: {}\ncurrent-context: default\n'

// A `gcx`, answering as gcx 1.9.1 does:
// - `--version`: its version line;
// - `config path -o json`: the layers it reads, each as gcx types it: GCX_CONFIG alone (explicit)
//   when set; else `.gcx.yaml` in its working folder (local), the user file in gcx's order, the
//   first found of ~/.config/gcx/config.yaml and XDG_CONFIG_HOME's gcx/config.yaml (user), the
//   system files under each of XDG_CONFIG_DIRS or /etc/xdg (system);
// - `config view -o json`: `view`; `config current-context`: the view's current context;
// - any config command that finds no layer first writes the user file in ~/.config/gcx, as the
//   real one does.
// `mode`: ok, fail (exit 1), stderr (exit 1 naming the view's server and current context, as a
// failing gcx may), or one of HANGS; `modes` may give one of those to a single call, keyed by its
// words ('--version', 'config path', 'config view').
export function fakeGcx(bin, { mode = 'ok', modes = {}, version = GCX_VERSION, view = GCX_VIEW, log = join(bin, '..', 'gcx.log') } = {}) {
  writeProgram(join(bin, 'gcx'), `#!${process.execPath}
${common(log, bin)}
const path = require('path')
const e = process.env
const view = ${JSON.stringify(view)}
const key = args[0] === '--version' ? '--version' : args.slice(0, 2).join(' ')
const mode = ${JSON.stringify(modes)}[key] ?? ${JSON.stringify(mode)}
const there = f => { try { return fs.statSync(f).isFile() } catch { return false } }
const homeFile = path.join(e.HOME || '/nonexistent', '.config', 'gcx', 'config.yaml')
const userFile = [homeFile, ...(e.XDG_CONFIG_HOME ? [path.join(e.XDG_CONFIG_HOME, 'gcx', 'config.yaml')] : [])].find(there) ?? homeFile
const layers = () => {
  if (e.GCX_CONFIG) return there(e.GCX_CONFIG) ? [{ path: e.GCX_CONFIG, type: 'explicit', priority: 0 }] : []
  const out = []
  const local = path.join(process.cwd(), '.gcx.yaml')
  if (there(local)) out.push({ path: local, type: 'local', priority: 1 })
  if (there(userFile)) out.push({ path: userFile, type: 'user', priority: 2 })
  for (const d of (e.XDG_CONFIG_DIRS || '/etc/xdg').split(':').filter(Boolean)) {
    const f = path.join(d, 'gcx', 'config.yaml')
    if (there(f)) out.push({ path: f, type: 'system', priority: 3 })
  }
  return out.map(l => ({ ...l, modified: '2026-01-01 00:00:00' }))
}
if (HANGS.includes(mode)) hang(mode)
else if (mode === 'fail') { console.error('Error: something went wrong'); process.exit(1) }
else if (mode === 'stderr') { console.error('Error: context "' + view['current-context'] + '": ' + Object.values(view.stacks ?? {}).map(s => s.grafana?.server).join(', ') + ' did not answer'); process.exit(1) }
else if (args[0] === '--version') { console.log(${JSON.stringify(version)}); process.exit(0) }
else if (args[0] === 'config') {
  if (!layers().length) {
    fs.mkdirSync(path.dirname(userFile), { recursive: true })
    fs.writeFileSync(userFile, ${JSON.stringify(GCX_FIRST_FILE)}, { mode: 0o600 })
  }
  if (args[1] === 'path') console.log(JSON.stringify(layers(), null, 2))
  else if (args[1] === 'view') console.log(JSON.stringify(view, null, 2))
  else if (args[1] === 'current-context') console.log(view['current-context'] ?? 'default')
  else { console.error('the fake gcx answers config path, view and current-context only'); process.exit(2) }
  process.exit(0)
}
else { console.error('the fake gcx answers --version and config only'); process.exit(2) }
`)
  return { calls: callsOf(log), userFile: home => join(home, '.config', 'gcx', 'config.yaml') }
}

// --- docker, as doctor and setup ask it ---

// The line the docker client writes with no daemon to talk to (seen with the socket missing).
export const NO_DAEMON = 'failed to connect to the docker API at unix:///var/run/docker.sock; check if the path is correct and if the daemon is running: dial unix /var/run/docker.sock: connect: no such file or directory'
// The line a shell outside the docker group gets, as the client writes it; and with a capital.
export const REFUSED = 'permission denied while trying to connect to the docker API at unix:///var/run/docker.sock'

// A `docker` for the questions doctor and setup ask: `compose version`, `info`, `volume ls`. Each
// takes its own mode: `compose` ok, fail or a hang; `info` ok, nodaemon, refuse, Refuse (the same
// line with a capital), fail or a hang; `volumes` a list of names `volume ls` lists when they match
// its name= filter, fail, or a hang. `absent: true` writes no docker at all; `dangling: true` makes
// `docker` a link to a path that is not there, and `linked: true` a link to the program, written
// beside the bin, as Docker Desktop's `docker` in WSL is a link into its own folder.
export function fakeDocker(bin, { compose = 'ok', info = 'ok', volumes = [], absent = false, dangling = false, linked = false, log = join(bin, '..', 'docker.log') } = {}) {
  if (absent) return { calls: callsOf(log) }
  if (dangling) {
    symlinkSync(join(bin, '..', 'made-up-docker-desktop', 'docker'), join(bin, 'docker'))
    return { calls: callsOf(log) }
  }
  const at = linked ? join(bin, '..', 'docker-desktop', 'docker') : join(bin, 'docker')
  if (linked) mkdirSync(dirname(at), { recursive: true })
  writeProgram(at, `#!${process.execPath}
${common(log, bin)}
const step = (mode, ok) => {
  if (HANGS.includes(mode)) return hang(mode)
  if (mode === 'fail') { console.error('docker: something went wrong'); process.exit(1) }
  ok()
}
if (args[0] === 'compose' && args[1] === 'version') step(${JSON.stringify(compose)}, () => { console.log('Docker Compose version v5.7.0'); process.exit(0) })
else if (args[0] === 'info') {
  const mode = ${JSON.stringify(info)}
  if (mode === 'nodaemon') { console.error(${JSON.stringify(NO_DAEMON)}); process.exit(1) }
  if (mode === 'refuse') { console.error(${JSON.stringify(REFUSED)}); process.exit(1) }
  if (mode === 'Refuse') { console.error(${JSON.stringify(REFUSED[0].toUpperCase() + REFUSED.slice(1))}); process.exit(1) }
  step(mode, () => { console.log('29.9.3'); process.exit(0) })
}
else if (args[0] === 'volume' && args[1] === 'ls') {
  const volumes = ${JSON.stringify(volumes)}
  step(Array.isArray(volumes) ? 'ok' : volumes, () => {
    const name = (args.find(a => a.startsWith('name=')) ?? 'name=').slice(5)
    for (const v of volumes) if (v.includes(name)) console.log(v)
    process.exit(0)
  })
}
else { console.error('the fake docker answers compose version, info and volume ls only'); process.exit(2) }
`)
  if (linked) symlinkSync(at, join(bin, 'docker'))
  return { calls: callsOf(log) }
}

// --- the read logger ---

// A module that, loaded with --import (through NODE_OPTIONS, which every node child inherits, after
// the guard), writes down to `log` each open or read of a path in `watched` or under one of them:
// readFileSync, openSync, readFile, open, createReadStream, and fs.promises' readFile and open.
// `{ nodeOptions, reads() }`: reads() gives [{ pid, how, path }].
export function readLogger(dir, watched) {
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'watch-reads.mjs')
  const log = join(dir, 'reads.log')
  writeFileSync(log, '')
  writeFileSync(file, `import fs from 'node:fs'
import { resolve, sep } from 'node:path'
import { syncBuiltinESMExports } from 'node:module'
const watched = ${JSON.stringify(watched)}
const hit = p => {
  if (typeof p !== 'string' && !(p instanceof URL) && !Buffer.isBuffer(p)) return false
  const s = resolve(p instanceof URL ? decodeURIComponent(p.pathname) : String(p))
  return watched.some(w => s === w || s.startsWith(w + sep))
}
const note = (how, p) => { if (hit(p)) fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ pid: process.pid, how, path: String(p) }) + '\\n') }
for (const name of ['readFileSync', 'openSync', 'readFile', 'open', 'createReadStream']) {
  const real = fs[name]
  fs[name] = function (p, ...rest) { note(name, p); return real.call(this, p, ...rest) }
}
for (const name of ['readFile', 'open']) {
  const real = fs.promises[name]
  fs.promises[name] = function (p, ...rest) { note('promises.' + name, p); return real.call(this, p, ...rest) }
}
syncBuiltinESMExports()
`)
  return {
    nodeOptions: guarded(`--import=${pathToFileURL(file).href}`),
    reads: () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)),
  }
}

// --- the command, as a child ---

// The command run with `args` in `env` alone (no variable of the spec's own), stdin closed.
export function cli(args, env, { node = [] } = {}) {
  return new Promise(done => {
    const child = spawn(process.execPath, [...node, CLI, ...args], { env, cwd: ROOT })
    child.stdin.end()
    let out = ''
    let err = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('close', code => done({ code, out, err }))
  })
}
export const cliSync = (args, env) => {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env, cwd: ROOT })
  return { code: r.status, out: r.stdout, err: r.stderr }
}

// --- free ports, what the stores keep, a cache of programs and a wait, shared with the Grafana specs ---

// Where the machine's temporary ports begin: the ones an outgoing connection or a listen on port 0 is given.
export const TEMPORARY_FROM = (() => {
  try { return Number(readFileSync('/proc/sys/net/ipv4/ip_local_port_range', 'utf8').trim().split(/\s+/)[0]) || 32768 } catch { return 32768 }
})()

// Every port a stack at `offset` takes: the stack's own and Alloy's.
export const portsAt = offset => [...Object.values(ports({ SKYGGN_GRAFANA_OFFSET: String(offset) })), ALLOY_PORT.base + Number(offset)]

// The ports of the stacks a CI run holds while its specs run: the offsets SKYGGN_SPEC_HELD_OFFSETS
// lists, a comma list (spec_run in scripts/ci/lib.sh sets it). An offset that is no whole number throws.
export function heldPorts(env = process.env) {
  const out = new Set()
  for (const offset of (env.SKYGGN_SPEC_HELD_OFFSETS ?? '').split(',').map(s => s.trim()).filter(Boolean)) {
    if (!/^\d+$/.test(offset)) throw new Error(`SKYGGN_SPEC_HELD_OFFSETS holds ${offset}, not an offset`)
    for (const port of portsAt(offset)) out.add(port)
  }
  return out
}

// Whether a stack at `offset` would take a port of one the run holds.
export const meetsHeld = (offset, held) => portsAt(offset).some(port => held.has(port))

// The blocks both takers give: `count` offsets ten apart from `from`, every port of each (the highest is
// Alloy's, 12345 past the offset) below the temporary ports and below 60000, so no port the system
// picks for another program can be one of them. The walk steps `step` blocks at a time, a step that
// shares no factor with `count`, so it meets every block, and blocks next to each other (which share
// ports) are not looked at one after another.
const gcd = (a, b) => (b ? gcd(b, a % b) : a)
const blocksBelow = top => {
  const count = Math.floor((Math.min(top, 60000) - 12346 - 14000) / 10)
  return { from: 14000, count, step: [13, 11, 7, 1].find(s => gcd(s, count) === 1) }
}
export const BLOCKS = blocksBelow(TEMPORARY_FROM)

// Spec files run side by side, and a port bound to be looked at is free again a moment later: two
// of them could be given blocks that share a port. So each port of a block given out is claimed by a
// file named for it in CLAIMS, made only where none is, holding `<pid> <start>`: the start is the
// process's start time, field 22 of /proc/<pid>/stat, or nothing where there is no /proc (macOS). A
// claim is taken over when its pid has ended or its start time is another's (the pid was given to a
// new process); this process's claims go when it exits. One folder for each user, who alone may
// write it: made so, and refused when it is a link, another's, or written by others.
export const CLAIMS = join('/tmp', `skyggn-spec-ports-${process.getuid?.() ?? 'all'}`)
const claimed = new Set()
// Why the folder `dir`, whose lstat is `st`, may not hold the claims of user `uid`, or null.
// Owner and mode are read only where there are users (`uid` given).
export function claimsWrong(dir, st, uid) {
  if (st.isSymbolicLink()) return `${dir} is a link: the port claims are kept only in a folder; remove it, then run the specs again`
  if (!st.isDirectory()) return `${dir} is no folder: remove it, then run the specs again`
  if (uid === undefined) return null
  if (st.uid !== uid) return `${dir} belongs to user ${st.uid}, not ${uid}: remove it, then run the specs again`
  if (st.mode & 0o022) return `${dir} can be written by others (mode ${(st.mode & 0o777).toString(8)}): remove it, then run the specs again`
  return null
}
const claimsChecked = new Set()
function claimsFolder(dir) {
  if (claimsChecked.has(dir)) return
  try { mkdirSync(dir, { recursive: true, mode: 0o700 }) } catch (e) { if (e.code !== 'EEXIST' && e.code !== 'ENOTDIR') throw e }
  const wrong = claimsWrong(dir, lstatSync(dir), process.getuid?.())
  if (wrong) throw new Error(wrong)
  claimsChecked.add(dir)
}
// A process's start time, read after the last closing parenthesis (the program's name may hold one),
// or undefined where there is no /proc or no such process.
export function startOf(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]
  } catch { return undefined }
}
const PROC = existsSync('/proc/self/stat')
// What this process writes in its claims.
export const OWN_CLAIM = `${process.pid} ${startOf(process.pid) ?? ''}`.trim() + '\n'
const ended = pid => { try { process.kill(pid, 0); return false } catch (e) { return e.code === 'ESRCH' } }
// Whether the claim `text` may be taken over: its pid has ended, or (with /proc) runs with another start
// time. One being written (empty) or unread is held.
function stale(text) {
  const [pid, start] = text.trim().split(' ')
  if (!/^[1-9]\d*$/.test(pid ?? '')) return false
  if (ended(Number(pid))) return true
  return PROC && start !== undefined && startOf(pid) !== start
}
// Claims one port's file: made where none is, or taken over from a stale claim. Two takers may read
// the same stale claim, so the taker renames the file to a name of its own (one rename alone wins),
// and goes on only if the renamed file still holds the claim it read; else it was a fresh claim made
// in between, and is put back.
function claimPort(file) {
  for (let i = 0; i < 3; i++) {
    try {
      writeFileSync(file, OWN_CLAIM, { flag: 'wx' })
      return true
    } catch (e) { if (e.code !== 'EEXIST') return false }
    let seen
    try { seen = readFileSync(file, 'utf8') } catch { continue }
    if (!stale(seen)) return false
    const mine = `${file}.taken.${process.pid}.${Math.random().toString(36).slice(2)}`
    try { renameSync(file, mine) } catch { continue }
    let got
    try { got = readFileSync(mine, 'utf8') } catch {}
    if (got !== seen) { try { linkSync(mine, file) } catch {} }
    rmSync(mine, { force: true })
    if (got !== seen) return false
  }
  return false
}
// Takes out a claim of this process's own, and no other.
function dropClaim(file) {
  try { if (readFileSync(file, 'utf8') === OWN_CLAIM) rmSync(file, { force: true }) } catch {}
  claimed.delete(file)
}
process.on('exit', () => { for (const f of claimed) dropClaim(f) })
// Claims every port of a stack at `offset` in the folder `dir`, or none: returns the files, or undefined.
// A block is taken when any of its ports is claimed: blocks whose offsets differ by 100, 200, 1150 and
// more share ports.
function claim(offset, dir) {
  const files = []
  for (const port of portsAt(offset)) {
    const file = join(dir, String(port))
    if (!claimPort(file)) return unclaim(files)
    files.push(file)
    claimed.add(file)
  }
  return files
}
function unclaim(files) {
  for (const f of files) dropClaim(f)
}

// Whether every port of `list` is free now: one short child binds them all on 127.0.0.1 and exits,
// so the takers stay synchronous (cleanEnv and the specs that take a quiet offset at load are).
const BIND = "const net=require('node:net');let n=process.argv.length-1;for(const p of process.argv.slice(1)){const s=net.createServer();s.once('error',()=>process.exit(1));s.listen({port:Number(p),host:'127.0.0.1',exclusive:true},()=>{if(--n===0)process.exit(0)})}"
const bindsFree = list => spawnSync(process.execPath, ['-e', BIND, ...list.map(String)], { env: {}, stdio: 'ignore', timeout: 10_000 }).status === 0

// The one taker. It walks every block from a random start (`random`), passes over a block that meets
// a held stack's ports (none of them bound yet: a stack check in another lane may start that stack
// while the spec runs) or one this process gave back, claims every port of the block, binds each
// once to see it free, and gives the claim back on any port in use. A block stays claimed until the
// process ends, or until giveBack.
const given = new Map()
const spent = new Set()
function take(what, { claims = CLAIMS, env = process.env, random = Math.random } = {}) {
  claimsFolder(claims)
  const held = heldPorts(env)
  const { from, count, step } = BLOCKS
  if (count < 1) throw new Error('no room for a block of ports below the temporary ones')
  const first = Math.floor(random() * count)
  for (let i = 0; i < count; i++) {
    const offset = from + ((first + i * step) % count) * 10
    if (meetsHeld(offset, held) || meetsHeld(offset, spent)) continue
    const files = claim(offset, claims)
    if (!files) continue
    if (bindsFree(portsAt(offset))) {
      given.set(`${claims}\n${offset}`, files)
      return String(offset)
    }
    unclaim(files)
  }
  throw new Error(`no ${what} ports: every block the specs may take has a port in use, or one claimed in ${claims} by spec processes that still run, as when the specs run twice at once on one machine`)
}

// An offset whose ports nobody in these specs listens on; the command only binds them for a moment,
// and the tests of a file run one at a time. One block for each process (and each folder of claims),
// claimed at the first call and the same after. `claims` is the folder of claims: the shared one
// unless a spec hands one of its own; `random` picks where the walk begins.
const quiet = new Map()
export function quietOffset(claims = CLAIMS, random = Math.random) {
  if (!quiet.has(claims)) quiet.set(claims, take('quiet', { claims, random }))
  return quiet.get(claims)
}

// A free block of ports for a spec's own `up`: a block of its own, never one given before in this process.
// `random` picks where the walk begins; `claims` is the folder of claims, as quietOffset's.
export async function freeOffset(env = process.env, random = Math.random, claims = CLAIMS) {
  return take('free', { claims, env, random })
}

// Hands a block freeOffset gave back to the other spec files, once a bind shows every port of it free;
// this process never takes it again. It stays claimed until the process ends while a port is in use.
export function giveBack(offset, claims = CLAIMS) {
  const key = `${claims}\n${offset}`
  const files = given.get(key)
  if (!files || quiet.get(claims) === String(offset) || !bindsFree(portsAt(offset))) return false
  for (const port of portsAt(offset)) spent.add(port)
  unclaim(files)
  given.delete(key)
  return true
}

// What the three stores answer about what they keep, keyed by path, as Prometheus, Loki and Tempo
// write it; a store handed no value keeps 7 days. Also written into the stub docker.
export function keepAnswers(days, hours) {
  const d = Number(days) || 7
  const h = Number(hours) || d * 24
  return {
    '/api/v1/status/flags': JSON.stringify({ status: 'success', data: { 'storage.tsdb.retention.time': `${d}d` } }),
    '/config': `table_manager:\n  retention_period: 0s\nlimits_config:\n  retention_period: ${d * 24}h\n  max_query_length: 0s\n`,
    '/status/config': `backend_worker:\n  compaction:\n    block_retention: ${h}h0m0s\n`,
  }
}

// A cache whose every service program is a copy of bash, so a process started from it is, by its
// /proc/<pid>/exe, that service's own program: the builds of `system` (this machine's unless named;
// none where the native stack does not run).
export function fakeCache(dir, { alloy = true, system } = {}) {
  const cache = join(dir, 'cache')
  for (const v of [...versionsOf(system), ...(alloy ? [alloyOf(system)] : [])].filter(Boolean)) {
    const bin = join(cache, v.id, v.bin)
    mkdirSync(dirname(bin), { recursive: true })
    copyFileSync('/bin/bash', bin)
    chmodSync(bin, 0o755)
  }
  return cache
}

// A promise that settles after `ms` milliseconds.
export const pause = ms => new Promise(done => setTimeout(done, ms))

// --- a stack, Docker's and the native one, as setup, start-way and status --json use it ---

// Answers 200 on each service's readiness port at `offset`, as a stack run by Docker does; `skip`
// leaves services out. Loki's last-record question gets `lastAt` (milliseconds) as its one record,
// else no record. No pid file is written: this command started none of them.
export async function strangerStack(offset, { skip = [], keep, lastAt } = {}) {
  const ps = ports({ SKYGGN_GRAFANA_OFFSET: offset })
  const keys = { prometheus: 'prometheus', loki: 'loki', tempo: 'tempo', otelcol: 'otlpHttp', grafana: 'grafana' }
  const servers = []
  const lokiAnswer = lastAt ? JSON.stringify({ data: { result: [{ stream: {}, values: [[`${BigInt(lastAt) * 1000000n}`, 'a record']] }] } }) : JSON.stringify({ data: { result: [] } })
  for (const [s, key] of Object.entries(keys)) {
    if (skip.includes(s)) continue
    const server = createHttpServer((req, res) => {
      req.resume()
      res.setHeader('content-type', 'application/json')
      const told = keep ? keepAnswers(keep)[req.url] : undefined
      res.end(told ?? (req.url.startsWith('/loki/api/v1/query_range') ? lokiAnswer : req.url.startsWith('/loki/') ? JSON.stringify({ data: { result: [] } }) : '{}'))
    })
    await new Promise(done => server.listen(ps[key], '127.0.0.1', done))
    servers.push(server)
  }
  return () => servers.forEach(x => x.close())
}

const killAll = pids => pids.forEach(pid => { try { process.kill(-pid, 'SIGKILL') } catch {} try { process.kill(pid, 'SIGKILL') } catch {} })

// A `docker` that writes down what it was asked and answers as `mode` says: `ok`, `refuse`,
// `nodaemon`, `nocompose`. Its `compose up -d` starts a process that answers on each readiness port
// the command handed it, and its `compose down` ends it; `compose ps` names a container while one
// runs. With `absent`, the folder holds no docker at all. Written into `bin` (default `<dir>/bin`).
export function stubDocker(dir, mode, bin = join(dir, 'bin')) {
  mkdirSync(bin, { recursive: true })
  const log = join(dir, 'docker.log')
  const pids = join(dir, 'docker.pids')
  writeFileSync(log, '')
  writeFileSync(pids, '')
  // `dangling`: a docker that is a link to a path that is not there; `linked-<mode>`: a link to the
  // program of that mode, written beside the bin, as Docker Desktop's in WSL is
  const linked = mode.startsWith('linked-')
  const at = linked ? join(dir, 'docker-desktop', 'docker') : join(bin, 'docker')
  if (mode === 'dangling') symlinkSync(join(dir, 'made-up-docker-desktop', 'docker'), join(bin, 'docker'))
  else if (mode !== 'absent') {
    if (linked) mkdirSync(dirname(at), { recursive: true })
    writeProgram(at, `#!${process.execPath}
const fs = require('fs')
const { spawn } = require('child_process')
const keepAnswers = ${keepAnswers.toString()}
const args = process.argv.slice(2)
const e = process.env
const mode = ${JSON.stringify(mode.replace(/^linked-/, ''))}
fs.appendFileSync(${JSON.stringify(log)}, args.join(' ') + '\\n')
if (args[0] === 'compose' && args[1] === 'version') {
  if (mode === 'nocompose') { console.error("docker: 'compose' is not a docker command."); process.exit(1) }
  console.log('Docker Compose version v5.7.0'); process.exit(0)
}
if (args[0] === 'info') {
  if (mode === 'refuse') { console.error('permission denied while trying to connect to the docker API at unix:///var/run/docker.sock'); process.exit(1) }
  if (mode === 'nodaemon') { console.error('Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?'); process.exit(1) }
  console.log('29.9.3'); process.exit(0)
}
if (args.includes('config')) process.exit(0)
if (args[0] === 'image') process.exit(1)
const published = ${JSON.stringify(pids)} + '.published'
const labels = ${JSON.stringify(pids)} + '.labels'
const identityLabel = ${JSON.stringify(pids)} + '.identity'
// the folder each container of a project was made from, running or stopped, as compose labels it
// (com.docker.compose.project.working_dir): the folder of the first file this stub's own up was
// handed, or what a spec wrote with madeIn; STUB_PS_A_FAIL makes the question fail
const madeFrom = ${JSON.stringify(pids)} + '.made'
if (args[0] === 'ps' && args.includes('-a')) {
  if (e.STUB_PS_A_FAIL) { console.error('Error response from daemon: something went wrong'); process.exit(1) }
  const asked = (args.find(a => a.startsWith('label=com.docker.compose.project=')) ?? '').slice('label=com.docker.compose.project='.length)
  const rows = fs.existsSync(madeFrom) ? fs.readFileSync(madeFrom, 'utf8').split('\\n').filter(Boolean).map(r => r.split('\\t')) : []
  for (const [p, folder] of rows) if (p === asked) for (let i = 0; i < 5; i++) console.log(folder)
  process.exit(0)
}
if (args[0] === 'ps' && args.includes('--filter')) {
  const file = args.join(' ').includes('skyggn.identity') ? identityLabel : labels
  if (fs.existsSync(file)) process.stdout.write(fs.readFileSync(file, 'utf8'))
  process.exit(0)
}
if (args[0] === 'ps') {
  if (fs.existsSync(published)) process.stdout.write(fs.readFileSync(published, 'utf8'))
  process.exit(0)
}
const started = () => fs.readFileSync(${JSON.stringify(pids)}, 'utf8').split('\\n').filter(Boolean).map(Number)
const volumes = ${JSON.stringify(pids)} + '.volumes'
const project = args.includes('-p') ? args[args.indexOf('-p') + 1] : 'skyggn-grafana'
const listed = () => (fs.existsSync(volumes) ? fs.readFileSync(volumes, 'utf8').split('\\n').filter(Boolean) : [])
if (args[0] === 'volume' && args[1] === 'ls') {
  const name = (args.find(a => a.startsWith('name=')) ?? 'name=').slice(5)
  for (const v of listed()) if (v.includes(name)) console.log(v)
  process.exit(0)
}
const withOverride = args.some(a => a.endsWith('docker-compose.alloy.yml'))
if (args.includes('ps')) { if (started().length) console.log('0123abcd'); process.exit(0) }
if (args.includes('down')) {
  for (const pid of started()) { try { process.kill(-pid, 'SIGKILL') } catch {} try { process.kill(pid, 'SIGKILL') } catch {} }
  const until = Date.now() + 5000
  const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
  while (Date.now() < until && started().some(alive)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
  fs.writeFileSync(${JSON.stringify(pids)}, '')
  fs.rmSync(published, { force: true })
  fs.rmSync(labels, { force: true })
  fs.rmSync(identityLabel, { force: true })
  fs.rmSync(madeFrom, { force: true })
  process.exit(0)
}
if (args.includes('up')) {
  const ports = [e.SKYGGN_GRAFANA_PORT, e.SKYGGN_GRAFANA_OTLP_HTTP_PORT, e.SKYGGN_GRAFANA_PROMETHEUS_PORT, e.SKYGGN_GRAFANA_LOKI_PORT, e.SKYGGN_GRAFANA_TEMPO_PORT, ...(e.SKYGGN_GRAFANA_ALLOY_PORT ? [e.SKYGGN_GRAFANA_ALLOY_PORT] : [])]
  for (const pid of started()) { try { process.kill(-pid, 'SIGKILL') } catch {} }
  fs.writeFileSync(${JSON.stringify(pids)}, '')
  const server = "const h = require('http'); const answer = " + JSON.stringify(keepAnswers(e.SKYGGN_GRAFANA_RETENTION_DAYS, e.SKYGGN_GRAFANA_RETENTION_HOURS)) + "; for (const p of " + JSON.stringify(ports) + ") { const s = h.createServer((q, r) => { q.resume(); r.setHeader('content-type', 'application/json'); r.end(answer[q.url] ?? (q.url.startsWith('/loki/') ? JSON.stringify({ data: { result: [] } }) : '{}')) }); const go = () => s.listen(Number(p), '127.0.0.1'); s.on('error', () => setTimeout(go, 50)); go() }"
  const child = spawn(process.execPath, ['-e', server], { detached: true, stdio: 'ignore' })
  child.unref()
  fs.appendFileSync(${JSON.stringify(pids)}, child.pid + '\\n')
  const made = [...new Set([...listed(), ...['prometheus', 'loki', 'tempo', 'grafana'].map(v => project + '_' + v), ...(withOverride ? [project + '_alloy'] : [])])]
  fs.writeFileSync(volumes, made.map(v => v + '\\n').join(''))
  fs.writeFileSync(labels, ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana'].map(s => s + '\\t' + (e['SKYGGN_GRAFANA_CONF_' + s.toUpperCase()] ?? '') + '\\n').join(''))
  fs.writeFileSync(identityLabel, 'otelcol\\t' + (e.SKYGGN_GRAFANA_IDENTITY || 'drop') + '\\n')
  const at = args.indexOf('-p')
  fs.writeFileSync(published, (at >= 0 ? args[at + 1] : 'skyggn-grafana') + '\\t' + ports.map(p => '127.0.0.1:' + p + '->3000/tcp').join(', ') + '\\n')
  // compose labels each container with the folder of the first file it was handed
  const first = args[args.indexOf('-f') + 1]
  fs.writeFileSync(madeFrom, (at >= 0 ? args[at + 1] : 'skyggn-grafana') + '\\t' + require('path').dirname(first) + '\\n')
}
process.exit(0)
`)
    if (linked) symlinkSync(at, join(bin, 'docker'))
  }
  return {
    log: () => readFileSync(log, 'utf8'),
    stop: () => killAll(readFileSync(pids, 'utf8').split('\n').filter(Boolean).map(Number)),
    // the project's containers, running or not, as made from `folder`: another folder's up, say
    madeIn: (folder, project = 'skyggn-grafana') => writeFileSync(`${pids}.made`, `${project}\t${folder}\n`),
  }
}

// The native stack for real but for the programs: the command runs with a loader that has each
// program of the fake cache run a small server in its place, still as that program, so `up`, the
// pid files and `down` work as they do. `run(args, env)` runs the command so; `loader` is the module.
export function servedStack(dir) {
  const serve = join(dir, 'serve.mjs')
  const starts = join(dir, 'starts.log')
  writeFileSync(starts, '')
  writeFileSync(serve, `import { createServer } from 'node:http'
import { appendFileSync, readFileSync } from 'node:fs'
const [bin, ...args] = process.argv.slice(2)
const service = ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana', 'alloy'].find(s => bin.includes('/' + s + '-'))
const arg = p => args.find(a => a.startsWith(p))?.slice(p.length)
const conf = p => readFileSync(arg(p), 'utf8')
const port = {
  prometheus: () => arg('--web.listen-address=').split(':').pop(),
  loki: () => /http_listen_port: (\\d+)/.exec(conf('-config.file='))[1],
  tempo: () => /http_listen_port: (\\d+)/.exec(conf('-config.file='))[1],
  otelcol: () => /http:\\s*\\n\\s*endpoint: [\\d.]+:(\\d+)/.exec(conf('--config=file:'))[1],
  grafana: () => process.env.GF_SERVER_HTTP_PORT,
  alloy: () => process.env.SKYGGN_GRAFANA_OTLP_HTTP_PORT,
}[service]()
if (service === 'alloy') {
  createServer((q, r) => { q.resume(); let m = ''; try { m = readFileSync(process.env.SKYGGN_SPEC_METRICS, 'utf8') } catch {} r.end(q.url === '/metrics' ? m : 'Alloy is ready.') })
    .listen(Number(arg('--server.http.listen-addr=').split(':').pop()), '127.0.0.1')
}
const answer = {
  prometheus: { '/api/v1/status/flags': () => JSON.stringify({ data: { 'storage.tsdb.retention.time': arg('--storage.tsdb.retention.time=') } }) },
  loki: { '/config': () => conf('-config.file=') },
  tempo: { '/status/config': () => conf('-config.file=') },
}[service] ?? {}
const path = q => q.url.split('?')[0]
const names = q => path(q).endsWith('/values') ? (path(q).startsWith('/api/v2/search/tag/') ? '{"tagValues":[]}' : path(q).includes('/label/') ? (service === 'loki' ? '{"status":"success"}' : '{"status":"success","data":[]}') : undefined) : undefined
createServer((q, r) => { q.resume(); r.end(answer[q.url]?.() ?? names(q) ?? (q.url.startsWith('/loki/') ? '{"data":{"result":[]}}' : '{}')) })
  .listen(Number(port), '127.0.0.1', () => appendFileSync(${JSON.stringify(starts)}, service + '\\n'))
`)
  const loader = join(dir, 'served.mjs')
  writeFileSync(loader, `import cp from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
const real = cp.spawn
const cache = process.env.SKYGGN_GRAFANA_CACHE + '/'
cp.spawn = (bin, args, opts) => (String(bin).startsWith(cache)
  ? real(bin, ['-c', '"$1" "$2" "$0" "\${@:3}" & wait', bin, ${JSON.stringify(process.execPath)}, ${JSON.stringify(serve)}, ...args], opts)
  : real(bin, args, opts))
syncBuiltinESMExports()
`)
  return {
    loader,
    run: (args, env, node = []) => cli(args, env, { node: ['--import', pathToFileURL(loader).href, ...node] }),
    starts: () => readFileSync(starts, 'utf8').trim().split('\n').filter(Boolean),
  }
}

// Every pid of the native stack's run folder, for a spec to end what it started.
export function stackPids(data) {
  const run = join(data, 'run')
  if (!existsSync(run)) return []
  return ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana', 'gpu'].flatMap(s => {
    try { return [Number(readFileSync(join(run, `${s}.pid`), 'utf8'))] } catch { return [] }
  }).filter(n => n > 0)
}
export const endAll = killAll

// --- doctor's scratch machine, and doctor run as a program ---

// How long doctor waits on each child (SKYGGN_DOCTOR_WAIT_MS), in milliseconds: room for a child that answers
// on a slow, busy processor, and less than a run's limit, so a child that never answers still ends the run.
export const WAIT = 10000

// A folder holding a copy of this folder's manifest and an empty command, its own home, and fakes.
export function world() {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-doctor-spec-'))
  const root = join(dir, 'skyggn')
  mkdirSync(join(root, '.claude-plugin'), { recursive: true })
  mkdirSync(join(root, 'scripts'), { recursive: true })
  copyFileSync(join(ROOT, '.claude-plugin', 'plugin.json'), join(root, '.claude-plugin', 'plugin.json'))
  writeFileSync(join(root, 'scripts', 'grafana.mjs'), '#!/usr/bin/env node\n', { mode: 0o755 })
  const env = cleanEnv(dir)
  return { dir, root, env, home: env.HOME, bin: env.PATH, done: () => { endHangs(dir); rmSync(dir, { recursive: true, force: true }) } }
}

// gcx's user file, as gcx writes one: mode 600 unless told.
export function userFile(w, mode = 0o600) {
  const f = join(w.home, '.config', 'gcx', 'config.yaml')
  mkdirSync(dirname(f), { recursive: true })
  writeFileSync(f, 'version: 1\ncontexts:\n  made-up:\n    stack: made-up\ncurrent-context: made-up\n', { mode })
  chmodSync(f, mode)
  return f
}

// A wait that gives up: `{ hung: true }` when the promise has not settled within `ms`. Its timer is
// unref'd, so a spec's process does not wait on it after its last case.
export const bounded = (promise, ms) => Promise.race([promise, new Promise(done => setTimeout(done, ms, { hung: true }).unref())])
// Runs `file` with `args` in `env`, leading a process group of its own, and waits for its end, `ms` at
// most: { code, out, err }, with `hung` past `ms` or `error` where it could not start. Its group is
// killed whatever happens.
export async function inGroup(file, args, env, ms) {
  const p = spawn(file, args, { env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  let err = ''
  p.stdout.on('data', d => { out += d })
  p.stderr.on('data', d => { err += d })
  try {
    const r = await bounded(new Promise(done => { p.on('error', error => done({ code: null, error })); p.on('close', code => done({ code })) }), ms)
    return { ...r, out, err }
  } finally {
    try { process.kill(-p.pid, 'SIGKILL') } catch {}
  }
}
// The words of the line `label` prints in doctor's output, or undefined.
export const lineOf = (out, label) => out.split('\n').find(l => l.startsWith(label.padEnd(13)))?.slice(13)

// doctor run as a program in `env`, from `cwd`: { code, out, err, ms }, or { hung } past `limit`.
export function doctorRun(env, { cwd = ROOT, limit = 20000, args = [] } = {}) {
  const t0 = Date.now()
  const child = spawn(process.execPath, [CLI, 'doctor', ...args], { env, cwd, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  let err = ''
  child.stdout.on('data', d => { out += d })
  child.stderr.on('data', d => { err += d })
  const done = new Promise(r => child.on('close', code => r({ code, out, err, ms: Date.now() - t0 })))
  return bounded(done, limit).then(r => { if (r.hung) try { child.kill('SIGKILL') } catch {} return r })
}

// A machine where doctor finds the mod loaded, the fakes answering, and nothing to fix.
export function program(w, extra = {}) {
  writeFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } }))
  fakeClaude(w.bin, { version: TESTED[1] })
  fakeDocker(w.bin)
  fakeGcx(w.bin)
  userFile(w)
  return { ...w.env, SKYGGN_DOCTOR_WAIT_MS: String(WAIT), ...extra }
}

// --- doctor run in the spec's own process ---

// A child's run that answered `stdout` and exited 0, as run (scripts/lib/child.mjs) gives it.
export const ok = stdout => ({ code: 0, signal: null, stdout: `${stdout}\n`, stderr: '', timedOut: false })
const MANIFEST = JSON.parse(readFileSync(join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8'))
// What status --json says of a stack: `whose` for each service, or null for down.
export function statusOf({ whose = null, n = SERVICES.length, forward = null, claude = 'off', skyggn = 'off', last } = {}) {
  return {
    shape: 1, skyggn: MANIFEST.version,
    services: SERVICES.map((s, i) => ({ service: s, shown: s, up: whose !== null && i < n, address: 'http://127.0.0.1:9090', whose: whose !== null && i < n ? whose : null, from: null })),
    data: whose === 'docker' ? { docker: true, project: 'skyggn-grafana' } : { docker: false, folder: '/home/you/.local/share/skyggn/grafana', bytes: null },
    keeps: { text: '7 days' }, identity: 'drop', machine: 'on', gpu: { on: false, poller: null }, forward,
    settings: { file: '/home/you/.claude/settings.json', claude, skyggn, reports: 'off' },
    last: last ?? (whose === null ? { claude: { unknown: 'Loki is down' }, skyggn: { unknown: 'Loki is down' } } : { claude: { none: true }, skyggn: { none: true } }),
    unlisted: [],
  }
}
// The io of a run in this process: Linux x86_64 outside WSL unless told, the real fs and run, and
// status --json as `status` gives it.
export function ioOf(w, extra = {}) {
  const printed = []
  return {
    env: w.env, platform: 'linux', arch: 'x64', release: '6.8.0-made-up-generic', node: '22.23.4', cwd: w.root, root: w.root, home: w.home, uid: process.getuid(),
    fs: realFs, run, readStatus: async () => ok(JSON.stringify(statusOf())), waits: { ...WAITS }, print: l => printed.push(l), printed, ...extra,
  }
}
