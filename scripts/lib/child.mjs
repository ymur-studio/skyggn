// The children doctor, setup and the snapshot script wait on: a program asked a question (`docker info`,
// `claude --version`, gcx, `status --json`) or a run of tests, each with its own time limit. Only node: modules and this
// folder's own, and nothing newer than Node 18, so doctor's line about an older Node can still be
// printed.
//
//   run(cmd, args, { env, cwd, ms, input })  -> { code, signal, stdout, stderr, error, timedOut, pid }
//   cleanGcxEnv(parentEnv, tmp)               the environment a gcx child gets, and nothing more
//   holdGroup(pid), atEnd(fn)                 a group, or a step to take, kept until the command ends
//   endChildren()                             every group still held ended, every step taken
//   stopOnSignals(lineOf)                     SIGINT, SIGTERM and SIGHUP end the command that way
//
// Why a child is waited on this way: Node's own `timeout` sends one SIGTERM to the child alone. A
// shell whose grandchild still holds the pipe then never gives `close`, and a child that ignores
// SIGTERM never ends. So each child runs in a process group of its own, and on run's own timer the
// whole group gets SIGTERM, then SIGKILL 1.5 s later; run resolves 0.2 s after that whether or not
// `close` came.
//
// A group of its own also means the terminal's Ctrl-C reaches the command alone. So every group run
// starts is held here while it runs, and a command that stops at a signal ends each one it holds
// first (stopOnSignals), as it does the groups and steps it hands to holdGroup and atEnd.
import { spawn } from 'node:child_process'
import { constants } from 'node:os'
import { join } from 'node:path'

import { isSet } from './grafana.mjs'

// How long after SIGTERM the group gets SIGKILL; and how long a child that has exited is given for
// its pipes to close, before what is left of its group is ended.
export const KILL_AFTER_MS = 1500
export const CLOSE_AFTER_EXIT_MS = 1000
// What is kept of each stream: enough for any answer asked here.
const KEEP = 8 * 1024 * 1024
// How long the groups ended at a signal are given after SIGTERM before SIGKILL.
export const END_GRACE_MS = 1000

// The groups started that have not ended, by their leaders' pids, and what to do before the command
// ends at a signal (a temporary folder to remove, say).
const held = new Set()
const steps = new Set()
// A group held until the function this gives is called.
export function holdGroup(pid) {
  if (pid) held.add(pid)
  return () => held.delete(pid)
}
// A step taken when the command ends at a signal, until the function this gives is called.
export function atEnd(fn) {
  steps.add(fn)
  return () => steps.delete(fn)
}
export const heldGroups = () => [...held]

// The group's processes, by its leader's pid: the signal sent to every one; false when none is left.
export function signalGroup(pid, signal) {
  try {
    process.kill(-pid, signal)
    return true
  } catch {
    return false
  }
}

// One child, waited on for at most `ms` (and KILL_AFTER_MS more for a group that ignores SIGTERM).
// `input`, when given, is written to its stdin, which is closed then; else stdin is /dev/null.
// `code` is the exit code (null when a signal ended it, `signal` then); `error` is spawn's own
// (ENOENT, EACCES), with `error.code`; `timedOut` is true when run's timer ended it.
export function run(cmd, args = [], { env = process.env, cwd, ms = 10000, input } = {}) {
  return new Promise(done => {
    let child
    try {
      child = spawn(cmd, args, { env, cwd, detached: true, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] })
    } catch (error) {
      return done({ code: null, signal: null, stdout: '', stderr: '', error, timedOut: false, pid: undefined })
    }
    const out = { stdout: '', stderr: '' }
    let code = null
    let signal = null
    let timedOut = false
    let settled = false
    const timers = []
    const later = (fn, wait) => timers.push(setTimeout(fn, wait))
    const release = holdGroup(child.pid)
    const finish = error => {
      if (settled) return
      settled = true
      release()
      timers.forEach(clearTimeout)
      child.stdout?.destroy()
      child.stderr?.destroy()
      done({ code, signal, stdout: out.stdout, stderr: out.stderr, error, timedOut, pid: child.pid })
    }
    for (const name of ['stdout', 'stderr']) {
      child[name].setEncoding('utf8')
      child[name].on('data', d => { if (out[name].length < KEEP) out[name] += d })
    }
    if (input !== undefined) {
      child.stdin.on('error', () => {})
      child.stdin.end(input)
    }
    child.on('error', error => {
      // a child that never started has no group to end
      if (child.pid === undefined) return finish(error)
      out.stderr += error.message
    })
    child.on('exit', (c, s) => {
      code = c
      signal = s
      // its pipes may be held by what it left behind: those are ended once the time is up
      later(() => { signalGroup(child.pid, 'SIGKILL'); finish() }, CLOSE_AFTER_EXIT_MS)
    })
    child.on('close', () => {
      // the group's leader is gone and its pipes closed; anything left in its group goes too
      signalGroup(child.pid, 'SIGKILL')
      finish()
    })
    later(() => {
      timedOut = true
      signalGroup(child.pid, 'SIGTERM')
      // its end is given a moment to be told, so `signal` says how it ended
      later(() => { signalGroup(child.pid, 'SIGKILL'); later(finish, 200) }, KILL_AFTER_MS)
    }, ms)
  })
}

// The variables a gcx child is given: PATH and HOME, the folders gcx reads its config from
// (XDG_CONFIG_HOME, XDG_CONFIG_DIRS, and GCX_CONFIG when set), three that keep it quiet (no
// telemetry, no update check, not as an agent), and its state and cache folders under `tmp`, which
// the caller removes. A variable set empty is unset (isSet), as for cloud learn's gcx (gcxEnv). No
// other variable of the parent's is passed: not GRAFANA_SERVER or GRAFANA_TOKEN, not Claude Code's
// own. Where it differs from gcxEnv, on purpose: XDG_CONFIG_DIRS and GCX_CONFIG are passed, so
// gcx reads the config files doctor names, and its state and cache go to `tmp`.
export function cleanGcxEnv(parentEnv, tmp) {
  const env = {}
  for (const k of ['PATH', 'HOME', 'XDG_CONFIG_HOME', 'XDG_CONFIG_DIRS', 'GCX_CONFIG']) if (isSet(parentEnv, k)) env[k] = parentEnv[k]
  return {
    ...env,
    GCX_TELEMETRY: 'disabled',
    GCX_NO_UPDATE_NOTIFIER: '1',
    GCX_AGENT_MODE: 'false',
    XDG_STATE_HOME: join(tmp, 'state'),
    XDG_CACHE_HOME: join(tmp, 'cache'),
  }
}

// Every step held is taken, then every group held gets SIGTERM, and SIGKILL `grace` ms later if any
// process of it is left. Resolves once none is left, or after the SIGKILL.
export async function endChildren({ grace = END_GRACE_MS } = {}) {
  for (const fn of [...steps]) {
    steps.delete(fn)
    try { fn() } catch {}
  }
  const pids = [...held]
  held.clear()
  for (const pid of pids) signalGroup(pid, 'SIGTERM')
  const left = () => pids.filter(pid => signalGroup(pid, 0))
  for (const until = Date.now() + grace; left().length && Date.now() < until;) await new Promise(done => setTimeout(done, 50))
  for (const pid of left()) signalGroup(pid, 'SIGKILL')
}

// The command ends at SIGINT, SIGTERM or SIGHUP: every group and step held ended (endChildren: each
// group's SIGTERM is sent at once), one line, `lineOf(signal)`, then the exit code of that signal
// (128 and its number: 130 for a Ctrl-C). Gives the function that takes the handlers off again.
// `io` replaces the process's parts, and `io.names` the signals taken.
export function stopOnSignals(lineOf, io = {}) {
  const on = io.on ?? process
  const print = io.print ?? (line => console.log(line))
  const exit = io.exit ?? (code => process.exit(code))
  const end = io.end ?? endChildren
  let stopping = false
  const handlers = (io.names ?? ['SIGINT', 'SIGTERM', 'SIGHUP']).map(signal => [signal, async () => {
    if (stopping) return
    stopping = true
    const ending = end()
    print(lineOf(signal))
    await ending
    exit(128 + constants.signals[signal])
  }])
  for (const [signal, fn] of handlers) on.on(signal, fn)
  return () => { for (const [signal, fn] of handlers) on.off(signal, fn) }
}
