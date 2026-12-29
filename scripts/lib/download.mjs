// The stack's command's download of a program's archive, and how the command ends with an error:
// `Stop` (a stop's line and its exit code), `ending` (the one print and exit rule that main().catch
// and the handler share) and `uncaught`, the uncaughtException handler scripts/grafana.mjs installs.
//
// The handler takes a throw outside every promise, and a rejection nobody handles, which Node hands
// it too. With a download under way (from just before its fetch to its rename) it removes the .part
// and prints the download's could-not-fetch line; else it prints what main().catch would. It runs to
// the exit with nothing in between, so no later callback runs: a second throw of the same fault
// (undici's parser, for one, can throw again from the socket's close) never prints. Not covered: a
// hang, where nothing throws; a fault in a child (tar, the stores); a throw while the modules load,
// before the handler is installed; a throw inside the handler itself; a download stopped by a signal
// (a Ctrl-C, a closed terminal) or a restart of the machine, whose .part stays until the next
// download writes over it; the graphics card's poller, a program of its own (scripts/grafana-gpu.mjs).
import { createWriteStream, openSync, renameSync, rmSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import { alloyOf, build, checkArchive, size } from './grafana.mjs'

// A stop's line, and its exit code: 1; 130 where the person stopped it with a Ctrl-C at a prompt read
// key by key (where no SIGINT comes), as a shell gives a Ctrl-C; 128 and a signal's number where `up`
// heard one around its spawns.
export class Stop extends Error {
  constructor(line, code = 1) {
    super(line)
    this.exitCode = code
  }
}
export const stop = (line, code) => { throw new Stop(line, code) }

// Words on one line: each run of blanks, line breaks among them, made one space. undici's own
// AssertionError, for one, has a message of several lines.
export const oneLine = text => String(text).replace(/\s+/g, ' ').trim()

// What a thrown value says: its message on one line, else the value as text (`Error` for an error with
// an empty message). Never a throw of its own, whatever was thrown (a value with no prototype has no
// text).
const UNPRINTABLE = 'an error that cannot be printed'
const said = v => {
  try {
    return oneLine(v?.message || '') || String(v)
  } catch {
    return UNPRINTABLE
  }
}

// fetch() says only "fetch failed"; the reason is in its cause.
export const why = err => {
  try {
    const c = err?.cause
    if (!c) return said(err)
    const words = said(c)
    return c.code && !words.includes(c.code) ? `${c.code} ${words}` : words
  } catch {
    return UNPRINTABLE
  }
}

// With SKYGGN_GRAFANA_DEBUG=1, the stack of an error that is no stop, when it has one.
const debugStack = err => {
  if (!process.env.SKYGGN_GRAFANA_DEBUG || err instanceof Stop) return
  let stack
  try {
    stack = err?.stack
  } catch {}
  if (typeof stack === 'string' && stack) console.error(stack)
}

// The one way the command ends with an error, main().catch's and the handler's: a stop's line as it
// is, any other error's message on one line (and its stack after it with SKYGGN_GRAFANA_DEBUG=1), then
// the exit, with a stop's own code, else 1.
export function ending(err) {
  const stopped = err instanceof Stop
  console.error(stopped ? err.message : oneLine(said(err)))
  debugStack(err)
  process.exit(stopped ? err.exitCode : 1)
}

// The download under way: its address, its .part, and the words that say what to run again.
let underWay = null

// The handler. No await, and nothing left to the thread pool, between the throw and the exit. With a
// download under way its could-not-fetch line wins over any other, a stop's code among them, and the
// stack follows it as in `ending`.
export function uncaught(err) {
  const d = underWay
  if (!d) return ending(err)
  try {
    rmSync(d.part, { force: true })
  } catch {
    // the line below still says to run the command again, which writes over the .part
  }
  console.error(`could not fetch ${d.url}: ${oneLine(why(err))}; ${d.again}`)
  debugStack(err)
  process.exit(1)
}

// The writer of a .part, the file opened before it returns, so no open is left on the thread pool to
// make the file again after the handler has removed it.
export const openPart = part => createWriteStream(part, { fd: openSync(part, 'w') })

// Fetches v's archive into `file`.part, checks its sum, then renames it to `file`. `again` is what a
// failed fetch says to do (the command as it was run, to run again). `alone`: Alloy is fetched to run
// alone, with no plain collector to weigh it against. `sink` makes the .part's writer and `check`
// checks its sum, so a spec can hold the one and throw during the other.
export async function download(v, file, { again, alone = false, sink = openPart, check = checkArchive } = {}) {
  const part = `${file}.part`
  // Alloy is much the larger: say by how much, before the wait
  console.log(v === alloyOf() && !alone ? `fetching ${v.id} (${size(v.size)}; the plain collector is ${size(build('otelcol').size)})` : `fetching ${v.id} (${size(v.size)})`)
  underWay = { url: v.url, part, again }
  try {
    let res
    try {
      res = await fetch(v.url, { signal: AbortSignal.timeout(30 * 60 * 1000) })
    } catch (err) {
      stop(`could not fetch ${v.url}: ${oneLine(why(err))}; ${again}`)
    }
    if (!res.ok || !res.body) stop(`could not fetch ${v.url}: HTTP ${res.status}; ${again}`)
    try {
      await pipeline(Readable.fromWeb(res.body), sink(part))
    } catch (err) {
      rmSync(part, { force: true })
      stop(`could not fetch ${v.url}: ${oneLine(why(err))}; ${again}`)
    }
    try {
      await check(part, v.sha256)
    } catch {
      rmSync(part, { force: true })
      stop(`${v.url} does not match its pinned sha256: nothing unpacked`)
    }
    renameSync(part, file)
  } finally {
    underWay = null
  }
}
