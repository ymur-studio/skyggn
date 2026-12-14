// The session's own figures: the context and the account's usage windows, asked with the summary
// (never `full`) at the session's start and when the engine says a figure moved, kept in one
// atom written only when a figure moved, drawn at the pane's foot and in one cell of the band from
// a second atom written only when what is drawn changed, and sent nowhere. Off with `usage` off, when nothing is asked and nothing drawn.
import { expect, test } from 'claude-code/testing'

import { bandCells, lookOf, resetsWord, shownLines, tidyUsage, usageBar, usageCell, usageFrom, usageLines, usageShownOf } from '../mod/hooks/register'
import type { Usage } from '../mod/types'
import { bandOn, command, engine, keyed, laid, paneOn, spawnReal, stable, start, stepReal } from './harness'

const SECOND = 1000
const MINUTE = 60 * SECOND
const NOW = 10_000_000
const NONE: Usage = { parts: [], windows: [], history: [] }
const grid = lookOf('grid')

// What the engine answers to `usage({ breakdown: 'summary' })`, in the shape both builds give.
const category = (name: string, tokens: number, kind = 'used', isDeferred = false) => ({ name, tokens, color: 'x', isDeferred, kind })
function told(over: { context?: object; rateLimits?: unknown[]; startedAt?: number; breakdown?: object | null } = {}) {
  const breakdown = over.breakdown === null ? undefined : {
    categories: [
      category('System prompt', 20_000), category('System tools', 100_000), category('System tools (deferred)', 120_000, 'deferred', true),
      category('Messages', 500_000), category('Autocompact buffer', 33_000, 'buffer'), category('Free space', 347_000, 'free'),
    ],
    totalTokens: 620_000, maxTokens: 1_000_000, rawMaxTokens: 1_000_000, autocompactSource: 'model-default', percentage: 62, gridRows: [], model: 'm',
    memoryFiles: [], mcpTools: [], agents: [], isAutoCompactEnabled: true, apiUsage: null, ...(over.breakdown ?? {}),
  }
  return {
    startedAt: over.startedAt ?? 1000,
    context: { tokens: 620_000, window: 1_000_000, percent: 62, ...(breakdown ? { breakdown } : {}), ...(over.context ?? {}) },
    rateLimits: over.rateLimits ?? [],
    cost: { usd: 1.5 },
  }
}

// A reset at a local wall time some days from a moment, worked out with the kit's own Date.
function localAt(from: number, days: number, hours: number, minutes: number): number {
  const d = new Date(from)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, hours, minutes).getTime()
}

// ---------- the figures kept ----------

test('with a breakdown the context is the sum of its parts over the window it measures, and the parts are kept by name', () => {
  const u = usageFrom(told(), NONE, false)
  expect(u.context).toBe(62)
  expect(u.window).toBe(1_000_000)
  expect(u.parts).toEqual([['system', 2], ['tools', 10], ['messages', 50]])
  expect(u.buffer).toBe(3.3)
  expect(u.windows).toEqual([])
  expect(u.history).toEqual([])
  expect(u.startedAt).toBe(1000)
  // The breakdown measures against the compaction window, which can be smaller than the model's.
  const smaller = usageFrom(told({ breakdown: { rawMaxTokens: 800_000 } }), NONE, false)
  expect(smaller.window).toBe(800_000)
  expect(smaller.context).toBe(77.5)
  expect(smaller.parts.reduce((sum, [, p]) => sum + p, 0)).toBe(77.5)
})

test('the context is the parts\' tokens summed, then over the window, so small parts are not rounded away', () => {
  // The engine's own summary as run on 2.1.330: 40,000 used of 1,000,000 is 4%, where the parts
  // rounded one by one add up to 3.9.
  const real = usageFrom(told({ breakdown: { rawMaxTokens: 1_000_000, categories: [
    category('System prompt', 2437), category('System tools', 10_213), category('System tools (deferred)', 12_464, 'deferred', true),
    category('Skills', 2067), category('Messages', 25_283), category('Autocompact buffer', 33_000, 'buffer'), category('Free space', 927_000, 'free'),
  ] } }), NONE, false)
  expect(real.context).toBe(4)
  expect(real.parts).toEqual([['system', 0.2], ['tools', 1], ['skills', 0.2], ['messages', 2.5]])
  // Eight parts of 90 tokens on a 200k window: 0.36%, each part under a tenth. Not 0: `<1%`.
  const small = usageFrom(told({ breakdown: { rawMaxTokens: 200_000, categories: Array.from({ length: 8 }, (_, i) => category(`MCP server ${i}`, 90)) } }), NONE, false)
  expect(small.context).toBe(0.4)
  expect(small.parts).toEqual([])
  expect(usageLines(small, NOW, grid).map(l => [l.bar, l.percent, l.after])).toEqual([['█░░░░░░░░░', '<1%', 'of 200k']])
  expect(usageCell(small, grid)?.text).toBe('ctx <1%')
  // One token of a million is still something.
  expect(usageFrom(told({ breakdown: { rawMaxTokens: 1_000_000, categories: [category('Messages', 1)] } }), NONE, false).context).toBe(0.1)
  expect(usageFrom(told({ breakdown: { rawMaxTokens: 1_000_000, categories: [] } }), NONE, false).context).toBe(0)
})

test('without a breakdown the context is the engine\'s own percent, and before the first figure there is none', () => {
  expect(usageFrom(told({ breakdown: null }), NONE, false)).toEqual({ startedAt: 1000, context: 62, window: 1_000_000, parts: [], windows: [], history: [] })
  // A fresh session: the window alone.
  expect(usageFrom({ startedAt: 5, context: { window: 200_000 }, rateLimits: [] }, NONE, false)).toEqual({ startedAt: 5, window: 200_000, parts: [], windows: [], history: [] })
})

test('every usage window told is kept, in the engine\'s order, with its reset when that is a time', () => {
  const u = usageFrom(told({ rateLimits: [
    { kind: 'seven_day', percentUsed: 3, resetsAt: '2026-12-01T09:00:00Z' },
    { kind: 'five_hour', percentUsed: 37.5 },
    { kind: 'spend_limit', percentUsed: 112, resetsAt: 'soon' },
  ] }), NONE, false)
  expect(u.windows).toEqual([
    { kind: 'seven_day', used: 3, resetsAt: '2026-12-01T09:00:00Z' },
    { kind: 'five_hour', used: 37.5 },
    { kind: 'spend_limit', used: 112 },
  ])
})

test('nonsense in an answer is no figure, and never throws', () => {
  for (const nonsense of [undefined, null, 3, 'x', {}, { context: null }, { context: { window: -1, percent: Number.NaN } }, { rateLimits: 'all' }]) {
    expect(usageFrom(nonsense, NONE, true), JSON.stringify(nonsense)).toEqual({ parts: [], windows: [], history: [] })
  }
  const odd = usageFrom({
    startedAt: 1, context: { window: 1000, breakdown: { rawMaxTokens: 1000, categories: [null, category('Messages', Number.NaN), category('\u0007Weird\nname that runs on', 100)] } },
    rateLimits: [null, { kind: 'five_hour' }, { kind: '', percentUsed: 5 }, { kind: 'five_hour', percentUsed: -4 }, { kind: 'five_hour', percentUsed: 9 }, { kind: 'x'.repeat(80), percentUsed: 5000 }],
  }, NONE, false)
  expect(odd.context).toBe(10)
  expect(odd.parts).toEqual([['weird name th…', 10]])
  // One of each kind, the first; a percent held to 0 to 1000; a kind cut short.
  expect(odd.windows.map(w => [w.kind.length, w.used])).toEqual([[9, 0], [40, 1000]])
  // What an earlier load kept is read only when it is of the shape.
  expect(tidyUsage(undefined)).toEqual(NONE)
  expect(tidyUsage({ parts: [], windows: 'x', history: [] })).toEqual(NONE)
  const fine: Usage = { context: 4, parts: [], windows: [], history: [4] }
  expect(tidyUsage(fine)).toBe(fine)
})

test('a turn adds the context to the history, the last 40, kept across a compaction and emptied by a new session', () => {
  let u = NONE
  for (let i = 1; i <= 45; i++) u = usageFrom(told({ breakdown: null, context: { percent: i } }), u, true)
  expect(u.history).toHaveLength(40)
  expect(u.history[0]).toBe(6)
  expect(u.history.at(-1)).toBe(45)
  // A measure that is not a turn adds nothing.
  expect(usageFrom(told({ breakdown: null, context: { percent: 50 } }), u, false).history.at(-1)).toBe(45)
  // A compaction: no figure until the next reply, and the history stays.
  const compacted = usageFrom({ startedAt: 1000, context: { window: 1_000_000 }, rateLimits: [] }, u, true)
  expect(compacted.context).toBeUndefined()
  expect(compacted.history).toEqual(u.history)
  // A `/clear`: the engine says the session began now, and the history starts over.
  expect(usageFrom(told({ breakdown: null, startedAt: 9999 }), u, true).history).toEqual([62])
})

// ---------- the words ----------

test('a reset is a clock time today, a weekday within the week, else a date, and never a countdown', () => {
  const at = localAt(NOW * 100, 0, 9, 0)
  const today = localAt(at, 0, 14, 30)
  expect(resetsWord(new Date(today).toISOString(), at)).toBe('14:30')
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  for (const ahead of [2, 3, 6]) {
    const t = localAt(at, ahead, 2, 5)
    expect(resetsWord(new Date(t).toISOString(), at), `${ahead} days`).toBe(days[new Date(t).getDay()])
  }
  // A week on is the same weekday as today, so it is the date.
  const week = localAt(at, 7, 8, 0)
  expect(resetsWord(new Date(week).toISOString(), at)).toBe(`${months[new Date(week).getMonth()]} ${new Date(week).getDate()}`)
  // Past, or not a time: nothing.
  expect(resetsWord(new Date(at - MINUTE).toISOString(), at)).toBe('')
  expect(resetsWord('soon', at)).toBe('')
  expect(resetsWord(undefined, at)).toBe('')
})

test('a reset reads as its clock time when it comes today or less than twelve hours from now, past midnight too; else the day', () => {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const word = (t: number, at: number) => resetsWord(new Date(t).toISOString(), at)
  const dayOf = (t: number) => days[new Date(t).getDay()]
  const dateOf = (t: number) => `${months[new Date(t).getMonth()]} ${new Date(t).getDate()}`
  const HALF = 12 * 60 * MINUTE
  // A five-hour window three hours out, after midnight: the time, not tomorrow's weekday.
  const late = localAt(NOW * 100, 0, 22, 30)
  expect(word(localAt(late, 1, 1, 30), late)).toBe('01:30')
  // Tomorrow, each side of twelve hours, from 21:00: a minute under is the clock, twelve hours on is the day.
  const eve = localAt(NOW * 100, 0, 21, 0)
  expect(word(eve + HALF - MINUTE, eve)).toBe('08:59')
  expect(word(eve + HALF - 1, eve)).toBe('08:59')
  expect(word(eve + HALF, eve)).toBe(dayOf(eve + HALF))
  expect(word(eve + HALF + MINUTE, eve)).toBe(dayOf(eve + HALF))
  // Today, however far off: 23:00 seen at 01:00 is twenty-two hours away and still today's clock.
  const small = localAt(NOW * 100, 0, 1, 0)
  expect(word(localAt(small, 0, 23, 0), small)).toBe('23:00')
  expect(word(localAt(small, 0, 23, 59), small)).toBe('23:59')
  expect(word(localAt(small, 1, 0, 0), small)).toBe(dayOf(localAt(small, 1, 0, 0)))
  // Tomorrow at a time the clock has passed today, or reads now, is the day: never a time that looks gone.
  const at = localAt(NOW * 100, 0, 9, 0)
  for (const [h, m] of [[8, 59], [9, 0], [9, 1]] as const) expect(word(localAt(at, 1, h, m), at), `${h}:${m}`).toBe(dayOf(localAt(at, 1, h, m)))
  expect(word(at + 2 * HALF - 1, at)).toBe(dayOf(at + 2 * HALF - 1))
  // The nearest side of now: a millisecond on is the clock, now itself is nothing.
  expect(word(at + 1, at)).toBe('09:00')
  expect(word(at, at)).toBe('')
  // The six days' boundary, each side: the last minute of the sixth day is a weekday, the seventh day a date.
  expect(word(localAt(at, 6, 23, 59), at)).toBe(dayOf(localAt(at, 6, 23, 59)))
  expect(word(localAt(at, 7, 0, 0), at)).toBe(dateOf(localAt(at, 7, 0, 0)))
  // Never a countdown: no `in`, no hours or minutes left.
  for (const t of [at + MINUTE, at + 5 * 60 * MINUTE, at + 11 * 60 * MINUTE]) expect(word(t, at)).toMatch(/^\d\d:\d\d$/)
})

test('a share is ten cells, one at least for anything, and under 1% it reads <1%', () => {
  expect(usageBar(0)).toBe('░░░░░░░░░░')
  expect(usageBar(0.4)).toBe('█░░░░░░░░░')
  expect(usageBar(62)).toBe('██████░░░░')
  expect(usageBar(100)).toBe('██████████')
  expect(usageBar(140)).toBe('██████████')
  const lines = usageLines({ context: 0.4, window: 200_000, parts: [], windows: [{ kind: 'seven_day', used: 0.3 }], history: [] }, NOW, grid)
  expect(lines.map(l => [l.label, l.bar, l.percent, l.after])).toEqual([
    ['context', '█░░░░░░░░░', '<1%', 'of 200k'],
    ['7d     ', '█░░░░░░░░░', '<1%', ''],
  ])
  expect(usageCell({ context: 0.4, parts: [], windows: [{ kind: 'five_hour', used: 0 }], history: [] }, grid)?.text).toBe('ctx <1% · 5h 0%')
})

test('the foot has a line for the context and one for each window told, none for one not told, and nothing before the first figure', () => {
  expect(usageLines(NONE, NOW, grid)).toEqual([])
  expect(usageCell(NONE, grid)).toBeUndefined()
  const at = localAt(NOW * 100, 0, 9, 0)
  const u: Usage = { context: 62.4, window: 1_000_000, parts: [], windows: [{ kind: 'seven_day', used: 3, resetsAt: new Date(localAt(at, 0, 17, 45)).toISOString() }], history: [] }
  expect(usageLines(u, at, grid).map(l => [l.key, `${l.label} ${l.bar} ${l.percent} ${l.after}`.trimEnd()])).toEqual([
    ['use-context', 'context ██████░░░░ 62% of 1M'],
    ['use-seven_day', '7d      █░░░░░░░░░ 3% resets 17:45'],
  ])
  // Windows alone, with no context told: their lines alone, labels as wide as theirs.
  const windows: Usage = { parts: [], windows: [{ kind: 'five_hour', used: 37 }, { kind: 'seven_day', used: 18 }], history: [] }
  expect(usageLines(windows, at, grid).map(l => `${l.label} ${l.percent}`)).toEqual(['5h 37%', '7d 18%'])
  expect(usageCell(windows, grid)?.text).toBe('5h 37% · 7d 18%')
  expect(usageCell(u, grid)?.text).toBe('ctx 62% · 7d 3%')
})

test('two kinds that clean to one key keep a key each', () => {
  const lines = shownLines(usageShownOf({ parts: [], windows: [{ kind: 'a b', used: 1 }, { kind: 'a_b', used: 2 }, { kind: 'a.b', used: 3 }], history: [] }), NOW, grid)
  expect(lines.map(l => l.key)).toEqual(['use-a_b', 'use-a_b-2', 'use-a_b-3'])
})

test('what is drawn changes only with what the pane and the band show, not with the history or a tenth', () => {
  const u: Usage = { startedAt: 5, context: 62.1, window: 1_000_000, parts: [['messages', 60]], buffer: 3.3, windows: [{ kind: 'seven_day', used: 3.2, resetsAt: '2031-01-01T00:00:00Z' }], history: [1, 2, 3] }
  const shown = usageShownOf(u)
  expect(shown).toEqual({ context: { bar: '██████░░░░', percent: '62%', level: 0, after: 'of 1M', isBufferTold: true, isPartsTold: true }, windows: [{ kind: 'seven_day', bar: '█░░░░░░░░░', percent: '3%', level: 0, resetsAt: '2031-01-01T00:00:00Z' }] })
  expect(usageShownOf({ ...u, context: 62.3, history: [...u.history, 62.3], parts: [['messages', 61]], startedAt: 6 })).toEqual(shown)
  // The room kept free moving at a level that stays is not drawn, so it changes nothing.
  expect(usageShownOf({ ...u, buffer: 10 })).toEqual(shown)
  // A bar that turns, a level that turns, a window's size: each is drawn, so each changes it.
  expect(usageShownOf({ ...u, context: 65 })).not.toEqual(shown)
  expect(usageShownOf({ ...u, context: 85 })).not.toEqual(shown)
  expect(usageShownOf({ ...u, window: 200_000 })).not.toEqual(shown)
  // Whether the room kept free is told at all decides whether the look fold offers compact, and whether a part is,
  // breakdown, so each changes it too; a part of no share is none.
  expect(usageShownOf({ ...u, buffer: undefined })).toEqual({ ...shown, context: { bar: '██████░░░░', percent: '62%', level: 0, after: 'of 1M', isPartsTold: true } })
  expect(usageShownOf({ ...u, parts: [] })).toEqual({ ...shown, context: { bar: '██████░░░░', percent: '62%', level: 0, after: 'of 1M', isBufferTold: true } })
  expect(usageShownOf({ ...u, parts: [['messages', 0]] })).toEqual(usageShownOf({ ...u, parts: [] }))
})

test('a figure keeps its own color while well, turns near past half way to its alarm, and alarm at the limit', () => {
  const lineColor = (u: Usage) => usageLines(u, NOW, grid).map(l => l.color)
  expect(lineColor({ context: 50, parts: [], windows: [{ kind: 'seven_day', used: 50 }], history: [] })).toEqual([grid.cool, grid.warm])
  // The context's limit is where it compacts: 100 less the buffer.
  expect(lineColor({ context: 85, buffer: 3.3, parts: [], windows: [{ kind: 'five_hour', used: 85 }], history: [] })).toEqual([grid.near, grid.near])
  expect(lineColor({ context: 92, buffer: 3.3, parts: [], windows: [{ kind: 'five_hour', used: 97 }], history: [] })).toEqual([grid.alarm, grid.alarm])
  // The band's cell is dim while every figure is well, then the nearest limit's color.
  expect(usageCell({ context: 50, parts: [], windows: [], history: [] }, grid)).toEqual({ text: 'ctx 50%', isDim: true })
  expect(usageCell({ context: 10, parts: [], windows: [{ kind: 'five_hour', used: 97 }], history: [] }, grid)).toEqual({ text: 'ctx 10% · 5h 97%', color: grid.alarm })
})

test('the band draws the figures as one cell, and without it the band is as it was', () => {
  const v = { cards: {}, runs: {}, tasks: {}, open: [], deep: [], stateFilter: 'all', modelFilter: 'all', sortBy: 'started', confirming: '', composing: '' }
  const at = { now: NOW, quietMs: 3 * MINUTE, isDemo: false, realHidden: 0, look: grid, usage: { text: 'ctx 62% · 7d 3%', isDim: true } }
  const wide = bandCells(v, at, 200)
  expect([...wide.lead, ...wide.cells].map(c => c.text)).toEqual(['◈', 'skyggn', 'ctx 62% · 7d 3%'])
  // Without the cell the band is as it was.
  const bare = bandCells(v, { ...at, usage: undefined }, 200)
  expect([...bare.lead, ...bare.cells].map(c => c.text)).toEqual(['◈', 'skyggn'])
})

// ---------- in the mod ----------

// The engine's figures, and every ask the mod makes and every write of the figures.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function figures(on: any, answer: () => unknown) {
  const seen = { asks: [] as unknown[], writes: 0, shownWrites: 0 }
  on('session.usage', (_: any, e: any) => {
    seen.asks.push(e)
    return { value: answer() }
  })
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  on('state.set', (_: any, e: any, next: any) => {
    if (e.key === 'usage') seen.writes++
    if (e.key === 'usageShown') seen.shownWrites++
    return next(e)
  })
  return seen
}

const measure = ($: any, changed: string[], now: ReturnType<typeof told>) => $.session.measure({ context: now.context, rateLimits: now.rateLimits, cost: now.cost, changed })

// The foot's figure lines as the terminal lays them out.
async function footLines(ui: any): Promise<string[]> {
  const out: string[] = []
  for (const key of ['use-context', 'use-five_hour', 'use-seven_day']) {
    const line = keyed(await ui.drawn(), key)
    if (line) out.push(laid(line))
  }
  return out
}

test('the figures are asked at the start with the summary, never full, and the foot and the band draw them', async ($, on) => {
  engine(on)
  let now = told({ rateLimits: [{ kind: 'seven_day', percentUsed: 3 }] })
  const seen = figures(on, () => now)
  await start($)
  expect(seen.asks).toEqual([{ breakdown: 'summary' }])
  expect(seen.writes).toBe(1)
  await spawnReal($, 'a1')
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await footLines(pane)).toEqual(['context ██████░░░░ 62% of 1M', '7d      █░░░░░░░░░ 3%'])
  // Just above the look fold's line, which is just above the foot.
  const drawn = (await pane.drawn()) as { children: { props: { key?: string } }[] }
  const keys = drawn.children.map(child => child.props?.key)
  expect(keys.indexOf('use-seven_day') + 1).toBe(keys.indexOf('look-head'))
  expect(keys.indexOf('look-head') + 1).toBe(keys.indexOf('foot'))
  const band = await $.ui.mount(bandOn('terminal'))
  expect(laid(keyed(await band.drawn(), 'skyggn-band'))).toContain('· ctx 62% · 7d 3%')
  now = told({ rateLimits: [] })
  await measure($, ['rateLimits'], now)
  // A window no longer told has no line.
  expect(await footLines(pane)).toEqual(['context ██████░░░░ 62% of 1M'])
  expect(seen.asks.every(ask => (ask as { breakdown?: string }).breakdown === 'summary')).toBe(true)
})

test('a measure asks again only when the context or a usage window moved, and writes only when a figure did', async ($, on) => {
  engine(on)
  let now = told({ breakdown: null })
  const seen = figures(on, () => now)
  await start($)
  expect(seen.asks).toHaveLength(1)
  expect(seen.writes).toBe(1)
  // The cost alone asks nothing.
  await measure($, ['cost'], now)
  expect(seen.asks).toHaveLength(1)
  // A usage window that moved, with the same figures told: asked, and nothing written.
  await measure($, ['rateLimits'], now)
  expect(seen.asks).toHaveLength(2)
  expect(seen.writes).toBe(1)
  // A turn: the context goes into the history, so a figure moved.
  await measure($, ['context', 'cost'], now)
  expect(seen.asks).toHaveLength(3)
  expect(seen.writes).toBe(2)
  now = told({ breakdown: null, context: { percent: 64 } })
  await measure($, ['context'], now)
  expect(seen.writes).toBe(3)
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await footLines(pane)).toEqual(['context ██████░░░░ 64% of 1M'])
})

test('a figure that did not move draws nothing again', async ($, on) => {
  engine(on)
  const now = told({ breakdown: null, rateLimits: [{ kind: 'five_hour', percentUsed: 12 }] })
  const seen = figures(on, () => now)
  let draws = 0
  on('ui.invalidate', (_: any, e: any, next: any) => {
    draws++
    return next(e)
  })
  await start($)
  const before = { draws, writes: seen.writes }
  for (let i = 0; i < 5; i++) await measure($, ['rateLimits'], now)
  expect({ draws, writes: seen.writes }).toEqual(before)
  expect(seen.asks).toHaveLength(6)
})

test('a reset that comes within twelve hours draws nothing again by itself; the next draw tells its clock time', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  // The reset must fall on another day, or it reads as a clock time from the start: from before
  // noon the clock goes on to one o'clock first, so twelve hours on is past midnight.
  const HALF = 12 * 60 * MINUTE
  const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()
  if (sameDay(clock.now(), clock.now() + HALF + MINUTE)) await clock.advance(localAt(clock.now(), 0, 13, 0) - clock.now())
  const reset = clock.now() + HALF + 30 * SECOND
  expect(sameDay(clock.now(), reset)).toBe(false)
  const now = told({ breakdown: null, rateLimits: [{ kind: 'five_hour', percentUsed: 12, resetsAt: new Date(reset).toISOString() }] })
  figures(on, () => now)
  // A draw is told by the engine (`ui.invalidate`) and seen as a read of the look fold's presses,
  // which every draw of the pane and the band makes first: both are counted.
  let draws = 0
  on('ui.invalidate', (_: any, e: any, next: any) => {
    draws++
    return next(e)
  })
  on('state.get', (_: any, e: any, next: any) => {
    if (e.key === 'chosen') draws++
    return next(e)
  })
  await start($)
  await spawnReal($, 'a1')
  await stepReal($, 'a1')
  await $.turn.complete({ turnId: 't-a1', agentId: 'a1', answer: '', durationMs: 1, isAborted: false, reason: 'answer' })
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(reset).getDay()]
  const clockWord = `${String(new Date(reset).getHours()).padStart(2, '0')}:${String(new Date(reset).getMinutes()).padStart(2, '0')}`
  const pane = await $.ui.mount(paneOn('terminal'))
  expect((await footLines(pane)).at(-1)).toMatch(new RegExp(`resets ${day}$`))
  await clock.settle()
  draws = 0
  await clock.advance(MINUTE)
  expect(draws).toBe(0)
  // The line still standing is still true; the next draw, for an event, tells the clock time.
  expect((await footLines(pane)).at(-1)).toMatch(new RegExp(`resets ${day}$`))
  await spawnReal($, 'a2')
  expect((await footLines(pane)).at(-1)).toMatch(new RegExp(`resets ${clockWord}$`))
})

// Every draw of the pane and the band reads the look fold's presses first (`drawnLook`), so the
// reads of `chosen` count the draws.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function counted($: any, on: any, first: ReturnType<typeof told>) {
  engine(on)
  let now = first
  const seen = figures(on, () => now)
  const drawn = { draws: 0 }
  on('state.get', (_: any, e: any, next: any) => {
    if (e.key === 'chosen') drawn.draws++
    return next(e)
  })
  await start($)
  await spawnReal($, 'a1')
  const pane = await $.ui.mount(paneOn('terminal'))
  const band = await $.ui.mount(bandOn('terminal'))
  await pane.drawn()
  await band.drawn()
  const tree = async () => JSON.stringify([await pane.drawn(), await band.drawn()])
  return { seen, drawn, pane, band, tree, set: (next: ReturnType<typeof told>) => { now = next } }
}

test('a turn with the same figures adds to the history and draws nothing again', async ($, on) => {
  const { seen, drawn, tree } = await counted($, on, told({ breakdown: null, rateLimits: [{ kind: 'seven_day', percentUsed: 3 }] }))
  const before = { draws: drawn.draws, shown: seen.shownWrites, writes: seen.writes, tree: await tree() }
  for (let i = 0; i < 3; i++) await measure($, ['context', 'cost'], told({ breakdown: null, rateLimits: [{ kind: 'seven_day', percentUsed: 3 }] }))
  // The history grew: three writes of the figures, none of what is drawn, no draw.
  expect(seen.writes - before.writes).toBe(3)
  expect(seen.shownWrites - before.shown).toBe(0)
  expect(await tree()).toBe(before.tree)
  expect(drawn.draws - before.draws).toBe(0)
})

test('a context that moves within its whole percent draws nothing again; one that moves past it does', async ($, on) => {
  const { drawn, set, tree } = await counted($, on, told({ breakdown: null, context: { percent: 62.1 } }))
  const before = { draws: drawn.draws, tree: await tree() }
  const same = told({ breakdown: null, context: { percent: 62.3 } })
  set(same)
  await measure($, ['rateLimits'], same)
  expect(await tree()).toBe(before.tree)
  expect(drawn.draws - before.draws).toBe(0)
  // The control: a figure drawn otherwise is drawn again, at once.
  const moved = told({ breakdown: null, context: { percent: 70 } })
  set(moved)
  const at = drawn.draws
  await measure($, ['rateLimits'], moved)
  expect(await tree()).not.toBe(before.tree)
  expect(drawn.draws > at).toBe(true)
})

test('with usage off nothing is asked or read, even when a figure moves, and nothing is drawn', { options: { usage: false } }, async ($, on) => {
  engine(on)
  const now = told({ rateLimits: [{ kind: 'seven_day', percentUsed: 3 }] })
  const seen = figures(on, () => now)
  let reads = 0
  on('state.get', (_: any, e: any, next: any) => {
    if (e.key === 'usage' || e.key === 'usageShown') reads++
    return next(e)
  })
  await start($)
  await start($)
  await measure($, ['context', 'rateLimits'], now)
  expect(seen.asks).toEqual([])
  expect(seen.writes).toBe(0)
  expect(reads).toBe(0)
  await spawnReal($, 'a1')
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await footLines(pane)).toEqual([])
  const band = await $.ui.mount(bandOn('terminal'))
  expect(laid(keyed(await band.drawn(), 'skyggn-band'))).not.toContain('ctx')
})

// The pane and the band of a session with an agent, on both surfaces, drawn with the press
// handles taken out.
async function drawings($: any): Promise<string[]> {
  const out: string[] = []
  for (const surface of ['terminal', 'desktop'] as const) {
    await start($, surface)
    if (surface === 'terminal') {
      await spawnReal($, 'a1')
      await stepReal($, 'a1')
    }
    const pane = await $.ui.mount(paneOn(surface))
    const band = await $.ui.mount(bandOn(surface))
    out.push(JSON.stringify(stable(await pane.drawn())), JSON.stringify(stable(keyed(await band.drawn(), 'skyggn-band'))))
    await pane.unmount()
    await band.unmount()
  }
  return out
}

let untold: string[] = []
test('with usage on and the call failing (no figure told), the pane and the band are drawn', async ($, on) => {
  engine(on)
  untold = await drawings($)
  expect(untold).toHaveLength(4)
  expect(untold.join('')).not.toContain('use-')
  expect(untold.join('')).not.toContain('ctx')
})

test('with no figure told the pane and the band are exactly what they are with usage off', { options: { usage: false } }, async ($, on) => {
  engine(on)
  const off = await drawings($)
  expect(untold).toHaveLength(4)
  expect(off).toEqual(untold)
})

test('a demo shows no figures: it draws the same every time', async ($, on) => {
  engine(on)
  figures(on, () => told({ rateLimits: [{ kind: 'seven_day', percentUsed: 3 }] }))
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await footLines(pane)).toEqual([])
  const band = await $.ui.mount(bandOn('terminal'))
  expect(laid(keyed(await band.drawn(), 'skyggn-band'))).not.toContain('ctx')
  await command($, 'skyggn-demo', 'off')
  expect(await footLines(pane)).toEqual(['context ██████░░░░ 62% of 1M', '7d      █░░░░░░░░░ 3%'])
})

test('on Desktop the lines are drawn in the palette\'s colors, the label and the reset dim', { options: { palette: 'lit' } }, async ($, on) => {
  engine(on)
  figures(on, () => told({ breakdown: null, rateLimits: [{ kind: 'five_hour', percentUsed: 97 }] }))
  await start($, 'desktop')
  const pane = await $.ui.mount(paneOn('desktop'))
  const lit = lookOf('lit')
  const ctx = keyed(await pane.drawn(), 'use-context') as { children: { props: Record<string, unknown> }[] }
  expect(ctx.children.filter(Boolean).map(c => c.props.color ?? (c.props.dimColor ? 'dim' : ''))).toEqual(['dim', lit.cool, lit.cool, 'dim'])
  const five = keyed(await pane.drawn(), 'use-five_hour') as { children: { props: Record<string, unknown> }[] }
  expect(five.children.filter(Boolean).map(c => c.props.color ?? (c.props.dimColor ? 'dim' : ''))).toEqual(['dim', lit.alarm, lit.alarm])
})

test('a reload keeps the figures and the history, and asks once more', async ($, on) => {
  engine(on)
  const now = told({ breakdown: null })
  const seen = figures(on, () => now)
  await start($)
  await measure($, ['context'], now)
  await measure($, ['context'], told({ breakdown: null, context: { percent: 70 } }))
  await start($)
  expect(seen.asks).toHaveLength(4)
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await footLines(pane)).toEqual(['context ██████░░░░ 62% of 1M'])
})

test('no figure goes in a record skyggn sends', { options: { otlpEndpoint: 'http://127.0.0.1:4318' }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  const now = told({ breakdown: null, context: { tokens: 777_777, window: 1_234_567, percent: 63 }, rateLimits: [{ kind: 'five_hour', percentUsed: 37.3, resetsAt: '2031-07-04T11:22:33Z' }, { kind: 'seven_day', percentUsed: 18.6 }] })
  figures(on, () => now)
  const bodies: string[] = []
  on('session.id', () => ({ value: 'sess-1' }))
  on('session.root', () => ({ value: '/home/someone/harbor' }))
  on('http.fetch', (_: any, e: any) => {
    bodies.push(String(e.init?.body ?? ''))
    return { value: { status: 200, ok: true, headers: {}, text: '' } }
  })
  await start($)
  await spawnReal($, 'a1')
  await stepReal($, 'a1')
  await measure($, ['context', 'rateLimits'], now)
  for (let i = 0; i < 70; i++) await clock.advance(SECOND)
  expect(bodies.length > 0).toBe(true)
  const all = bodies.join('\n')
  // The figures were kept, and drawn: they are in the session.
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(laid(keyed(await pane.drawn(), 'use-context'))).toBe('context ██████░░░░ 63% of 1.2M')
  for (const figure of ['37.3', '18.6', '2031-07-04', 'five_hour', 'seven_day', 'rateLimits', '777777', '1234567', '1.2M', '63%', 'ctx ']) expect(all.includes(figure), figure).toBe(false)
})


test('a figures ask that never answers is given up at its bound: the start goes on, and so does a measure', async ($, on) => {
  const { clock } = engine(on)
  const asks: unknown[] = []
  on('session.usage', (_: any, e: any) => {
    asks.push(e)
    return new Promise(() => {})
  })
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  let isStarted = false
  void start($).then(() => {
    isStarted = true
  })
  await clock.settle()
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  expect([isStarted, asks.length]).toEqual([true, 1])
  let isMeasured = false
  void measure($, ['context'], told()).then(() => {
    isMeasured = true
  })
  await clock.settle()
  expect([isMeasured, asks.length]).toEqual([false, 2])
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  expect(isMeasured).toBe(true)
})
