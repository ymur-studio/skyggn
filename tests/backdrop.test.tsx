// The backdrop on every build: the look fold's presses kept for each thread in the store and read back at a start, the
// default for new threads made, read and forgotten there, and the Backdrop drawn from what is in force and the figures
// the foot shows. No theme is faked here, so no test judges
// what a set answered or the fold's menu where a set is tried: those are in backdrop-set.test.tsx (2.1.330 and later)
// and backdrop-older.test.tsx (older builds). Every claim that something was not asked or not stored is made after the
// same test showed it can be.
import { expect, test } from 'claude-code/testing'

import { colorsOf, copiesOfWord, dataOfShown, placeOfWord, shownTime, tidyChosen, tidyPicks } from '../mod/hooks/register'
import { toldOf, usageExtraOf, usageFrom, usageShownOf } from '../mod/hooks/usage'
import { drawIdea, IDEAS } from '../mod/hooks/look'
import type { Idea, Told as Telling } from '../mod/hooks/look'
import { EXTRA_REASONS, EXTRAS, extrasOffered } from '../mod/hooks/palette'
import { extrasNote } from '../mod/hooks/legend'
import type { Extra } from '../mod/hooks/palette'
import { PLACES } from '../mod/hooks/look/place'
import type { Copies, Data, Place } from '../mod/hooks/look/kit'
import { LOOK_FOLD, stepById } from '../mod/hooks/scenarios'
import type { UsageShown } from '../mod/types'
import { askedIds, backdropProps, bandOn, command, drive, engine, extrasNoteSays, keyed, laid, paneOn, QUIET_SAID, start, store } from './harness'

const KEY = 'look-picks-1'
const DEFAULT = 'look-default-1'
const NOW = 10_000_000
const fold = { do: 'open', id: LOOK_FOLD } as const
const LONG = { timeoutMs: 30_000 }

// Every write of the thread's presses, and of the figures the foot shows, in order.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function writes(on: any) {
  const seen = { chosen: [] as unknown[], shown: [] as UsageShown[] }
  on('state.set', (_: any, e: any, next: any) => {
    if (e.key === 'chosen') seen.chosen.push(e.value)
    if (e.key === 'usageShown') seen.shown.push(e.value && typeof e.value === 'object' && 'shape' in e.value ? e.value.value : e.value)
    return next(e)
  })
  return seen
}

// The engine's figures: the context's whole percent and a week's window, as the engine answers them.
const told = (context: number, week?: number) => ({
  startedAt: 1000,
  context: { tokens: context * 10_000, window: 1_000_000, percent: context },
  rateLimits: week === undefined ? [] : [{ kind: 'seven_day', percentUsed: week, resetsAt: '2031-01-06T09:00:00Z' }],
  cost: { usd: 1 },
})
type Told = ReturnType<typeof told>

// The figures the engine answers, as `now()` says at each ask.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function figures(on: any, now: () => Told) {
  on('session.usage', () => ({ value: now() }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
}
const measure = ($: any, now: Told) => $.session.measure({ context: now.context, rateLimits: now.rateLimits, cost: now.cost, changed: ['context', 'rateLimits'] })

// The Svg source a Backdrop draws, or undefined when the mod passes it on.
async function drawn($: any, scene: string, at: { plugin?: string; surface?: string; requestId?: string } = {}): Promise<string | undefined> {
  const ui = await $.ui.mount({ plugin: 'skyggn', surface: at.surface ?? 'desktop', component: 'Backdrop', requestId: at.requestId ?? 'backdrop', props: backdropProps(scene, at.plugin) })
  const svg = await ui.find({ type: 'Svg' })
  await ui.unmount()
  return svg?.props.source
}

// The pane on Desktop with the look fold open.
async function foldOpen($: any) {
  const pane = await $.ui.mount(paneOn('desktop'))
  await drive($, pane, fold)
  return pane
}

const last = <T,>(list: T[]): T | undefined => list[list.length - 1]

// ---------- the store at a start ----------

test('a new thread with an empty store asks no id and stores nothing at its start', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  const seen = store(on, { [KEY]: [['U1', { band: true }]] })
  const ids = askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  // Reached: a list held, so the id was asked; another's entry, so nothing was written.
  expect(seen.gets).toEqual([DEFAULT, KEY])
  expect(ids.asks).toBe(1)
  expect(w.chosen).toEqual([])
  seen.held[KEY] = []
  await start($, 'desktop')
  expect(seen.gets).toEqual([DEFAULT, KEY, DEFAULT, KEY])
  expect(ids.asks).toBe(1)
  expect(seen.sets).toEqual([])
})

test('a resume starts from this thread\'s stored picks', async ($, on) => {
  engine(on)
  store(on, { [KEY]: [['U1', { pane: false }], ['T1', { band: true, palette: 'ember' }]] })
  const ids = askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  expect(w.chosen).toEqual([{ band: true, palette: 'ember' }])
  expect(ids.asks).toBe(1)
})

test('a store holding two entries for this thread starts from the last, the newest', async ($, on) => {
  engine(on)
  store(on, { [KEY]: [['T1', { band: true }], ['U1', { pane: false }], ['T1', { palette: 'ember' }]] })
  askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  expect(w.chosen).toEqual([{ palette: 'ember' }])
})

test('an id longer than 128 characters is dropped from the list; one of 128 is kept', async ($, on) => {
  engine(on)
  const long = 'U'.repeat(129)
  const edge = 'V'.repeat(128)
  expect(tidyPicks([[long, { band: true }], [edge, { band: true }], ['U1', { pane: false }]])).toEqual([[edge, { band: true }], ['U1', { pane: false }]])
  // At a press, the dropped entry is not written back; the others are.
  const seen = store(on, { [KEY]: [[long, { band: true }], [edge, { pane: false }]] })
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await drive($, pane, { do: 'palette', value: 'lit' })
  expect(last(seen.sets)).toEqual([[edge, { pane: false }], ['T1', { palette: 'lit' }]])
})

test('another thread\'s entry is never read as this one\'s', async ($, on) => {
  engine(on)
  const seen = store(on, { [KEY]: [['U1', { band: true }]] })
  const ids = askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  expect(seen.gets).toEqual([DEFAULT, KEY])
  expect(ids.asks).toBe(1)
  expect(w.chosen).toEqual([])
  // The band is drawn as the option says: off.
  const band = await $.ui.mount(bandOn('desktop'))
  expect(await band.find({ type: 'Svg' })).toBe(undefined)
})

test('a reload keeps the press it holds, reads no list, and reads the default again', async ($, on) => {
  engine(on)
  const seen = store(on, { [KEY]: [['T1', { band: true }]] })
  const ids = askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  expect([seen.gets, ids.asks, w.chosen.length]).toEqual([[DEFAULT, KEY], 1, 1])
  // A default made in another thread since: the reload reads it, and the press here still wins.
  seen.held[DEFAULT] = { band: false, palette: 'lit' }
  await start($, 'desktop')
  expect([seen.gets.slice(2), ids.asks, w.chosen.length]).toEqual([[DEFAULT], 1, 1])
  const pane = await foldOpen($)
  expect(laid(keyed(await pane.drawn(), 'look-band'))).toBe('    prompt picture  on · off')
  expect((keyed(await pane.drawn(), 'look-band-on') as { props: Record<string, unknown> }).props.dimColor).toBe(undefined)
  expect(laid(keyed(await pane.drawn(), 'look-colors'))).toBe('    pane colors: lit ▾')
})

// ---------- the store at a press ----------

test('a press of prompt picture, pane picture or pane colors keeps this thread\'s entry, last, and leaves every other', LONG, async ($, on) => {
  engine(on)
  const others = [['U1', { band: true }], ['U2', { palette: 'lit', backdrop: 'aurora' }]]
  const seen = store(on, { [KEY]: others })
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  const presses = [
    [{ do: 'switch', what: 'band', on: true }, { band: true }],
    [{ do: 'switch', what: 'pane', on: false }, { band: true, pane: false }],
    [{ do: 'palette', value: 'mono' }, { band: true, pane: false, palette: 'mono' }],
  ] as const
  let gets = seen.gets.length
  for (const [act, mine] of presses) {
    await drive($, pane, act)
    expect(seen.gets.length).toBe(gets + 1)
    gets = seen.gets.length
    expect(last(seen.sets)).toEqual([...others, ['T1', mine]])
  }
  expect(seen.sets.length).toBe(3)
  // Another thread's entry written between two presses is read again at the next.
  seen.held[KEY] = [...others, ['T1', { band: true, pane: false, palette: 'mono' }], ['U3', { pane: true }]]
  await drive($, pane, { do: 'palette', value: 'lit' })
  expect(last(seen.sets)).toEqual([...others, ['U3', { pane: true }], ['T1', { band: true, pane: false, palette: 'lit' }]])
})

// A store whose get throws, and whose set notes what reached it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function broken(on: any) {
  const seen = { gets: 0, sets: 0 }
  on('store.get', () => {
    seen.gets++
    throw new Error('the store is unreadable')
  })
  on('store.set', () => {
    seen.sets++
    return { value: undefined }
  })
  return seen
}

test('a store that throws leaves the thread at the options and throws nothing, at a start and at a press', LONG, async ($, on) => {
  const { world } = engine(on)
  const seen = broken(on)
  askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  // The default's get and the list's.
  expect(seen.gets).toBe(2)
  expect(w.chosen).toEqual([])
  // The commands are in: /skyggn opens the pane.
  await command($, 'skyggn')
  expect(world.opens.length).toBe(1)
  const pane = await foldOpen($)
  await drive($, pane, { do: 'switch', what: 'band', on: true })
  expect(seen.gets).toBe(3)
  expect(last(w.chosen)).toEqual({ band: true })
})

const NONSENSE: [string, unknown][] = [
  ['an object', {}],
  ['a word', 'x'],
  ['a number', 7],
  ['entries of no shape', [[1, {}], ['', {}], ['T1', 'x']]],
  ['picks of no shape', [['T1', { band: 'yes', palette: 'nope', backdrop: 'frost', copies: 4 }]]],
]
for (const [what, held] of NONSENSE) {
  test(`a store that holds ${what} leaves the thread at the options and throws nothing`, LONG, async ($, on) => {
    const { world } = engine(on)
    const seen = store(on, { [KEY]: held })
    askedIds(on)
    const w = writes(on)
    await start($, 'desktop')
    expect(seen.gets).toEqual([DEFAULT, KEY])
    expect(w.chosen).toEqual([])
    await command($, 'skyggn')
    expect(world.opens.length).toBe(1)
  })
}

test('the store keeps the newest 200 threads', LONG, async ($, on) => {
  engine(on)
  const held = Array.from({ length: 200 }, (_, i) => [`U${i}`, { band: i % 2 === 0 }])
  const seen = store(on, { [KEY]: held })
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await drive($, pane, { do: 'switch', what: 'pane', on: false })
  const list = last(seen.sets) as [string, unknown][]
  expect(list.length).toBe(200)
  expect(list[0]).toEqual(['U1', { band: false }])
  expect(list[199]).toEqual(['T1', { pane: false }])
  const many = Array.from({ length: 205 }, (_, i) => [`U${i}`, {}])
  const tidy = tidyPicks(many)
  expect(tidy.length).toBe(200)
  expect(tidy[0]?.[0]).toBe('U5')
  expect(tidy[199]?.[0]).toBe('U204')
})

test('nothing of usage is stored', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  let now = told(30, 20)
  figures(on, () => now)
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  now = told(70, 40)
  await measure($, now)
  // Reached: the figures are in the drawing.
  const source = await drawn($, 'rivers')
  expect(source?.includes('70%')).toBe(true)
  const pane = await foldOpen($)
  await drive($, pane, { do: 'palette', value: 'lit' })
  await drive($, pane, { do: 'switch', what: 'band', on: true })
  expect(seen.sets.length).toBe(2)
  const SHAPES: Record<string, (v: unknown) => boolean> = {
    band: v => typeof v === 'boolean', pane: v => typeof v === 'boolean', palette: v => typeof v === 'string',
    backdrop: v => typeof v === 'string', labels: v => typeof v === 'string', copies: v => v === 'auto' || typeof v === 'number',
  }
  for (const [, picks] of seen.held[KEY] as [string, Record<string, unknown>][]) {
    for (const [key, value] of Object.entries(picks)) expect(SHAPES[key]?.(value), key).toBe(true)
  }
  expect(JSON.stringify(seen.held).includes('%')).toBe(false)
})

// ---------- the drawing ----------

// The figures shown, from the last write of them.
const shownNow = (w: { shown: UsageShown[] }): UsageShown => last(w.shown) ?? { windows: [] }
const WORDS: Record<Place, string> = { own: 'in the picture', foot: 'by the prompt', top: 'at the top', split: 'top and prompt' }
const CASES: [Place, Copies][] = [...PLACES.map((place): [Place, Copies] => [place, 'auto']), ['own', 1], ['own', 2], ['own', 3]]

for (const idea of IDEAS) {
  for (const [place, copies] of CASES) {
    test(`each idea drawn at each place and copies is the drawing of what the foot shows (2.1.330's kit checks its content, 2.1.318's only its length): ${idea} ${place} ${copies}`, { ...LONG, options: { backdrop: idea, backdropLabels: WORDS[place], backdropCopies: String(copies) } }, async ($, on) => {
      engine(on)
      figures(on, () => told(47, 63))
      const w = writes(on)
      await start($, 'desktop')
      expect(shownNow(w).windows.length).toBe(1)
      const source = await drawn($, idea)
      expect(source === drawIdea(idea, dataOfShown(shownNow(w), shownTime(NOW)), { place, copies }), `${idea} at ${place} with ${copies} is not the drawing of what the foot shows`).toBe(true)
    })
  }
}

test('each idea drawn at each place and copies is the drawing of what the foot shows: a stored entry wins over the option', { options: { backdrop: 'aurora', backdropLabels: 'at the top', backdropCopies: '3' } }, async ($, on) => {
  engine(on)
  figures(on, () => told(47, 63))
  store(on, { [KEY]: [['T1', { backdrop: 'eitr', labels: 'foot', copies: 1 }]] })
  askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  const source = await drawn($, 'eitr')
  expect(source === drawIdea('eitr', dataOfShown(shownNow(w), shownTime(NOW)), { place: 'foot', copies: 1 }), 'the stored picks are not the drawing').toBe(true)
  expect(await drawn($, 'aurora')).toBe(undefined)
})

test('only skyggn\'s scene that is picked is drawn, on Desktop: the rest is passed on', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // Reached: the picked scene is drawn.
  expect((await drawn($, 'rivers'))?.startsWith('<svg')).toBe(true)
  for (const idea of ['aurora', 'plumb', 'eitr', 'frost']) expect(await drawn($, idea), idea).toBe(undefined)
  expect(await drawn($, 'rivers', { plugin: 'other', requestId: 'other' })).toBe(undefined)
  expect(await drawn($, 'rivers', { surface: 'terminal' })).toBe(undefined)
  expect(await drawn($, 'rivers', { surface: 'mobile' })).toBe(undefined)
})

test('with the option off and no press nothing is drawn (the drawn case follows in the same test)', async ($, on) => {
  engine(on)
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  for (const idea of IDEAS) expect(await drawn($, idea), idea).toBe(undefined)
  seen.held[KEY] = [['T1', { backdrop: 'rivers' }]]
  await start($, 'desktop')
  expect((await drawn($, 'rivers'))?.startsWith('<svg')).toBe(true)
})

test('dataOfShown keeps every figure within 0 to 100 and always hands a list of windows', () => {
  const at = Date.parse('2031-01-01T12:00:00Z')
  const figure = (percent: string) => ({ bar: '', percent, level: 0 as const })
  expect(dataOfShown({ context: { ...figure('<1%'), after: '' }, windows: [] }, at)).toEqual({ context: 0.5, parts: [], windows: [], agents: [], workflows: 0, history: [] })
  expect(dataOfShown({ context: { ...figure('47%'), after: 'of 1M' }, windows: [] }, at).context).toBe(47)
  expect(dataOfShown({ windows: [] }, at)).toEqual({ parts: [], windows: [], agents: [], workflows: 0, history: [] })
  const windows = dataOfShown({ windows: [
    { ...figure('140%'), kind: 'spend_limit' },
    { ...figure(''), kind: 'five_hour' },
    { ...figure('12%'), kind: 'a_kind_to_come', resetsAt: '2031-01-03T09:00:00Z' },
    { ...figure('3%'), kind: 'seven_day' },
  ] }, at).windows
  expect(windows.map(w => [w.kind, w.used])).toEqual([['spend_limit', 100], ['a_kind_to_come', 12], ['seven_day', 3]])
  expect(windows[1]?.resetsWord?.startsWith('resets ')).toBe(true)
  expect('resetsWord' in (windows[2] ?? {})).toBe(false)
  for (const odd of [undefined, 'x', 7, {}]) expect(dataOfShown({ windows: odd } as unknown as UsageShown, at).windows).toEqual([])
  for (const word of ['%', '12345%', '-3%', '4.5%', 'abc', 12]) expect(dataOfShown({ context: { ...figure(word as string), after: '' }, windows: [] }, at).context, String(word)).toBe(undefined)
})

test('a demo on show draws the quiet ground', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  let now = told(30)
  figures(on, () => now)
  await start($, 'desktop')
  now = told(70)
  await measure($, now)
  // Reached: the told figure is drawn.
  expect((await drawn($, 'rivers'))?.includes('70%')).toBe(true)
  await command($, 'skyggn-demo', 'mixed')
  const quiet = drawIdea('rivers', dataOfShown({ windows: [] }, NOW), { place: 'own', copies: 'auto' })
  const source = await drawn($, 'rivers')
  expect(source === quiet, 'a demo draws more than the quiet ground').toBe(true)
  expect(source?.includes('70%')).toBe(false)
})

// ---------- the figures the extra labels write ----------

// The engine's figures with a breakdown, as `session.usage` answers them: the context's parts in tokens of a window of
// 1M (`messages`, `tools`, `memory` and `skills` as the mod names them), the room kept free at its top, and the windows.
const parted = (parts: { messages: number; tools: number; memory: number; skills: number }, buffer = 100_000, rateLimits: unknown[] = [{ kind: 'seven_day', percentUsed: 60, resetsAt: '2031-01-06T09:00:00Z' }]) => {
  const category = (name: string, tokens: number, kind = 'used') => ({ name, tokens, color: 'x', isDeferred: false, kind })
  const used = parts.messages + parts.tools + parts.memory + parts.skills
  const categories = [category('Messages', parts.messages), category('System tools', parts.tools), category('Memory files', parts.memory), category('Skills', parts.skills), category('Autocompact buffer', buffer, 'buffer'), category('Free space', 1_000_000 - used - buffer, 'free')]
  const breakdown = { categories, totalTokens: used, maxTokens: 1_000_000, rawMaxTokens: 1_000_000, autocompactSource: 'model-default', percentage: used / 10_000, gridRows: [], model: 'm', memoryFiles: [], mcpTools: [], agents: [], isAutoCompactEnabled: true, apiUsage: null }
  return { startedAt: 1000, context: { tokens: used, window: 1_000_000, percent: used / 10_000, breakdown }, rateLimits, cost: { usd: 1 } }
}
// 27% of 1M: messages 12%, tools 8%, memory 4%, skills 3%; 10% kept free, so it compacts at 90%.
const PARTS = { messages: 120_000, tools: 80_000, memory: 40_000, skills: 30_000 }
// The same 27% in other parts: the foot and the band draw the same.
const MOVED = { messages: 110_000, tools: 90_000, memory: 40_000, skills: 30_000 }
/** The words of every `<text>` in a drawing's dark half, its tspans joined. */
const textsOf = (svg: string | undefined) => {
  const dark = (svg ?? '').split('<svg class="sk-mode-light"')[0] ?? ''
  return [...dark.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map(found => (found[1] ?? '').replace(/<[^>]*>/g, ''))
}

// The draws of the pane and the band, and those of the Backdrop, counted by what each reads: every draw of the pane or
// the band reads the cards, every draw of the Backdrop the look fold's presses (`chosen`) and not the cards, and a
// turn's own hooks read neither. Then every write of the extra labels' figures.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function draws(on: any) {
  const seen = { cards: 0, chosen: 0, extra: [] as unknown[] }
  on('state.get', (_: any, e: any, next: any) => {
    if (e.key === 'cards') seen.cards++
    if (e.key === 'chosen') seen.chosen++
    return next(e)
  })
  on('state.set', (_: any, e: any, next: any) => {
    if (e.key === 'usageExtra') seen.extra.push(e.value && typeof e.value === 'object' && 'shape' in e.value ? e.value.value : e.value)
    return next(e)
  })
  return seen
}

// A thread on Desktop with the pane, the band and the Backdrop drawn, its picks stored, its figures as `now()` says.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function drawnWith($: any, on: any, picks: Record<string, unknown>, first: ReturnType<typeof parted>) {
  engine(on)
  let now = first
  figures(on, () => now as unknown as Told)
  store(on, { [KEY]: [['T1', picks]] })
  askedIds(on)
  const seen = draws(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneOn('desktop'))
  const band = await $.ui.mount(bandOn('desktop'))
  const backdrop = await $.ui.mount({ plugin: 'skyggn', surface: 'desktop', component: 'Backdrop', requestId: 'backdrop', props: backdropProps(String(picks.backdrop)) })
  const settle = async () => {
    await pane.drawn()
    await band.drawn()
    await backdrop.drawn()
  }
  await settle()
  const source = async () => (await backdrop.find({ type: 'Svg' }))?.props.source as string | undefined
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const turn = async (next: ReturnType<typeof parted>) => {
    now = next
    await measure($, next as unknown as Told)
    await settle()
  }
  return { seen, source, turn, settle, pane, band, backdrop }
}

test('the extra labels\' figures are written at a start and at a turn only when one moved; a move of the parts alone draws neither the pane nor the band again', { options: { backdrop: 'rivers' } }, async ($, on) => {
  const { seen, turn } = await drawnWith($, on, { backdrop: 'plumb', extras: ['reset', 'tokens', 'breakdown', 'compact'] }, parted(PARTS))
  // The start wrote them once, as the figures say: the window, the largest three parts by whole percent, the buffer.
  expect(seen.extra).toEqual([{ window: 1_000_000, parts: [['messages', 12], ['tools', 8], ['memory', 4]], buffer: 10 }])
  // Reached: the pane and the band were drawn, and read the cards.
  expect(seen.cards > 0).toBe(true)
  const before = seen.cards
  // A turn with the same figures writes nothing.
  await turn(parted(PARTS))
  expect(seen.extra.length).toBe(1)
  // Reached: a turn whose parts moved writes them again, and the Backdrop draws them.
  await turn(parted(MOVED))
  expect(seen.extra.length).toBe(2)
  expect(seen.extra[1]).toEqual({ window: 1_000_000, parts: [['messages', 11], ['tools', 9], ['memory', 4]], buffer: 10 })
  // Neither the pane nor the band drew again for it: what they draw did not change.
  expect(seen.cards).toBe(before)
})

const REDRAWS: [string, Record<string, unknown>, boolean][] = [
  ['plumb with breakdown in the picture', { backdrop: 'plumb', extras: ['reset', 'breakdown'] }, true],
  ['rivers with tokens at the top', { backdrop: 'rivers', labels: 'top', extras: ['tokens'] }, true],
  ['eitr with compact at top and prompt', { backdrop: 'eitr', labels: 'split', extras: ['compact'] }, true],
  ['rivers with the reset and 5h at the top', { backdrop: 'rivers', labels: 'top', extras: ['reset', 'five'] }, false],
  ['plumb with tokens by the prompt, which has no room for it', { backdrop: 'plumb', labels: 'foot', extras: ['reset', 'tokens'] }, false],
  ['aurora with every extra label in the picture, which carries the reset alone', { backdrop: 'aurora', extras: ['reset', 'five', 'tokens', 'breakdown', 'compact'] }, false],
  ['rivers with nothing ticked', { backdrop: 'rivers' }, false],
]
for (const [what, picks, redraws] of REDRAWS) {
  test(`the Backdrop draws again for a move of the parts only while tokens, breakdown or compact is ticked and its labels carry it there: ${what}`, async ($, on) => {
    const { seen, source, turn } = await drawnWith($, on, picks, parted(PARTS))
    const before = { cards: seen.cards, chosen: seen.chosen, source: await source() }
    // The tokens and the compaction point stay; the parts move, which is what breakdown writes.
    await turn(parted(MOVED))
    expect(seen.extra.length).toBe(2)
    expect(seen.cards).toBe(before.cards)
    expect(`${what}: ${seen.chosen > before.chosen}`).toBe(`${what}: ${redraws}`)
    if (!redraws) expect(await source(), what).toBe(before.source)
  })
}

test('a reload draws the extra labels from its first draw, from the figures an earlier load kept, before any is asked again', async ($, on) => {
  engine(on)
  // An earlier load kept the figures; this one is told nothing new at its start.
  const kept = { startedAt: 1000, context: 27, window: 1_000_000, parts: [['messages', 12], ['tools', 8], ['memory', 4], ['skills', 3]], buffer: 10, windows: [], history: [] }
  on('state.get', { plugin: 'skyggn', key: 'usage' }, () => ({ value: { value: { shape: 'usage-1', value: kept }, version: 1 } }))
  on('session.usage', () => {
    throw new Error('not told')
  })
  store(on, { [KEY]: [['T1', { backdrop: 'plumb', extras: ['reset', 'tokens', 'breakdown', 'compact'] }]] })
  askedIds(on)
  await start($, 'desktop')
  const lines = textsOf(await drawn($, 'plumb'))
  for (const line of ['270k of 1M', 'messages 12%', 'tools 8%', 'memory 4%', 'compacts at 90%']) expect(lines, line).toContain(line)
})

test('the extra labels write the figures measured: the tokens as 270k of 1M, the largest three parts by whole percent, the compaction point from the room kept free', async ($, on) => {
  const { source } = await drawnWith($, on, { backdrop: 'plumb', extras: ['reset', 'tokens', 'breakdown', 'compact'] }, parted(PARTS))
  const lines = textsOf(await source())
  for (const line of ['270k of 1M', 'messages 12%', 'tools 8%', 'memory 4%', 'compacts at 90%']) expect(lines, line).toContain(line)
  expect(lines.some(line => line.includes('skills'))).toBe(false)
  expect(lines.some(line => line.includes('compacts at 97%'))).toBe(false)
})

test('at the top the five-hour window and the week\'s reset come from what the foot shows', async ($, on) => {
  const five = [{ kind: 'five_hour', percentUsed: 40, resetsAt: '2031-01-01T14:30:00Z' }, { kind: 'seven_day', percentUsed: 60, resetsAt: '2031-01-06T09:00:00Z' }]
  const { source } = await drawnWith($, on, { backdrop: 'rivers', labels: 'top', extras: ['reset', 'five'] }, parted(PARTS, 100_000, five))
  const said = textsOf(await source())
  expect(said).toContain('40% 5h')
  expect(said.some(line => line.startsWith('resets '))).toBe(true)
  expect(said.some(line => line.includes('compacts at') || line.includes('of 1M'))).toBe(false)
})

test('the extra labels\' figures as the Backdrop is handed them: each a figure or left out, a share under 1% as 0.5, the largest three alone', () => {
  const shown: UsageShown = { context: { bar: '', percent: '27%', level: 0, after: 'of 1M' }, windows: [] }
  expect(dataOfShown(shown, NOW, { window: 1_000_000, parts: [['messages', 12], ['tools', 8]], buffer: 10 })).toEqual({ context: 27, window: 1_000_000, parts: [['messages', 12], ['tools', 8]], buffer: 10, windows: [], agents: [], workflows: 0, history: [] })
  expect(dataOfShown(shown, NOW)).toEqual({ context: 27, parts: [], windows: [], agents: [], workflows: 0, history: [] })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const junk: any = { window: Number.NaN, parts: [['messages', Number.POSITIVE_INFINITY], [3, 4], 'tools', ['memory', 4]], buffer: 'ten' }
  expect(dataOfShown(shown, NOW, junk)).toEqual({ context: 27, parts: [['memory', 4]], windows: [], agents: [], workflows: 0, history: [] })
  expect(usageExtraOf({ context: 27, window: 1_000_000, parts: [['skills', 0.4], ['messages', 12.6], ['tools', 8.2], ['memory', 4.5]], buffer: 10, windows: [], history: [] })).toEqual({ window: 1_000_000, parts: [['messages', 13], ['tools', 8], ['memory', 5]], buffer: 10 })
  expect(usageExtraOf({ parts: [['skills', 0.4]], windows: [], history: [] })).toEqual({ parts: [['skills', 0.5]] })
})

test('the extra labels write a part under 1% as <1%, one of 0.7% as one of 0.3%; the tokens of a 200k window as 54k of 200k; and where it compacts from the room kept free, 16.5% at 84%', () => {
  const extra = usageExtraOf({ context: 27, window: 200_000, parts: [['messages', 12.6], ['skills', 0.7], ['memory', 0.3]], buffer: 16.5, windows: [], history: [] })
  expect(extra.parts).toEqual([['messages', 13], ['skills', 0.5], ['memory', 0.5]])
  const shown: UsageShown = { context: { bar: '', percent: '27%', level: 0, after: 'of 200k' }, windows: [] }
  const lines = textsOf(drawIdea('aurora', dataOfShown(shown, NOW, extra), { place: 'top', copies: 1, details: ['breakdown', 'tokens', 'compact'] }))
  for (const line of ['messages 13%', 'skills &lt;1%', 'memory &lt;1%', '54k of 200k', 'compacts at 84%']) expect(lines, line).toContain(line)
  expect(lines.some(line => line.startsWith('skills 1%') || line.startsWith('memory 0%'))).toBe(false)
})

// The figures as the engine answers them with auto-compact off: a breakdown with no room kept free.
const noRoom = () => {
  const answer = parted(PARTS)
  const breakdown = { ...answer.context.breakdown, isAutoCompactEnabled: false, categories: answer.context.breakdown.categories.filter(category => category.kind !== 'buffer') }
  return { ...answer, context: { ...answer.context, breakdown } }
}

test('with no room told kept free (auto-compact off, or no breakdown) the figures say so, compact writes no point it was not told, and the heat keeps its own', () => {
  const NONE = { parts: [], windows: [], history: [] }
  const withRoom = usageFrom(parted(PARTS), NONE, false)
  const without = usageFrom(noRoom(), NONE, false)
  const bare = usageFrom({ startedAt: 1000, context: { tokens: 270_000, window: 1_000_000, percent: 27 }, rateLimits: [] }, NONE, false)
  expect([withRoom, without, bare].map(u => u.buffer)).toEqual([10, undefined, undefined])
  expect([withRoom, without, bare].map(u => toldOf(usageShownOf(u), NOW).buffer)).toEqual([true, false, false])
  expect(usageShownOf(withRoom).context?.isBufferTold).toBe(true)
  expect(usageShownOf(without).context && 'isBufferTold' in usageShownOf(without).context!).toBe(false)
  for (const u of [without, bare]) {
    const data = dataOfShown(usageShownOf(u), NOW, usageExtraOf(u))
    for (const [idea, place] of [['plumb', 'own'], ['aurora', 'top'], ['eitr', 'split']] as const) {
      const lines = textsOf(drawIdea(idea, data, { place, copies: 'auto', details: ['reset', 'tokens', 'compact'] }))
      // Reached: the tokens beside it are written.
      expect(`${idea} ${place}: ${lines.includes('270k of 1M')}`).toBe(`${idea} ${place}: true`)
      expect(`${idea} ${place}: ${lines.filter(line => line.startsWith('compacts at')).join()}`).toBe(`${idea} ${place}: `)
    }
  }
  const roomed = dataOfShown(usageShownOf(withRoom), NOW, usageExtraOf(withRoom))
  expect(textsOf(drawIdea('plumb', roomed, { place: 'own', copies: 'auto', details: ['compact'] }))).toContain('compacts at 90%')
})

// Each way the engine can answer what some extra labels need: a five-hour window or not, the week or not, each window
// with its own reset time to come, none, or one already past; and the context: none; a percent with a window of 0; a
// window with no breakdown; a breakdown with the room kept free and no part; one with parts and no room; one with both.
// The two windows' reset times go together at every context, and apart (one to come, none or past while the other is
// another of the three) with both windows told and the whole context. Read as the mod reads them, from the answer to
// `Told` and to what a drawing is handed, so a tell keyed on another figure than the drawing's fails here.
type Context = 'none' | 'bare' | 'window' | 'room' | 'parts' | 'all'
type Resets = 'told' | 'none' | 'past'
type Way = { five: boolean; week: boolean; fiveResets: Resets; weekResets: Resets; context: Context }
const CONTEXTS: Context[] = ['none', 'bare', 'window', 'room', 'parts', 'all']
const RESETS: Resets[] = ['told', 'none', 'past']
const TOLD_WAYS: Way[] = [
  ...[false, true].flatMap(five => [false, true].flatMap(week => RESETS.flatMap(resets => CONTEXTS.map(context => ({ five, week, fiveResets: resets, weekResets: resets, context }))))),
  ...RESETS.flatMap(fiveResets => RESETS.filter(weekResets => weekResets !== fiveResets).map(weekResets => ({ five: true, week: true, fiveResets, weekResets, context: 'all' as const }))),
]
const ALL_TOLD: Way = { five: true, week: true, fiveResets: 'told', weekResets: 'told', context: 'all' }
const NONE_USED = { messages: 0, tools: 0, memory: 0, skills: 0 }
function answerOf(way: Way) {
  const at = (resets: Resets, iso: string) => (resets === 'told' ? { resetsAt: iso } : resets === 'past' ? { resetsAt: '1970-01-01T01:00:00Z' } : {})
  const rateLimits = [...(way.five ? [{ kind: 'five_hour', percentUsed: 40, ...at(way.fiveResets, '2031-01-01T14:30:00Z') }] : []), ...(way.week ? [{ kind: 'seven_day', percentUsed: 60, ...at(way.weekResets, '2031-01-06T09:00:00Z') }] : [])]
  if (way.context === 'none') return { startedAt: 1000, rateLimits, cost: { usd: 1 } }
  if (way.context === 'bare' || way.context === 'window') return { startedAt: 1000, context: { tokens: 270_000, window: way.context === 'bare' ? 0 : 1_000_000, percent: 27 }, rateLimits, cost: { usd: 1 } }
  const answer = parted(way.context === 'room' ? NONE_USED : PARTS, 100_000, rateLimits)
  if (way.context !== 'parts') return answer
  return { ...answer, context: { ...answer.context, breakdown: { ...answer.context.breakdown, categories: answer.context.breakdown.categories.filter(category => category.kind !== 'buffer') } } }
}
const usageOf = (way: Way) => usageFrom(answerOf(way), { parts: [], windows: [], history: [] }, false)
const toldBy = (way: Way): Telling => toldOf(usageShownOf(usageOf(way)), NOW)
const dataBy = (way: Way): Data => {
  const u = usageOf(way)
  return dataOfShown(usageShownOf(u), NOW, usageExtraOf(u))
}
// The words of each extra label as a drawing writes them: every reset word, the week's and the five-hour window's.
const SAYS: Record<Extra, (line: string) => boolean> = {
  reset: line => /(^|· )resets \S/.test(line),
  five: line => /(^| )5h( |$)/.test(line),
  tokens: line => / of 1M$/.test(line),
  breakdown: line => /^(messages|tools|memory|skills) \d+%$/.test(line),
  compact: line => line.startsWith('compacts at'),
}
// The ticks the drawings are judged at: every word; every word but 5h (eitr's picture writes 5h's reset beside it);
// and every word but 5h and the reset, where a word offered unticked is judged by a press of it too.
const NO_FIVE_NOR_RESET: Extra[] = EXTRAS.filter(word => word !== 'five' && word !== 'reset')
const TICKS: Extra[][] = [[...EXTRAS], EXTRAS.filter(word => word !== 'five'), NO_FIVE_NOR_RESET]

// The extra labels a drawing writes, by idea, place, way the session tells and words ticked; kept as drawn.
const WRITTEN = new Map<string, Extra[]>()
function writtenAt(idea: Idea, place: Place, way: Way, ticks: readonly Extra[]): Extra[] {
  const key = `${idea} ${place} ${JSON.stringify(way)} ${ticks.join()}`
  const known = WRITTEN.get(key)
  if (known) return known
  const lines = textsOf(drawIdea(idea, dataBy(way), { place, copies: 'auto', details: ticks }))
  const written = EXTRAS.filter(word => lines.some(SAYS[word]))
  WRITTEN.set(key, written)
  return written
}
// A way with one tell more, as the engine answers it: the room and the parts come in a breakdown, which brings the
// window; the window alone brings no breakdown; the week comes with its reset time; each window's reset time to come is
// its own tell, `fiveResets` and `weekResets`.
const TELLS = ['five', 'buffer', 'parts', 'context', 'week', 'fiveResets', 'weekResets'] as const
type Tell = (typeof TELLS)[number]
const isTold = (way: Way, tell: Tell) =>
  tell === 'five' ? way.five : tell === 'week' ? way.week : tell === 'fiveResets' ? way.fiveResets === 'told' : tell === 'weekResets' ? way.weekResets === 'told' : tell === 'buffer' ? ['room', 'all'].includes(way.context) : tell === 'parts' ? ['parts', 'all'].includes(way.context) : !['none', 'bare'].includes(way.context)
function withTell(way: Way, tell: Tell): Way {
  if (tell === 'five') return { ...way, five: true }
  if (tell === 'week') return { ...way, week: true, weekResets: 'told' }
  if (tell === 'fiveResets') return { ...way, fiveResets: 'told' }
  if (tell === 'weekResets') return { ...way, weekResets: 'told' }
  if (tell === 'context') return { ...way, context: 'window' }
  const has = { buffer: isTold(way, 'buffer') || tell === 'buffer', parts: isTold(way, 'parts') || tell === 'parts' }
  return { ...way, context: has.buffer && has.parts ? 'all' : has.buffer ? 'room' : 'parts' }
}
// The tells one more brings with it: a breakdown brings the window; the week its reset time.
const BRINGS: Partial<Record<Tell, Tell[]>> = { buffer: ['context'], parts: ['context'], week: ['weekResets'] }
// Why a word the place does not draw is not drawn, read from the drawings alone, with the word ticked: the reset,
// written at this place once 5h is ticked too (`beside`); written at no place, and at the top once one tell more is
// told, the least that does (`five`, `buffer`, `parts`, `context`; the week or a window's reset time, which for the
// reset is `reset`, and the week for any other word `week`); or not written at this place with everything told and
// written at the top (`top`); or written at this place once the week (`week`, or for the reset `reset`) or a window's
// reset time (`reset`) is told too.
function whyNot(idea: Idea, place: Place, way: Way, ticked: readonly Extra[], word: Extra): string {
  const ticks = EXTRAS.filter(each => each === word || ticked.includes(each))
  if (word === 'reset' && !ticks.includes('five') && writtenAt(idea, place, way, EXTRAS.filter(each => each === 'five' || ticks.includes(each))).includes('reset')) return 'beside'
  const reasonOf = (tell: Tell) => (tell === 'fiveResets' || tell === 'weekResets' || (tell === 'week' && word === 'reset') ? 'reset' : tell)
  // The least tells of `tells` that, told, write the word at `at`, each as its reason, once.
  const least = (tells: readonly Tell[], at: Place) => {
    const writes = tells.filter(tell => !isTold(way, tell) && writtenAt(idea, at, withTell(way, tell), ticks).includes(word))
    return [...new Set(writes.filter(tell => !(BRINGS[tell] ?? []).some(other => writes.includes(other))).map(reasonOf))]
  }
  if (PLACES.every(at => !writtenAt(idea, at, way, ticks).includes(word))) return least(TELLS, 'top').join('+') || 'none'
  const reasons = [...(!writtenAt(idea, place, ALL_TOLD, ticks).includes(word) && writtenAt(idea, 'top', way, ticks).includes(word) ? ['top'] : []), ...least(['week', 'fiveResets', 'weekResets'], place)]
  return reasons.join('+') || 'none'
}

test('the look fold offers exactly the extra labels the drawing then writes, the reset too, and its note names each other word once, in the sentence of why it is not drawn there, every idea and place, each way the engine answers the figures with the two windows\' reset times together or apart, and with every word ticked, all but 5h, or all but 5h and the reset, each word offered unticked written once pressed', { timeoutMs: 240_000 }, () => {
  const faults: string[] = []
  for (const way of TOLD_WAYS) {
    const told = toldBy(way)
    for (const ticks of TICKS) {
      const said = `five ${way.five} week ${way.week} resets ${way.fiveResets}/${way.weekResets} context ${way.context} ticks ${ticks.join()}`
      for (const idea of IDEAS) {
        for (const place of PLACES) {
          const at = `${said}, ${idea} ${place}`
          const { offered, apart } = extrasOffered(idea, place, told, ticks)
          const written = writtenAt(idea, place, way, ticks)
          if (written.join() !== offered.filter(word => ticks.includes(word)).join()) faults.push(`${at}: offers [${offered.join()}], writes [${written.join()}]`)
          // A word offered unticked is one a press writes: the drawing with it ticked too writes it.
          for (const word of offered.filter(each => !ticks.includes(each))) {
            const pressed = writtenAt(idea, place, way, EXTRAS.filter(each => each === word || ticks.includes(each)))
            if (!pressed.includes(word)) faults.push(`${at}: offers ${word} unticked, and with it ticked writes [${pressed.join()}]`)
          }
          // Each word not drawn here is under one reason, the one the drawings give (read once a word); a word drawn here under none.
          const notDrawn = EXTRAS.filter(word => !offered.includes(word))
          const why = new Map(notDrawn.map(word => [word, whyNot(idea, place, way, ticks, word)]))
          for (const word of EXTRAS) {
            const under = EXTRA_REASONS.filter(reason => apart[reason].includes(word))
            const want = why.get(word) ?? ''
            if (under.join('+') !== want) faults.push(`${at}: ${word} under [${under.join()}], the drawings say [${want}]`)
          }
          // The note, as a person reads it: a sentence for each reason with words, each naming exactly those, in order.
          const note = extrasNote(apart, told.quiet)
          const says = extrasNoteSays(note)
          const wantSays = EXTRA_REASONS.filter(reason => notDrawn.some(word => why.get(word) === reason))
            .map(reason => ({ reason, words: notDrawn.filter(word => why.get(word) === reason) }))
          if (JSON.stringify(says) !== JSON.stringify(wantSays)) faults.push(`${at}: the note "${note}" says ${JSON.stringify(says)}`)
          if (says.some(sentence => sentence.words.some(word => offered.some(each => each === word)))) faults.push(`${at}: the note names a word drawn here`)
          if (notDrawn.some(word => says.filter(sentence => sentence.words.includes(word)).length !== 1)) faults.push(`${at}: a word not drawn here is not named once`)
          if ((note === '') !== (offered.length === EXTRAS.length)) faults.push(`${at}: the note "${note}" with [${offered.join()}] drawn`)
        }
      }
    }
  }
  // A count and the first few: every row at fault would be a report too long to come back.
  expect(faults.length === 0 ? [] : [`${faults.length} faults`, ...faults.slice(0, 10)]).toEqual([])
  // Reached: every reason is given somewhere but the quiet one, which the next test holds.
  const given = new Set(TOLD_WAYS.flatMap(way => TICKS.flatMap(ticks => IDEAS.flatMap(idea => PLACES.flatMap(place => EXTRA_REASONS.filter(reason => extrasOffered(idea, place, toldBy(way), ticks).apart[reason].length > 0))))))
  expect(EXTRA_REASONS.filter(reason => !given.has(reason))).toEqual(['quiet'])
  // Reached: eitr's own reset beside its 5h with the two unticked, where a press of the reset alone writes nothing.
  expect(TOLD_WAYS.some(way => extrasOffered('eitr', 'own', toldBy(way), NO_FIVE_NOR_RESET).apart.beside.includes('reset'))).toBe(true)
  // Reached: the five-hour window's reset time to come while the week is told with none, or with one past.
  expect((['none', 'past'] as const).map(weekResets => TOLD_WAYS.some(way => way.five && way.week && way.fiveResets === 'told' && way.weekResets === weekResets))).toEqual([true, true])
})

// The ticks a press is judged from: every word, every word but one, every word but 5h and the reset, and none.
const PRESS_TICKS: Extra[][] = [[...EXTRAS], ...EXTRAS.map(word => EXTRAS.filter(each => each !== word)), NO_FIVE_NOR_RESET, []]

test('the look fold offers a word unticked only where a press of it then writes it, and of the words ticked offers exactly those the drawing writes, with every word ticked, each word unticked alone, 5h and the reset unticked, and none ticked, every idea and place, each way the engine answers the figures', { timeoutMs: 240_000 }, () => {
  const faults: string[] = []
  for (const way of TOLD_WAYS) {
    const told = toldBy(way)
    for (const ticks of PRESS_TICKS) {
      for (const idea of IDEAS) {
        for (const place of PLACES) {
          const at = `five ${way.five} week ${way.week} resets ${way.fiveResets}/${way.weekResets} context ${way.context} ticks ${ticks.join()}, ${idea} ${place}`
          const { offered } = extrasOffered(idea, place, told, ticks)
          const written = writtenAt(idea, place, way, ticks)
          if (written.join() !== offered.filter(word => ticks.includes(word)).join()) faults.push(`${at}: offers [${offered.join()}], writes [${written.join()}]`)
          for (const word of offered.filter(each => !ticks.includes(each))) {
            const pressed = writtenAt(idea, place, way, EXTRAS.filter(each => each === word || ticks.includes(each)))
            if (!pressed.includes(word)) faults.push(`${at}: offers ${word} unticked, and with it ticked writes [${pressed.join()}]`)
          }
        }
      }
    }
  }
  expect(faults.length === 0 ? [] : [`${faults.length} faults`, ...faults.slice(0, 10)]).toEqual([])
  // Reached: each word offered unticked somewhere.
  expect(EXTRAS.filter(word => !TOLD_WAYS.some(way => PRESS_TICKS.some(ticks => !ticks.includes(word) && IDEAS.some(idea => PLACES.some(place => extrasOffered(idea, place, toldBy(way), ticks).offered.includes(word))))))).toEqual([])
})

test('while a demo is on show or usage is off the look fold offers no extra label, as the backdrop then writes none, every word under that one reason and the note that cause\'s sentence alone, ticks kept', () => {
  // What the Backdrop is handed then: no figure (`NO_SHOWN`, `NO_EXTRA`).
  const quietData = dataOfShown({ windows: [] }, NOW, { parts: [] })
  const faults: string[] = []
  for (const quiet of ['demo', 'usage'] as const) {
    // The fold hands `NO_SHOWN`; the quiet stands with every figure told too.
    for (const told of [toldOf({ windows: [] }, NOW, quiet), toldOf(usageShownOf(usageOf(ALL_TOLD)), NOW, quiet)]) {
      for (const idea of IDEAS) {
        for (const place of PLACES) {
          const at = `${quiet} ${told.five}, ${idea} ${place}`
          const { offered, apart } = extrasOffered(idea, place, told, EXTRAS)
          const written = EXTRAS.filter(word => textsOf(drawIdea(idea, quietData, { place, copies: 'auto', details: EXTRAS })).some(SAYS[word]))
          if (offered.length > 0 || written.length > 0) faults.push(`${at}: offers [${offered.join()}], writes [${written.join()}]`)
          if (apart.quiet.join() !== EXTRAS.join() || EXTRA_REASONS.some(reason => reason !== 'quiet' && apart[reason].length > 0)) faults.push(`${at}: apart ${JSON.stringify(apart)}`)
          const note = extrasNote(apart, told.quiet)
          if (note !== QUIET_SAID[quiet]) faults.push(`${at}: the note "${note}"`)
          if (JSON.stringify(extrasNoteSays(note)) !== JSON.stringify([{ reason: 'quiet', words: [...EXTRAS] }])) faults.push(`${at}: the note says ${JSON.stringify(extrasNoteSays(note))}`)
        }
      }
    }
  }
  expect(faults).toEqual([])
})

test('the extra labels offered and the note, in the cases that tell them apart: no five-hour window, no room kept free, no parts, no context window, no week for the reset or beside rivers\' own 5h, eitr\'s 5h reset and its 5h not ticked, the quiet', () => {
  const ALL: Telling = { five: true, week: true, fiveReset: true, weekReset: true, buffer: true, parts: true, context: true }
  const NONE: Telling = { five: false, week: false, fiveReset: false, weekReset: false, buffer: false, parts: false, context: false }
  const NO_WEEK: Telling = { ...ALL, week: false, weekReset: false }
  const FIVE = 'a five-hour window, and this session reports none'
  const ROOM = 'the autocompact buffer, and this session reports none'
  const PARTS_ = 'the context\'s parts, and this session reports none'
  const WINDOW = 'the context window, and this session reports none'
  const WEEK = 'the week\'s next reset time, and this session reports none'
  const BESIDE = 'beside 5h in this picture, and 5h is not ticked'
  const cases: [Idea, Place, Telling, readonly Extra[], readonly Extra[], string][] = [
    ['plumb', 'own', ALL, EXTRAS, ['reset', 'tokens', 'breakdown', 'compact'], '5h shows with labels at the top'],
    // No five-hour window told: 5h draws nowhere, whatever the place.
    ['plumb', 'own', { ...ALL, five: false }, EXTRAS, ['reset', 'tokens', 'breakdown', 'compact'], `5h needs ${FIVE}`],
    ['plumb', 'own', { ...ALL, buffer: false }, EXTRAS, ['reset', 'tokens', 'breakdown'], `compact needs ${ROOM}; 5h shows with labels at the top`],
    ['plumb', 'top', { ...ALL, five: false, buffer: false }, EXTRAS, ['reset', 'tokens', 'breakdown'], `5h needs ${FIVE}; compact needs ${ROOM}`],
    ['plumb', 'own', { ...ALL, parts: false }, EXTRAS, ['reset', 'tokens', 'compact'], `breakdown needs ${PARTS_}; 5h shows with labels at the top`],
    ['plumb', 'own', { ...ALL, buffer: false, parts: false, context: false }, EXTRAS, ['reset'], `compact needs ${ROOM}; breakdown needs ${PARTS_}; tokens needs ${WINDOW}; 5h shows with labels at the top`],
    ['aurora', 'split', { ...ALL, buffer: false }, EXTRAS, ['reset', 'five', 'tokens', 'breakdown'], `compact needs ${ROOM}`],
    ['aurora', 'foot', ALL, EXTRAS, ['reset', 'five'], 'tokens, breakdown and compact show with labels at the top'],
    ['aurora', 'own', { ...ALL, five: false }, EXTRAS, ['reset'], `5h needs ${FIVE}; tokens, breakdown and compact show with labels at the top`],
    ['aurora', 'top', ALL, EXTRAS, EXTRAS, ''],
    ['aurora', 'top', NO_WEEK, EXTRAS, ['five', 'tokens', 'breakdown', 'compact'], `reset needs ${WEEK}`],
    // A week with no reset time to come: its reset writes nothing.
    ['aurora', 'top', { ...ALL, weekReset: false }, EXTRAS, ['five', 'tokens', 'breakdown', 'compact'], `reset needs ${WEEK}`],
    // rivers' own 5h hangs under the week: with no week told it is not offered; at a shared place and in eitr's it is.
    ['rivers', 'own', ALL, EXTRAS, ['reset', 'five'], 'tokens, breakdown and compact show with labels at the top'],
    ['rivers', 'own', NO_WEEK, EXTRAS, [], `reset needs ${WEEK}; tokens, breakdown and compact show with labels at the top; 5h sits under the week in this picture, and this session reports no week`],
    ['rivers', 'top', NO_WEEK, EXTRAS, ['five', 'tokens', 'breakdown', 'compact'], `reset needs ${WEEK}`],
    // eitr's own 5h writes its own reset: with no week told, the reset draws there while 5h is drawn and ticked.
    ['eitr', 'own', NO_WEEK, EXTRAS, ['reset', 'five'], 'tokens, breakdown and compact show with labels at the top'],
    // There, with 5h not ticked, a tick of 5h would make the reset pressable: the note says so.
    ['eitr', 'own', NO_WEEK, ['reset', 'tokens'], ['five'], `reset sits ${BESIDE}; tokens, breakdown and compact show with labels at the top`],
    ['eitr', 'own', { ...ALL, weekReset: false }, ['reset'], ['five'], `reset sits ${BESIDE}; tokens, breakdown and compact show with labels at the top`],
    ['eitr', 'own', { ...ALL, weekReset: false }, EXTRAS, ['reset', 'five'], 'tokens, breakdown and compact show with labels at the top'],
    // rivers' own 5h writes no reset of its own: the five-hour window's reset time to come, the week's none or past.
    ['rivers', 'own', { ...ALL, weekReset: false }, EXTRAS, ['five'], `reset needs ${WEEK}; tokens, breakdown and compact show with labels at the top`],
    ['aurora', 'own', { ...ALL, weekReset: false }, EXTRAS, [], `reset needs ${WEEK}; 5h, tokens, breakdown and compact show with labels at the top`],
    ['eitr', 'own', { ...NO_WEEK, fiveReset: false }, EXTRAS, ['five'], `reset needs ${WEEK}; tokens, breakdown and compact show with labels at the top`],
    ['eitr', 'own', { ...NO_WEEK, five: false, fiveReset: false }, EXTRAS, [], `5h needs ${FIVE}; reset needs ${WEEK}; tokens, breakdown and compact show with labels at the top`],
    ['eitr', 'foot', NO_WEEK, EXTRAS, ['five'], `reset needs ${WEEK}; tokens, breakdown and compact show with labels at the top`],
    ['rivers', 'own', NONE, EXTRAS, [], `5h needs ${FIVE}; compact needs ${ROOM}; breakdown needs ${PARTS_}; tokens needs ${WINDOW}; reset needs ${WEEK}`],
    // The quiet: nothing offered, ticks or figures what they may.
    ['aurora', 'top', { ...ALL, quiet: 'demo' }, EXTRAS, [], QUIET_SAID.demo],
    ['plumb', 'own', { ...NONE, quiet: 'usage' }, ['reset'], [], QUIET_SAID.usage],
  ]
  for (const [idea, place, told, ticks, offered, note] of cases) {
    const got = extrasOffered(idea, place, told, ticks)
    expect(`${idea} ${place} ${JSON.stringify(told)} ${ticks.join()}: ${JSON.stringify(got.offered)} ${extrasNote(got.apart, told.quiet)}`).toBe(`${idea} ${place} ${JSON.stringify(told)} ${ticks.join()}: ${JSON.stringify(offered)} ${note}`)
  }
  // Several words under one reason join with commas and `and`, and take the verb for many.
  const none = Object.fromEntries(EXTRA_REASONS.map(reason => [reason, []])) as unknown as Record<(typeof EXTRA_REASONS)[number], Extra[]>
  expect(extrasNote({ ...none, top: ['five'] })).toBe('5h shows with labels at the top')
  expect(extrasNote({ ...none, top: ['five', 'tokens'] })).toBe('5h and tokens show with labels at the top')
  expect(extrasNote({ ...none, five: ['five', 'tokens'] })).toBe(`5h and tokens need ${FIVE}`)
  expect(extrasNote({ ...none, buffer: ['compact', 'tokens'] })).toBe(`compact and tokens need ${ROOM}`)
  expect(extrasNote({ ...none, parts: ['breakdown', 'tokens'] })).toBe(`breakdown and tokens need ${PARTS_}`)
  expect(extrasNote({ ...none, context: ['tokens', 'breakdown'] })).toBe(`tokens and breakdown need ${WINDOW}`)
  expect(extrasNote({ ...none, reset: ['reset', 'five'] })).toBe(`reset and 5h need ${WEEK}`)
  expect(extrasNote({ ...none, beside: ['reset'] })).toBe(`reset sits ${BESIDE}`)
  expect(extrasNote({ ...none, beside: ['reset', 'tokens'] })).toBe(`reset and tokens sit ${BESIDE}`)
  expect(extrasNote({ ...none, week: ['reset', 'five', 'tokens'] })).toBe('reset, 5h and tokens sit under the week in this picture, and this session reports no week')
  expect(extrasNote(none)).toBe('')
  expect([extrasNote({ ...none, quiet: [...EXTRAS] }, 'demo'), extrasNote({ ...none, quiet: [...EXTRAS] }, 'usage')]).toEqual([QUIET_SAID.demo, QUIET_SAID.usage])
  // What the figures drawn tell: each window by its kind, the room and the parts by the context's flags, the context by
  // its window, and the quiet as handed.
  const shown = (kinds: string[], flags: { isBufferTold?: true; isPartsTold?: true }, after = 'of 1M', resetsAt = '2031-01-06T09:00:00Z'): UsageShown => ({ context: { bar: '', percent: '27%', level: 0, after, ...flags }, windows: kinds.map(kind => ({ kind, bar: '', percent: '40%', level: 0, ...(resetsAt ? { resetsAt } : {}) })) })
  expect(toldOf(shown(['five_hour', 'seven_day'], { isBufferTold: true, isPartsTold: true }), NOW)).toEqual(ALL)
  expect(toldOf(shown(['five_hour'], {}), NOW)).toEqual({ ...NONE, five: true, fiveReset: true, context: true })
  expect(toldOf(shown(['five_hour'], {}, ''), NOW)).toEqual({ ...NONE, five: true, fiveReset: true })
  expect(toldOf(shown(['seven_day_opus', 'spend_limit'], { isPartsTold: true }), NOW)).toEqual({ ...NONE, parts: true, context: true })
  // A reset time not told, or past at the shown clock, is no reset word.
  expect(toldOf(shown(['five_hour', 'seven_day'], {}, 'of 1M', ''), NOW)).toEqual({ ...NONE, five: true, week: true, context: true })
  expect(toldOf(shown(['five_hour', 'seven_day'], {}), Date.parse('2031-01-06T09:00:00Z'))).toEqual({ ...NONE, five: true, week: true, context: true })
  expect(toldOf(shown(['five_hour', 'seven_day'], {}), Date.parse('2031-01-06T08:59:00Z'))).toEqual({ ...NONE, five: true, week: true, fiveReset: true, weekReset: true, context: true })
  expect(toldOf({ windows: [] }, NOW)).toEqual(NONE)
  expect([toldOf({ windows: [] }, NOW, 'demo'), toldOf({ windows: [] }, NOW, 'usage')]).toEqual([{ ...NONE, quiet: 'demo' }, { ...NONE, quiet: 'usage' }])
  // And from the engine's answers: the context, its window, its parts, its room, as each way gives them.
  expect(CONTEXTS.map(context => toldBy({ five: false, week: false, fiveResets: 'told', weekResets: 'told', context })).map(told => `${told.context} ${told.parts} ${told.buffer}`)).toEqual([
    'false false false', 'false false false', 'true false false', 'true false true', 'true true false', 'true true true',
  ])
})

test('the extra labels eye step says reset alone can be pressed in aurora\'s picture while the session reports what the fold\'s note says the reset needs', () => {
  const lookFor = stepById('eyes-backdrop-extras')?.lookFor ?? ''
  // Reached: with everything told, aurora's picture offers the reset alone.
  expect(extrasOffered('aurora', 'own', toldBy(ALL_TOLD), EXTRAS).offered).toEqual(['reset'])
  // With the week's reset time not told, or past, it offers none, and the note says what the reset needs.
  for (const weekResets of ['none', 'past'] as const) {
    const told = toldBy({ ...ALL_TOLD, weekResets })
    const { offered, apart } = extrasOffered('aurora', 'own', told, EXTRAS)
    expect(offered).toEqual([])
    const need = /^reset needs the (.+), and this session reports none$/.exec(extrasNote(apart, told.quiet).split('; ')[0] ?? '')?.[1]
    expect(`${weekResets}: ${need !== undefined}`).toBe(`${weekResets}: true`)
    expect(lookFor).toContain(`reset alone can be pressed while the session reports your ${need}`)
  }
})

// The figures an earlier load showed, as the state holds them: what a drawing with usage off must not read.
const EARLIER: UsageShown = { context: { bar: '███████░░░', percent: '70%', level: 1, after: 'of 1M' }, windows: [{ kind: 'seven_day', bar: '████░░░░░░', percent: '40%', level: 0 }] }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const shownEarlier = (on: any) => on('state.get', { plugin: 'skyggn', key: 'usageShown' }, () => ({ value: { value: { shape: 'usage-shown-1', value: EARLIER }, version: 1 } }))

test('with usage on, the figures an earlier load showed are drawn', { ...LONG, options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  shownEarlier(on)
  await start($, 'desktop')
  const source = await drawn($, 'rivers')
  expect(source === drawIdea('rivers', dataOfShown(EARLIER, NOW), { place: 'own', copies: 'auto' }), 'the earlier figures are not drawn').toBe(true)
  expect(source?.includes('70%')).toBe(true)
})

test('with usage off the drawing holds no figure', { options: { backdrop: 'rivers', usage: false } }, async ($, on) => {
  engine(on)
  shownEarlier(on)
  figures(on, () => told(70))
  await start($, 'desktop')
  await measure($, told(70))
  const source = await drawn($, 'rivers')
  expect(source === drawIdea('rivers', dataOfShown({ windows: [] }, NOW), { place: 'own', copies: 'auto' }), 'a figure is drawn with usage off').toBe(true)
  expect(source?.includes('70%')).toBe(false)
})

test('the backdrop\'s options are read as their menus say them: anything else is the default', () => {
  const words: [string, string][] = [['in the picture', 'own'], ['by the prompt', 'foot'], ['at the top', 'top'], ['top and prompt', 'split']]
  for (const [word, place] of words) expect(placeOfWord(word)).toBe(place)
  for (const odd of ['foot', 'top', 'split', 'By the prompt', '', undefined, 2]) expect(placeOfWord(odd), String(odd)).toBe('own')
  expect([copiesOfWord('auto'), copiesOfWord('1'), copiesOfWord('2'), copiesOfWord('3'), copiesOfWord(2)]).toEqual(['auto', 1, 2, 3, 2])
  for (const odd of ['4', '0', '', 'Auto', '1.5', true, null, undefined]) expect(copiesOfWord(odd), String(odd)).toBe('auto')
})

// ---------- the backdrop's colors ----------

test('a kept pick of the palette\'s colors is put back at a start and drawn in that palette', async ($, on) => {
  engine(on)
  figures(on, () => told(47, 63))
  store(on, { [KEY]: [['T1', { backdrop: 'eitr', colors: 'palette', palette: 'lit' }]] })
  askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  expect(w.chosen).toEqual([{ backdrop: 'eitr', colors: 'palette', palette: 'lit' }])
  const data = dataOfShown(shownNow(w), shownTime(NOW))
  const source = await drawn($, 'eitr')
  expect(source === drawIdea('eitr', data, { place: 'own', copies: 'auto', pair: { stronger: 'lit' } }), 'the kept colors are not the drawing').toBe(true)
  expect(source === drawIdea('eitr', data, { place: 'own', copies: 'auto' }), 'drawn in its own colors').toBe(false)
})

test('a kept entry with no colors draws the idea in its own colors, unless the option says palette', async ($, on) => {
  engine(on)
  figures(on, () => told(47, 63))
  store(on, { [KEY]: [['T1', { backdrop: 'eitr' }]] })
  askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  const data = dataOfShown(shownNow(w), shownTime(NOW))
  expect((await drawn($, 'eitr')) === drawIdea('eitr', data, { place: 'own', copies: 'auto' }), 'not its own').toBe(true)
})

test('a kept entry with no colors draws the idea in the palette when the option says palette', { options: { palette: 'lit', backdropColors: 'palette' } }, async ($, on) => {
  engine(on)
  figures(on, () => told(47, 63))
  store(on, { [KEY]: [['T1', { backdrop: 'eitr' }]] })
  askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  const data = dataOfShown(shownNow(w), shownTime(NOW))
  const source = await drawn($, 'eitr')
  expect(source === drawIdea('eitr', data, { place: 'own', copies: 'auto', pair: { stronger: 'lit' } }), 'not drawn in lit').toBe(true)
  expect(source === drawIdea('eitr', data, { place: 'own', copies: 'auto' }), 'drawn in its own').toBe(false)
})

test('the option backdropColors palette draws the option\'s idea in the option\'s palette', { options: { backdrop: 'rivers', palette: 'lit', backdropColors: 'palette' } }, async ($, on) => {
  engine(on)
  figures(on, () => told(47, 63))
  const w = writes(on)
  await start($, 'desktop')
  const data = dataOfShown(shownNow(w), shownTime(NOW))
  const source = await drawn($, 'rivers')
  expect(source === drawIdea('rivers', data, { place: 'own', copies: 'auto', pair: { stronger: 'lit' } }), 'not drawn in lit').toBe(true)
  expect(source === drawIdea('rivers', data, { place: 'own', copies: 'auto' }), 'drawn in its own').toBe(false)
})

test('the backdropColors option is palette for exactly palette, and its own for anything else', () => {
  expect(colorsOf('palette')).toBe('palette')
  for (const odd of ['own', 'its own', 'Palette', 'palette ', '', undefined, null, 1, true]) expect(colorsOf(odd), String(odd)).toBe('own')
})

test('a moved level redraws the drawing; a palette press does not', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  let now = told(30, 20)
  figures(on, () => now)
  await start($, 'desktop')
  const ui = await $.ui.mount({ plugin: 'skyggn', surface: 'desktop', component: 'Backdrop', requestId: 'backdrop', props: backdropProps('rivers') })
  const source = async () => (await ui.find({ type: 'Svg' }))?.props.source as string | undefined
  const before = await source()
  expect(before?.includes('30%')).toBe(true)
  now = told(70, 20)
  await measure($, now)
  const moved = await source()
  expect(moved).not.toBe(before)
  expect(moved?.includes('70%')).toBe(true)
  const pane = await foldOpen($)
  await drive($, pane, { do: 'palette', value: 'ember' })
  expect(await source()).toBe(moved)
  // A turn whose figures moved nothing drawn.
  await measure($, now)
  expect(await source()).toBe(moved)
})

test('a press in the fold while a demo is on show is the thread\'s own and is kept', async ($, on) => {
  engine(on)
  const seen = store(on)
  askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await foldOpen($)
  await pane.press({ key: 'look-band-on' })
  expect(last(w.chosen)).toEqual({ band: true })
  expect(seen.held[KEY]).toEqual([['T1', { band: true }]])
})

// ---------- the default for new threads ----------

// The rows make default and forget default stand for, as the fold lays them out.
const MAKE = '  make default  the rows above, for new threads'
const FORGET = '  forget default  new threads then start from /config'
const endingOf = (tree: unknown) => ['look-default-make', 'look-default-forget'].filter(key => keyed(tree, key) !== undefined).map(key => laid(keyed(tree, key)))
const colorsRow = async (pane: any) => laid(keyed(await pane.drawn(), 'look-colors'))
const MADE = { backdrop: 'aurora', labels: 'top', copies: 2, colors: 'palette', palette: 'lit', band: true, pane: false }

test('a new thread starts from a default made in another: the Backdrop, both pictures and the pane\'s colors', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  figures(on, () => told(47, 63))
  store(on, { [DEFAULT]: MADE })
  askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  // Nothing of it is written as this thread's picks.
  expect(w.chosen).toEqual([])
  const source = await drawn($, 'aurora')
  expect(source === drawIdea('aurora', dataOfShown(shownNow(w), shownTime(NOW)), { place: 'top', copies: 2, pair: { stronger: 'lit' } }), 'the default is not the drawing').toBe(true)
  expect(await drawn($, 'rivers')).toBe(undefined)
  await command($, 'skyggn-demo', 'mixed')
  const pane = await foldOpen($)
  const band = await $.ui.mount(bandOn('desktop'))
  expect(await pane.find({ type: 'Svg' })).toBe(undefined)
  expect(await band.find({ type: 'Svg' })).toBeDefined()
  expect(await colorsRow(pane)).toBe('    pane colors: lit ▾')
})

test('an empty store, or a default forgotten, starts at the options', { options: { backdrop: 'rivers', palette: 'ember' } }, async ($, on) => {
  engine(on)
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  expect((await drawn($, 'rivers'))?.startsWith('<svg')).toBe(true)
  const pane = await foldOpen($)
  expect(await colorsRow(pane)).toBe('    pane colors: ember ▾')
  expect(endingOf(await pane.drawn())).toEqual([])
  seen.held[DEFAULT] = null
  await start($, 'desktop')
  expect((await drawn($, 'rivers'))?.startsWith('<svg')).toBe(true)
  expect(await colorsRow(pane)).toBe('    pane colors: ember ▾')
  expect(endingOf(await pane.drawn())).toEqual([])
})

test('a thread\'s own presses win over the default, key by key', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  figures(on, () => told(47, 63))
  store(on, { [DEFAULT]: MADE, [KEY]: [['T1', { labels: 'foot', palette: 'ember', pane: true }]] })
  askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  const source = await drawn($, 'aurora')
  expect(source === drawIdea('aurora', dataOfShown(shownNow(w), shownTime(NOW)), { place: 'foot', copies: 2, pair: { stronger: 'ember' } }), 'the presses do not win key by key').toBe(true)
  const pane = await foldOpen($)
  expect(await colorsRow(pane)).toBe('    pane colors: ember ▾')
  // The pane's picture: the default's off, the thread's on.
  expect(await pane.find({ type: 'Svg' }), 'the pane picture is not the thread\'s').toBeDefined()
})

test('a thread already open draws as it started when another thread changes the default, through its own presses too', async ($, on) => {
  engine(on)
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  seen.held[DEFAULT] = { palette: 'lit', pane: false }
  await drive($, pane, { do: 'switch', what: 'band', on: true })
  expect(await colorsRow(pane)).toBe('    pane colors: grid (its own) ▾')
  expect(await pane.find({ type: 'Svg' })).toBeDefined()
  expect(endingOf(await pane.drawn())).toEqual([MAKE])
  // At its next start it reads the default.
  await start($, 'desktop')
  expect(await colorsRow(pane)).toBe('    pane colors: lit ▾')
  expect(await pane.find({ type: 'Svg' })).toBe(undefined)
})

test('make default saves the rows the fold shows as this thread draws them, over the record as it stands, and pins nothing', async ($, on) => {
  engine(on)
  const seen = store(on, { [DEFAULT]: { labels: 'top', openButton: false } })
  askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await drive($, pane, { do: 'palette', value: 'lit' })
  expect(endingOf(await pane.drawn())).toEqual([MAKE, FORGET])
  const picks = [...w.chosen]
  // Another thread writes the record after this one's start: rows the fold shows here at values this
  // thread does not draw, a row it does not show, and a key this version does not know.
  seen.held[DEFAULT] = { labels: 'top', copies: 3, openButton: false, later: 1, palette: 'mono', band: true, pane: false, scale: false, motion: false }
  await drive($, pane, { do: 'make-default', keys: [] })
  // The rows shown are saved as this thread draws them, over the record's; the rest stays as stored.
  // Desktop draws the pane's picture, so its three rows are shown and saved at their built-ins: the
  // token scale on, pillars counted with every token, the floor's motion on.
  expect(seen.held[DEFAULT]).toEqual({ labels: 'top', copies: 3, openButton: false, later: 1, backdrop: 'off', band: false, bandColors: 'pane', pane: true, palette: 'lit', scale: true, fresh: false, motion: true })
  expect(seen.log.slice(-2)).toEqual([`get ${DEFAULT}`, `set ${DEFAULT}`])
  expect(w.chosen).toEqual(picks)
  expect(endingOf(await pane.drawn())).toEqual([FORGET])
  expect(await colorsRow(pane)).toBe('    pane colors: lit ▾')
})

// Each redraw the mod asks for, counted.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function redraws(on: any) {
  const seen = { asks: 0 }
  on('ui.invalidate', (_: any, e: any, next: any) => {
    seen.asks++
    return next(e)
  })
  return seen
}

test('a start asks one redraw more for a default that changed than for the same default read again, and an open button press that changes nothing held asks none for it', async ($, on) => {
  engine(on)
  const asked = redraws(on)
  const seen = store(on, { [DEFAULT]: { palette: 'lit' } })
  askedIds(on)
  await start($, 'terminal')
  let at = asked.asks
  await start($, 'terminal')
  const same = asked.asks - at
  seen.held[DEFAULT] = { palette: 'ember' }
  at = asked.asks
  await start($, 'terminal')
  const changed = asked.asks - at
  expect(changed - same).toBe(1)
  const pane = await $.ui.mount(paneOn('terminal'))
  await drive($, pane, fold)
  expect(await colorsRow(pane)).toBe('    pane colors: ember ▾')
  // The first press of off changes what is held, and asks one redraw more than the second, which does not.
  at = asked.asks
  await drive($, pane, { do: 'open-button', on: false })
  const first = asked.asks - at
  at = asked.asks
  await drive($, pane, { do: 'open-button', on: false })
  const second = asked.asks - at
  expect(first - second).toBe(1)
})

test('forget default takes the look this thread draws as its picks first, then leaves the open button\'s state alone in the record', async ($, on) => {
  // Every row of the look as this thread draws it, the pane picture's three at their built-ins among
  // them; no surface is in picked hues, so no hue is taken.
  const WHOLE = { backdrop: 'off', colors: 'own', labels: 'own', extras: ['reset'], copies: 'auto', band: true, bandColors: 'pane', pane: true, palette: 'lit', scale: true, fresh: false, motion: true }
  engine(on)
  const seen = store(on, { [DEFAULT]: { palette: 'lit', band: true, openButton: true } })
  askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  expect(endingOf(await pane.drawn())).toEqual([FORGET])
  // Another thread turns the open button off after this one's start.
  seen.held[DEFAULT] = { palette: 'lit', band: true, openButton: false }
  const at = seen.log.length
  await drive($, pane, { do: 'forget-default' })
  expect(last(w.chosen)).toEqual(WHOLE)
  expect(seen.log.slice(at)).toEqual([`get ${KEY}`, `set ${KEY}`, `get ${DEFAULT}`, `set ${DEFAULT}`])
  expect(seen.held[KEY]).toEqual([['T1', WHOLE]])
  expect(seen.held[DEFAULT]).toEqual({ openButton: false })
  // This thread draws as it did; a new thread would start from the options, so make default stands.
  expect(await colorsRow(pane)).toBe('    pane colors: lit ▾')
  expect(endingOf(await pane.drawn())).toEqual([MAKE])
  // The open button keeps its saved state: off, so nothing stands above the prompt.
  const band = await $.ui.mount(bandOn('desktop'))
  expect(await band.find({ key: 'skyggn-idle' })).toBeUndefined()
})

test('forget default takes the picked hues only of a surface drawn in them; a hue the thread picked itself stays its own, and the others follow the built-in', async ($, on) => {
  engine(on)
  // The default draws the pane in picked hues and holds hues of the backdrop and the prompt, which
  // neither draws in; this thread kept a week hue of its own while its backdrop is not custom.
  const seen = store(on, { [DEFAULT]: { palette: 'custom', paneAccent: 'sky', bandColors: 'lit', bandAccent: 'rose', context: 'mint', week: 'indigo' }, [KEY]: [['T1', { week: 'lime' }]] })
  askedIds(on)
  await start($, 'terminal')
  const pane = await $.ui.mount(paneOn('terminal'))
  await drive($, pane, fold)
  await drive($, pane, { do: 'forget-default' })
  const kept = (seen.held[KEY] as [string, Record<string, unknown>][])[0]![1]
  expect(Object.keys(kept).filter(key => ['context', 'week', 'bandAccent', 'bandWorkflow', 'paneAccent', 'paneUsage', 'paneWorkflow'].includes(key)).sort()).toEqual(['paneAccent', 'paneUsage', 'paneWorkflow', 'week'])
  expect([kept.paneAccent, kept.paneUsage, kept.paneWorkflow, kept.week]).toEqual(['sky', 'gold', 'violet', 'lime'])
  expect(seen.held[DEFAULT]).toBe(null)
  // The prompt's colors and its hues now follow the built-in: as the pane, and teal and violet at custom.
  await drive($, pane, { do: 'band-colors', value: 'custom' })
  const tree = await pane.drawn()
  expect(['bandAccent', 'bandWorkflow'].map(key => (keyed(tree, `look-hue-${key}-teal`) as { props: Record<string, unknown> }).props.variant)).toEqual(['primary', undefined])
})

test('forget default with no open button in the record leaves no record, and no row says a default stands', async ($, on) => {
  engine(on)
  const seen = store(on, { [DEFAULT]: { palette: 'lit' } })
  askedIds(on)
  await start($, 'terminal')
  const pane = await $.ui.mount(paneOn('terminal'))
  await drive($, pane, fold)
  await drive($, pane, { do: 'forget-default' })
  expect(seen.held[DEFAULT]).toBe(null)
  expect(endingOf(await pane.drawn())).toEqual([MAKE])
  await drive($, pane, { do: 'palette', value: 'grid' })
  expect(endingOf(await pane.drawn())).toEqual([])
  // A record of the open button alone is no default.
  seen.held[DEFAULT] = { openButton: true }
  await start($, 'terminal')
  expect(endingOf(await pane.drawn())).toEqual([])
})

const JUNK: [string, unknown][] = [['a list', [['palette', 'lit']]], ['a word', 'lit'], ['a number', 1], ['true', true], ['null', null], ['an object of bad values', { backdrop: 3, palette: 'neon', band: 'yes', openButton: 'no' }]]
for (const [what, held] of JUNK) {
  test(`a default that is ${what} is no default: the thread starts at the options and throws nothing`, { options: { palette: 'ember' } }, async ($, on) => {
    const { world } = engine(on)
    store(on, { [DEFAULT]: held })
    askedIds(on)
    await start($, 'desktop')
    await command($, 'skyggn')
    expect(world.opens.length).toBe(1)
    const pane = await foldOpen($)
    expect(await colorsRow(pane)).toBe('    pane colors: ember ▾')
    expect(endingOf(await pane.drawn())).toEqual([])
    const band = await $.ui.mount(bandOn('desktop'))
    expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  })
}

test('a default\'s set that throws changes nothing: the row still reads make default, and the thread draws as it did', async ($, on) => {
  engine(on)
  const held: Record<string, unknown> = {}
  const tried: string[] = []
  on('store.get', (_: any, e: any) => ({ value: held[e.key] }))
  on('store.set', (_: any, e: any) => {
    tried.push(e.key)
    if (e.key === DEFAULT) throw new Error('the store is full')
    held[e.key] = e.value
    return { value: undefined }
  })
  askedIds(on)
  await start($, 'terminal')
  const pane = await $.ui.mount(paneOn('terminal'))
  await drive($, pane, fold)
  await drive($, pane, { do: 'palette', value: 'lit' })
  await drive($, pane, { do: 'make-default', keys: [] })
  // Reached: the set was tried.
  expect(tried).toEqual([KEY, DEFAULT])
  expect(endingOf(await pane.drawn())).toEqual([MAKE])
  await drive($, pane, { do: 'open-button', on: false })
  expect(tried).toEqual([KEY, DEFAULT, DEFAULT])
  const band = await $.ui.mount(bandOn('terminal'))
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
})

test('a default\'s get that throws at a start leaves the options, and at a press writes nothing', { options: { palette: 'ember' } }, async ($, on) => {
  engine(on)
  let sets = 0
  on('store.get', () => {
    throw new Error('the store is unreadable')
  })
  on('store.set', () => {
    sets++
    return { value: undefined }
  })
  askedIds(on)
  await start($, 'terminal')
  const pane = await $.ui.mount(paneOn('terminal'))
  await drive($, pane, fold)
  expect(await colorsRow(pane)).toBe('    pane colors: ember ▾')
  await drive($, pane, { do: 'palette', value: 'lit' })
  // Reached: the press kept nothing (its get threw), and make default stands.
  expect(sets).toBe(0)
  expect(endingOf(await pane.drawn())).toEqual([MAKE])
  await drive($, pane, { do: 'make-default', keys: [] })
  expect(sets).toBe(0)
  expect(endingOf(await pane.drawn())).toEqual([MAKE])
})

test('a press in one thread keeps every other thread\'s entry as it is stored, one with a key this version does not know too', async ($, on) => {
  engine(on)
  const others = [['U1', { backdrop: 'aurora', later: 1 }], ['U2', { palette: 'neon', band: true }]]
  const seen = store(on, { [KEY]: [...others, ['U3', 'x'], ['', {}], ['U4', [1]]] })
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await drive($, pane, { do: 'palette', value: 'lit' })
  // The ones of no shape are dropped; the rest are kept byte for byte.
  expect(JSON.stringify(seen.held[KEY])).toBe(JSON.stringify([...others, ['T1', { palette: 'lit' }]]))
})

test('a thread\'s entry from an older version reads as current values, whole', () => {
  const older = { band: true, pane: false, palette: 'lit', backdrop: 'aurora', labels: 'top', copies: 2, colors: 'palette' }
  expect(tidyChosen(older)).toEqual(older)
  expect(tidyChosen({ band: true, pane: false, palette: 'lit', backdrop: 'aurora', labels: 'top', copies: 2 })).toEqual({ band: true, pane: false, palette: 'lit', backdrop: 'aurora', labels: 'top', copies: 2 })
})
