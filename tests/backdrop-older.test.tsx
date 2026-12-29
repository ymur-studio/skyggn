// The backdrop on a build before Claude Code 2.1.330, whose engine has no theme: a set there throws a TypeError, and
// from that first try on the fold says this version draws no backdrop in place of its menu. Only such a build's own kit
// throws that TypeError: on 2.1.330 a TypeError thrown by a fake reaches the mod as a plain error. So this file is left
// out on 2.1.330 and later, and fakes no theme. Each case that keeps the menu ends with a pick that puts the line in its
// place, so the line is shown live in the same load. A default made in the look fold on a newer build is read here
// too: its backdrop's rows are not compared where the engine has no theme, and forget default still stands for it.
import { expect, test } from 'claude-code/testing'

import { LOOK_FOLD } from '../mod/hooks/scenarios'
import { askedIds, drive, engine, keyed, laid, paneOn, start, store } from './harness'

const KEY = 'look-picks-1'
const fold = { do: 'open', id: LOOK_FOLD } as const
const LONG = { timeoutMs: 30_000 }

// Every write of the thread's presses, in order.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function chosenWrites(on: any) {
  const seen: unknown[] = []
  on('state.set', (_: any, e: any, next: any) => {
    if (e.key === 'chosen') seen.push(e.value)
    return next(e)
  })
  return seen
}

// What stands for the backdrop in the open fold: `menu` (with its value), `line`, or `none`, and whether the colors,
// layer, labels and copies rows are drawn.
async function backdropRow(pane: any): Promise<string> {
  const tree = await pane.drawn()
  const menu = keyed(tree, 'look-idea') as { props: { value: string } } | undefined
  const line = keyed(tree, 'look-backdrop-note')
  const extra = keyed(tree, 'look-tint') || keyed(tree, 'look-layer') || keyed(tree, 'look-scene') || keyed(tree, 'look-copies') ? ' with rows' : ''
  if (menu && line) return 'both'
  if (menu) return `menu ${menu.props.value}${extra}`
  if (line) return `line ${laid(keyed(tree, 'look-backdrop')).trim()}${extra}`
  return 'none'
}

async function foldOpen($: any) {
  const pane = await $.ui.mount(paneOn('desktop'))
  await drive($, pane, fold)
  return pane
}

const LINE = 'line this version draws no backdrop'
const last = <T,>(list: T[]): T | undefined => list[list.length - 1]

test('a pick on a build with no theme calls puts the line in place of the menu', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  const seen = store(on)
  askedIds(on)
  const w = chosenWrites(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  // Reached: the menu is drawn, and a press of the fold is written and kept.
  expect(await backdropRow(pane)).toBe('menu off')
  await drive($, pane, { do: 'switch', what: 'band', on: true })
  expect(w).toEqual([{ band: true }])
  expect(seen.sets.length).toBe(1)
  await drive($, pane, { do: 'backdrop', scene: 'rivers' })
  expect(await backdropRow(pane)).toBe(LINE)
  const tree = await pane.drawn()
  expect(keyed(tree, 'look-idea')).toBe(undefined)
  expect(w).toEqual([{ band: true }])
  expect(seen.sets.length).toBe(1)
})

test('the start\'s put-back of the option shows the line from the first draw', { ...LONG, options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  await start($, 'desktop')
  expect(await backdropRow(await foldOpen($))).toBe(LINE)
})

// The put-back writes no atom: the start asks for a redraw, so a fold drawn before it shows the line.
test('a fold open before the start shows the line once the put-back found no theme', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  const pane = await foldOpen($)
  expect(await backdropRow(pane)).toBe('menu off')
  await start($, 'desktop')
  expect(await backdropRow(pane)).toBe(LINE)
})

// The put-back runs after a store that failed: the line, with no press, shows that a set was tried.
test('a store that throws at a start still puts the option back: the line', { options: { backdrop: 'rivers' } }, async ($, on) => {
  engine(on)
  let gets = 0
  on('store.get', () => {
    gets++
    throw new Error('the store is unreadable')
  })
  askedIds(on)
  await start($, 'desktop')
  // The default's get and the list's.
  expect(gets).toBe(2)
  expect(await backdropRow(await foldOpen($))).toBe(LINE)
})

test('the start\'s put-back of a kept pick shows the line from the first draw', async ($, on) => {
  engine(on)
  store(on, { [KEY]: [['T1', { backdrop: 'aurora' }]] })
  askedIds(on)
  await start($, 'desktop')
  expect(await backdropRow(await foldOpen($))).toBe(LINE)
})

test('where no set is tried the menu stays: a kept off over the option', { options: { backdrop: 'aurora' }, timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  store(on, { [KEY]: [['T1', { backdrop: 'off' }]] })
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  expect(await backdropRow(pane)).toBe('menu off')
  await drive($, pane, { do: 'backdrop', scene: 'plumb' })
  expect(await backdropRow(pane)).toBe(LINE)
})

test('where no set is tried the menu stays: the option off and no press', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  expect(await backdropRow(pane)).toBe('menu off')
  await drive($, pane, { do: 'backdrop', scene: 'eitr' })
  expect(await backdropRow(pane)).toBe(LINE)
})

test('where no set is tried the menu stays: a measure that moves the context', LONG, async ($, on) => {
  engine(on)
  let percent = 30
  on('session.usage', () => ({ value: { startedAt: 1000, context: { tokens: percent * 10_000, window: 1_000_000, percent }, rateLimits: [], cost: { usd: 1 } } }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  await start($, 'desktop')
  const pane = await foldOpen($)
  percent = 70
  await $.session.measure({ context: { tokens: 700_000, window: 1_000_000, percent: 70 }, rateLimits: [], cost: { usd: 1 }, changed: ['context'] })
  expect(await backdropRow(pane)).toBe('menu off')
  await drive($, pane, { do: 'backdrop', scene: 'rivers' })
  expect(await backdropRow(pane)).toBe(LINE)
})

test('where no set is tried the menu stays: presses of prompt picture, pane picture and pane colors, and a reload', LONG, async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  await drive($, pane, { do: 'switch', what: 'band', on: true })
  expect(await backdropRow(pane)).toBe('menu off')
  await drive($, pane, { do: 'switch', what: 'pane', on: false })
  expect(await backdropRow(pane)).toBe('menu off')
  await drive($, pane, { do: 'palette', value: 'lit' })
  expect(await backdropRow(pane)).toBe('menu off')
  await start($, 'desktop')
  expect(await backdropRow(pane)).toBe('menu off')
  await drive($, pane, { do: 'backdrop', scene: 'aurora' })
  expect(await backdropRow(pane)).toBe(LINE)
})

test('a kept pick drawn in the palette: the line stands, no colors row, and a palette press throws nothing', LONG, async ($, on) => {
  engine(on)
  const seen = store(on, { [KEY]: [['T1', { backdrop: 'aurora', colors: 'palette' }]] })
  askedIds(on)
  const w = chosenWrites(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  expect(await backdropRow(pane)).toBe(LINE)
  await drive($, pane, { do: 'palette', value: 'ember' })
  expect(await backdropRow(pane)).toBe(LINE)
  // Reached: the press was written and kept with the kept colors.
  expect(last(w)).toEqual({ backdrop: 'aurora', colors: 'palette', palette: 'ember' })
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'aurora', colors: 'palette', palette: 'ember' }]])
  const tree = await pane.drawn()
  expect(keyed(tree, 'look-tint')).toBe(undefined)
  expect(keyed(tree, 'look-tint-pick')).toBe(undefined)
})

test('the option palette with an idea: the line stands, no colors row, and a palette press throws nothing', { ...LONG, options: { backdrop: 'rivers', backdropColors: 'palette' } }, async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  const w = chosenWrites(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  expect(await backdropRow(pane)).toBe(LINE)
  await drive($, pane, { do: 'palette', value: 'lit' })
  expect(await backdropRow(pane)).toBe(LINE)
  expect(last(w)).toEqual({ palette: 'lit' })
  const tree = await pane.drawn()
  expect(keyed(tree, 'look-tint')).toBe(undefined)
  expect(keyed(tree, 'look-tint-pick')).toBe(undefined)
})

// ---------- a default made in the look fold ----------

const DEFAULT = 'look-default-1'
// The default rows that stand, as the fold lays them out.
const endingOf = (tree: unknown) => ['look-default-make', 'look-default-forget'].filter(key => keyed(tree, key) !== undefined).map(key => laid(keyed(tree, key)).trim())

test('a default holding an idea, and this thread\'s kept pick of another: the line in place of the menu, and forget default, with no make default', LONG, async ($, on) => {
  engine(on)
  store(on, { [DEFAULT]: { backdrop: 'aurora', labels: 'top' }, [KEY]: [['T1', { backdrop: 'eitr' }]] })
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  expect(await backdropRow(pane)).toBe(LINE)
  expect(endingOf(await pane.drawn())).toEqual(['forget default  new threads then start from /config'])
})

test('a default holding off: the menu at off, no set tried, and forget default', { ...LONG, options: { backdrop: 'aurora' } }, async ($, on) => {
  engine(on)
  store(on, { [DEFAULT]: { backdrop: 'off' } })
  askedIds(on)
  await start($, 'desktop')
  const pane = await foldOpen($)
  expect(await backdropRow(pane)).toBe('menu off')
  expect(endingOf(await pane.drawn())).toEqual(['forget default  new threads then start from /config'])
  // A pick here tries a set, and the line takes the menu's place; the idea picked is not compared.
  await drive($, pane, { do: 'backdrop', scene: 'plumb' })
  expect(await backdropRow(pane)).toBe(LINE)
  expect(endingOf(await pane.drawn())).toEqual(['forget default  new threads then start from /config'])
})
