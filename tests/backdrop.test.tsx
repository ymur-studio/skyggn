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
import type { Idea, Picks } from '../mod/hooks/look'
import { levels as levelsOfAurora } from '../mod/hooks/look/aurora'
import { atRest, hasLayer, LAYER_PICKS, layerFor, layerPickOver, layerPicksOver, layerTakes, LIVES, pickBringsFigures, pictureUnder, toldShares, valuesOf, WAITS } from '../mod/hooks/shade'
import type { LayerPick, Live, Shade, ShadeName } from '../mod/hooks/shade'
import { blank, busyOf } from '../mod/hooks/view'
import { figuresCome, layerOf } from '../mod/hooks/palette'
import { PLACES } from '../mod/hooks/look/place'
import type { Copies, Data, Place } from '../mod/hooks/look/kit'
import { LOOK_FOLD } from '../mod/hooks/scenarios'
import type { Card, UsageShown } from '../mod/types'
import { askedIds, backdropProps, bandOn, command, drive, engine, hasFigures, homeOf, keyed, laid, OWN_SHADES, paneOn, parted, PARTS, playsAt, SMALL_SHADES, start, store, textsOf } from './harness'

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

type At = { plugin?: string; surface?: string; requestId?: string }

// The Svg source a Backdrop draws, or undefined when the mod passes it on; and whether a Shader stands over it, which
// goes by the build as well as by the idea, with its layer's name and the numbers it is told.
async function drawnUnder($: any, scene: string, at: At = {}): Promise<{ source?: string; isUnder: boolean; layer?: string; values?: Record<string, number> }> {
  const ui = await $.ui.mount({ plugin: 'skyggn', surface: at.surface ?? 'desktop', component: 'Backdrop', requestId: at.requestId ?? 'backdrop', props: backdropProps(scene, at.plugin) })
  const svg = await ui.find({ type: 'Svg' })
  const shader = await ui.find({ type: 'Shader' })
  await ui.unmount()
  return { source: svg?.props.source, isUnder: shader !== undefined, layer: /\/shade\/(\w+)\.ts$/.exec(String(shader?.props.module))?.[1], values: shader?.props.values }
}
// A drawing as the hook hands it over: at rest under a Shader, as it is where none stands. A test that wants a source to
// differ from a drawing goes by it too: under a Shader no source equals a drawing with its motion, whatever its colors.
const handed = (isUnder: boolean, drawing: string) => (isUnder ? atRest(drawing) : drawing)
// The source alone.
const drawn = async ($: any, scene: string, at: At = {}): Promise<string | undefined> => (await drawnUnder($, scene, at)).source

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

test('a reload keeps the press it holds, reads no list, and reads the default again', { timeoutMs: 30_000 }, async ($, on) => {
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
  ['picks of no shape', [['T1', { band: 'yes', palette: 'nope', backdrop: 'moss', copies: 4 }]]],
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

test('nothing of usage is stored', { options: { backdrop: 'rivers' }, timeoutMs: 30_000 }, async ($, on) => {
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
      const { source, isUnder } = await drawnUnder($, idea)
      const drawing = drawIdea(idea, dataOfShown(shownNow(w), shownTime(NOW)), { place, copies })
      expect(source === (isUnder ? atRest(drawing) : drawing), `${idea} at ${place} with ${copies} is not the drawing of what the foot shows`).toBe(true)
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
  const { source, isUnder } = await drawnUnder($, 'eitr')
  expect(source === handed(isUnder, drawIdea('eitr', dataOfShown(shownNow(w), shownTime(NOW)), { place: 'foot', copies: 1 })), 'the stored picks are not the drawing').toBe(true)
  expect(await drawn($, 'aurora')).toBe(undefined)
})

test('only skyggn\'s scene that is picked is drawn, on Desktop: the rest is passed on', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // Reached: the picked scene is drawn.
  expect((await drawn($, 'rivers'))?.startsWith('<svg')).toBe(true)
  for (const idea of [...IDEAS.filter(each => each !== 'rivers'), 'moss']) expect(await drawn($, idea), idea).toBe(undefined)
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

// The same 27% in other parts: the foot and the band draw the same.
const MOVED = { messages: 110_000, tools: 90_000, memory: 40_000, skills: 30_000 }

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
  test(`the Backdrop draws again for a move of the parts only while tokens, breakdown or compact is ticked and its labels carry it there: ${what}`, { timeoutMs: 30_000 }, async ($, on) => {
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

test('the extra labels write the figures measured: the tokens as 270k of 1M, the largest three parts by whole percent, the compaction point from the room kept free', { timeoutMs: 30_000 }, async ($, on) => {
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
  const words: [string, string][] = [['in the picture', 'own'], ['by the prompt', 'foot'], ['at the top', 'top'], ['top and prompt', 'split'], ['at the pointer', 'pointer']]
  for (const [word, place] of words) expect(placeOfWord(word)).toBe(place)
  for (const odd of ['foot', 'top', 'split', 'pointer', 'By the prompt', '', undefined, 2]) expect(placeOfWord(odd), String(odd)).toBe('own')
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
  const { source, isUnder } = await drawnUnder($, 'eitr')
  expect(source === handed(isUnder, drawIdea('eitr', data, { place: 'own', copies: 'auto', pair: { stronger: 'lit' } })), 'the kept colors are not the drawing').toBe(true)
  expect(source === handed(isUnder, drawIdea('eitr', data, { place: 'own', copies: 'auto' })), 'drawn in its own colors').toBe(false)
})

test('a kept entry with no colors draws the idea in its own colors, unless the option says palette', async ($, on) => {
  engine(on)
  figures(on, () => told(47, 63))
  store(on, { [KEY]: [['T1', { backdrop: 'eitr' }]] })
  askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  const data = dataOfShown(shownNow(w), shownTime(NOW))
  const { source, isUnder } = await drawnUnder($, 'eitr')
  expect(source === handed(isUnder, drawIdea('eitr', data, { place: 'own', copies: 'auto' })), 'not its own').toBe(true)
})

test('a kept entry with no colors draws the idea in the palette when the option says palette', { options: { palette: 'lit', backdropColors: 'palette' } }, async ($, on) => {
  engine(on)
  figures(on, () => told(47, 63))
  store(on, { [KEY]: [['T1', { backdrop: 'eitr' }]] })
  askedIds(on)
  const w = writes(on)
  await start($, 'desktop')
  const data = dataOfShown(shownNow(w), shownTime(NOW))
  const { source, isUnder } = await drawnUnder($, 'eitr')
  expect(source === handed(isUnder, drawIdea('eitr', data, { place: 'own', copies: 'auto', pair: { stronger: 'lit' } })), 'not drawn in lit').toBe(true)
  expect(source === handed(isUnder, drawIdea('eitr', data, { place: 'own', copies: 'auto' })), 'drawn in its own').toBe(false)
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

// ---------- the backdrop's layer: what it is told, and the drawing under it ----------

test('the backdropLayer option is a layer picked by its name or off for exactly its word, and the idea\'s own for anything else', () => {
  for (const word of ['snowfall', 'ring', 'breath', 'gather', 'off']) expect(layerOf(word), word).toBe(word)
  for (const odd of ['its own', 'own', 'Off', 'off ', 'Ring', 'snowfall ', 'snow', 'snow that gathers', 'Gather', 'figures', 'thaw', 'rivers', '', undefined, null, 0, false]) expect(layerOf(odd), String(odd)).toBe('own')
})

// The small layers and the ideas each is offered over, written out here and not asked of the list: an idea put into a
// layer's list has to be looked at with it first, and then said here and in the guide.
const OFFERED: Record<string, Idea[]> = {
  snowfall: ['rivers', 'aurora', 'plumb', 'eitr'],
  ring: ['rivers', 'aurora', 'plumb', 'eitr'],
  breath: ['aurora', 'eitr'],
}
test('each small layer is offered over the ideas written here and no other, and snow that gathers over fimbul alone; each has a pick of its own, between own and off', () => {
  expect(Object.fromEntries(Object.entries(SMALL_SHADES).map(([name, { over }]) => [name, [...over]]))).toEqual(OFFERED)
  expect([...LAYER_PICKS]).toEqual(['own', 'snowfall', 'ring', 'breath', 'gather', 'off'])
  const wanted = IDEAS.map(idea => [idea, ['own', ...Object.keys(OFFERED).filter(name => OFFERED[name]!.includes(idea)), ...(idea === 'fimbul' ? ['gather'] : []), 'off']])
  expect(IDEAS.map(idea => [idea, layerPicksOver(idea)])).toEqual(wanted)
})

test('snow that gathers plays over fimbul, stands as picked, takes a dial and keep moving and brings the figures itself; over any other idea its pick is the idea\'s own; no other pick brings them', () => {
  for (const idea of [...IDEAS, 'moss' as Idea]) {
    const hasOwn = idea !== 'moss' as Idea
    expect([layerFor(idea, 'gather'), layerPickOver(idea, 'gather'), layerTakes(idea, 'gather'), pickBringsFigures(idea, 'gather')], idea).toEqual(
      idea === 'fimbul' ? ['gather', 'gather', { life: true, idle: true }, true] : [layerFor(idea, 'own'), 'own', { life: hasOwn, idle: hasOwn }, false],
    )
    for (const pick of LAYER_PICKS.filter(each => each !== 'gather')) expect(pickBringsFigures(idea, pick), `${pick} over ${idea}`).toBe(false)
  }
})

test('over each idea a small layer of its list plays, stands as picked and is told what it says; any other pick of one plays the idea\'s own, and stands as that', () => {
  const REACHED = { small: 0, own: 0 }
  for (const idea of [...IDEAS, 'moss' as Idea]) {
    const ofOwn = { life: idea !== 'moss' as Idea, idle: idea !== 'moss' as Idea }
    for (const [name, over] of Object.entries(OFFERED) as [LayerPick, Idea[]][]) {
      const isOffered = over.includes(idea)
      REACHED[isOffered ? 'small' : 'own']++
      expect([layerFor(idea, name), layerPickOver(idea, name), layerTakes(idea, name)], `${name} over ${idea}`).toEqual(
        isOffered ? [name, name, { life: false, idle: name === 'snowfall' }] : [layerFor(idea, 'own'), 'own', ofOwn],
      )
    }
    expect([layerPickOver(idea, 'own'), layerTakes(idea, 'own'), layerPickOver(idea, 'off'), layerTakes(idea, 'off')], idea).toEqual(['own', ofOwn, 'off', { life: false, idle: false }])
  }
  expect(Math.min(REACHED.small, REACHED.own) > 0).toBe(true)
})

// What the type of an entry of the list takes and what it refuses. The type check alone holds this: a line under
// `@ts-expect-error` that is no error is one.
const entry = (shade: Shade) => shade
entry({ over: ['rivers'], start: 2, idle: 0.2 })
entry({ over: ['rivers', 'plumb'], on: 'pick', told: ['busy', 'ask'], idle: 0.2 })
entry({ over: ['rivers', 'plumb'], on: 'pick', told: ['busy', 'ask'] })
entry({ over: ['rivers', 'plumb'], on: 'pick', told: [] })
entry({ over: ['rivers', 'plumb'], on: 'pointer', told: ['ctxOn', 'weekOn', 'ask'] })
// @ts-expect-error a guest has no start
entry({ over: ['rivers'], on: 'pick', told: ['busy'], start: 2 })
// @ts-expect-error an idle wants busy among the numbers
entry({ over: ['rivers'], on: 'pick', told: ['ask'], idle: 0.2 })
// @ts-expect-error a guest names what it is told
entry({ over: ['rivers'], on: 'pick' })
// @ts-expect-error busy stands first where a guest is told it
entry({ over: ['rivers'], on: 'pick', told: ['ask', 'busy'] })
// @ts-expect-error a guest is told no share of a drawing
entry({ over: ['rivers', 'plumb'], on: 'pick', told: ['context'] })
// A second layer of one idea, which may be told its drawing's shares: at the pointer, and at a pick.
entry({ over: ['frost'], on: 'pointer', told: ['busy', 'context', 'week', 'ctxTold'] })
entry({ over: ['frost'], on: 'pick', told: ['busy', 'context'], start: 2, idle: 0.1 })
// One at a pick that brings the figures and is told what has gathered in the thread.
entry({ over: ['fimbul'], on: 'pick', told: ['busy', 'context', 'ctxTold', 'weekTold', 'ask', 'life', 'dwell', 'gathered'], start: 1, idle: 0.1 })
// @ts-expect-error over two ideas a layer is not told what has gathered
entry({ over: ['fimbul', 'frost'], on: 'pick', told: ['busy', 'gathered'], start: 1, idle: 0.1 })
// @ts-expect-error nor a guest, which has no start
entry({ over: ['fimbul', 'frost'], on: 'pick', told: ['busy', 'gathered'] })
// @ts-expect-error a second layer at a pick has an idle
entry({ over: ['fimbul'], on: 'pick', told: ['busy', 'gathered'], start: 1 })
// @ts-expect-error how much is at work stands first, also before what has gathered
entry({ over: ['fimbul'], on: 'pick', told: ['gathered', 'busy'], start: 1, idle: 0.1 })
// @ts-expect-error over two ideas a layer is told no share, also with how much is at work first
entry({ over: ['rivers', 'plumb'], on: 'pointer', told: ['busy', 'context'] })
// @ts-expect-error nor a percent that says whether it is told
entry({ over: ['rivers', 'plumb'], on: 'pointer', told: ['busy', 'ctxTold'] })
// @ts-expect-error a second layer at the pointer has no start
entry({ over: ['frost'], on: 'pointer', told: ['busy', 'context'], start: 2 })
// @ts-expect-error a second layer at a pick has a start
entry({ over: ['frost'], on: 'pick', told: ['busy', 'context'], idle: 0.1 })
// @ts-expect-error an idea's own layer names nothing
entry({ over: ['rivers'], start: 2, idle: 0.2, told: ['busy'] })
// @ts-expect-error an idea's own layer has a start
entry({ over: ['rivers'], idle: 0.2 })

test('the ideas that have a layer, each drawn at its own and not at off', () => {
  const listed = Object.entries(OWN_SHADES)
  const wanted = IDEAS.map(idea => {
    const name = listed.find(([, { over }]) => over.includes(idea))?.[0]
    return [idea, name !== undefined, name, undefined]
  })
  expect(IDEAS.map(idea => [idea, hasLayer(idea), layerFor(idea, 'own'), layerFor(idea, 'off')])).toEqual(wanted)
  // Reached: as many ideas have a layer as the list names, and it names some.
  const named = listed.flatMap(([, { over }]) => over)
  expect([IDEAS.filter(hasLayer).length, named.length > 0]).toEqual([named.length, true])
  // The rows above are made from the list of layers, so a layer gone from it would go unseen: each idea has one, of its
  // own name.
  expect(wanted).toEqual(IDEAS.map(idea => [idea, true, idea, undefined]))
  // An idea that no layer of the list may play over has none.
  const moss = 'moss' as Idea
  expect([hasLayer(moss), layerFor(moss, 'own'), layerFor(moss, 'off')]).toEqual([false, undefined, undefined])
})

test('a layer is told eight numbers: the shares its drawing draws and whether each is told, the work, a wait, the place with the copies, and the dial', () => {
  const figure = (percent: string) => ({ bar: '', percent, level: 0 as const })
  const context = { ...figure('47%'), after: 'of 1M' }
  const week = { ...figure('63%'), kind: 'seven_day' }
  // What each layer is told of a context at 47% that compacts at 96.7%: plumb draws it on a plain scale of 100.
  const SHARES: Record<string, number> = { rivers: 47 / 96.7, aurora: 47 / 96.7, plumb: 0.47, eitr: 47 / 96.7, frost: 47 / 96.7, fimbul: 47 / 96.7, blek: 47 / 96.7 }
  const own = Object.entries(OWN_SHADES) as [ShadeName, (typeof OWN_SHADES)[string]][]
  expect(own.length > 0).toBe(true)
  for (const [name, { over }] of own) {
    // The number of the place the labels stand at, at `own`.
    const home = homeOf(over[0]!)
    const share = SHARES[name]
    expect(typeof share, `the share ${name} is told is not in the table`).toBe('number')
    const at = (shown: UsageShown, picks: { place: Place; copies: Copies } = { place: 'own', copies: 'auto' }, live: Partial<Live> = {}) =>
      valuesOf(name, dataOfShown(shown, NOW), picks, { busy: 0, isAsking: false, life: 'auto', isMoving: false, ...live }, over[0]!)
    const REST = { context: 0, week: 0, ctxOn: 0, weekOn: 0, busy: 0, ask: 0, labels: home, life: 2 }
    // Nothing told: each share at 0 and said to be untold.
    expect(at({ windows: [] }), name).toEqual(REST)
    expect(at({ context, windows: [] }), name).toEqual({ ...REST, context: share, ctxOn: 1 })
    expect(at({ windows: [week] }), name).toEqual({ ...REST, week: 0.63, weekOn: 1 })
    expect(at({ context, windows: [{ ...figure('12%'), kind: 'five_hour' }, week] }), name).toEqual({ ...REST, context: share, ctxOn: 1, week: 0.63, weekOn: 1 })
    // A level told at nothing is told.
    expect(at({ context: { ...figure('0%'), after: '' }, windows: [{ ...week, percent: '0%' }] }), name).toEqual({ ...REST, ctxOn: 1, weekOn: 1 })
    // The place, and 4 more at three copies alone.
    const labels = PLACES.map(place => (['auto', 1, 2, 3] as const).map(copies => at({ windows: [] }, { place, copies }).labels))
    expect(labels, name).toEqual([[home, home, home, home + 4], [1, 1, 1, 5], [2, 2, 2, 6], [3, 3, 3, 7]])
    // The dial: the layer's own start, or the number kept.
    expect(LIVES.map(life => at({ windows: [] }, undefined, { life }).life), name).toEqual([2, 0, 0.5, 1, 1.5, 2])
    // The work as it is, at least the layer's own little while it keeps moving; a wait.
    expect([0, 0.25, 1].map(busy => at({ windows: [] }, undefined, { busy }).busy), name).toEqual([0, 0.25, 1])
    expect([0, 0.25, 1].map(busy => at({ windows: [] }, undefined, { busy, isMoving: true }).busy), name).toEqual([0.1, 0.25, 1])
    expect(at({ windows: [] }, undefined, { isAsking: true }), name).toEqual({ ...REST, ask: 1 })
  }
})

// What an idea draws with its labels at the pointer, by the options alone and so on every build. Where the engine has a
// Shader: over an idea the figures play over, the figures over the drawing without labels, whatever the layer's option,
// or, where the idea has a second layer there and the option is not off, that layer over the same drawing; over any
// other, its own layer as the option says, over the labels at its own place. With no Shader the drawing stands
// alone, those labels in it. The first test finds which of the two builds this is, by a layer picked at its own; test
// `backdrop-live` holds that the newer ones have a Shader.
let hasShader: boolean | undefined
test('presence: whether this build plays a layer at all, asked of rivers with its own', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  hasShader = (await drawnUnder($, 'rivers')).isUnder
})
// Each small layer by its option, over each idea, on every build. Where the engine has a Shader: over an idea of its list
// it plays, told no more than it says, over any other the idea's own, told its eight; in both over the drawing with its
// labels, at rest. With no Shader the drawing stands alone, with its own motion.
for (const idea of IDEAS) for (const [name, over] of Object.entries(OFFERED)) {
  test(`the option ${name} over ${idea}: ${over.includes(idea) ? 'it plays' : 'the idea\'s own layer plays'}`, { ...LONG, options: { backdrop: idea, backdropLayer: name } }, async ($, on) => {
    engine(on)
    figures(on, () => told(47, 63))
    const w = writes(on)
    await start($, 'desktop')
    const drawing = drawIdea(idea, dataOfShown(shownNow(w), shownTime(NOW)), { place: 'own', copies: 'auto' })
    const now = await drawnUnder($, idea)
    expect(typeof hasShader).toBe('boolean')
    expect(now.layer).toBe(!hasShader ? undefined : over.includes(idea) ? name : idea)
    expect(now.source === (hasShader ? atRest(drawing) : drawing), 'not that drawing').toBe(true)
    if (hasShader && over.includes(idea)) expect(now.values).toEqual(name === 'ring' ? {} : { busy: 0, ask: 0 })
    else expect(now.values && Object.keys(now.values).sort()).toEqual(hasShader ? ['ask', 'busy', 'context', 'ctxOn', 'labels', 'life', 'week', 'weekOn'] : undefined)
  })
}

// What snow that gathers is told at 47% and 63% with nothing gathered and nothing picked: the context's share the drawing
// without labels stands at, by fives, the exact percents to write, and its own start of the dial.
const GATHERS = { busy: 0, context: 45 / 96.7, ctxTold: 47, weekTold: 63, ask: 0, life: 1, dwell: WAITS.normal, gathered: 0 }
for (const idea of IDEAS) {
  test(`the option gather over ${idea}: ${idea === 'fimbul' ? 'it plays over a drawing without labels, though they are picked in the picture' : 'the idea\'s own layer plays'}`, { ...LONG, options: { backdrop: idea, backdropLayer: 'gather' } }, async ($, on) => {
    engine(on)
    figures(on, () => told(47, 63))
    const w = writes(on)
    await start($, 'desktop')
    const data = dataOfShown(shownNow(w), shownTime(NOW))
    const own: Picks = { place: 'own', copies: 'auto' }
    const now = await drawnUnder($, idea)
    expect(typeof hasShader).toBe('boolean')
    expect(now.layer).toBe(!hasShader ? undefined : idea === 'fimbul' ? 'gather' : idea)
    expect(now.source === (!hasShader ? drawIdea(idea, data, own) : atRest(drawIdea(idea, data, idea === 'fimbul' ? { ...own, withoutLabels: true } : own))), 'not that drawing').toBe(true)
    if (hasShader && idea === 'fimbul') expect(now.values).toEqual(GATHERS)
    else expect(now.values && Object.keys(now.values).sort()).toEqual(hasShader ? ['ask', 'busy', 'context', 'ctxOn', 'labels', 'life', 'week', 'weekOn'] : undefined)
  })
}

for (const idea of IDEAS) for (const layer of ['its own', ...LAYER_PICKS.slice(1)]) {
  const there = playsAt(idea, layerOf(layer))
  test(`labels at the pointer over ${idea}, its layer ${layer}: ${!hasFigures(idea) ? 'the labels at its own place, and its layer as picked' : there === 'figures' ? 'the figures over a drawing without labels' : `its second layer ${there} over a drawing without labels`}`, { ...LONG, options: { backdrop: idea, backdropLabels: 'at the pointer', backdropLayer: layer } }, async ($, on) => {
    engine(on)
    figures(on, () => told(47, 63))
    const w = writes(on)
    await start($, 'desktop')
    const data = dataOfShown(shownNow(w), shownTime(NOW))
    const own: Picks = { place: 'own', copies: 'auto' }
    const now = await drawnUnder($, idea)
    expect(typeof hasShader).toBe('boolean')
    const played = !hasShader ? undefined : hasFigures(idea) ? there : layerFor(idea, layerOf(layer))
    expect(now.layer).toBe(played)
    expect(now.source === (played ? pictureUnder(played, idea, data, own) : drawIdea(idea, data, own)), 'not that drawing').toBe(true)
    const rest: Live = { busy: 0, isAsking: false, isMoving: false, life: 'auto' }
    if (played === 'figures') expect(now.values).toEqual({ ctxSaid: 47, weekSaid: 63, ctxOn: 1, weekOn: 1, ask: 0, dwell: WAITS.normal, gives: valuesOf('figures', data, own, rest, idea).gives, fills: idea === 'fimbul' ? 1 : 0 })
    // At the steps of five the drawing without labels stands at: 47 as 45, 63 as 65; and the exact percents to write.
    else if (played === 'thaw') expect(now.values).toEqual({ busy: 0, context: 45 / 96.7, week: 0.65, ctxTold: 47, weekTold: 63, ask: 0, dwell: WAITS.normal })
    else if (played === 'gather') expect(now.values).toEqual(GATHERS)
    else expect(now.values).toEqual(played && valuesOf(played, data, own, rest, idea))
    // Reached: the drawing without labels is another than the one with them.
    expect(pictureUnder('figures', idea, data, own) === atRest(drawIdea(idea, data, own))).toBe(false)
  })
}

// These two by name, since each is one of the two answers: a band bends round the figures, a bob would be pressed flat.
for (const [idea, gives] of [['plumb', 0], ['rivers', 1]] as const) {
  test(`the figures over ${idea} are told that its drawing gives way ${gives === 1 ? 'everywhere' : 'nowhere'}`, { ...LONG, options: { backdrop: idea, backdropLabels: 'at the pointer' } }, async ($, on) => {
    engine(on)
    figures(on, () => told(47, 63))
    await start($, 'desktop')
    const { layer, values } = await drawnUnder($, idea)
    expect([typeof hasShader, layer, values?.gives]).toEqual(['boolean', ...hasShader ? ['figures', gives] : [undefined, undefined]])
  })
}

test('the numbers of the figures over an idea they may not play over throw, as those of a layer the list does not hold do', () => {
  const numbers = (name: ShadeName, idea: Idea) => () => valuesOf(name, dataOfShown({ windows: [] }, NOW), { place: 'own', copies: 'auto' }, { busy: 0, isAsking: false, life: 'auto', isMoving: false }, idea)
  for (const idea of [...IDEAS, 'moss' as Idea]) {
    if (IDEAS.includes(idea) && hasFigures(idea)) expect(typeof numbers('figures', idea)().gives, idea).toBe('number')
    else expect(numbers('figures', idea), idea).toThrow(TypeError)
  }
  expect(numbers('snow' as ShadeName, 'rivers')).toThrow(TypeError)
  // Nor do the figures come over a word that is no idea; over an idea of their list they come at the pointer alone.
  expect(figuresCome('moss' as Idea, 'pointer')).toBe(false)
  for (const idea of IDEAS.filter(hasFigures)) expect([figuresCome(idea, 'pointer'), figuresCome(idea, 'own')], idea).toEqual([true, false])
})

test('a share that is no finite number is told as not told, at 0, each alone', () => {
  expect(toldShares({ context: 0.4, week: 0.6 })).toEqual({ context: 0.4, week: 0.6, ctxOn: 1, weekOn: 1 })
  expect(toldShares({})).toEqual({ context: 0, week: 0, ctxOn: 0, weekOn: 0 })
  for (const odd of [NaN, Infinity, -Infinity]) {
    expect(toldShares({ context: odd, week: 0.6 }), String(odd)).toEqual({ context: 0, week: 0.6, ctxOn: 0, weekOn: 1 })
    expect(toldShares({ context: 0.4, week: odd }), String(odd)).toEqual({ context: 0.4, week: 0, ctxOn: 1, weekOn: 0 })
  }
  // aurora's own share is such a one where the whole context is told kept free.
  const { context } = levelsOfAurora({ ...dataOfShown({ windows: [] }, NOW), context: 0, buffer: 100 })
  expect([Number.isNaN(context), toldShares({ context }).ctxOn, toldShares({ context }).context]).toEqual([true, 0, 0])
})

test('a drawing at rest holds no motion and keeps the rest of itself: its rules for light and dark and for narrow windows; rivers, frost, fimbul and blek, which have no motion, come back as they were', LONG, () => {
  const STILL: Idea[] = ['rivers', 'frost', 'fimbul', 'blek']
  const data: Data = { context: 47, window: 1_000_000, parts: [['messages', 27]], buffer: 10, windows: [{ kind: 'five_hour', used: 12, resetsWord: 'resets 4h' }, { kind: 'seven_day', used: 63, resetsWord: 'resets Mon' }], agents: [], workflows: 0, history: [] }
  const media = (drawing: string) => (drawing.match(/@media[^{]*/g) ?? []).map(rule => rule.trim())
  const isLessMotion = (rule: string) => rule.includes('prefers-reduced-motion')
  const bare = (drawing: string) => drawing.replace(/<style>[^<]*<\/style>/g, '')
  for (const idea of IDEAS) {
    for (const place of PLACES) {
      for (const copies of ['auto', 1, 3] as const) {
        const what = `${idea} ${place} ${copies}`
        const drawing = drawIdea(idea, data, { place, copies })
        const still = atRest(drawing)
        expect(/animation|@keyframes|prefers-reduced-motion/.test(still), what).toBe(false)
        expect(media(still), what).toEqual(media(drawing).filter(rule => !isLessMotion(rule)))
        expect(media(still).some(rule => rule.includes('prefers-color-scheme')), what).toBe(true)
        expect(bare(still) === bare(drawing), `${what}: more than its rules changed`).toBe(true)
        // Reached: aurora, plumb and eitr move, and carry the rule for less motion.
        expect([still === drawing, media(drawing).some(isLessMotion)], what).toEqual(STILL.includes(idea) ? [true, false] : [false, true])
      }
    }
  }
  // Reached: a rule for narrow windows is among those kept.
  expect(media(atRest(drawIdea('aurora', data, { place: 'top', copies: 'auto' }))).some(rule => rule.includes('max-width'))).toBe(true)
})

test('how much is at work: a quarter for the main turn and a quarter for each agent at work, 1 at most; a quiet, a held, an ended and an unseen one count for nothing', () => {
  const now = 1_000_000
  const quietMs = 60_000
  const agent = (id: string, held: Partial<Card> = {}): Card => ({ ...blank(id, now), spawned: true, ...held })
  const of = (isMain: boolean, ...cards: Card[]) => busyOf(Object.fromEntries(cards.map(c => [c.id, c])), { isMain, now, quietMs })
  expect([of(false), of(true)]).toEqual([0, 0.25])
  const many = ['a', 'b', 'c', 'd', 'e'].map(id => agent(id))
  expect([1, 2, 3, 4, 5].map(n => of(false, ...many.slice(0, n)))).toEqual([0.25, 0.5, 0.75, 1, 1])
  expect([1, 2, 3, 4, 5].map(n => of(true, ...many.slice(0, n)))).toEqual([0.5, 0.75, 1, 1, 1])
  const silent = now - quietMs - 1
  expect(of(false, agent('quiet', { lastSeenAt: silent }))).toBe(0)
  // A tool still running is work, however long it is silent.
  expect(of(false, agent('tool', { lastSeenAt: silent, busy: 1 }))).toBe(0.25)
  expect(of(false, agent('held', { waiting: true }))).toBe(0)
  expect(of(false, agent('held long', { waiting: true, lastSeenAt: silent }))).toBe(0)
  for (const status of ['done', 'failed', 'stopped'] as const) expect(of(false, agent(status, { status })), status).toBe(0)
  expect(of(false, agent('unseen', { spawned: false }))).toBe(0)
  expect(of(true, agent('held', { waiting: true }), agent('at work'))).toBe(0.5)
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
  const { source, isUnder } = await drawnUnder($, 'aurora')
  const drawing = drawIdea('aurora', dataOfShown(shownNow(w), shownTime(NOW)), { place: 'top', copies: 2, pair: { stronger: 'lit' } })
  expect(source === (isUnder ? atRest(drawing) : drawing), 'the default is not the drawing').toBe(true)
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
  const { source, isUnder } = await drawnUnder($, 'aurora')
  const drawing = drawIdea('aurora', dataOfShown(shownNow(w), shownTime(NOW)), { place: 'foot', copies: 2, pair: { stronger: 'ember' } })
  expect(source === (isUnder ? atRest(drawing) : drawing), 'the presses do not win key by key').toBe(true)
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
  const WHOLE = { backdrop: 'off', colors: 'own', layer: 'own', life: 'auto', idle: false, labels: 'own', dwell: 'normal', extras: ['reset'], copies: 'auto', band: true, bandColors: 'pane', pane: true, palette: 'lit', scale: true, fresh: false, motion: true }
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
