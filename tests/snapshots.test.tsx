// Layer 1 of the visual checks: the exact element tree of each view. The sandbox has no file
// access, so a mismatch prints the drawing for scripts/update-snapshots.mjs to pick up.
import { expect, test } from 'claude-code/testing'

import { customLook } from '../mod/hooks/palette'
import { LOOK_FOLD, SCENARIOS, TASKS_DONE, TOUR } from '../mod/hooks/scenarios'
import type { Act, Surface } from '../mod/hooks/scenarios'
import { TREES } from './snapshots/trees'
import { bandOn, command, drive, engine, keyed, paneOn, stable, start } from './harness'
import { type PaneLayers, paneLayers } from './picture-layers'

// The runner has it, the mod's types don't: a mod has no console.
declare const console: { log: (line: string) => void }

// `walk` is the presses after /skyggn-walkthrough, which is run with `args`: left out, 'all'.
// `key`: the band's element snapshotted, its row (`skyggn-band`) unless another is named.
type View = { name: string; surface: Surface; on: 'pane' | 'band'; acts: Act[]; walk?: string[]; args?: string; cols?: number; key?: string }

const demo = (scenario: string): Act => ({ do: 'demo', scenario })
const open = (id: string): Act => ({ do: 'open', id })

const VIEWS: View[] = [
  ...(['terminal', 'desktop'] as const).flatMap(surface => [
    { name: `band-mixed-${surface}`, surface, on: 'band' as const, acts: [demo('mixed')] },
    { name: `pane-mixed-${surface}`, surface, on: 'pane' as const, acts: [demo('mixed')] },
    { name: `pane-row-open-${surface}`, surface, on: 'pane' as const, acts: [demo('nested'), open('demo-plan'), { do: 'trace', id: 'demo-plan' } as Act] },
    { name: `pane-workflow-open-${surface}`, surface, on: 'pane' as const, acts: [demo('workflow'), open('demo-run-audit')] },
    { name: `pane-stopped-${surface}`, surface, on: 'pane' as const, acts: [demo('nested'), open('demo-plan'), { do: 'ask-stop', id: 'demo-plan' } as Act, { do: 'confirm-stop', id: 'demo-plan' } as Act] },
    { name: `pane-filtered-${surface}`, surface, on: 'pane' as const, acts: [demo('mixed'), { do: 'filter', field: 'state', value: 'failed' } as Act] },
  ]),
  { name: 'pane-empty-terminal', surface: 'terminal', on: 'pane', acts: [] },
  { name: 'pane-empty-desktop', surface: 'desktop', on: 'pane', acts: [] },
  { name: 'tour-first-terminal', surface: 'terminal', on: 'pane', acts: [], walk: [], args: '' },
  { name: 'tour-first-desktop', surface: 'desktop', on: 'pane', acts: [], walk: [], args: '' },
  { name: 'tour-done-terminal', surface: 'terminal', on: 'pane', acts: [], walk: TOUR.map(() => 'tour-next'), args: '' },
  { name: 'eyes-first-desktop', surface: 'desktop', on: 'pane', acts: [], walk: [], args: 'eyes' },
  { name: 'pane-legend-terminal', surface: 'terminal', on: 'pane', acts: [demo('mixed'), open('__legend')] },
  { name: 'pane-failure-open-terminal', surface: 'terminal', on: 'pane', acts: [demo('failed'), { do: 'reveal' }] },
  // The dock's own width: a terminal of 110 columns gives the pane 39 cells.
  { name: 'pane-mixed-dock', surface: 'terminal', on: 'pane', acts: [demo('mixed')], cols: 39 },
  { name: 'pane-row-open-dock', surface: 'terminal', on: 'pane', acts: [demo('nested'), open('demo-plan'), { do: 'trace', id: 'demo-plan' }], cols: 39 },
  // The look fold opened, the pane with its picture switched off by a press (the fold shut
  // again), and the band with its picture switched on by one: the picture and the row under it.
  { name: 'pane-look-open-desktop', surface: 'desktop', on: 'pane', acts: [demo('mixed'), open(LOOK_FOLD)] },
  { name: 'pane-look-open-terminal', surface: 'terminal', on: 'pane', acts: [demo('mixed'), open(LOOK_FOLD)] },
  { name: 'pane-look-open-dock', surface: 'terminal', on: 'pane', acts: [demo('mixed'), open(LOOK_FOLD)], cols: 39 },
  { name: 'pane-picture-off-desktop', surface: 'desktop', on: 'pane', acts: [demo('mixed'), open(LOOK_FOLD), { do: 'switch', what: 'pane', on: false }, open(LOOK_FOLD)] },
  { name: 'band-picture-pressed-desktop', surface: 'desktop', on: 'band', acts: [demo('mixed'), open(LOOK_FOLD), { do: 'switch', what: 'band', on: true }], key: 'skyggn-pictured' },
  // Off in this thread by the look fold's turn off here, a demo on: the pane's one dim line and turn on.
  { name: 'pane-off-desktop', surface: 'desktop', on: 'pane', acts: [demo('mixed'), open(LOOK_FOLD), { do: 'turn-off' }] },
  { name: 'pane-off-terminal', surface: 'terminal', on: 'pane', acts: [demo('mixed'), open(LOOK_FOLD), { do: 'turn-off' }] },
  // Background tasks: the ended ones folded under their own finished line, and that line opened.
  { name: 'pane-background-terminal', surface: 'terminal', on: 'pane', acts: [demo('background')] },
  { name: 'pane-background-desktop', surface: 'desktop', on: 'pane', acts: [demo('background')] },
  { name: 'pane-tasks-open-terminal', surface: 'terminal', on: 'pane', acts: [demo('background'), open(TASKS_DONE)] },
  { name: 'walk-intro-terminal', surface: 'terminal', on: 'pane', acts: [], walk: [] },
  { name: 'walk-result-terminal', surface: 'terminal', on: 'pane', acts: [], walk: ['w-run'] },
]

// A view drawn as its snapshot holds it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function drawnView($: any, on: any, view: View): Promise<string> {
  engine(on)
  await start($, view.surface)
  const seat = paneOn(view.surface)
  const pane = await $.ui.mount(view.cols ? { ...seat, props: { ...seat.props, bodyColumns: view.cols } } : seat)
  if (view.walk) await command($, 'skyggn-walkthrough', view.args ?? 'all')
  for (const act of view.acts) await drive($, pane, act)
  for (const key of view.walk ?? []) await pane.press({ key })
  const ui = view.on === 'band' ? await $.ui.mount(bandOn(view.surface)) : pane
  // The band is snapshotted as the mod's own row: engine builds differ in what they wrap it in.
  const drawn = stable(await ui.drawn())
  return JSON.stringify(view.on === 'band' ? keyed(drawn, view.key ?? 'skyggn-band') : drawn)
}

for (const view of VIEWS) {
  test(`snapshot ${view.name}`, async ($, on) => {
    const actual = await drawnView($, on, view)
    if (TREES[view.name] !== actual) console.log(`SKYGGN-SNAPSHOT ${view.name} ${JSON.stringify(actual)}`)
    expect(TREES[view.name] === actual, `${view.name} differs from its snapshot`).toBe(true)
  })
}

// Sending an agent's report changes nothing drawn: with it asked for, alone or with an address,
// every view is its snapshot. A POST never answers, so the foot's mark of one stays out of it.
for (const [name, options] of [['reports asked for with no address', { otlpReports: true }], ['reports sent', { otlpEndpoint: 'http://127.0.0.1:4318', otlpReports: true }]] as const) {
  for (const view of VIEWS) {
    test(`snapshot ${view.name} with ${name}`, { options }, async ($, on) => {
      on('session.id', () => ({ value: 'sess-snap' }))
      on('http.fetch', () => new Promise(() => {}))
      expect(await drawnView($, on, view), `${view.name} differs from its snapshot`).toBe(TREES[view.name])
    })
  }
}

// Layer 2's input: each hologram's SVG, printed for scripts/visual.mjs to render. On Desktop the pane
// draws it in three layers; each line is the three joined into one Svg, so each reference is one image.
// What is printed is checked first: one svg with one style block (scripts/visual.mjs adds a still's
// rule before its end), the body of each of the three layers in it, and each pillar's hover group
// with its id, so `#pillar-5 .readout` finds the readout of the mixed demo's fifth pillar.
const bodyOf = (layer: string) => layer.slice(layer.indexOf('<g clip-path="url(#frame)">') + 27, layer.lastIndexOf('</g>')).trim()
function printed(name: string, svg: string, layers: PaneLayers) {
  expect(svg.startsWith('<svg'), `${name}: an svg`).toBe(true)
  expect(svg.split('<svg').length - 1, `${name}: one svg`).toBe(1)
  expect(svg.split('</style>').length - 1, `${name}: one style block`).toBe(1)
  for (const [kind, layer] of [['floor', layers.floor], ['picture', layers.picture], ['hover', layers.hover]] as const) {
    const body = bodyOf(layer ?? '')
    if (body !== '') expect(svg.includes(body), `${name}: the ${kind} layer's body is in what is printed`).toBe(true)
  }
  const groups = svg.match(/<g class="pillar [^"]*"[^>]*>/g) ?? []
  expect(groups.filter(g => !/ id="pillar-\d+"/.test(g)), `${name}: every pillar's hover group has its id`).toEqual([])
  if (name.startsWith('mixed')) {
    const five = svg.slice(svg.indexOf('id="pillar-5"'))
    expect(svg.includes('id="pillar-5"') && five.slice(0, five.indexOf('</g></g>')).includes('<g class="readout"'), `${name}: pillar 5 holds a readout`).toBe(true)
  }
  console.log(`SKYGGN-SVG ${name} ${JSON.stringify(svg)}`)
}
for (const name of ['empty', ...SCENARIOS.map(s => s.id).filter(id => ['mixed', 'failed', 'quiet', 'nested', 'workflow', 'background', 'crowd', 'releases'].includes(id))]) {
  test(`hologram svg ${name}`, async ($, on) => {
    engine(on)
    await start($, 'desktop')
    const pane = await $.ui.mount(paneOn('desktop'))
    if (name !== 'empty') await command($, 'skyggn-demo', name)
    const layers = await paneLayers(pane, { layered: true })
    if (name !== 'empty') expect(layers.hover?.includes('id="pillar-0"'), `${name}: the hover layer holds the pillars' groups`).toBe(true)
    printed(name, layers.joined, layers)
    await pane.unmount()
  })
}

// The band's picture of the mixed demo, rendered and compared the same way.
test('band picture svg mixed', { options: { bandPicture: true } }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const band = await $.ui.mount(bandOn('desktop'))
  const svg = await band.find({ type: 'Svg' })
  expect(svg).toBeDefined()
  console.log(`SKYGGN-SVG band-mixed ${JSON.stringify(svg?.props.source)}`)
  await band.unmount()
})

// The mixed demo's hologram and band picture in three of the other palettes, rendered and compared
// the same way: `mixed-<palette>` and `band-mixed-<palette>`.
for (const palette of ['paper', 'lit', 'hologram']) {
  test(`hologram and band picture svg mixed in ${palette}`, { options: { bandPicture: true, palette } }, async ($, on) => {
    engine(on)
    await start($, 'desktop')
    await command($, 'skyggn-demo', 'mixed')
    const pane = await $.ui.mount(paneOn('desktop'))
    const band = await $.ui.mount(bandOn('desktop'))
    const layers = await paneLayers(pane, { layered: true })
    const picture = await band.find({ type: 'Svg' })
    expect(picture).toBeDefined()
    printed(`mixed-${palette}`, layers.joined, layers)
    console.log(`SKYGGN-SVG band-mixed-${palette} ${JSON.stringify(picture?.props.source)}`)
    await pane.unmount()
    await band.unmount()
  })
}

// The mixed demo's hologram with the pane in picked hues (accent sky, usage rose, workflow lime), and the
// band's picture with the prompt in its own (accent violet, workflow gold), each picked in the look fold as a
// person picks them, rendered and compared the same way: `mixed-custom` and `band-mixed-custom`.
test('hologram and band picture svg mixed in picked hues', { options: { bandPicture: true } }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneOn('desktop'))
  const band = await $.ui.mount(bandOn('desktop'))
  const presses: Act[] = [
    open(LOOK_FOLD),
    { do: 'palette', value: 'custom' },
    { do: 'hue', key: 'paneAccent', value: 'sky' },
    { do: 'hue', key: 'paneUsage', value: 'rose' },
    { do: 'hue', key: 'paneWorkflow', value: 'lime' },
    { do: 'band-colors', value: 'custom' },
    { do: 'hue', key: 'bandAccent', value: 'violet' },
    { do: 'hue', key: 'bandWorkflow', value: 'gold' },
  ]
  const sources = async () => [(await paneLayers(pane, { layered: true })).joined, String((await band.find({ type: 'Svg' }))?.props.source)]
  const [gridHologram, gridPicture] = await sources()
  for (const act of presses) await drive($, pane, act)
  const [hologram = '', picture = ''] = await sources()
  // Each is drawn in its own picked hues, not in grid's.
  expect(hologram === gridHologram || picture === gridPicture).toBe(false)
  expect(hologram.includes(customLook('sky', 'rose', 'lime').cool)).toBe(true)
  expect(hologram.includes(customLook('sky', 'rose', 'lime').workflow)).toBe(true)
  expect(picture.includes(customLook('violet', undefined, 'gold').cool)).toBe(true)
  expect(picture.includes(customLook('sky', 'rose', 'lime').cool)).toBe(false)
  printed('mixed-custom', hologram, await paneLayers(pane, { layered: true }))
  console.log(`SKYGGN-SVG band-mixed-custom ${JSON.stringify(picture)}`)
  await pane.unmount()
  await band.unmount()
})
