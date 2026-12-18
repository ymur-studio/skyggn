// What the dev checks (the native check, and the Alloy check) read of running processes: Linux's /proc,
// or macOS's ps and lsof. The command's own rule of whose a pid is stays in process.mjs; this is the checks'.
// Each reader gives a pid's arguments as ONE text (a path may hold a blank, so it is never split), whether
// a pid still runs and is no zombie, the process table, the programs of a cache whose command line names a
// folder, a pid's environment and its sockets. No path is resolved on a Mac: ps prints the path a program
// was handed, and a Mac's temp folders are behind a link, so a resolved path would never match it; realpath
// is Linux's alone. A read that shows nothing proves nothing: each says why it cannot be trusted (`why`),
// and a scan counts only when the same read listed this process too. Every read goes through `io`, which a
// spec replaces.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, readlinkSync, realpathSync } from 'node:fs'
import { normalize } from 'node:path'

import { PS, PS_ENV, zombie } from './process.mjs'

// A Mac's lsof, by its full path: it is not on the PATH ps is handed.
export const LSOF = '/usr/sbin/lsof'
// ps or lsof at `path` with these arguments, its zone and locale pinned, within 5 s, as spawnSync gives it
const tool = path => args => spawnSync(path, args, { encoding: 'utf8', env: PS_ENV, timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 })
export const IO = {
  // kill(pid, 0) in a word: 'ok', or its error's code
  kill: pid => { try { process.kill(pid, 0); return 'ok' } catch (err) { return err.code ?? String(err) } },
  read: path => readFileSync(path, 'utf8'),
  readdir: path => readdirSync(path),
  readlink: path => readlinkSync(path),
  realpath: path => realpathSync(path),
  ps: tool(PS),
  lsof: tool(LSOF),
}
// On Linux with the Mac's readers (SKYGGN_CHECK_READERS=macos), stand-ins for a Mac's ps and lsof that
// SKYGGN_CHECK_PS and SKYGGN_CHECK_LSOF name. A Mac's own tools are never stood in for.
export const standIns = (platform, env) => (platform === 'darwin' || env.SKYGGN_CHECK_READERS !== 'macos' ? {}
  : { ...(env.SKYGGN_CHECK_PS ? { ps: tool(env.SKYGGN_CHECK_PS) } : {}), ...(env.SKYGGN_CHECK_LSOF ? { lsof: tool(env.SKYGGN_CHECK_LSOF) } : {}) })

const attempt = f => { try { return f() } catch { return undefined } }

// Which reader a check uses: macOS's on a Mac, and where SKYGGN_CHECK_READERS is `macos` (a run on
// Linux with stand-ins that answer as a Mac's tools do); else Linux's.
export const readerName = (platform = process.platform, env = process.env) => (platform === 'darwin' || env.SKYGGN_CHECK_READERS === 'macos' ? 'macos' : 'linux')

// --- judges of one text ---

// Whether a command's text begins with `words` (a program's path, or it and its first arguments),
// followed by a blank or the end.
export const begins = (text, words) => typeof text === 'string' && words !== '' && (text === words || text.startsWith(`${words} `))
// Whether ` <flag>` stands in a command's text before a blank or the end: never its first word.
export function hasArg(text, flag) {
  const t = String(text ?? '')
  for (let at = t.indexOf(` ${flag}`); at >= 0; at = t.indexOf(` ${flag}`, at + 1)) {
    const next = t[at + 1 + flag.length]
    if (next === undefined || next === ' ') return true
  }
  return false
}
// /proc/<pid>/cmdline as one text: its arguments joined with blanks.
export const cmdlineText = raw => String(raw ?? '').replace(/\0$/, '').split('\0').join(' ')

// --- what each system prints ---

// A line of /proc/<pid>/stat: its pid, state (its first letter), process group and start (field 22, ticks
// since boot), or null. The program's name may hold a ')' or a blank: the fields start after the last ')'.
export function statOf(text) {
  const at = String(text).lastIndexOf(')')
  if (at < 0) return null
  const f = text.slice(at + 2).split(' ')
  const pid = Number(text.slice(0, text.indexOf(' ')))
  return Number.isInteger(pid) && pid > 0 && f.length > 19 ? { pid, state: f[0][0], pgrp: Number(f[2]), start: f[19] } : null
}

export const TABLE_ARGS = ['-A', '-ww', '-o', 'pid=', '-o', 'stat=', '-o', 'pgid=', '-o', 'lstart=']
export const COMMANDS_ARGS = ['-A', '-ww', '-o', 'pid=', '-o', 'command=']
export const commandArgs = pid => ['-ww', '-o', 'command=', '-p', String(pid)]
export const stateArgs = pid => ['-o', 'stat=', '-p', String(pid)]

// ps's table, one row a process: pid, state (its flags dropped: `Z<` is `Z`), process group, and the
// start as printed (blanks it is padded with dropped at its ends). A row that cannot be read is named
// in `unread`, never dropped unsaid.
export function psTable(text) {
  const rows = []
  const unread = []
  for (const line of String(text ?? '').split('\n').filter(l => l.trim() !== '')) {
    const m = /^ *(\d+) +(\S+) +(\d+)(?: +(.*?))? *$/.exec(line)
    if (m) rows.push({ pid: Number(m[1]), state: m[2][0], pgrp: Number(m[3]), start: m[4] ?? '' })
    else unread.push(line)
  }
  return { rows, unread }
}
// ps's pids and commands, one row a process.
export function psCommands(text) {
  const rows = []
  const unread = []
  for (const line of String(text ?? '').split('\n').filter(l => l.trim() !== '')) {
    const m = /^ *(\d+) (.*)$/.exec(line)
    if (m) rows.push({ pid: Number(m[1]), command: m[2].trim() })
    else unread.push(line)
  }
  return { rows, unread }
}

// A Mac's ps with the environment after the command, of one pid.
export const environmentArgs = pid => ['-Eww', '-o', 'command=', '-p', String(pid)]
// A process's environment as one text of NAME=value words parted by blanks, as ps -E prints it after the
// command: { name: value }, each value up to the blank before the next NAME=, or the end. A value that
// holds ` X=` reads as two: the checks ask for names they know.
export function environmentOf(text) {
  const out = {}
  const at = [...String(text ?? '').matchAll(/(?:^| )([A-Za-z_][A-Za-z0-9_]*)=/g)]
  at.forEach((m, i) => {
    const from = m.index + m[0].length
    out[m[1]] = text.slice(from, i + 1 < at.length ? at[i + 1].index : text.length)
  })
  return out
}
// /proc/<pid>/environ's text, its NUL-parted NAME=value: { name: value }.
export const environText = raw => Object.fromEntries(String(raw ?? '').split('\0').filter(kv => kv.includes('=')).map(kv => [kv.slice(0, kv.indexOf('=')), kv.slice(kv.indexOf('=') + 1)]))

// A socket as both readers hand it: { proto: 'tcp' or 'udp', near: { host, port }, far (none when unset),
// listening }. A host is plain: `*` for every interface, an IPv4 address as dotted numbers (one mapped into
// IPv6 too), any other IPv6 address in no brackets.
const plainHost = host => {
  const h = String(host).replace(/^\[(.*)\]$/, '$1').toLowerCase()
  if (h === '*' || h === '0.0.0.0' || /^[0:]+$/.test(h)) return '*'
  return /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h)?.[1] ?? h
}
// An address of /proc's tables, in hex as the kernel keeps it: null when unset (every interface).
function hexHost(hex) {
  if (/^0+$/.test(hex)) return null
  if (hex.length === 8) return [...Buffer.from(hex, 'hex').reverse()].join('.')
  // tcp6: four 32-bit words, each little-endian
  const b = Buffer.concat(hex.match(/.{8}/g).map(w => Buffer.from(w, 'hex').reverse()))
  if (b.subarray(0, 10).every(x => x === 0) && b[10] === 0xff && b[11] === 0xff) return [...b.subarray(12)].join('.')
  if (b.subarray(0, 15).every(x => x === 0) && b[15] === 1) return '::1'
  return b.toString('hex').match(/.{4}/g).join(':')
}
const hexEnd = text => {
  const [hex, port] = text.split(':')
  return { host: hexHost(hex) ?? '*', port: parseInt(port, 16) }
}
// The sockets among /proc/<pid>/net's tables (`tables`: { tcp, tcp6, udp, udp6 }, each its text) whose
// inode is one of the pid's open files (`inodes`).
export function procSockets(tables, inodes) {
  const mine = new Set(inodes.map(String))
  const out = []
  for (const [name, table] of Object.entries(tables)) {
    for (const line of String(table ?? '').split('\n').slice(1)) {
      const col = line.trim().split(/\s+/)
      if (col.length < 10 || !mine.has(col[9])) continue
      const proto = name.startsWith('udp') ? 'udp' : 'tcp'
      const far = hexEnd(col[2])
      out.push({ proto, near: hexEnd(col[1]), ...(far.host === '*' ? {} : { far }), listening: proto === 'tcp' && col[3] === '0A' })
    }
  }
  return out
}

// A Mac's lsof of one pid's sockets, in its field form: the process (p), each file (f), its family (t), its
// protocol (P), its name (n) and its state (T, `ST=`).
export const socketArgs = pid => ['-nP', '-a', '-p', String(pid), '-i', '-Ts', '-F', 'pftPnT']
// lsof's field form read: each file with its pid, family, protocol, name and state. A file begins at `f`,
// or where a field it already has comes again; a `T` line other than `ST=` is no state.
export function lsofFiles(text) {
  const files = []
  let pid
  let file
  for (const line of String(text ?? '').split('\n')) {
    const [key, value] = [line[0], line.slice(1)]
    if (key === 'p') { pid = Number(value); file = undefined; continue }
    if (key === 'f' || ('tPn'.includes(key ?? '-') && file && file[key] !== undefined) || (!file && 'tPnT'.includes(key ?? '-'))) {
      file = { pid }
      files.push(file)
      if (key === 'f') { file.f = value; continue }
    }
    if (key === 't' || key === 'P' || key === 'n') file[key] = value
    else if (key === 'T' && value.startsWith('ST=')) file.state = value.slice(3)
  }
  return files
}
// An end of lsof's name, `host:port`, an IPv6 host in brackets.
const lsofEnd = text => {
  const at = text.lastIndexOf(':')
  const port = text.slice(at + 1)
  return { host: plainHost(text.slice(0, at)), port: /^\d+$/.test(port) ? Number(port) : port }
}
// A file of lsof's as a socket: its name is `near` or `near->far`.
export function lsofSocket(file) {
  const [near, far] = String(file.n).split('->')
  const to = far ? lsofEnd(far) : undefined
  return { proto: String(file.P).toLowerCase(), near: lsofEnd(near), ...(to && to.host !== '*' ? { far: to } : {}), listening: file.state === 'LISTEN' }
}

// Why a scan cannot be trusted, or '': it did not list this process, the one that is surely running.
const notSelf = (pids, self) => (pids.includes(self) ? '' : `the read did not list this process (pid ${self}), so what it did not list proves nothing`)
const failed = (name, r) => (r.error ? `${name} cannot run (${r.error.code ?? r.error.message})` : r.signal ? `${name} was stopped by ${r.signal}` : '')
const psFailed = r => failed('ps', r)

// --- the two readers ---

function linux(io, self) {
  const text = (pid, what) => attempt(() => io.read(`/proc/${pid}/${what}`)) ?? ''
  const program = pid => attempt(() => io.realpath(`/proc/${pid}/exe`)) ?? ''
  const pids = () => (attempt(() => io.readdir('/proc')) ?? []).filter(n => /^\d+$/.test(n)).map(Number)
  // what a program of the cache begins with, as `program` names it: the cache's real path
  const within = cache => { const bare = cache.replace(/\/+$/, ''); return `${attempt(() => io.realpath(bare)) ?? bare}/` }
  return {
    system: 'linux',
    command: pid => cmdlineText(text(pid, 'cmdline')),
    program,
    runs: (pid, path) => { const p = program(pid); return p !== '' && p === (attempt(() => io.realpath(path)) ?? path) },
    alive: pid => {
      const signal = io.kill(pid)
      if (signal !== 'ok' && signal !== 'EPERM') return false
      const st = statOf(text(pid, 'stat'))
      return Boolean(st) && !zombie(st.state)
    },
    table: () => {
      const all = pids()
      const rows = all.map(p => statOf(text(p, 'stat'))).filter(Boolean)
      return { rows, why: notSelf(rows.map(r => r.pid), self) }
    },
    within,
    programsIn: (cache, dir) => {
      const own = within(cache)
      const all = pids()
      const found = []
      for (const pid of all) {
        const exe = program(pid)
        if (exe.startsWith(own) && text(pid, 'cmdline').split('\0').some(a => a.includes(dir))) found.push({ pid, program: exe })
      }
      return { found, why: notSelf(all, self) }
    },
    environment: pid => {
      const raw = attempt(() => io.read(`/proc/${pid}/environ`))
      return raw === undefined ? { text: '', vars: {}, why: `the environment of pid ${pid} cannot be read` } : { text: raw, vars: environText(raw), why: '' }
    },
    sockets: pid => {
      const fds = attempt(() => io.readdir(`/proc/${pid}/fd`))
      if (!fds) return { sockets: [], why: `the open files of pid ${pid} cannot be read` }
      const inodes = fds.map(fd => /^socket:\[(\d+)\]$/.exec(attempt(() => io.readlink(`/proc/${pid}/fd/${fd}`)) ?? '')?.[1]).filter(Boolean)
      const tables = Object.fromEntries(['tcp', 'tcp6', 'udp', 'udp6'].map(t => [t, text(pid, `net/${t}`)]))
      return { sockets: procSockets(tables, inodes), why: '' }
    },
  }
}

function macos(io, self) {
  // the cache as join() hands its programs to spawn, which ps prints: `//` and `/./` tidied, no link followed
  const within = cache => `${normalize(cache).replace(/\/+$/, '')}/`
  const command = pid => {
    const r = io.ps(commandArgs(pid))
    return r.error || r.signal ? '' : String(r.stdout ?? '').split('\n')[0].trim()
  }
  return {
    system: 'macos',
    command,
    // ps cannot tell a program's path from its arguments: the command begins with the path as handed
    program: command,
    runs: (pid, path) => begins(command(pid), path),
    alive: pid => {
      const signal = io.kill(pid)
      if (signal !== 'ok' && signal !== 'EPERM') return false
      const r = io.ps(stateArgs(pid))
      // ps that cannot answer says nothing either way: it may still run
      if (r.error || r.signal) return true
      const state = String(r.stdout ?? '').trim()
      return state !== '' && !zombie(state)
    },
    table: () => {
      const r = io.ps(TABLE_ARGS)
      const failed = psFailed(r)
      if (failed) return { rows: [], why: failed }
      const { rows, unread } = psTable(r.stdout)
      return { rows, why: unread.length ? `ps printed a row that cannot be read: ${unread[0].trim()}` : notSelf(rows.map(x => x.pid), self) }
    },
    within,
    programsIn: (cache, dir) => {
      const r = io.ps(COMMANDS_ARGS)
      const failed = psFailed(r)
      if (failed) return { found: [], why: failed }
      const { rows } = psCommands(r.stdout)
      const own = within(cache)
      return { found: rows.filter(x => x.command.startsWith(own) && x.command.includes(dir)).map(x => ({ pid: x.pid, program: x.command })), why: notSelf(rows.map(x => x.pid), self) }
    },
    // what ps -E prints after what ps prints, the two read one after the other; some signed programs'
    // environment macOS leaves out with no error, and the two texts are then the same
    environment: pid => {
      const plain = io.ps(commandArgs(pid))
      const whole = io.ps(environmentArgs(pid))
      const none = why => ({ text: '', vars: {}, why })
      const off = psFailed(plain) || psFailed(whole)
      if (off) return none(off)
      const [a, b] = [String(plain.stdout ?? '').trimEnd(), String(whole.stdout ?? '').trimEnd()]
      if (a.trim() === '') return none(`ps printed no command of pid ${pid}`)
      if (a === b) return none('macOS shows no environment for this program')
      if (!b.startsWith(`${a} `)) return none(`ps -E printed another command of pid ${pid} than ps did`)
      const text = b.slice(a.length + 1)
      return { text, vars: environmentOf(text), why: '' }
    },
    sockets: pid => {
      const r = io.lsof(socketArgs(pid))
      const off = failed('lsof', r)
      if (off) return { sockets: [], why: off }
      const files = lsofFiles(r.stdout).filter(f => f.pid === pid && f.n)
      return files.length ? { sockets: files.map(lsofSocket), why: '' } : { sockets: [], why: `lsof printed no socket of pid ${pid}` }
    },
  }
}

// The reader of this system (readerName), reading through `io`; `self` is the pid every whole scan lists.
export function procReader({ platform = process.platform, env = process.env, io = {}, self = process.pid } = {}) {
  const both = { ...IO, ...standIns(platform, env), ...io }
  return readerName(platform, env) === 'macos' ? macos(both, self) : linux(both, self)
}
