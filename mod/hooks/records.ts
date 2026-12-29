// skyggn's own records: the outbox, the session's id and folder asked for it, the sending the
// poller calls, and the session's point sent.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, HttpInit } from 'claude-code'
import type { Told } from '../types'
import { backlog, backoff, batchOf, bodyOf, delivered, hasSession, isPointDue, isProxied, keptOf, metricsOf, pickOf, pointBody, projectOf, queued, recordsOf, RETRY_MAX_MS, sessionKey, sessionStart, tidyTold, toldAfter, toldFor, toldKept, WAITING_KEPT } from './export'
import type { Backlog, Named, Real, Rec, Rules } from './export'
import { VERSION } from './scenarios'
import { NOT_EXPORTED } from './defaults'
import { limits } from './options'
import { elapsed, runState, shown, tokens } from './view'

const cards = atom({ plugin: 'skyggn', key: 'cards' } as const, {}, { shape: 'cards-3' })
const runs = atom({ plugin: 'skyggn', key: 'runs' } as const, {}, { shape: 'runs-1' })
const tasks = atom({ plugin: 'skyggn', key: 'tasks' } as const, {})
const reports = atom({ plugin: 'skyggn', key: 'reports' } as const, {})
// What skyggn's own records last delivered of each subject, so a reload or an undo does not send
// again what was delivered, and how the last answer went, for the pane's foot. Untagged; no drawing
// reads `told`.
const told = atom({ plugin: 'skyggn', key: 'told' } as const, {} as Told)
const exported = atom({ plugin: 'skyggn', key: 'exported' } as const, NOT_EXPORTED)

// ---------- skyggn's own records ----------

// The pane's own rules, so a record says what the pane shows.
const RULES: Rules = { tokens, elapsed, shown, runState }

// What this load sends, and what it knows of it. `waiting`: every record not yet delivered, in
// the order noticed, with how many were dropped; in the module's memory, so a reload loses it and
// sends each subject's current state instead. `sending`: the poller's turn at it is under way.
// `busy`: a POST is out, and none other goes until it is answered; `posted`, its records. `wait`
// and `until`: the backoff after a failure, `wait` above 0 while the last answer was one. `told`:
// what was delivered, read from its atom once. `present`: the subjects the state holds now.
// `sessionId`: the id the last POST went under, asked again before each, since a /clear goes on
// under a new one; `project`, `surface` and `startedAt` come from the session's start. `starts`: when each
// id this load has sent under began, as far as it knows. `project`: the last segment of the
// session's own folder when the engine gives it (`rooted`), which a `cd` does not move, and every
// id goes by it. Else the folder the shell was in at the load, a `cd` away from the session's
// own: an id delivered under goes by what `told` kept. `points`: where each id's point goes, beside
// the records; `pointed`: when each id's last point went. `stirs`: how often the session's hooks
// heard it at work, counted in memory alone; `stirsPointed`: that count when the last point went;
// `askedAt`: when a point with no record to go beside it last asked the id.
type Outbox = {
  url: string; points: string; pointed: Map<string, number>; waiting: Backlog; posted: Set<Rec>; sending: boolean; busy: boolean; wait: number; until: number; told?: Told
  present: Set<string>; sessionId: string; project: string; rooted: boolean; surface: string; startedAt: number; starts: Map<string, number>
  stirs: number; stirsPointed: number; askedAt?: number
  // Whether the thread was off at the last send: a flip answered then is said with no toast.
  quiet: boolean
  // Whether the address answered a POST with a redirect, which is not followed: nothing more is sent to it in this load.
  redirected: boolean
}

function outboxTo(url: string): Outbox {
  return { url, points: metricsOf(url), pointed: new Map(), waiting: backlog(), posted: new Set(), sending: false, busy: false, wait: 0, until: 0, present: new Set(), sessionId: '', project: '', rooted: false, surface: '', startedAt: 0, starts: new Map(), stirs: 0, stirsPointed: 0, quiet: false, redirected: false }
}

// How long the sending waits for the session's id, a start for the session's folder, and the sending for a POST's
// answer: past its bound an ask counts as failed (the id's is tried again later), so one that never answers holds the
// sending or the start no longer. A POST's bound is past the
// engine's own 30 s for a fetch, so only a fetch that never settles meets it.
const ID_WAIT_MS = 3000
const POST_WAIT_MS = 35 * 1000

// An ask of the engine for the sending, given up at `ms` on the clock: one with no answer by then throws, as a
// failed one does. Its answer, should it come later, is not read.
function answerBy<T>($: EngineInterface, asking: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const bound = $.clock.every(ms, () => {
      bound.cancel()
      reject(new Error('no answer in time'))
    })
    asking.then(
      value => {
        bound.cancel()
        resolve(value)
      },
      error => {
        bound.cancel()
        reject(error)
      },
    )
  })
}

// Whether an answer is a redirect, which every POST asks not to follow (`redirect: 'manual'`): a 3xx as the address
// gave it. 2.1.318 follows one whatever a POST asks, and its answer then is the other host's, so none is seen there.
function isRedirect(answer: { status: number }): boolean {
  return answer.status >= 300 && answer.status < 400
}

// The session's id, asked of the engine here alone: for the sending, for `/skyggn-grafana`'s link,
// and for the look fold's keeping (`hooks/picks.ts`), which puts it only into the store, a file
// on this machine.
async function askId($: EngineInterface): Promise<string> {
  return String((await $.session.id()) ?? '')
}

// The last segment of the session's own folder, asked of the engine here alone, only where records
// go, and only that leaves: '' when the call fails, gives none or has no answer by its bound.
async function askRoot($: EngineInterface, _out: Outbox): Promise<string> {
  try {
    return projectOf(await answerBy($, $.session.root(), ID_WAIT_MS))
  } catch {
    return ''
  }
}

// Whether a web proxy could carry what goes to `url`, asked of the engine here alone and only where records go. The
// values can hold a name and a password: each goes from the engine into isProxied and nowhere else.
async function askProxied($: EngineInterface, url: string): Promise<boolean> {
  return isProxied(url, [await $.env.get('HTTP_PROXY'), await $.env.get('http_proxy'), await $.env.get('HTTPS_PROXY'), await $.env.get('https_proxy'), await $.env.get('ALL_PROXY'), await $.env.get('all_proxy')], [await $.env.get('NO_PROXY'), await $.env.get('no_proxy')])
}

// The machine's offset from UTC at a time, in minutes as Date tells it, when it can be told.
// A mod knows the local zone on the real engine (both builds follow TZ), and the test kit knows
// the machine's own.
function zoneAt(ms: number): number | undefined {
  try {
    const zone = new Date(ms).getTimezoneOffset()
    return Number.isFinite(zone) ? zone : undefined
  } catch {
    return undefined
  }
}

// When the session under an id began, as far as this load knows (see sessionStart). The first id
// it sends under began with the load, one seen later (after a /clear) when it was first asked.
function startOf(out: Outbox, sessionId: string, now: number): number {
  return sessionStart(out.told ?? {}, sessionId, out.starts.get(sessionId) ?? (out.startedAt || now))
}

// The project of the session under an id: its own folder's, when the engine gives it; else the one
// its record went out with, once kept, else the one this load knows.
function projectFor(out: Outbox, sessionId: string): string {
  if (out.rooted) return out.project
  return (out.told ? keptOf(out.told, sessionId).project : undefined) ?? out.project
}

// What every record of the session under an id says of it, as its own record does now.
function namedFor(out: Outbox, sessionId: string, now: number): Named {
  const project = projectFor(out, sessionId)
  const startedAt = startOf(out, sessionId, now)
  return { project, startedAt, pick: pickOf(startedAt, zoneAt(startedAt), project, sessionId) }
}

// After a POST of records was answered 2xx, each id they went under sends its point, at most once
// a minute (POINT_MS), named as its records are now: what Grafana's picker lists; and so does a
// session at work with nothing to send. A courtesy: never awaited, and a failed one says nothing and is
// not tried again, the next minute's takes its place. The foot, the toasts and what waits go by the
// records, but for two answers: a redirect stops the sending as one a POST of records answers with
// does, and a good one ends a last answer kept as not good where no record has a say (pointArrived).
function sendPoints($: EngineInterface, out: Outbox, ids: string[], now: number): void {
  if (out.redirected) return
  for (const sessionId of new Set(ids)) {
    if (!sessionId || !isPointDue(out.pointed.get(sessionId), now)) continue
    out.pointed.set(sessionId, now)
    out.stirsPointed = out.stirs
    const body = pointBody(sessionId, namedFor(out, sessionId, now), { now, version: VERSION })
    try {
      // `redirect` is in 2.1.335's types for an init and not in 2.1.318's, which follows a redirect whatever it is asked.
      $.http.fetch(out.points, { method: 'POST', headers: { 'content-type': 'application/json' }, body, redirect: 'manual' } as HttpInit)
        .then(answer => (isRedirect(answer) ? redirectedAt($, out) : answer.ok === true ? pointArrived($, out) : undefined))
        .catch(() => {})
    } catch {
      // Nothing to do: the next minute's point takes its place.
    }
  }
}

// The toasts of a flip in how sending goes, and of records that do not go at all, in fixed words.
const SENDING_FAILS = 'skyggn: sending fails'
const SENDING_AGAIN = 'skyggn: sending again'
const NOT_SENDING = 'skyggn: not sending'

// ---------- the sending, from the poller ----------

// From the poller, after its sweep: what changed since its subject's last record waits to be
// sent, and the oldest of what waits goes out in one POST when none is out. Only the real atoms
// are read, so nothing of a demo is ever sent; the reports are read only when they are sent. The
// fetch is never awaited: an endpoint that takes it and never answers is given up by the engine
// only after 30 s, and the poller must sweep meanwhile; one that never settles counts as failed at
// POST_WAIT_MS, so the next goes. `quiet` while the thread is off: the sending
// goes on as ever, and its toasts say nothing. Nothing at all once the address answered with a redirect.
async function sendRecords($: EngineInterface, out: Outbox, now: number, quiet = false): Promise<void> {
  if (out.redirected) return
  out.quiet = quiet
  out.told ??= tidyTold(await read($, told))
  const real: Real = { cards: await read($, cards), runs: await read($, runs), tasks: await read($, tasks) }
  if (limits.reports) real.reports = await read($, reports)
  const at = { now, quietMs: limits.quietMs, surface: out.surface, version: VERSION, startedAt: startOf(out, out.sessionId, now), sessionId: out.sessionId, project: projectFor(out, out.sessionId) }
  const recs = recordsOf(real, at, RULES)
  out.present = new Set(recs.map(rec => rec.key))
  // Before the id is known, a session's record delivered by an earlier load is taken as this
  // one's: nothing is asked for it alone.
  const known = out.told
  // While sending fails, or a web proxy stops it, what waits is held to WAITING_KEPT; while it works nothing is dropped.
  const limit = out.wait > 0 || limits.proxied ? WAITING_KEPT : Infinity
  queued(out.waiting, out.sessionId || !hasSession(known) ? recs : recs.filter(rec => rec.name !== 'session'), known, now, limit, out.posted)
  // With nothing to send, a session at work since its last point (a hook heard it, or an agent or
  // a task of its own is alive) still sends one a minute, so the picker finds it; never while
  // sending fails, and never one asked twice in a minute, whatever the asking came to.
  const isAtWork = out.stirs !== out.stirsPointed || Object.values(real.cards).some(c => c.status === 'running') || Object.values(real.tasks).some(t => t.status === 'running')
  const isPointing = out.waiting.recs.length === 0 && out.wait === 0 && isAtWork && isPointDue(out.pointed.get(out.sessionId), now) && isPointDue(out.askedAt, now)
  if (out.busy || now < out.until || (out.waiting.recs.length === 0 && !isPointing)) return
  if (isPointing) out.askedAt = now
  // Asked before each POST of records and each point alone, before the id: while a web proxy could carry them nothing
  // goes, what waits stays, and it is asked again a minute on. An ask that fails sends nothing either: for records it
  // counts as a send that failed, so it is said and tried again as one; for a point, a minute on.
  let proxied: boolean
  try {
    proxied = await answerBy($, askProxied($, out.url), ID_WAIT_MS)
  } catch {
    if (isPointing) return
    out.wait = backoff(out.wait)
    out.until = now + out.wait
    await flipped($, out, false, now)
    return
  }
  if (proxied !== limits.proxied) {
    limits.proxied = proxied
    $.ui.invalidate('ui.render')
  }
  if (proxied) {
    out.until = now + RETRY_MAX_MS
    return
  }
  // Asked before each POST, given up at its bound. A failure, or no id, is tried again at the next tick; for a point,
  // a minute on.
  const sessionId = await answerBy($, askId($), ID_WAIT_MS)
  if (!sessionId) return
  if (sessionId !== out.sessionId) {
    // A /clear goes on in the project the earlier id went by: the folder this load was given is
    // the shell's at the load, wherever a `cd` had taken it, and a /clear fires no session.start.
    if (out.sessionId) out.project = projectFor(out, out.sessionId)
    out.sessionId = sessionId
    if (!out.starts.has(sessionId)) out.starts.set(sessionId, out.starts.size === 0 ? out.startedAt || now : now)
    out.told = toldFor(known, sessionId)
    // A record delivered before its project and start were kept keeps those this load knows. With
    // the session's own folder known it is named by it instead, once (isDue).
    const start = startOf(out, sessionId, now)
    const { rooted, project } = out
    const stamped = (held: Told) => (rooted ? held : toldKept(held, sessionId, project, start))
    const kept = stamped(out.told)
    if (kept !== known) {
      out.told = kept
      await update($, told, prev => stamped(toldFor(tidyTold(prev), sessionId)))
    }
    // A session's record made before any id was known is this id's. An earlier id's own still goes, under it.
    out.waiting.recs = out.waiting.recs.filter(rec => rec.key !== sessionKey(''))
    const again = recordsOf(real, { ...at, sessionId, startedAt: startOf(out, sessionId, now), project: projectFor(out, sessionId) }, RULES)
    out.present = new Set(again.map(rec => rec.key))
    queued(out.waiting, again, out.told, now, limit)
    if (out.waiting.recs.length === 0) return
  }
  // A point alone: the id is the same, and nothing waits.
  if (out.waiting.recs.length === 0) {
    sendPoints($, out, [sessionId], now)
    return
  }
  // What waits goes under the id first asked for it, so a /clear while sending fails does not
  // move an earlier session's records to the next.
  for (const rec of out.waiting.recs) rec.sessionId ??= sessionId
  const batch = batchOf(out.waiting)
  const body = bodyOf(batch, { sessionId, version: VERSION, named: id => namedFor(out, id, now) })
  out.busy = true
  out.posted = new Set(batch)
  const settle = (ok: boolean, redirected = false) => answered($, out, batch, ok, redirected)
  try {
    // `redirect` is in 2.1.335's types for an init and not in 2.1.318's, which follows a redirect whatever it is asked.
    answerBy($, $.http.fetch(out.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body, redirect: 'manual' } as HttpInit), POST_WAIT_MS)
      .then(answer => settle(answer.ok === true, isRedirect(answer)), () => settle(false))
      .catch(() => {})
  } catch {
    await settle(false)
  }
}

// A POST was answered, or failed. Only a 2xx answer marks its records delivered; what waits
// since stays, in order. A failure waits before the next try, longer each time, and until a
// success what waits is held to WAITING_KEPT. A redirect is a failure that stops the sending for this load.
async function answered($: EngineInterface, out: Outbox, batch: Rec[], ok: boolean, redirected = false): Promise<void> {
  try {
    out.posted = new Set()
    if (redirected) out.redirected = true
    const now = await $.clock.now()
    if (ok) {
      out.wait = 0
      out.until = 0
      delivered(out.waiting, batch)
      out.told = toldAfter(out.told ?? {}, batch, out.present)
      await update($, told, prev => toldAfter(toldFor(tidyTold(prev), out.sessionId), batch, out.present))
      sendPoints($, out, batch.map(rec => rec.sessionId || out.sessionId), now)
    } else {
      out.wait = backoff(out.wait)
      out.until = now + out.wait
    }
    // Once the sending has stopped at a redirect, an answer to a POST that was out then says nothing of how it goes.
    if (!out.redirected) await flipped($, out, ok, now)
    else if (redirected) await flipped($, out, false, now)
  } finally {
    out.busy = false
  }
}

// The foot says how sending goes: written only when that changes, so it redraws once a flip.
// A flip is said once, with a toast: a failure after a success or as the first answer of all,
// a success after a failure, unless the thread is off. The real state's alone: a demo has no say in it.
async function flipped($: EngineInterface, out: Outbox, ok: boolean, now: number): Promise<void> {
  const was = await read($, exported)
  if (was.at === 0 || was.ok !== ok) {
    await update($, exported, () => ({ ok, at: now }))
    if (out.quiet) {
      // Nothing said: /skyggn-grafana still tells how it goes.
    } else if (!ok) $.ui.toast(SENDING_FAILS)
    else if (was.at > 0) $.ui.toast(SENDING_AGAIN)
  }
}

// An address that does not count, or a web proxy that could carry the records, so none go (register.tsx): kept as a
// last answer that was not good, whatever came before it, so the same thread with that mended says that records arrive
// only once an answer there was good. Said at each change, by the rule of a failure, but not while `quiet`, nor where
// this load had kept it (`isKept`) and no answer stands: a /clear lost it, and it is written again.
async function refused($: EngineInterface, now: number, quiet: boolean, isKept: boolean): Promise<void> {
  const was = await read($, exported)
  if (was.at > 0 && !was.ok) return
  await update($, exported, () => ({ ok: false, at: now }))
  if (!quiet && !(isKept && was.at === 0)) $.ui.toast(NOT_SENDING)
}

// A point answered 2xx ends a last answer kept as not good, as a load whose address did not count leaves it, so a
// thread with no record due does not go on saying that sending fails. Only where the records have no say: none waits,
// no POST of them is out, none failed in this load, and no redirect has stopped the sending. A thread in which no
// record was ever answered (`at` 0) is left so.
async function pointArrived($: EngineInterface, out: Outbox): Promise<void> {
  const was = await read($, exported)
  if (was.at === 0 || was.ok) return
  const now = await $.clock.now()
  if (out.waiting.recs.length > 0 || out.busy || out.wait > 0 || out.redirected) return
  await flipped($, out, true, now)
}

// A point answered with a redirect: the sending stops for this load, as at a POST of records, and the flip is said.
async function redirectedAt($: EngineInterface, out: Outbox): Promise<void> {
  if (out.redirected) return
  out.redirected = true
  await flipped($, out, false, await $.clock.now())
}

export { askId, askRoot, namedFor, outboxTo, projectFor, refused, RULES, SENDING_AGAIN, SENDING_FAILS, sendPoints, sendRecords, startOf }
export type { Outbox }
