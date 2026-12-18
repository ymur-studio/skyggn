// Whose process a pid is: the stack's own, gone, or one that cannot be told; and whether a port is
// free. Linux's /proc, and macOS's ps, are read through `io`, which a spec replaces.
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
export function seenOf(pid, io = PROC_IO, platform = process.platform) {
  if (platform === 'darwin') return seenByPs(pid, io)
  const signal = io.kill(pid)
  const ns = attempt(() => io.link('/proc/self/ns/pid'))
  // read whatever kill says: one boot's id holds for every namespace of the kernel
  const boot = attempt(() => io.read('/proc/sys/kernel/random/boot_id').trim())
  if (signal !== 'ok' && signal !== 'EPERM') return { signal, ns, boot }
  const stat = attempt(() => io.read(`/proc/${pid}/stat`))
  // the program's name may hold a ')' or a blank: the fields start after the last ')'
  const fields = stat?.slice(stat.lastIndexOf(')') + 2).split(' ')
  return {
    signal, ns, boot,
    state: fields?.[0],
    start: fields?.[19],
    program: attempt(() => io.link(`/proc/${pid}/exe`).replace(/ \(deleted\)$/, '')),
  }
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
// outside, and no file is offered for deletion.
export function cannotTellLine(name, pid, why, dir, files, { sandbox = false } = {}) {
  const what = pid ? `pid ${pid} is ${name}` : `${name} runs`
  if (sandbox) return `cannot tell whether ${what} (${why}): nothing sent to it; run this command outside the sandbox`
  const show = pid ? `; ps -o pid,lstart,args -p ${pid} shows what it is` : ''
  return `cannot tell whether ${what} (${why}): nothing sent to it${show}; if it is not this stack's, delete ${files.join(' and ')} in ${dir}`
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
