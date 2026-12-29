// The look fold at the pane's foot: shut by default, `▸ look`; open, its rows in three groups by
// where they draw. The backdrop on Desktop (its menu, and its rows while it shows an idea); above
// the prompt the open button and the prompt's picture; the pane's picture and its colors. On the
// phone one dim line for the backdrop's rows; in the terminal one dim line in place of the backdrop
// and the picture switches. make default and forget default stand after the rows when each has
// something to do, then turn off here, always, and the last line says more settings are in /config. A press is the thread's,
// kept in the store under its id through a reload and a resume, and wins over the option there.
// Under the tour and the eye checks the fold is hidden, but at an eye check on Desktop whose step
// asks for it.
import { expect, test } from 'claude-code/testing'

import { perform } from '../mod/hooks/acts'
import { pickIdea, turnOff } from '../mod/hooks/backdrop'
import { foldRows } from '../mod/hooks/fold'
import { DWELL_OPTIONS, LABEL_OPTIONS } from '../mod/hooks/legend'
import { IDEAS } from '../mod/hooks/look'
import type { Idea } from '../mod/hooks/look'
import { HUE_NAMES } from '../mod/hooks/look/hue'
import type { Hue } from '../mod/hooks/look/hue'
import type { Place } from '../mod/hooks/look/kit'
import { isPlace, PLACES } from '../mod/hooks/look/place'
import { customLook, dotOf, LOOK_KEYS, shownKeys } from '../mod/hooks/palette'
import type { HueKey, Look, LookKey } from '../mod/hooks/palette'
import { cells, inForce, lookOf, tidyChosen } from '../mod/hooks/register'
import type { Given } from '../mod/hooks/register'
import { eyeChecks, LOOK_FOLD, STEPS, TOUR, uiAct } from '../mod/hooks/scenarios'
import type { Act } from '../mod/hooks/scenarios'
import { LAYER_PICKS } from '../mod/hooks/shade'
import { askedIds, bandOn, command, drive, engine, gathersAt, hasFigures, keyed, laid, paneOn, readings, secondAt, start, store, wrapped } from './harness'
import { paneLayers } from './picture-layers'

const fold: Act = { do: 'open', id: LOOK_FOLD }
const sw = (what: 'band' | 'pane' | 'scale' | 'fresh' | 'motion', on: boolean): Act => ({ do: 'switch', what, on })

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

// How many Svgs a drawing holds. The pane draws its picture on Desktop in three: the floor, the
// picture and the hover layer.
const LAYERED = 3
function svgs(node: unknown): number {
  if (Array.isArray(node)) return node.reduce((n: number, kid) => n + svgs(kid), 0)
  if (!node || typeof node !== 'object') return 0
  const el = node as { type?: string; children?: unknown[] }
  return (el.type === 'Svg' ? 1 : 0) + svgs(el.children ?? [])
}

// A switch's row as the terminal would lay it out, and which of its two is the one in force.
function switchOf(tree: unknown, what: 'band' | 'pane' | 'open-button' | 'scale' | 'fresh' | 'motion'): { said: string; isOn: boolean } {
  const row = keyed(tree, `look-${what}`)
  const on = keyed(tree, `look-${what}-on`) as { props: Record<string, unknown> }
  const off = keyed(tree, `look-${what}-off`) as { props: Record<string, unknown> }
  expect(on.props.dimColor === true).toBe(!off.props.dimColor)
  return { said: laid(row).trimEnd(), isOn: !on.props.dimColor }
}

async function desktop($: any, on: any, acts: Act[] = []) {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneOn('desktop'))
  for (const act of acts) await drive($, pane, act)
  return pane
}

// ---------- the fold ----------

test('the fold is shut by default: one line just above the foot, and nothing of it but its toggle', { timeoutMs: 30_000 }, async ($, on) => {
  const pane = await desktop($, on)
  const tree = await pane.drawn()
  expect(laid(keyed(tree, 'look-head'))).toBe('▸ look')
  const keys = keysOf(tree)
  expect(keys.filter(k => k.startsWith('look-'))).toEqual(['look-head', 'look-fold'])
  expect(keys.indexOf('look-head') + 2).toBe(keys.indexOf('foot'))
})

// The fold's rows, by their keys, in order: the group heads, the rows, the default rows, turn off here and
// the last line.
const ROWS = /^look-(group-backdrop|backdrop|tint|hue-context|hue-week|layer|life|idle|scene|copies|phone|desktop|group-prompt|open-button|band|band-colors|hue-bandAccent|hue-bandWorkflow|group-pane|pane|colors|hue-paneAccent|hue-paneUsage|hue-paneWorkflow|scale|fresh|motion|default-make|default-forget|turn-off|config)$/
const rowsOf = (tree: unknown) => keysOf(tree).filter(k => ROWS.test(k))
// Every row of the open fold as the terminal lays it out, one line a row, the head first.
const linesOf = (tree: unknown) => ['look-head', ...rowsOf(tree)].map(key => laid(keyed(tree, key)).trimEnd())
const OPEN_BUTTON = '    open button     on · off  while nothing is at work, here and in new threads'
// The pane's picture rows as each surface draws them: where the picture is drawn, and where the bar
// line is (the terminal, and the pane with its picture off). The floor's motion only on Desktop's picture.
const SCALE = '    token scale     on · off  dashed lines with round figures'
const SCALE_BARS = '    token scale     on · off  the tallest bar\'s figure at the line\'s end'
const COUNT = '    tokens counted  all · without cache reads  the pillars\' heights and dashed lines; the rows and header count all'
const COUNT_BARS = '    tokens counted  all · without cache reads  the bars and their figure; the rows still count all'
const MOTION = '    floor motion    on · off  the floor flows and rings spread while an agent works, unless the system asks for less motion'
const TURN_OFF_NOTE = '/skyggn on brings skyggn back; this hides it in this thread'
const TURN_OFF = `  turn off here  ${TURN_OFF_NOTE}`

test('opened on Desktop at rest it holds three groups: the backdrop at off, above the prompt, the pane; then the last line', async ($, on) => {
  const pane = await desktop($, on, [fold])
  const tree = await pane.drawn()
  expect(laid(keyed(tree, 'look-head'))).toBe('▾ look')
  expect(rowsOf(tree)).toEqual(['look-group-backdrop', 'look-backdrop', 'look-group-prompt', 'look-open-button', 'look-band', 'look-band-colors', 'look-group-pane', 'look-pane', 'look-colors', 'look-scale', 'look-fresh', 'look-motion', 'look-turn-off', 'look-config'])
  expect(linesOf(tree)).toEqual([
    '▾ look',
    '  the backdrop',
    '    backdrop: off ▾',
    '  above the prompt',
    OPEN_BUTTON,
    '    prompt picture  on · off',
    '    prompt colors: as pane ▾',
    '  the pane',
    '    pane picture    on · off',
    '    pane colors: grid (its own) ▾',
    SCALE,
    COUNT,
    MOTION,
    TURN_OFF,
    '  more settings are in /config',
  ])
  const menu = keyed(tree, 'look-idea') as { props: { options: { value: string }[] } }
  expect(menu.props.options.map(o => o.value)).toEqual(['off', 'rivers', 'aurora', 'plumb', 'eitr', 'frost', 'fimbul', 'blek'])
  const palettes = keyed(tree, 'look-palette') as { props: { options: { value: string; label?: string }[] } }
  expect(palettes.props.options.map(o => o.label ?? o.value)).toEqual(['grid (its own)', 'paper', 'warm', 'lit', 'hologram', 'ember', 'mono', 'custom'])
  const prompt = keyed(tree, 'look-band-palette') as { props: { options: { value: string; label?: string }[] } }
  expect(prompt.props.options.map(o => o.label ?? o.value)).toEqual(['as pane', 'grid', 'paper', 'warm', 'lit', 'hologram', 'ember', 'mono', 'custom'])
  expect(prompt.props.options.map(o => o.value)).toEqual(['pane', 'grid', 'paper', 'warm', 'lit', 'hologram', 'ember', 'mono', 'custom'])
  // No dots while nothing is custom, and no note under the prompt's colors.
  expect(keysOf(tree).filter(key => key.startsWith('look-hue-') || key === 'look-band-colors-note')).toEqual([])
  for (const key of ['look-tint', 'look-tint-pick', 'look-scene', 'look-copies', 'look-labels', 'look-copies-pick', 'look-backdrop-note', 'look-desktop', 'look-phone', 'look-default-make', 'look-default-forget']) expect(keysOf(tree).includes(key), key).toBe(false)
  expect(switchOf(tree, 'open-button')).toEqual({ said: OPEN_BUTTON, isOn: true })
  expect(switchOf(tree, 'band')).toEqual({ said: '    prompt picture  on · off', isOn: false })
  expect(switchOf(tree, 'pane')).toEqual({ said: '    pane picture    on · off', isOn: true })
  // The heads, the note and the last line are dim.
  for (const key of ['look-group-backdrop', 'look-group-prompt', 'look-group-pane', 'look-open-button-note', 'look-config']) {
    const line = keyed(tree, key) as { children: { props: Record<string, unknown> }[] }
    expect(line.children[0]?.props.dimColor, key).toBe(true)
  }
  // A second press folds it again.
  await drive($, pane, fold)
  expect(keysOf(await pane.drawn()).filter(k => k.startsWith('look-'))).toEqual(['look-head', 'look-fold'])
})

test('in the terminal the backdrop and the picture switches are not drawn: one dim line says where the pictures are, then the open button, the prompt\'s colors and the pane\'s colors', async ($, on) => {
  engine(on)
  await start($, 'terminal')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneOn('terminal'))
  await drive($, pane, fold)
  const tree = await pane.drawn()
  const keys = keysOf(tree)
  for (const key of ['look-band', 'look-pane', 'look-band-on', 'look-pane-off', 'look-backdrop', 'look-idea', 'look-phone', 'look-tint', 'look-tint-pick', 'look-group-backdrop']) expect(keys.includes(key), key).toBe(false)
  const line = keyed(tree, 'look-desktop') as { children: { props: Record<string, unknown> }[] }
  expect(line.children[0]?.props.dimColor).toBe(true)
  expect(linesOf(tree)).toEqual([
    '▾ look',
    '  pictures are drawn outside a terminal',
    '  above the prompt',
    OPEN_BUTTON,
    '    prompt colors: as pane ▾',
    '  the pane',
    '    pane colors: grid (its own) ▾',
    SCALE_BARS,
    COUNT_BARS,
    TURN_OFF,
    '  more settings are in /config',
  ])
})

test('on the phone one dim line stands for the backdrop\'s rows; the groups above the prompt and the pane are as on Desktop', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/', surface: 'mobile', isInteractive: true })
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount({ ...paneOn('desktop'), surface: 'mobile' })
  await drive($, pane, fold)
  const tree = await pane.drawn()
  const line = keyed(tree, 'look-phone') as { children: { props: Record<string, unknown> }[] }
  expect(line.children[0]?.props.dimColor).toBe(true)
  for (const key of ['look-backdrop', 'look-idea', 'look-tint', 'look-tint-pick', 'look-scene', 'look-copies', 'look-group-backdrop']) expect(keysOf(tree).includes(key), key).toBe(false)
  expect(linesOf(tree)).toEqual([
    '▾ look',
    '  the backdrop is drawn in the Desktop app',
    '  above the prompt',
    OPEN_BUTTON,
    '    prompt picture  on · off',
    '    prompt colors: as pane ▾',
    '  the pane',
    '    pane picture    on · off',
    '    pane colors: grid (its own) ▾',
    SCALE,
    COUNT,
    TURN_OFF,
    '  more settings are in /config',
  ])
})

// ---------- each key kept, and the control that changes it ----------

// Every key the fold keeps, by a press that changes it. The controls of the backdrop's own rows are drawn only while an
// idea stands, which takes a build with a theme: test backdrop-set presses them.
const PRESS_OF: Record<LookKey, Act> = {
  backdrop: { do: 'backdrop', scene: 'off' }, colors: { do: 'colors', value: 'own' }, context: { do: 'hue', key: 'context', value: 'sky' }, week: { do: 'hue', key: 'week', value: 'sky' },
  layer: { do: 'layer', value: 'off' }, life: { do: 'life', value: '1' }, idle: { do: 'switch', what: 'idle', on: true },
  labels: { do: 'labels', place: 'top' }, dwell: { do: 'dwell', value: 'slow' }, extras: { do: 'extra', word: 'tokens' }, copies: { do: 'copies', value: '2' },
  band: sw('band', true), bandColors: { do: 'band-colors', value: 'lit' }, bandAccent: { do: 'hue', key: 'bandAccent', value: 'sky' }, bandWorkflow: { do: 'hue', key: 'bandWorkflow', value: 'sky' },
  pane: sw('pane', true), palette: { do: 'palette', value: 'lit' }, paneAccent: { do: 'hue', key: 'paneAccent', value: 'sky' }, paneUsage: { do: 'hue', key: 'paneUsage', value: 'sky' }, paneWorkflow: { do: 'hue', key: 'paneWorkflow', value: 'sky' },
  scale: sw('scale', true), fresh: sw('fresh', true), motion: sw('motion', true),
}
const OF_AN_IDEA: LookKey[] = ['colors', 'context', 'week', 'layer', 'life', 'idle', 'labels', 'dwell', 'extras', 'copies']
const controlOf = (key: LookKey): string => {
  const how = uiAct(PRESS_OF[key])
  return 'press' in how ? how.press : 'select' in how ? how.select : ''
}

test('each key kept has a control of its own that an act reaches; with no idea drawn all stand on Desktop but those of an idea', async ($, on) => {
  expect(new Set(LOOK_KEYS.map(controlOf)).size).toBe(LOOK_KEYS.length)
  expect(['layer', 'life', 'idle', 'dwell'].map(key => controlOf(key as LookKey))).toEqual(['look-layer-pick', 'look-life-pick', 'look-idle-on', 'look-dwell-pick'])
  expect(uiAct({ do: 'switch', what: 'idle', on: false })).toEqual({ press: 'look-idle-off' })
  const pane = await desktop($, on, [fold, { do: 'band-colors', value: 'custom' }, { do: 'palette', value: 'custom' }])
  const keys = keysOf(await pane.drawn())
  expect(LOOK_KEYS.filter(key => !keys.includes(controlOf(key)))).toEqual(OF_AN_IDEA)
})

// A menu hands on only a word it offers, so an act is asked straight, over an engine that holds the presses alone: what
// is held after it, from what was held before.
async function writtenBy(before: Record<string, unknown>, act: Act): Promise<unknown> {
  let held: unknown = before
  const bare: any = {
    state: { get: async () => ({ value: held, version: 1 }), set: async (_: unknown, value: unknown) => { held = value; return { isSet: true, version: 2 } } },
    session: { id: async () => 'T1' },
    store: { get: async () => undefined, set: async () => undefined },
    clock: { now: async () => 1, every: () => ({ cancel() {} }) },
    ui: { invalidate() {} },
  }
  await perform(bare, act)
  return held
}

test('the acts of the layer\'s two menus write a word each takes, the dial as a number, and none that it does not', async () => {
  const written = (act: Act) => writtenBy({ layer: 'off', life: 2 }, act)
  expect(await written({ do: 'layer', value: 'own' })).toEqual({ layer: 'own', life: 2 })
  for (const value of ['snowfall', 'ring', 'breath', 'off']) expect(await written({ do: 'layer', value }), value).toEqual({ layer: value, life: 2 })
  for (const value of ['snow', 'its own', 'figures', 'rivers', 'Ring', '']) expect(await written({ do: 'layer', value }), value).toEqual({ life: 2 })
  expect(await written({ do: 'life', value: 'auto' })).toEqual({ layer: 'off', life: 'auto' })
  for (const value of ['0', '0.5', '1', '1.5', '2']) expect(await written({ do: 'life', value }), value).toEqual({ layer: 'off', life: Number(value) })
  for (const value of ['3', '-1', '0.7', 'Auto', 'lots', '']) expect(await written({ do: 'life', value }), value).toEqual({ layer: 'off' })
})

// ---------- the labels at the pointer ----------

test('the labels\' menu offers its four places and then the pointer, which no place is; the row under it offers the three waits; each act writes a word it takes and none that it does not', async () => {
  expect(LABEL_OPTIONS.map(({ value, label }) => `${value}: ${label}`)).toEqual(['own: in the picture', 'foot: by the prompt', 'top: at the top', 'split: top and prompt', 'pointer: at the pointer'])
  expect([PLACES.includes('pointer' as Place), isPlace('pointer')]).toEqual([false, false])
  expect(DWELL_OPTIONS.map(({ value }) => value)).toEqual(['quick', 'normal', 'slow'])
  const before = { labels: 'top', dwell: 'slow' }
  expect(await writtenBy(before, { do: 'labels', place: 'pointer' })).toEqual({ labels: 'pointer', dwell: 'slow' })
  for (const place of ['at the pointer', 'Pointer', '']) expect(await writtenBy(before, { do: 'labels', place }), place).toEqual({ dwell: 'slow' })
  for (const value of ['quick', 'normal', 'slow']) expect(await writtenBy(before, { do: 'dwell', value }), value).toEqual({ labels: 'top', dwell: value })
  for (const value of ['1', 'Quick', 'constructor', '']) expect(await writtenBy(before, { do: 'dwell', value }), value).toEqual({ labels: 'top' })
})

test('with the labels at the pointer the rows that count are the labels and how long the pointer rests, over an idea the figures play over, and over frost, which has a second layer there, the layer too; over any other they are those of labels in the picture', () => {
  const shown = (idea: Idea, picks: Record<string, unknown>, at: { surface?: string; hasTheme?: boolean } = {}) => shownKeys({ surface: 'desktop', hasTheme: true, menu: idea, ...at }, inForce({ backdrop: idea, ...picks }, undefined, GIVEN_UNSET))
  const OF_LAYER = ['layer', 'life', 'idle']
  for (const idea of IDEAS) for (const layer of LAYER_PICKS) {
    const what = `${idea}, its layer ${layer}`
    const inPicture = shown(idea, { layer, labels: 'own' })
    // Snow that gathers brings the figures itself, so the labels, the extra labels and the copies give way at each of their
    // places, and its own three rows stand.
    if (gathersAt(idea, layer)) {
      const own = shown(idea, { layer: 'own', labels: 'own' })
      const brought = own.flatMap((key): LookKey[] => (key === 'labels' ? ['dwell'] : ['extras', 'copies'].includes(key) ? [] : [key]))
      // Reached: those three stand under the design's own layer.
      expect(own.length - brought.length, what).toBe(2)
      for (const { value } of LABEL_OPTIONS) expect(shown(idea, { layer, labels: value }), `${what}, labels ${value}`).toEqual(brought)
      continue
    }
    // Reached: the rows that give way stand with the labels in the picture.
    expect(['layer', 'labels', 'extras', 'copies'].filter(key => !(inPicture as string[]).includes(key)), what).toEqual([])
    // The layer is still picked where the idea has a second one at the pointer; how much it moves and keep moving are not.
    const gone = [...OF_LAYER.filter(key => key !== 'layer' || !secondAt(idea)), 'extras', 'copies']
    const wanted = inPicture.flatMap((key): LookKey[] => (key === 'labels' ? ['labels', 'dwell'] : gone.includes(key) ? [] : [key]))
    expect(shown(idea, { layer, labels: 'pointer' }).includes('layer'), what).toBe(idea === 'frost')
    expect(shown(idea, { layer, labels: 'pointer' }), what).toEqual(hasFigures(idea) ? wanted : inPicture)
    for (const at of [{ surface: 'mobile' }, { surface: 'terminal' }, { hasTheme: false }]) expect(shown(idea, { layer, labels: 'pointer' }, at), `${what} ${JSON.stringify(at)}`).toEqual(shown(idea, { layer }, at))
  }
  // Reached: the figures play over some idea.
  expect(IDEAS.some(hasFigures)).toBe(true)
})

// The rows as the fold makes them of the picks. An idea's rows stand only while its theme does, which the oldest builds
// have none of: so the idea is set here over a theme that takes it, and the rows are asked straight, on every build. A
// small layer's pick is one kept from another idea: over frost it stands as frost's own.
const THEMED: any = { theme: { set: async () => undefined, clear: async () => undefined }, clock: { every: () => ({ cancel() {} }) } }
const AT_POINTER_ROWS = /^look-(layer|life|idle|pointer-note|scene|dwell|extras|copies)$/
const STILL_NOTE = '    with labels at the pointer the picture stands still; your other picks are kept'
// The rows from the layer's to the copies', as the fold lays them out at a thread's picks.
function askedRows($: any, on: any) {
  let chosen: Record<string, unknown> & { backdrop: Idea } = { backdrop: 'frost' }
  on('ui.render', { component: 'Pane', requestId: 'rows' }, async ($$: any, e: any) => {
    const els = $$.ui.resolve(e)
    const { Box } = els
    return <Box>{await foldRows($$, els, { surface: 'desktop', cols: 80, shownAt: 0, picks: inForce(chosen, undefined, GIVEN_UNSET), w: { active: false, index: 0, stage: 'intro', results: {} }, isGuided: false, isLookOpen: true, isDemo: false, hasHologram: true })}</Box>
  })
  engine(on)
  return async (picks: typeof chosen): Promise<string[]> => {
    chosen = picks
    expect(await pickIdea(THEMED, picks.backdrop)).toBe(true)
    const pane = await $.ui.mount({ ...paneOn('desktop'), plugin: 'other', requestId: 'rows' })
    const tree = await pane.drawn()
    await pane.unmount()
    return keysOf(tree).filter(key => AT_POINTER_ROWS.test(key)).map(key => laid(keyed(tree, key)).trimEnd())
  }
}
const NO_SAY = ['    layer: its own ▾  moves while Claude works and near the pointer', '    with labels at the pointer movement and keep moving have no say; your picks are kept']
test('with the labels at the pointer the layer\'s row stands over frost, at its own with the line that says which rows have no say, and at off with the line that says that the picture stands still; over any other idea no row of the layer stands, and the line says that the picture stands still', async ($, on) => {
  const linesAt = askedRows($, on)
  for (const idea of IDEAS) for (const layer of ['own', 'ring', 'off'] as const) {
    const lines = await linesAt({ backdrop: idea, labels: 'pointer', layer })
    const above = idea !== 'frost' ? [STILL_NOTE] : layer === 'off' ? ['    layer: off ▾', STILL_NOTE] : NO_SAY
    expect(lines, `${idea}, its layer ${layer}`).toEqual([...above, '    labels: at the pointer ▾', '    figures come: normal ▾  once the pointer rests beside the words'])
  }
  await turnOff(THEMED)
})

test('with snow that gathers picked over fimbul, its row, the movement and keep moving stand at every place of the labels, one line stands for the labels and what goes with them, and how long the pointer rests under it; over another idea its pick reads as that idea\'s own', async ($, on) => {
  const linesAt = askedRows($, on)
  for (const labels of ['own', 'foot', 'top', 'split', 'pointer']) {
    expect(await linesAt({ backdrop: 'fimbul', labels, layer: 'gather', life: 1.5, dwell: 'slow' }), labels).toEqual([
      '    layer: snow that gathers ▾  stones and tracks come with the hours and turns',
      '    movement: 1.5 ▾  at 0 it still answers the pointer and shows a wait',
      '    keep moving     on · off  between turns too; the graphics card then goes on working',
      '    labels and extra labels have no say with this layer; your picks, text copies too, are kept',
      '    figures come: slow ▾  once the pointer rests beside the words',
    ])
  }
  // At the pointer, since the rows of labels in a picture ask the figures told, which a test's own hook may not.
  for (const idea of IDEAS.filter(each => each !== 'fimbul')) {
    expect(await linesAt({ backdrop: idea, labels: 'pointer', layer: 'gather' }), idea).toEqual([...(idea === 'frost' ? NO_SAY : [STILL_NOTE]), '    labels: at the pointer ▾', '    figures come: normal ▾  once the pointer rests beside the words'])
  }
  await turnOff(THEMED)
})

// ---------- make default, forget default, and the open button row ----------

const DEFAULT = 'look-default-1'
const MAKE = '  make default  the rows above, for new threads'
const FORGET = '  forget default  new threads then start from /config'
const endingOf = (tree: unknown) => ['look-default-make', 'look-default-forget'].filter(key => keyed(tree, key) !== undefined).map(key => laid(keyed(tree, key)))

for (const surface of ['desktop', 'mobile', 'terminal'] as const) {
  test(`make default stands once a row the fold shows differs from what a new thread starts with, and saves the rows shown; forget default then stands [${surface}]`, async ($, on) => {
    engine(on)
    const seen = store(on)
    askedIds(on)
    await $.session.start({ cwd: '/', surface, isInteractive: true })
    const pane = await $.ui.mount({ ...paneOn(surface === 'terminal' ? 'terminal' : 'desktop'), surface })
    await drive($, pane, fold)
    // At rest, nothing differs and no default stands: neither row.
    expect(endingOf(await pane.drawn())).toEqual([])
    await drive($, pane, { do: 'palette', value: 'lit' })
    const tree = await pane.drawn()
    expect(endingOf(tree)).toEqual([MAKE])
    expect(rowsOf(tree).slice(-3)).toEqual(['look-default-make', 'look-turn-off', 'look-config'])
    const note = keyed(tree, 'look-default-make-note') as { children: { props: Record<string, unknown> }[] }
    expect(note.children[0]?.props.dimColor).toBe(true)
    await drive($, pane, { do: 'make-default', keys: [] })
    // The rows this surface shows, as this thread draws them: the backdrop's menu on Desktop, the
    // picture switches where a picture is drawn, the prompt's and the pane's colors, the token scale
    // and the count everywhere, the floor's motion on Desktop's picture.
    const SAVED = {
      desktop: { backdrop: 'off', band: false, bandColors: 'pane', pane: true, palette: 'lit', scale: true, fresh: false, motion: true },
      mobile: { band: false, bandColors: 'pane', pane: true, palette: 'lit', scale: true, fresh: false },
      terminal: { bandColors: 'pane', palette: 'lit', scale: true, fresh: false },
    }
    expect(seen.held[DEFAULT]).toEqual(SAVED[surface])
    expect(endingOf(await pane.drawn())).toEqual([FORGET])
    // The pane's colors as drawn did not move.
    expect(laid(keyed(await pane.drawn(), 'look-colors'))).toBe('    pane colors: lit ▾')
  })
}

test('make default and forget default both stand while a default stands and a row differs from it', async ($, on) => {
  engine(on)
  store(on, { [DEFAULT]: { palette: 'lit' } })
  askedIds(on)
  await start($, 'terminal')
  const pane = await $.ui.mount(paneOn('terminal'))
  await drive($, pane, fold)
  // A new thread's start reads the default: the pane's colors are lit, with no press here.
  expect(laid(keyed(await pane.drawn(), 'look-colors'))).toBe('    pane colors: lit ▾')
  expect(endingOf(await pane.drawn())).toEqual([FORGET])
  await drive($, pane, { do: 'palette', value: 'ember' })
  expect(endingOf(await pane.drawn())).toEqual([MAKE, FORGET])
})

test('the open button row: a press of off is kept with the default at once, the band\'s open button goes in this thread, and the next start reads it', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  const seen = store(on)
  askedIds(on)
  const chosen: unknown[] = []
  on('state.set', (_: any, e: any, next: any) => {
    if (e.key === 'chosen') chosen.push(e.value)
    return next(e)
  })
  await start($, 'desktop')
  const band = await $.ui.mount(bandOn('desktop'))
  const pane = await $.ui.mount(paneOn('desktop'))
  await drive($, pane, fold)
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  expect(switchOf(await pane.drawn(), 'open-button').isOn).toBe(true)
  await drive($, pane, { do: 'open-button', on: false })
  expect(seen.held[DEFAULT]).toEqual({ openButton: false })
  expect(seen.log.slice(-2)).toEqual([`get ${DEFAULT}`, `set ${DEFAULT}`])
  expect(await band.find({ key: 'skyggn-idle' })).toBeUndefined()
  expect(switchOf(await pane.drawn(), 'open-button').isOn).toBe(false)
  // Not a thread's pick: nothing of it is in this thread's picks, and no row says a default stands.
  expect(chosen).toEqual([])
  expect(endingOf(await pane.drawn())).toEqual([])
  await start($, 'desktop')
  expect(await band.find({ key: 'skyggn-idle' })).toBeUndefined()
  await drive($, pane, { do: 'open-button', on: true })
  expect(seen.held[DEFAULT]).toEqual({ openButton: true })
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
})

test('the open button row: a saved on wins over the option off', { options: { openButton: false } }, async ($, on) => {
  engine(on)
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  const band = await $.ui.mount(bandOn('desktop'))
  // Reached: the option alone draws no open button.
  expect(await band.find({ key: 'skyggn-idle' })).toBeUndefined()
  seen.held[DEFAULT] = { openButton: true }
  await start($, 'desktop')
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  const pane = await $.ui.mount(paneOn('desktop'))
  await drive($, pane, fold)
  expect(switchOf(await pane.drawn(), 'open-button').isOn).toBe(true)
})

test('the open button row keeps a default another thread made after this one started, and this thread draws as it started', async ($, on) => {
  engine(on)
  const seen = store(on)
  askedIds(on)
  await start($, 'terminal')
  const pane = await $.ui.mount(paneOn('terminal'))
  await drive($, pane, fold)
  // Another thread makes a default after this one's start.
  seen.held[DEFAULT] = { palette: 'lit', later: 1 }
  await drive($, pane, { do: 'open-button', on: false })
  expect(seen.held[DEFAULT]).toEqual({ palette: 'lit', later: 1, openButton: false })
  // This thread takes nothing of it but the open button's state until its next start.
  expect(laid(keyed(await pane.drawn(), 'look-colors'))).toBe('    pane colors: grid (its own) ▾')
  expect(endingOf(await pane.drawn())).toEqual([])
  await start($, 'terminal')
  expect(laid(keyed(await pane.drawn(), 'look-colors'))).toBe('    pane colors: lit ▾')
  expect(endingOf(await pane.drawn())).toEqual([FORGET])
})

test('make default keeps this thread\'s own open button state: one another thread saved since reaches it at its next start', async ($, on) => {
  engine(on)
  const seen = store(on, { [DEFAULT]: { palette: 'lit' } })
  askedIds(on)
  await start($, 'terminal')
  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  await drive($, pane, fold)
  // Another thread turns the open button off after this one's start.
  seen.held[DEFAULT] = { palette: 'lit', openButton: false }
  await drive($, pane, { do: 'palette', value: 'ember' })
  await drive($, pane, { do: 'make-default', keys: [] })
  // The record keeps that state as stored; this thread keeps its own until its next start.
  expect(seen.held[DEFAULT]).toEqual({ palette: 'ember', bandColors: 'pane', scale: true, fresh: false, openButton: false })
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  expect(switchOf(await pane.drawn(), 'open-button').isOn).toBe(true)
  expect(endingOf(await pane.drawn())).toEqual([FORGET])
  await start($, 'terminal')
  expect(await band.find({ key: 'skyggn-idle' })).toBeUndefined()
  // A press of the row here is this thread's own, and stands over a state another thread saves since.
  await drive($, pane, { do: 'open-button', on: true })
  seen.held[DEFAULT] = { palette: 'ember', openButton: false }
  await drive($, pane, { do: 'palette', value: 'mono' })
  await drive($, pane, { do: 'make-default', keys: [] })
  expect(seen.held[DEFAULT]).toEqual({ palette: 'mono', bandColors: 'pane', scale: true, fresh: false, openButton: false })
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  expect(switchOf(await pane.drawn(), 'open-button').isOn).toBe(true)
})

// turn off here: always below the default rows, so make default's note names only rows above it, and
// above the last line; on every surface the fold is drawn on.
for (const surface of ['desktop', 'mobile', 'terminal'] as const) {
  test(`turn off here stands after make default and forget default and before the last line, its note dim [${surface}]`, async ($, on) => {
    engine(on)
    store(on, { [DEFAULT]: { palette: 'lit' } })
    askedIds(on)
    await $.session.start({ cwd: '/', surface, isInteractive: true })
    const pane = await $.ui.mount({ ...paneOn(surface === 'terminal' ? 'terminal' : 'desktop'), surface })
    await drive($, pane, fold)
    expect(rowsOf(await pane.drawn()).slice(-3)).toEqual(['look-default-forget', 'look-turn-off', 'look-config'])
    await drive($, pane, { do: 'palette', value: 'ember' })
    const tree = await pane.drawn()
    expect(rowsOf(tree).slice(-4)).toEqual(['look-default-make', 'look-default-forget', 'look-turn-off', 'look-config'])
    expect(laid(keyed(tree, 'look-turn-off'))).toBe(TURN_OFF)
    const note = keyed(tree, 'look-turn-off-note') as { children: { props: Record<string, unknown> }[] }
    expect(note.children[0]?.props).toMatchObject({ dimColor: true, wrap: 'wrap' })
    expect(keyed(tree, 'look-turn-off-press')).toMatchObject({ type: 'Button', props: { plain: true, label: 'turn off here' } })
  })
}

// A text broken between its words, as the terminal breaks a note that wraps, within `width` cells.
function byWords(text: string, width: number): string[] {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1]
    if (last !== undefined && cells(`${last} ${word}`) <= width) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

// Laid out at the dock's 38 columns in the terminal and at the narrowest pane on Desktop: the press keeps
// its line, and the note under it wraps word by word within the width, `/skyggn on` never parted: it
// leads the note, so no width breaks it, as every width from 18 to 118 cells shows.
for (const [surface, cols] of [['terminal', 38], ['desktop', 30]] as const) {
  test(`turn off here at ${cols} columns [${surface}]: the press whole on its line, its note wrapping within the width`, async ($, on) => {
    engine(on)
    await start($, surface)
    await command($, 'skyggn-demo', 'mixed')
    const seat = paneOn(surface)
    const pane = await $.ui.mount({ ...seat, props: { ...seat.props, bodyColumns: cols } })
    await drive($, pane, fold)
    const row = keyed(await pane.drawn(), 'look-turn-off') as { props: Record<string, unknown> }
    const lines = wrapped(row, cols)
    expect(lines[0]?.trimEnd()).toBe('  turn off here')
    expect(lines[1]?.trimStart()).toBe(TURN_OFF_NOTE)
    const note = byWords(TURN_OFF_NOTE, cols - 2)
    for (const line of note) expect(cells(line) <= cols - 2, line).toBe(true)
    expect(note[0]?.startsWith('/skyggn on ')).toBe(true)
    for (let width = 18; width <= 118; width++) expect(byWords(TURN_OFF_NOTE, width).some(line => line.endsWith('/skyggn')), String(width)).toBe(false)
    expect(row.props.flexWrap).toBe('wrap')
  })
}

test('a press keeps every key: the switch it moved is drawn again under the same two keys, and make default comes in after them', async ($, on) => {
  const pane = await desktop($, on, [fold])
  const before = keysOf(await pane.drawn()).filter(k => k.startsWith('look-'))
  await drive($, pane, sw('band', true))
  await drive($, pane, sw('pane', false))
  const after = keysOf(await pane.drawn()).filter(k => k.startsWith('look-'))
  // The floor's motion row goes with the picture it acts on; every other key stands as it was.
  const motion = (k: string) => k.startsWith('look-motion')
  expect(after.some(motion)).toBe(false)
  expect(after.filter(k => !k.startsWith('look-default-'))).toEqual(before.filter(k => !motion(k)))
  expect(after.slice(-7)).toEqual(['look-default-make', 'look-default-make-press', 'look-default-make-note', 'look-turn-off', 'look-turn-off-press', 'look-turn-off-note', 'look-config'])
  await drive($, pane, sw('pane', true))
  expect(keysOf(await pane.drawn()).filter(k => k.startsWith('look-') && !k.startsWith('look-default-'))).toEqual(before)
})

// ---------- the picture's rows: token scale, tokens counted, floor motion ----------
// Each is kept by the one rule the fold's other rows are: this thread's press, else the default, else
// the built-in (no option names them). Each row's lit Button says what is in force, and the picture
// drawn says it too: the dashed levels while the scale is on, the heights without cache reads while
// the count is, the floor's lines flowing while the motion is on and an agent works.

const PICKS = 'look-picks-1'
const PICTURE_ROWS = ['scale', 'fresh', 'motion'] as const
type PictureRows = Partial<Record<(typeof PICTURE_ROWS)[number], boolean>>

// What the rows the fold draws say is in force.
async function rowsInForce(pane: any): Promise<PictureRows> {
  const tree = await pane.drawn()
  return Object.fromEntries(PICTURE_ROWS.filter(what => keyed(tree, `look-${what}`) !== undefined).map(what => [what, switchOf(tree, what).isOn]))
}

// What the Desktop picture draws of the three: the dashed levels, the floor's lines flowing, and the
// pillars' heights, which are told apart by `countsOf` at the end of a test.
const FACE = /<g class="body depth-\d">\s*<g opacity="[\d.]+">[^]*?<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="([\d.]+)"/g
async function pictureSays(pane: any): Promise<{ scale: boolean; motion: boolean; heights: string }> {
  const { floor = '', picture } = await paneLayers(pane, { layered: true })
  const heights = [...picture.matchAll(FACE)].map(m => m[1]).join(' ')
  expect(heights === '').toBe(false)
  return { scale: picture.includes('<g class="levels">'), motion: floor.includes('class="grid flow"'), heights }
}
// The heights the pillars stand at counting all their tokens and without cache reads, read by pressing
// the row each way: a test reads them last, once what it holds of the rows is read.
async function countsOf($: any, pane: any): Promise<{ all: string; fresh: string }> {
  await drive($, pane, sw('fresh', false))
  const all = (await pictureSays(pane)).heights
  await drive($, pane, sw('fresh', true))
  const fresh = (await pictureSays(pane)).heights
  expect(all === fresh, 'the mixed demo\'s pillars stand lower without cache reads').toBe(false)
  return { all, fresh }
}
// The rows as the picture draws them, the count told by the heights.
const drawnAs = (said: { scale: boolean; motion: boolean; heights: string }, counts: { all: string; fresh: string }): PictureRows => ({
  scale: said.scale,
  fresh: said.heights === counts.fresh ? true : said.heights === counts.all ? false : undefined,
  motion: said.motion,
})

async function mixedOpen($: any, on: any, held: Record<string, unknown> = {}) {
  engine(on)
  const seen = store(on, held)
  askedIds(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneOn('desktop'))
  await drive($, pane, fold)
  return { pane, seen }
}

const BUILT_IN = { scale: true, fresh: false, motion: true }
// The options as a thread with none set reads them.
const GIVEN_UNSET: Given = { picture: false, panePicture: true, palette: 'grid', backdrop: 'off', labels: 'own', copies: 'auto', colors: 'own', layer: 'own', openButton: true }
const PRESSED = { scale: false, fresh: true, motion: false }

test('the picture\'s rows: a press is this thread\'s, drawn at once and kept in its record; a press of another row and an idea changed keep it', async ($, on) => {
  const { pane, seen } = await mixedOpen($, on)
  const drawn: [PictureRows, Awaited<ReturnType<typeof pictureSays>>][] = []
  const look = async (rows: PictureRows) => {
    expect(await rowsInForce(pane)).toEqual(rows)
    drawn.push([rows, await pictureSays(pane)])
  }
  await look(BUILT_IN)
  await drive($, pane, sw('scale', false))
  await drive($, pane, sw('fresh', true))
  await drive($, pane, sw('motion', false))
  await look(PRESSED)
  expect(seen.held[PICKS]).toEqual([['T1', PRESSED]])
  await drive($, pane, { do: 'palette', value: 'lit' })
  await drive($, pane, { do: 'backdrop', scene: 'off' })
  await drive($, pane, sw('band', true))
  await look(PRESSED)
  expect(seen.held[PICKS]).toEqual([['T1', { ...PRESSED, palette: 'lit', backdrop: 'off', band: true }]])
  // Each back to its built-in, one at a time, the other two staying.
  await drive($, pane, sw('fresh', false))
  await look({ ...PRESSED, fresh: false })
  await drive($, pane, sw('scale', true))
  await drive($, pane, sw('motion', true))
  await look(BUILT_IN)
  const counts = await countsOf($, pane)
  for (const [rows, said] of drawn) expect(drawnAs(said, counts)).toEqual(rows)
})

test('the picture\'s rows: the default read at start, then a press over it stays this thread\'s through a press of another row', async ($, on) => {
  const { pane } = await mixedOpen($, on, { [DEFAULT]: PRESSED })
  expect(await rowsInForce(pane)).toEqual(PRESSED)
  const first = await pictureSays(pane)
  await drive($, pane, sw('motion', true))
  expect(await rowsInForce(pane)).toEqual({ ...PRESSED, motion: true })
  await drive($, pane, sw('scale', true))
  await drive($, pane, { do: 'palette', value: 'lit' })
  const ALL_ON = { scale: true, fresh: true, motion: true }
  expect(await rowsInForce(pane)).toEqual(ALL_ON)
  const then = await pictureSays(pane)
  const counts = await countsOf($, pane)
  expect(drawnAs(first, counts)).toEqual(PRESSED)
  expect(drawnAs(then, counts)).toEqual(ALL_ON)
})

// A record that holds none of their keys, and one whose value of a key is not of its shape: each key
// read alone, a bad one dropped and the rest kept.
for (const [name, held, inForce] of [
  ['a default with none of the keys', { [DEFAULT]: { palette: 'lit' } }, BUILT_IN],
  ['a default with a bad value beside good ones', { [DEFAULT]: { palette: 'lit', scale: 'off', fresh: 1, motion: false } }, { ...BUILT_IN, motion: false }],
  ['a thread\'s picks with none of the keys', { [PICKS]: [['T1', { palette: 'lit' }]] }, BUILT_IN],
  ['a thread\'s picks with a bad value beside good ones', { [PICKS]: [['T1', { palette: 'lit', scale: false, fresh: 'yes', motion: null }]] }, { ...BUILT_IN, scale: false }],
] as const) {
  test(`the picture's rows read from ${name}`, async ($, on) => {
    const { pane } = await mixedOpen($, on, JSON.parse(JSON.stringify(held)))
    expect(laid(keyed(await pane.drawn(), 'look-colors')).trim()).toBe('pane colors: lit ▾')
    expect(await rowsInForce(pane)).toEqual(inForce)
    const said = await pictureSays(pane)
    expect(drawnAs(said, await countsOf($, pane))).toEqual(inForce)
  })
}

test('the picture\'s rows: make default carries them, as this thread draws them', async ($, on) => {
  const { pane, seen } = await mixedOpen($, on)
  for (const what of PICTURE_ROWS) await drive($, pane, sw(what, !BUILT_IN[what]))
  await drive($, pane, { do: 'make-default', keys: [] })
  expect(seen.held[DEFAULT]).toMatchObject(PRESSED)
})

// Each row pressed alone away from what a new thread starts with offers make default, and pressed
// back takes it away again.
for (const what of PICTURE_ROWS) {
  test(`the picture's rows: ${what} pressed alone offers make default, and pressed back takes it away`, async ($, on) => {
    const { pane } = await mixedOpen($, on)
    const offered = async () => keyed(await pane.drawn(), 'look-default-make') !== undefined
    expect(await offered()).toBe(false)
    await drive($, pane, sw(what, !BUILT_IN[what]))
    expect(await rowsInForce(pane)).toEqual({ ...BUILT_IN, [what]: !BUILT_IN[what] })
    expect(await offered(), what).toBe(true)
    await drive($, pane, sw(what, BUILT_IN[what]))
    expect(await offered(), what).toBe(false)
  })
}

// In the terminal the count row's two values stand together: beside its name where they fit, else on
// a line of their own under the name, set in once more, never one of them alone at the rows' indent.
for (const [cols, lines] of [
  [38, ['    tokens counted', '      all · without cache reads', '     the bars and their figure; the rows still count all']],
  [39, ['    tokens counted', '      all · without cache reads', '     the bars and their figure; the rows still count all']],
  [45, ['    tokens counted  all · without cache reads', '     the bars and their figure; the rows still count all']],
  [80, ['    tokens counted  all · without cache reads', '     the bars and their figure; the rows still count all']],
] as const) {
  test(`in the terminal at ${cols} columns the count row keeps its two values together`, async ($, on) => {
    engine(on)
    await start($, 'terminal')
    await command($, 'skyggn-demo', 'mixed')
    const seat = paneOn('terminal')
    const pane = await $.ui.mount({ ...seat, props: { ...seat.props, bodyColumns: cols } })
    await drive($, pane, fold)
    const row = keyed(await pane.drawn(), 'look-fresh') as { props: Record<string, unknown> }
    expect(row.props.flexDirection).toBe(cols < 45 ? 'column' : 'row')
    expect(wrapped(row, cols).map(line => line.trimEnd())).toEqual(lines)
    // The two values are one Box that does not wrap, so the terminal never parts them.
    const values = keyed(row, 'look-fresh-values') as { props: Record<string, unknown> }
    expect(values.props.flexWrap).toBeUndefined()
    expect(values.props.flexShrink).toBe(0)
    expect(laid(values)).toBe('all · without cache reads')
    // The name and the values fit the columns; the note under them is words that wrap.
    for (const line of wrapped(row, cols).slice(0, -1)) expect(cells(line.trimEnd()) <= cols, line).toBe(true)
  })
}

// A new thread is a new session's module, which one test cannot start: what it reads is the record
// make default wrote, with no press of its own, as `inForce` reads it at the first draw.
test('the picture\'s rows: what make default saves, a thread with no press of its own reads as pressed here', async ($, on) => {
  const { pane, seen } = await mixedOpen($, on)
  for (const what of PICTURE_ROWS) await drive($, pane, sw(what, !BUILT_IN[what]))
  await drive($, pane, { do: 'make-default', keys: [] })
  const made = seen.held[DEFAULT]
  for (const given of [GIVEN_UNSET, { ...GIVEN_UNSET, panePicture: false, palette: 'paper' as const }]) {
    const read = inForce(undefined, made, given)
    expect({ scale: read.scale, fresh: read.fresh, motion: read.motion }).toEqual(PRESSED)
  }
})

test('the picture\'s rows: forget default leaves them as drawn, this thread\'s own now, and out of the record', async ($, on) => {
  const { pane, seen } = await mixedOpen($, on, { [DEFAULT]: PRESSED })
  expect(await rowsInForce(pane)).toEqual(PRESSED)
  await drive($, pane, { do: 'forget-default' })
  const record = seen.held[DEFAULT]
  expect(record === undefined || record === null || PICTURE_ROWS.every(what => !(what in (record as object)))).toBe(true)
  expect(await rowsInForce(pane)).toEqual(PRESSED)
  expect((seen.held[PICKS] as [string, Record<string, unknown>][]).at(-1)?.[1]).toMatchObject(PRESSED)
  const said = await pictureSays(pane)
  expect(drawnAs(said, await countsOf($, pane))).toEqual(PRESSED)
})

test('the fold is not drawn under the tour, which speaks for itself', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneOn('desktop'))
  await command($, 'skyggn-walkthrough', '')
  expect(keysOf(await pane.drawn()).some(k => k.startsWith('look-'))).toBe(false)
})

test('the band\'s open button, with a failure to show, folds an open fold, as it does the legend', async ($, on) => {
  engine(on)
  await start($, 'terminal')
  await command($, 'skyggn-demo', 'failed')
  const pane = await $.ui.mount(paneOn('terminal'))
  await drive($, pane, fold)
  expect(keysOf(await pane.drawn()).includes('look-config')).toBe(true)
  await command($, 'skyggn')
  expect(keysOf(await pane.drawn()).includes('look-config')).toBe(false)
})

test('in a terminal box with no row to spare, the shut fold is left out and the foot stays the last row', async ($, on) => {
  engine(on)
  await start($, 'terminal')
  await command($, 'skyggn-demo', 'mixed')
  const seat = paneOn('terminal')
  const tight = await $.ui.mount({ ...seat, props: { ...seat.props, bodyColumns: 78, scroll: { offset: 0, bodyRows: 12 } } })
  const keys = keysOf(await tight.drawn())
  expect(keys.some(k => k.startsWith('look-'))).toBe(false)
  expect(keys.includes('foot')).toBe(true)
  await tight.unmount()
  const roomy = await $.ui.mount({ ...seat, props: { ...seat.props, bodyColumns: 78, scroll: { offset: 0, bodyRows: 30 } } })
  expect(keysOf(await roomy.drawn()).includes('look-head')).toBe(true)
})

test('in a terminal box with no room left, the open fold takes the list\'s place above the foot, and shut gives it back', async ($, on) => {
  engine(on)
  await start($, 'terminal')
  await command($, 'skyggn-demo', 'mixed')
  const seat = paneOn('terminal')
  const box = (bodyRows: number) => ({ ...seat, props: { ...seat.props, bodyColumns: 78, scroll: { offset: 0, bodyRows } } })
  // Opened where there was room, as a person scrolls to it.
  const roomy = await $.ui.mount(box(30))
  await drive($, roomy, fold)
  await roomy.unmount()
  const pane = await $.ui.mount(box(12))
  const open = keysOf(await pane.drawn())
  expect(open.some(k => k.startsWith('a-') || k.startsWith('r-'))).toBe(false)
  expect(open.filter(k => /^look-(head|desktop|group-prompt|open-button|group-pane|colors|config)$|^foot$/.test(k))).toEqual(['look-head', 'look-desktop', 'look-group-prompt', 'look-open-button', 'look-group-pane', 'look-colors', 'look-config', 'foot'])
  expect(open.includes('skyline')).toBe(true)
  // The demo's banner keeps to its first row, as under the legend.
  expect(open.includes('demo-banner')).toBe(true)
  await drive($, pane, fold)
  const shut = keysOf(await pane.drawn())
  expect(shut.some(k => k.startsWith('a-'))).toBe(true)
  expect(shut.some(k => k.startsWith('look-'))).toBe(false)
})

test('what is kept of a press is read as this version reads it: anything not of its shape is unset', () => {
  expect(tidyChosen(undefined)).toEqual({})
  expect(tidyChosen('on')).toEqual({})
  expect(tidyChosen({ band: 'yes', pane: 1, palette: 'neon' })).toEqual({})
  expect(tidyChosen({ band: true, pane: false, palette: 'lit', other: 3 })).toEqual({ band: true, pane: false, palette: 'lit' })
  // The backdrop's: an idea or off, a place's key or the pointer, auto or a count the scenes draw.
  for (const backdrop of ['off', ...IDEAS]) expect(tidyChosen({ backdrop })).toEqual({ backdrop })
  for (const backdrop of ['moss', '', 'Rivers', 1, true]) expect(tidyChosen({ backdrop })).toEqual({})
  for (const labels of ['own', 'foot', 'top', 'split', 'pointer']) expect(tidyChosen({ labels })).toEqual({ labels })
  for (const labels of ['in the picture', 'by the prompt', 'at the pointer', 'left', 2]) expect(tidyChosen({ labels })).toEqual({})
  // How long the pointer rests before the figures come: one of three words, never its seconds.
  for (const dwell of ['quick', 'normal', 'slow']) expect(tidyChosen({ dwell })).toEqual({ dwell })
  for (const dwell of ['Quick', 'constructor', '', 1, 0.3, null]) expect(tidyChosen({ dwell, labels: 'top' })).toEqual({ labels: 'top' })
  for (const copies of ['auto', 1, 2, 3]) expect(tidyChosen({ copies })).toEqual({ copies })
  for (const copies of [4, 0, '2', 'Auto', 1.5]) expect(tidyChosen({ copies })).toEqual({})
  // The backdrop's colors: exactly `own` or `palette`, never the menu's words or another spelling.
  for (const colors of ['own', 'palette']) expect(tidyChosen({ colors })).toEqual({ colors })
  for (const colors of ['its own', 'Palette', '', 1, true, null]) expect(tidyChosen({ colors })).toEqual({})
  expect(tidyChosen({ backdrop: 'aurora', palette: 'lit', colors: 'palette', copies: 2 })).toEqual({ backdrop: 'aurora', palette: 'lit', copies: 2, colors: 'palette' })
})

// ---------- the pane's picture ----------

test('the picture in the pane switched off: the pane as it is where no picture can be drawn, nothing else moved', async ($, on) => {
  const pane = await desktop($, on)
  const before = await pane.drawn()
  expect(svgs(before)).toBe(LAYERED)
  expect(keysOf(before).includes('holo-rail')).toBe(true)
  await drive($, pane, fold)
  await drive($, pane, sw('pane', false))
  const after = await pane.drawn()
  expect(svgs(after)).toBe(0)
  const keys = keysOf(after)
  expect(keys.includes('holo-rail')).toBe(false)
  expect(keys.some(k => k.startsWith('hp-'))).toBe(false)
  // The token skyline stands where the picture stood, as on a surface that draws none.
  expect(keys.includes('skyline')).toBe(true)
  expect(String(laid(keyed(after, 'skyline'))).startsWith('◈ skyggn DEMO  ')).toBe(true)
  // The rows, the menus and the foot are as they were.
  const rows = (keys: string[]) => keys.filter(k => /^(a|r|t)-|^(tools|foot|done-group|demo-banner)$/.test(k))
  expect(rows(keys)).toEqual(rows(keysOf(before)))
  expect(switchOf(after, 'pane').isOn).toBe(false)
})

test('with the picture off the legend names the bars, and none of the hologram\'s lines', async ($, on) => {
  const pane = await desktop($, on, [{ do: 'open', id: '__legend' }])
  const lines = async () => (await readings(pane, pane)).pane.texts
  expect((await lines()).some(t => t.startsWith('In the hologram'))).toBe(true)
  await drive($, pane, fold)
  await drive($, pane, sw('pane', false))
  const off = await lines()
  expect(off.some(t => t.startsWith('In the hologram') || t.startsWith('The floor flows') || t.startsWith('Dashed lines'))).toBe(false)
  expect(['▁▄█ tokens', 'model', 'quiet', 'failed', 'ended'].every(t => off.includes(t))).toBe(true)
})

test('with the picture off an empty pane says there are no agents yet', { options: { panePicture: false } }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneOn('desktop'))
  const tree = await pane.drawn()
  expect(svgs(tree)).toBe(0)
  expect((await readings(pane, pane)).pane.texts.includes('No agents yet.')).toBe(true)
})

test('the option panePicture off draws what the press off draws, and a press on wins over it', { options: { panePicture: false } }, async ($, on) => {
  const pane = await desktop($, on, [fold])
  expect(svgs(await pane.drawn())).toBe(0)
  expect(switchOf(await pane.drawn(), 'pane').isOn).toBe(false)
  await drive($, pane, sw('pane', true))
  expect(svgs(await pane.drawn())).toBe(LAYERED)
  expect(keysOf(await pane.drawn()).includes('holo-rail')).toBe(true)
})

// ---------- the band's picture ----------

test('the picture above the prompt switched on by a press is drawn at the next draw, and a demo turned off and on keeps it', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneOn('desktop'))
  const band = await $.ui.mount(bandOn('desktop'))
  expect(svgs(await band.drawn())).toBe(0)
  await drive($, pane, fold)
  await drive($, pane, sw('band', true))
  const drawn = await band.drawn()
  expect(svgs(drawn)).toBe(1)
  expect(keysOf(drawn).includes('skyggn-rail')).toBe(true)
  // A demo turned off and on again keeps it: the press is the session's, not the demo's.
  await command($, 'skyggn-demo', 'off')
  await command($, 'skyggn-demo', 'mixed')
  expect(svgs(await band.drawn())).toBe(1)
  await drive($, pane, fold)
  await drive($, pane, sw('band', false))
  expect(svgs(await band.drawn())).toBe(0)
})

test('the option bandPicture on, and a press off wins over it; the terminal draws no picture whatever is pressed', { options: { bandPicture: true } }, async ($, on) => {
  const pane = await desktop($, on, [fold])
  const band = await $.ui.mount(bandOn('desktop'))
  expect(svgs(await band.drawn())).toBe(1)
  expect(switchOf(await pane.drawn(), 'band').isOn).toBe(true)
  await drive($, pane, sw('band', false))
  expect(svgs(await band.drawn())).toBe(0)
  await drive($, pane, sw('band', true))
  const terminal = await $.ui.mount(bandOn('terminal'))
  expect(svgs(await terminal.drawn())).toBe(0)
})

test('each switch alone, both off, and both on: any mix holds', async ($, on) => {
  const pane = await desktop($, on, [fold])
  const band = await $.ui.mount(bandOn('desktop'))
  const state = async () => [svgs(await band.drawn()), svgs(await pane.drawn())]
  expect(await state()).toEqual([0, LAYERED])
  await drive($, pane, sw('pane', false))
  expect(await state()).toEqual([0, 0])
  await drive($, pane, sw('band', true))
  expect(await state()).toEqual([1, 0])
  await drive($, pane, sw('pane', true))
  expect(await state()).toEqual([1, LAYERED])
})

// The walkthrough, skipped on to one step and that step run: its demo loads with the step's own
// options, `bandPicture` among them.
async function runStep($: any, pane: any, id: string) {
  await command($, 'skyggn-walkthrough', 'all')
  for (const step of STEPS) {
    if (step.id === id) break
    await pane.press({ key: 'w-skip' })
  }
  await pane.press({ key: 'w-run' })
}

test('a demo step that asks for the band\'s picture has it, though the band was pressed off', { timeoutMs: 60_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneOn('desktop'))
  await drive($, pane, fold)
  await drive($, pane, sw('band', false))
  const band = await $.ui.mount(bandOn('desktop'))
  await command($, 'skyggn-demo', 'mixed')
  expect(svgs(await band.drawn())).toBe(0)
  await command($, 'skyggn-demo', 'off')
  await runStep($, pane, 'band-picture-demo')
  expect(STEPS.find(step => step.id === 'band-picture-demo')?.options).toEqual({ bandPicture: true })
  expect(svgs(await band.drawn())).toBe(1)
})

test('a demo step that asks for no band picture has none, though the band was pressed on', { timeoutMs: 60_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneOn('desktop'))
  await drive($, pane, fold)
  await drive($, pane, sw('band', true))
  const band = await $.ui.mount(bandOn('desktop'))
  await command($, 'skyggn-demo', 'mixed')
  expect(svgs(await band.drawn())).toBe(1)
  await command($, 'skyggn-demo', 'off')
  await runStep($, pane, 'band-picture-off')
  expect(STEPS.find(step => step.id === 'band-picture-off')?.options).toEqual({ bandPicture: false })
  expect(svgs(await band.drawn())).toBe(0)
})

test('a reload keeps a press: the session starts again and the pictures stay as pressed', { options: { bandPicture: true } }, async ($, on) => {
  const pane = await desktop($, on, [fold])
  await drive($, pane, sw('band', false))
  await drive($, pane, sw('pane', false))
  await drive($, pane, { do: 'palette', value: 'lit' })
  await start($, 'desktop')
  const band = await $.ui.mount(bandOn('desktop'))
  expect(svgs(await band.drawn())).toBe(0)
  expect(svgs(await pane.drawn())).toBe(0)
  expect(laid(keyed(await pane.drawn(), 'look-colors'))).toBe('    pane colors: lit ▾')
})

// ---------- the palette ----------

test('a palette picked in the fold colors the next draw, the pane\'s and the band\'s, and wins over the option', { options: { palette: 'paper', bandPicture: true } }, async ($, on) => {
  const pane = await desktop($, on, [fold])
  const band = await $.ui.mount(bandOn('desktop'))
  const paper = lookOf('paper')
  const lit = lookOf('lit')
  const bandDrawn = async () => JSON.stringify(await band.drawn())
  expect(laid(keyed(await pane.drawn(), 'look-colors'))).toBe('    pane colors: paper ▾')
  expect((await bandDrawn()).includes(paper.cool)).toBe(true)
  await drive($, pane, { do: 'palette', value: 'lit' })
  expect(laid(keyed(await pane.drawn(), 'look-colors'))).toBe('    pane colors: lit ▾')
  const drawn = JSON.stringify(await pane.drawn())
  expect(drawn.includes(lit.cool)).toBe(true)
  expect(drawn.includes(paper.cool)).toBe(false)
  const above = await bandDrawn()
  expect(above.includes(lit.cool)).toBe(true)
  expect(above.includes(paper.cool)).toBe(false)
})

test('with every switch at its default the fold\'s shut line is all that is new: the option off and no press draw alike', { options: { bandPicture: false, panePicture: true, palette: 'grid' } }, async ($, on) => {
  const pane = await desktop($, on)
  const band = await $.ui.mount(bandOn('desktop'))
  expect(svgs(await band.drawn())).toBe(0)
  expect(svgs(await pane.drawn())).toBe(LAYERED)
  expect(laid(keyed(await pane.drawn(), 'look-head'))).toBe('▸ look')
})

// ---------- under the tour and the eye checks ----------

test('under the eye checks on Desktop the fold is drawn, shut, only at a step that asks for it; the demo\'s menu and the tour stay hidden', { timeoutMs: 60_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-walkthrough', 'eyes')
  const pane = await $.ui.mount(paneOn('desktop'))
  const checks = eyeChecks('desktop')
  expect(checks.filter(s => s.lookFold).map(s => s.id).sort()).toEqual(STEPS.filter(s => s.id === 'eyes-open-button-idle' || s.id === 'eyes-off' || s.id.startsWith('eyes-backdrop-')).map(s => s.id).sort())
  for (const step of checks) {
    const keys = keysOf(await pane.drawn())
    expect(keys.includes('eyes-good'), step.id).toBe(true)
    expect(keys.filter(k => k.startsWith('look-')), step.id).toEqual(step.lookFold ? ['look-head', 'look-fold'] : [])
    if (step.lookFold) expect(laid(keyed(await pane.drawn(), 'look-head'))).toBe('▸ look')
    for (const key of ['demo-pick', 'foot-tour', 'tour-next']) expect(keys.includes(key), `${step.id} ${key}`).toBe(false)
    await pane.press({ key: 'eyes-skip' })
  }
  // Past the last check, on the card that counts them, it is hidden again.
  expect(keysOf(await pane.drawn()).filter(k => k.startsWith('look-'))).toEqual([])
})

test('under an eye check that draws the fold the person opens it, and its rows are there', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-walkthrough', 'eyes')
  const pane = await $.ui.mount(paneOn('desktop'))
  for (const step of eyeChecks('desktop')) {
    if (step.lookFold) break
    await pane.press({ key: 'eyes-skip' })
  }
  await pane.press({ key: 'look-fold' })
  const keys = keysOf(await pane.drawn())
  expect(laid(keyed(await pane.drawn(), 'look-head'))).toBe('▾ look')
  expect(rowsOf(await pane.drawn())).toEqual(['look-group-backdrop', 'look-backdrop', 'look-group-prompt', 'look-open-button', 'look-band', 'look-band-colors', 'look-group-pane', 'look-pane', 'look-colors', 'look-scale', 'look-fresh', 'look-motion', 'look-turn-off', 'look-config'])
  expect(keys.includes('eyes-good')).toBe(true)
  expect(keys.includes('demo-pick')).toBe(false)
})

test('under the terminal\'s eye checks, which hold none of the backdrop steps, the fold is hidden at each, the check of off\'s too', async ($, on) => {
  engine(on)
  await start($, 'terminal')
  await command($, 'skyggn-walkthrough', 'eyes')
  const pane = await $.ui.mount(paneOn('terminal'))
  const checks = eyeChecks('terminal')
  // The check of off asks for the fold on Desktop alone, where its turn off here can be pressed.
  expect(checks.filter(s => s.lookFold).map(s => s.id)).toEqual(['eyes-off'])
  for (const step of checks) {
    const keys = keysOf(await pane.drawn())
    expect(keys.includes('eyes-good'), step.id).toBe(true)
    expect(keys.filter(k => k.startsWith('look-')), step.id).toEqual([])
    await pane.press({ key: 'eyes-skip' })
  }
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`under the tour the fold is hidden at every stop [${surface}]`, async ($, on) => {
    engine(on)
    await start($, surface)
    await command($, 'skyggn-walkthrough', '')
    const pane = await $.ui.mount(paneOn(surface))
    for (const stop of TOUR) {
      const keys = keysOf(await pane.drawn())
      expect(keys.includes('tour-next'), stop.id).toBe(true)
      expect(keys.filter(k => k.startsWith('look-')), stop.id).toEqual([])
      await pane.press({ key: 'tour-next' })
    }
  })
}

// ---------- the colors of the prompt and the pane ----------

// A row of hue dots: the hue of each of its eight Buttons in order, the one drawn as the primary
// Button, the color of each dot, and the row's note. The dots stand in the row itself, or in the
// terminal on the lines under its name (`look-hue-<key>-dots`).
type Drawn = { type?: string; props: Record<string, unknown>; children: Drawn[] }
function dotsOf(tree: unknown, key: HueKey): { hues: string[]; picked: string[]; colors: string[]; note: string } {
  const row = (keyed(tree, `look-hue-${key}-dots`) ?? keyed(tree, `look-hue-${key}`)) as Drawn
  const buttons = row.children.filter(kid => kid.type === 'Button')
  const note = keyed(tree, `look-hue-${key}-note`)
  return {
    hues: buttons.map(b => String(b.props.key).replace(`look-hue-${key}-`, '')),
    picked: buttons.filter(b => b.props.variant === 'primary').map(b => String(b.props.label)),
    colors: buttons.map(b => String(b.children[0]?.props.color)),
    note: note === undefined ? '' : laid(note),
  }
}

// Every color named in a drawing (a Text's color, a shade, an Svg's source) but the fold's dots,
// which show every hue a row offers.
function huesIn(node: unknown): Set<string> {
  const out = new Set<string>()
  const walk = (n: unknown, key = '') => {
    if (typeof n === 'string') {
      if (key === 'source' || key === 'color' || key === 'backgroundColor') for (const hex of n.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) ?? []) out.add(hex.toLowerCase())
      return
    }
    if (Array.isArray(n)) n.forEach(kid => walk(kid))
    else if (n && typeof n === 'object') {
      if (String((n as { props?: { key?: unknown } }).props?.key ?? '').startsWith('look-hue-')) return
      for (const [k, v] of Object.entries(n)) walk(v, k)
    }
  }
  walk(node)
  return out
}
// Every color a look holds, in lower case.
function looksHues(look: Look): Set<string> {
  const out = new Set<string>()
  const add = (v: unknown) => {
    if (typeof v === 'string' && v.startsWith('#')) out.add(v.toLowerCase())
    else if (v && typeof v === 'object') Object.values(v).forEach(add)
  }
  add(look)
  return out
}
const strays = (tree: unknown, look: Look) => [...huesIn(tree)].filter(hex => !looksHues(look).has(hex))

// The parts of a dim note naming hues: each dot with its color, each word dim.
function notePartsOf(tree: unknown, key: string): { text: string; color?: unknown; dim?: true }[] {
  const said = (keyed(tree, key) as Drawn).children[0] as Drawn
  return said.children.map(part => ({ text: laid(part), ...(part.props.color ? { color: part.props.color } : {}), ...(part.props.dimColor ? { dim: true as const } : {}) }))
}

const custom = (value: string): Act => ({ do: 'palette', value })
const prompt = (value: string): Act => ({ do: 'band-colors', value })
const dot = (key: HueKey, value: Hue): Act => ({ do: 'hue', key, value })

test('at custom each of the prompt\'s and the pane\'s colors rows has its dots under it: eight named by hue, the hue in force the primary Button, each dot in the color it gives, then its note', async ($, on) => {
  const pane = await desktop($, on, [fold, custom('custom'), prompt('custom')])
  const tree = await pane.drawn()
  expect(rowsOf(tree)).toEqual(['look-group-backdrop', 'look-backdrop', 'look-group-prompt', 'look-open-button', 'look-band', 'look-band-colors', 'look-hue-bandAccent', 'look-hue-bandWorkflow', 'look-group-pane', 'look-pane', 'look-colors', 'look-hue-paneAccent', 'look-hue-paneUsage', 'look-hue-paneWorkflow', 'look-scale', 'look-fresh', 'look-motion', 'look-default-make', 'look-turn-off', 'look-config'])
  const named = (name: string) => `${name.padEnd(15)} ${HUE_NAMES.map(hue => `[ ${hue} ]`).join(' ')}`
  expect(linesOf(tree).slice(5, 15)).toEqual([
    '    prompt picture  on · off',
    '    prompt colors: custom ▾',
    `    ${named('accent color')}  ◈, skyggn, the picture's frame`,
    `    ${named('workflow color')}  workflows`,
    '  the pane',
    '    pane picture    on · off',
    '    pane colors: custom ▾',
    `    ${named('accent color')}  ◈, the picture's frame, the context bar`,
    `    ${named('usage color')}  the 5h, week and spend bars`,
    `    ${named('workflow color')}  workflows`,
  ])
  // Each starts at the hue nearest grid's own color for its role.
  const PICKED: [HueKey, string][] = [['bandAccent', 'teal'], ['bandWorkflow', 'violet'], ['paneAccent', 'teal'], ['paneUsage', 'gold'], ['paneWorkflow', 'violet']]
  for (const [key, hue] of PICKED) {
    const row = dotsOf(tree, key)
    expect(row.hues, key).toEqual(HUE_NAMES)
    expect(row.picked, key).toEqual([hue])
    expect(row.colors, key).toEqual(HUE_NAMES.map(each => dotOf(key, each)))
    const note = keyed(tree, `look-hue-${key}-note`) as { children: { props: Record<string, unknown> }[] }
    expect(note.children[0]?.props.dimColor, key).toBe(true)
  }
  // The accent dots are the accent the pane draws in that hue.
  expect(dotsOf(tree, 'paneAccent').colors).toEqual(HUE_NAMES.map(hue => customLook(hue, 'gold', 'violet').cool))
  expect(dotsOf(tree, 'paneUsage').colors).toEqual(HUE_NAMES.map(hue => customLook('teal', hue, 'violet').warm))
  // Back to a palette, the dots go.
  await drive($, pane, custom('lit'))
  await drive($, pane, prompt('pane'))
  expect(keysOf(await pane.drawn()).filter(key => key.startsWith('look-hue-'))).toEqual([])
})

test('in the terminal the prompt\'s and the pane\'s dots stand too, each a Button', async ($, on) => {
  engine(on)
  await start($, 'terminal')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneOn('terminal'))
  for (const act of [fold, custom('custom'), prompt('custom')]) await drive($, pane, act)
  const tree = await pane.drawn()
  expect(rowsOf(tree)).toEqual(['look-desktop', 'look-group-prompt', 'look-open-button', 'look-band-colors', 'look-hue-bandAccent', 'look-hue-bandWorkflow', 'look-group-pane', 'look-colors', 'look-hue-paneAccent', 'look-hue-paneUsage', 'look-hue-paneWorkflow', 'look-scale', 'look-fresh', 'look-default-make', 'look-turn-off', 'look-config'])
  expect(dotsOf(tree, 'paneUsage').picked).toEqual(['gold'])
  // Each row is its name and note on a line of their own, then the eight dots on the lines under
  // it, set in once more: no dot stands beside the name, and where the eight fit they take one line.
  const dots = HUE_NAMES.map(hue => `[ ${hue} ]`).join(' ')
  const NOTES: [HueKey, string][] = [['bandAccent', 'accent color     ◈, skyggn, the picture\'s frame'], ['bandWorkflow', 'workflow color   workflows'], ['paneAccent', 'accent color     ◈, the picture\'s frame, the context bar'], ['paneUsage', 'usage color      the 5h, week and spend bars'], ['paneWorkflow', 'workflow color   workflows']]
  for (const [key, head] of NOTES) {
    const row = keyed(tree, `look-hue-${key}`) as Drawn
    expect(row.props.flexDirection, key).toBe('column')
    expect(row.props.paddingLeft, key).toBe(4)
    const [named, under] = row.children
    expect(named?.children.some(kid => kid.type === 'Button'), key).toBe(false)
    expect(laid(named), key).toBe(head)
    expect(under?.props.key, key).toBe(`look-hue-${key}-dots`)
    expect(under?.props.paddingLeft, key).toBe(2)
    expect(under?.children.map(kid => kid.type), key).toEqual(HUE_NAMES.map(() => 'Button'))
    expect(wrapped(under, 2 + cells(dots)), key).toEqual([`  ${dots}`])
  }
})

test('a dot held by another row of the same surface swaps the two, and both are written as this thread\'s; a free hue moves its row alone; the store keeps names', async ($, on) => {
  engine(on)
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneOn('desktop'))
  for (const act of [fold, custom('custom'), prompt('custom')]) await drive($, pane, act)
  const picked = async () => {
    const tree = await pane.drawn()
    return (['bandAccent', 'bandWorkflow', 'paneAccent', 'paneUsage', 'paneWorkflow'] as const).map(key => `${key} ${dotsOf(tree, key).picked.join(' ')}`)
  }
  const kept = () => (seen.held['look-picks-1'] as [string, Record<string, unknown>][])[0]![1]
  // The pane's workflow pressed at teal, which its accent holds: the two swap, and the band keeps its own.
  await drive($, pane, dot('paneWorkflow', 'teal'))
  expect(await picked()).toEqual(['bandAccent teal', 'bandWorkflow violet', 'paneAccent violet', 'paneUsage gold', 'paneWorkflow teal'])
  expect(kept()).toEqual({ bandColors: 'custom', palette: 'custom', paneAccent: 'violet', paneWorkflow: 'teal' })
  // A free hue: its row alone.
  await drive($, pane, dot('paneUsage', 'rose'))
  expect(await picked()).toEqual(['bandAccent teal', 'bandWorkflow violet', 'paneAccent violet', 'paneUsage rose', 'paneWorkflow teal'])
  // The band's two swap among themselves.
  await drive($, pane, dot('bandAccent', 'violet'))
  expect(await picked()).toEqual(['bandAccent violet', 'bandWorkflow teal', 'paneAccent violet', 'paneUsage rose', 'paneWorkflow teal'])
  expect(kept()).toEqual({ bandColors: 'custom', palette: 'custom', paneAccent: 'violet', paneUsage: 'rose', paneWorkflow: 'teal', bandAccent: 'violet', bandWorkflow: 'teal' })
  // Names, never colors.
  expect(JSON.stringify(seen.held).includes('#')).toBe(false)
})

test('a swap pins both rows: a default made later in another thread moves neither', async ($, on) => {
  engine(on)
  const seen = store(on)
  askedIds(on)
  await start($, 'terminal')
  const pane = await $.ui.mount(paneOn('terminal'))
  for (const act of [fold, custom('custom'), dot('paneAccent', 'gold')]) await drive($, pane, act)
  seen.held['look-default-1'] = { palette: 'custom', paneAccent: 'mint', paneUsage: 'indigo' }
  await start($, 'terminal')
  const tree = await pane.drawn()
  expect([dotsOf(tree, 'paneAccent').picked, dotsOf(tree, 'paneUsage').picked]).toEqual([['gold'], ['teal']])
})

test('a dot pressed draws the pane in its hue at the next draw: the hologram\'s source changes, and every color drawn is the custom look\'s', { options: { bandPicture: true } }, async ($, on) => {
  const pane = await desktop($, on, [fold, custom('custom')])
  const band = await $.ui.mount(bandOn('desktop'))
  const hologram = async () => (await paneLayers(pane, { layered: true })).joined
  const before = await hologram()
  expect(strays(await pane.drawn(), customLook('teal', 'gold', 'violet'))).toEqual([])
  await drive($, pane, dot('paneAccent', 'rose'))
  const after = await hologram()
  expect(after === before, 'the hologram did not change').toBe(false)
  expect(after.includes(customLook('rose', 'gold', 'violet').cool)).toBe(true)
  expect(strays(await pane.drawn(), customLook('rose', 'gold', 'violet'))).toEqual([])
  // The prompt, as the pane, follows it.
  expect(strays(await band.drawn(), customLook('rose', 'gold', 'violet'))).toEqual([])
  expect(huesIn(await band.drawn()).has(customLook('rose', 'gold', 'violet').cool)).toBe(true)
})

test('each surface its own colors: the pane at lit and the prompt at grid draw each in its own, and the prompt at custom in its two hues with grid\'s usage', { options: { bandPicture: true } }, async ($, on) => {
  const pane = await desktop($, on, [fold, custom('lit'), prompt('grid')])
  const band = await $.ui.mount(bandOn('desktop'))
  // The pane drawn after the band, and the band after the pane: neither takes the other's.
  for (let i = 0; i < 2; i++) {
    expect(strays(await pane.drawn(), lookOf('lit')), `pane ${i}`).toEqual([])
    expect(strays(await band.drawn(), lookOf('grid')), `band ${i}`).toEqual([])
    expect(huesIn(await band.drawn()).has(lookOf('grid').cool), `band ${i}`).toBe(true)
    expect(huesIn(await pane.drawn()).has(lookOf('lit').cool), `pane ${i}`).toBe(true)
  }
  // The other way about: the pane at grid and the prompt at lit.
  await drive($, pane, custom('grid'))
  await drive($, pane, prompt('lit'))
  expect(strays(await band.drawn(), lookOf('lit'))).toEqual([])
  expect(strays(await pane.drawn(), lookOf('grid'))).toEqual([])
  // The prompt in picked hues: its accent and workflow, and the rest grid's.
  await drive($, pane, prompt('custom'))
  await drive($, pane, dot('bandAccent', 'mint'))
  await drive($, pane, dot('bandWorkflow', 'gold'))
  expect(strays(await band.drawn(), customLook('mint', undefined, 'gold'))).toEqual([])
  expect(huesIn(await band.drawn()).has(customLook('mint', undefined, 'gold').cool)).toBe(true)
  expect(strays(await pane.drawn(), lookOf('grid'))).toEqual([])
})

test('the prompt as pane follows the pane as it stands, a pick of the thread over the option, and custom too, its row\'s note naming the hues', { options: { palette: 'paper', bandPicture: true } }, async ($, on) => {
  const pane = await desktop($, on, [fold, custom('lit')])
  const band = await $.ui.mount(bandOn('desktop'))
  expect(strays(await band.drawn(), lookOf('lit'))).toEqual([])
  expect(laid(keyed(await pane.drawn(), 'look-band-colors'))).toBe('    prompt colors: as pane ▾')
  await drive($, pane, custom('custom'))
  await drive($, pane, dot('paneAccent', 'sky'))
  await drive($, pane, dot('paneWorkflow', 'lime'))
  const tree = await pane.drawn()
  expect(laid(keyed(tree, 'look-band-colors'))).toBe('    prompt colors: as pane ▾  ● sky and ● lime, from the pane')
  // Each hue its dot, in the color the prompt is drawn in, and its name; the words dim.
  expect(notePartsOf(tree, 'look-band-colors-note')).toEqual([
    { text: '●', color: customLook('sky', 'gold', 'lime').cool },
    { text: ' sky', dim: true },
    { text: ' and ', dim: true },
    { text: '●', color: customLook('sky', 'gold', 'lime').workflow },
    { text: ' lime', dim: true },
    { text: ', from the pane', dim: true },
  ])
  expect(strays(await band.drawn(), customLook('sky', 'gold', 'lime'))).toEqual([])
  expect(huesIn(await band.drawn()).has(customLook('sky', 'gold', 'lime').cool)).toBe(true)
  // A palette of its own for the prompt: no note.
  await drive($, pane, prompt('ember'))
  expect(laid(keyed(await pane.drawn(), 'look-band-colors'))).toBe('    prompt colors: ember ▾')
  expect(strays(await band.drawn(), lookOf('ember'))).toEqual([])
})
