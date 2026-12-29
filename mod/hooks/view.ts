// The view as data: cards, runs and tasks read and tidied, sorted and filtered, their figures and
// states put in words and colors, and what needs the person.
import type { AgentState, Card, Run, Task, View } from '../types'
import type { Look } from './palette'

// ---------- data ----------

function blank(id: string, now: number): Card {
  return {
    id, label: 'agent', type: '', model: '', runId: '', parentId: '', background: false, spawned: false,
    status: 'running', startedAt: now, endedAt: 0, lastSeenAt: now, steps: 0, tools: 0, toolCounts: {}, busy: 0,
    input: 0, output: 0, cacheRead: 0, cacheWrite: 0, context: 0, lastTool: '', trace: [],
  }
}

// Every token the agent's requests carried, summed over its steps. Cache reads count in
// full, so this measures throughput, not price.
function tokens(c: Card): number {
  return c.input + c.cacheRead + c.cacheWrite + c.output
}

// Events can name a loop no spawn did: an agent whose spawn has yet to resolve, or the
// engine's own forks (compaction, memory). Only agents a spawn or the list vouched for show.
function seen(all: Record<string, Card>): Card[] {
  return Object.values(all).filter(c => c.spawned)
}

// A tool still running is work, and an agent the session lists as waiting is held on work of
// its own or on a plan's approval: neither is silence.
function shown(c: Card, now: number, quietMs: number): AgentState | 'quiet' {
  if (c.status === 'running' && c.busy === 0 && !c.waiting && now - c.lastSeenAt > quietMs) return 'quiet'
  return c.status
}

// How long it has run: the time it stood ended before it ran again is left out.
function elapsed(c: Card, now: number): number {
  return (c.endedAt || now) - c.startedAt - (c.pausedMs ?? 0)
}

// A card less some of its optional fields: one that is cleared is left out, never kept empty.
function without(c: Card, ...fields: ('lastStop' | 'waiting' | 'why' | 'presumed' | 'now' | 'stopping' | 'calls')[]): Card {
  const out = { ...c }
  for (const field of fields) delete out[field]
  return out
}

// What an agent is at while tool calls are open: the oldest of them.
function atCall(calls: { text: string; since: number }[]): Card['now'] {
  const first = calls[0]
  return first ? { kind: 'tool', text: first.text, since: first.since } : undefined
}

// An ended card that runs again, at a resume or at a step. It keeps its start, and so its place
// in the list: the time it stood ended is added to what its elapsed time leaves out. One the
// stale rule ended was only presumed gone: it ran all along, so none of its time is left out.
// What ended it last time says nothing about this run.
function revive(c: Card, now: number): Card {
  if (c.status === 'running') return c
  const back: Card = { ...without(c, 'why', 'presumed'), status: 'running', endedAt: 0 }
  return c.presumed ? back : { ...back, pausedMs: (c.pausedMs ?? 0) + Math.max(0, now - (c.endedAt || now)) }
}

// What a kept record holds under a key that came from outside: a tool's name, an agent's id, a
// task's, a run's. A name every object inherits, `constructor` or `__proto__`, is no key of it.
function own<T>(held: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(held, key) ? held[key] : undefined
}

// What ended a failed run, in a word or two, from what the turn's end itself carries: a refusal
// and its category, or an API error, which is the context limit when the last response to
// arrive stopped on it. Any other end has none.
function whyEnded(reason: string, category: string, lastStop: string | undefined): string {
  if (reason === 'refusal') return category ? `refused: ${category}` : 'refused'
  if (reason === 'error') return lastStop === 'model_context_window_exceeded' ? 'context full' : 'API error'
  return ''
}

// The `name` at the top level of a script's `meta` literal, wherever it sits among its keys.
function metaName(script: string): string {
  const start = /\bmeta\s*=\s*\{/.exec(script)
  if (!start) return ''
  let depth = 1
  let i = start.index + start[0].length
  while (i < script.length && depth > 0) {
    const ch = script[i] ?? ''
    if (ch === '"' || ch === "'" || ch === '`') {
      let end = i + 1
      while (end < script.length && script[end] !== ch) end += script[end] === '\\' ? 2 : 1
      i = end + 1
      continue
    }
    if (ch === '{' || ch === '[') depth++
    else if (ch === '}' || ch === ']') depth--
    else if (depth === 1 && ch === 'n' && !/[\w$]/.test(script[i - 1] ?? '')) {
      const m = /^name\s*:\s*(['"`])(.*?)\1/.exec(script.slice(i))
      if (m?.[2]) return m[2]
    }
    i++
  }
  return ''
}

function family(model: string): string {
  return modelShort(model).split(' ')[0] ?? '?'
}

const SORTERS: Record<string, (a: Card, b: Card, now: number) => number> = {
  started: (a, b) => a.startedAt - b.startedAt,
  tokens: (a, b) => tokens(b) - tokens(a),
  duration: (a, b, now) => elapsed(b, now) - elapsed(a, now),
  name: (a, b) => a.label.localeCompare(b.label),
}

function matchesState(c: Card, want: string): boolean {
  if (want === 'live') return c.status === 'running'
  if (want === 'finished') return c.status !== 'running'
  if (want === 'failed') return c.status === 'failed'
  return true
}

// Each agent with the ones it spawned beneath it. An agent whose parent is not in the list leads
// its own tree. So does one whose chain of parents comes back to itself: a loop of parents has
// no top, and with no root in it none of its agents would be drawn. `among` is everyone a chain
// may run through, where the list is only some of them: a loop is one whichever of its agents
// the list leaves out.
function forest(list: Card[], among: Card[] = list): { roots: Card[]; kids: Map<string, Card[]> } {
  const byId = new Map(list.map(c => [c.id, c]))
  const everyone = new Map(among.map(c => [c.id, c]))
  const up = (c: Card): Card | undefined => (c.parentId ? everyone.get(c.parentId) : undefined)
  const loops = (c: Card): boolean => {
    const visited = new Set<string>()
    for (let at = up(c); at && !visited.has(at.id); at = up(at)) {
      if (at.id === c.id) return true
      visited.add(at.id)
    }
    return false
  }
  const kids = new Map<string, Card[]>()
  const roots: Card[] = []
  for (const c of list) {
    const parent = c.parentId ? byId.get(c.parentId) : undefined
    if (parent && !loops(c)) kids.set(parent.id, [...(kids.get(parent.id) ?? []), c])
    else roots.push(c)
  }
  return { roots, kids }
}

function subtree(c: Card, kids: Map<string, Card[]>): Card[] {
  return [c, ...(kids.get(c.id) ?? []).flatMap(k => subtree(k, kids))]
}

function toolMix(c: Card): string {
  return Object.entries(c.toolCounts).sort((a, b) => b[1] - a[1]).map(([tool, n]) => `${tool}×${n}`).join(' ')
}

// How much the mod keeps of each string a model wrote: a tool line, a task's label, an agent's
// label, a workflow's name, an agent's type. All cards are rewritten on every event of any
// agent, and the hologram's SVG is refused past a size limit. A model's id is kept longer: a
// gateway's can be long, and its family word can stand anywhere in it.
const KEEP = { line: 160, task: 120, label: 80, run: 60, type: 40, model: 200, asked: 240, said: 200, report: 2000, message: 4000 }
// The most reports kept: the newest. Each is cut to KEEP.report.
const REPORTS_KEPT = 50
// An opened row shows this many lines of a report, and of its latest words, before their fold.
const REPORT_LINES = 3
const SAID_LINES = 2

// One printable line of what a model wrote. A control character makes a drawing invalid, and
// the engine then draws its own in place of the band or the pane, so none is kept: a tab or a
// newline counts as whitespace, and each run of whitespace becomes one space. U+FFFE and U+FFFF
// go too: no XML may hold either, and a renderer refuses the hologram that does.
function clean(s: string): string {
  return s.replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\ufffe\uffff]/g, '').replace(/\s+/g, ' ').trim()
}

// A string a model wrote, as the mod keeps it: cleaned, then cut to `n`. Anything else is ''.
function kept(value: unknown, n: number): string {
  return typeof value === 'string' ? clip(clean(value), n) : ''
}

// A report as the mod keeps it: its lines kept, each cleaned as `clean` does a line, with no
// more than one blank line between two, then cut to `n`. Anything else is ''.
function keptBlock(value: unknown, n: number): string {
  if (typeof value !== 'string') return ''
  const lines = value.split(/\r\n|\r|\n|\u2028|\u2029/).map(clean)
  return clip(lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(), n)
}

// What an earlier version kept, it kept as it came. These put each string a model wrote through
// the cleaning and cutting it gets today where it enters, and hand back what they were given
// when nothing in it changes. A tool line keeps its shape: the tool's name, two spaces, the rest.
function tidyLine(line: unknown): string {
  const [tool = '', ...rest] = typeof line === 'string' ? line.split('  ') : []
  const detail = clean(rest.join('  '))
  return clip(detail ? `${clean(tool)}  ${detail}` : clean(tool), KEEP.line)
}

function tidyCard(c: Card): Card {
  const label = kept(c.label, KEEP.label) || 'agent'
  const type = kept(c.type, KEEP.type)
  const model = kept(c.model, KEEP.model)
  const lastTool = tidyLine(c.lastTool)
  const trace = c.trace.map(tidyLine)
  const lastStop = c.lastStop === undefined ? undefined : kept(c.lastStop, KEEP.type)
  const why = c.why === undefined ? undefined : kept(c.why, KEEP.line)
  const task = c.task === undefined ? undefined : kept(c.task, KEEP.asked)
  const said = c.said === undefined ? undefined : kept(c.said, KEEP.said)
  const now = tidyNow(c.now)
  const stopping = c.stopping === undefined || typeof c.stopping === 'number' ? c.stopping : undefined
  const isSame = label === c.label && type === c.type && model === c.model && lastTool === c.lastTool && lastStop === c.lastStop && why === c.why
    && task === c.task && said === c.said && now === c.now && stopping === c.stopping
  if (isSame && trace.every((line, i) => line === c.trace[i])) return c
  const next: Card = { ...without(c, 'lastStop', 'why', 'now', 'stopping'), label, type, model, lastTool, trace }
  delete next.task
  delete next.said
  return {
    ...next, ...(lastStop ? { lastStop } : {}), ...(why ? { why } : {}), ...(task ? { task } : {}), ...(said ? { said } : {}),
    ...(now ? { now } : {}), ...(stopping !== undefined ? { stopping } : {}),
  }
}

// What a card says it is at, as this version keeps it, or none when it says nothing it can read.
const NOW_KINDS = ['asking', 'tool', 'waiting']
function tidyNow(now: unknown): Card['now'] {
  if (!now || typeof now !== 'object') return undefined
  const { kind, text, since } = now as { kind?: unknown; text?: unknown; since?: unknown }
  if (typeof kind !== 'string' || !NOW_KINDS.includes(kind) || typeof since !== 'number') return undefined
  const line = text === undefined ? undefined : tidyLine(text)
  const same = line === text && Object.keys(now).every(k => k === 'kind' || k === 'text' || k === 'since')
  return same ? (now as Card['now']) : { kind: kind as 'asking' | 'tool' | 'waiting', since, ...(line ? { text: line } : {}) }
}

// The reports kept, each as this version keeps it, and only for agents that still have a card:
// the newest REPORTS_KEPT of them. `all` itself when none changed.
function tidyReports(all: Record<string, string>, held: Record<string, Card>): Record<string, string> {
  const entries = Object.entries(all).filter(([id]) => Object.hasOwn(held, id)).map(([id, text]) => [id, keptBlock(text, KEEP.report)] as const).filter(([, text]) => text)
  const out = Object.fromEntries(entries.slice(-REPORTS_KEPT))
  const ids = Object.keys(out)
  return ids.length === Object.keys(all).length && ids.every(id => out[id] === all[id]) ? all : out
}

function tidyRun(r: Run): Run {
  const name = kept(r.name, KEEP.run) || 'workflow'
  return name === r.name ? r : { ...r, name }
}

function tidyTask(t: Task): Task {
  const label = kept(t.label, KEEP.task) || (t.kind === 'monitor' ? 'Monitor' : 'Bash')
  const isOdd = t.named !== undefined && t.named !== true
  if (label === t.label && !isOdd) return t
  const out: Task = { ...t, label }
  if (isOdd) delete out.named
  return out
}

// A kept record with each of its values tidied: `all` itself when none changed.
function tidied<T>(all: Record<string, T>, tidy: (item: T) => T): Record<string, T> {
  const out = Object.fromEntries(Object.entries(all).map(([id, item]) => [id, tidy(item)]))
  return Object.keys(out).every(id => out[id] === all[id]) ? all : out
}

function workflowNameOf(input: { name?: string; script?: string; scriptPath?: string }): string {
  const file = input.scriptPath?.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '')
  return kept(input.name, KEEP.run) || kept(metaName(input.script ?? ''), KEEP.run) || kept(file, KEEP.run) || 'workflow'
}

// The whole line is cut, the tool's name included: a command can run to megabytes.
function toolDetail(tool: string, input: Record<string, unknown>): string {
  const pick = (k: string) => (typeof input[k] === 'string' ? (input[k] as string) : '')
  const detail =
    pick('command') || pick('file_path') || pick('pattern') || pick('url') || pick('query') ||
    pick('description') || pick('path') || pick('name')
  const one = clean(detail)
  return clip(one ? `${tool}  ${one}` : tool, KEEP.line)
}

// ---------- formatting ----------

// The unit is picked by the figure as it will be rounded, so none reads 10.0k or 1000k. From
// a million on, three digits say enough: 1.25M, 34.2M, 342M, then the same in billions.
function fmtTok(n: number): string {
  if (n < 1000) return `${n}`
  if (n < 9950) return `${(n / 1000).toFixed(1)}k`
  if (n < 999_500) return `${(n / 1000).toFixed(0)}k`
  const [unit, size] = n < 999_500_000 ? ['M', 1_000_000] : ['B', 1_000_000_000]
  if (n < 9.995 * size) return `${(n / size).toFixed(2)}${unit}`
  if (n < 99.95 * size) return `${(n / size).toFixed(1)}${unit}`
  return `${(n / size).toFixed(0)}${unit}`
}

function fmtDur(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m${String(s % 60).padStart(2, '0')}s`
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`
}

function modelShort(id: string): string {
  if (!id) return '?'
  // Version parts are one or two digits, so a date suffix is never read as a version.
  const part = '(\\d{1,2}(?!\\d))'
  const family = '(opus|sonnet|haiku|fable|mythos)'
  const version = (major?: string, minor?: string) => (major ? (minor ? `${major}.${minor}` : major) : '')
  const old = new RegExp(`claude-${part}(?:-${part})?-${family}`, 'i').exec(id)
  if (old) return [(old[3] ?? '').toLowerCase(), version(old[1], old[2])].filter(Boolean).join(' ')
  const m = new RegExp(`${family}[-_ ]?${part}?(?:[-.]${part})?`, 'i').exec(id)
  if (!m) return id.replace(/^claude-/, '').slice(0, 14)
  return [(m[1] ?? '').toLowerCase(), version(m[2], m[3])].filter(Boolean).join(' ')
}

// A model's hue keeps clear of amber and red, which mean quiet and failed. In the look the
// surface draws in: the pane's, or the band's.
const FAMILY_WORD = /(opus|sonnet|haiku|fable|mythos)/i
function hue(model: string, look: Look): string {
  const fam = FAMILY_WORD.exec(model)?.[1]?.toLowerCase()
  return (fam && look.family[fam]) || look.family.other || ''
}
// Whether a model is of a family with a hue of its own, so not drawn in `other`.
function isKnownModel(model: string): boolean {
  return FAMILY_WORD.test(model)
}
// A stop the engine took shows at once, as the stop it will be once the agent's own end comes.
const STATE_MARK: Record<string, string> = {
  running: '●', quiet: '◌', done: '✓', failed: '✕', stopped: '■', ended: '□', stopping: '■',
}
// Whether a color has a hue of its own. Paper's, warm's and mono's quiet is a gray, so there a
// plate says the word `quiet` instead of a mark.
function hasHue(hex: string): boolean {
  let h = hex.slice(1)
  if (h.length === 3) h = h.split('').map(ch => ch + ch).join('')
  const c = [0, 2, 4].map(k => parseInt(h.slice(k, k + 2), 16))
  return Math.max(...c) - Math.min(...c) > 48
}
// Finished: done or stopped. Running, quiet and failed are drawn as they are.
function isFinished(state: string): boolean {
  return state !== 'running' && state !== 'quiet' && state !== 'failed'
}

// A run the engine has launched and has not said is over, with nothing heard that says it was
// stopped. Its known agents can all have ended while it goes on: the engine starts an agent it
// gave up again under a new id and raises no spawn for it, and a script can pause between two
// agents.
function isGoing(r: Run): boolean {
  return r.live === true && r.haltedAt === undefined
}

// Whether a workflow is at work: it is still going, or one of its agents runs.
function runLive(r: Run, mine: Card[]): boolean {
  return isGoing(r) || mine.some(c => c.status === 'running')
}

// A workflow whose stop the engine took, its live agents not yet ended by their own events.
function isStopping(r: Run, mine: Card[]): boolean {
  const live = mine.filter(c => c.status === 'running')
  return !isGoing(r) && live.length > 0 && live.every(c => c.stopping !== undefined)
}

// A workflow's own state: live while it is at work, then its worst ending: a failed agent, else
// the run's own word of how it ended, else its agents' worst. A halted run was taken as stopped,
// whatever its known agents came to.
function runState(r: Run, mine: Card[]): AgentState {
  if (runLive(r, mine)) return 'running'
  if (mine.some(c => c.status === 'failed')) return 'failed'
  if (r.ended) return r.ended
  return r.haltedAt !== undefined || mine.some(c => c.status === 'stopped') ? 'stopped' : 'done'
}

// A run less what is known of its liveness and its end: a field that is cleared is left out.
function bare(r: Run): Run {
  const out: Run = { id: r.id, name: r.name, startedAt: r.startedAt }
  if (r.taskId !== undefined) out.taskId = r.taskId
  if (r.callId !== undefined) out.callId = r.callId
  return out
}

// A workflow's color: live while it runs, then its worst outcome. A failure shows at once.
function runColor(r: Run, mine: Card[], look: Look): string {
  if (mine.some(c => c.status === 'failed')) return look.state.failed ?? ''
  return look.state[runState(r, mine)] ?? ''
}

// A workflow's count: `2/4 ✕1`, or in words, `2 of 4 · 1 failed`, where a row has the room.
function runProgress(mine: Card[], isPlain = false): string {
  const finished = mine.filter(c => c.status !== 'running').length
  const failed = mine.filter(c => c.status === 'failed').length
  if (isPlain) return `${finished} of ${mine.length}${failed ? ` · ${failed} failed` : ''}`
  return `${finished}/${mine.length}${failed ? ` ✕${failed}` : ''}`
}

function clip(s: string, n: number): string {
  if (s.length <= n) return s
  let end = Math.max(1, n - 1)
  // The cut never falls inside a surrogate pair, which would leave half a character.
  const last = s.charCodeAt(end - 1)
  if (last >= 0xd800 && last <= 0xdbff) end--
  return `${s.slice(0, end)}…`
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[ch] ?? ch)
}

// ---------- what needs the person ----------

type Alert = { kind: 'failed'; card: Card } | { kind: 'task'; task: Task } | { kind: 'quiet'; card: Card }

// What needs the person, most pressing first: failed agents not yet seen, newest first, then
// failed tasks not yet seen, then quiet agents, longest silent first. A failure that ended at
// or before `seenAt` has been seen: it keeps its row, and no longer claims the band's alert.
// Pure, so a test can ask it directly.
export function needsYou(v: View, now: number, quietMs: number): Alert[] {
  const since = v.seenAt ?? 0
  const all = seen(v.cards)
  const failed = all.filter(c => c.status === 'failed' && c.endedAt > since).sort((a, b) => b.endedAt - a.endedAt)
  const failedTasks = Object.values(v.tasks).filter(t => t.status === 'failed' && t.endedAt > since).sort((a, b) => b.endedAt - a.endedAt)
  const quiet = all.filter(c => shown(c, now, quietMs) === 'quiet').sort((a, b) => a.lastSeenAt - b.lastSeenAt)
  return [
    ...failed.map(card => ({ kind: 'failed' as const, card })),
    ...failedTasks.map(task => ({ kind: 'task' as const, task })),
    ...quiet.map(card => ({ kind: 'quiet' as const, card })),
  ]
}

// ---------- how much is at work ----------

// How much is at work, for the backdrop's layer: a quarter while the main turn is, and a quarter for
// each agent at work, 1 at most. A quiet agent, and one held on work of its own or on a plan's
// approval, count for nothing. Pure, so a test can ask it directly.
function busyOf(all: Record<string, Card>, at: { isMain: boolean; now: number; quietMs: number }): number {
  const agents = seen(all).filter(c => shown(c, at.now, at.quietMs) === 'running' && !c.waiting).length
  return Math.min(1, ((at.isMain ? 1 : 0) + agents) / 4)
}

export { atCall, bare, blank, busyOf, clip, elapsed, esc, family, fmtDur, fmtTok, forest, hasHue, hue, isFinished, isKnownModel, isGoing, isStopping, KEEP, kept, keptBlock, matchesState, modelShort, own, REPORT_LINES, REPORTS_KEPT, revive, runColor, runLive, runProgress, runState, SAID_LINES, seen, shown, SORTERS, STATE_MARK, subtree, tidied, tidyCard, tidyReports, tidyRun, tidyTask, tokens, toolDetail, toolMix, whyEnded, without, workflowNameOf }
export type { Alert }
