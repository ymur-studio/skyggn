// The backdrop's theme set and cleared, on Claude Code 2.1.330 and later: the kit before it has no theme to fake, so
// this file is left out there. It type-checks on 2.1.318's types too: its theme fakes go through the untyped `on` of
// `themeFakes` alone, and it names no type of the engine's. What it holds: a pick sets its scene once and only then
// writes the thread's press and keeps it; off clears once while an idea of skyggn's stands, and never when none does;
// a start puts back the kept pick or the option, once, and never clears; labels and copies make no call, and each
// redraws the drawing; a colors press, a palette press while colors is palette, and a dot press that moved a hue the
// drawing is in set the standing idea again after the pick is written, and nothing else does, each drawing the idea in
// the colors pressed; once another plugin's Backdrop is asked for, none of them sets or clears
// anything until an idea is picked again. A default made in the look fold puts its idea back at a start where the
// thread holds none; make default and forget default set and clear nothing. The rows of the backdrop's layer stand only
// for an idea that has one, and their presses change what the layer is told, never the drawing, with no call. While the
// labels are at the pointer, over an idea the figures play over, those rows, the extra labels and the copies give way,
// and their picks are kept; over an idea with a second layer there the layer's own row stays.
import { expect, test } from 'claude-code/testing'

import { cells, dataOfShown, shownTime } from '../mod/hooks/register'
import { resetsWord } from '../mod/hooks/usage'
import { drawIdea, IDEAS, ownDot } from '../mod/hooks/look'
import type { Idea, Pair } from '../mod/hooks/look'
import { HUE_NAMES } from '../mod/hooks/look/hue'
import type { Hue } from '../mod/hooks/look/hue'
import { LOOK_FOLD } from '../mod/hooks/scenarios'
import type { Act } from '../mod/hooks/scenarios'
import { hasLayer } from '../mod/hooks/shade'
import { askedIds, backdropProps, bareIdea, command, drive, engine, EXTRA_SAID, extrasNoteSays, hasFigures, hasFiveReset, keyed, laid, OWN_SHADES, paneOn, QUIET_SAID, secondAt, SMALL_SHADES, start, startQuiet, store, underIts, wrapped } from './harness'

const KEY = 'look-picks-1'
const fold = { do: 'open', id: LOOK_FOLD } as const
const LONG = { timeoutMs: 30_000 }

// The theme as the engine answers it, noting each call: a set that stands answers that no app is attached yet, as the
// engine does with no Desktop or phone attached; a refused one throws. The answer can change within a test.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function themeFakes(on: any, answer: 'stands' | 'refused') {
  const seen = { calls: [] as string[], answer }
  on('theme.set', (_: any, e: any) => {
    seen.calls.push(`set ${e.backdrop?.scene}`)
    if (seen.answer === 'refused') throw new Error('refused')
    return { value: { isDrawn: false, reason: 'no attached desktop or mobile client draws themes yet' } }
  })
  on('theme.clear', () => {
    seen.calls.push('clear')
    return { value: { isDrawn: false, reason: 'the theme is cleared' } }
  })
  return seen
}

// Every write of the thread's presses, in order.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function chosenWrites(on: any, noted?: string[]) {
  const seen: unknown[] = []
  on('state.set', (_: any, e: any, next: any) => {
    if (e.key === 'chosen') {
      seen.push(e.value)
      noted?.push('write chosen')
    }
    return next(e)
  })
  return seen
}

// The keys of everything drawn, in order.
function keysOf(node: unknown): string[] {
  const out: string[] = []
  const walk = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(walk)
    if (!n || typeof n !== 'object') return
    const el = n as { props?: Record<string, unknown>; children?: unknown[] }
    if (typeof el.props?.key === 'string') out.push(el.props.key)
    ;(el.children ?? []).forEach(walk)
  }
  walk(node)
  return out
}

// What the fold's backdrop rows show: the menu's value (or `line` where the line stands), and the three rows' values;
// and the default rows that stand, `make`, `forget` or both, where any does.
async function rows(pane: any): Promise<{ menu: string; colors?: string; labels?: string; copies?: string; ending?: string }> {
  const tree = await pane.drawn()
  const menu = keyed(tree, 'look-idea') as { props: { value: string } } | undefined
  const colors = keyed(tree, 'look-tint-pick') as { props: { value: string } } | undefined
  const labels = keyed(tree, 'look-labels') as { props: { value: string } } | undefined
  const copies = keyed(tree, 'look-copies-pick') as { props: { value: string } } | undefined
  const ending = [['make', 'look-default-make'], ['forget', 'look-default-forget']].filter(([, key]) => keyed(tree, key ?? '') !== undefined).map(([word]) => word).join(' and ')
  return {
    menu: menu ? menu.props.value : keyed(tree, 'look-backdrop-note') ? 'line' : 'none',
    ...(colors ? { colors: colors.props.value } : {}),
    ...(labels ? { labels: labels.props.value } : {}),
    ...(copies ? { copies: copies.props.value } : {}),
    ...(ending ? { ending } : {}),
  }
}

async function foldOpen($: any) {
  const pane = await $.ui.mount(paneOn('desktop'))
  await drive($, pane, fold)
  return pane
}

const pick = ($: any, pane: any, scene: string) => drive($, pane, { do: 'backdrop', scene })
const last = <T,>(list: T[]): T | undefined => list[list.length - 1]

test('a pick sets its scene once, then writes chosen and keeps it', LONG, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  const seen = store(on)
  askedIds(on)
  const w = chosenWrites(on, theme.calls)
  await start($, 'desktop')
  const pane = await foldOpen($)
  expect(await rows(pane)).toEqual({ menu: 'off' })
  await pick($, pane, 'rivers')
  expect(theme.calls).toEqual(['set rivers', 'write chosen'])
  expect(last(w)).toEqual({ backdrop: 'rivers' })
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'rivers' }]])
  expect(await rows(pane)).toEqual({ menu: 'rivers', labels: 'own', copies: 'auto', colors: 'own', ending: 'make' })
})

test('a refused pick writes nothing and the menu shows what stands', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'refused')
  const seen = store(on)
  askedIds(on)
  const w = chosenWrites(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  expect(theme.calls).toEqual(['set aurora'])
  expect(w).toEqual([])
  expect(seen.sets).toEqual([])
  expect(await rows(pane)).toEqual({ menu: 'off' })
  // Presence: a pick that stands writes and keeps; then a refused one leaves it.
  theme.answer = 'stands'
  await pick($, pane, 'rivers')
  expect(last(w)).toEqual({ backdrop: 'rivers' })
  theme.answer = 'refused'
  await pick($, pane, 'aurora')
  expect(theme.calls).toEqual(['set aurora', 'set rivers', 'set aurora'])
  expect(await rows(pane)).toEqual({ menu: 'rivers', labels: 'own', copies: 'auto', colors: 'own', ending: 'make' })
  expect(last(w)).toEqual({ backdrop: 'rivers' })
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'rivers' }]])
  expect(seen.sets.length).toBe(1)
})

test('after a start whose put-back was refused the menu shows off, off makes no clear, and a later press tries again', { options: { backdrop: 'plumb' } }, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'refused')
  const seen = store(on)
  askedIds(on)
  const w = chosenWrites(on)
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set plumb'])
  const pane = await foldOpen($)
  expect(await rows(pane)).toEqual({ menu: 'off' })
  await pick($, pane, 'off')
  expect(theme.calls).toEqual(['set plumb'])
  expect(last(w)).toEqual({ backdrop: 'off' })
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'off' }]])
  theme.answer = 'stands'
  await pick($, pane, 'plumb')
  expect(theme.calls).toEqual(['set plumb', 'set plumb'])
  expect(await rows(pane)).toEqual({ menu: 'plumb', labels: 'own', copies: 'auto', colors: 'own' })
  // The clear's fake was there all along: off reaches it once an idea stands. No clear can be reached before the
  // refused start without a press that would change what the start puts back.
  await pick($, pane, 'off')
  expect(theme.calls).toEqual(['set plumb', 'set plumb', 'clear'])
})

test('off clears once while an idea of skyggn\'s stands, and never when none does', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'rivers')
  await pick($, pane, 'off')
  expect(theme.calls).toEqual(['set rivers', 'clear'])
  await pick($, pane, 'off')
  expect(theme.calls).toEqual(['set rivers', 'clear'])
  expect(await rows(pane)).toEqual({ menu: 'off' })
})

test('off clears once while the start\'s put-back stands', { options: { backdrop: 'aurora' } }, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  expect(await rows(pane)).toEqual({ menu: 'aurora', labels: 'own', copies: 'auto', colors: 'own' })
  await pick($, pane, 'off')
  await pick($, pane, 'off')
  expect(theme.calls).toEqual(['set aurora', 'clear'])
})

test('labels and copies make no call', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  const seen = store(on)
  askedIds(on)
  const w = chosenWrites(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'eitr')
  expect(theme.calls).toEqual(['set eitr'])
  let sets = seen.sets.length
  for (const place of ['own', 'foot', 'top', 'split']) {
    await drive($, pane, { do: 'labels', place })
    expect((await rows(pane)).labels).toBe(place)
    expect(last(w)).toEqual({ backdrop: 'eitr', labels: place })
    expect(seen.sets.length).toBe(++sets)
  }
  for (const value of ['1', '2', '3', 'auto']) {
    await drive($, pane, { do: 'copies', value })
    expect((await rows(pane)).copies).toBe(value)
    expect(last(w)).toEqual({ backdrop: 'eitr', labels: 'split', copies: value === 'auto' ? 'auto' : Number(value) })
    expect(seen.sets.length).toBe(++sets)
  }
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'eitr', labels: 'split', copies: 'auto' }]])
  expect(theme.calls).toEqual(['set eitr'])
})

test('a start puts back the kept pick, once, and a reload sets once more and never clears', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on, { [KEY]: [['T1', { backdrop: 'rivers' }]] })
  askedIds(on)
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set rivers'])
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set rivers', 'set rivers'])
})

test('a start puts back the option where no pick is kept', { options: { backdrop: 'eitr' } }, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set eitr'])
})

// The put-back writes no atom: the start asks for a redraw, so a fold drawn before it shows what stands.
test('a fold open before the start shows the put-back once it stands', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  const pane = await foldOpen($)
  expect(await rows(pane)).toEqual({ menu: 'off' })
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set rivers'])
  expect(await rows(pane)).toEqual({ menu: 'rivers', labels: 'own', copies: 'auto', colors: 'own' })
})

test('a fold open before a reload shows the put-back once it stands, after one that was refused', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'refused')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  expect(await rows(pane)).toEqual({ menu: 'off' })
  theme.answer = 'stands'
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set rivers', 'set rivers'])
  expect(await rows(pane)).toEqual({ menu: 'rivers', labels: 'own', copies: 'auto', colors: 'own' })
})

test('a kept off wins over the option at a start: no call', { options: { backdrop: 'aurora' } }, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  const seen = store(on)
  askedIds(on)
  const w = chosenWrites(on)
  await start($, 'desktop')
  // Reached: the option's idea is set, and the thread holds no press.
  expect(theme.calls).toEqual(['set aurora'])
  expect(w).toEqual([])
  seen.held[KEY] = [['T1', { backdrop: 'off' }]]
  await start($, 'desktop')
  expect(w).toEqual([{ backdrop: 'off' }])
  expect(theme.calls).toEqual(['set aurora'])
  // The clear's fake is reached here too: the first start's idea still stands in this load, and off clears it.
  await pick($, await foldOpen($), 'off')
  expect(theme.calls).toEqual(['set aurora', 'clear'])
})

test('with the option off, a reload after a pick and off makes no call', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'plumb')
  await pick($, pane, 'off')
  expect(theme.calls).toEqual(['set plumb', 'clear'])
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set plumb', 'clear'])
})

test('a store that throws at a start still puts the option back', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  let gets = 0
  on('store.get', () => {
    gets++
    throw new Error('the store is unreadable')
  })
  askedIds(on)
  await start($, 'desktop')
  // The default's get and the list's.
  expect(gets).toBe(2)
  expect(theme.calls).toEqual(['set rivers'])
})

test('a start with no person at the prompt puts back the kept pick too', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on, { [KEY]: [['T1', { backdrop: 'plumb' }]] })
  askedIds(on)
  await startQuiet($)
  expect(theme.calls).toEqual(['set plumb'])
})

test('a set answered that no app is attached stands', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  expect(await rows(pane)).toEqual({ menu: 'aurora', labels: 'own', copies: 'auto', colors: 'own', ending: 'make' })
  await pick($, pane, 'off')
  expect(theme.calls).toEqual(['set aurora', 'clear'])
})

test('the fold\'s rows on Desktop with an idea drawn, in order, by group', async ($, on) => {
  engine(on)
  themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  const ROWS = /^look-(head|group-backdrop|backdrop|tint|layer|life|idle|scene|copies|group-prompt|open-button|band|band-colors|group-pane|pane|colors|default-make|default-forget|config|desktop|phone)$/
  const at = await pane.drawn()
  expect(keysOf(at).filter(k => ROWS.test(k)).map(key => laid(keyed(at, key)).trimEnd())).toEqual([
    '▾ look',
    '  the backdrop',
    '    backdrop: aurora ▾',
    '    backdrop colors: its own ▾',
    LAYER_ROW,
    LIFE_ROW(),
    IDLE_ROW,
    '    labels: in the picture ▾',
    '    text copies: auto ▾',
    '  above the prompt',
    '    open button     on · off  while nothing is at work, here and in new threads',
    '    prompt picture  on · off',
    '    prompt colors: as pane ▾',
    '  the pane',
    '    pane picture    on · off',
    '    pane colors: grid (its own) ▾',
    '  make default  the rows above, for new threads',
    '  more settings are in /config',
  ])
  await pick($, pane, 'rivers')
  await drive($, pane, { do: 'labels', place: 'top' })
  await drive($, pane, { do: 'copies', value: '2' })
  const tree = await pane.drawn()
  expect(laid(keyed(tree, 'look-backdrop'))).toBe('    backdrop: rivers ▾')
  expect(laid(keyed(tree, 'look-tint'))).toBe('    backdrop colors: its own ▾')
  const colors = keyed(tree, 'look-tint-pick') as { props: { options: { value: string; label?: string }[] } }
  expect(colors.props.options.map(o => `${o.value} ${o.label ?? o.value}`)).toEqual(['own its own', 'palette as pane', 'grid grid', 'paper paper', 'warm warm', 'lit lit', 'hologram hologram', 'ember ember', 'mono mono', 'custom custom'])
  expect(laid(keyed(tree, 'look-scene'))).toBe('    labels: at the top ▾')
  expect(laid(keyed(tree, 'look-copies'))).toBe('    text copies: 2 ▾')
  const labels = keyed(tree, 'look-labels') as { props: { options: { value: string; label: string }[] } }
  expect(labels.props.options.map(o => `${o.value} ${o.label}`)).toEqual(['own in the picture', 'foot by the prompt', 'top at the top', 'split top and prompt', 'pointer at the pointer'])
  const copies = keyed(tree, 'look-copies-pick') as { props: { options: { value: string }[] } }
  expect(copies.props.options.map(o => o.value)).toEqual(['auto', '1', '2', '3'])
})

test('a level that moves redraws the drawing with no call', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  let percent = 30
  on('session.usage', () => ({ value: { startedAt: 1000, context: { tokens: percent * 10_000, window: 1_000_000, percent }, rateLimits: [], cost: { usd: 1 } } }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'rivers')
  expect(theme.calls).toEqual(['set rivers'])
  const ui = await $.ui.mount({ plugin: 'skyggn', surface: 'desktop', component: 'Backdrop', requestId: 'backdrop', props: backdropProps('rivers') })
  const source = async () => (await ui.find({ type: 'Svg' }))?.props.source as string | undefined
  const before = await source()
  expect(before?.includes('30%')).toBe(true)
  percent = 70
  await $.session.measure({ context: { tokens: 700_000, window: 1_000_000, percent: 70 }, rateLimits: [], cost: { usd: 1 }, changed: ['context'] })
  expect((await source())?.includes('70%')).toBe(true)
  expect(theme.calls).toEqual(['set rivers'])
})

test('a labels press and a copies press redraw the drawing with no call; a palette press does not', LONG, async ($, on) => {
  engine(on)
  // Figures told, so that a shared place draws them where the idea's own does not.
  on('session.usage', () => ({ value: { startedAt: 1000, context: { tokens: 470_000, window: 1_000_000, percent: 47 }, rateLimits: [{ kind: 'seven_day', percentUsed: 63, resetsAt: '2031-01-06T09:00:00Z' }], cost: { usd: 1 } } }))
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  const ui = await $.ui.mount({ plugin: 'skyggn', surface: 'desktop', component: 'Backdrop', requestId: 'backdrop', props: backdropProps('aurora') })
  const source = async () => (await ui.find({ type: 'Svg' }))?.props.source as string | undefined
  const first = await source()
  expect(first?.includes('47%'), 'figures drawn').toBe(true)
  await drive($, pane, { do: 'labels', place: 'top' })
  const second = await source()
  expect(second !== first, 'labels changed the drawing').toBe(true)
  await drive($, pane, { do: 'copies', value: '1' })
  const third = await source()
  expect(third !== second, 'copies changed the drawing').toBe(true)
  await drive($, pane, { do: 'palette', value: 'ember' })
  expect((await source()) === third).toBe(true)
  expect(theme.calls).toEqual(['set aurora'])
})

test('a pick while a demo is on show is the thread\'s own and is kept', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  const seen = store(on)
  askedIds(on)
  const w = chosenWrites(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  expect(theme.calls).toEqual(['set aurora'])
  expect(last(w)).toEqual({ backdrop: 'aurora' })
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'aurora' }]])
})

// ---------- the backdrop's colors ----------

// The Backdrop's drawing of a scene as a mounted one hands it, or undefined when the mod passes it on.
async function backdropOf($: any, scene: string): Promise<string | undefined> {
  const ui = await $.ui.mount({ plugin: 'skyggn', surface: 'desktop', component: 'Backdrop', requestId: 'backdrop', props: backdropProps(scene) })
  const svg = await ui.find({ type: 'Svg' })
  await ui.unmount()
  return svg?.props.source
}
// The picture an idea must be with no figures told, at its own place and count, its layer at its own: in its own pair, or
// the palette's.
const drawingOf = (idea: Idea, palette?: string) => underIts(idea, drawIdea(idea, dataOfShown({ windows: [] }, 0), { place: 'own', copies: 'auto', ...(palette ? { pair: { stronger: palette } } : {}) }))

test('a colors press and a palette press at palette each set the standing idea again, after the pick is written', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  const seen = store(on)
  askedIds(on)
  chosenWrites(on, theme.calls)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  expect(await rows(pane)).toEqual({ menu: 'aurora', labels: 'own', copies: 'auto', colors: 'own', ending: 'make' })
  expect(await backdropOf($, 'aurora')).toBe(drawingOf('aurora'))
  await drive($, pane, { do: 'colors', value: 'palette' })
  await drive($, pane, { do: 'palette', value: 'ember' })
  expect(theme.calls).toEqual(['set aurora', 'write chosen', 'write chosen', 'set aurora', 'write chosen', 'set aurora'])
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'aurora', colors: 'palette', palette: 'ember' }]])
  expect((await rows(pane)).colors).toBe('palette')
  const source = await backdropOf($, 'aurora')
  expect(source === drawingOf('aurora', 'ember'), 'the Backdrop is not drawn in ember').toBe(true)
  expect(source === drawingOf('aurora'), 'the Backdrop is still drawn in its own').toBe(false)
})

test('a palette press sets nothing with colors at its own by default, and leaves the drawing as it was', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  const before = await backdropOf($, 'aurora')
  expect(before).toBe(drawingOf('aurora'))
  await drive($, pane, { do: 'palette', value: 'ember' })
  expect(theme.calls).toEqual(['set aurora'])
  expect(await backdropOf($, 'aurora')).toBe(before)
})

test('a press of its own wins over the option palette: a palette press then sets nothing and draws its own', { options: { backdropColors: 'palette' } }, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  // Reached: the option alone draws the palette's pair (grid, the palette option's default).
  expect((await rows(pane)).colors).toBe('palette')
  expect(await backdropOf($, 'aurora')).toBe(drawingOf('aurora', 'grid'))
  await drive($, pane, { do: 'colors', value: 'own' })
  expect(theme.calls).toEqual(['set aurora', 'set aurora'])
  const before = await backdropOf($, 'aurora')
  expect(before).toBe(drawingOf('aurora'))
  await drive($, pane, { do: 'palette', value: 'ember' })
  expect(theme.calls).toEqual(['set aurora', 'set aurora'])
  expect(await backdropOf($, 'aurora')).toBe(before)
})

test('a palette press at palette sets nothing with no idea picked, nor after off', { options: { backdropColors: 'palette' } }, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await drive($, pane, { do: 'palette', value: 'ember' })
  expect(theme.calls).toEqual([])
  expect(await rows(pane)).toEqual({ menu: 'off', ending: 'make' })
  expect(await backdropOf($, 'aurora')).toBe(undefined)
  // Presence: with an idea standing the same press sets it again; after off it sets nothing.
  await pick($, pane, 'aurora')
  await drive($, pane, { do: 'palette', value: 'lit' })
  expect(theme.calls).toEqual(['set aurora', 'set aurora'])
  await pick($, pane, 'off')
  await drive($, pane, { do: 'palette', value: 'mono' })
  expect(theme.calls).toEqual(['set aurora', 'set aurora', 'clear'])
  expect(await rows(pane)).toEqual({ menu: 'off', ending: 'make' })
  expect(await backdropOf($, 'aurora')).toBe(undefined)
})

test('a palette press at palette sets nothing while the start\'s refused put-back leaves no idea of skyggn\'s standing', { options: { backdrop: 'plumb', backdropColors: 'palette' } }, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'refused')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set plumb'])
  theme.answer = 'stands'
  const pane = await foldOpen($)
  await drive($, pane, { do: 'palette', value: 'ember' })
  expect(theme.calls).toEqual(['set plumb'])
  expect(await rows(pane)).toEqual({ menu: 'off', ending: 'make' })
  // Presence: a pick of plumb now stands, and the same press then sets it again.
  await pick($, pane, 'plumb')
  await drive($, pane, { do: 'palette', value: 'lit' })
  expect(theme.calls).toEqual(['set plumb', 'set plumb', 'set plumb'])
})

test('a set again that is refused leaves the pick written and the idea standing in the menu', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  theme.answer = 'refused'
  await drive($, pane, { do: 'colors', value: 'palette' })
  expect(theme.calls).toEqual(['set aurora', 'set aurora'])
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'aurora', colors: 'palette' }]])
  expect(await rows(pane)).toEqual({ menu: 'aurora', labels: 'own', copies: 'auto', colors: 'palette', ending: 'make' })
  // The idea still stands for the next press: a palette press sets it again.
  theme.answer = 'stands'
  await drive($, pane, { do: 'palette', value: 'lit' })
  expect(theme.calls).toEqual(['set aurora', 'set aurora', 'set aurora'])
})

test('two colors presses set the standing idea twice, and each keeps the thread\'s entry', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  const seen = store(on, { [KEY]: [['U1', { band: true }]] })
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'eitr')
  const sets = seen.sets.length
  await drive($, pane, { do: 'colors', value: 'palette' })
  expect(theme.calls).toEqual(['set eitr', 'set eitr'])
  expect(seen.sets.length).toBe(sets + 1)
  expect(seen.held[KEY]).toEqual([['U1', { band: true }], ['T1', { backdrop: 'eitr', colors: 'palette' }]])
  await drive($, pane, { do: 'colors', value: 'own' })
  expect(theme.calls).toEqual(['set eitr', 'set eitr', 'set eitr'])
  expect(seen.sets.length).toBe(sets + 2)
  expect(seen.held[KEY]).toEqual([['U1', { band: true }], ['T1', { backdrop: 'eitr', colors: 'own' }]])
})

// ---------- another mod's theme ----------

// The engine asks for a Backdrop of another plugin only while that plugin's theme stands, so from then on no idea of
// skyggn's stands: no press of colors, of the palette or of off sets or clears anything until an idea is picked
// again, and the fold's next drawing shows off with the rows under it hidden. A fold drawn before still shows the
// idea and its colors row until then (nothing is written when the Backdrop is asked for), so a press on that row is
// one a person can make.
async function anotherStands($: any) {
  const ui = await $.ui.mount({ plugin: 'skyggn', surface: 'desktop', component: 'Backdrop', requestId: 'other', props: backdropProps('glow', 'other') })
  expect(await ui.find({ type: 'Svg' }), 'another mod\'s Backdrop is drawn by skyggn').toBe(undefined)
  await ui.unmount()
}

test('while another mod\'s theme stands a colors press, a palette press at palette and off set and clear nothing, and the rows hide', async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  await drive($, pane, { do: 'colors', value: 'palette' })
  // Reached: with aurora standing, the same presses set it again.
  expect(theme.calls).toEqual(['set aurora', 'set aurora'])
  await anotherStands($)
  await drive($, pane, { do: 'colors', value: 'own' })
  expect(await rows(pane)).toEqual({ menu: 'off' })
  await drive($, pane, { do: 'palette', value: 'ember' })
  await pick($, pane, 'off')
  expect(theme.calls).toEqual(['set aurora', 'set aurora'])
  expect(await rows(pane)).toEqual({ menu: 'off', ending: 'make' })
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'off', colors: 'own', palette: 'ember' }]])
  // A pick of an idea takes the theme again, and the presses set it again from then on.
  await pick($, pane, 'rivers')
  await drive($, pane, { do: 'colors', value: 'palette' })
  await drive($, pane, { do: 'palette', value: 'lit' })
  expect(theme.calls).toEqual(['set aurora', 'set aurora', 'set rivers', 'set rivers', 'set rivers'])
  expect(await rows(pane)).toEqual({ menu: 'rivers', labels: 'own', copies: 'auto', colors: 'palette', ending: 'make' })
})

test('while another mod\'s theme stands after the start\'s put-back, a palette press at palette sets nothing', { options: { backdrop: 'eitr', backdropColors: 'palette' } }, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  expect((await rows(pane)).menu).toBe('eitr')
  await anotherStands($)
  await drive($, pane, { do: 'palette', value: 'mono' })
  expect(theme.calls).toEqual(['set eitr'])
  expect(await rows(pane)).toEqual({ menu: 'off', ending: 'make' })
})

// ---------- the default for new threads ----------

const DEFAULT = 'look-default-1'

test('a new thread starts from a default made in another: its first theme call sets the default\'s idea, not the option\'s', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  store(on, { [DEFAULT]: { backdrop: 'aurora', labels: 'top', copies: 2, colors: 'palette', palette: 'lit', band: true, pane: false } })
  askedIds(on)
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set aurora'])
  const pane = await foldOpen($)
  expect(await rows(pane)).toEqual({ menu: 'aurora', colors: 'palette', labels: 'top', copies: '2', ending: 'forget' })
  expect(await backdropOf($, 'aurora')).toBe(underIts('aurora', drawIdea('aurora', dataOfShown({ windows: [] }, 0), { place: 'top', copies: 2, pair: { stronger: 'lit' } })))
})

test('make default compares only the rows the fold shows: labels picked, then the backdrop off, show none', async ($, on) => {
  engine(on)
  themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  await drive($, pane, { do: 'labels', place: 'top' })
  expect(await rows(pane)).toEqual({ menu: 'aurora', colors: 'own', labels: 'top', copies: 'auto', ending: 'make' })
  await pick($, pane, 'off')
  expect(await rows(pane)).toEqual({ menu: 'off' })
})

test('make default compares no backdrop row while another mod\'s theme stands: the menu shows off', async ($, on) => {
  engine(on)
  themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  expect((await rows(pane)).ending).toBe('make')
  await anotherStands($)
  // A press that draws the fold again, with the colors row's own value.
  await drive($, pane, { do: 'colors', value: 'own' })
  expect(await rows(pane)).toEqual({ menu: 'off' })
})

test('make default with an idea standing saves the backdrop\'s rows over the record\'s and sets no theme: the Backdrop is drawn as it was', LONG, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  const seen = store(on)
  askedIds(on)
  const w = chosenWrites(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  await drive($, pane, { do: 'labels', place: 'top' })
  const before = await backdropOf($, 'aurora')
  const writes = w.length
  // Another thread saves the backdrop's rows at values this thread does not draw.
  seen.held[DEFAULT] = { backdrop: 'eitr', colors: 'palette', labels: 'foot', copies: 3 }
  await drive($, pane, { do: 'make-default', keys: [] })
  // With them, every other row the fold shows as this thread draws it: the pane picture's three at
  // their built-ins, the token scale on, every token counted, the floor's motion on.
  expect(seen.held[DEFAULT]).toEqual({ backdrop: 'aurora', colors: 'own', layer: 'own', life: 'auto', idle: false, labels: 'top', extras: ['reset'], copies: 'auto', band: false, bandColors: 'pane', pane: true, palette: 'grid', scale: true, fresh: false, motion: true })
  expect(theme.calls).toEqual(['set aurora'])
  expect(w.length).toBe(writes)
  expect(await backdropOf($, 'aurora')).toBe(before)
  expect(await rows(pane)).toEqual({ menu: 'aurora', colors: 'own', labels: 'top', copies: 'auto', ending: 'forget' })
  // forget default then keeps the idea as this thread's own pick: no theme call, the same drawing.
  await drive($, pane, { do: 'forget-default' })
  expect(seen.held[DEFAULT]).toBe(null)
  expect(theme.calls).toEqual(['set aurora'])
  expect(await backdropOf($, 'aurora')).toBe(before)
  expect(await rows(pane)).toEqual({ menu: 'aurora', colors: 'own', labels: 'top', copies: 'auto', ending: 'make' })
})

test('a thread\'s entry from an older version holding colors at palette shows backdrop colors as pane', async ($, on) => {
  engine(on)
  themeFakes(on, 'stands')
  store(on, { [KEY]: [['T1', { band: true, pane: false, palette: 'lit', backdrop: 'aurora', labels: 'top', copies: 2, colors: 'palette' }]] })
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  expect(laid(keyed(await pane.drawn(), 'look-tint'))).toBe('    backdrop colors: as pane ▾')
  expect(await backdropOf($, 'aurora')).toBe(underIts('aurora', drawIdea('aurora', dataOfShown({ windows: [] }, 0), { place: 'top', copies: 2, pair: { stronger: 'lit' } })))
})

test('a thread\'s entry that holds the look whole but no key of a layer: every pick draws as kept, the idea\'s own layer plays over it, and the store is not written', LONG, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  on('session.usage', () => ({ value: { startedAt: 1000, context: { window: 1_000_000, tokens: 470_000, percent: 47 }, rateLimits: [{ kind: 'seven_day', percentUsed: 63 }], cost: { usd: 1 } } }))
  const entry = {
    band: true, pane: false, palette: 'custom', backdrop: 'aurora', labels: 'top', copies: 3, extras: ['reset', 'tokens'], colors: 'custom', bandColors: 'custom', context: 'teal', week: 'rose',
    bandAccent: 'lime', bandWorkflow: 'violet', paneAccent: 'sky', paneUsage: 'gold', paneWorkflow: 'indigo', scale: false, fresh: true, motion: false,
  }
  const seen = store(on, { [KEY]: [['T1', entry]] })
  askedIds(on)
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set aurora'])
  const data = { context: 47, window: 1_000_000, parts: [], windows: [{ kind: 'seven_day', used: 63 }], agents: [], workflows: 0, history: [] }
  const drawn = drawIdea('aurora', data, { place: 'top', copies: 3, details: ['reset', 'tokens'], pair: { custom: ['teal', 'rose'] } })
  const { layer, values, source } = await layerNow($, 'aurora')
  expect(source === underIts('aurora', drawn), 'not the picture of the picks kept').toBe(true)
  expect([layer, values?.life, values?.busy, values?.ask]).toEqual(['aurora', 2, 0, 0])
  const pane = await foldOpen($)
  const tree = await pane.drawn()
  expect(['look-labels', 'look-copies-pick', 'look-tint-pick', 'look-layer-pick', 'look-life-pick'].map(key => (keyed(tree, key) as { props: { value: string } } | undefined)?.props.value)).toEqual(['top', '3', 'custom', 'own', 'auto'])
  expect(seen.sets).toEqual([])
  expect(seen.held).toEqual({ [KEY]: [['T1', entry]] })
  await pane.unmount()
})

// ---------- the backdrop in a palette by name or in picked hues ----------

// The figures the engine answers: the context at 47% and the week at 63%, so both readings are drawn; and each
// write of what the foot shows, the last of which the Backdrop draws, with each write of the thread's presses noted.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function told(on: any, noted?: string[]) {
  const shown: unknown[] = []
  const now = { startedAt: 1000, context: { tokens: 470_000, window: 1_000_000, percent: 47 }, rateLimits: [{ kind: 'seven_day', percentUsed: 63, resetsAt: '2031-01-06T09:00:00Z' }], cost: { usd: 1 } }
  on('session.usage', () => ({ value: now }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  on('state.set', (_: any, e: any, next: any) => {
    if (e.key === 'usageShown') shown.push(e.value && typeof e.value === 'object' && 'shape' in e.value ? e.value.value : e.value)
    if (e.key === 'chosen') noted?.push('write chosen')
    return next(e)
  })
  // The picture an idea must be with those figures, at its own place and count, its layer at its own, in the pair named.
  return (idea: Idea, pair: Pair) => underIts(idea, drawIdea(idea, dataOfShown((shown[shown.length - 1] ?? { windows: [] }) as Parameters<typeof dataOfShown>[0], shownTime(10_000_000)), { place: 'own', copies: 'auto', pair }))
}
// A row of hue dots: the hue each of its eight Buttons names, the one drawn as the primary Button, and each dot's color.
function dotsOf(tree: unknown, key: string): { hues: string[]; picked: string[]; colors: string[] } {
  const row = keyed(tree, `look-hue-${key}`) as { children: { type?: string; props: Record<string, unknown>; children: { props: Record<string, unknown> }[] }[] }
  const buttons = row.children.filter(kid => kid.type === 'Button')
  return {
    hues: buttons.map(b => String(b.props.label)),
    picked: buttons.filter(b => b.props.variant === 'primary').map(b => String(b.props.label)),
    colors: buttons.map(b => String(b.children[0]?.props.color)),
  }
}

test('backdrop colors at custom: a context color and a week color row of dots under it, each starting at the idea\'s nearest hues; a dot press sets the idea again and draws it in the hue pressed; a dot the other row holds swaps the two', LONG, async ($, on) => {
  engine(on)
  const theme = themeFakes(on, 'stands')
  const drawnIn = told(on, theme.calls)
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  await drive($, pane, { do: 'colors', value: 'custom' })
  let tree = await pane.drawn()
  const ROWS = /^look-(backdrop|tint|hue-context|hue-week|layer|life|idle|scene|copies)$/
  expect(keysOf(tree).filter(k => ROWS.test(k)).map(key => laid(keyed(tree, key)).trimEnd())).toEqual([
    '    backdrop: aurora ▾',
    '    backdrop colors: custom ▾',
    `    context color   ${HUE_NAMES.map(hue => `[ ${hue} ]`).join(' ')}`,
    `    week color      ${HUE_NAMES.map(hue => `[ ${hue} ]`).join(' ')}`,
    LAYER_ROW,
    LIFE_ROW(),
    IDLE_ROW,
    '    labels: in the picture ▾',
    '    text copies: auto ▾',
  ])
  expect([dotsOf(tree, 'context').picked, dotsOf(tree, 'week').picked]).toEqual([['mint'], ['rose']])
  // Each dot is the color the idea's reading takes in that hue.
  expect(dotsOf(tree, 'context').colors).toEqual(HUE_NAMES.map(hue => ownDot('aurora', 'context', hue)))
  expect(dotsOf(tree, 'week').colors).toEqual(HUE_NAMES.map(hue => ownDot('aurora', 'week', hue)))
  expect(await backdropOf($, 'aurora') === drawnIn('aurora', { custom: ['mint', 'rose'] }), 'not drawn in mint and rose').toBe(true)
  expect(theme.calls).toEqual(['set aurora', 'write chosen', 'write chosen', 'set aurora'])
  // A free hue: the context alone moves, the idea is set again after the pick is written, and drawn in it.
  const before = await backdropOf($, 'aurora')
  await drive($, pane, { do: 'hue', key: 'context', value: 'sky' })
  expect(theme.calls.slice(4)).toEqual(['write chosen', 'set aurora'])
  const after = await backdropOf($, 'aurora')
  expect(after === before, 'the Backdrop did not change at the dot press').toBe(false)
  expect(after === drawnIn('aurora', { custom: ['sky', 'rose'] }), 'not drawn in sky and rose').toBe(true)
  // The week pressed at sky, which the context holds: the two swap, both written, set again once.
  await drive($, pane, { do: 'hue', key: 'week', value: 'sky' })
  expect(theme.calls.slice(6)).toEqual(['write chosen', 'set aurora'])
  tree = await pane.drawn()
  expect([dotsOf(tree, 'context').picked, dotsOf(tree, 'week').picked]).toEqual([['rose'], ['sky']])
  expect(await backdropOf($, 'aurora') === drawnIn('aurora', { custom: ['rose', 'sky'] }), 'not drawn in rose and sky').toBe(true)
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'aurora', colors: 'custom', context: 'rose', week: 'sky' }]])
})

test('each idea starts custom at its own nearest hues: aurora mint and rose, eitr mint and gold, blek indigo and gold, the others sky and gold', async ($, on) => {
  engine(on)
  const drawnIn = told(on)
  themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'rivers')
  await drive($, pane, { do: 'colors', value: 'custom' })
  const seen: string[] = []
  for (const idea of IDEAS) {
    await pick($, pane, idea)
    const tree = await pane.drawn()
    seen.push(`${idea} ${dotsOf(tree, 'context').picked.join('')} ${dotsOf(tree, 'week').picked.join('')}`)
    const [context, week] = [dotsOf(tree, 'context').picked[0], dotsOf(tree, 'week').picked[0]] as [Hue, Hue]
    expect(await backdropOf($, idea) === drawnIn(idea, { custom: [context, week] }), `${idea} not drawn in ${context} and ${week}`).toBe(true)
  }
  expect(seen).toEqual(['rivers sky gold', 'aurora mint rose', 'plumb sky gold', 'eitr mint gold', 'frost sky gold', 'fimbul sky gold', 'blek indigo gold'])
})

test('a palette by name draws the idea at the stronger of the two, and a press of pane colors leaves it as it is', async ($, on) => {
  engine(on)
  const drawnIn = told(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  await drive($, pane, { do: 'colors', value: 'hologram' })
  expect(laid(keyed(await pane.drawn(), 'look-tint'))).toBe('    backdrop colors: hologram ▾')
  expect(await backdropOf($, 'aurora') === drawnIn('aurora', { stronger: 'hologram' }), 'not drawn at the stronger of hologram and its own').toBe(true)
  await drive($, pane, { do: 'palette', value: 'ember' })
  expect(theme.calls).toEqual(['set aurora', 'set aurora'])
  expect(await backdropOf($, 'aurora') === drawnIn('aurora', { stronger: 'hologram' }), 'not drawn at the stronger of hologram and its own').toBe(true)
})

// The backdrop's colors row as laid out, the color of each dot its note shows, and whether every word of the note is dim.
type Drawn = { type?: string; props: Record<string, unknown>; children: Drawn[] }
function tintNote(tree: unknown): { said: string; dots: unknown[]; isDim: boolean } {
  const parts = ((keyed(tree, 'look-tint-note') as Drawn | undefined)?.children[0]?.children ?? [])
  return { said: laid(keyed(tree, 'look-tint')).trimEnd(), dots: parts.filter(part => laid(part) === '●').map(part => part.props.color), isDim: parts.every(part => laid(part) === '●' || part.props.dimColor === true) }
}

test('backdrop colors as pane follow the pane as it stands: a palette, the option\'s, or its picked accent and usage; only a dot the drawing is in sets the idea again', { options: { palette: 'ember' }, timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  const drawnIn = told(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  await drive($, pane, { do: 'colors', value: 'palette' })
  // The pane at the option's palette, picked by no press here: no note.
  expect(await backdropOf($, 'aurora') === drawnIn('aurora', { stronger: 'ember' }), 'not drawn at the stronger of ember and its own').toBe(true)
  expect(laid(keyed(await pane.drawn(), 'look-tint'))).toBe('    backdrop colors: as pane ▾')
  await drive($, pane, { do: 'palette', value: 'custom' })
  expect(theme.calls).toEqual(['set aurora', 'set aurora', 'set aurora'])
  expect(await backdropOf($, 'aurora') === drawnIn('aurora', { custom: ['teal', 'gold'] }), 'not drawn in teal and gold').toBe(true)
  // The pane in picked hues: a dim note names its accent and usage, each its dot as the idea draws that reading.
  expect(tintNote(await pane.drawn())).toEqual({ said: '    backdrop colors: as pane ▾  ● teal and ● gold, from the pane', dots: [ownDot('aurora', 'context', 'teal'), ownDot('aurora', 'week', 'gold')], isDim: true })
  // The pane's accent and usage are what the backdrop is drawn in: each press sets it again.
  await drive($, pane, { do: 'hue', key: 'paneAccent', value: 'sky' })
  await drive($, pane, { do: 'hue', key: 'paneUsage', value: 'rose' })
  expect(theme.calls).toEqual(['set aurora', 'set aurora', 'set aurora', 'set aurora', 'set aurora'])
  expect(await backdropOf($, 'aurora') === drawnIn('aurora', { custom: ['sky', 'rose'] }), 'not drawn in sky and rose').toBe(true)
  expect(tintNote(await pane.drawn())).toEqual({ said: '    backdrop colors: as pane ▾  ● sky and ● rose, from the pane', dots: [ownDot('aurora', 'context', 'sky'), ownDot('aurora', 'week', 'rose')], isDim: true })
  // The pane's workflow and the prompt's hues are not: no call, the same drawing.
  const before = await backdropOf($, 'aurora')
  await drive($, pane, { do: 'hue', key: 'paneWorkflow', value: 'lime' })
  await drive($, pane, { do: 'band-colors', value: 'custom' })
  await drive($, pane, { do: 'hue', key: 'bandAccent', value: 'gold' })
  expect(theme.calls.length).toBe(5)
  expect(await backdropOf($, 'aurora') === before, 'the Backdrop moved').toBe(true)
  // A swap that moves the accent sets it again once.
  await drive($, pane, { do: 'hue', key: 'paneWorkflow', value: 'sky' })
  expect(theme.calls.length).toBe(6)
  expect(await backdropOf($, 'aurora') === drawnIn('aurora', { custom: ['lime', 'rose'] }), 'not drawn in lime and rose').toBe(true)
})

test('with backdrop colors at its own, a dot press of the pane sets nothing and moves nothing', async ($, on) => {
  engine(on)
  const drawnIn = told(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'eitr')
  await drive($, pane, { do: 'palette', value: 'custom' })
  await drive($, pane, { do: 'hue', key: 'paneAccent', value: 'rose' })
  await drive($, pane, { do: 'hue', key: 'paneUsage', value: 'lime' })
  expect(theme.calls).toEqual(['set eitr'])
  expect(await backdropOf($, 'eitr') === drawnIn('eitr', 'own'), 'not drawn in its own').toBe(true)
})

// Each press, how many times it sets the idea again, and the pair the idea is drawn in after it. The drawing never
// moves without a set again, and a set again comes only for a press that moved a hue the drawing is in.
test('each dot press sets the idea again exactly when it moved a hue the drawing is in, and the drawing moves exactly then; a dot already in force moves nothing', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  const drawnIn = told(on)
  const theme = themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'plumb')
  const dot = (key: string, value: Hue): Act => ({ do: 'hue', key, value })
  const PRESSES: [Act, number, Pair][] = [
    [{ do: 'colors', value: 'lit' }, 1, { stronger: 'lit' }],
    // The backdrop at lit by name: the pane's colors and dots are not in its drawing.
    [{ do: 'palette', value: 'custom' }, 0, { stronger: 'lit' }],
    [dot('paneAccent', 'rose'), 0, { stronger: 'lit' }],
    [{ do: 'colors', value: 'palette' }, 1, { custom: ['rose', 'gold'] }],
    [dot('paneWorkflow', 'lime'), 0, { custom: ['rose', 'gold'] }],
    // The workflow pressed at the usage's gold: the usage takes lime, which the drawing is in.
    [dot('paneWorkflow', 'gold'), 1, { custom: ['rose', 'lime'] }],
    [{ do: 'band-colors', value: 'custom' }, 0, { custom: ['rose', 'lime'] }],
    [dot('bandAccent', 'rose'), 0, { custom: ['rose', 'lime'] }],
    [dot('bandWorkflow', 'teal'), 0, { custom: ['rose', 'lime'] }],
    [{ do: 'colors', value: 'custom' }, 1, { custom: ['sky', 'gold'] }],
    [dot('context', 'indigo'), 1, { custom: ['indigo', 'gold'] }],
    [dot('week', 'indigo'), 1, { custom: ['gold', 'indigo'] }],
    // The same dot again: the week has it already.
    [dot('week', 'indigo'), 0, { custom: ['gold', 'indigo'] }],
    [dot('paneUsage', 'mint'), 0, { custom: ['gold', 'indigo'] }],
  ]
  const faults: string[] = []
  for (const [act, sets, pair] of PRESSES) {
    const at = theme.calls.length
    const before = await backdropOf($, 'plumb')
    await drive($, pane, act)
    const after = await backdropOf($, 'plumb')
    const said = JSON.stringify(act)
    if (theme.calls.length - at !== sets) faults.push(`${said}: ${theme.calls.length - at} sets, not ${sets}`)
    if (after !== drawnIn('plumb', pair)) faults.push(`${said}: not drawn in ${JSON.stringify(pair)}`)
    if (after !== before && theme.calls.length === at) faults.push(`${said}: the drawing moved with no set`)
  }
  expect(faults).toEqual([])
})

test('a hue kept for one reading that the next idea takes as its own for the other: that other takes the idea\'s own for the first, so the two never share one', async ($, on) => {
  engine(on)
  const drawnIn = told(on)
  themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'aurora')
  await drive($, pane, { do: 'colors', value: 'custom' })
  // Gold is free on aurora, whose week is rose; rivers' own week is gold, and its own context sky.
  await drive($, pane, { do: 'hue', key: 'context', value: 'gold' })
  await pick($, pane, 'rivers')
  const tree = await pane.drawn()
  expect([dotsOf(tree, 'context').picked, dotsOf(tree, 'week').picked]).toEqual([['gold'], ['sky']])
  expect(await backdropOf($, 'rivers') === drawnIn('rivers', { custom: ['gold', 'sky'] }), 'not drawn in gold and sky').toBe(true)
})

test('forget default takes no hue of the backdrop while its colors are not custom: custom then starts at the nearest hues of the idea drawn', async ($, on) => {
  engine(on)
  themeFakes(on, 'stands')
  const seen = store(on, { [DEFAULT]: { backdrop: 'aurora' } })
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await drive($, pane, { do: 'forget-default' })
  const kept = (seen.held[KEY] as [string, Record<string, unknown>][])[0]![1]
  expect([kept.backdrop, kept.colors, 'context' in kept, 'week' in kept]).toEqual(['aurora', 'own', false, false])
  await pick($, pane, 'plumb')
  await drive($, pane, { do: 'colors', value: 'custom' })
  const tree = await pane.drawn()
  expect([dotsOf(tree, 'context').picked, dotsOf(tree, 'week').picked]).toEqual([['sky'], ['gold']])
})

test('an older thread\'s colors at palette with no palette of its own draws the idea at the stronger of its own and the option\'s palette', { options: { palette: 'ember' } }, async ($, on) => {
  engine(on)
  const drawnIn = told(on)
  themeFakes(on, 'stands')
  store(on, { [KEY]: [['T1', { backdrop: 'aurora', colors: 'palette' }]] })
  askedIds(on)
  await start($, 'desktop')
  expect(await backdropOf($, 'aurora') === drawnIn('aurora', { stronger: 'ember' }), 'not drawn at the stronger of ember and its own').toBe(true)
})

for (const value of ['custom', 'lit', 'hologram']) {
  test(`the backdropColors option at ${value} is read as its own: the option takes its own or as pane alone`, { options: { backdrop: 'aurora', backdropColors: value } }, async ($, on) => {
    engine(on)
    const drawnIn = told(on)
    themeFakes(on, 'stands')
    store(on)
    askedIds(on)
    await start($, 'desktop')
    const pane = await foldOpen($)
    expect(laid(keyed(await pane.drawn(), 'look-tint'))).toBe('    backdrop colors: its own ▾')
    expect(await backdropOf($, 'aurora') === drawnIn('aurora', 'own'), 'not drawn in its own').toBe(true)
  })
}

// ---------- the extra labels row ----------

// The figures the engine answers: a five-hour window or not, the week or not, each window with its own reset time to
// come, none, or one already past; and the context: with its breakdown, its room kept free before it compacts or not and
// its parts or not; with neither, the context and its window with no breakdown; or no context at all.
type Resets = 'told' | 'none' | 'past'
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function windows(on: any, hasFive: boolean, hasWeek = true, hasRoom = true, hasParts = true, hasContext = true, fiveResets: Resets = 'told', weekResets: Resets = fiveResets) {
  const at = (resets: Resets, iso: string) => (resets === 'told' ? { resetsAt: iso } : resets === 'past' ? { resetsAt: '1970-01-01T01:00:00Z' } : {})
  const rateLimits = [...(hasFive ? [{ kind: 'five_hour', percentUsed: 40, ...at(fiveResets, '2031-01-01T14:30:00Z') }] : []), ...(hasWeek ? [{ kind: 'seven_day', percentUsed: 63, ...at(weekResets, '2031-01-06T09:00:00Z') }] : [])]
  const category = (name: string, tokens: number, kind = 'used') => ({ name, tokens, color: 'x', isDeferred: false, kind })
  const used = hasParts ? 470_000 : 0
  const room = hasRoom ? 33_000 : 0
  const breakdown = { categories: [...(hasParts ? [category('Messages', used)] : []), ...(hasRoom ? [category('Autocompact buffer', room, 'buffer')] : []), category('Free space', 1_000_000 - used - room, 'free')], totalTokens: used, maxTokens: 1_000_000, rawMaxTokens: 1_000_000, autocompactSource: 'model-default', percentage: used / 10_000, gridRows: [], model: 'm', memoryFiles: [], mcpTools: [], agents: [], isAutoCompactEnabled: hasRoom, apiUsage: null }
  const context = { tokens: 470_000, window: 1_000_000, percent: 47, ...(hasParts || hasRoom ? { breakdown } : {}) }
  on('session.usage', () => ({ value: { startedAt: 1000, ...(hasContext ? { context } : {}), rateLimits, cost: { usd: 1 } } }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
}
// The extra labels row as the terminal lays it out; every word it lists after the name, each read by the word it says
// (`5h` read as `five`), in order, with its box (`☑` with U+FE0E, its text form, or `☐`) and its word, the two parted
// by one cell no line breaks; the words a press reaches (each a Button), those drawn bright, and those whose box is
// ticked; whether every word no press reaches is dim italic Text, and whether no Button is italic; whether every dot
// between them is a dim `·`; and the note under it ('' where none stands), and whether it is dim. The kit keeps no key
// on a Text, so the words are read by their place: after the name, every other child, the dim dots between them.
type Item = { type?: string; props: Record<string, unknown>; children?: unknown[] }
type Row = { line: string; words: string[]; pressable: string[]; bright: string[]; ticked: string[]; isRestDim: boolean; isRestItalic: boolean; isButtonItalic: boolean; areDotsDim: boolean; note: string; isNoteDim: boolean }
// Whether an element or any part of it is italic.
const isItalicIn = (kid: Item): boolean => (kid.props.italic !== undefined && kid.props.italic !== false) || (kid.children ?? []).some(each => typeof each === 'object' && each !== null && 'props' in each && isItalicIn(each as Item))
async function extrasOf(pane: any): Promise<Row> {
  const tree = await pane.drawn()
  const row = keyed(tree, 'look-extras') as { children: Item[] } | undefined
  const items = (row?.children ?? []).slice(1).filter((_, i) => i % 2 === 0)
  const dots = (row?.children ?? []).slice(1).filter((_, i) => i % 2 === 1)
  const said = (kid: Item) => (kid.type === 'Button' ? String(kid.props.label) : laid(kid))
  const wordOf = (kid: Item) => KEYS.find(word => said(kid).endsWith(` ${EXTRA_SAID[word]}`)) ?? `? ${said(kid)}`
  const note = keyed(tree, 'look-extras-note') as { children?: Item[] } | undefined
  const rest = items.filter(kid => kid.type !== 'Button')
  return {
    line: row ? laid(row).trimEnd() : '',
    words: items.map(kid => `${wordOf(kid)} ${said(kid)}`),
    pressable: items.filter(kid => kid.type === 'Button').map(wordOf),
    bright: items.filter(kid => kid.type === 'Button' && kid.props.dimColor !== true).map(wordOf),
    ticked: items.filter(kid => said(kid).startsWith('☑︎ ')).map(wordOf),
    isRestDim: rest.every(kid => kid.type === 'Text' && kid.props.dimColor === true),
    isRestItalic: rest.every(kid => kid.props.italic === true),
    isButtonItalic: items.some(kid => kid.type === 'Button' && isItalicIn(kid)),
    areDotsDim: dots.every(kid => kid.type === 'Text' && kid.props.dimColor === true && laid(kid) === '·'),
    note: note ? laid(note).trim() : '',
    isNoteDim: note === undefined || (note.children ?? []).every(kid => kid.type === 'Text' && kid.props.dimColor === true),
  }
}
// How the row's parts are drawn: every word no press reaches dim italic Text, no Button italic, the dots and the note dim.
const STYLE = { isRestDim: true, isRestItalic: true, isButtonItalic: false, areDotsDim: true, isNoteDim: true }
// The row's words by their keys, in its order; each as the row lists it, with its box (the ticked one in its text form,
// U+FE0E, which a word drawn without it fails), ticked as `ticked` names; and the row's line.
const KEYS = ['reset', 'five', 'tokens', 'breakdown', 'compact']
const boxed = (word: string, ticked: string[]) => `${ticked.includes(word) ? '☑︎' : '☐'} ${EXTRA_SAID[word]}`
const listed = (ticked: string[]) => KEYS.map(word => `${word} ${boxed(word, ticked)}`)
const lineOf = (ticked: string[]) => `    extra labels    ${KEYS.map(word => boxed(word, ticked)).join(' · ')}`
// The words each idea's labels carry at each place, in the row's order, with a five-hour window, the week and the room
// kept free told.
const CARRIED: Record<Idea, Record<string, string[]>> = {
  rivers: { own: ['reset', 'five'], foot: ['reset', 'five'], top: KEYS, split: KEYS },
  aurora: { own: ['reset'], foot: ['reset', 'five'], top: KEYS, split: KEYS },
  plumb: { own: ['reset', 'tokens', 'breakdown', 'compact'], foot: ['reset', 'five'], top: KEYS, split: KEYS },
  eitr: { own: ['reset', 'five'], foot: ['reset', 'five'], top: KEYS, split: KEYS },
  frost: { own: ['reset', 'five'], foot: ['reset', 'five'], top: KEYS, split: KEYS },
  fimbul: { own: ['reset', 'five'], foot: ['reset', 'five'], top: KEYS, split: KEYS },
  blek: { own: ['reset', 'five'], foot: ['reset', 'five'], top: KEYS, split: KEYS },
}
// The extra labels a Backdrop's drawing writes, by their keys, with the figures `windows` answers: every reset word, the
// week's and, in a picture whose 5h writes its own (`hasFiveReset`), the five-hour window's.
const WRITES: Record<string, (line: string) => boolean> = {
  reset: line => /(^|· )resets \S/.test(line),
  five: line => /(^| )5h( |$)/.test(line),
  tokens: line => / of 1M$/.test(line),
  breakdown: line => /^messages \d+%$/.test(line),
  compact: line => line.startsWith('compacts at'),
}
const writtenBy = (svg: string | undefined) => {
  const dark = (svg ?? '').split('<svg class="sk-mode-light"')[0] ?? ''
  const lines = [...dark.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map(found => (found[1] ?? '').replace(/<[^>]*>/g, ''))
  return KEYS.filter(word => lines.some(line => WRITES[word]?.(line)))
}

// Every way the engine can tell what the extra labels need: a five-hour window or not, the week or not, and the
// context: its breakdown with the room kept free and its parts, with the parts alone, with the room alone; the context
// with no breakdown; no context. Each with the reset times to come; and with everything told, each window's reset time
// to come, none or past, the two together or apart.
const CONTEXT_WAYS = [
  { context: 'parts and room', hasRoom: true, hasParts: true, hasContext: true },
  { context: 'parts, no room', hasRoom: false, hasParts: true, hasContext: true },
  { context: 'room, no parts', hasRoom: true, hasParts: false, hasContext: true },
  { context: 'no breakdown', hasRoom: false, hasParts: false, hasContext: true },
  { context: 'no context', hasRoom: false, hasParts: false, hasContext: false },
]
const RESETS: Resets[] = ['told', 'none', 'past']
const WAYS = [
  ...[false, true].flatMap(hasFive => [false, true].flatMap(hasWeek => CONTEXT_WAYS.map(ctx => ({ hasFive, hasWeek, ...ctx, fiveResets: 'told' as Resets, weekResets: 'told' as Resets })))),
  ...RESETS.flatMap(fiveResets => RESETS.filter(weekResets => fiveResets !== 'told' || weekResets !== 'told').map(weekResets => ({ hasFive: true, hasWeek: true, ...CONTEXT_WAYS[0]!, fiveResets, weekResets }))),
]
const RESETS_SAID: Record<Resets, string> = { told: 'to come', none: 'none', past: 'past' }
for (const { hasFive, hasWeek, hasRoom, hasParts, hasContext, context, fiveResets, weekResets } of WAYS) {
  const resets = fiveResets === 'told' && weekResets === 'told' ? 'reset times to come' : fiveResets === weekResets ? (fiveResets === 'none' ? 'no reset time' : 'reset times past') : `the five-hour window's reset time ${RESETS_SAID[fiveResets]} and the week's ${RESETS_SAID[weekResets]}`
  const way = `${hasFive ? 'a' : 'no'} five-hour window, ${hasWeek ? 'a' : 'no'} week, ${resets}, ${context}`
  test(`the extra labels row lists all five words in order with their boxes, every idea and place, with ${way}: a press reaches exactly the words the drawing then writes, the reset too, each other word dim italic, and the note names each of those once and no word drawn`, { timeoutMs: 30_000 }, async ($, on) => {
    engine(on)
    windows(on, hasFive, hasWeek, hasRoom, hasParts, hasContext, fiveResets, weekResets)
    themeFakes(on, 'stands')
    store(on)
    askedIds(on)
    await start($, 'desktop')
    const pane = await foldOpen($)
    // The words a press reaches: those the place carries with what they need told; the reset with the week's reset time
    // to come, or in a picture whose 5h writes its own reset beside that 5h, while it draws and is ticked and the
    // five-hour window's reset time is to come; rivers' own 5h with the week told.
    const offeredAt = (idea: Idea, place: string, ticked: string[]) => {
      const told = (CARRIED[idea][place] ?? []).filter(word => (hasFive || word !== 'five') && (hasRoom || word !== 'compact') && (hasParts || word !== 'breakdown') && (hasContext || word !== 'tokens'))
      const isFiveDrawn = told.includes('five') && (hasWeek || idea !== 'rivers' || place !== 'own')
      return told.filter(word => word !== 'five' || isFiveDrawn).filter(word => word !== 'reset' || (hasWeek && weekResets === 'told') || (hasFiveReset(idea) && place === 'own' && isFiveDrawn && ticked.includes('five') && fiveResets === 'told'))
    }
    const faults: string[] = []
    // The row's words, the ones a press reaches, its boxes and its note.
    const look = async (at: string, offered: string[], ticked: string[]) => {
      const row = await extrasOf(pane)
      if (row.line !== lineOf(ticked)) faults.push(`${at}: the line ${row.line}`)
      if (row.words.join() !== listed(ticked).join()) faults.push(`${at}: the words ${row.words.join()}`)
      if (row.pressable.join() !== offered.join()) faults.push(`${at}: pressable ${row.pressable.join()}, offered ${offered.join()}`)
      if (row.bright.join() !== offered.filter(word => ticked.includes(word)).join()) faults.push(`${at}: bright ${row.bright.join()}`)
      if (row.ticked.join() !== ticked.join()) faults.push(`${at}: ticked ${row.ticked.join()}`)
      if (!row.isRestDim) faults.push(`${at}: a word no press reaches is not dim Text`)
      if (!row.isRestItalic) faults.push(`${at}: a word no press reaches is not italic`)
      if (row.isButtonItalic) faults.push(`${at}: a word a press reaches is italic`)
      if (!row.areDotsDim) faults.push(`${at}: a dot is not a dim ·`)
      if (!row.isNoteDim) faults.push(`${at}: the note is not dim`)
      const says = extrasNoteSays(row.note)
      const rest = KEYS.filter(word => !offered.includes(word))
      if (says.some(sentence => sentence.reason === 'none' || sentence.reason.includes('+'))) faults.push(`${at}: a sentence of the note gives no one reason: ${row.note}`)
      if (says.some(sentence => sentence.reason === 'quiet')) faults.push(`${at}: the note is quiet with the figures read: ${row.note}`)
      if (says.some(sentence => sentence.words.length === 0)) faults.push(`${at}: a sentence of the note names no word: ${row.note}`)
      if ((keyed(await pane.drawn(), 'look-extras-note') !== undefined) !== (rest.length > 0)) faults.push(`${at}: the note's line stands with ${rest.length} not drawn`)
      if (rest.some(word => says.filter(sentence => sentence.words.includes(word)).length !== 1)) faults.push(`${at}: a word not drawn is not named once: ${row.note}`)
      if (says.some(sentence => sentence.words.some(word => offered.includes(word)))) faults.push(`${at}: the note names a word drawn: ${row.note}`)
      if ((row.note === '') !== (rest.length === 0)) faults.push(`${at}: the note "${row.note}" with ${rest.length} not drawn`)
      return row
    }
    // At each idea and place, the reset alone ticked, as at first: the words a press reaches are the words the drawing
    // writes once ticked, and the reset, ticked, is written exactly where a press reaches it.
    for (const idea of IDEAS) {
      await pick($, pane, idea)
      for (const place of ['own', 'foot', 'top', 'split'] as const) {
        await drive($, pane, { do: 'labels', place })
        const row = await look(`${idea} ${place}`, offeredAt(idea, place, ['reset']), ['reset'])
        const written = writtenBy(await backdropOf($, idea))
        if (written.join() !== row.pressable.filter(word => word === 'reset').join()) faults.push(`${idea} ${place}: a press reaches ${row.pressable.join()}, with the reset alone ticked the drawing writes ${written.join()}`)
      }
    }
    // Every word a press reaches at the top ticked: then at each idea and place a press reaches exactly the words the
    // drawing writes, and a word ticked that is not drawn there shows its tick, dim and italic.
    await drive($, pane, { do: 'labels', place: 'top' })
    const atTop = (await extrasOf(pane)).pressable
    for (const word of atTop.filter(word => word !== 'reset')) await drive($, pane, { do: 'extra', word })
    const ticks = KEYS.filter(word => word === 'reset' || atTop.includes(word))
    // Reached: every word drawn at the top is ticked, the reset as at first.
    expect((await extrasOf(pane)).ticked).toEqual(ticks)
    for (const idea of IDEAS) {
      await pick($, pane, idea)
      for (const place of ['own', 'foot', 'top', 'split'] as const) {
        await drive($, pane, { do: 'labels', place })
        const row = await look(`${idea} ${place} ticked`, offeredAt(idea, place, ticks), ticks)
        const written = writtenBy(await backdropOf($, idea))
        if (written.join() !== row.pressable.join()) faults.push(`${idea} ${place}: a press reaches ${row.pressable.join()}, the drawing writes ${written.join()}`)
      }
    }
    expect(faults).toEqual([])
    // The row stands between labels and text copies, and the note under it.
    await pick($, pane, 'rivers')
    await drive($, pane, { do: 'labels', place: 'own' })
    const keys = keysOf(await pane.drawn())
    expect(keys.filter(key => ['look-scene', 'look-extras', 'look-extras-note', 'look-copies'].includes(key))).toEqual(['look-scene', 'look-extras', 'look-extras-note', 'look-copies'])
  })
}

// The note's sentences, as the fold says them.
const AT_TOP = (words: string) => `${words} ${words.includes(' and ') ? 'show' : 'shows'} with labels at the top`
const UNDER_WEEK = '5h sits under the week in this picture, and this session reports no week'
const NO_WEEK = 'reset needs the week\'s next reset time, and this session reports none'
const BESIDE = 'reset sits beside 5h in this picture, and 5h is not ticked'

test('with a five-hour window told and no week, rivers\' picture, which hangs 5h under the week, offers neither 5h nor the reset; the top offers 5h and draws it; eitr\'s picture offers 5h, and the reset beside it while 5h is ticked, and draws both, and while 5h is not ticked the note says the reset sits beside it', async ($, on) => {
  engine(on)
  windows(on, true, false)
  themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'rivers')
  expect(await extrasOf(pane)).toEqual({ line: lineOf(['reset']), words: listed(['reset']), pressable: [], bright: [], ticked: ['reset'], ...STYLE, note: `${NO_WEEK}; ${AT_TOP('tokens, breakdown and compact')}; ${UNDER_WEEK}` })
  // Reached: the drawing writes no reset and no 5h.
  expect(writtenBy(await backdropOf($, 'rivers'))).toEqual([])
  await drive($, pane, { do: 'labels', place: 'top' })
  expect(await extrasOf(pane)).toMatchObject({ pressable: ['five', 'tokens', 'breakdown', 'compact'], note: NO_WEEK })
  await drive($, pane, { do: 'extra', word: 'five' })
  expect(writtenBy(await backdropOf($, 'rivers'))).toEqual(['five'])
  // Back in its picture 5h stays ticked, dim and italic, and no press reaches it.
  await drive($, pane, { do: 'labels', place: 'own' })
  expect(await extrasOf(pane)).toEqual({ line: lineOf(['reset', 'five']), words: listed(['reset', 'five']), pressable: [], bright: [], ticked: ['reset', 'five'], ...STYLE, note: `${NO_WEEK}; ${AT_TOP('tokens, breakdown and compact')}; ${UNDER_WEEK}` })
  expect(writtenBy(await backdropOf($, 'rivers'))).toEqual([])
  // In eitr's picture 5h writes its own reset: with 5h ticked both are pressed and drawn.
  await pick($, pane, 'eitr')
  expect(await extrasOf(pane)).toEqual({ line: lineOf(['reset', 'five']), words: listed(['reset', 'five']), pressable: ['reset', 'five'], bright: ['reset', 'five'], ticked: ['reset', 'five'], ...STYLE, note: AT_TOP('tokens, breakdown and compact') })
  expect(writtenBy(await backdropOf($, 'eitr'))).toEqual(['reset', 'five'])
  // 5h turned off: the reset writes nothing there, so no press reaches it, and the note says a tick of 5h brings it.
  await drive($, pane, { do: 'extra', word: 'five' })
  expect(await extrasOf(pane)).toEqual({ line: lineOf(['reset']), words: listed(['reset']), pressable: ['five'], bright: [], ticked: ['reset'], ...STYLE, note: `${BESIDE}; ${AT_TOP('tokens, breakdown and compact')}` })
  expect(writtenBy(await backdropOf($, 'eitr'))).toEqual([])
})

// The quiet: a demo on show, or usage off. No figure is read, the backdrop writes no label, no word is offered, each is
// dim italic Text with its tick shown, and the note is the cause's sentence.
async function quietEverywhere($: any, pane: any, ticked: string[], note: string): Promise<string[]> {
  const faults: string[] = []
  for (const idea of IDEAS) {
    await pick($, pane, idea)
    for (const place of ['own', 'foot', 'top', 'split'] as const) {
      await drive($, pane, { do: 'labels', place })
      const row = await extrasOf(pane)
      const want = { line: lineOf(ticked), words: listed(ticked), pressable: [], bright: [], ticked, ...STYLE, note }
      const keys = Object.keys(want).sort()
      if (JSON.stringify(row, keys) !== JSON.stringify(want, keys) || Object.keys(row).length !== keys.length) faults.push(`${idea} ${place}: ${JSON.stringify(row)}`)
      const written = writtenBy(await backdropOf($, idea))
      if (written.length > 0) faults.push(`${idea} ${place}: the drawing writes ${written.join()}`)
      if (extrasNoteSays(row.note).map(sentence => sentence.reason).join() !== 'quiet') faults.push(`${idea} ${place}: the note "${row.note}"`)
    }
  }
  return faults
}

test('while a demo is on show the backdrop writes no label: no word is offered, each dim italic with its tick kept and shown, and the note says why; after the demo the ticks are pressed and drawn again', { ...LONG, options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  windows(on, true)
  themeFakes(on, 'stands')
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await drive($, pane, { do: 'extra', word: 'five' })
  expect(await extrasOf(pane)).toMatchObject({ pressable: ['reset', 'five'], ticked: ['reset', 'five'] })
  // Reached: the drawing writes both before the demo.
  expect(writtenBy(await backdropOf($, 'rivers'))).toEqual(['reset', 'five'])
  await drive($, pane, { do: 'demo', scenario: 'mixed' })
  if (keyed(await pane.drawn(), 'look-extras') === undefined) await drive($, pane, fold)
  // Reached: the fold stands in the demo, with the row.
  expect(keyed(await pane.drawn(), 'look-extras') === undefined).toBe(false)
  expect(await quietEverywhere($, pane, ['reset', 'five'], QUIET_SAID.demo)).toEqual([])
  // The last idea and place the demo was looked at in stand.
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: IDEAS[IDEAS.length - 1], extras: ['reset', 'five'], labels: 'split' }]])
  await drive($, pane, { do: 'demo-off' })
  if (keyed(await pane.drawn(), 'look-extras') === undefined) await drive($, pane, fold)
  await pick($, pane, 'rivers')
  await drive($, pane, { do: 'labels', place: 'own' })
  expect(await extrasOf(pane)).toMatchObject({ pressable: ['reset', 'five'], ticked: ['reset', 'five'], note: AT_TOP('tokens, breakdown and compact') })
  expect(writtenBy(await backdropOf($, 'rivers'))).toEqual(['reset', 'five'])
})

test('with usage off the backdrop writes no label: no word is offered, each dim italic with its tick shown, and the note says why', { options: { backdrop: 'rivers', usage: false }, timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  windows(on, true)
  themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  // Reached: the row stands.
  expect(keyed(await pane.drawn(), 'look-extras') === undefined).toBe(false)
  expect(await quietEverywhere($, pane, ['reset'], QUIET_SAID.usage)).toEqual([])
})

test('a thread that turns off its last ticked word ticks none: the reset turned off stays off, and the drawing writes no reset', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  windows(on, true)
  themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  const w = chosenWrites(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  // Reached: the drawing writes the reset while it is ticked.
  expect((await backdropOf($, 'rivers'))?.includes('resets ')).toBe(true)
  await drive($, pane, { do: 'extra', word: 'reset' })
  expect(await extrasOf(pane)).toEqual({ line: lineOf([]), words: listed([]), pressable: ['reset', 'five'], bright: [], ticked: [], ...STYLE, note: AT_TOP('tokens, breakdown and compact') })
  expect(last(w)).toEqual({ extras: [] })
  expect((await backdropOf($, 'rivers'))?.includes('resets ')).toBe(false)
})

test('a press turns one extra label: bright when ticked, dim when not, kept as this thread\'s, drawn at the next draw, and no theme call', async ($, on) => {
  engine(on)
  windows(on, true)
  const theme = themeFakes(on, 'stands')
  const seen = store(on)
  askedIds(on)
  const w = chosenWrites(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'eitr')
  const before = await backdropOf($, 'eitr')
  await drive($, pane, { do: 'extra', word: 'five' })
  expect(await extrasOf(pane)).toMatchObject({ bright: ['reset', 'five'], ticked: ['reset', 'five'] })
  expect(last(w)).toEqual({ backdrop: 'eitr', extras: ['reset', 'five'] })
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'eitr', extras: ['reset', 'five'] }]])
  const ticked = await backdropOf($, 'eitr')
  expect(ticked === before).toBe(false)
  expect(ticked?.includes('5h')).toBe(true)
  await drive($, pane, { do: 'extra', word: 'reset' })
  expect(await extrasOf(pane)).toMatchObject({ bright: ['five'], ticked: ['five'] })
  expect(last(w)).toEqual({ backdrop: 'eitr', extras: ['five'] })
  await drive($, pane, { do: 'extra', word: 'five' })
  await drive($, pane, { do: 'extra', word: 'reset' })
  expect(last(w)).toEqual({ backdrop: 'eitr', extras: ['reset'] })
  expect(await backdropOf($, 'eitr')).toBe(before)
  expect(theme.calls).toEqual(['set eitr'])
})

test('a ticked word the place does not carry stays ticked in the record, shows its tick there, dim, where no press reaches it, and is pressable again where the labels carry it', async ($, on) => {
  engine(on)
  windows(on, true)
  themeFakes(on, 'stands')
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'plumb')
  await drive($, pane, { do: 'extra', word: 'tokens' })
  expect(await extrasOf(pane)).toMatchObject({ pressable: ['reset', 'tokens', 'breakdown', 'compact'], ticked: ['reset', 'tokens'] })
  // By the prompt there is no room for tokens: no press reaches it, its box shows it ticked, and it stays in the record.
  await drive($, pane, { do: 'labels', place: 'foot' })
  expect(await extrasOf(pane)).toEqual({ line: lineOf(['reset', 'tokens']), words: listed(['reset', 'tokens']), pressable: ['reset', 'five'], bright: ['reset'], ticked: ['reset', 'tokens'], ...STYLE, note: AT_TOP('tokens, breakdown and compact') })
  await drive($, pane, { do: 'extra', word: 'five' })
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'plumb', extras: ['reset', 'five', 'tokens'], labels: 'foot' }]])
  // At the top it is pressable again, ticked and bright, beside 5h.
  await drive($, pane, { do: 'labels', place: 'top' })
  expect(await extrasOf(pane)).toMatchObject({ pressable: KEYS, bright: ['reset', 'five', 'tokens'], ticked: ['reset', 'five', 'tokens'], note: '' })
})

test('the extra labels row is hidden while the backdrop is off', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  windows(on, true)
  themeFakes(on, 'stands')
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  // Reached: with rivers drawn the row stands.
  expect((await extrasOf(pane)).pressable).toEqual(['reset', 'five'])
  await pick($, pane, 'off')
  expect(await extrasOf(pane)).toEqual({ line: '', words: [], pressable: [], bright: [], ticked: [], ...STYLE, note: '' })
})

// Laid out at the narrowest pane on Desktop (30 columns) and a wide one, with the longest note (nothing told): the row
// wraps between its words, each whole with its box, every line within the width; the note wraps between its words,
// each within it; the dots and the note are dim. The ticked box with its text form takes the cells of the empty one.
for (const cols of [30, 80]) {
  test(`the extra labels row at ${cols} columns: each word whole with its box, every line within the width, and the note wrapping between its words, dim`, async ($, on) => {
    engine(on)
    windows(on, false, false, false, false, false)
    themeFakes(on, 'stands')
    store(on)
    askedIds(on)
    await start($, 'desktop')
    const seat = paneOn('desktop')
    const pane = await $.ui.mount({ ...seat, props: { ...seat.props, bodyColumns: cols } })
    await drive($, pane, fold)
    await pick($, pane, 'aurora')
    const tree = await pane.drawn()
    const row = keyed(tree, 'look-extras') as { props: Record<string, unknown> }
    expect(row.props.flexWrap).toBe('wrap')
    const lines = wrapped(row, cols)
    // Reached: at 30 the row takes more than one line.
    if (cols === 30) expect(lines.length > 1).toBe(true)
    for (const line of lines) expect(cells(line) <= cols, line).toBe(true)
    for (const word of KEYS) expect(lines.filter(line => line.includes(boxed(word, ['reset']))).length, word).toBe(1)
    expect([cells(boxed('reset', ['reset'])), cells(boxed('reset', []))]).toEqual([7, 7])
    const note = keyed(tree, 'look-extras-note') as { props: Record<string, unknown>; children: { props: Record<string, unknown> }[] }
    const said = laid(note)
    const indent = said.length - said.trimStart().length
    expect(said.trim()).toBe('5h needs a five-hour window, and this session reports none; compact needs the autocompact buffer, and this session reports none; breakdown needs the context\'s parts, and this session reports none; tokens needs the context window, and this session reports none; reset needs the week\'s next reset time, and this session reports none')
    expect(note.children[0]?.props.wrap).toBe('wrap')
    for (const word of said.trim().split(' ')) expect(cells(word) <= cols - indent, word).toBe(true)
    expect(await extrasOf(pane)).toMatchObject({ pressable: [], ...STYLE })
  })
}

for (const surface of ['terminal', 'mobile', 'vscode'] as const) {
  test(`the extra labels row is never drawn ${surface === 'terminal' ? 'in the terminal' : surface === 'mobile' ? 'on the phone' : 'in VS Code'}, with an idea in force`, { options: { backdrop: 'rivers' } }, async ($, on) => {
    engine(on)
    windows(on, true)
    themeFakes(on, 'stands')
    store(on)
    askedIds(on)
    await $.session.start({ cwd: '/', surface, isInteractive: true })
    const pane = await $.ui.mount({ ...paneOn('desktop'), surface })
    await drive($, pane, fold)
    const keys = keysOf(await pane.drawn())
    // Reached: the fold is open, with the prompt's colors row.
    expect(keys.includes('look-band-colors')).toBe(true)
    expect(keys.filter(key => key.startsWith('look-extra'))).toEqual([])
  })
}

// ---------- the rows of the backdrop's layer ----------

const LAYER_ROW = '    layer: its own ▾  moves while Claude works and near the pointer'
const LIFE_ROW = (value = 'auto') => `    movement: ${value} ▾  at 0 it still answers the pointer and shows a wait`
const IDLE_ROW = '    keep moving     on · off  between turns too; the graphics card then goes on working'
// The rows between the backdrop's colors and its labels, as the pane lays them out.
async function layerRows(pane: any): Promise<string[]> {
  const tree = await pane.drawn()
  const keys = keysOf(tree).filter(key => /^look-(tint|layer|life|idle|scene)$/.test(key))
  expect([keys[0], keys[keys.length - 1]]).toEqual(['look-tint', 'look-scene'])
  return keys.slice(1, -1).map(key => laid(keyed(tree, key)).trimEnd())
}
// Which side of `keep moving` is in force, by the one drawn bright.
async function isKeptMoving(pane: any): Promise<boolean> {
  const tree = await pane.drawn()
  const [on, off] = ['on', 'off'].map(side => keyed(tree, `look-idle-${side}`) as { props: Record<string, unknown> })
  expect(on?.props.dimColor === true).toBe(off?.props.dimColor !== true)
  return on?.props.dimColor !== true
}
// The Backdrop of an idea: its layer's name and the numbers it is told, undefined where no Shader is drawn, and its
// Svg's text.
async function layerNow($: any, idea: Idea): Promise<{ layer?: string; values?: Record<string, number>; source: string }> {
  const ui = await $.ui.mount({ plugin: 'skyggn', surface: 'desktop', component: 'Backdrop', requestId: 'backdrop', props: backdropProps(idea) })
  const shader = await ui.find({ type: 'Shader' })
  const svg = await ui.find({ type: 'Svg' })
  await ui.unmount()
  return { ...(shader ? { layer: /\/shade\/(\w+)\.ts$/.exec(String(shader.props.module))?.[1], values: shader.props.values } : {}), source: String(svg?.props.source) }
}
const riversNow = ($: any) => layerNow($, 'rivers')
// A session on Desktop with figures told and rivers picked, its fold open.
async function riversOpen($: any, on: any) {
  engine(on)
  const theme = themeFakes(on, 'stands')
  const drawnIn = told(on)
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await pick($, pane, 'rivers')
  return { theme, drawnIn, seen, pane }
}

test('the layer\'s three rows stand between the backdrop\'s colors and its labels, each with its dim note, for each idea that has a layer and for no other', LONG, async ($, on) => {
  const { pane } = await riversOpen($, on)
  expect(await layerRows(pane)).toEqual([LAYER_ROW, LIFE_ROW(), IDLE_ROW])
  expect(await isKeptMoving(pane)).toBe(false)
  const tree = await pane.drawn()
  const optionsOf = (key: string) => (keyed(tree, key) as { props: { options: { value: string; label?: string }[] } }).props.options.map(o => `${o.value} ${o.label ?? o.value}`)
  expect(optionsOf('look-layer-pick')).toEqual(['own its own', 'snowfall snowfall', 'ring a ring at a press', 'off off'])
  expect(optionsOf('look-life-pick')).toEqual(['auto auto', '0 0', '0.5 0.5', '1 1', '1.5 1.5', '2 2'])
  for (const key of ['look-layer-note', 'look-life-note', 'look-idle-note']) {
    const note = keyed(tree, key) as { children: { props: Record<string, unknown> }[] }
    expect([note.children[0]?.props.dimColor, note.children[0]?.props.wrap], key).toEqual([true, 'wrap'])
  }
  // With the colors custom, under their dots.
  await drive($, pane, { do: 'colors', value: 'custom' })
  expect(keysOf(await pane.drawn()).filter(key => /^look-(tint|hue-context|hue-week|layer|life|idle|scene|extras|copies)$/.test(key))).toEqual(['look-tint', 'look-hue-context', 'look-hue-week', 'look-layer', 'look-life', 'look-idle', 'look-scene', 'look-extras', 'look-copies'])
  let shown = 0
  for (const idea of IDEAS) {
    await pick($, pane, idea)
    const rows = keysOf(await pane.drawn()).filter(key => /^look-(layer|life|idle|scene)$/.test(key))
    expect(rows, idea).toEqual([...(hasLayer(idea) ? ['look-layer', 'look-life', 'look-idle'] : []), 'look-scene'])
    if (rows.includes('look-layer')) shown++
  }
  // Reached: as many ideas showed them as the list of layers names, and it names some.
  const named = Object.values(OWN_SHADES).flatMap(({ over }) => over)
  expect([shown, named.length > 0]).toEqual([named.length, true])
  await pick($, pane, 'off')
  expect(keysOf(await pane.drawn()).filter(key => /^look-(layer|life|idle|scene$)/.test(key))).toEqual([])
})

test('layer pressed to off hides the two rows under it and leaves the drawing alone; pressed back, the layer is drawn and the rows are as they were', LONG, async ($, on) => {
  const { theme, drawnIn, seen, pane } = await riversOpen($, on)
  await drive($, pane, { do: 'life', value: '1.5' })
  await drive($, pane, { do: 'switch', what: 'idle', on: true })
  const played = await riversNow($)
  // Reached: the layer is told both.
  expect([played.values?.life, played.values?.busy]).toEqual([1.5, 0.1])
  await drive($, pane, { do: 'layer', value: 'off' })
  expect(await layerRows(pane)).toEqual(['    layer: off ▾'])
  const still = await riversNow($)
  expect(still.values).toBe(undefined)
  expect(still.source === drawnIn('rivers', 'own'), 'not the drawing as it is').toBe(true)
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'rivers', layer: 'off', life: 1.5, idle: true }]])
  await drive($, pane, { do: 'layer', value: 'own' })
  expect(await layerRows(pane)).toEqual([LAYER_ROW, LIFE_ROW('1.5'), IDLE_ROW])
  expect(await isKeptMoving(pane)).toBe(true)
  expect(await riversNow($)).toEqual(played)
  expect(theme.calls).toEqual(['set rivers'])
})

test('movement changes the dial the layer is told, never the drawing, and is kept as the number it says; keep moving raises a layer at rest to a tenth; neither sets the theme', LONG, async ($, on) => {
  const { theme, seen, pane } = await riversOpen($, on)
  const first = await riversNow($)
  expect([first.values?.life, first.values?.busy]).toEqual([2, 0])
  let sets = seen.sets.length
  for (const [value, kept, dial] of [['0', 0, 0], ['0.5', 0.5, 0.5], ['1', 1, 1], ['1.5', 1.5, 1.5], ['2', 2, 2], ['auto', 'auto', 2]] as const) {
    await drive($, pane, { do: 'life', value })
    expect((await layerRows(pane))[1]).toBe(LIFE_ROW(value))
    expect(await riversNow($), value).toEqual({ ...first, values: { ...first.values, life: dial } })
    expect(seen.held[KEY], value).toEqual([['T1', { backdrop: 'rivers', life: kept }]])
    expect(seen.sets.length).toBe(++sets)
  }
  for (const isOn of [true, false]) {
    await drive($, pane, { do: 'switch', what: 'idle', on: isOn })
    expect(await isKeptMoving(pane)).toBe(isOn)
    expect(await riversNow($)).toEqual({ ...first, values: { ...first.values, busy: isOn ? 0.1 : 0 } })
    expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'rivers', life: 'auto', idle: isOn }]])
    expect(seen.sets.length).toBe(++sets)
  }
  expect(theme.calls).toEqual(['set rivers'])
})

// ---------- the small layers in the layer's menu ----------

const SMALL_ROWS: Record<keyof typeof SMALL_SHADES, string[]> = {
  snowfall: ['    layer: snowfall ▾  falls while Claude works, and hangs still while it waits for your answer', IDLE_ROW],
  ring: ['    layer: a ring at a press ▾  the picture stands still but for that'],
  breath: ['    layer: a breath while Claude works ▾  with a still light by the prompt box while it waits for your answer'],
}
const SMALL_NAMES = Object.keys(SMALL_ROWS) as (keyof typeof SMALL_SHADES)[]
const offeredNow = async (pane: any) => (keyed(await pane.drawn(), 'look-layer-pick') as { props: { value: string; options: { value: string }[] } }).props
const DIAL = { life: 1.5, idle: true }
// The ideas in the order they are gone over from rivers, which stands first.
const FROM_RIVERS: Idea[] = ['rivers', ...IDEAS.filter(idea => idea !== 'rivers')]

test('over each idea the layer\'s menu offers the small layers that play over it and no other; each pressed plays, with its note, no movement, and keep moving for snowfall alone, and the two picks are kept under it', LONG, async ($, on) => {
  const { theme, seen, pane } = await riversOpen($, on)
  await drive($, pane, { do: 'life', value: '1.5' })
  await drive($, pane, { do: 'switch', what: 'idle', on: true })
  let played = 0
  for (const idea of FROM_RIVERS) {
    if (idea !== 'rivers') await pick($, pane, idea)
    const here = SMALL_NAMES.filter(name => SMALL_SHADES[name].over.includes(idea))
    // Over fimbul snow that gathers stands beside them, whose tests are further down.
    expect((await offeredNow(pane)).options.map(o => o.value), idea).toEqual(['own', ...here, ...(idea === 'fimbul' ? ['gather'] : []), 'off'])
    const before = await layerNow($, idea)
    for (const name of here) {
      await drive($, pane, { do: 'layer', value: name })
      expect(await layerRows(pane), `${name} over ${idea}`).toEqual(SMALL_ROWS[name])
      const now = await layerNow($, idea)
      expect([now.layer, now.values], `${name} over ${idea}`).toEqual([name, name === 'ring' ? {} : { busy: name === 'snowfall' ? 0.1 : 0, ask: 0 }])
      // The very drawing its own layer lies on.
      expect(now.source === before.source, `${name} over ${idea}: another drawing`).toBe(true)
      expect(seen.held[KEY]).toEqual([['T1', { backdrop: idea, layer: name, ...DIAL }]])
      played++
    }
    await drive($, pane, { do: 'layer', value: 'own' })
    expect(await layerRows(pane), idea).toEqual([LAYER_ROW, LIFE_ROW('1.5'), IDLE_ROW])
    expect(await layerNow($, idea), idea).toEqual(before)
  }
  expect(played).toBe(SMALL_NAMES.flatMap(name => SMALL_SHADES[name].over).length)
  expect(theme.calls).toEqual(FROM_RIVERS.map(idea => `set ${idea}`))
})

for (const name of SMALL_NAMES) {
  test(`${name} picked and then an idea it does not play over: that idea's own layer plays and the row says so, with its movement and keep moving; the pick is kept, and plays again over an idea of its list`, LONG, async ($, on) => {
    const { seen, pane } = await riversOpen($, on)
    const home = SMALL_SHADES[name].over[0]!
    if (home !== 'rivers') await pick($, pane, home)
    await drive($, pane, { do: 'layer', value: name })
    const others = IDEAS.filter(idea => !SMALL_SHADES[name].over.includes(idea))
    expect(others.length > 0).toBe(true)
    for (const idea of others) {
      await pick($, pane, idea)
      const now = await layerNow($, idea)
      expect([now.layer, now.values?.life, Object.keys(now.values ?? {}).length], idea).toEqual([idea, 2, 8])
      expect([(await offeredNow(pane)).value, await layerRows(pane)], idea).toEqual(['own', [LAYER_ROW, LIFE_ROW(), IDLE_ROW]])
      expect(seen.held[KEY], idea).toEqual([['T1', { backdrop: idea, layer: name }]])
    }
    await pick($, pane, home)
    expect([(await layerNow($, home)).layer, (await offeredNow(pane)).value]).toEqual([name, name])
  })
}

for (const name of SMALL_NAMES) for (const isOffered of [true, false]) {
  test(`make default with ${name} picked over an idea it ${isOffered ? 'plays over' : 'does not play over'} saves the layer as it is kept, and of movement and keep moving what has a row`, LONG, async ($, on) => {
    const { seen, pane } = await riversOpen($, on)
    await drive($, pane, { do: 'life', value: '1.5' })
    await drive($, pane, { do: 'switch', what: 'idle', on: true })
    const home = SMALL_SHADES[name].over[0]!
    await pick($, pane, home)
    await drive($, pane, { do: 'layer', value: name })
    const idea = isOffered ? home : IDEAS.find(each => !SMALL_SHADES[name].over.includes(each))!
    await pick($, pane, idea)
    await drive($, pane, { do: 'make-default', keys: [] })
    const saved = seen.held[DEFAULT] as Record<string, unknown>
    expect([saved.backdrop, saved.layer]).toEqual([idea, name])
    expect(Object.fromEntries(['life', 'idle'].filter(key => key in saved).map(key => [key, saved[key]]))).toEqual(!isOffered ? DIAL : name === 'snowfall' ? { idle: true } : {})
  })
}

// ---------- the labels at the pointer ----------

const POINTER_NOTE = '    with labels at the pointer the picture stands still; your other picks are kept'
const MOVES_NOTE = '    with labels at the pointer movement and keep moving have no say; your picks are kept'
const DWELL_NOTE = 'once the pointer rests beside the words'
// Every row of the backdrop's group from its colors on, as the pane lays them out.
async function ideaRows(pane: any): Promise<string[]> {
  const tree = await pane.drawn()
  return keysOf(tree).filter(key => /^look-(tint|layer|life|idle|pointer-note|scene|dwell|extras|copies)$/.test(key)).map(key => laid(keyed(tree, key)).trimEnd())
}

test('with the labels at the pointer one dim line stands for the layer\'s rows, the wait for the figures under the labels, and no extra labels nor copies, over each idea the figures play over, but that over frost, which has a second layer there, the layer\'s own row stays; over any other the rows are those of labels in the picture', LONG, async ($, on) => {
  const { theme, pane } = await riversOpen($, on)
  for (const idea of FROM_RIVERS) {
    if (idea !== 'rivers') await pick($, pane, idea)
    await drive($, pane, { do: 'labels', place: 'own' })
    const inPicture = await ideaRows(pane)
    // Reached: the rows that give way stand.
    expect(inPicture.length, idea).toBe(7)
    await drive($, pane, { do: 'labels', place: 'pointer' })
    const [tint, ...rest] = inPicture
    // Over an idea with a second layer there the layer's own row stays, and the dim line under it says that movement and keep moving have no say.
    expect(await ideaRows(pane), idea).toEqual(hasFigures(idea)
      ? [tint, ...(secondAt(idea) ? [LAYER_ROW, MOVES_NOTE] : [POINTER_NOTE]), '    labels: at the pointer ▾', `    figures come: normal ▾  ${DWELL_NOTE}`]
      : [tint, ...rest.map(row => (row === '    labels: in the picture ▾' ? '    labels: at the pointer ▾' : row))])
    if (!hasFigures(idea)) continue
    const tree = await pane.drawn()
    const note = keyed(tree, 'look-pointer-note') as { children: { props: Record<string, unknown> }[] }
    expect([note.children[0]?.props.dimColor, note.children[0]?.props.wrap]).toEqual([true, 'wrap'])
    const waits = keyed(tree, 'look-dwell-pick') as { props: { options: { value: string }[] } }
    expect(waits.props.options.map(o => o.value)).toEqual(['quick', 'normal', 'slow'])
  }
  // Reached: the figures play over some idea.
  expect(IDEAS.some(hasFigures)).toBe(true)
  // A pick of the labels sets no theme.
  expect(theme.calls).toEqual(FROM_RIVERS.map(idea => `set ${idea}`))
})

test('the picks that give way to the figures are kept under them, from one idea to the next and through a reload, and come back with any other place of the labels; the wait is kept too', LONG, async ($, on) => {
  const { seen, pane } = await riversOpen($, on)
  for (const act of [{ do: 'life', value: '1.5' }, { do: 'switch', what: 'idle', on: true }, { do: 'layer', value: 'off' }, { do: 'extra', word: 'reset' }, { do: 'copies', value: '3' }] as Act[]) await drive($, pane, act)
  const OTHERS = { layer: 'off', life: 1.5, idle: true, extras: [], copies: 3 }
  const before = { rows: await ideaRows(pane), now: await riversNow($) }
  // Reached: with the layer off the drawing stands alone.
  expect(before.now.layer).toBe(undefined)
  await drive($, pane, { do: 'labels', place: 'pointer' })
  await drive($, pane, { do: 'dwell', value: 'slow' })
  for (const idea of FROM_RIVERS) {
    if (idea !== 'rivers') await pick($, pane, idea)
    const now = await layerNow($, idea)
    expect([now.layer, now.values?.dwell], idea).toEqual(hasFigures(idea) ? ['figures', 3] : [undefined, undefined])
    expect(seen.held[KEY], idea).toEqual([['T1', { backdrop: idea, ...OTHERS, labels: 'pointer', dwell: 'slow' }]])
  }
  await pick($, pane, 'rivers')
  await start($, 'desktop')
  expect([(await riversNow($)).layer, (await ideaRows(pane))[3]]).toEqual(['figures', `    figures come: slow ▾  ${DWELL_NOTE}`])
  await drive($, pane, { do: 'labels', place: 'own' })
  expect(await ideaRows(pane)).toEqual(before.rows)
  expect(await riversNow($)).toEqual(before.now)
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'rivers', ...OTHERS, labels: 'own', dwell: 'slow' }]])
})

test('over frost with the labels at the pointer its layer is turned off and on there: at off the figures play alone and the line says that the picture stands still; the pick outlives a reload, and make default saves it', LONG, async ($, on) => {
  const { theme, seen, pane } = await riversOpen($, on)
  await pick($, pane, 'frost')
  await drive($, pane, { do: 'labels', place: 'pointer' })
  const [tint, ...rest] = await ideaRows(pane)
  const LABELS = ['    labels: at the pointer ▾', `    figures come: normal ▾  ${DWELL_NOTE}`]
  expect([(await layerNow($, 'frost')).layer, rest]).toEqual(['thaw', [LAYER_ROW, MOVES_NOTE, ...LABELS]])
  const menu = keyed(await pane.drawn(), 'look-layer-pick') as { props: { options: { value: string }[] } }
  expect(menu.props.options.map(o => o.value)).toEqual(['own', 'off'])
  await drive($, pane, { do: 'layer', value: 'off' })
  const OFF = [tint, '    layer: off ▾', POINTER_NOTE, ...LABELS]
  expect([(await layerNow($, 'frost')).layer, await ideaRows(pane)]).toEqual(['figures', OFF])
  await start($, 'desktop')
  expect([(await layerNow($, 'frost')).layer, await ideaRows(pane)]).toEqual(['figures', OFF])
  await drive($, pane, { do: 'make-default', keys: [] })
  const saved = seen.held[DEFAULT] as Record<string, unknown>
  expect(Object.fromEntries(['backdrop', 'labels', 'dwell', 'layer', 'life', 'idle', 'extras', 'copies'].map(key => [key, saved[key]]))).toEqual({ backdrop: 'frost', labels: 'pointer', dwell: 'normal', layer: 'off' })
  await drive($, pane, { do: 'layer', value: 'own' })
  expect([(await layerNow($, 'frost')).layer, (await ideaRows(pane)).slice(1, 3)]).toEqual(['thaw', [LAYER_ROW, MOVES_NOTE]])
  // Reached: none of it set a theme but the two ideas picked, and what the reload sets again.
  expect(theme.calls.filter(call => call !== 'set frost')).toEqual(['set rivers'])
})

for (const [what, entry, saved, wanted] of [
  ['kept for this thread', { labels: 'pointer', dwell: 'quick' }, undefined, ['figures', 0.3]],
  ['made the default', {}, { labels: 'pointer', dwell: 'slow' }, ['figures', 3]],
  ['kept with a wait this version does not know', { labels: 'pointer', dwell: 'never' }, undefined, ['figures', 1]],
  ['kept at a place this version does not know', { labels: 'elsewhere', dwell: 'slow' }, undefined, ['rivers', undefined]],
] as [string, Record<string, unknown>, Record<string, unknown> | undefined, [string, number | undefined]][]) {
  test(`a start reads the labels at the pointer and the wait for them ${what}`, LONG, async ($, on) => {
    engine(on)
    themeFakes(on, 'stands')
    told(on)
    store(on, { [KEY]: [['T1', { backdrop: 'rivers', ...entry }]], ...(saved ? { [DEFAULT]: saved } : {}) })
    askedIds(on)
    await start($, 'desktop')
    const now = await riversNow($)
    expect([now.layer, now.values?.dwell]).toEqual(wanted)
  })
}

test('make default with the labels at the pointer saves the labels and the wait, and leaves the five rows that give way as the record holds them; forget default then moves nothing drawn', LONG, async ($, on) => {
  const { theme, seen, pane } = await riversOpen($, on)
  for (const act of [{ do: 'life', value: '1' }, { do: 'copies', value: '2' }, { do: 'labels', place: 'pointer' }, { do: 'dwell', value: 'quick' }] as Act[]) await drive($, pane, act)
  const FIVE = { layer: 'off', life: 0, idle: true, extras: [], copies: 3 }
  seen.held[DEFAULT] = { ...FIVE, labels: 'top' }
  await drive($, pane, { do: 'make-default', keys: [] })
  expect(seen.held[DEFAULT]).toEqual({ ...FIVE, backdrop: 'rivers', colors: 'own', labels: 'pointer', dwell: 'quick', band: false, bandColors: 'pane', pane: true, palette: 'grid', scale: true, fresh: false, motion: true })
  expect(theme.calls).toEqual(['set rivers'])
  // forget default takes what this thread draws as its own first, so nothing it draws moves.
  const before = await riversNow($)
  await drive($, pane, { do: 'forget-default' })
  expect(seen.held[DEFAULT]).toBe(null)
  expect([before.layer, await riversNow($)]).toEqual(['figures', before])
})

// ---------- snow that gathers, which brings the figures itself ----------

const GATHER_ROW = '    layer: snow that gathers ▾  stones and tracks come with the hours and turns'
const FIGURES_NOTE = '    labels and extra labels have no say with this layer; your picks, text copies too, are kept'
const WAIT_ROW = (wait = 'normal') => `    figures come: ${wait} ▾  ${DWELL_NOTE}`
const POINTER_ROWS = [POINTER_NOTE, '    labels: at the pointer ▾', WAIT_ROW()]

// From fimbul with labels in its picture to snow that gathers with the labels at the pointer. Either pick takes away the
// other's row there, so the labels are placed over another idea, where a pick of the snow is kept and does nothing.
async function gatherAtPointer($: any, pane: any) {
  await drive($, pane, { do: 'layer', value: 'gather' })
  await pick($, pane, 'rivers')
  await drive($, pane, { do: 'labels', place: 'pointer' })
  await pick($, pane, 'fimbul')
}

test('fimbul at each place of the labels and each pick of the layer: what plays, and the rows that stand; snow that gathers plays at every place with its own row there, and its line in place of the labels', LONG, async ($, on) => {
  const { theme, pane } = await riversOpen($, on)
  await pick($, pane, 'fimbul')
  expect((await offeredNow(pane)).options.map(o => `${o.value} ${(o as { label?: string }).label ?? o.value}`)).toEqual(['own its own', 'gather snow that gathers', 'off off'])
  const inPicture = (await ideaRows(pane)).slice(5)
  const [tint] = await ideaRows(pane)
  const PLACES: [string, string][] = [['own', 'in the picture'], ['foot', 'by the prompt'], ['top', 'at the top'], ['split', 'top and prompt']]
  const GATHER = [tint, GATHER_ROW, LIFE_ROW(), IDLE_ROW, FIGURES_NOTE, WAIT_ROW()]
  for (const [place, said] of PLACES) {
    await drive($, pane, { do: 'labels', place })
    const [, , , , labels, ...under] = await ideaRows(pane)
    expect([labels, under.length], place).toEqual([`    labels: ${said} ▾`, inPicture.length])
    expect([(await layerNow($, 'fimbul')).layer, await ideaRows(pane)], place).toEqual(['fimbul', [tint, LAYER_ROW, LIFE_ROW(), IDLE_ROW, labels, ...under]])
    await drive($, pane, { do: 'layer', value: 'gather' })
    expect([(await layerNow($, 'fimbul')).layer, await ideaRows(pane)], place).toEqual(['gather', GATHER])
    await drive($, pane, { do: 'layer', value: 'off' })
    expect([(await layerNow($, 'fimbul')).layer, await ideaRows(pane)], place).toEqual([undefined, [tint, '    layer: off ▾', labels, ...under]])
    await drive($, pane, { do: 'layer', value: 'own' })
  }
  // At the pointer: the figures alone at its own and at off, and no row of the layer; the snow where it is picked, whose row
  // is the way out of it.
  const now = async () => [(await layerNow($, 'fimbul')).layer, await ideaRows(pane)]
  for (const layer of ['off', 'own']) {
    await drive($, pane, { do: 'layer', value: layer })
    await drive($, pane, { do: 'labels', place: 'pointer' })
    expect(await now(), layer).toEqual(['figures', [tint, ...POINTER_ROWS]])
    await drive($, pane, { do: 'labels', place: 'own' })
  }
  for (const layer of ['own', 'off']) {
    await gatherAtPointer($, pane)
    expect(await now()).toEqual(['gather', GATHER])
    await drive($, pane, { do: 'layer', value: layer })
    expect(await now(), `from the snow to ${layer}`).toEqual(['figures', [tint, ...POINTER_ROWS]])
    await drive($, pane, { do: 'labels', place: 'own' })
  }
  expect(theme.calls.slice(0, 2)).toEqual(['set rivers', 'set fimbul'])
})

test('snow that gathers takes the dial, keep moving and the wait, outlives a reload with the picks that give way to it, and stands as the idea\'s own over another idea', LONG, async ($, on) => {
  const { seen, pane } = await riversOpen($, on)
  await pick($, pane, 'fimbul')
  for (const act of [{ do: 'labels', place: 'top' }, { do: 'extra', word: 'reset' }, { do: 'copies', value: '3' }] as Act[]) await drive($, pane, act)
  const before = { rows: await ideaRows(pane), now: await layerNow($, 'fimbul') }
  await drive($, pane, { do: 'layer', value: 'gather' })
  const first = await layerNow($, 'fimbul')
  expect([first.values?.life, first.values?.busy, first.values?.dwell]).toEqual([1, 0, 1])
  for (const act of [{ do: 'life', value: '1.5' }, { do: 'switch', what: 'idle', on: true }, { do: 'dwell', value: 'slow' }] as Act[]) await drive($, pane, act)
  const played = await layerNow($, 'fimbul')
  expect(played).toEqual({ ...first, values: { ...first.values, life: 1.5, busy: 0.1, dwell: 3 } })
  const KEPT = { labels: 'top', extras: [], copies: 3, layer: 'gather', life: 1.5, idle: true, dwell: 'slow' }
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'fimbul', ...KEPT }]])
  await start($, 'desktop')
  expect(await layerNow($, 'fimbul')).toEqual(played)
  expect((await ideaRows(pane)).slice(1)).toEqual([GATHER_ROW, LIFE_ROW('1.5'), IDLE_ROW, FIGURES_NOTE, WAIT_ROW('slow')])
  // Over rivers the pick is kept and rivers' own plays; back over fimbul the snow does.
  await pick($, pane, 'rivers')
  expect([(await riversNow($)).layer, (await offeredNow(pane)).value, seen.held[KEY]]).toEqual(['rivers', 'own', [['T1', { backdrop: 'rivers', ...KEPT }]]])
  await pick($, pane, 'fimbul')
  expect(await layerNow($, 'fimbul')).toEqual(played)
  // The picks that gave way are as they were.
  for (const act of [{ do: 'life', value: 'auto' }, { do: 'switch', what: 'idle', on: false }, { do: 'layer', value: 'own' }] as Act[]) await drive($, pane, act)
  expect([await ideaRows(pane), await layerNow($, 'fimbul')]).toEqual([before.rows, before.now])
})

for (const labels of ['top', 'pointer']) {
  test(`make default with snow that gathers over fimbul, the labels at ${labels}, saves its rows and the wait, and none of the picks that give way; a new thread then starts with it`, LONG, async ($, on) => {
    const { seen, pane } = await riversOpen($, on)
    await pick($, pane, 'fimbul')
    await drive($, pane, { do: 'copies', value: '3' })
    if (labels === 'pointer') await gatherAtPointer($, pane)
    else for (const act of [{ do: 'labels', place: labels }, { do: 'layer', value: 'gather' }] as Act[]) await drive($, pane, act)
    // Reached: the labels stand where the title says.
    expect((seen.held[KEY] as [string, { labels: string }][])[0]![1].labels).toBe(labels)
    for (const act of [{ do: 'life', value: '0.5' }, { do: 'dwell', value: 'quick' }] as Act[]) await drive($, pane, act)
    await drive($, pane, { do: 'make-default', keys: [] })
    const saved = seen.held[DEFAULT] as Record<string, unknown>
    expect(Object.fromEntries(['backdrop', 'layer', 'life', 'idle', 'labels', 'dwell', 'extras', 'copies'].filter(key => key in saved).map(key => [key, saved[key]]))).toEqual({ backdrop: 'fimbul', layer: 'gather', life: 0.5, idle: false, dwell: 'quick' })
    // A thread with no picks of its own.
    seen.held[KEY] = []
    await start($, 'desktop')
    const now = await layerNow($, 'fimbul')
    expect([now.layer, now.values?.life, now.values?.dwell]).toEqual(['gather', 0.5, 0.3])
  })
}

// ---------- make default and the rows of the backdrop's layer ----------

const BARE = bareIdea()
for (const [what, idea, acts, kept] of [
  // Only while an idea has none: the rows make default saves are held for an idea with no layer by test `palette`.
  ...(BARE ? [[`${BARE} standing saves none of the three, though the thread keeps them`, BARE, [{ do: 'life', value: '1' }, { do: 'switch', what: 'idle', on: true }], {}]] : []),
  ['rivers standing saves the three', 'rivers', [{ do: 'life', value: '1' }, { do: 'switch', what: 'idle', on: true }], { layer: 'own', life: 1, idle: true }],
  ['rivers standing and its layer off saves the layer alone', 'rivers', [{ do: 'life', value: '1' }, { do: 'switch', what: 'idle', on: true }, { do: 'layer', value: 'off' }], { layer: 'off' }],
  ['aurora standing saves the three as the thread keeps them', 'aurora', [{ do: 'life', value: '1' }, { do: 'switch', what: 'idle', on: true }], { layer: 'own', life: 1, idle: true }],
] as [string, Idea, Act[], Record<string, unknown>][]) {
  test(`make default with ${what}, and sets no theme`, LONG, async ($, on) => {
    const { theme, seen, pane } = await riversOpen($, on)
    for (const act of acts) await drive($, pane, act)
    if (idea !== 'rivers') await pick($, pane, idea)
    const calls = [...theme.calls]
    await drive($, pane, { do: 'make-default', keys: [] })
    const saved = seen.held[DEFAULT] as Record<string, unknown>
    // Reached: the idea's other rows are saved beside them.
    expect([saved.backdrop, saved.colors, saved.labels, saved.copies]).toEqual([idea, 'own', 'own', 'auto'])
    expect(Object.fromEntries(Object.entries(saved).filter(([key]) => ['layer', 'life', 'idle'].includes(key)))).toEqual(kept)
    expect(theme.calls).toEqual(calls)
  })
}

for (const surface of ['terminal', 'mobile', 'vscode'] as const) {
  test(`the rows of the backdrop's layer are never drawn ${surface === 'terminal' ? 'in the terminal' : surface === 'mobile' ? 'on the phone' : 'in VS Code'}, with rivers standing`, { options: { backdrop: 'rivers' } }, async ($, on) => {
    engine(on)
    const theme = themeFakes(on, 'stands')
    store(on)
    askedIds(on)
    await $.session.start({ cwd: '/', surface, isInteractive: true })
    const pane = await $.ui.mount({ ...paneOn('desktop'), surface })
    await drive($, pane, fold)
    const keys = keysOf(await pane.drawn())
    // Reached: rivers stands, and the fold is open with the prompt's colors row.
    expect(theme.calls).toEqual(['set rivers'])
    expect(keys.includes('look-band-colors')).toBe(true)
    expect(keys.filter(key => /^look-(layer|life|idle)/.test(key))).toEqual([])
  })
}
