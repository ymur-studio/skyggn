// Whose process a pid is: the stack's own, gone, or one that cannot be told; the lines the commands
// say of a service that cannot be told, runs from another cache or was started in another place
// (cannotTellLine, elsewhereLine, awayWords); reset's guard against a pid file it cannot vouch for
// (resetGuard); and whether a port is free. Linux's /proc, and macOS's ps, are read through `io`,
// which a spec replaces.
//
// A record is written as a service starts, in one write, with nothing awaited between the spawn and
// the write: { pid, program, start, boot, ns }. On Linux `program` is the program's real path, `start`
// field 22 of /proc/<pid>/stat (its start in ticks since boot), `boot` the boot's id and `ns` the pid
// namespace the pid was counted in. On macOS `program` is the path handed to spawn, which is what ps
// prints first of the command, `start` the start time as ps prints it, and `boot` and `ns` the word
// `macos`. Only 'ours' is ever signaled.
import { spawnSync } from 'node:child_process'
import { readFileSync, readlinkSync } from 'node:fs'
import { connect, createServer } from 'node:net'

// The boot and the namespace of every record written on macOS, and of every read made there.
export const MACOS = 'macos'
// ps, by its full path, with the zone and the locale pinned: it prints the start in the local zone.
export const PS = '/bin/ps'
export const PS_ENV = { PATH: '/usr/bin:/bin', LC_ALL: 'C', TZ: 'UTC0' }
export const psArgs = pid => ['-ww', '-o', 'pid=', '-o', 'stat=', '-o', 'lstart=', '-o', 'command=', '-p', String(pid)]

export const PROC_IO = {
  // kill(pid, 0) in a word: 'ok', or its error's code (ESRCH: no such process; EPERM: another user's)
  kill: pid => { try { process.kill(pid, 0); return 'ok' } catch (err) { return err.code ?? String(err) } },
  read: path => readFileSync(path, 'utf8'),
  link: path => readlinkSync(path),
  // ps's answer of one pid, as spawnSync gives it
  ps: pid => spawnSync(PS, psArgs(pid), { encoding: 'utf8', env: PS_ENV, timeout: 2000, stdio: ['ignore', 'pipe', 'pipe'] }),
}

const attempt = f => { try { return f() } catch { return undefined } }

// One row of ps: the pid, the state with its flags, the start as `Www Mmm dD hh:mm:ss yyyy` (a day
// from 1 to 9 has a blank before it), the blanks it is padded with, and the command. Blanks alone
// part them: a row with a tab among them is none.
const ROW = /^ *(\d+) +(\S+) +([A-Z][a-z]{2} [A-Z][a-z]{2} [ \d]\d \d\d:\d\d:\d\d \d{4}) +(.*)$/

// ps's text of one pid: `{ row: { state, start, command } }` when it is one row of that pid, else
// `{ why }`. No row at all is `{ none: true }`: the pid may have ended between kill and ps.
export function psRow(text, pid) {
  const lines = String(text ?? '').split('\n').filter(l => l !== '')
  if (!lines.length) return { none: true, why: 'ps says nothing of it' }
  const m = lines.length === 1 ? ROW.exec(lines[0]) : null
  if (!m || Number(m[1]) !== pid) return { why: 'ps printed what cannot be read' }
  return { row: { state: m[2], start: m[3], command: m[4] } }
}

// What ps says of a pid: its row, or why there is none. A spawn that fails is a sandbox most likely.
// Its exit status says nothing: ps ends with 1 when the pid is not there. A ps cut short by a signal of
// its own (a Ctrl-C at the terminal reaches it too) says so.
function psSays(pid, io) {
  const r = io.ps(pid)
  if (r.error?.code === 'ETIMEDOUT') return { why: 'ps did not answer within 2 s' }
  if (!r.error && r.signal) return { why: `ps was stopped (${r.signal})` }
  if (r.error) return { why: 'ps cannot run here (a sandbox?)', sandbox: true }
  return psRow(r.stdout, pid)
}

// What macOS's ps says of a pid now: kill(pid, 0) first, then its row. A pid alive with no row that
// can be read is asked once more: gone by then, or it cannot be told (`unread` says why).
function seenByPs(pid, io) {
  const here = { ns: MACOS, boot: MACOS }
  const signal = io.kill(pid)
  if (signal !== 'ok' && signal !== 'EPERM') return { signal, ...here }
  const got = psSays(pid, io)
  if (got.row) return { signal, ...here, ...got.row }
  const again = io.kill(pid)
  if (again !== 'ok' && again !== 'EPERM') return { signal: again, ...here }
  return { signal: again, ...here, unread: got.why, ...(got.sandbox ? { sandbox: true } : {}) }
}

// What the system says of a pid now: { signal, state, start, boot, ns }, each undefined where it
// cannot be read, with the program's path from /proc (`program`) or the command ps prints
// (`command`). `ns` is this command's own pid namespace, the one `pid` is counted in, or `macos`.
// A process can end between two of the reads, and its parent can collect it: the program is read before
// the state, so one that ended in between reads as ended, and a pid with no state to read is asked for
// once more, last, so one collected in between reads as gone.
export function seenOf(pid, io = PROC_IO, platform = process.platform) {
  if (platform === 'darwin') return seenByPs(pid, io)
  const signal = io.kill(pid)
  const ns = attempt(() => io.link('/proc/self/ns/pid'))
  // read whatever kill says: one boot's id holds for every namespace of the kernel
  const boot = attempt(() => io.read('/proc/sys/kernel/random/boot_id').trim())
  const runs = said => said === 'ok' || said === 'EPERM'
  if (!runs(signal)) return { signal, ns, boot }
  const program = attempt(() => io.link(`/proc/${pid}/exe`).replace(/ \(deleted\)$/, ''))
  const stat = attempt(() => io.read(`/proc/${pid}/stat`))
  if (stat === undefined) {
    const again = io.kill(pid)
    return { signal: again, ns, boot, ...(runs(again) ? { program } : {}) }
  }
  // the program's name may hold a ')' or a blank: the fields start after the last ')'
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
  return { signal, ns, boot, state: fields[0], start: fields[19], program }
}

// The record of a process just started, from what was seen of it, or null when its start cannot be
// read (`seen` says why).
export const recordFrom = (pid, program, seen) => (seen.start && seen.boot && seen.ns ? { pid, program, start: seen.start, boot: seen.boot, ns: seen.ns } : null)
export const recordOf = (pid, program, io = PROC_IO, platform = process.platform) => recordFrom(pid, program, seenOf(pid, io, platform))

// A record's text read back, or null when it is not one whole record.
export function parseRecord(text) {
  let r
  try { r = JSON.parse(text) } catch { return null }
  const str = v => typeof v === 'string' && v !== ''
  return r && Number.isInteger(r.pid) && r.pid > 0 && str(r.program) && str(r.start) && str(r.boot) && str(r.ns) ? r : null
}

// A program's path that ps prints as it was handed to spawn: printable ASCII with no backslash. ps
// prints any other byte in a form of its own, so the path would never be known again.
export const printable = path => /^[\x20-\x5b\x5d-\x7e]*$/.test(path)

// The state's first letter decides: macOS adds flags to it (`Z<`, `S<s`).
export const zombie = state => /^[ZX]/.test(state ?? '')
const onMac = seen => seen.ns === MACOS
const says = (answer, why, more = {}) => ({ answer, why, ...more })
// No such pid here. With no /proc to say which pid namespace this is, the pid may be alive in another.
export const noSuchPid = seen => (seen.ns ? says('gone', 'no such process') : says('unknown', '/proc cannot be read here, so it may run in another pid namespace'))
const anotherUser = seen => says('unknown', onMac(seen) ? 'this command may not signal it (another user\'s, or a sandbox)' : 'it runs as another user')
const signalSays = seen => says('unknown', `asked whether it runs, the system says ${seen.signal}`)
// why the start could not be read; where ps cannot run, the line says to run the command outside
const unread = seen => (onMac(seen) ? says('unknown', seen.unread ?? 'ps says nothing of it', seen.sandbox ? { sandbox: true } : {}) : says('unknown', '/proc cannot be read for it'))
// whether it runs the record's program: /proc's path, or ps's command that is the path or begins
// with it and a blank (no argument of it is ever said)
const runs = (seen, program) => (seen.command !== undefined ? seen.command === program || seen.command.startsWith(`${program} `) : seen.program === program)

// What a record says of its pid now. `away`: the record was written where the pid names another
// process: in another pid namespace of this boot (`namespace`), or on the other system (`system`, a
// data folder that macOS and Linux share); it reads as gone, and none of its files may be cleared from
// here. No process outlives its boot, in any namespace: another boot decides first.
export function judge(rec, seen) {
  if ((rec.ns === MACOS) !== onMac(seen)) return says('gone', `started on ${rec.ns === MACOS ? 'macOS' : 'Linux'}`, { away: 'system' })
  if (seen.boot && seen.boot !== rec.boot) return says('gone', 'it started in another boot')
  if (seen.ns && seen.ns !== rec.ns) return says('gone', `started in another pid namespace (${rec.ns})`, { away: 'namespace' })
  if (seen.signal === 'ESRCH') return noSuchPid(seen)
  if (seen.signal !== 'ok' && seen.signal !== 'EPERM') return signalSays(seen)
  if (!seen.start || !seen.boot) return unread(seen)
  if (seen.start !== rec.start) return says('gone', 'it started after the stack\'s')
  if (zombie(seen.state)) return says('gone', 'it has ended, and waits for its parent')
  if (seen.signal === 'EPERM') return anotherUser(seen)
  if (!onMac(seen) && !seen.program) return says('unknown', 'its program cannot be read')
  if (!runs(seen, rec.program)) return says('unknown', onMac(seen) ? 'it started then, but runs another command' : `it started then, but runs ${seen.program}`)
  return says('ours', 'same start, boot and program')
}

// A pid with no record of its own (a stack started by 0.20.0 or before, or by an older clone since),
// judged by its program alone. `owns(program)` says whether a program read is the stack's: true, false,
// or { elsewhere } for the service's build in another cache. A pid that kill refuses cannot be told,
// whoever owns the `.pid` file: a stack in another pid namespace or a container counts its pids there,
// and here the same numbers may be another user's. On macOS, where no version ran the stack without
// a record, only a pid that is no more, or has ended, says anything.
export function judgeBare(seen, owns) {
  if (seen.program) {
    const own = owns(seen.program)
    return own === true ? says('ours', 'its program') : own ? says('elsewhere', 'its build in another cache', own) : says('gone', `it runs ${seen.program}`)
  }
  if (seen.signal === 'ESRCH') return noSuchPid(seen)
  if (seen.signal !== 'ok' && seen.signal !== 'EPERM') return signalSays(seen)
  if (zombie(seen.state)) return says('gone', 'it has ended, and waits for its parent')
  if (seen.signal === 'EPERM') return anotherUser(seen)
  if (onMac(seen)) return seen.start ? says('unknown', 'nothing was written down of its start') : unread(seen)
  return says('unknown', seen.state ? 'its program cannot be read' : '/proc cannot be read for it')
}

// The line every command says of a service that cannot be told: never `kill`, and the command that
// shows what the pid is. `files`, in the folder `dir`, are the ones that name it, for a person who
// finds it is not the stack's. Where ps cannot run (`sandbox`), the way out is to run the command
// outside, and no file is offered for deletion. Reset's guard hands `place` (where a stack started from
// this folder may still run, in words) and `more` (what else it read of the service): the files are then
// offered only once no such stack runs in another place either, since ps here cannot see there.
export function cannotTellLine(name, pid, why, dir, files, { sandbox = false, place, more = [] } = {}) {
  const what = pid ? `pid ${pid} is ${name}` : `${name} runs`
  const head = `cannot tell whether ${what} (${why}): nothing sent to it`
  if (sandbox) return [head, ...more, 'run this command outside the sandbox'].join('; ')
  const show = pid ? [`ps -o pid,lstart,args -p ${pid} shows what it is`] : []
  if (place === undefined) return [head, ...show, ...more, `if it is not this stack's, delete ${files.join(' and ')} in ${dir}`].join('; ')
  const offer = files.length ? [`if it is not this stack's and no stack started from this folder runs in another place (${place}), delete ${listed(files)} in ${dir}, then run reset again`] : []
  return [head, ...show, ...more, ...offer].join('; ')
}

const listed = ss => (ss.length > 1 ? `${ss.slice(0, -1).join(', ')} and ${ss.at(-1)}` : ss[0])

// The line for services whose build runs from another cache (`dir`), not this command's (`cache`).
export const elsewhereLine = (services, dir, cache) =>
  `${services.join(', ')} still ${services.length > 1 ? 'run' : 'runs'} from ${dir}, not from ${cache}: run this again with SKYGGN_GRAFANA_CACHE=${dir}`

// The line for services whose record was written in another pid namespace, or on the other system (a
// data folder macOS and Linux share): from here they look gone, and their files stay where they were
// written. `kinds` gives each service's `away`; `onFile` the names of the files in `dir`. The way out
// names the files that point at them, never a start: where they still run, a start here would put a
// second stack on the data.
export function awayWords(services, kinds, dir, onFile, platform = process.platform) {
  // macOS has no pid namespace: there, every such record is the other system's
  const other = s => kinds[s] === 'system' || (kinds[s] !== 'namespace' && platform === 'darwin')
  return [true, false].map(sys => services.filter(s => other(s) === sys)).filter(ss => ss.length).map(ss => {
    const files = ss.flatMap(s => [`${s}.pid`, `${s}.process`]).filter(f => onFile.includes(f))
    const many = ss.length > 1
    const sys = other(ss[0])
    const where = sys ? `on ${platform === 'darwin' ? 'Linux' : 'macOS'}` : 'in another pid namespace'
    const again = sys ? '' : ` (${many ? 'their' : 'its'} container, or WSL, was started again)`
    return `${listed(ss)} ${many ? 'were' : 'was'} started ${where}, where ${many ? 'they' : 'it'} may still run: nothing sent, ${dir} kept; ` +
      `if ${many ? 'they run' : 'it runs'} nowhere now${again}, delete ${listed(files)} in ${dir}`
  }).join('; ')
}

// --- reset's guard ---
//
// reset --yes deletes the data folder, and stops what it calls ours first; a pid file it cannot vouch
// for may name a stack that still runs elsewhere on the same data. A bare file is (a) a .pid with no
// whole record of its own pid (no .process, or a whole .process naming another pid), (b) a .pid that
// holds no pid or cannot be read, with no whole .process beside it, or (c) a .process that is not a
// whole record or cannot be read. A .pid holding no pid beside a whole .process is not bare: the record
// decides, as in look.

// Which bare form the service's files are, or null where a whole record decides (or nothing is on file).
const bareForm = f => {
  if (f.processThere && !f.record) return 'c'
  if (f.record && (!f.pid || f.record.pid === f.pid)) return null
  if (f.pidThere) return f.pid ? 'a' : 'b'
  return null
}

// What a pid reads as, in words.
const readAs = (pid, p) => (p.answer === 'ours' ? `pid ${pid} runs this stack's build here`
  : p.answer === 'unknown' ? `pid ${pid} cannot be told (${p.why})`
    : p.away ? `pid ${pid} was ${p.why}` : `pid ${pid} reads as gone here (${p.why})`)

// Where a stack started from this folder may still run, by the system: macOS has no pid namespace.
const placeOf = platform => (platform === 'darwin' ? 'another system that shares this folder' : 'a second WSL distro, a container, another pid namespace')
const OUTSIDE = 'run this command outside the sandbox'

// How to see each of these pids, `[pid, its reading]`, that reads ours or cannot be told: ps, or, where
// ps cannot run here, to run the command outside the sandbox. A pid that reads gone gets neither.
function seeing(pids) {
  const seen = pids.filter(([, p]) => p.answer === 'ours' || p.answer === 'unknown')
  const ps = seen.filter(([, p]) => !p.sandbox).map(([pid]) => `ps -o pid,lstart,args -p ${pid}`)
  return [
    ...(ps.length ? [`${listed(ps)} ${ps.length > 1 ? 'show what each is' : 'shows what it is'}`] : []),
    ...(seen.some(([, p]) => p.sandbox) ? [OUTSIDE] : []),
  ]
}

// What else the guard read of a service whose line is the one every command gives (cannot be told, or
// another cache): the whole record of another pid, what that pid reads as and how to see it; and a
// .pid or .process that cannot be read, with the error.
const besides = f => [
  ...(f.other ? [`${f.service}.process names another pid: ${readAs(f.record.pid, f.other)}`, ...seeing([[f.record.pid, f.other]])] : []),
  ...(f.pidError ? [`${f.service}.pid cannot be read (${f.pidError})`] : []),
  ...(f.processError ? [`${f.service}.process cannot be read (${f.processError})`] : []),
]

// The files of a service the guard holds that a person may delete, each on its line's condition: the
// .pid when its pid reads gone or cannot be told, or reads ours beside a .process that is no whole
// record (once that pid no longer runs); the .process when it is no whole record, or names another pid
// that reads gone (away included). The .process of another pid that reads ours or cannot be told is
// never offered.
function offered(f) {
  const s = f.service
  const own = f.look.answer === 'gone' || f.look.answer === 'unknown' || (f.look.answer === 'ours' && f.processThere && !f.record)
  return [
    ...(f.pidThere && own ? [`${s}.pid`] : []),
    ...(f.processThere && (f.record ? f.other?.answer === 'gone' : own) ? [`${s}.process`] : []),
  ]
}

// The refusal of one bare file whose look is gone or ours: the files that point at a process (one that
// cannot be read with its error), what each pid reads as, how to see each pid that reads ours or cannot
// be told, and the files to delete with the condition each rests on: a pid that reads gone here, once it
// runs nowhere, in any place; a pid of this stack's build here, once it no longer runs; a file whose pid
// is not known, once no stack started from this folder runs anywhere. It offers no start, stop or down:
// those clear the file unchecked.
function bareLine(f, form, dir, platform) {
  const s = f.service
  const record = f.processError ? `${s}.process cannot be read (${f.processError})` : `${s}.process is not a whole record`
  const empty = f.pidError ? `cannot be read (${f.pidError})` : 'holds no pid'
  const head = form === 'a' ? `${s}.pid names pid ${f.pid}${f.record ? ` and ${s}.process pid ${f.record.pid}` : ', with no record of it'}`
    : form === 'b' ? `${s}.pid ${empty}, with no record beside it`
      : `${record}${f.pidThere ? (f.pid ? `, beside ${s}.pid naming pid ${f.pid}` : `, beside ${s}.pid that ${empty}`) : ''}`
  const pids = [...(f.pid ? [[f.pid, f.look]] : []), ...(f.other ? [[f.record.pid, f.other]] : [])]
  const readings = pids.map(([pid, p]) => readAs(pid, p))
  const files = offered(f)
  // the pids the files offered rest on: the .pid's own, and the other record's when that is offered
  const tied = [...(f.pid && files.includes(`${s}.pid`) ? [f.pid] : []), ...(f.other && files.includes(`${s}.process`) ? [f.record.pid] : [])]
  const ours = f.look.answer === 'ours' && files.includes(`${s}.pid`) ? [`pid ${f.pid} no longer runs`] : []
  // a .pid with no pid read from it, or a .process not whole, rests on no pid that is known
  const untied = (files.includes(`${s}.pid`) && !f.pid) || (files.includes(`${s}.process`) && !f.record)
  const gone = tied.filter(pid => pid !== f.pid || !ours.length)
  const when = [...ours, untied || !gone.length ? 'none runs anywhere' : `${gone.length > 1 ? `pids ${listed(gone.map(String))} run` : `pid ${gone[0]} runs`} nowhere, in any place`]
  return [
    `${head}${readings.length ? `: ${readings.join(', ')}` : ''}`,
    ...seeing(pids),
    ...(files.length ? [`a stack started from this folder may still run in another place (${placeOf(platform)}): once ${when.join(' and ')}, delete ${listed(files)} in ${dir}, then run reset again`] : []),
  ].join('; ')
}

// Whether reset may go on, decided before anything is stopped: no lines, or the refusal's. `files`, one
// entry a service, from the reads look made: { service, name (as printed), pidThere, pid (0 where the
// .pid holds none or cannot be read), pidError (the error code where the .pid cannot be read),
// processThere, record (the whole record, or null where the .process does not parse or cannot be read),
// processError (the error code where it cannot be read), look (the command's answer for the service),
// other (judge's answer of a whole record that names another pid than the .pid's) }. A bare (a) whose
// look is ours goes on, as stopAll stops it, unless its record names another pid that reads anything but
// gone and not away; every other bare file refuses. One that cannot be told gets the line every command
// says of it, with the guard's place, and one that runs from another cache the grouped line every
// command says; each adds what else was read of the service (`besides`). `held` names the services
// refused.
export function resetGuard(files, { dir, cache, platform = process.platform }) {
  const held = files.filter(f => {
    const form = bareForm(f)
    if (!form) return false
    return !(form === 'a' && f.look.answer === 'ours' && (!f.other || (f.other.answer === 'gone' && !f.other.away)))
  })
  const by = new Map()
  for (const f of held.filter(x => x.look.answer === 'elsewhere')) by.set(f.look.elsewhere, [...(by.get(f.look.elsewhere) ?? []), f])
  const lines = [
    ...held.filter(f => f.look.answer !== 'elsewhere').map(f => (f.look.answer === 'unknown'
      ? cannotTellLine(f.name, f.look.pid, f.look.why, dir, offered(f), { sandbox: f.look.sandbox, place: placeOf(platform), more: besides(f).filter(x => !(f.look.sandbox && x === OUTSIDE)) })
      : bareLine(f, bareForm(f), dir, platform))),
    ...[...by].map(([from, fs]) => [elsewhereLine(fs.map(f => f.service), from, cache), ...fs.flatMap(besides)].join('; ')),
  ]
  return { held: held.map(f => f.service), lines }
}

// --- whether a port is free ---

// Whether the port can be bound on 127.0.0.1 now, alone: true, false (taken), or 'refused' where this
// process may not listen there (EPERM or EACCES: a sandbox, or a port below 1024 on Linux).
export function bindFree(port) {
  return new Promise(done => {
    const server = createServer()
    server.once('error', err => done(err.code === 'EPERM' || err.code === 'EACCES' ? 'refused' : false))
    server.listen({ port, host: '127.0.0.1', exclusive: true }, () => server.close(() => done(true)))
  })
}

export const CONNECT_MS = 500
// Whether something answers a connection to the port on 127.0.0.1 within CONNECT_MS: refused, or
// nothing by then, is no.
export function answersConnect(port, dial = p => connect({ port: p, host: '127.0.0.1' })) {
  return new Promise(done => {
    const socket = dial(port)
    const end = yes => { clearTimeout(timer); socket.destroy(); done(yes) }
    const timer = setTimeout(() => end(false), CONNECT_MS)
    socket.once('connect', () => end(true))
    socket.once('error', () => end(false))
  })
}

// Whether a port of the stack is free: the one rule for the command and the checks. It must be
// bound on 127.0.0.1. On macOS that bind also works beside a listener on every address (0.0.0.0 or
// ::), so there a bind that worked is followed by a connection: answered is taken. Elsewhere,
// connecting is no test: on some machines a connection to a closed port hangs instead of being
// refused. A bind the system refuses is 'refused': neither free nor taken. `bind` and `dial` are a
// spec's seams.
export async function free(port, { platform = process.platform, bind = bindFree, dial } = {}) {
  const bound = await bind(port)
  if (bound !== true) return bound === 'refused' ? bound : false
  return platform !== 'darwin' || !(await answersConnect(port, dial))
}

// free() for a check, where a bind refused is a read that failed: it throws, never taken or free.
export async function freeRead(port, opts) {
  const answer = await free(port, opts)
  if (answer === 'refused') throw new Error(`port ${port} cannot be read: this check may not listen on 127.0.0.1 here (a sandbox?)`)
  return answer
}
