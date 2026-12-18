#!/usr/bin/env node
// Proves the native stack on this machine with its real programs, through the shipped command, as a
// person drives it: each command a new process. It downloads what is missing, so only SKYGGN_CI_PART=stack
// runs it. Its config, data and settings are in a new folder under TMPDIR, its cache is the one
// SKYGGN_GRAFANA_CACHE names (else a new one there, removed at its end), and it runs at offset 14000 unless
// SKYGGN_GRAFANA_OFFSET says otherwise. It refuses an offset that puts a port on a default one, and a TMPDIR
// in the default data folder, before anything starts. Every command runs with a docker that refuses first
// on the PATH and none of the caller's SKYGGN_GRAFANA_ settings. What it reads of processes it reads through
// scripts/lib/proc-read.mjs (/proc on Linux, ps on macOS), and a port is free by the command's own rule.
// Each system has its list of cases (CASES in its pure part), in order. On Linux:
// - start --native --yes: each service's process is the stack's own (its record, read in /proc), its port
//   taken and its readiness answered;
// - status --json: each service's whose is "this";
// - sample: none of it in Loki, Prometheus or Tempo before (asked again for up to 60 s while a store answers
//   with an error), all three hold it after;
// - start again: already up, no process restarted;
// - alloy: up --alloy fetches Alloy and runs it as the collector, the stores not restarted, status shows alloy;
// - status --json and stop with an empty /proc (a mount namespace with a tmpfs over it): unknown, stop
//   ends with 1 with a cannot-tell line for each pid, sends nothing and keeps every file;
// - stop from another pid namespace: a line names every service as started there and, as the way out,
//   each pid file and record to delete if they run nowhere now, never a start; nothing sent, every file kept;
// - another boot's id in each record: status --json says the stack is not its own, stop sends nothing;
//   the records are then put back;
// - stop: each program ends, every port it held is free again, nothing of its process groups is left,
//   no pid or record on file;
// - start again from stopped: up, nothing fetched;
// - reset --yes: as stop, and the data folder is gone.
// A case this machine cannot make (no unshare, or one that refuses) is skipped with its reason.
// On macOS (Apple silicon), where start and up run under one zone and locale and every other command
// under another, neither UTC nor C:
// - start, status, sample, start again, stop, start after stop and reset as on Linux, ps reading the
//   records; while the stack runs, lsof shows each of its ports that listens on 127.0.0.1 alone, and
//   after a stop none listens;
// - memory figures: within 90 s Prometheus holds used, free and inactive, which add up to the limit, and
//   no swap figure (the plain collector sends none there); Memory's used and available each give a row and
//   its swap line none; vm_stat is printed beside them, for the record;
// - ps that cannot run: sandbox-exec with a profile that allows all but running /bin/ps, first shown to
//   stop `/bin/ps -p $$`; inside it status --json gives each service "unknown", and stop ends with 1, a
//   cannot-tell line for each pid that says to run it outside the sandbox and offers no file to delete,
//   nothing sent, every file kept. For the record: how the rule reads pid 1 (another user's), ls -l
//   /bin/ps, ps under a sandbox that allows all, and what kill(pid, 0) says inside the sandbox of a live
//   pid and an ended one;
// - signals refused: inside sandbox-exec with a profile that refuses every signal but 0, first shown to
//   refuse a TERM to a child of the check's own (what kill(pid, 0) says there is printed for the record),
//   stop and down each end 1 at once, each service on a line that it cannot be stopped or cannot be told
//   (ps cannot run there either), nothing sent, every file kept; what each printed is kept for the record;
// - another start on file: each record's start moved by a minute is not the stack's own, and stop sends
//   nothing; put back, its own again;
// - a taken port: the command's rule calls Prometheus's port free while it is closed and taken beside a
//   listener on 0.0.0.0 (each timed, for the record); start then refuses, naming the port, and starts
//   nothing; with the listener answering as a store does and no docker on the PATH, start names prometheus
//   as answering, with no compose command;
// - may not listen: inside sandbox-exec with a profile that refuses a bind, first shown to refuse a listen
//   on 127.0.0.1, start says this command may not listen there, names no port in use, and starts nothing;
// - a cache behind a link of its own: start through the link fetches nothing, each record names its
//   program through the link, status says each is its own, and stop ends each;
// - up with Alloy: as alloy on Linux, and within 90 s, once the plain collector's figures have left the
//   minute Memory reads, Prometheus holds Alloy's five memory names, each Memory query gives a row, and
//   its used reads Alloy's own within a few percent;
// - a bare start: once reset --yes has taken the data and the config file is gone, with no docker command
//   on the PATH and settings of its own, doctor (with an empty cache) gives this system's sizes and no
//   Docker to fix; start --yes says it starts natively, no reason after it, and saves the way native;
//   doctor then names the programs in the cache, no Docker to fix; the stack is left up for reset.
// sandbox-exec and lsof are looked for on the PATH, then at /usr/bin/sandbox-exec and /usr/sbin/lsof; a
// case that needs one fails without it. lsof is judged by its rows, never its status.
// One line a case, and a `for the record` line for each fact printed; what each command printed goes to
// native.commands.log and each service's own log to native.<log>,
// in .ci or the folder given as its argument, with the record in native.json. Whatever happens, at the end
// or at a signal, it runs reset --yes in a group of its own, then stops what is still its own by the
// records it read, and says so as a failure. Each command runs in a process group of its own: at a signal, or
// past its time limit, that whole group is KILLed and waited for, so it starts nothing after the tear-down.
// Ends with 1 on any failure.
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { arch, homedir, platform, tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadBoard } from './lib/dashboard-files.mjs'
import { MACHINE_PANELS, machineTargets, machineWrong, systemFigures } from './lib/grafana-check.mjs'
import { NATIVE_ON, READY_PORT, SERVICES, alloyOf, downloadOf, mb, readContract, readiness, runsNatively, versionsOf } from './lib/grafana.mjs'
import { ALLOW_ALL, BIND_PROBE, CASES, NO_BIND, NO_PS, NO_SIGNAL, OFFSET, PLAIN_LEFT, REFUSING_DOCKER, SIGNAL_PROBE, ZONES, awayWrong, bareStartWrong, bindBitesWrong, bitesWrong, cannotTellWrong, doctorMacWrong, doctorSays, envFor, filesDiffer, groupsLeft, heldBefore, landedWrong, listening, listensWrong, lsofArgs, memoryQuery, memoryRowsSaid, memoryRowsWrong, memoryWrong, moved, noListenWrong, notUp, plainLeftWrong, portsAt, probeSaid, refusal, refusedWrong, sandboxWrong, signalBitesWrong, startMoved, statusWrong, stillListening, toNote, verdict, vmStat, vmStatSaid, withBoot, withStart } from './lib/native-check.mjs'
import { freeRead, judge, parseRecord, seenOf } from './lib/process.mjs'
import { lsofFiles, procReader } from './lib/proc-read.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CLI = join(ROOT, 'scripts', 'grafana.mjs')
const OUT = resolve(process.argv[2] ?? join(ROOT, '.ci'))
mkdirSync(OUT, { recursive: true })
const COMMANDS = join(OUT, 'native.commands.log')
writeFileSync(COMMANDS, '')
const began = Date.now()
const cases = []
// what it printed for the record: facts of the machine, no case's verdict
const told = []
// every process a start left on file and its own when read, by its pid: what the tear-down may stop, and
// nothing else
const noted = new Map()
let scratch = ''
let ENV
let DATA = ''
let PORTS_AT = {}
let ended = false
// the command running now: stopped, and waited for, before the tear-down, so it starts nothing after it
let current
// macOS's list of cases, or Linux's; the processes read by its reader, whatever SKYGGN_CHECK_READERS says
const MAC = process.platform === 'darwin'
const SYSTEM = MAC ? 'macos' : 'linux'
const reader = procReader({ env: {} })

const sleepSync = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const wait = ms => new Promise(done => setTimeout(done, ms))
const runDir = () => join(DATA, 'run')
const tail = text => String(text).trim().split('\n').slice(-12).join(' | ').slice(-900)
const said = r => `ended ${r.code}: ${tail(`${r.out}\n${r.err}`) || 'it printed nothing'}`
const forTheRecord = text => {
  told.push(text)
  console.log(`for the record, ${text}`)
}

// Copies each service's own log out of the data folder, which a reset deletes.
function keepLogs() {
  if (!existsSync(runDir())) return
  for (const f of readdirSync(runDir()).filter(n => n.endsWith('.log'))) copyFileSync(join(runDir(), f), join(OUT, `native.${f}`))
}

const ours = (pid, rec) => judge(rec, seenOf(pid)).answer === 'ours'

// The tear-down: reset in a group of its own, so a stop sent to this check's group never cuts it short,
// then each process of the records read that is still its own, TERM and after 10 s KILL, to its group.
// Gives back what it had to stop.
function tearDown() {
  if (!scratch) return []
  keepLogs()
  if (existsSync(DATA)) {
    const r = spawnSync(process.execPath, [CLI, 'reset', '--yes'], { env: ENV, encoding: 'utf8', timeout: 120000, detached: true })
    appendFileSync(COMMANDS, `\n$ reset --yes (the tear-down): exit ${r.status}\n${r.stdout ?? ''}${r.stderr ?? ''}`)
  }
  const left = [...noted].filter(([pid, rec]) => ours(pid, rec))
  for (const [pid] of left) { try { process.kill(-pid, 'SIGTERM') } catch {} }
  const until = Date.now() + 10000
  while (Date.now() < until && left.some(([pid, rec]) => ours(pid, rec))) sleepSync(200)
  for (const [pid, rec] of left) if (ours(pid, rec)) { try { process.kill(-pid, 'SIGKILL') } catch {} }
  rmSync(scratch, { recursive: true, force: true })
  scratch = ''
  return left.map(([pid, rec]) => `pid ${pid} (${rec.program})`)
}

// A command's process group KILLed whole, and waited for, up to 5 s, until none of it is left: the command
// inside unshare or sandbox-exec and a tar it runs are in it, the stack's programs lead groups of their own.
// Where the process table cannot be read, the group is KILLed only while its leader is still this check's
// child, unreaped, so its number cannot have gone to another group since.
function stopGroup(child) {
  const table = reader.table()
  if (table.why ? child.exitCode !== null || child.signalCode !== null : !groupsLeft(table.rows, [child.pid]).length) return
  try { process.kill(-child.pid, 'SIGKILL') } catch {}
  for (const until = Date.now() + 5000; groupsLeft(reader.table().rows, [child.pid]).length && Date.now() < until;) sleepSync(50)
}

// Ends the check: the tear-down, then its record and its line. `given` stands for the cases' verdict.
function end(given) {
  if (ended) return
  ended = true
  if (current) stopGroup(current)
  const left = tearDown()
  let r = given ?? verdict(cases)
  if (left.length) r = { status: 'failed', why: `still running after the check, stopped by it: ${left.join(', ')}${r.status === 'failed' ? `; ${r.why}` : ''}` }
  const seconds = Math.round((Date.now() - began) / 1000)
  writeFileSync(join(OUT, 'native.json'), `${JSON.stringify({ ...r, seconds, system: SYSTEM, cases, ...(told.length ? { forTheRecord: told } : {}) }, null, 2)}\n`)
  console.log(`native check: ${r.status}${r.why ? `: ${r.why}` : ''} (${seconds} s)`)
  process.exit(r.status === 'failed' ? 1 : 0)
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => end({ status: 'failed', why: `interrupted by ${signal}` }))
for (const event of ['uncaughtException', 'unhandledRejection']) process.on(event, err => end({ status: 'failed', why: `the check itself broke: ${err?.stack ?? err}` }))

// One command of the stack's, a new process leading a group of its own, inside `inside` when given:
// unshare's ({ flags, first }: its flags and a step before the command) or a sandbox ({ sandbox: profile }).
// `env` is added to the command's. On a Mac start and up run in one zone, every other command in another.
// What it printed goes to native.commands.log.
function run(args, { inside, env = {}, timeout = 180000 } = {}) {
  const [cmd, pre, label] = !inside ? [process.execPath, [], '']
    : inside.sandbox ? [SANDBOX, ['-p', inside.sandbox, process.execPath], 'sandbox-exec: ']
      : [UNSHARE, [...inside.flags, '/bin/sh', '-c', `${inside.first} && exec "$0" "$@"`, process.execPath], `unshare ${inside.flags.join(' ')}: `]
  const zone = MAC ? (['start', 'up'].includes(args[0]) ? ZONES.start : ZONES.read) : {}
  const t0 = Date.now()
  return new Promise(done => {
    const child = spawn(cmd, [...pre, CLI, ...args], { env: { ...ENV, ...zone, ...env }, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
    current = child
    let out = ''
    let err = ''
    let late = false
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    const timer = setTimeout(() => { late = true; stopGroup(child) }, timeout)
    child.on('error', e => { err += e.message })
    child.on('close', code => {
      clearTimeout(timer)
      const r = { code: late ? `nothing: it was stopped after ${timeout / 1000} s` : code, out, err }
      appendFileSync(COMMANDS, `\n$ ${label}${args.join(' ')}${Object.keys(env).length ? ` (${Object.entries(env).map(([k, v]) => `${k}=${v}`).join(' ')})` : ''}: exit ${r.code}, ${((Date.now() - t0) / 1000).toFixed(1)} s\n${out}${err}`)
      done(r)
    })
  })
}

class Wrong extends Error {}
const wrong = why => { throw new Wrong(why) }

// One case: its body gives its line, `{ skip }` for a case this machine cannot make, or throws what it saw.
async function step(name, body) {
  const t0 = Date.now()
  let status = 'passed'
  let why
  try {
    why = await body()
    if (why?.skip) { status = 'skipped'; why = why.skip }
  } catch (err) {
    status = 'failed'
    why = err instanceof Wrong ? err.message : `the check itself broke: ${err?.stack ?? err}`
  }
  const ms = Date.now() - t0
  cases.push({ name, status, why, ms })
  console.log(`${status} ${name}: ${why} (${(ms / 1000).toFixed(1)} s)`)
  return status
}

// --- what is read of the stack, never through the command ---

// Each service's record on file, by service; a service with none, or one cut short, is left out.
function records() {
  const out = {}
  for (const s of SERVICES) {
    let text
    try { text = readFileSync(join(runDir(), `${s}.process`), 'utf8') } catch { continue }
    const rec = parseRecord(text)
    if (rec) out[s] = rec
  }
  return out
}
function noteRecords() {
  for (const rec of toNote(noted, Object.values(records()), r => ours(r.pid, r))) noted.set(rec.pid, rec)
}
// The files of run/ but the logs, by name.
function runFiles() {
  if (!existsSync(runDir())) return {}
  return Object.fromEntries(readdirSync(runDir()).filter(f => !f.endsWith('.log')).map(f => [f, readFileSync(join(runDir(), f), 'utf8')]))
}
// Whether a port is free, by the command's own rule; a bind the system refuses fails the case, as a
// read that failed, never taken or free.
const free = port => freeRead(port).catch(err => wrong(err.message))
// The keys of the ports that are taken now, by the command's own rule.
async function takenNow() {
  const out = []
  for (const [key, port] of Object.entries(PORTS_AT)) if (!(await free(port))) out.push(key)
  return out
}
async function answers(s) {
  const r = readiness(s, PORTS_AT)
  try {
    return (await fetch(r.url, { method: r.method ?? 'GET', body: r.body, headers: r.headers, signal: AbortSignal.timeout(3000) })).ok
  } catch {
    return false
  }
}
const runsAlloy = recs => recs.otelcol?.program === alloyProgram()
// Alloy's program as its record names it: its real path on Linux, the path handed to spawn on a Mac.
function alloyProgram() {
  const path = join(CACHE, alloyOf().id, alloyOf().bin)
  if (MAC) return path
  try { return realpathSync(path) } catch { return path }
}
// What keeps the stack from being up as its own: a service with no record or one not its own, a service's
// port not taken (Alloy's own too while it is the collector), or one that does not answer.
async function upWrong() {
  const recs = records()
  const out = []
  for (const s of SERVICES) {
    if (!recs[s]) { out.push(`${s} has no record on file`); continue }
    const j = judge(recs[s], seenOf(recs[s].pid))
    if (j.answer !== 'ours') out.push(`${s} (pid ${recs[s].pid}) is ${j.answer}: ${j.why}`)
  }
  const taken = await takenNow()
  for (const key of [...SERVICES.map(s => READY_PORT[s]), ...(runsAlloy(recs) ? ['alloyHttp'] : [])]) if (!taken.includes(key)) out.push(`port ${PORTS_AT[key]} (${key}) is free`)
  for (const s of SERVICES) if (!(await answers(s))) out.push(`${s} does not answer its readiness address`)
  return out
}
// The stack's records, once it is shown to be up: a case that must find it running fails here otherwise.
async function upRecords(before) {
  const recs = records()
  const down = notUp(recs, await takenNow())
  if (down.length) wrong(`before ${before} the stack was not up: ${down.join(', ')}`)
  return recs
}
// After a command that must send nothing: each process still the one it was, its own and answering, 3 s on.
async function stillThere(before) {
  await wait(3000)
  const out = []
  for (const s of SERVICES) {
    if (!before[s] || !ours(before[s].pid, before[s])) out.push(`${s} (pid ${before[s]?.pid}) is no longer running`)
    else if (!(await answers(s))) out.push(`${s} no longer answers`)
  }
  return out
}
// After a stop or a reset: what is left of the processes in `before`, of their process groups, of the
// ports taken before, and of the pid files and records, waited for up to 20 s.
async function leftAfter(before, taken) {
  const pids = Object.values(before).map(r => r.pid)
  let out = []
  const until = Date.now() + 20000
  do {
    const table = reader.table()
    const freeNow = []
    for (const key of taken) if (await free(PORTS_AT[key])) freeNow.push(key)
    out = [
      ...SERVICES.filter(s => before[s] && judge(before[s], seenOf(before[s].pid)).answer !== 'gone').map(s => `${s} (pid ${before[s].pid}) still runs`),
      ...(table.why ? [`what is left of the process groups cannot be told: ${table.why}`] : groupsLeft(table.rows, pids).map(p => `pid ${p.pid} of the group of ${p.pgrp} is left (${p.state})`)),
      ...taken.filter(k => !freeNow.includes(k)).map(k => `port ${PORTS_AT[k]} (${k}) is still taken`),
      ...Object.keys(runFiles()).filter(f => /\.(pid|process)$/.test(f)).map(f => `${f} is still on file`),
    ]
    if (!out.length) return out
    await wait(500)
  } while (Date.now() < until)
  return out
}

// --- the tools a case needs ---

// The commands' PATH with no folder that holds a docker command.
const noDocker = () => String(ENV.PATH).split(delimiter).filter(d => !existsSync(join(d, 'docker'))).join(delimiter)

function onPath(name, fixed) {
  for (const d of String(process.env.PATH ?? '').split(delimiter).filter(Boolean)) {
    try { if (statSync(join(d, name)).isFile()) return join(d, name) } catch {}
  }
  return fixed && existsSync(fixed) ? fixed : undefined
}
const UNSHARE = onPath('unshare')
const MOUNT = onPath('mount')
const SANDBOX = MAC ? onPath('sandbox-exec', '/usr/bin/sandbox-exec') : undefined
const LSOF = MAC ? onPath('lsof', '/usr/sbin/lsof') : undefined
// the command's PATH holds the refusing docker first: mount is named by its path
const EMPTY_PROC = { flags: ['-rm'], first: `${MOUNT} -t tmpfs none /proc` }
const OWN_PIDS = { flags: ['-rpf', '--mount-proc'], first: 'true' }
const NO_PS_HERE = { sandbox: NO_PS }
// Why unshare cannot make this here, or '': tried with a step that shows it took.
function cannot(inside, proof) {
  if (!UNSHARE) return 'no unshare on the PATH'
  if (inside === EMPTY_PROC && !MOUNT) return 'no mount on the PATH'
  const r = spawnSync(UNSHARE, [...inside.flags, '/bin/sh', '-c', `${inside.first} && ${proof}`], { encoding: 'utf8', timeout: 10000 })
  return r.status === 0 ? '' : `unshare ${inside.flags.join(' ')} fails here (${(r.stderr || r.error?.message || `exit ${r.status}`).trim()})`
}

// What listens on the stack's ports now, by lsof's rows (its status says nothing): { listeners }, or
// { why } where lsof cannot be run.
function listenersNow() {
  if (!LSOF) return { why: 'no lsof on the PATH or at /usr/sbin/lsof' }
  const r = spawnSync(LSOF, lsofArgs(Object.values(PORTS_AT)), { encoding: 'utf8', timeout: 30000 })
  if (r.error) return { why: `lsof cannot run: ${r.error.code ?? r.error.message}` }
  return { listeners: listening(lsofFiles(r.stdout)) }
}
// On a Mac, what is wrong with what listens while the stack runs (`taken`, the keys of the ports taken):
// see listensWrong. Nothing to say on Linux.
function listensNow(taken) {
  if (!MAC) return []
  const l = listenersNow()
  return l.why ? [l.why] : listensWrong(l.listeners, PORTS_AT, taken)
}

// --- before anything starts ---

if (!runsNatively(process)) end({ status: 'skipped', why: `the stack runs on ${NATIVE_ON} only, not ${platform()} ${arch()}` })
const offset = process.env.SKYGGN_GRAFANA_OFFSET || String(OFFSET)
const no = refusal({ offset, under: tmpdir(), home: homedir() })
if (no) end({ status: 'failed', why: `refused, nothing started: ${no}` })
scratch = mkdtempSync(join(tmpdir(), 'skyggn-native-check-'))
DATA = join(scratch, 'data')
const CACHE = process.env.SKYGGN_GRAFANA_CACHE || join(scratch, 'cache')
mkdirSync(join(scratch, 'bin'))
writeFileSync(join(scratch, 'bin', 'docker'), REFUSING_DOCKER)
chmodSync(join(scratch, 'bin', 'docker'), 0o755)
ENV = envFor(process.env, { offset, data: DATA, cache: CACHE, configFile: join(scratch, 'grafana.json'), settings: join(scratch, 'settings.json'), bin: join(scratch, 'bin') })
PORTS_AT = portsAt(offset)
const had = [...versionsOf(), alloyOf()].filter(v => existsSync(join(CACHE, v.id, v.bin))).length
console.log(`native check (${SYSTEM}): offset ${offset}, data in ${DATA}, cache ${CACHE} (${had} of ${versionsOf().length + 1} programs there)`)

// --- the cases ---

const fetchedIn = r => [...r.out.matchAll(/^fetching (\S+)/gm)].map(m => m[1])
const zoned = MAC ? `, start in ${ZONES.start.TZ} (${ZONES.start.LC_ALL}), every other command in ${ZONES.read.TZ} (${ZONES.read.LC_ALL})` : ''

// The stack's own: started, its records its own, its ports taken and answering, and on a Mac listening on
// 127.0.0.1 alone.
async function started(args, env = {}) {
  const r = await run(args, { timeout: 40 * 60000, env })
  noteRecords()
  if (r.code !== 0) wrong(`${args.join(' ')} ${said(r)}`)
  const taken = await takenNow()
  const bad = [...await upWrong(), ...listensNow(taken)]
  if (bad.length) wrong(`${args.join(' ')} ended 0, but ${bad.join('; ')}`)
  return { r, taken }
}

// What each store holds of the sample session over the last two hours: a count, or why it cannot say.
async function sampleHeld() {
  const now = Math.floor(Date.now() / 1000)
  const [from, to] = [now - 7200, now + 60]
  const get = async url => {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.json()
  }
  const at = key => `http://127.0.0.1:${PORTS_AT[key]}`
  const asks = {
    loki: async () => ((await get(`${at('loki')}/loki/api/v1/query_range?${new URLSearchParams({ query: '{service_name=~".+"} | session_id=~"sample-.*"', start: `${from}000000000`, end: `${to}000000000`, limit: '100' })}`)).data?.result ?? []).reduce((n, s) => n + (s.values?.length ?? 0), 0),
    prometheus: async () => ((await get(`${at('prometheus')}/api/v1/series?${new URLSearchParams({ 'match[]': '{session_id=~"sample-.*"}', start: String(from), end: String(to) })}`)).data ?? []).length,
    tempo: async () => ((await get(`${at('tempo')}/api/search?${new URLSearchParams({ q: '{ span.session.id =~ "sample-.*" }', start: String(from), end: String(to), limit: '20' })}`)).traces ?? []).length,
  }
  const out = {}
  for (const [store, ask] of Object.entries(asks)) out[store] = await ask().catch(err => `unknown (${err.message})`)
  return out
}

// A Prometheus answer's data, or a throw with why there is none.
async function prometheus(path, params) {
  const res = await fetch(`http://127.0.0.1:${PORTS_AT.prometheus}${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(10000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()).data
}
// The Mac's memory figures under `collector` as Prometheus holds them now: what is wrong, else what they
// say. The machine's series hold that collector's figure and no other system's names (no swap figure
// under the plain collector, which the contract gives Linux alone); the figures are whole; each of the
// overview's Memory queries gives a row but the swap line under the plain collector. Under Alloy they
// are asked only once the plain collector's figures have left the minute they read, and A must read
// Alloy's own used. `past` says the read got past that wait.
async function memoryNow(collector) {
  try {
    const series = await prometheus('/api/v1/series', { 'match[]': '{job="machine"}', start: String(Math.floor(Date.now() / 1000) - 300) })
    const machine = machineWrong(series, '', { system: 'macos', collector, marked: systemFigures(readContract(ROOT)) })
    if (machine) return { wrong: [machine] }
    if (collector === 'alloy') {
      const left = plainLeftWrong((await prometheus('/api/v1/query', { query: PLAIN_LEFT })).result)
      if (left.length) return { wrong: left }
    }
    const figures = memoryWrong((await prometheus('/api/v1/query', { query: memoryQuery(collector) })).result, collector)
    if (figures.wrong.length) return { ...figures, past: true }
    const overview = loadBoard(join(ROOT, 'grafana/dashboards/overview.json'), 'overview.json')
    const memory = machineTargets(overview, '.*').filter(t => t.id === MACHINE_PANELS[0][0])
    const answers = []
    for (const { target } of memory) answers.push(await prometheus('/api/v1/query', { query: target.expr }).then(d => ({ refId: target.refId, rows: d.result?.length ?? 0, value: Number(d.result?.[0]?.value?.[1]) }), err => ({ refId: target.refId, error: err.message })))
    const rows = memoryRowsWrong(answers, collector, figures.used)
    return rows.length ? { wrong: rows, past: true } : { wrong: [], said: `${figures.said}; ${memoryRowsSaid(answers, collector, figures.used)}`, used: figures.used, past: true }
  } catch (err) {
    return { wrong: [`Prometheus did not answer: ${err.message}`] }
  }
}
// The Mac's memory figures, waited for up to 90 s; vm_stat beside them, for the record. Under Alloy, how
// long the plain collector's figures stayed within the minute is said too.
async function memoryCase(collector) {
  let got
  const t0 = Date.now()
  const until = t0 + 90000
  let gone
  for (;;) {
    got = await memoryNow(collector)
    if (got.past && gone === undefined) gone = Date.now()
    if (!got.wrong.length || Date.now() >= until) break
    await wait(3000)
  }
  if (got.wrong.length) wrong(`90 s on: ${got.wrong.join('; ')}`)
  if (collector === 'alloy') got.said += `; the plain collector's figures had left the minute ${((gone - t0) / 1000).toFixed(0)} s into the wait`
  const VM_STAT = onPath('vm_stat', '/usr/bin/vm_stat')
  const v = VM_STAT ? spawnSync(VM_STAT, [], { encoding: 'utf8', timeout: 10000 }) : undefined
  forTheRecord(`under ${collector === 'alloy' ? 'Alloy' : 'the plain collector'}, ${v ? vmStatSaid(vmStat(v.stdout), got.used) : 'no vm_stat here'}`)
  return got.said
}

// A case where each record on file is altered by `alter` (another boot's id, another start): status --json
// must say no service is the stack's own and stop must send nothing; then the records are put back and
// each is its own again.
async function notItsOwn(alter, what) {
  const before = await upRecords('it')
  const files = runFiles()
  let bad = []
  try {
    for (const s of SERVICES) writeFileSync(join(runDir(), `${s}.process`), alter(files[`${s}.process`]))
    const st = await run(['status', '--json'])
    const r = await run(['stop'])
    const out = `${r.out}\n${r.err}`
    bad = [
      ...(st.code === 0 ? statusWrong(st.out, 'other') : [`status --json ${said(st)}`]).map(w => `status: ${w}`),
      ...(/^stopped /m.test(r.out) ? [`stop said it stopped something: ${tail(out)}`] : []),
      ...await stillThere(before),
    ]
  } finally {
    // the records as the stack wrote them, put back
    for (const [f, text] of Object.entries(files)) writeFileSync(join(runDir(), f), text)
  }
  if (bad.length) wrong(bad.join('; '))
  const back = await run(['status', '--json'])
  const again = back.code === 0 ? statusWrong(back.out, 'this') : [`status --json ${said(back)}`]
  if (again.length) wrong(`with the records put back: ${again.join('; ')}`)
  return `with ${what} on file, status --json says each service is not its own and stop sends nothing; with the records put back, its own again`
}

// A stop or a reset, and what it must leave: nothing of the stack's processes, ports, groups or pid files;
// on a Mac, lsof shows the ports it held listening before, and none after.
async function stopsAll(args, { more = () => [], env = {} } = {}) {
  const taken = await takenNow()
  const before = await upRecords(args.join(' '))
  const seen = listensNow(taken)
  if (seen.length) wrong(`before ${args.join(' ')}: ${seen.join('; ')}`)
  const r = await run(args, { env })
  if (r.code !== 0) wrong(`${args.join(' ')} ${said(r)}`)
  const bad = [...await leftAfter(before, taken), ...more()]
  if (MAC) {
    const l = listenersNow()
    bad.push(...(l.why ? [l.why] : stillListening(l.listeners, PORTS_AT)))
  }
  if (bad.length) wrong(`${args.join(' ')} ended 0, but ${bad.join('; ')}`)
  return `each program ended, the ${taken.length} ports it held are free${MAC ? ' and none listens' : ''}, nothing of its process groups is left, no pid or record on file`
}

const BODIES = {
  start: async () => {
    const { r, taken } = await started(['start', '--native', '--yes'])
    const fetched = fetchedIn(r)
    return `${fetched.length ? `fetched ${fetched.join(', ')}` : `nothing fetched: every program was in ${CACHE}`}; every service its own and answering, ${taken.length} ports taken${MAC ? ', each that listens on 127.0.0.1 alone' : ''}${zoned}`
  },

  status: async () => {
    const r = await run(['status', '--json'])
    const bad = r.code === 0 ? statusWrong(r.out, 'this') : [`status --json ${said(r)}`]
    if (bad.length) wrong(bad.join('; '))
    return `status --json gives each service whose "this", up${MAC ? `, read in ${ZONES.read.TZ} (${ZONES.read.LC_ALL}) of a stack started in ${ZONES.start.TZ} (${ZONES.start.LC_ALL})` : ''}`
  },

  'memory figures': () => memoryCase('otelcol'),

  sample: async () => {
    // a store still starting answers a search with an error for a while on a slow machine
    const before = await heldBefore(sampleHeld, { sleep: wait })
    // what the stores held before, alone: nothing asked after yet
    const early = landedWrong(before, {})
    if (early.length) wrong(early.join('; '))
    const r = await run(['sample'])
    if (r.code !== 0) wrong(`sample ${said(r)}`)
    let bad = []
    let held = before
    const until = Date.now() + 90000
    while (Date.now() < until) {
      held = await sampleHeld()
      bad = landedWrong(before, held)
      if (!bad.length) return `none before; after it Loki holds ${held.loki} lines, Prometheus ${held.prometheus} series, Tempo ${held.tempo} traces of it`
      await wait(3000)
    }
    wrong(`90 s on: ${bad.join('; ')}`)
  },

  'start again': async () => {
    const before = records()
    const r = await run(['start', '--native', '--yes'])
    if (r.code !== 0) wrong(`start --native --yes ${said(r)}`)
    if (!/already up \(native\)/.test(r.out)) wrong(`it did not say already up (native): ${tail(r.out)}`)
    const again = moved(before, records())
    if (again.length) wrong(`${again.join(', ')} started again`)
    return 'already up (native), no process started again'
  },

  alloy: async () => {
    const before = records()
    const r = await run(['up', '--alloy'], { timeout: 20 * 60000 })
    noteRecords()
    if (r.code !== 0) wrong(`up --alloy ${said(r)}`)
    const after = records()
    if (!runsAlloy(after)) wrong(`the collector runs ${after.otelcol?.program ?? 'nothing on file'}, not ${alloyProgram()}`)
    const stores = moved(before, after).filter(s => s !== 'otelcol')
    if (stores.length) wrong(`${stores.join(', ')} started again too`)
    const st = await run(['status', '--json'])
    const bad = [...await upWrong(), ...listensNow(await takenNow()), ...(st.code === 0 ? statusWrong(st.out, 'this', { otelcol: 'alloy' }) : [`status --json ${said(st)}`])]
    if (bad.length) wrong(bad.join('; '))
    const fetched = fetchedIn(r)
    return `${fetched.length ? `fetched ${fetched.join(', ')}; ` : ''}the collector is ${alloyOf().id}, its port taken, the stores not started again; status shows alloy, its own`
  },

  'up with Alloy': async () => {
    const line = await BODIES.alloy()
    return `${line}; ${await memoryCase('alloy')}`
  },

  'empty /proc': async () => {
    const no = cannot(EMPTY_PROC, 'test ! -e /proc/self')
    if (no) return { skip: no }
    const before = await upRecords('it')
    const files = runFiles()
    const st = await run(['status', '--json'], { inside: EMPTY_PROC })
    const r = await run(['stop'], { inside: EMPTY_PROC })
    const out = `${r.out}\n${r.err}`
    const bad = [
      ...(st.code === 0 ? statusWrong(st.out, 'unknown') : [`status --json ${said(st)}`]).map(w => `status: ${w}`),
      ...(r.code === 1 ? [] : [`stop ended ${r.code}, not 1`]),
      ...cannotTellWrong(out, Object.fromEntries(Object.entries(before).map(([s, rec]) => [s, rec.pid]))),
      ...filesDiffer(files, runFiles()).map(f => `${f} changed`),
      ...await stillThere(before),
    ]
    if (bad.length) wrong(`${bad.join('; ')}; stop printed: ${tail(out)}`)
    return 'status --json gives each service whose "unknown"; stop ended 1 with a cannot-tell line for each pid, sent nothing and kept every file'
  },

  'another pid namespace': async () => {
    const no = cannot(OWN_PIDS, 'true')
    if (no) return { skip: no }
    const before = await upRecords('it')
    const files = runFiles()
    const r = await run(['stop'], { inside: OWN_PIDS })
    const out = `${r.out}\n${r.err}`
    const bad = [...awayWrong(out, Object.keys(files).filter(f => /\.(?:pid|process)$/.test(f))), ...filesDiffer(files, runFiles()).map(f => `${f} changed`), ...await stillThere(before)]
    if (bad.length) wrong(`${bad.join('; ')}; stop printed: ${tail(out)}`)
    return `stop (ended ${r.code}) said every service was started in another pid namespace, named each file to delete if they run nowhere now, sent nothing and kept every file`
  },

  // no boot's id is this one: a new random one
  'another boot': () => notItsOwn(text => withBoot(text, randomUUID()), "another boot's id"),

  'another start on file': () => notItsOwn(text => withStart(text, startMoved(JSON.parse(text).start, 1)), 'each start moved by a minute'),

  'ps that cannot run': async () => {
    if (!SANDBOX) wrong('no sandbox-exec on the PATH or at /usr/bin/sandbox-exec, so ps cannot be kept from running')
    const before = await upRecords('it')
    const files = runFiles()
    // pid 1, another user's: what the system and ps say of it, and how the rule reads it with its own start on file
    const one = seenOf(1)
    const onesOwn = judge({ pid: 1, program: String(one.command ?? one.program ?? '').split(' ')[0] || '/', start: one.start ?? '-', boot: one.boot ?? '-', ns: one.ns ?? '-' }, one)
    forTheRecord(`pid 1: asked whether it runs, the system says ${one.signal}; ps ${one.start ? 'gives its row' : `gives none (${one.unread ?? 'no reason'})`}; with its own start on file it reads ${onesOwn.answer} (${onesOwn.why})`)
    const ls = spawnSync('/bin/ls', ['-l', '/bin/ps'], { encoding: 'utf8', timeout: 10000 })
    forTheRecord(`ls -l /bin/ps: ${(ls.stdout || ls.stderr || ls.error?.message || '').trim()}`)
    const open = spawnSync(SANDBOX, ['-p', ALLOW_ALL, '/bin/ps', '-p', String(process.pid)], { encoding: 'utf8', timeout: 20000 })
    forTheRecord(`under sandbox-exec -p '${ALLOW_ALL}', /bin/ps -p <this check> ended ${open.status ?? open.error?.code}: ${tail(`${open.stdout ?? ''}${open.stderr ?? ''}`) || 'it printed nothing'}`)
    const bite = spawnSync(SANDBOX, ['-p', NO_PS, '/bin/sh', '-c', '/bin/ps -p $$'], { encoding: 'utf8', timeout: 20000 })
    const loose = bitesWrong(bite)
    if (loose) wrong(loose)
    const dead = spawnSync(process.execPath, ['-e', '']).pid
    const probe = spawnSync(SANDBOX, ['-p', NO_PS, process.execPath, '-e', 'for (const p of process.argv.slice(1)) { try { process.kill(Number(p), 0); console.log("ok") } catch (e) { console.log(e.code) } }', String(before.prometheus.pid), String(dead)], { encoding: 'utf8', timeout: 20000 })
    const [live, gone] = String(probe.stdout ?? '').trim().split('\n')
    forTheRecord(`inside the sandbox, kill(pid, 0) says ${live || 'nothing'} of a live pid (prometheus's) and ${gone || 'nothing'} of one that ended${probe.status ? ` (it ended ${probe.status}: ${tail(probe.stderr ?? '')})` : ''}`)
    const st = await run(['status', '--json'], { inside: NO_PS_HERE })
    const r = await run(['stop'], { inside: NO_PS_HERE })
    const out = `${r.out}\n${r.err}`
    const pids = Object.fromEntries(Object.entries(before).map(([s, rec]) => [s, rec.pid]))
    const bad = [
      ...(st.code === 0 ? statusWrong(st.out, 'unknown') : [`status --json ${said(st)}`]).map(w => `status: ${w}`),
      ...(r.code === 1 ? [] : [`stop ended ${r.code}, not 1`]),
      ...cannotTellWrong(out, pids),
      ...sandboxWrong(out, pids),
      ...filesDiffer(files, runFiles()).map(f => `${f} changed`),
      ...await stillThere(before),
    ]
    if (bad.length) wrong(`${bad.join('; ')}; stop printed: ${tail(out)}`)
    return `/bin/ps -p $$ printed no row inside a sandbox that may not run it (${tail(bite.stderr ?? '') || `it ended ${bite.status}`}); there status --json gives each service whose "unknown", and stop ended 1 with a cannot-tell line for each pid that says to run it outside the sandbox, offered no file to delete, sent nothing and kept every file`
  },

  'signals refused': async () => {
    if (!SANDBOX) wrong('no sandbox-exec on the PATH or at /usr/bin/sandbox-exec, so no signal can be refused')
    const before = await upRecords('it')
    const files = runFiles()
    const pids = Object.fromEntries(Object.entries(before).map(([s, rec]) => [s, rec.pid]))
    // what the sandbox lets through, seen first: whether a live pid of the stack runs, and a TERM to a
    // child of the check's own, started outside it
    const own = spawn('/bin/sleep', ['60'], { stdio: 'ignore' }).on('error', () => {})
    const probe = spawnSync(SANDBOX, ['-p', NO_SIGNAL, process.execPath, '-e', SIGNAL_PROBE, String(before.prometheus.pid), String(own.pid)], { encoding: 'utf8', timeout: 20000 })
    await wait(500)
    const lived = own.exitCode === null && own.signalCode === null
    try { own.kill('SIGKILL') } catch {}
    const seen = probeSaid(probe)
    forTheRecord(`inside sandbox-exec -p '${NO_SIGNAL}', kill(pid, 0) says ${seen.zero} of a live pid (prometheus's), and a TERM to a child of the check's own says ${seen.term}${lived ? ', the child still running' : ', and the child ended'}`)
    const loose = signalBitesWrong(probe, lived)
    if (loose) wrong(loose)
    // there ps cannot run either (no setuid program runs): each service cannot be stopped or cannot be told
    const bad = []
    const said = []
    for (const cmd of ['stop', 'down']) {
      const t0 = Date.now()
      const r = await run([cmd], { inside: { sandbox: NO_SIGNAL } })
      const s = ((Date.now() - t0) / 1000).toFixed(1)
      const out = `${r.out}\n${r.err}`
      forTheRecord(`inside that sandbox ${cmd} ended ${r.code} in ${s} s: ${tail(out) || 'it printed nothing'}`)
      if (r.code !== 1) bad.push(`${cmd} ended ${r.code}, not 1`)
      if (Date.now() - t0 > 10000) bad.push(`${cmd} took ${s} s, not ending at once`)
      bad.push(...refusedWrong(out, pids).map(w => `${cmd}: ${w}`))
      said.push(`${cmd} in ${s} s`)
    }
    bad.push(...filesDiffer(files, runFiles()).map(f => `${f} changed`), ...await stillThere(before))
    if (bad.length) wrong(bad.join('; '))
    return `inside a sandbox that refuses every signal but 0, a TERM to a child of the check's own said EPERM; there stop and down each ended 1 at once (${said.join(', ')}), each service on a line that it cannot be stopped or cannot be told, nothing sent, every file kept`
  },

  stop: () => stopsAll(['stop']),

  'may not listen': async () => {
    if (!SANDBOX) wrong('no sandbox-exec on the PATH or at /usr/bin/sandbox-exec, so no bind can be refused')
    const busy = await takenNow()
    if (busy.length) wrong(`the stack's ports were not free before it: ${busy.join(', ')}`)
    const probe = spawnSync(SANDBOX, ['-p', NO_BIND, process.execPath, '-e', BIND_PROBE], { encoding: 'utf8', timeout: 20000 })
    const listen = String(probe.stdout ?? '').trim() || 'nothing'
    forTheRecord(`inside sandbox-exec -p '${NO_BIND}', a listen on 127.0.0.1 says ${listen}`)
    const loose = bindBitesWrong(probe)
    if (loose) wrong(loose)
    const r = await run(['start', '--native', '--yes'], { inside: { sandbox: NO_BIND } })
    const out = `${r.out}\n${r.err}`
    const bad = [
      ...(r.code === 0 ? ['start ended 0'] : []),
      ...noListenWrong(out),
      ...Object.keys(runFiles()).filter(f => /\.(pid|process)$/.test(f)).map(f => `${f} is on file`),
      ...(await takenNow()).map(k => `port ${PORTS_AT[k]} (${k}) is taken`),
    ]
    if (bad.length) wrong(`${bad.join('; ')}; start printed: ${tail(out)}`)
    return `inside a sandbox that refuses a bind, a listen on 127.0.0.1 said ${listen}; start --native --yes there ended ${r.code}, saying this command may not listen on 127.0.0.1 here, no port in use, and started nothing`
  },

  'a taken port': async () => {
    const key = READY_PORT.prometheus
    const port = PORTS_AT[key]
    const timed = async () => { const t0 = performance.now(); const yes = await free(port); return { yes, ms: (performance.now() - t0).toFixed(1) } }
    const closed = await timed()
    if (!closed.yes) wrong(`port ${port} (${key}) was taken before the listener`)
    // a listener on every address: silent first, then answering as a store does
    let answering = false
    const sockets = new Set()
    const server = createServer(socket => {
      sockets.add(socket)
      socket.on('close', () => sockets.delete(socket))
      socket.on('error', () => {})
      if (answering) socket.once('data', () => socket.end('HTTP/1.1 200 OK\r\ncontent-length: 2\r\nconnection: close\r\n\r\nok'))
    })
    await new Promise((done, fail) => { server.once('error', fail); server.listen({ port, host: '0.0.0.0', exclusive: true }, done) })
    try {
      const beside = await timed()
      forTheRecord(`the command's rule called port ${port} free in ${closed.ms} ms while closed, and taken in ${beside.ms} ms beside a listener on 0.0.0.0`)
      if (beside.yes) wrong(`the command's rule calls port ${port} free beside a listener on 0.0.0.0`)
      const nothingStarted = async r => {
        const others = (await takenNow()).filter(k => k !== key)
        return [
          ...(r.code === 0 ? [`start ended 0: ${tail(r.out)}`] : []),
          ...Object.keys(runFiles()).filter(f => /\.(pid|process)$/.test(f)).map(f => `${f} is on file`),
          ...others.map(k => `port ${PORTS_AT[k]} (${k}) is taken`),
        ]
      }
      const silent = await run(['start', '--native', '--yes'])
      const silentOut = `${silent.out}\n${silent.err}`
      const bad = [...await nothingStarted(silent), ...(new RegExp(`port ${port} for prometheus is in use`).test(silentOut) ? [] : [`start did not say port ${port} for prometheus is in use: ${tail(silentOut)}`])]
      // with no docker command on the PATH, a store's answer is named with no compose command
      answering = true
      const bare = await run(['start', '--native', '--yes'], { env: { PATH: noDocker() } })
      const bareOut = `${bare.out}\n${bare.err}`
      bad.push(...await nothingStarted(bare))
      if (!/prometheus already answers(?: on its port)?, not started by this command/.test(bareOut)) bad.push(`with no docker on the PATH, start did not say prometheus already answers: ${tail(bareOut)}`)
      if (/docker compose/.test(bareOut)) bad.push(`with no docker on the PATH, start names compose: ${tail(bareOut)}`)
      if (bad.length) wrong(bad.join('; '))
      return `beside a listener on 0.0.0.0 at port ${port}, the rule calls it taken; start refused, saying port ${port} for prometheus is in use, and started nothing; with the listener answering and no docker on the PATH, start said prometheus already answers, with no compose command, and started nothing`
    } finally {
      for (const s of sockets) s.destroy()
      await new Promise(done => server.close(done))
    }
  },

  'a cache behind a link': async () => {
    const link = join(scratch, 'linked-cache')
    symlinkSync(CACHE, link)
    const env = { SKYGGN_GRAFANA_CACHE: link }
    const { r } = await started(['start', '--native', '--yes'], env)
    const fetched = fetchedIn(r)
    const recs = records()
    const bad = [
      ...(fetched.length ? [`it fetched ${fetched.join(', ')} again`] : []),
      ...SERVICES.filter(s => !String(recs[s]?.program).startsWith(`${link}/`)).map(s => `${s}'s record names ${recs[s]?.program}, not its program through ${link}`),
    ]
    const st = await run(['status', '--json'], { env })
    bad.push(...(st.code === 0 ? statusWrong(st.out, 'this') : [`status --json ${said(st)}`]))
    if (bad.length) wrong(bad.join('; '))
    await stopsAll(['stop'], { env })
    return `start through ${link} fetched nothing, each record names its program through the link, status --json gives each whose "this", and stop ended each`
  },

  'start after stop': async () => {
    const r = await run(['start', '--native', '--yes'])
    noteRecords()
    if (r.code !== 0) wrong(`start --native --yes ${said(r)}`)
    const fetched = fetchedIn(r)
    const bad = [...await upWrong(), ...listensNow(await takenNow()), ...(fetched.length ? [`it fetched ${fetched.join(', ')} again`] : [])]
    if (bad.length) wrong(bad.join('; '))
    return 'every service its own and answering again, nothing fetched'
  },

  'a bare start': async () => {
    // as a person's first start on a Mac: no data, no way saved (the stack reset, the config file gone),
    // no docker command, settings of its own
    keepLogs()
    const gone = await run(['reset', '--yes'])
    if (gone.code !== 0 || existsSync(DATA)) wrong(`reset --yes before it ${said(gone)}${existsSync(DATA) ? `, and ${DATA} is still there` : ''}`)
    rmSync(ENV.SKYGGN_GRAFANA_CONFIG, { force: true })
    const env = { PATH: noDocker(), SKYGGN_GRAFANA_SETTINGS: join(scratch, 'bare-settings.json') }
    const empty = join(scratch, 'empty-cache')
    mkdirSync(empty)
    const download = downloadOf()
    const sizes = `none of its programs yet: the first native start downloads about ${mb(download.native)} MB, and Alloy ${mb(download.alloy)} MB more`
    const first = await run(['doctor'], { env: { ...env, SKYGGN_GRAFANA_CACHE: empty } })
    const { r } = await started(['start', '--yes'], env)
    let way
    try { way = JSON.parse(readFileSync(ENV.SKYGGN_GRAFANA_CONFIG, 'utf8')).way } catch {}
    const then = await run(['doctor'], { env })
    forTheRecord(`with nothing fetched, doctor's native line: ${doctorSays(first.out, 'native') ?? 'none'}; its docker line: ${doctorSays(first.out, 'docker') ?? 'none'}`)
    forTheRecord(`with the stack up, doctor's native line: ${doctorSays(then.out, 'native') ?? 'none'}; its system line: ${doctorSays(then.out, 'system') ?? 'none'}`)
    const bad = [
      ...bareStartWrong(r.out, way),
      ...doctorMacWrong(first.out, sizes).map(w => `doctor with nothing fetched: ${w}`),
      ...doctorMacWrong(then.out, `the stack can run here without Docker: its ${versionsOf().length} programs`).map(w => `doctor with the stack up: ${w}`),
    ]
    if (bad.length) wrong(bad.join('; '))
    return `with no data, no docker command and nothing saved, start --yes said "starting the stack natively", no reason after it, and saved the way native; doctor's docker line says the native stack needs none, not to fix, and its native line gives this system's sizes (about ${mb(download.native)} MB, Alloy ${mb(download.alloy)} MB), then its ${versionsOf().length} programs in the cache; the stack is left up for reset`
  },

  reset: () => stopsAll(['reset', '--yes'], { more: () => (existsSync(DATA) ? [`${DATA} is still there`] : []) }),
}

for (const name of CASES[SYSTEM]) {
  if (name === 'reset') keepLogs()
  const status = await step(name, BODIES[name])
  if (name === 'start' && status !== 'passed') end()
}

end()
