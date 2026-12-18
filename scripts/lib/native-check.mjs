// The native check's pure part (scripts/native-check.mjs): what it refuses before it starts anything,
// the environment each command runs in, and how it reads what the commands left. Spec: native-check.
import { delimiter, isAbsolute, relative, resolve } from 'node:path'

import { ALLOY_PORT, PORTS, READY_PORT, SERVICES, alloyPort, config, ports } from './grafana.mjs'
import { zombie } from './process.mjs'

// The offset its stack takes unless SKYGGN_GRAFANA_OFFSET says otherwise: away from a person's own
// stack (0) and the two stack checks' (12000 and 13000).
export const OFFSET = 14000

// The compose project every command is told of: never the default one, though its docker refuses.
export const PROJECT = 'skyggn-native-check'

// Every port its stack takes at this offset, Alloy's own among them, by key. Throws the stack's own line
// for an offset it does not take.
export function portsAt(offset) {
  const env = { SKYGGN_GRAFANA_OFFSET: String(offset) }
  const p = ports(env)
  return { ...p, [ALLOY_PORT.key]: alloyPort(env, p) }
}

const DEFAULTS = new Set([...PORTS.map(p => p.base), ALLOY_PORT.base])
const inside = (dir, path) => {
  const r = relative(resolve(dir), resolve(path))
  return r === '' || (!r.startsWith('..') && !isAbsolute(r))
}

// Why the check must not start, or null: an offset the stack does not take, one that puts a port on a
// default port of the stack (a person's own stack may be there), or a data folder that would not be its
// own: its data goes in a new folder under `under`, which must not be in the default data folder, a
// person's own stack's.
export function refusal({ offset, under, home }) {
  let taken
  try {
    taken = portsAt(offset)
  } catch (err) {
    return err.message
  }
  const hit = Object.entries(taken).find(([, port]) => DEFAULTS.has(port))
  if (hit) return `SKYGGN_GRAFANA_OFFSET ${offset} puts ${hit[0]} on ${hit[1]}, a port a person's own stack takes by default: give another offset`
  const own = config({}, home).data
  if (inside(own, under)) return `its data would go in ${under}, inside ${own}, a person's own stack's data folder: set TMPDIR to another folder`
  return null
}

// The environment of each command it runs: the caller's, with no SKYGGN_GRAFANA_ setting of its own (a
// person's ports, data or retention), no Docker host, its own config, data, settings, cache and offset,
// its compose project, and `bin`, which holds a docker that refuses, first on the PATH.
export function envFor(env, { offset, data, cache, configFile, settings, bin }) {
  const out = Object.fromEntries(Object.entries(env).filter(([k]) => !k.startsWith('SKYGGN_GRAFANA_') && !['DOCKER_HOST', 'DOCKER_CONTEXT'].includes(k)))
  return {
    ...out,
    PATH: [bin, env.PATH].filter(Boolean).join(delimiter),
    COMPOSE_PROJECT_NAME: PROJECT,
    SKYGGN_GRAFANA_OFFSET: String(offset),
    SKYGGN_GRAFANA_DATA: data,
    SKYGGN_GRAFANA_CACHE: cache,
    SKYGGN_GRAFANA_CONFIG: configFile,
    SKYGGN_GRAFANA_SETTINGS: settings,
  }
}

// The docker it puts first on the PATH: it answers nothing and ends with 1, so no command reaches a
// Docker of the person's.
export const REFUSING_DOCKER = '#!/bin/sh\necho "docker: refused by the native check, which runs the stack natively" >&2\nexit 1\n'

// What is wrong with what `status --json` printed, given the `whose` each service must have: every
// service of the stack listed once, each with that answer (up, unless the answer is unknown, which is
// up as its port says), and `shown` for each service whose name must be another. Empty when nothing is.
export function statusWrong(text, whose, shown = {}) {
  let doc
  try {
    doc = JSON.parse(text)
  } catch {
    return [`status --json printed no JSON: ${String(text).trim().slice(0, 300) || 'nothing'}`]
  }
  const listed = (doc?.services ?? []).map(s => s.service)
  const out = []
  if (JSON.stringify([...listed].sort()) !== JSON.stringify([...SERVICES].sort())) out.push(`it lists ${listed.join(', ') || 'no service'}, not ${SERVICES.join(', ')}`)
  for (const s of doc?.services ?? []) {
    if (s.whose !== whose || (whose !== 'unknown' && s.up !== true)) out.push(`${s.service} is ${s.whose} and ${s.up ? 'up' : 'down'}, not ${whose}${whose === 'unknown' ? '' : ' and up'}`)
    if (shown[s.service] && s.shown !== shown[s.service]) out.push(`${s.service} is shown as ${s.shown}, not ${shown[s.service]}`)
  }
  return out
}

// The services whose process is not the one it was: another pid or start, or none on file. `before`
// and `after` hold each service's record ({ pid, start }), or nothing.
export function moved(before, after) {
  return SERVICES.filter(s => !before[s] || !after[s] || before[s].pid !== after[s].pid || before[s].start !== after[s].start)
}

// What is wrong with a command's output beside processes it cannot tell: a `cannot tell whether pid N is`
// line for each service's pid, and no line that says kill with a number.
export function cannotTellWrong(output, pids) {
  const out = SERVICES.filter(s => !new RegExp(`cannot tell whether pid ${pids[s]} is \\S+ \\(`).test(output)).map(s => `no line says it cannot tell whether pid ${pids[s]} is ${s}`)
  const kill = /^.*\bkill -?\w* ?\d+.*$/m.exec(output)
  if (kill) out.push(`a line says kill: ${kill[0].trim()}`)
  return out
}

// What is wrong with a command's output from another pid namespace: one line that names every service as
// started in another pid namespace and ends with the way out, `delete <files> in <folder>`, naming each of
// `files` (the pid files and records on file), and never offers a start.
export function awayWrong(output, files) {
  const line = output.split('\n').find(l => l.includes('started in another pid namespace'))
  if (!line) return ['no line says the stack was started in another pid namespace']
  const named = new Set(line.split(/ (?:was|were) started/)[0].split(/,? and |, /))
  const out = SERVICES.filter(s => !named.has(s)).map(s => `the line does not name ${s}: ${line.trim()}`)
  const way = /; if (?:it runs|they run) nowhere now \(.*\), delete (.+?) in .+$/.exec(line.trim())
  if (!way) out.push(`the line ends with no way out: ${line.trim()}`)
  else {
    const deleted = new Set(way[1].split(/,? and |, /))
    out.push(...files.filter(f => !deleted.has(f)).map(f => `the way out does not name ${f}: ${line.trim()}`))
  }
  if (/\bstart\b/.test(line)) out.push(`the line offers a start: ${line.trim()}`)
  return out
}

// The files of a folder, read as a map of name to text, that differ between two reads: changed, gone or new.
export function filesDiffer(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(f => before[f] !== after[f]).sort()
}

// What is wrong with what the stores held of the sample (a count each, or why it cannot say), before it
// was sent and after: anything before, or a store that holds none after.
export function landedWrong(before, after) {
  const text = held => Object.entries(held).map(([k, v]) => `${k} ${v}`).join(', ')
  if (Object.values(before).some(v => v !== 0)) return [`before the sample the stores answered ${text(before)}, not none`]
  return Object.values(after).every(v => typeof v === 'number' && v > 0) ? [] : [`after the sample: ${text(after)}`]
}

// What the stores hold of the sample before it is sent, read by `read` (a count each, or why it cannot
// say): read again every `every` ms for up to `within` ms while a store answers with an error and none
// holds any, since a store still starting is no answer; a store that holds some is given at
// once. `sleep` and `now` are the clock's.
export async function heldBefore(read, { within = 60000, every = 3000, sleep, now = Date.now }) {
  const until = now() + within
  for (;;) {
    const held = await read()
    const values = Object.values(held)
    if (values.some(v => typeof v === 'number' && v > 0) || values.every(v => typeof v === 'number') || now() >= until) return held
    await sleep(every)
  }
}

// The records to note, of those read: each whose pid is not noted yet and that `ours(rec)` judges the
// stack's own now. A noted record is never replaced, so one altered on file since cannot take its place.
export function toNote(noted, recs, ours) {
  return recs.filter(rec => !noted.has(rec.pid) && ours(rec))
}

// What says the stack was not up before a stop that must free its ports: a service with no record, or its
// own port free. `taken` holds the keys of the ports taken; a port never taken is no proof of one freed.
export function notUp(records, taken) {
  return SERVICES.flatMap(s => [...(records[s] ? [] : [`no record of ${s}`]), ...(taken.includes(READY_PORT[s]) ? [] : [`${s}'s port free`])])
}

// The processes of these process groups still running (`table` as a reader of proc-read.mjs lists
// them): a zombie has ended, and is not one. The state's first letter decides: macOS adds flags to it
// (`Z<`), and so does Linux's ps (`ZN`).
export function groupsLeft(table, groups) {
  return table.filter(p => groups.includes(p.pgrp) && !zombie(p.state))
}

// A record's text with another boot's id in it: what a reboot leaves on file.
export function withBoot(text, boot) {
  return `${JSON.stringify({ ...JSON.parse(text), boot })}\n`
}

// The check's outcome from its cases ({ name, status, why }): failed with any failed case, or with none at
// all; else passed, the skipped cases named beside it, since a skip is never a pass.
export function verdict(cases) {
  const of = status => cases.filter(c => c.status === status)
  if (!cases.length) return { status: 'failed', why: 'no case ran' }
  if (of('failed').length) return { status: 'failed', why: `${of('failed').map(c => c.name).join(', ')} failed: ${of('failed')[0].why}` }
  const skipped = of('skipped')
  return { status: 'passed', why: `${of('passed').length} cases passed${skipped.length ? `, ${skipped.length} skipped (${skipped.map(c => c.name).join(', ')}), each named below` : ''}` }
}

// --- the cases, by system ---

// Each system's cases, in the order they run. Linux's read /proc and make what unshare can (an empty
// /proc, another pid namespace); a Mac's read ps and lsof, and run the command where ps cannot run.
export const CASES = {
  linux: ['start', 'status', 'sample', 'start again', 'alloy', 'empty /proc', 'another pid namespace', 'another boot', 'stop', 'start after stop', 'reset'],
  macos: ['start', 'status', 'memory figures', 'sample', 'start again', 'ps that cannot run', 'signals refused', 'another start on file', 'stop', 'a taken port', 'may not listen', 'a cache behind a link', 'start after stop', 'up with Alloy', 'a bare start', 'reset'],
}

// On a Mac the stack starts (start, up) under one zone and locale and is read under another, neither
// UTC nor C, so a start's text that moved with either would read as another process's.
export const ZONES = {
  start: { TZ: 'Asia/Kolkata', LANG: 'de_DE.UTF-8', LC_ALL: 'de_DE.UTF-8' },
  read: { TZ: 'America/St_Johns', LANG: 'fr_FR.UTF-8', LC_ALL: 'fr_FR.UTF-8' },
}

// --- a start on file, moved ---

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// A start as ps prints it in UTC (`Www Mmm dD hh:mm:ss yyyy`, a day from 1 to 9 with a blank before
// it), moved by `minutes`, in the same form. Throws for a text in any other form.
export function startMoved(start, minutes) {
  const m = /^([A-Z][a-z]{2}) ([A-Z][a-z]{2}) ([ \d]\d) (\d\d):(\d\d):(\d\d) (\d{4})$/.exec(String(start))
  if (!m || !MONTHS.includes(m[2])) throw new Error(`not a start as ps prints it: ${JSON.stringify(start)}`)
  const d = new Date(Date.UTC(Number(m[7]), MONTHS.indexOf(m[2]), Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])) + minutes * 60000)
  const two = n => String(n).padStart(2, '0')
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, ' ')} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${d.getUTCFullYear()}`
}
// A record's text with another start in it.
export function withStart(text, start) {
  return `${JSON.stringify({ ...JSON.parse(text), start })}\n`
}

// --- what listens, by lsof ---

// lsof's arguments for every TCP socket on these ports, by number, with each one's state, in its
// field form: a process (p), a file (f), its protocol (P), its name (n) and its state (T, `ST=`).
export const lsofArgs = ports => ['-nP', `-iTCP:${ports.join(',')}`, '-Ts', '-F', 'pfPnT']

// The listening sockets among lsof's files (lsofFiles, in proc-read.mjs): { pid, address, port }, the
// address as lsof names it (`*` is every interface, an IPv6 address is in brackets).
export const listening = files => files.filter(f => f.state === 'LISTEN' && f.n && !f.n.includes('->')).map(f => {
  const at = f.n.lastIndexOf(':')
  return { pid: f.pid, address: f.n.slice(0, at), port: Number(f.n.slice(at + 1)) }
})

// What is wrong with what listens on the stack's ports (`ports` by key) while it runs: a port that
// listens on anything but 127.0.0.1, and a port free() calls taken (`taken`, its keys) that lsof shows
// nothing listening on, since what lsof shows of the others then proves nothing.
export function listensWrong(listeners, ports, taken) {
  const keyOf = port => Object.keys(ports).find(k => ports[k] === port)
  const out = listeners.filter(l => keyOf(l.port) && l.address !== '127.0.0.1').map(l => `port ${l.port} (${keyOf(l.port)}) listens on ${l.address}, not 127.0.0.1 alone (pid ${l.pid})`)
  for (const k of taken) if (!listeners.some(l => l.port === ports[k])) out.push(`lsof shows nothing listening on port ${ports[k]} (${k}), which is taken`)
  return out
}
// The stack's ports that still listen.
export function stillListening(listeners, ports) {
  const keyOf = port => Object.keys(ports).find(k => ports[k] === port)
  return listeners.filter(l => keyOf(l.port)).map(l => `port ${l.port} (${keyOf(l.port)}) still listens (pid ${l.pid})`)
}

// --- where ps cannot run ---

// The profile of a sandbox that allows all but running /bin/ps, and one that allows all.
export const NO_PS = '(version 1)(allow default)(deny process-exec (literal "/bin/ps"))'
export const ALLOW_ALL = '(version 1)(allow default)'
// What says the sandbox does not stop /bin/ps, from what a shell inside it gave for `/bin/ps -p $$`
// (spawnSync's answer); '' when it does.
export function bitesWrong(r) {
  if (r.error) return `sandbox-exec could not be run: ${r.error.code ?? r.error.message}`
  const row = String(r.stdout ?? '').split('\n').find(l => /^\s*\d+\s/.test(l))
  if (row) return `/bin/ps still runs inside the sandbox: it printed ${row.trim()}`
  if (r.status === 0) return `the shell inside the sandbox ended 0 with no row of ps: ${String(r.stderr ?? '').trim() || 'nothing said'}`
  return ''
}
// What is wrong with a command's lines where ps cannot run: each service's cannot-tell line says to
// run the command outside the sandbox, and no line offers a file to delete.
export function sandboxWrong(output, pids) {
  const lines = String(output).split('\n')
  const out = []
  for (const s of SERVICES) {
    const line = lines.find(l => l.includes(`cannot tell whether pid ${pids[s]} is `))
    if (line && !line.includes('run this command outside the sandbox')) out.push(`the line of ${s} does not say to run the command outside the sandbox: ${line.trim()}`)
  }
  const del = lines.find(l => /\bdelete\b/.test(l))
  if (del) out.push(`a line offers a file to delete: ${del.trim()}`)
  return out
}

// --- where signals or a bind are refused ---

// A sandbox that refuses every signal but 0 (whether a pid runs), and one that refuses every bind.
// sandbox-exec runs no setuid program, so inside either ps cannot run.
export const NO_SIGNAL = '(version 1)(allow default)(deny signal)(allow signal (signal-number 0))'
export const NO_BIND = '(version 1)(allow default)(deny network-bind)'
// What `node -e` runs inside the sandbox to show what it lets through: kill(pid, 0) of argv[1] and a TERM
// to argv[2], a line each, `ok` or the error's code; and a listen on 127.0.0.1, `ok` or the error's code.
export const SIGNAL_PROBE = 'for (const [p, s] of [[process.argv[1], 0], [process.argv[2], "SIGTERM"]]) { try { process.kill(Number(p), s); console.log("ok") } catch (e) { console.log(e.code) } }'
export const BIND_PROBE = 'const s = require("node:net").createServer(); s.once("error", e => console.log(e.code)); s.listen({ port: 0, host: "127.0.0.1" }, () => { console.log("ok"); s.close() })'
// What the signal probe said (spawnSync's answer), its two lines read.
export const probeSaid = r => { const [zero, term] = String(r.stdout ?? '').trim().split('\n'); return { zero: zero || 'nothing', term: term || 'nothing' } }
// What says the sandbox does not refuse a TERM, from the probe and whether the check's own child it was
// sent to still runs; '' when it refuses.
export function signalBitesWrong(r, lived) {
  if (r.error) return `sandbox-exec could not be run: ${r.error.code ?? r.error.message}`
  const { term } = probeSaid(r)
  if (term === 'ok' || !lived) return `a TERM from inside the sandbox reached a child of the check's own (it said ${term}${lived ? '' : ', and the child ended'})`
  if (term !== 'EPERM') return `a TERM from inside the sandbox said ${term}, not EPERM${r.status ? ` (it ended ${r.status}: ${String(r.stderr ?? '').trim().slice(0, 300)})` : ''}`
  return ''
}
// What is wrong with stop's or down's lines where signals are refused: each service's pid on a line that
// it cannot be stopped (the system refused the signal) or cannot be told whose it is (ps cannot run
// there), and no line that says it stopped or killed anything.
export function refusedWrong(output, pids) {
  const text = String(output)
  const out = SERVICES.filter(s => !text.includes(`cannot stop ${s} (pid ${pids[s]}): the system refused the signal`) && !new RegExp(`cannot tell whether pid ${pids[s]} is \\S+ \\(`).test(text)).map(s => `no line says ${s} (pid ${pids[s]}) cannot be stopped or told`)
  const done = text.split('\n').find(l => /^stopped /.test(l) || l.includes('killed it'))
  if (done) out.push(`a line says it stopped something: ${done.trim()}`)
  return out
}
// What says the sandbox does not refuse a bind, from the bind probe; '' when it refuses.
export function bindBitesWrong(r) {
  if (r.error) return `sandbox-exec could not be run: ${r.error.code ?? r.error.message}`
  const said = String(r.stdout ?? '').trim() || 'nothing'
  return ['EPERM', 'EACCES'].includes(said) ? '' : `a listen on 127.0.0.1 inside the sandbox said ${said}, not EPERM or EACCES`
}
// What is wrong with start's lines where it may not listen: the one line that says so, and no port in use.
export function noListenWrong(output) {
  const text = String(output)
  return [
    ...(text.includes('this command may not listen on 127.0.0.1 here (a sandbox?)') ? [] : ['no line says this command may not listen on 127.0.0.1 here (a sandbox?)']),
    ...[...text.matchAll(/^.*is in use.*$/gm)].map(m => `a line says a port is in use: ${m[0].trim()}`),
  ]
}

// --- a bare start where no docker command is ---

// What is wrong with a bare start's lines and the way it saved: it starts natively with no reason after
// it (`starting the stack natively`, the line alone), and saves the way native.
export function bareStartWrong(output, way) {
  const lines = String(output).split('\n').map(l => l.trim())
  const out = []
  const said = lines.find(l => l.startsWith('starting the stack'))
  if (said !== 'starting the stack natively') out.push(`start said ${said ? `"${said}"` : 'no starting line'}, not "starting the stack natively" with no reason after it`)
  if (way !== 'native') out.push(`the way saved is ${way ?? 'none'}, not native`)
  return out
}
// A line of doctor's, by its label: the words after it, or undefined.
export const doctorSays = (text, label) => new RegExp(`^${label} +(.*)$`, 'm').exec(String(text))?.[1]
// What is wrong with doctor's lines on a Mac with no docker command: the docker line says the native
// stack needs none, the native line begins with `native`, and neither is to fix.
export function doctorMacWrong(text, native) {
  const out = []
  const docker = doctorSays(text, 'docker')
  if (docker !== 'no docker command: the native stack needs none') out.push(`its docker line is ${docker === undefined ? 'missing' : `"${docker}"`}, not "no docker command: the native stack needs none"`)
  const line = doctorSays(text, 'native')
  if (!line?.startsWith(native)) out.push(`its native line is ${line === undefined ? 'missing' : `"${line}"`}, not "${native}…"`)
  const fix = /^\d+ to fix: (.*)$/m.exec(String(text))?.[1].split(', ') ?? []
  for (const l of ['docker', 'native']) if (fix.includes(l)) out.push(`it counts ${l} to fix`)
  return out
}

// --- the Mac's memory figures ---

// What each collector sends of the memory on a Mac, as Prometheus names it: the plain collector its use
// by state beside the limit, Alloy the five names of its exporter (the contract's, marked macOS).
export const MAC_MEMORY = {
  otelcol: { usage: 'system_memory_usage_bytes', limit: 'system_memory_limit_bytes', states: ['used', 'free', 'inactive'] },
  alloy: { names: ['node_memory_total_bytes', 'node_memory_free_bytes', 'node_memory_inactive_bytes', 'node_memory_swap_total_bytes', 'node_memory_swap_used_bytes'] },
}
// The instant query of those figures.
export const memoryQuery = collector => (collector === 'alloy'
  ? `{__name__=~"${MAC_MEMORY.alloy.names.join('|')}", job="machine"}`
  : `{__name__=~"${MAC_MEMORY.otelcol.usage}|${MAC_MEMORY.otelcol.limit}", job="machine"}`)

const GB = n => `${(n / 1e9).toFixed(2)} GB`
// What is wrong with those figures in Prometheus (`vector`, an instant query's result), and what they
// say. The plain collector: used, free and inactive, which add up to the limit within 1%. Alloy: each
// of its five names, the total above nothing.
export function memoryWrong(vector, collector) {
  const rows = (Array.isArray(vector) ? vector : []).map(r => ({ name: r.metric?.__name__, state: r.metric?.state, value: Number(r.value?.[1]) }))
  if (collector === 'alloy') {
    const missing = MAC_MEMORY.alloy.names.filter(n => !rows.some(r => r.name === n))
    if (missing.length) return { wrong: [`Prometheus holds no ${missing.join(', ')}`] }
    const of = n => rows.find(r => r.name === n).value
    const total = of('node_memory_total_bytes')
    if (!(total > 0)) return { wrong: [`node_memory_total_bytes is ${total}`] }
    return { wrong: [], said: `Prometheus holds Alloy's five memory names: total ${GB(total)}, free ${GB(of('node_memory_free_bytes'))}, inactive ${GB(of('node_memory_inactive_bytes'))}`, used: total - of('node_memory_free_bytes') - of('node_memory_inactive_bytes') }
  }
  const { usage, limit, states } = MAC_MEMORY.otelcol
  const by = Object.fromEntries(states.map(s => [s, rows.find(r => r.name === usage && r.state === s)?.value]))
  const cap = rows.find(r => r.name === limit)?.value
  const missing = states.filter(s => !Number.isFinite(by[s]))
  if (missing.length) return { wrong: [`Prometheus holds no ${usage} with state ${missing.join(', ')}`] }
  if (!(cap > 0)) return { wrong: [`Prometheus holds no ${limit}`] }
  const sum = states.reduce((n, s) => n + by[s], 0)
  if (Math.abs(sum - cap) > cap / 100) return { wrong: [`used, free and inactive add up to ${sum}, not the limit ${cap}`] }
  return { wrong: [], said: `Prometheus holds used ${GB(by.used)}, free ${GB(by.free)} and inactive ${GB(by.inactive)}, which add up to the limit ${GB(cap)}`, used: by.used }
}
// The plain collector's memory figures Prometheus still holds within the minute Memory reads: while any
// is there, Memory's rows after a switch to Alloy may be the plain collector's last, not Alloy's.
export const PLAIN_LEFT = 'count(last_over_time({__name__=~"system_memory_usage_bytes|system_memory_limit_bytes|system_paging_usage_bytes", job="machine"}[1m]))'
// What says the plain collector's figures are still within the minute, from PLAIN_LEFT's answer.
export function plainLeftWrong(vector) {
  const n = Number((Array.isArray(vector) ? vector : [])[0]?.value?.[1])
  return n > 0 ? [`the plain collector's figures are still within the minute (${n} series)`] : []
}
// Memory's swap line: the plain collector sends no swap figure on a Mac (a 0 that measures nothing), so
// under it this target gives no row there; Alloy's is a true reading.
export const SWAP_REF = 'C'
// How far Memory's A may read from Alloy's own used, asked a moment before: a scrape may land between.
export const USED_WITHIN = 0.03
// What is wrong with the Memory panel's answers on a Mac under `collector` (`answers`, { refId, rows,
// value, error }): each target gives a row, but the swap line under the plain collector, which gives
// none; under Alloy, A reads Alloy's own used (`used`) within USED_WITHIN.
export function memoryRowsWrong(answers, collector, used) {
  const out = []
  for (const a of answers) {
    if (a.error) out.push(`Memory's ${a.refId} gives an error: ${a.error}`)
    else if (collector === 'otelcol' && a.refId === SWAP_REF) { if (a.rows > 0) out.push(`Memory's ${a.refId} gives a row under the plain collector, which sends no swap figure on a Mac`) }
    else if (!(a.rows > 0)) out.push(`Memory's ${a.refId} gives no row`)
    else if (collector === 'alloy' && a.refId === 'A' && !(Math.abs(a.value - used) <= used * USED_WITHIN)) out.push(`Memory's A reads ${GB(a.value)}, not Alloy's used ${GB(used)}`)
  }
  return out
}
// What the Memory panel's answers say, once memoryRowsWrong finds nothing.
export function memoryRowsSaid(answers, collector, used) {
  const refs = answers.map(a => a.refId)
  if (collector === 'otelcol') return `Memory's ${refs.filter(r => r !== SWAP_REF).join(', ')} each give a row, and ${SWAP_REF} none: the plain collector sends no swap figure on a Mac`
  const a = answers.find(x => x.refId === 'A')
  return `Memory's ${refs.join(', ')} each give a row, A reading ${GB(a?.value)} against Alloy's used ${GB(used)}`
}

// vm_stat's text read, in bytes: its page size, then each count it names that the Memory panel's words
// stand on (free, active, inactive, speculative, wired, and what the compressor holds). null when it
// names no page size.
export function vmStat(text) {
  const size = /page size of (\d+) bytes/.exec(String(text))
  if (!size) return null
  const page = Number(size[1])
  const count = label => { const m = new RegExp(`^"?${label}"?:\\s+(\\d+)\\.`, 'm').exec(text); return m ? Number(m[1]) * page : undefined }
  return { page, free: count('Pages free'), active: count('Pages active'), inactive: count('Pages inactive'), speculative: count('Pages speculative'), wired: count('Pages wired down'), compressed: count('Pages occupied by compressor') }
}
// For the record, vm_stat beside Prometheus's used: what the words "used is the rest (active, wired and
// compressed)" stand on.
export function vmStatSaid(v, used) {
  if (!v) return 'vm_stat printed no page size'
  const rest = (v.active ?? 0) + (v.wired ?? 0) + (v.compressed ?? 0)
  return `vm_stat: active ${GB(v.active ?? 0)}, wired ${GB(v.wired ?? 0)}, compressed ${GB(v.compressed ?? 0)} (together ${GB(rest)}), inactive ${GB(v.inactive ?? 0)}, speculative ${GB(v.speculative ?? 0)}, free ${GB(v.free ?? 0)}; Prometheus's used ${Number.isFinite(used) ? GB(used) : 'unknown'}`
}
