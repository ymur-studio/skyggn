// What skyggn sends of its own when `otlpEndpoint` is set: one record per agent, workflow run,
// background task and session, as OTLP logs over HTTP in JSON. Pure: it makes no call to the engine
// (register.tsx and the files beside it make them all), so this file is tested directly, and
// validate lists every call of the mod under register.tsx's one line.
//
// A record is a whole snapshot of its subject: the newest one for an id tells its whole story,
// and while sending fails the ones before it wait in order, so the states between are told too.
// What an agent was asked or said, its tool lines and a task's command are never in one. What it
// found, its final report as the mod keeps it, is in an ended agent's record only when the person
// turned `otlpReports` on as well.

import type { AgentState, Card, Run, Task, Told } from '../types'

// One POST carries at most this many records; the rest wait for the next tick.
export const BATCH = 200
// A subject still at work sends its figures again no sooner than this after its last record.
export const PROGRESS_MS = 30 * 1000
// After a failed POST the next waits this long, doubling up to the most.
export const RETRY_MS = 5 * 1000
export const RETRY_MAX_MS = 60 * 1000
// What was delivered is remembered for this many subjects, beyond those the state still holds.
export const TOLD_KEPT = 5000
// While sending fails, at most this many records wait; past it the oldest go, and are counted.
export const WAITING_KEPT = 2000

// An address from an option, or '' when it does not count. Only an http or https address with
// a host counts (a port or a user without one is not a host), made of plain visible ASCII alone,
// and nothing in it may stand after the path, since a path may be appended: no space, no query,
// no fragment. No backslash, and no '@' after the first '/' past '//': a reader and a URL parser
// would read those apart, so a name or password writes them percent-encoded. Trailing slashes go.
export function addressOf(value: unknown): string {
  if (typeof value !== 'string') return ''
  const given = value.trim()
  if (!/^https?:\/\//.test(given) || /[^\x21-\x7e]|[?#\\]/.test(given)) return ''
  const [authority = '', ...path] = given.replace(/^https?:\/\//, '').split('/')
  if (path.join('/').includes('@') || !hostOf(authority)) return ''
  return given.replace(/\/+$/, '')
}

// Whether an option's value is an http or https address that holds a '\', or an '@' after the first '/' past
// '//': a form addressOf refuses, since a reader and a URL parser would read it apart.
export function readApart(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const given = value.trim()
  if (!/^https?:\/\//.test(given)) return false
  return given.includes('\\') || given.replace(/^https?:\/\//, '').split('/').slice(1).join('/').includes('@')
}

// Whether an option holds anything, and how: false for nothing but blanks, 'apart' for a form a reader and a URL
// parser read apart (readApart), else true. /skyggn-grafana says why such an option does not count.
export function givenAs(value: unknown): boolean | 'apart' {
  return readApart(value) ? 'apart' : isGiven(value)
}

// Why an option of that form does not count, and how to write a name or password that holds such a character:
// /skyggn-grafana's words, and status's (scripts/lib/grafana.mjs; grafana-stack.spec holds the two equal).
const READ_APART = 'holds a \\ or an @ after a / past its //; write a / \\ or @ in a name or password as %2F %5C %40'

// The hosts an address may name for records, over http and https alike: this computer's own. What goes further
// goes through forwarding, where a person picks the groups, so no key or option can take a record past this list.
const LOOPBACK = ['127.0.0.1', 'localhost', '[::1]']

// The address records go to, from `otlpEndpoint`: '' is off. The host is the one a URL parser reads, as the
// engine's fetch reads it: an address it cannot read is off, and one it can counts only where its host reads as
// 127.0.0.1, localhost or [::1]. The logs path is added unless it is there already.
export function endpointOf(value: unknown): string {
  const base = addressOf(value)
  if (!base) return ''
  const endpoint = base.endsWith('/v1/logs') ? base : `${base}/v1/logs`
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return ''
  }
  if (!LOOPBACK.includes(url.hostname)) return ''
  return endpoint
}

// Whether a web proxy could carry what goes to `endpoint` (from endpointOf), by what the environment holds of the
// variables that set one (`proxies`) and of NO_PROXY and no_proxy (`spared`), undefined where one is not set. Any
// that holds something is a proxy, whatever the address's scheme. It is spared only where each of `spared` that is
// set has an entry that is the address's host, in any case, [::1] with its brackets or without, or one that is *
// alone. Entries stand apart by commas and spaces, one or many, and by nothing else. A port, a suffix or a network
// names more or less than the host and does not count, since a stop is mended in one line and a record at a proxy
// cannot be taken back. The values stay here: what is handed back is yes or no.
export function isProxied(endpoint: string, proxies: (string | undefined)[], spared: (string | undefined)[]): boolean {
  const { hostname } = new URL(endpoint)
  const names = ['*', hostname, hostname.replace(/^\[|\]$/g, '')]
  const isNamed = (list: string) => list.split(/[ ,]+/).some(entry => names.includes(entry.toLowerCase()))
  const isSpared = spared.some(Boolean) && spared.every(list => list === undefined || isNamed(list))
  return proxies.some(Boolean) && !isSpared
}

// The address a session's point goes to, beside the records' (from endpointOf): the same base,
// its metrics path. '' stays ''.
export function metricsOf(endpoint: string): string {
  return endpoint ? `${endpoint.slice(0, -'/v1/logs'.length)}/v1/metrics` : ''
}

// Grafana's address, from `grafanaUrl`, for the link /skyggn-grafana gives: '' gives none, as does an address a
// URL parser cannot read.
export function grafanaOf(value: unknown): string {
  const address = addressOf(value)
  try {
    new URL(address)
  } catch {
    return ''
  }
  return address
}

// Whether an ended agent's record carries its report: only when `otlpReports` is exactly true,
// and only where records go at all (`endpoint`, from endpointOf).
export function reportsOn(value: unknown, endpoint: string): boolean {
  return value === true && endpoint !== ''
}

// The host of an address's authority: what is left once the user (up to the last '@') and the
// port go. An IPv6 host keeps its brackets.
function hostOf(authority: string): string {
  const hostPort = authority.slice(authority.lastIndexOf('@') + 1)
  if (hostPort.startsWith('[')) return /^\[[^\]]+\]/.exec(hostPort)?.[0] ?? ''
  return hostPort.split(':')[0] ?? ''
}

// The last segment of a working folder, or '' when there is none: one line of plain text, its
// control characters as spaces, so a pick holding it is one line too, and its double quotes as
// single ones, so a pick read back out of a label's quoted value cannot be taken for another label.
export function projectOf(cwd: unknown): string {
  return typeof cwd === 'string' ? (cwd.split(/[\\/]/).filter(Boolean).pop() ?? '').replace(/[\p{Cc}\u2028\u2029]/gu, ' ').replace(/"/g, "'") : ''
}

type Value = string | number | boolean | undefined
// An OTLP attribute, as JSON spells it: 64-bit integers as strings of digits.
type Attr = { key: string; value: { stringValue: string } | { intValue: string } | { boolValue: boolean } }

// One record waiting to go out. `key` names its subject; `sig` is what a person would call a
// change of it, `figs` its figures; `isAtWork` whether it still runs, so its figures go out as
// they grow. `at` is when it was noticed. `found`: the report an ended agent's record carries.
// `sessionId`: the session it goes under, once known; a /clear later does not move it.
// `project` and `startedAt`: a session's record only, what it names itself by, kept once delivered.
// Its pick, like every record's, is added as the POST is made (bodyOf).
export type Rec = { key: string; name: string; sig: string; figs: string; isAtWork: boolean; at: number; severity: 'INFO' | 'WARN' | 'ERROR'; fields: [string, Value][]; found?: string; sessionId?: string; project?: string; startedAt?: number }

// The pane's own rules, handed in so the records say what the pane shows.
export type Rules = {
  tokens: (c: Card) => number
  elapsed: (c: Card, now: number) => number
  shown: (c: Card, now: number, quietMs: number) => AgentState | 'quiet'
  runState: (r: Run, mine: Card[]) => AgentState
}

// `reports` only when reports are sent: the agents' final reports, by agent id.
export type Real = { cards: Record<string, Card>; runs: Record<string, Run>; tasks: Record<string, Task>; reports?: Record<string, string> }

// An agent's state as the pane shows it: an ended one says how; a running one is stopping, held,
// quiet or running.
export function agentState(c: Card, now: number, quietMs: number, rules: Rules): string {
  if (c.status !== 'running') return c.status
  if (c.stopping !== undefined) return 'stopping'
  if (c.waiting) return 'waiting'
  return rules.shown(c, now, quietMs) === 'quiet' ? 'quiet' : 'running'
}

const whole = (n: number) => Math.max(0, Math.round(Number.isFinite(n) ? n : 0))

// Claude Code names a workflow agent given no label by how its prompt starts, and that is what
// it was asked: such an agent goes out by its type. The mod keeps both cleaned, so they compare
// as they are, less the engine's mark of a cut.
export function agentName(c: Card): string {
  if (!c.runId) return c.label
  const label = c.label.replace(/\s+/g, ' ').trim().replace(/(?:…|\.\.\.)$/, '').trimEnd()
  const asked = (c.task ?? '').replace(/\s+/g, ' ').trim()
  return label !== '' && asked.startsWith(label) ? c.type || 'agent' : c.label
}

// When a run that is not at work stopped: at the word of its end, or at its halt, which can come
// after its last known agent's end. The pane's row tells its time by the same.
export function runEnd(r: Run, mine: Card[]): number {
  return Math.max(r.endedAt ?? r.haltedAt ?? 0, ...mine.map(c => c.endedAt || 0))
}

// `report`: the agent's report as kept, handed in only when reports are sent. A running agent's
// goes nowhere: a held one reports again once its work ends.
export function agentRecord(c: Card, runName: string | undefined, now: number, quietMs: number, rules: Rules, report?: string): Rec {
  const state = agentState(c, now, quietMs, rules)
  const why = c.status === 'failed' ? c.why : undefined
  const presumed = c.status !== 'running' && c.presumed === true
  const name = agentName(c)
  const found = c.status !== 'running' && typeof report === 'string' && report !== '' ? report : undefined
  return {
    key: `agent:${c.id}`, name: 'agent', at: now, ...(found !== undefined ? { found } : {}),
    sig: JSON.stringify([state, presumed, why ?? '', name, c.runId]),
    figs: JSON.stringify([rules.tokens(c), c.steps, c.tools]),
    isAtWork: c.status === 'running',
    severity: state === 'failed' ? 'ERROR' : state === 'quiet' ? 'WARN' : 'INFO',
    fields: [
      ['agent_id', c.id],
      ['parent_agent_id', c.parentId || undefined],
      ['workflow.run_id', c.runId || undefined],
      ['workflow.name', c.runId ? runName : undefined],
      ['agent.name', name],
      ['agent_type', c.type || undefined],
      ['model', c.model || undefined],
      ['state', state],
      ['presumed', presumed || undefined],
      ['why', why || undefined],
      ['found', found],
      ['background', c.background === true],
      ['started_at', whole(c.startedAt)],
      ['ended_at', c.status !== 'running' && c.endedAt ? whole(c.endedAt) : undefined],
      ['duration_ms', whole(rules.elapsed(c, now))],
      ['steps', whole(c.steps)],
      ['tool_calls', whole(c.tools)],
      ['tokens', whole(rules.tokens(c))],
      ['input_tokens', whole(c.input)],
      ['output_tokens', whole(c.output)],
      ['cache_read_tokens', whole(c.cacheRead)],
      ['cache_creation_tokens', whole(c.cacheWrite)],
    ],
  }
}

export function runRecord(r: Run, mine: Card[], now: number, rules: Rules): Rec {
  const state = rules.runState(r, mine)
  const ended = mine.filter(c => c.status !== 'running').length
  const failed = mine.filter(c => c.status === 'failed').length
  const halted = r.haltedAt !== undefined
  const sum = mine.reduce((n, c) => n + rules.tokens(c), 0)
  const until = state === 'running' ? now : runEnd(r, mine) || now
  return {
    key: `workflow:${r.id}`, name: 'workflow', at: now,
    sig: JSON.stringify([state, halted, r.name, mine.length, ended, failed]),
    figs: JSON.stringify([sum]),
    isAtWork: state === 'running',
    severity: state === 'failed' ? 'ERROR' : 'INFO',
    fields: [
      ['workflow.run_id', r.id],
      ['workflow.name', r.name],
      ['state', state],
      ['halted', halted || undefined],
      ['agents', mine.length],
      ['agents_ended', ended],
      ['agents_failed', failed],
      ['tokens', whole(sum)],
      ['started_at', whole(r.startedAt)],
      ['ended_at', r.endedAt !== undefined ? whole(r.endedAt) : undefined],
      ['duration_ms', whole(until - r.startedAt)],
    ],
  }
}

// A task's name is its description, or with none its kind: its command line is never sent.
export function taskRecord(t: Task, now: number): Rec {
  const name = t.named === true ? t.label : t.kind
  return {
    key: `task:${t.id}`, name: 'task', at: now,
    sig: JSON.stringify([t.status, name]),
    figs: '',
    isAtWork: t.status === 'running',
    severity: t.status === 'failed' ? 'ERROR' : 'INFO',
    fields: [
      ['task_id', t.id],
      ['task_kind', t.kind],
      ['task.name', name],
      ['state', t.status],
      ['agent_id', t.ownerId || undefined],
      ['started_at', whole(t.startedAt)],
      ['ended_at', t.status !== 'running' && t.endedAt ? whole(t.endedAt) : undefined],
      ['duration_ms', whole((t.status !== 'running' && t.endedAt ? t.endedAt : now) - t.startedAt)],
    ],
  }
}

// A session's record goes under its id: a /clear goes on under a new one, which sends its own.
export const sessionKey = (sessionId: string) => `session:${sessionId}`

// What a session's record says of itself that a person would call a change: only that it names
// itself for a picker. A record delivered before it did holds '' and goes once more.
export const SESSION_SIG = 'pick'

// Whether a session's record of the current form was delivered, of whichever id, under the old
// fixed key too.
export function hasSession(told: Told): boolean {
  return Object.entries(told).some(([key, t]) => (key === 'session' || key.startsWith('session:')) && t.sig === SESSION_SIG)
}

// What was delivered, with the record kept under the old fixed key taken as this id's: it was
// the session this load goes on in.
export function toldFor(told: Told, sessionId: string): Told {
  const old = Object.hasOwn(told, 'session') ? told.session : undefined
  if (!old) return told
  const out: Told = { ...told }
  delete out.session
  out[sessionKey(sessionId)] ??= old
  return out
}

// What `told` keeps of a subject: of a session's record also the project and the start it went
// out with. A load is given the folder the shell is in, which a `cd` moves, so a later load takes
// these instead and the session keeps the name it was first known by. A record delivered before
// they were kept has neither.
type Mark = Told[string]

export function keptOf(told: Told, sessionId: string): { project?: string; startedAt?: number } {
  const key = sessionKey(sessionId)
  const last: Mark | undefined = Object.hasOwn(told, key) ? told[key] : undefined
  return last?.project !== undefined && last.startedAt !== undefined ? { project: last.project, startedAt: last.startedAt } : {}
}

// What was delivered, with a session's record of the current form that keeps no project or start
// given those this load knows, once: what went out with it is not known, and so no later load
// names it again. `told` itself when there is nothing to add.
export function toldKept(told: Told, sessionId: string, project: string, startedAt: number): Told {
  const key = sessionKey(sessionId)
  const last = Object.hasOwn(told, key) ? told[key] : undefined
  if (!last || last.sig !== SESSION_SIG || keptOf(told, sessionId).project !== undefined) return told
  const kept: Mark = { ...last, project, startedAt: whole(startedAt) }
  return { ...told, [key]: kept }
}

// When the session under an id began: the start its record went out with, once kept. Else `mine`,
// when this load first knew of it, unless a record of it an earlier load delivered was noticed
// sooner: that was within a tick of its start, so the earlier of the two holds.
export function sessionStart(told: Told, sessionId: string, mine: number): number {
  const kept = keptOf(told, sessionId).startedAt
  if (kept !== undefined) return kept
  const key = sessionKey(sessionId)
  const last = Object.hasOwn(told, key) ? told[key] : undefined
  return last && last.at > 0 && last.at < mine ? last.at : mine
}

// How a session names itself in a picker: its start to the minute, its project when known, and
// its id after a bar, so that sorted as text the picks are sorted by time. `zone`: the machine's
// offset from UTC at that start, in minutes as Date tells it (300 is five hours behind); with
// none known the time is UTC and says so with a Z.
export function pickOf(startedAt: number, zone: number | undefined, project: string, sessionId: string): string {
  const isLocal = typeof zone === 'number' && Number.isFinite(zone)
  const ms = whole(startedAt) - (isLocal ? zone * 60 * 1000 : 0)
  const time = `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')}${isLocal ? '' : 'Z'}`
  return `${time}${project ? ` ${project}` : ''} | ${sessionId}`
}

// The session's own record. Its pick goes on it as on every record (bodyOf), and it keeps its
// `started_at` too.
export function sessionRecord(surface: string, version: string, startedAt: number, now: number, sessionId: string, project = ''): Rec {
  return {
    key: sessionKey(sessionId), name: 'session', at: now, sig: SESSION_SIG, figs: '', isAtWork: false, severity: 'INFO', ...(sessionId ? { sessionId } : {}), project, startedAt: whole(startedAt),
    fields: [['surface', surface || undefined], ['skyggn.version', version], ['started_at', whole(startedAt)]],
  }
}

// Every record the real state gives now: the session's, then each agent the pane would show,
// each run and each task.
export function recordsOf(real: Real, at: { now: number; quietMs: number; surface: string; version: string; startedAt: number; sessionId: string; project: string }, rules: Rules): Rec[] {
  const shownCards = Object.values(real.cards).filter(c => c.spawned)
  const nameOf = (runId: string) => (Object.hasOwn(real.runs, runId) ? real.runs[runId]?.name : undefined)
  const reportOf = (id: string) => (real.reports && Object.hasOwn(real.reports, id) ? real.reports[id] : undefined)
  return [
    sessionRecord(at.surface, at.version, at.startedAt, at.now, at.sessionId, at.project),
    ...shownCards.map(c => agentRecord(c, nameOf(c.runId), at.now, at.quietMs, rules, reportOf(c.id))),
    ...Object.values(real.runs).map(r => runRecord(r, shownCards.filter(c => c.runId === r.id), at.now, rules)),
    ...Object.values(real.tasks).map(t => taskRecord(t, at.now)),
  ]
}

// Whether a record has to go out, against what was delivered of its subject: a change, or
// figures that moved, at most every PROGRESS_MS while it is at work and once more after it ended.
// A report not yet delivered with its record is a change too; one the record had, and that has
// since left the newest kept, is not: what was sent stands. So is a session's record whose project
// is not the one it went out with, or kept none: the session is named anew, once.
export function isDue(rec: Rec, told: Told, now: number): boolean {
  const last = Object.hasOwn(told, rec.key) ? told[rec.key] : undefined
  if (!last || last.sig !== rec.sig) return true
  if (rec.name === 'session' && rec.project !== last.project) return true
  if (rec.found !== undefined && last.found !== digest(rec.found)) return true
  if (last.figs === rec.figs) return false
  return !rec.isAtWork || now - last.at >= PROGRESS_MS
}

// What waits to be sent: every record in the order it was noticed, each with its own time, and
// how many were dropped to keep it within its limit. `noticed`: each subject's last record as
// `told` keeps one, sent, waiting or dropped, for the subjects the state holds or that wait.
// `owed`: the subjects whose newest record was dropped, judged by `told` again at the next 2xx.
export type Backlog = { recs: Rec[]; dropped: number; noticed: Told; owed: Set<string> }

export function backlog(): Backlog {
  return { recs: [], dropped: 0, noticed: {}, owed: new Set() }
}

// A record as `told` keeps it: its report by its digest, a session's with its project and start.
function marked(rec: Rec): Mark {
  const named = rec.project !== undefined && rec.startedAt !== undefined ? { project: rec.project, startedAt: rec.startedAt } : {}
  return { sig: rec.sig, figs: rec.figs, at: rec.at, ...(rec.found !== undefined ? { found: digest(rec.found) } : {}), ...named }
}

// What waits after this tick's records. A record goes in when it is due against its subject's
// last record, sent, still waiting or dropped (else what an earlier load delivered): so a change
// goes in at once, and figures that moved go in at most every PROGRESS_MS while at work, however
// long sending fails. A report that lands while its record still waits, with nothing else
// changed, takes that record's place: one send, not two. One in the POST that is out stays as
// it is, and the report goes after it. Past `limit` the oldest go (see
// trimmed). `limit` is WAITING_KEPT while sending fails; while it works nothing is dropped.
export function queued(waiting: Backlog, recs: Rec[], told: Told, now: number, limit = Infinity, out: ReadonlySet<Rec> = new Set()): void {
  const newestAt = new Map<string, number>()
  waiting.recs.forEach((rec, index) => newestAt.set(rec.key, index))
  const lastOf: Told = { ...told, ...waiting.noticed }
  for (const rec of recs) {
    if (!isDue(rec, lastOf, now)) continue
    const index = newestAt.get(rec.key)
    const prior = index === undefined ? undefined : waiting.recs[index]
    const takesPlace = index !== undefined && prior && !out.has(prior) && prior.sig === rec.sig && prior.figs === rec.figs && rec.found !== undefined
    // In its place it keeps that record's time, and the session id it was already tried under.
    const kept = takesPlace ? { ...rec, at: prior.at, ...(prior.sessionId ? { sessionId: prior.sessionId } : {}) } : rec
    if (kept !== rec && index !== undefined) waiting.recs[index] = kept
    else {
      newestAt.set(rec.key, waiting.recs.length)
      waiting.recs.push(rec)
    }
    const mark = marked(kept)
    lastOf[rec.key] = mark
    waiting.noticed[rec.key] = mark
  }
  // A subject the state no longer holds, with nothing waiting, is judged by `told` again, and is
  // owed nothing: there is no state of it left to send.
  const held = new Set([...recs.map(rec => rec.key), ...newestAt.keys()])
  for (const key of Object.keys(waiting.noticed)) if (!held.has(key)) delete waiting.noticed[key]
  for (const key of waiting.owed) if (!held.has(key)) waiting.owed.delete(key)
  trimmed(waiting, limit, out)
}

// What waits, held to `limit`: the oldest go first and are counted, but never one in a POST that
// is out (`out`), nor a session's own record, which names the session in Grafana's picker. A
// subject whose newest record went is owed: at the next 2xx it is judged by `told` again, so its
// current state goes once more then, and not at every tick while sending fails.
export function trimmed(waiting: Backlog, limit: number, out: ReadonlySet<Rec> = new Set()): void {
  let over = waiting.recs.length - limit
  if (over <= 0) return
  const newest = new Map<string, Rec>()
  for (const rec of waiting.recs) newest.set(rec.key, rec)
  const kept: Rec[] = []
  for (const rec of waiting.recs) {
    if (over > 0 && !out.has(rec) && rec.name !== 'session') {
      over--
      waiting.dropped++
      if (newest.get(rec.key) === rec) waiting.owed.add(rec.key)
    } else kept.push(rec)
  }
  waiting.recs = kept
}

// What waits once a POST of `sent` was answered 2xx: those records go, whatever came since stays.
// A subject owed, with nothing of it waiting, is judged by `told` again from here.
export function delivered(waiting: Backlog, sent: Rec[]): void {
  const gone = new Set(sent)
  waiting.recs = waiting.recs.filter(rec => !gone.has(rec))
  const left = new Set(waiting.recs.map(rec => rec.key))
  for (const key of waiting.owed) if (!left.has(key)) delete waiting.noticed[key]
  waiting.owed.clear()
}

// What waits, the oldest first, as one POST takes it.
export function batchOf(waiting: Backlog): Rec[] {
  return waiting.recs.slice(0, BATCH)
}

// What was delivered, with a batch that was answered 2xx. Past TOLD_KEPT the oldest go, of the
// subjects the state no longer holds (`present`) only: one still there would be due again, and
// sent, and push out the next, for good.
export function toldAfter(told: Told, sent: Rec[], present: ReadonlySet<string> = new Set()): Told {
  const out: Told = { ...told }
  for (const rec of sent) out[rec.key] = marked(rec)
  const over = Object.keys(out).length - TOLD_KEPT
  if (over <= 0) return out
  const gone = Object.entries(out).filter(([key]) => !present.has(key)).sort((a, b) => a[1].at - b[1].at).slice(0, over)
  for (const [key] of gone) delete out[key]
  return out
}

// What a stored `told` holds that this version can read. `held` itself when all of it is. It is
// not cut here: which subjects the state still holds is known only once records are made.
export function tidyTold(held: unknown): Told {
  if (!held || typeof held !== 'object' || Array.isArray(held)) return {}
  const entries = Object.entries(held as Record<string, unknown>)
  const good = entries.filter(([, v]) => {
    const t = v as { sig?: unknown; figs?: unknown; at?: unknown; found?: unknown; project?: unknown; startedAt?: unknown } | null
    if (!t || typeof t !== 'object' || typeof t.sig !== 'string' || typeof t.figs !== 'string' || typeof t.at !== 'number' || (t.found !== undefined && typeof t.found !== 'string')) return false
    // A session's project and start are kept together, or not at all.
    return t.project === undefined && t.startedAt === undefined ? true : typeof t.project === 'string' && typeof t.startedAt === 'number'
  })
  return good.length === entries.length ? (held as Told) : (Object.fromEntries(good) as Told)
}

// A report's mark in what was delivered: its length and a 32-bit FNV-1a hash, so 5,000 subjects
// do not keep 2,000 characters each.
export function digest(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return `${text.length}:${(h >>> 0).toString(16)}`
}

// How long to wait after a failure, given the wait before it (0 after a success).
export function backoff(last: number): number {
  return last > 0 ? Math.min(RETRY_MAX_MS, last * 2) : RETRY_MS
}

function attr(key: string, value: Value): Attr[] {
  if (value === undefined || value === '') return []
  if (typeof value === 'boolean') return [{ key, value: { boolValue: value } }]
  if (typeof value === 'number') return [{ key, value: { intValue: String(whole(value)) } }]
  return [{ key, value: { stringValue: value } }]
}

const SEVERITY = { INFO: 9, WARN: 13, ERROR: 17 }

// Milliseconds as OTLP's nanoseconds, a string of digits.
function nanos(ms: number): string {
  const n = whole(ms)
  return n > 0 ? `${n}000000` : '0'
}

// What every record of a session says of it, as its own record does at that moment: its project,
// its start and its pick.
export type Named = { project: string; startedAt: number; pick: string }

// The POST's body: OTLP/HTTP JSON logs under the service `skyggn`. Every record carries its name,
// the session's id and, as `named` gives them for that id, its project where known, its pick and
// its start: any one record of a session names it and says when it began.
export function bodyOf(recs: Rec[], at: { sessionId: string; version: string; named: (sessionId: string) => Named }): string {
  const logRecords = recs.map(rec => {
    const sessionId = rec.sessionId || at.sessionId
    const named = at.named(sessionId)
    return {
      timeUnixNano: nanos(rec.at),
      observedTimeUnixNano: nanos(rec.at),
      severityNumber: SEVERITY[rec.severity],
      severityText: rec.severity,
      body: { stringValue: `skyggn.${rec.name}` },
      attributes: [
        ...attr('event.name', rec.name),
        ...attr('session.id', sessionId),
        ...attr('project', named.project),
        ...attr('session.pick', named.pick),
        ...attr('session.started_at', named.startedAt),
        ...rec.fields.flatMap(([key, value]) => attr(key, value)),
      ],
    }
  })
  return JSON.stringify({
    resourceLogs: [{
      resource: { attributes: [...attr('service.name', 'skyggn'), ...attr('service.version', at.version)] },
      scopeLogs: [{ scope: { name: 'skyggn', version: at.version }, logRecords }],
    }],
  })
}

// A session's point goes no sooner than this after its last, whichever way that one went.
export const POINT_MS = 60 * 1000

// Whether a session's point is due, `last` when its previous one went (none: undefined).
export function isPointDue(last: number | undefined, now: number): boolean {
  return last === undefined || now - last >= POINT_MS
}

// A session's point: OTLP/HTTP JSON metrics under the service `skyggn`, one gauge of value 1
// whose attributes name the session as its records do at that moment, so Grafana's picker can
// list every session alive in a range, each once, without reading its lines.
export function pointBody(sessionId: string, named: Named, at: { now: number; version: string }): string {
  return JSON.stringify({
    resourceMetrics: [{
      resource: { attributes: [...attr('service.name', 'skyggn'), ...attr('service.version', at.version)] },
      scopeMetrics: [{
        scope: { name: 'skyggn', version: at.version },
        metrics: [{
          name: 'skyggn.session.info',
          gauge: {
            dataPoints: [{
              timeUnixNano: nanos(at.now),
              asInt: '1',
              attributes: [
                ...attr('session.id', sessionId),
                ...attr('session.pick', named.pick),
                ...attr('project', named.project),
                ...attr('session.started_at', named.startedAt),
              ],
            }],
          },
        }],
      }],
    }],
  })
}

// What /skyggn-grafana says, a line each: where records go, how the last POST went and what
// waits, whether reports go too, and the link to this session in Grafana. `endpoint` and `grafana` as their
// options count; `sent`, the foot's own word on the last answer; `sessionId`, '' when unknown.
// `given`, whether otlpEndpoint holds anything at all (`givenAs`), so one that does not count is told apart
// from an empty one, with why where it holds a form a reader and a URL parser read apart; `grafanaGiven`, the
// same of grafanaUrl, so one that does not count says so rather than asking for one. An address is shown
// without a user and password it holds: they would stay in the transcript.
// `waiting`: how many records wait to go; `dropped`: how many this load dropped while sending
// failed. Each is said after the first line's own words only when there are any. `redirected`: the address answered
// with a redirect, so nothing more is sent to it; `proxied`: a web proxy could carry what goes there (isProxied), so
// nothing goes. The first line says either in place of how sending goes.
export function grafanaSays(at: { endpoint: string; given?: boolean | 'apart'; reports: boolean; grafana: string; grafanaGiven?: boolean | 'apart'; sent: { ok: boolean; at: number }; sessionId: string; waiting?: number; dropped?: number; redirected?: boolean; proxied?: boolean }): string {
  if (!at.endpoint) return at.given === 'apart' ? `not sending: otlpEndpoint ${READ_APART}` : at.given ? 'not sending: otlpEndpoint takes an http or https address on this machine alone (127.0.0.1, localhost or [::1]); to send further, forward from the stack' : 'not sending: otlpEndpoint is empty'
  const endpoint = shownAddress(at.endpoint)
  const counts = [(at.waiting ?? 0) > 0 ? `${at.waiting} waiting` : '', (at.dropped ?? 0) > 0 ? `${at.dropped} dropped` : ''].filter(Boolean).join(', ')
  const lines = [
    at.redirected ? 'not sending: otlpEndpoint answered with a redirect, which skyggn does not follow'
    : at.proxied ? "not sending: a web proxy is set for Claude Code and could carry skyggn's records; add localhost,127.0.0.1,::1 to NO_PROXY, and to no_proxy where it is set, then start Claude Code again"
    : at.sent.at === 0 ? `sending to ${endpoint}, no answer yet${counts ? `, ${counts}` : ''}`
    : at.sent.ok ? `sending to ${endpoint} ✓${counts ? `  ${counts}` : ''}`
    : `sending to ${endpoint} ✕  the last send failed${counts ? `, ${counts}` : ''}`,
  ]
  if (at.reports) lines.push('reports on')
  if (!at.grafana) lines.push(at.grafanaGiven === 'apart' ? `grafanaUrl does not count: it ${READ_APART}` : at.grafanaGiven ? 'grafanaUrl does not count, so there is no link to this session' : 'set grafanaUrl for a link to this session')
  else lines.push(`this session: ${shownAddress(at.grafana)}/d/skyggn-session${at.sessionId ? `?var-session=${encodeURIComponent(at.sessionId)}` : ''}`)
  return lines.join('\n')
}

// Whether an option holds anything but blanks.
export function isGiven(value: unknown): boolean {
  return value !== undefined && value !== null && String(value).trim() !== ''
}

// An address as it may be shown: everything from '//' to its last '@', a name and a password, as '***'. An address
// that counts holds no '\' and no '@' after its first '/' (addressOf), so what follows that '@' is the host a URL
// parser reads.
export function shownAddress(address: string): string {
  const scheme = /^https?:\/\//.exec(address)?.[0] ?? ''
  const at = address.lastIndexOf('@')
  return scheme && at >= scheme.length ? `${scheme}***${address.slice(at)}` : address
}
