// The palettes: every color the pane, the band and their pictures draw with comes from the
// chosen palette by role, on Desktop and in the terminal, and `grid` is the default.
import { expect, test } from 'claude-code/testing'

import { IDEAS } from '../mod/hooks/look'
import type { Idea } from '../mod/hooks/look'
import { PALETTES } from '../mod/hooks/look/kit'
import { HUE_NAMES } from '../mod/hooks/look/hue'
import type { Hue } from '../mod/hooks/look/hue'
import { backdropColorsOf, bandColorsOf, bandLookOf, colorsOf, customLook, dotOf, drawnKeys, HUE_KEYS, huesMoved, LOOK_KEYS, paneColorsOf, paneLookOf, tidyChosen } from '../mod/hooks/palette'
import { inForce, PALETTE_NAMES, lookOf, paletteOf, shownKeys, tidyDefault } from '../mod/hooks/register'
import type { Given, Look } from '../mod/hooks/register'
import { hasLayer } from '../mod/hooks/shade'
import { bandOn, command, engine, OWN_SHADES, paneOn, SMALL_SHADES, start } from './harness'
import { paneLayers } from './picture-layers'

const HEX = /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/g

// Every color a look holds, in lower case.
function colors(look: Look): Set<string> {
  const out = new Set<string>()
  const add = (value: unknown) => {
    if (typeof value === 'string' && /^#[0-9a-fA-F]+$/.test(value)) out.add(value.toLowerCase())
    else if (value && typeof value === 'object') Object.values(value).forEach(add)
  }
  add(look)
  return out
}

// Every color named anywhere in a drawn tree: a Text's color, a hover's shade, an Svg's source.
function named(tree: unknown): string[] {
  const out: string[] = []
  const walk = (node: unknown, key = '') => {
    if (typeof node === 'string') {
      if (key === 'source' || key === 'color' || key === 'backgroundColor') out.push(...(node.match(HEX) ?? []).map(hex => hex.toLowerCase()))
      return
    }
    if (Array.isArray(node)) node.forEach(child => walk(child))
    else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) walk(v, k)
  }
  walk(tree)
  return out
}

test('the palette option names one of the seven, and anything else reads as grid', () => {
  expect([...PALETTE_NAMES]).toEqual(['grid', 'paper', 'warm', 'lit', 'hologram', 'ember', 'mono'])
  for (const name of PALETTE_NAMES) expect(paletteOf(name)).toBe(name)
  for (const other of [undefined, '', 'Grid', 'tron', 3, true, null, {}]) expect(paletteOf(other)).toBe('grid')
  // Every name is a palette of the look's kit.
  for (const name of PALETTE_NAMES) expect(PALETTES[name] !== undefined, `${name} is in the kit`).toBe(true)
})

test('grid, the default palette, holds these colors, role for role', () => {
  const look = lookOf('grid')
  expect({ ground: look.ground, deep: look.deep, ink: look.ink, cool: look.cool, alarm: look.alarm, workflow: look.workflow }).toEqual({
    ground: '#050b14', deep: '#0f3b4a', ink: '#bff9ff', cool: '#5ef2ff', alarm: '#ff6b81', workflow: '#c792ff',
  })
  expect({ label: look.label, plate: look.plate, failPlate: look.failPlate, hover: look.hover, demo: look.demo, shadow: look.shadow }).toEqual({
    label: '#9fe9f5', plate: '#07141f', failPlate: '#2a0a12', hover: '#1f2a36', demo: '#ffb454', shadow: '#000',
  })
  expect(look.state).toEqual({ running: '#5ef2ff', quiet: '#ffd36e', done: '#7dffb2', failed: '#ff6b81', stopped: '#9fb3c8', ended: '#9fb3c8', stopping: '#9fb3c8' })
  expect(look.family).toEqual({ opus: '#c792ff', sonnet: '#5ef2ff', haiku: '#7dffb2', fable: '#7b93ff', mythos: '#7b93ff', other: '#9fb3c8' })
})

// Flat contrast over the hologram's translucent ground at its lightest and darkest, as the app's
// dark page shows it through: `ground` at 0.92 at the edges, `deep` at 0.85 at the floor's center.
const rgb = (hex: string) => {
  let h = hex.slice(1)
  if (h.length === 3) h = h.split('').map(c => c + c).join('')
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))
}
const over = (top: number[], under: number[], t: number) => top.map((v, i) => v * t + (under[i] ?? 0) * (1 - t))
const luminance = (c: number[]) => {
  const [r = 0, g = 0, b = 0] = c.map(v => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: number[], b: number[]) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return ((x ?? 0) + 0.05) / ((y ?? 0) + 0.05)
}
const DARK_PAGE = rgb('#191919')
const worstOn = (look: Look, color: string, opacity = 1) =>
  Math.min(...[over(rgb(look.ground), DARK_PAGE, 0.92), over(rgb(look.deep), DARK_PAGE, 0.85)].map(g => ratio(over(rgb(color), g, opacity), g)))

test('a finished agent\'s name, in every palette, stands 5.5:1 or better on the hologram, and a live one brighter still', () => {
  for (const name of PALETTE_NAMES) {
    const look = lookOf(name)
    const muted = worstOn(look, look.muted)
    const live = worstOn(look, look.label, 0.8)
    expect(muted >= 5.5, `${name}: muted ${look.muted} at ${muted.toFixed(2)}:1`).toBe(true)
    expect(live > muted, `${name}: live ${live.toFixed(2)}:1, muted ${muted.toFixed(2)}:1`).toBe(true)
  }
  expect(lookOf('grid').muted).toBe('#7fb2ba')
})

test('each look is its palette\'s dark half, with every role a color', () => {
  for (const name of PALETTE_NAMES) {
    const look = lookOf(name)
    const dark = PALETTES[name]!.dark
    expect(look.name).toBe(name)
    expect(look.ground, `${name}'s ground`).toBe(dark.ground)
    expect(look.ink, `${name}'s ink`).toBe(dark.ink)
    expect(look.state.failed, `${name}'s failed`).toBe(dark.states.failed)
    expect(look.state.stopped, `${name}'s stopped`).toBe(dark.states.ended)
    expect(look.family.mythos, `${name}'s mythos`).toBe(dark.families.fable)
    for (const [role, value] of Object.entries(look)) {
      if (role === 'name') continue
      const all = typeof value === 'string' ? [value] : Object.values(value as Record<string, string>)
      for (const one of all) expect(/^#[0-9a-f]{3}([0-9a-f]{3})?$/.test(one), `${name}.${role} is "${one}"`).toBe(true)
    }
  }
})

// Whatever the pane and the band draw, on both surfaces, through demos that between them use
// every state, a workflow, background tasks and nested agents.
async function everyColorDrawn($: any, on: any): Promise<string[]> {
  engine(on)
  const seen: string[] = []
  for (const surface of ['desktop', 'terminal'] as const) {
    await start($, surface)
    for (const scenario of ['mixed', 'failed', 'quiet', 'workflow', 'background', 'nested', 'crowd']) {
      await command($, 'skyggn-demo', scenario)
      const pane = await $.ui.mount(paneOn(surface))
      const band = await $.ui.mount(bandOn(surface))
      seen.push(...named(await pane.drawn()), ...named(await band.drawn()))
      await pane.unmount()
      await band.unmount()
    }
    await command($, 'skyggn-demo', 'off')
  }
  return seen
}

for (const name of PALETTE_NAMES) {
  test(`with palette ${name}, every color drawn is one of its own`, { options: { palette: name, bandPicture: true }, timeoutMs: 30_000 }, async ($, on) => {
    const mine = colors(lookOf(name))
    const seen = await everyColorDrawn($, on)
    expect(seen.length > 0).toBe(true)
    const strays = [...new Set(seen.filter(hex => !mine.has(hex)))]
    expect(strays, `${name} draws colors it does not hold`).toEqual([])
    // The palette's own colors are what is drawn: its ground, its ink and its failure at least.
    for (const role of ['ground', 'ink'] as const) expect(seen.includes(lookOf(name)[role]), `${name}'s ${role} is drawn`).toBe(true)
    expect(seen.includes(lookOf(name).state.failed ?? ''), `${name}'s failed is drawn`).toBe(true)
  })
}

// The hologram and the band's picture of one demo, as drawn under some options.
async function pictures($: any, on: any): Promise<string[]> {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneOn('desktop'))
  const band = await $.ui.mount(bandOn('desktop'))
  // The pane's three layers as one Svg, and the band's strip.
  const out = [(await paneLayers(pane, { layered: true })).joined, String((await band.find({ type: 'Svg' }))?.props.source ?? '')]
  await pane.unmount()
  await band.unmount()
  return out
}

let unset: string[] = []
test('with no palette set the pictures are drawn, the hologram on grid\'s deep ground', { options: { bandPicture: true } }, async ($, on) => {
  unset = await pictures($, on)
  expect(unset.every(svg => svg.startsWith('<svg'))).toBe(true)
  expect(unset[0]?.includes('stop-color="#0f3b4a"')).toBe(true)
})

test('palette grid draws exactly what no palette draws', { options: { bandPicture: true, palette: 'grid' } }, async ($, on) => {
  const grid = await pictures($, on)
  expect(unset.length).toBe(2)
  expect(grid).toEqual(unset)
})

test('another palette changes the colors alone: the same drawing, color for color', { options: { bandPicture: true, palette: 'lit' } }, async ($, on) => {
  const lit = await pictures($, on)
  expect(unset.length).toBe(2)
  const shape = (svg: string) => svg.replace(HEX, '#')
  lit.forEach((svg, i) => {
    expect(svg === unset[i]).toBe(false)
    expect(shape(svg)).toBe(shape(unset[i] ?? ''))
  })
})

// ---------- what wins, key by key ----------

// The options as `limits` holds them with none set: each the built-in.
const UNSET: Given = { picture: false, panePicture: true, palette: 'grid', backdrop: 'off', labels: 'own', copies: 'auto', colors: 'own', layer: 'own', openButton: true }
const GIVEN: Given = { ...UNSET, backdrop: 'rivers', palette: 'lit' }

test('what wins, key by key: the thread\'s pick, then the default made in the fold, then the option, then the built-in', () => {
  const ROWS: [string, unknown, unknown, Given, Partial<ReturnType<typeof inForce>>][] = [
    ['nothing set', undefined, undefined, UNSET, { backdrop: 'off', palette: 'grid', band: false, pane: true, labels: 'own', copies: 'auto', colors: 'own', openButton: true, context: 'sky', week: 'gold', bandColors: 'pane', bandAccent: 'teal', bandWorkflow: 'violet', paneAccent: 'teal', paneUsage: 'gold', paneWorkflow: 'violet', extras: ['reset'] }],
    ['the options alone', undefined, undefined, GIVEN, { backdrop: 'rivers', palette: 'lit' }],
    ['a saved idea over the option', undefined, { backdrop: 'aurora' }, GIVEN, { backdrop: 'aurora', palette: 'lit' }],
    ['a saved off over the option', undefined, { backdrop: 'off' }, GIVEN, { backdrop: 'off' }],
    ['a pick over the saved idea', { backdrop: 'plumb' }, { backdrop: 'aurora' }, GIVEN, { backdrop: 'plumb' }],
    ['a pick that is no value', { backdrop: 'Aurora' }, { backdrop: 'aurora' }, GIVEN, { backdrop: 'aurora' }],
    ['a saved value that is none', undefined, { backdrop: 'nonsense' }, GIVEN, { backdrop: 'rivers' }],
    ['a default forgotten', undefined, null, GIVEN, { backdrop: 'rivers' }],
    ['each key alone', { labels: 'top' }, { backdrop: 'aurora', labels: 'foot' }, GIVEN, { backdrop: 'aurora', labels: 'top', palette: 'lit' }],
    ['the pictures and the pane\'s colors saved', { band: true }, { band: false, pane: false, palette: 'ember', copies: 2, colors: 'palette' }, GIVEN, { band: true, pane: false, palette: 'ember', copies: 2, colors: 'palette' }],
    ['a pick of copies over the saved copies', { copies: 3 }, { copies: 2 }, GIVEN, { copies: 3 }],
    ['a pick of the backdrop\'s own colors over the saved as pane', { colors: 'own' }, { colors: 'palette' }, GIVEN, { colors: 'own' }],
    ['the open button saved off', undefined, { openButton: false }, UNSET, { openButton: false }],
    ['the open button saved on over the option off', undefined, { openButton: true }, { ...UNSET, openButton: false }, { openButton: true }],
    ['the open button is never a thread\'s pick', { openButton: false }, undefined, UNSET, { openButton: true }],
    ['bad values saved, each dropped alone', undefined, { backdrop: 3, labels: 'top', palette: 'neon' }, GIVEN, { backdrop: 'rivers', labels: 'top', palette: 'lit' }],
    ['a saved custom backdrop: the hue saved, the other the idea\'s nearest', undefined, { backdrop: 'aurora', colors: 'custom', context: 'sky' }, UNSET, { backdrop: 'aurora', colors: 'custom', context: 'sky', week: 'rose' }],
    ['custom over the option\'s idea: rivers\' nearest for the hue not saved', undefined, { colors: 'custom', context: 'sky' }, GIVEN, { backdrop: 'rivers', colors: 'custom', context: 'sky', week: 'gold' }],
    ['each idea\'s nearest hues', undefined, { colors: 'custom' }, { ...GIVEN, backdrop: 'plumb' }, { context: 'sky', week: 'gold' }],
    ['eitr\'s nearest hues', { backdrop: 'eitr' }, undefined, GIVEN, { context: 'mint', week: 'gold' }],
    ['a picked hue over the saved one, the other saved hue kept', { context: 'violet' }, { colors: 'custom', context: 'sky', week: 'indigo' }, GIVEN, { colors: 'custom', context: 'violet', week: 'indigo' }],
    ['a palette by name on the backdrop', { colors: 'hologram' }, { colors: 'palette' }, GIVEN, { colors: 'hologram' }],
    ['the pane in picked hues: the one saved, the others grid\'s nearest', undefined, { palette: 'custom', paneAccent: 'sky' }, GIVEN, { palette: 'custom', paneAccent: 'sky', paneUsage: 'gold', paneWorkflow: 'violet' }],
    ['the prompt in a palette of its own, the pane at the option', undefined, { bandColors: 'ember' }, GIVEN, { bandColors: 'ember', palette: 'lit' }],
    ['the prompt in picked hues', { bandColors: 'custom', bandWorkflow: 'gold' }, { bandAccent: 'rose' }, GIVEN, { bandColors: 'custom', bandAccent: 'rose', bandWorkflow: 'gold' }],
    ['a saved week at the hue that is rivers\' own context: the context takes rivers\' own week, as a swap does', undefined, { colors: 'custom', week: 'sky' }, GIVEN, { backdrop: 'rivers', context: 'gold', week: 'sky' }],
    ['a context picked on another idea that is rivers\' own week: the week takes rivers\' own context', { backdrop: 'rivers', colors: 'custom', context: 'gold' }, undefined, GIVEN, { context: 'gold', week: 'sky' }],
    ['a hue no row takes, saved, falls to the built-in alone', undefined, { colors: 'custom', context: 'coral', week: 'indigo' }, GIVEN, { colors: 'custom', context: 'sky', week: 'indigo' }],
    ['a hue saved as a color is none', undefined, { context: '#5ef2ff', paneAccent: 'SKY' }, GIVEN, { context: 'sky', paneAccent: 'teal' }],
    ['a pick of custom wins over the option', { colors: 'custom' }, undefined, { ...GIVEN, colors: 'custom' } as unknown as Given, { colors: 'custom' }],
    ['the backdropColors option is read as own or palette alone', undefined, undefined, { ...GIVEN, colors: 'custom' } as unknown as Given, { colors: 'own' }],
    ['the backdropColors option at a palette\'s name reads own', undefined, undefined, { ...GIVEN, colors: 'lit' } as unknown as Given, { colors: 'own' }],
    ['the backdropColors option at palette reads as pane', undefined, undefined, { ...GIVEN, colors: 'palette' }, { colors: 'palette' }],
    ['extra labels picked over the saved, the list taken whole', { extras: ['tokens'] }, { extras: ['reset', 'five'] }, GIVEN, { extras: ['tokens'] }],
    ['extra labels saved, none picked', undefined, { extras: ['reset', 'compact'] }, GIVEN, { extras: ['reset', 'compact'] }],
    ['none ticked saved is a value: no extra label, not the reset', undefined, { extras: [] }, GIVEN, { extras: [] }],
    ['an unknown word in a saved list dropped alone', undefined, { extras: ['five', 'cost'] }, GIVEN, { extras: ['five'] }],
    ['extra labels saved as no list are none saved', undefined, { extras: 'tokens' }, GIVEN, { extras: ['reset'] }],
    ['the pane\'s picture rows, nothing said: the scale and the motion on, a pillar counting all its tokens', undefined, undefined, UNSET, { scale: true, fresh: false, motion: true }],
    ['the picture rows saved', undefined, { scale: false, fresh: true, motion: false }, GIVEN, { scale: false, fresh: true, motion: false }],
    ['a picture row picked over the saved, the others saved', { motion: true }, { scale: false, fresh: true, motion: false }, GIVEN, { scale: false, fresh: true, motion: true }],
    ['picture rows saved in another shape, each dropped alone', undefined, { scale: 'off', fresh: 'fresh', count: 'fresh', motion: 0, palette: 'mono' }, GIVEN, { scale: true, fresh: false, motion: true, palette: 'mono' }],
    ['the picture rows follow no option: every option at another value, nothing picked or saved, draws their built-ins', undefined, undefined, { picture: true, panePicture: false, palette: 'paper', backdrop: 'eitr', labels: 'top', copies: 2, colors: 'palette', layer: 'off', openButton: false }, { scale: true, fresh: false, motion: true }],
    ['the backdrop\'s layer, nothing said: its own, at its own start, still between turns', undefined, undefined, UNSET, { layer: 'own', life: 'auto', idle: false }],
    ['the backdropLayer option off, which the movement and its going on do not follow', undefined, undefined, { ...GIVEN, layer: 'off' }, { layer: 'off', life: 'auto', idle: false }],
    ['a saved layer over the option', undefined, { layer: 'own' }, { ...GIVEN, layer: 'off' }, { layer: 'own' }],
    ['a small layer picked, over another saved and a third in the option', { layer: 'breath' }, { layer: 'ring' }, { ...GIVEN, layer: 'snowfall' }, { layer: 'breath' }],
    ['a small layer saved, over the option', undefined, { layer: 'ring' }, { ...GIVEN, layer: 'snowfall' }, { layer: 'ring' }],
    ['a small layer by the option alone', undefined, undefined, { ...GIVEN, layer: 'snowfall' }, { layer: 'snowfall', life: 'auto', idle: false }],
    ['a layer picked over the saved, and the saved movement and its going on kept', { layer: 'own' }, { layer: 'off', life: 0, idle: true }, { ...GIVEN, layer: 'off' }, { layer: 'own', life: 0, idle: true }],
    ['a movement picked over the saved, none and off too', { life: 0, idle: false }, { life: 1.5, idle: true }, GIVEN, { life: 0, idle: false }],
    ['a layer and a movement saved at no value of theirs, each dropped alone', undefined, { layer: 'snow', life: 3, idle: true, palette: 'mono' }, GIVEN, { layer: 'own', life: 'auto', idle: true, palette: 'mono' }],
    ['the labels at the pointer by the option, and the wait for them, which no option says, at normal', undefined, undefined, { ...GIVEN, labels: 'pointer' }, { labels: 'pointer', dwell: 'normal', layer: 'own' }],
    ['the labels at the pointer saved, over the option', undefined, { labels: 'pointer', dwell: 'slow' }, { ...GIVEN, labels: 'top' }, { labels: 'pointer', dwell: 'slow' }],
    ['a place picked over the labels saved at the pointer, and the saved wait kept', { labels: 'top' }, { labels: 'pointer', dwell: 'slow' }, GIVEN, { labels: 'top', dwell: 'slow' }],
    ['a wait picked over the saved', { dwell: 'quick' }, { dwell: 'slow' }, GIVEN, { dwell: 'quick' }],
    ['the labels and the wait saved at no value of theirs, each dropped alone', undefined, { labels: 'at the pointer', dwell: 3, palette: 'mono' }, { ...GIVEN, labels: 'foot' }, { labels: 'foot', dwell: 'normal', palette: 'mono' }],
  ]
  for (const [what, pick, saved, given, want] of ROWS) {
    const got = inForce(pick, saved, given)
    expect(Object.fromEntries(Object.keys(want).map(key => [key, got[key as keyof typeof got]])), what).toEqual(want)
  }
  // Every key always has a value.
  expect(Object.keys(inForce(undefined, undefined, UNSET)).sort()).toEqual(['backdrop', 'band', 'bandAccent', 'bandColors', 'bandWorkflow', 'colors', 'context', 'copies', 'dwell', 'extras', 'fresh', 'idle', 'labels', 'layer', 'life', 'motion', 'openButton', 'palette', 'pane', 'paneAccent', 'paneUsage', 'paneWorkflow', 'scale', 'week'])
  for (const junk of [[], 'aurora', 1, true, null, undefined]) expect(inForce(undefined, junk, GIVEN), String(junk)).toEqual(inForce(undefined, undefined, GIVEN))
})

test('a default as this version reads it: an object\'s rows and the open button, each bad key dropped alone; anything else is none', () => {
  for (const junk of [null, undefined, [], [['backdrop', 'aurora']], 'aurora', 1, true, {}]) expect(tidyDefault(junk), JSON.stringify(junk) ?? 'undefined').toEqual({})
  const WHOLE = { backdrop: 'aurora', labels: 'top', extras: ['reset', 'tokens'], copies: 2, colors: 'custom', context: 'sky', week: 'rose', palette: 'custom', paneAccent: 'mint', paneUsage: 'gold', paneWorkflow: 'lime', bandColors: 'custom', bandAccent: 'violet', bandWorkflow: 'teal', band: true, pane: false, scale: false, fresh: true, motion: false, layer: 'off', life: 1.5, idle: true, dwell: 'slow', openButton: false }
  expect(tidyDefault(WHOLE)).toEqual(WHOLE)
  for (const life of ['auto', 0, 0.5, 1, 1.5, 2]) expect(tidyDefault({ layer: 'own', life }), String(life)).toEqual({ layer: 'own', life })
  expect(tidyDefault({ colors: 'palette', palette: 'lit', bandColors: 'pane' })).toEqual({ colors: 'palette', palette: 'lit', bandColors: 'pane' })
  // A key this version does not know is not read as a row.
  expect(tidyDefault({ palette: 'lit', later: 1, strength: 'high' })).toEqual({ palette: 'lit' })
  const BAD: Record<string, unknown> = { backdrop: 'moss', labels: 'left', copies: 4, colors: 'its own', palette: 'neon', band: 'yes', pane: 0, openButton: 'off', context: '#5ef2ff', week: 'coral', bandColors: 'as pane', bandAccent: 'Teal', bandWorkflow: 3, paneAccent: ['sky'], paneUsage: null, paneWorkflow: 'violet ', extras: 'tokens', scale: 'off', fresh: 'yes', motion: 1, layer: 'its own', life: '1', idle: 'on', dwell: 'Slow' }
  for (const [key, value] of Object.entries(BAD)) expect(tidyDefault({ [key]: value, palette: 'mono' }), key).toEqual({ palette: 'mono' })
  for (const life of [3, 0.25, -1, NaN, 'Auto', true, null, [1]]) expect(tidyDefault({ life, palette: 'mono' }), String(life)).toEqual({ palette: 'mono' })
})

test('extra labels kept as this version reads them: each word it knows once, in the fold\'s order, an unknown word dropped alone; no list is none kept', () => {
  expect(tidyChosen({ extras: ['reset', 'five', 'tokens', 'breakdown', 'compact'] }).extras).toEqual(['reset', 'five', 'tokens', 'breakdown', 'compact'])
  expect(tidyChosen({ extras: ['compact', 'five', 'cost', 'five'] }).extras).toEqual(['five', 'compact'])
  expect(tidyChosen({ extras: ['cost'], labels: 'top' })).toEqual({ extras: [], labels: 'top' })
  expect(tidyChosen({ extras: [] })).toEqual({ extras: [] })
  for (const junk of ['tokens', 3, null, { reset: true }]) expect(tidyChosen({ extras: junk, labels: 'top' }), String(junk)).toEqual({ labels: 'top' })
})

test('the rows make default compares and saves are the rows the fold shows, by surface', () => {
  const drawn = inForce({ backdrop: 'aurora' }, undefined, UNSET)
  const off = inForce(undefined, undefined, UNSET)
  // Desktop with a theme: the backdrop's menu while it shows the idea drawn, its other rows while it shows one.
  expect(shownKeys({ surface: 'desktop', hasTheme: true, menu: 'aurora' }, drawn)).toEqual(['backdrop', 'colors', 'layer', 'life', 'idle', 'labels', 'extras', 'copies', 'band', 'bandColors', 'pane', 'palette', 'scale', 'fresh', 'motion'])
  expect(shownKeys({ surface: 'desktop', hasTheme: true, menu: 'off' }, off)).toEqual(['backdrop', 'band', 'bandColors', 'pane', 'palette', 'scale', 'fresh', 'motion'])
  // Another mod's theme stands: the menu shows off, not the idea drawn, so neither the menu nor the idea's rows count.
  expect(shownKeys({ surface: 'desktop', hasTheme: true, menu: 'off' }, drawn)).toEqual(['band', 'bandColors', 'pane', 'palette', 'scale', 'fresh', 'motion'])
  // No theme in the engine: a line stands in the menu's place, whatever the menu would show.
  expect(shownKeys({ surface: 'desktop', hasTheme: false, menu: 'off' }, off)).toEqual(['band', 'bandColors', 'pane', 'palette', 'scale', 'fresh', 'motion'])
  expect(shownKeys({ surface: 'desktop', hasTheme: false, menu: 'aurora' }, drawn)).toEqual(['band', 'bandColors', 'pane', 'palette', 'scale', 'fresh', 'motion'])
  // The phone draws the pictures but not the backdrop's rows, nor the floor's motion; the terminal draws the prompt's and
  // the pane's colors, the token scale and the count, which act on its bar line.
  expect(shownKeys({ surface: 'mobile', hasTheme: true, menu: 'aurora' }, drawn)).toEqual(['band', 'bandColors', 'pane', 'palette', 'scale', 'fresh'])
  expect(shownKeys({ surface: 'terminal', hasTheme: true, menu: 'aurora' }, drawn)).toEqual(['bandColors', 'palette', 'scale', 'fresh'])
  // Each surface's hue rows count while its colors are custom, each under its own colors row.
  const custom = inForce({ backdrop: 'aurora', colors: 'custom', bandColors: 'custom', palette: 'custom' }, undefined, UNSET)
  expect(shownKeys({ surface: 'desktop', hasTheme: true, menu: 'aurora' }, custom)).toEqual(['backdrop', 'colors', 'context', 'week', 'layer', 'life', 'idle', 'labels', 'extras', 'copies', 'band', 'bandColors', 'bandAccent', 'bandWorkflow', 'pane', 'palette', 'paneAccent', 'paneUsage', 'paneWorkflow', 'scale', 'fresh', 'motion'])
  expect(shownKeys({ surface: 'terminal', hasTheme: true, menu: 'aurora' }, custom)).toEqual(['bandColors', 'bandAccent', 'bandWorkflow', 'palette', 'paneAccent', 'paneUsage', 'paneWorkflow', 'scale', 'fresh'])
  // The floor's motion counts on Desktop only while the pane's picture is drawn, in the editor never.
  expect(shownKeys({ surface: 'desktop', hasTheme: true, menu: 'off' }, inForce({ pane: false }, undefined, UNSET))).toEqual(['backdrop', 'band', 'bandColors', 'pane', 'palette', 'scale', 'fresh'])
  expect(shownKeys({ surface: 'vscode', hasTheme: true, menu: 'aurora' }, drawn)).toEqual(['band', 'bandColors', 'pane', 'palette', 'scale', 'fresh'])
  // The backdrop's hues count only while an idea is shown.
  expect(shownKeys({ surface: 'desktop', hasTheme: true, menu: 'off' }, inForce({ colors: 'custom' }, undefined, UNSET))).toEqual(['backdrop', 'band', 'bandColors', 'pane', 'palette', 'scale', 'fresh', 'motion'])
  // The layer's three rows count only while an idea that has a layer is shown on Desktop, the movement and its going on
  // only while a layer plays that has a use for them.
  const layered = (pick: Record<string, unknown>, at: { surface?: string; hasTheme?: boolean; menu?: 'rivers' | 'off' } = {}) =>
    shownKeys({ surface: 'desktop', hasTheme: true, menu: 'rivers', ...at }, inForce({ backdrop: 'rivers', ...pick }, undefined, UNSET))
  expect(layered({})).toEqual(['backdrop', 'colors', 'layer', 'life', 'idle', 'labels', 'extras', 'copies', 'band', 'bandColors', 'pane', 'palette', 'scale', 'fresh', 'motion'])
  expect(layered({ colors: 'custom' }).slice(0, 8)).toEqual(['backdrop', 'colors', 'context', 'week', 'layer', 'life', 'idle', 'labels'])
  expect(layered({ layer: 'off', life: 1, idle: true })).toEqual(['backdrop', 'colors', 'layer', 'labels', 'extras', 'copies', 'band', 'bandColors', 'pane', 'palette', 'scale', 'fresh', 'motion'])
  const ofLayer = (keys: readonly string[]) => keys.filter(key => ['layer', 'life', 'idle'].includes(key))
  const layerKeys = (idea: Idea) => ofLayer(shownKeys({ surface: 'desktop', hasTheme: true, menu: idea }, inForce({ backdrop: idea }, undefined, UNSET)))
  for (const idea of IDEAS) expect(layerKeys(idea), idea).toEqual(hasLayer(idea) ? ['layer', 'life', 'idle'] : [])
  // Reached: as many ideas have the three as the list of layers names, and it names some. An idea it does not name has none.
  const named = Object.values(OWN_SHADES).flatMap(({ over }) => over)
  expect([IDEAS.filter(idea => layerKeys(idea).length === 3).length, named.length > 0]).toEqual([named.length, true])
  expect(layerKeys('moss' as Idea)).toEqual([])
  // A small layer has no movement to pick, and snowfall alone goes on between turns; over an idea it does not play over,
  // the rows are those of the idea's own, which plays there.
  const smallKeys = (idea: Idea, layer: string) => ofLayer(shownKeys({ surface: 'desktop', hasTheme: true, menu: idea }, inForce({ backdrop: idea, layer, life: 1, idle: true }, undefined, UNSET)))
  for (const [layer, keys] of [['snowfall', ['layer', 'idle']], ['ring', ['layer']], ['breath', ['layer']]] as const) for (const idea of IDEAS) {
    expect(smallKeys(idea, layer), `${layer} over ${idea}`).toEqual(SMALL_SHADES[layer].over.includes(idea) ? [...keys] : ['layer', 'life', 'idle'])
  }
  // Snow that gathers has all three, and over fimbul the wait for the figures in place of the labels, the extra labels and
  // the copies; over any other idea the keys are those of the idea's own layer. In no other place than Desktop has it a row.
  const gatherKeys = (idea: Idea, labels: string, surface = 'desktop') => shownKeys({ surface, hasTheme: true, menu: idea }, inForce({ backdrop: idea, layer: 'gather', labels }, undefined, UNSET))
  for (const labels of ['own', 'pointer']) {
    expect(gatherKeys('fimbul', labels).slice(0, 7), labels).toEqual(['backdrop', 'colors', 'layer', 'life', 'idle', 'dwell', 'band'])
    expect(gatherKeys('fimbul', labels, 'mobile'), labels).toEqual(['band', 'bandColors', 'pane', 'palette', 'scale', 'fresh'])
  }
  for (const idea of IDEAS.filter(each => each !== 'fimbul')) expect(gatherKeys(idea, 'own').slice(0, 8), idea).toEqual(['backdrop', 'colors', 'layer', 'life', 'idle', 'labels', 'extras', 'copies'])
  for (const at of [{ surface: 'mobile' }, { surface: 'terminal' }, { surface: 'vscode' }, { hasTheme: false }, { menu: 'off' as const }]) expect(ofLayer(layered({}, at)), JSON.stringify(at)).toEqual([])
})

// ---------- the colors of each surface ----------

test('the backdrop\'s colors are its own, as the pane, a palette by name or custom; the pane\'s a palette or custom; the prompt\'s as the pane, a palette or custom; anything else the first', () => {
  expect(['own', 'palette', ...PALETTE_NAMES, 'custom'].map(backdropColorsOf)).toEqual(['own', 'palette', ...PALETTE_NAMES, 'custom'])
  expect([...PALETTE_NAMES, 'custom'].map(paneColorsOf)).toEqual([...PALETTE_NAMES, 'custom'])
  expect(['pane', ...PALETTE_NAMES, 'custom'].map(bandColorsOf)).toEqual(['pane', ...PALETTE_NAMES, 'custom'])
  for (const odd of ['its own', 'Custom', 'custom ', 'pane colors', 'sky', '', undefined, null, 3, true, {}]) {
    expect(`${String(odd)} ${backdropColorsOf(odd)} ${paneColorsOf(odd)} ${bandColorsOf(odd)}`).toBe(`${String(odd)} own grid pane`)
  }
  // The pane is never as pane, the prompt never its own.
  expect(`${paneColorsOf('pane')} ${paneColorsOf('palette')} ${bandColorsOf('own')} ${bandColorsOf('palette')}`).toBe('grid grid pane pane')
  // The option reads two values alone.
  expect(['own', 'palette', 'lit', 'custom', 'pane'].map(colorsOf)).toEqual(['own', 'palette', 'own', 'own', 'own'])
})

test('the eight hues are held by name, never as a color, each key alone', () => {
  expect(HUE_NAMES).toEqual(['rose', 'gold', 'lime', 'mint', 'teal', 'sky', 'indigo', 'violet'])
  for (const hue of HUE_NAMES) expect(tidyChosen({ context: hue, paneUsage: hue })).toEqual({ context: hue, paneUsage: hue })
  for (const odd of ['#5ef2ff', '#fff', 'coral', 'Rose', ' rose', 'amber', '', 3, null, ['sky']]) {
    expect(tidyChosen({ week: odd, bandAccent: 'teal' }), String(odd)).toEqual({ bandAccent: 'teal' })
  }
})

/** Flat contrast of two colors, as WCAG reckons it. */
const flat = (a: string, b: string) => ratio(rgb(a), rgb(b))

test('a look in picked hues is grid with its accent, usage and workflow in those hues: every other role grid\'s, each picked role 6.5:1 or better on grid\'s ground', () => {
  const grid = lookOf('grid')
  const faint: string[] = []
  const moved: string[] = []
  for (const hue of HUE_NAMES) {
    for (const [accent, usage, workflow] of [[hue, hue, hue], [hue, undefined, hue]] as [Hue, Hue | undefined, Hue][]) {
      const look = customLook(accent, usage, workflow)
      expect(look.name).toBe('custom')
      // Each picked role is the dot's color for that row.
      expect(`${hue} ${look.cool === dotOf('paneAccent', accent)} ${look.workflow === dotOf('paneWorkflow', workflow)} ${look.warm === (usage ? dotOf('paneUsage', usage) : grid.warm)}`).toBe(`${hue} true true true`)
      for (const [role, value] of Object.entries(look)) {
        if (['name', 'cool', 'warm', 'workflow'].includes(role)) continue
        if (JSON.stringify(value) !== JSON.stringify(grid[role as keyof Look])) moved.push(`${hue} ${role}`)
      }
      for (const role of ['cool', 'warm', 'workflow'] as const) if (flat(look[role], grid.ground) < 6.5) faint.push(`${hue} ${role} ${flat(look[role], grid.ground).toFixed(2)}`)
    }
  }
  expect(moved).toEqual([])
  expect(faint).toEqual([])
  // The band's dots are the pane's, row for row; the band has no usage.
  expect(HUE_NAMES.every(hue => dotOf('bandAccent', hue) === dotOf('paneAccent', hue) && dotOf('bandWorkflow', hue) === dotOf('paneWorkflow', hue))).toBe(true)
  // The same hues are the same look.
  expect(customLook('sky', 'rose', 'lime')).toBe(customLook('sky', 'rose', 'lime'))
  // Grid's nearest hues give colors near grid's own but not grid's: a look in picked hues always shows them.
  expect(customLook('teal', 'gold', 'violet').cool === grid.cool).toBe(false)
})

test('the pane\'s look is its colors\'; the prompt\'s is the pane\'s as it stands while as pane, else its own', () => {
  const at = (pick: Record<string, unknown>) => inForce(pick, undefined, GIVEN)
  expect(paneLookOf(at({}))).toBe(lookOf('lit'))
  expect(bandLookOf(at({}))).toBe(lookOf('lit'))
  expect(bandLookOf(at({ bandColors: 'grid' }))).toBe(lookOf('grid'))
  expect(paneLookOf(at({ bandColors: 'grid' }))).toBe(lookOf('lit'))
  const pane = at({ palette: 'custom', paneAccent: 'sky', paneUsage: 'rose', paneWorkflow: 'lime' })
  expect(paneLookOf(pane)).toBe(customLook('sky', 'rose', 'lime'))
  expect(bandLookOf(pane)).toBe(customLook('sky', 'rose', 'lime'))
  const band = at({ bandColors: 'custom', bandAccent: 'violet', bandWorkflow: 'gold', paneAccent: 'rose' })
  expect(bandLookOf(band)).toBe(customLook('violet', undefined, 'gold'))
  expect(bandLookOf(band).warm).toBe(lookOf('grid').warm)
  expect(paneLookOf(band)).toBe(lookOf('lit'))
})

test('the keys a thread draws: every row, and the picked hues only of a surface drawn in them', () => {
  const hues = (drawn: ReturnType<typeof inForce>) => drawnKeys(drawn).filter(key => (HUE_KEYS as readonly string[]).includes(key))
  const plain = (keys: readonly string[]) => keys.filter(key => !(HUE_KEYS as readonly string[]).includes(key))
  expect(plain(drawnKeys(inForce(undefined, undefined, GIVEN)))).toEqual(plain(LOOK_KEYS))
  expect(hues(inForce(undefined, undefined, GIVEN))).toEqual([])
  expect(hues(inForce({ colors: 'custom' }, undefined, GIVEN))).toEqual(['context', 'week'])
  expect(hues(inForce({ bandColors: 'custom' }, undefined, GIVEN))).toEqual(['bandAccent', 'bandWorkflow'])
  expect(hues(inForce({ palette: 'custom' }, undefined, GIVEN))).toEqual(['paneAccent', 'paneUsage', 'paneWorkflow'])
  // The backdrop and the prompt as the pane draw in the pane's hues, which its own row takes.
  expect(hues(inForce({ palette: 'custom', colors: 'palette', bandColors: 'pane' }, undefined, GIVEN))).toEqual(['paneAccent', 'paneUsage', 'paneWorkflow'])
  expect(hues(inForce({ colors: 'palette', bandColors: 'pane' }, undefined, GIVEN))).toEqual([])
  expect(hues(inForce({ colors: 'custom', bandColors: 'custom', palette: 'custom' }, undefined, GIVEN))).toEqual(HUE_KEYS)
})

// One reading kept at each hue, on each idea, as a free press there leaves it, then each idea drawn:
// the other reading, at its built-in, never takes the hue the kept one holds.
test('the backdrop\'s two readings never share a hue: a hue kept for one, the other at its built-in, on every idea', () => {
  const shared: string[] = []
  for (const idea of IDEAS) for (const key of ['context', 'week'] as const) for (const hue of HUE_NAMES) {
    for (const [pick, saved] of [[{ backdrop: idea, colors: 'custom', [key]: hue }, undefined], [{ backdrop: idea }, { colors: 'custom', [key]: hue }]]) {
      const drawn = inForce(pick, saved, GIVEN)
      if (drawn.context === drawn.week) shared.push(`${idea} ${key} ${hue}: both ${drawn.week}`)
      if (drawn[key] !== hue) shared.push(`${idea} ${key} ${hue}: the kept hue moved to ${drawn[key]}`)
    }
  }
  expect(shared).toEqual([])
})

test('a dot pressed takes the hue for its row; a row of the same surface that held it takes the pressed row\'s in its place; no other surface moves', () => {
  const drawn = inForce({ colors: 'custom', context: 'mint', week: 'rose', paneAccent: 'sky', paneUsage: 'rose', paneWorkflow: 'lime', bandAccent: 'rose', bandWorkflow: 'gold' }, undefined, GIVEN)
  // Free: only the pressed row.
  expect(huesMoved(drawn, 'context', 'indigo')).toEqual({ context: 'indigo' })
  // Held by the other reading: the two swap.
  expect(huesMoved(drawn, 'context', 'rose')).toEqual({ context: 'rose', week: 'mint' })
  expect(huesMoved(drawn, 'bandWorkflow', 'rose')).toEqual({ bandWorkflow: 'rose', bandAccent: 'gold' })
  // Any two of the pane's three.
  expect(huesMoved(drawn, 'paneWorkflow', 'sky')).toEqual({ paneWorkflow: 'sky', paneAccent: 'lime' })
  expect(huesMoved(drawn, 'paneAccent', 'rose')).toEqual({ paneAccent: 'rose', paneUsage: 'sky' })
  // The hue a row holds already: nothing moves, so nothing is written.
  expect(huesMoved(drawn, 'week', 'rose')).toEqual({})
  expect(huesMoved(inForce(undefined, undefined, GIVEN), 'paneUsage', 'gold')).toEqual({})
  // Not a hue, or not a row: nothing.
  for (const [key, value] of [['context', 'coral'], ['context', '#5ef2ff'], ['palette', 'sky'], ['colors', 'custom'], ['later', 'sky']]) expect(huesMoved(drawn, key!, value), `${key} ${value}`).toEqual({})
})
