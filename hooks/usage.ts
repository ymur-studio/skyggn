// The session's own figures: the context and the usage windows, asked, kept when one moved, and
// what the pane's foot and the band draw of them, and what the backdrop's extra labels write.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, SessionUsage } from 'claude-code'
import type { Usage, UsageExtra, UsageShown } from '../types'
import { NO_EXTRA, NO_SHOWN, NO_USAGE } from './defaults'
import type { Told } from './look'
import { heat, percentWord, windowName } from './look/kit'
import { MINUTE } from './constants'
import { inTime } from './picks'
import type { Look } from './palette'
import { cells } from './text'
import type { Cell } from './text'
import { kept } from './view'

// The session's own figures (the context, the usage windows, the last turns), tagged: it is new,
// so a value stored under no tag is never read as one. Written only when a figure moved.
const usage = atom({ plugin: 'skyggn', key: 'usage' } as const, NO_USAGE, { shape: 'usage-1' })
// What the pane and the band draw of those figures, and no more, worked out from them: the only
// one of the two a drawing reads, so a write of the figures that changes nothing drawn (a turn
// that only adds to the history, a context that moves within its whole percent) draws nothing
// again. Tagged, new like the figures.
const usageShown = atom({ plugin: 'skyggn', key: 'usageShown' } as const, NO_SHOWN, { shape: 'usage-shown-1' })
// What the backdrop's extra labels write beyond that: the window's size, its largest parts, where it
// compacts. Read by the backdrop alone, and there only while a label it draws needs one, so a change
// of them draws neither the pane nor the band. Tagged, new.
const usageExtra = atom({ plugin: 'skyggn', key: 'usageExtra' } as const, NO_EXTRA, { shape: 'usage-extra-1' })


// ---------- the session's own figures ----------

// /context's labels for what fills the window, in a word each; any other label is cut short.
const PART_NAMES: Record<string, string> = {
  'System prompt': 'system', 'System tools': 'tools', 'Memory files': 'memory', 'MCP tools': 'mcp',
  'MCP server instructions': 'mcp', 'Custom agents': 'agents', Skills: 'skills', Messages: 'messages',
}
const HISTORY_KEPT = 40
const WINDOWS_KEPT = 8
const tenth = (value: number) => Math.round(value * 10) / 10
const isFigure = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

// A share of a window in percent, to a tenth, from the tokens: never 0 for something, so a share
// under 1% always reads `<1%`.
function shareOf(tokens: number, window: number): number {
  const exact = Math.min(100, (tokens / window) * 100)
  return exact > 0 ? Math.max(0.1, tenth(exact)) : 0
}

// The figures kept, out of what the engine answered and what was kept before. With a breakdown
// the context's percent is its parts' tokens summed, over the window the breakdown measures
// against (which may be smaller than the model's), worked out once, so the number is the parts'
// true share and many small parts are not rounded away. Each part is rounded on its own, for the
// list alone, so the listed parts may add up to a tenth or two less. Without a breakdown it is the
// engine's own whole percent. A turn adds the context to the history, the last 40; a session the engine says began at another time (a `/clear`) starts the history over.
// Anything else in the answer is left out, and what is not a figure is no figure. Pure, so a test
// can ask it directly.
export function usageFrom(told: unknown, before: Usage, isTurn: boolean): Usage {
  const t = (told ?? {}) as Partial<SessionUsage>
  const live = (t.context ?? {}) as Partial<SessionUsage['context']>
  const breakdown = live.breakdown
  const measured = breakdown && isFigure(breakdown.rawMaxTokens) && breakdown.rawMaxTokens > 0 ? breakdown.rawMaxTokens : undefined
  const parts = new Map<string, number>()
  let buffer: number | undefined
  let used: number | undefined
  if (breakdown && measured !== undefined && Array.isArray(breakdown.categories)) {
    used = 0
    for (const category of breakdown.categories) {
      if (!category || !isFigure(category.tokens) || category.tokens <= 0) continue
      const percent = tenth((category.tokens / measured) * 100)
      if (category.kind === 'buffer') buffer = percent
      else if (category.kind === 'used' && category.isDeferred !== true) {
        used += category.tokens
        const name = (typeof category.name === 'string' && PART_NAMES[category.name]) || kept(category.name, 14).toLowerCase() || 'other'
        if (percent >= 0.1) parts.set(name, tenth((parts.get(name) ?? 0) + percent))
      }
    }
  }
  const whole = isFigure(live.window) && live.window > 0 ? live.window : undefined
  const context = used !== undefined ? shareOf(used, measured ?? 1) : isFigure(live.percent) ? Math.max(0, Math.min(100, live.percent)) : undefined
  const window = used !== undefined ? measured : whole
  const kinds = new Set<string>()
  const windows = (Array.isArray(t.rateLimits) ? t.rateLimits : []).flatMap(limit => {
    const kind = kept(limit?.kind, 40)
    if (!kind || kinds.has(kind) || !isFigure(limit.percentUsed) || kinds.size >= WINDOWS_KEPT) return []
    kinds.add(kind)
    const resetsAt = typeof limit.resetsAt === 'string' && limit.resetsAt.length <= 40 && Number.isFinite(Date.parse(limit.resetsAt)) ? limit.resetsAt : undefined
    return [{ kind, used: tenth(Math.max(0, Math.min(1000, limit.percentUsed))), ...(resetsAt !== undefined ? { resetsAt } : {}) }]
  })
  const startedAt = isFigure(t.startedAt) ? t.startedAt : before.startedAt
  const isAnother = isFigure(t.startedAt) && before.startedAt !== undefined && t.startedAt !== before.startedAt
  const kept40 = isAnother ? [] : before.history
  const history = isTurn && context !== undefined ? [...kept40, context].slice(-HISTORY_KEPT) : kept40
  return {
    ...(startedAt !== undefined ? { startedAt } : {}),
    ...(context !== undefined ? { context } : {}),
    ...(window !== undefined ? { window } : {}),
    parts: [...parts.entries()],
    ...(buffer !== undefined ? { buffer } : {}),
    windows,
    history,
  }
}

// What an earlier load kept, as this one reads it: anything not of the shape is nothing told.
// The same value back when it is fine, so nothing is written for it.
export function tidyUsage(held: unknown): Usage {
  const u = held as Partial<Usage> | undefined
  const isShaped = !!u && typeof u === 'object' && Array.isArray(u.parts) && Array.isArray(u.windows) && Array.isArray(u.history)
  return isShaped ? (u as Usage) : NO_USAGE
}

// The session's own figures, asked of the engine here alone: the summary, the local estimate that
// sends no request. Never `full`, which counts each part with the API.
async function askUsage($: EngineInterface): Promise<SessionUsage> {
  return await $.session.usage({ breakdown: 'summary' })
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAY_MS = 24 * 60 * MINUTE

// When a usage window resets, as a clock time or a day and never a countdown, so the clock alone
// never changes it and a line drawn yesterday is still true today: its clock time when it comes
// today or less than twelve hours from now (`01:30` seen at 22:30, so a weekday never stands
// beside `7d` for a reset three hours away, and a time already passed today never stands for
// tomorrow's), else the weekday within the six days after, else the date. In the machine's local
// time. Nothing for a reset not told, or one already past. Pure, so a test can ask it.
export function resetsWord(iso: string | undefined, at: number): string {
  const when = iso === undefined ? NaN : Date.parse(iso)
  if (!Number.isFinite(when) || when <= at) return ''
  const t = new Date(when)
  const now = new Date(at)
  const days = Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / DAY_MS)
  if (days === 0 || when - at < DAY_MS / 2) return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
  if (days <= 6) return WEEKDAYS[t.getDay()] ?? ''
  return `${MONTHS[t.getMonth()] ?? ''} ${t.getDate()}`
}

// A window's size in tokens, in the fewest letters, as the rows write a figure: `1M`, `1.5M`, `200k`.
function windowSize(tokens: number): string {
  return tokens >= 1_000_000 ? `${tenth(tokens / 1_000_000)}M` : `${Math.max(1, Math.round(tokens / 1000))}k`
}

// A share as ten cells: none for nothing, one at least for anything above it.
export function usageBar(percent: number): string {
  const lit = percent > 0 ? Math.min(10, Math.max(1, Math.round(percent / 10))) : 0
  return `${'█'.repeat(lit)}${'░'.repeat(10 - lit)}`
}

// How near a figure is to its limit, by the kit's heat: 0 well, 1 past half way (the palette's
// `near`), 2 the last quarter of the way (`alarm`).
const levelOf = (heatNow: number): 0 | 1 | 2 => (heatNow > 0.75 ? 2 : heatNow > 0.5 ? 1 : 0)

// The color a figure is drawn in at its level: its own while well. Only the look's own colors.
function levelColor(own: string, level: number, look: Look): string {
  return level >= 2 ? look.alarm : level === 1 ? look.near : own
}

// How near the context is to where it compacts, and a usage window to its end, by the kit's rule.
const contextHeat = (u: Usage) => heat(u.context, 100 - (isFigure(u.buffer) ? u.buffer : 3.3))
const windowHeat = (w: { used: number }) => heat(w.used, 100)

// What the pane and the band draw of the figures, and no more, and whether the room kept free before
// the context compacts is told (`isBufferTold`, for the look fold's offer of `compact`) and whether
// the context's parts are (`isPartsTold`, for its offer of `breakdown`: those the extra labels write,
// `partsOf`). Pure, so a test can ask it.
export function usageShownOf(u: Usage): UsageShown {
  const context = isFigure(u.context)
    ? {
        bar: usageBar(u.context),
        percent: percentWord(u.context),
        level: levelOf(contextHeat(u)),
        after: isFigure(u.window) && u.window > 0 ? `of ${windowSize(u.window)}` : '',
        ...(isFigure(u.buffer) ? { isBufferTold: true as const } : {}),
        ...(partsOf(u).length > 0 ? { isPartsTold: true as const } : {}),
      }
    : undefined
  const windows = u.windows
    .filter(w => w && typeof w.kind === 'string' && isFigure(w.used))
    .map(w => ({ kind: w.kind, bar: usageBar(w.used), percent: percentWord(w.used), level: levelOf(windowHeat(w)), ...(w.resetsAt !== undefined ? { resetsAt: w.resetsAt } : {}) }))
  return { ...(context ? { context } : {}), windows }
}

// What an earlier load kept of the drawn figures, as this one reads it: anything not of the
// shape is nothing drawn.
function tidyShown(held: unknown): UsageShown {
  const s = held as Partial<UsageShown> | undefined
  return !!s && typeof s === 'object' && Array.isArray(s.windows) ? (s as UsageShown) : NO_SHOWN
}

// One line at the pane's foot: its label, the bar, the share, and the window's size or when it resets.
export type UsageLine = { key: string; label: string; bar: string; percent: string; after: string; color: string }

// The lines the pane's foot draws from what is drawn of the figures: the context, when told, then
// each usage window told, in the engine's order. None before the first figure. `at` is the shown
// clock, for the resets' words; `look` the pane's colors. Two kinds that clean to one key are told
// apart by a count. Pure.
export function shownLines(shown: UsageShown, at: number, look: Look): UsageLine[] {
  const s = tidyShown(shown)
  const lines: (Omit<UsageLine, 'label'> & { name: string })[] = []
  if (s.context) lines.push({ key: 'use-context', name: 'context', bar: s.context.bar, percent: s.context.percent, after: s.context.after, color: levelColor(look.cool, s.context.level, look) })
  const keys = new Set(lines.map(line => line.key))
  for (const w of s.windows) {
    const resets = resetsWord(w.resetsAt, at)
    const bare = `use-${w.kind.replace(/[^\w-]/g, '_')}`
    let key = bare
    for (let n = 2; keys.has(key); n++) key = `${bare}-${n}`
    keys.add(key)
    lines.push({ key, name: windowName(w.kind), bar: w.bar, percent: w.percent, after: resets ? `resets ${resets}` : '', color: levelColor(look.warm, w.level, look) })
  }
  const width = Math.max(0, ...lines.map(line => cells(line.name)))
  return lines.map(({ name, ...line }) => ({ ...line, label: name.padEnd(width + name.length - cells(name)) }))
}

// The band's one cell of the drawn figures, `ctx 62% · 7d 3%`: dim while every figure is well, and
// in the color of the nearest limit once one comes near, in the band's look. None before the
// first figure. Pure.
export function shownCell(shown: UsageShown, look: Look): Cell | undefined {
  const s = tidyShown(shown)
  const said = [...(s.context ? [`ctx ${s.context.percent}`] : []), ...s.windows.map(w => `${windowName(w.kind)} ${w.percent}`)]
  if (said.length === 0) return undefined
  const level = Math.max(s.context?.level ?? 0, ...s.windows.map(w => w.level))
  const text = said.join(' · ')
  return level > 0 ? { text, color: levelColor(look.cool, level, look) } : { text, isDim: true }
}

// The context's parts a breakdown label can write: each named, with a share above 0.
function partsOf(u: Usage): [string, number][] {
  return (Array.isArray(u.parts) ? u.parts : []).filter((part): part is [string, number] => Array.isArray(part) && typeof part[0] === 'string' && isFigure(part[1]) && part[1] > 0)
}

// What the backdrop's extra labels write of the figures, beyond what the pane and the band draw: the
// window's size in tokens, its largest three parts by name, each a whole percent (a share under 1%
// as 0.5, which a label writes `<1%`), and the percent kept free before it compacts. Nothing of a
// figure not told. Pure, so a test can ask it.
export function usageExtraOf(u: Usage): UsageExtra {
  const whole = (share: number) => (share < 1 ? 0.5 : Math.round(share))
  const parts = partsOf(u)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, share]): [string, number] => [name, whole(share)])
  return { ...(isFigure(u.window) && u.window > 0 ? { window: u.window } : {}), parts, ...(isFigure(u.buffer) ? { buffer: u.buffer } : {}) }
}

// What the figures drawn tell that some extra labels need, keyed on what the drawing reads: a
// five-hour window, the week, a reset word for each at the shown clock `at` (a reset told and still to
// come, as `dataOfShown` writes it), the room kept free before the context compacts, the context's
// parts, and the context with its window (`after`, written only with a window above 0). With `quiet`,
// a demo on show or usage off, no figure is read: the caller hands `NO_SHOWN`, and every label then
// waits on the quiet alone. A label that needs one is offered only while it is told.
export function toldOf(shown: UsageShown, at: number, quiet?: Told['quiet']): Told {
  const s = tidyShown(shown)
  const windowOf = (kind: string) => s.windows.find(w => w && w.kind === kind)
  const resets = (kind: string) => resetsWord(windowOf(kind)?.resetsAt, at) !== ''
  const context = s.context
  return {
    five: windowOf('five_hour') !== undefined,
    week: windowOf('seven_day') !== undefined,
    fiveReset: resets('five_hour'),
    weekReset: resets('seven_day'),
    buffer: context?.isBufferTold === true,
    parts: context?.isPartsTold === true,
    context: typeof context?.after === 'string' && context.after !== '',
    ...(quiet !== undefined ? { quiet } : {}),
  }
}

// The same, straight from the figures, for the tests.
export const usageLines = (u: Usage, at: number, look: Look) => shownLines(usageShownOf(u), at, look)
export const usageCell = (u: Usage, look: Look) => shownCell(usageShownOf(u), look)

// ---------- the figures asked and kept ----------

// One ask and its writes at a time, so an answer that comes late never overwrites a newer one.
// The figures are written only when one moved, and what is drawn of them only when that changed,
// so the pane and the band are drawn again only when what they show changed. A call that fails,
// a build without it, or an ask with no answer by its bound (`inTime`), leaves what was kept, and says nothing,
// and lets the next ask go.
let usageQueue: Promise<unknown> = Promise.resolve()
function keepUsage($: EngineInterface, isTurn: boolean): Promise<void> {
  const run = usageQueue.then(async () => {
    try {
      const told = await inTime($, askUsage($))
      const before = tidyUsage(await read($, usage))
      const after = usageFrom(told, before, isTurn)
      if (JSON.stringify(after) !== JSON.stringify(before)) await update($, usage, () => after)
      await showUsage($, after)
    } catch {
      // Nothing told: what was kept stands.
    }
  })
  usageQueue = run.catch(() => {})
  return run
}

// What is drawn of the figures, written only when it changed: a write is a redraw of the pane and
// the band. Then what the backdrop's extra labels write, only when that changed: a write of it is
// a redraw of the backdrop alone, and only while it draws a label that needs it.
async function showUsage($: EngineInterface, u: Usage): Promise<void> {
  const shown = usageShownOf(u)
  const held = await read($, usageShown)
  if (JSON.stringify(shown) !== JSON.stringify(held)) await update($, usageShown, () => shown)
  const extra = usageExtraOf(u)
  const heldExtra = await read($, usageExtra)
  if (JSON.stringify(extra) !== JSON.stringify(heldExtra)) await update($, usageExtra, () => extra)
}

export { askUsage, keepUsage, showUsage }
