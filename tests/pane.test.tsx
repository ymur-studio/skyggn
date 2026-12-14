// The pane opens on your agents: the picture first, with only a demo's banner above it; a menu
// only where it can change something; clears split by kind and always in reach; a workflow
// agent's way to its run's stop; and a legend of the marks the rows use.
import { expect, test } from 'claude-code/testing'

import { DESK_COLUMNS, cells, clearable, FLOOR_ALT, HOLOGRAM_ALT, HOVER_ALT } from '../mod/hooks/register'
import { fmtTok } from '../mod/hooks/view'
import { SCENARIOS, VERSION, demoCards, readTree, scenarioById } from '../mod/hooks/scenarios'
import type { Card } from '../mod/types'
import { BODY, command, engine, keyed, laid, stable, start, wrapped } from './harness'
import { paneLayers } from './picture-layers'

const SECOND = 1000
const DOCK = 39
const RED = '#ff6b81'

type Drawn = { type?: string; props?: Record<string, unknown>; children?: unknown[] }

const paneAt = (bodyColumns: number, surface: 'terminal' | 'desktop' = 'terminal') =>
  ({ plugin: 'skyggn', component: 'Pane', requestId: 'skyggn', surface, props: { ...BODY, bodyColumns, title: 'skyggn', placement: 'dock' } }) as const

const spawn = ($: any, description: string, extra: object = {}) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...extra,
  })

const inRun = (runId: string, agentIndex: number) => ({ workflow: { runId, agentIndex } })

async function step($: any, agentId: string, model = 'claude-sonnet-5-5') {
  for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index: 0, model, messageCount: 3, agentId })) void _
}

const end = ($: any, agentId: string, reason: 'answer' | 'aborted' | 'error') =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: reason === 'aborted', reason })

const shell = ($: any, description: string) => $.tool.call({ tool: 'Bash', command: 'sleep 9', description, run_in_background: true })

const notify = ($: any, id: string, status: string) =>
  $.prompt.submit({ text: `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n<summary>x</summary>\n</task-notification>`, wait: false, origin: { kind: 'task-notification' } })

// A workflow of this name: its agents are spawned with `called(name)`.
async function workflow($: any, name: string) {
  await $.tool.call({ tool: 'Workflow', script: `export const meta = { name: '${name}' }`, tool_use_id: `tu-${name}` })
}
const called = (name: string) => ({ tool_use_id: `tu-${name}` })

// Everything the pane draws, top to bottom.
const linesOf = async (ui: any): Promise<Drawn[]> => (((await ui.drawn()) as Drawn).children ?? []) as Drawn[]
const keyOf = (el: Drawn | undefined): string => String(el?.props?.key ?? '')
const kidsOf = (el: Drawn | undefined): Drawn[] => (el?.children ?? []) as Drawn[]
const keysOf = async (ui: any): Promise<string[]> => readTree(await ui.drawn()).keys
const textsOf = async (ui: any): Promise<string[]> => (await ui.findAll({ type: 'Text' })).map((t: { text: string }) => t.text)

// The agent and workflow rows a drawing holds, top to bottom.
const rowsOf = async (ui: any): Promise<string[]> => (await keysOf(ui)).filter(k => /^(ao|ro)-/.test(k)).map(k => k.slice(3))

// The menus drawn above the rows, left to right.
const menusOf = async (ui: any): Promise<string[]> => (await keysOf(ui)).filter(k => /^f-(state|model|sort)$/.test(k))

// A keyed part of the pane, or undefined when it is not drawn.
async function part(ui: any, key: string): Promise<Drawn | undefined> {
  return keyed(await ui.drawn(), key) as Drawn | undefined
}

// ---------- the picture first ----------

for (const surface of ['terminal', 'desktop'] as const) {
  test(`the pane opens on the picture, and the demo's menu is in the foot beside the version [${surface}]`, async ($, on) => {
    engine(on)
    await start($, surface)
    await spawn($, 'a1')
    const ui = await $.ui.mount(paneAt(80, surface))
    const lines = await linesOf(ui)
    // Nothing of the demo stands above a real agent's pane: the picture, the row, the foot. On
    // Desktop the picture is its three layers, with its rail under it.
    expect(keyOf(lines[0])).toBe(surface === 'terminal' ? 'skyline' : 'holo-layers')
    expect(lines.slice(1).map(keyOf)).toEqual([...(surface === 'terminal' ? [] : ['holo-rail']), 'a-a1', 'look-head', 'foot'])
    const foot = lines.at(-1)
    expect(foot?.props).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap', columnGap: 2 })
    // In the terminal each press of the foot is in its brackets.
    expect(laid(foot)).toBe(surface === 'terminal' ? `[ what do these mean? ]  skyggn ${VERSION}  [ tour ]  demo: off ▾` : `what do these mean?  skyggn ${VERSION}  tour  demo: off ▾`)
    expect(readTree(foot).keys).toEqual(['foot', 'legend-toggle', 'foot-tour', 'demo-tools', 'demo-pick'])
    expect((await keysOf(ui)).filter(key => key.startsWith('demo-'))).toEqual(['demo-tools', 'demo-pick'])
    await ui.unmount()
  })
}

test('a demo\'s banner is one row at the dock: DEMO, fake agents, and a real button that ends it', async ($, on) => {
  engine(on)
  await start($)
  for (const scenario of SCENARIOS) {
    await command($, 'skyggn-demo', scenario.id)
    const ui = await $.ui.mount(paneAt(DOCK))
    const [banner, picture] = await linesOf(ui)
    expect(keyOf(banner), scenario.id).toBe('demo-banner')
    expect(keyOf(picture), scenario.id).toBe('skyline')
    // 32 cells of the dock's 39, whichever case is on: the banner does not name it.
    expect(wrapped(banner, DOCK), scenario.id).toEqual(['DEMO · fake agents  [ end demo ]'])
    const [label, button, ...more] = kidsOf(banner)
    expect(more).toEqual([])
    expect(label).toMatchObject({ type: 'Text', props: { bold: true, color: '#ffb454' } })
    // A real button: the terminal draws it in brackets, and it is not `plain`.
    expect(button).toMatchObject({ type: 'Button', props: { key: 'demo-off', label: 'end demo' } })
    expect(button?.props?.plain).toBeUndefined()
    // What the case shows, and that no model is called, are not said here.
    expect((await textsOf(ui)).filter(text => /^Shows:|no model calls|DEMO · \w+ ·/.test(text)), scenario.id).toEqual([])
    await ui.unmount()
  }
})

test('narrower than the banner, its button wraps beneath it and nothing is cut', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(paneAt(30))
  const banner = await part(ui, 'demo-banner')
  expect(banner?.props).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap', columnGap: 2 })
  for (let width = 30; width <= 60; width++) {
    const rows = wrapped(banner, width)
    expect(rows, `${width} cells`).toEqual(width >= 32 ? ['DEMO · fake agents  [ end demo ]'] : ['DEMO · fake agents', '[ end demo ]'])
  }
  await ui.unmount()
})

test('end demo puts the real pane back, with its picture on top', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'real-one')
  await command($, 'skyggn-demo', 'nested')
  const ui = await $.ui.mount(paneAt(DOCK))
  // What the demo hides, and what a press on a fake agent would have done, stay under its banner.
  await ui.press({ key: 'ao-demo-plan' })
  await ui.press({ key: 'av-demo-plan' })
  const lines = await linesOf(ui)
  expect(keyOf(lines[0])).toBe('demo-banner')
  expect(laid(lines[1])).toBe('1 real agent running, hidden while the demo is on')
  expect(laid(lines[2])).toBe('DEMO · nothing sent · transcript demo-plan')
  expect(keyOf(lines[3])).toBe('skyline')

  await ui.press({ key: 'demo-off' })
  expect((await linesOf(ui)).map(keyOf)).toEqual(['skyline', 'a-real-one', 'look-head', 'foot'])
  expect((await ui.find({ key: 'demo-pick' }))?.props?.value).toBe('off')
  await ui.unmount()
})

// ---------- the picture's layers ----------

// What a drawn Box or Svg carries, as a test reads it.
const svgsIn = (node: unknown): Drawn[] => {
  if (Array.isArray(node)) return node.flatMap(svgsIn)
  if (!node || typeof node !== 'object') return []
  const el = node as Drawn
  return [...(el.type === 'Svg' ? [el] : []), ...svgsIn(el.children ?? [])]
}
const allKeyed = (node: unknown, key: string): Drawn[] => {
  if (Array.isArray(node)) return node.flatMap(kid => allKeyed(kid, key))
  if (!node || typeof node !== 'object') return []
  const el = node as Drawn
  return [...(el.props?.key === key ? [el] : []), ...allKeyed(el.children ?? [], key)]
}
const LAYERS = [
  { key: 'holo-box-floor', alt: FLOOR_ALT, isInteractive: true, isAbsolute: false },
  { key: 'holo-box-picture', alt: HOLOGRAM_ALT, isInteractive: false, isAbsolute: true },
  { key: 'holo-box-hover', alt: HOVER_ALT, isInteractive: true, isAbsolute: true },
] as const

// The pane's picture, as each surface draws it: on Desktop its three layers, one over another; on the
// phone and in the editor the one joined Svg; in the terminal and with the picture off, none.
async function pictureShape(ui: any): Promise<string> {
  const tree = await ui.drawn()
  const stacks = allKeyed(tree, 'holo-layers')
  const joined = allKeyed(tree, 'holo-box-joined')
  const svgs = svgsIn(tree)
  if (stacks.length === 0 && joined.length === 0) return svgs.length === 0 ? 'none' : `${svgs.length} Svgs with no picture Box`
  if (stacks.length === 1 && joined.length === 0) {
    const stack = stacks[0]!
    expect(stack.props).toMatchObject({ position: 'relative', width: '100%' })
    // Exactly three Boxes, in order, each with exactly one child, an Svg.
    expect(kidsOf(stack).map(keyOf)).toEqual(LAYERS.map(layer => layer.key))
    const sizes = new Set<string>()
    for (const [k, box] of kidsOf(stack).entries()) {
      const layer = LAYERS[k]!
      expect(box.type, layer.key).toBe('Box')
      expect(box.props?.width, layer.key).toBe('100%')
      if (layer.isAbsolute) expect(box.props, layer.key).toMatchObject({ position: 'absolute', top: 0, left: 0 })
      else expect(box.props?.position, `${layer.key} stands in the flow`).toBeUndefined()
      const kids = kidsOf(box).filter(kid => kid !== null && kid !== undefined)
      expect(kids.map(kid => kid.type), `${layer.key} holds one Svg`).toEqual(['Svg'])
      const svg = kids[0]!
      expect(svg.props?.alt, layer.key).toBe(layer.alt)
      // The floor and the hover layer are frames; the picture is an image.
      expect(svg.props?.isInteractive === true, `${layer.key} ${layer.isInteractive ? 'a frame' : 'an image'}`).toBe(layer.isInteractive)
      sizes.add(`${String(svg.props?.width)}x${String(svg.props?.height)}`)
    }
    expect([...sizes].length, 'the three layers at one width and height').toBe(1)
    expect(svgs.length, 'no Svg but the three').toBe(3)
    return 'layers'
  }
  if (stacks.length === 0 && joined.length === 1) {
    for (const key of LAYERS.map(layer => layer.key)) expect(allKeyed(tree, key), key).toEqual([])
    const kids = kidsOf(joined[0]).filter(kid => kid !== null && kid !== undefined)
    expect(kids.map(kid => kid.type), 'the joined Box holds one Svg').toEqual(['Svg'])
    expect(kids[0]?.props?.alt).toBe(HOLOGRAM_ALT)
    expect(kids[0]?.props?.isInteractive).toBe(true)
    expect(svgs.length, 'no Svg but the joined one').toBe(1)
    return 'joined'
  }
  return `${stacks.length} layer stacks and ${joined.length} joined Boxes`
}

// Any motion a picture's source could hold: CSS in any case of letters, SMIL, and the classes that carry it.
const MOTION = /@keyframes|animation|<animate|<set\b|class="[^"]*\b(flow|ring|spark|pulse|ripple)\b/i

for (const crew of ['demo', 'real'] as const) {
  test(`each surface draws the picture its own way, the rail under it [${crew}]`, async ($, on) => {
    engine(on)
    await start($, 'desktop')
    if (crew === 'demo') await command($, 'skyggn-demo', 'mixed')
    else {
      await spawn($, 'a1')
      await spawn($, 'a2')
      await step($, 'a1')
      await end($, 'a2', 'answer')
    }
    const SHAPES = [['desktop', 'layers'], ['mobile', 'joined'], ['vscode', 'joined'], ['terminal', 'none']] as const
    for (const [surface, shape] of SHAPES) {
      const ui = await $.ui.mount({ ...paneAt(80, surface === 'terminal' ? 'terminal' : 'desktop'), surface })
      expect(await pictureShape(ui), surface).toBe(shape)
      // The phone's and the editor's one Svg changes at each step, so nothing in it moves, though an agent is at work.
      if (shape === 'joined') expect(MOTION.test((await paneLayers(ui)).joined), surface).toBe(false)
      // The picture, or the terminal's line, first of what is drawn of the agents; the rail under the picture.
      const keys = (await linesOf(ui)).map(keyOf)
      const first = keys.findIndex(key => key === 'holo-layers' || key === 'holo-box-joined' || key === 'skyline')
      const lead = { layers: 'holo-layers', joined: 'holo-box-joined', none: 'skyline' }[shape]
      expect(keys[first], surface).toBe(lead)
      expect(keys.includes('holo-rail'), surface).toBe(shape !== 'none')
      if (shape !== 'none') expect(keys[first + 1], surface).toBe('holo-rail')
      await ui.unmount()
    }
    // With the picture switched off, Desktop draws none, as the terminal does.
    const ui = await $.ui.mount(paneAt(80, 'desktop'))
    await ui.press({ key: 'look-fold' })
    await ui.press({ key: 'look-pane-off' })
    expect(await pictureShape(ui)).toBe('none')
    expect(await part(ui, 'skyline')).toBeDefined()
    await ui.unmount()
  })
}

// ---------- the terminal's line: the tallest bar's figure ----------

// An agent's steps, each its own: the engine's answers 110 tokens a step.
async function steps($: any, agentId: string, count: number) {
  for (let index = 0; index < count; index++) {
    for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index, model: 'claude-sonnet-5-5', messageCount: 3, agentId })) void _
  }
}
// The terminal's line as laid out, and its `max` figure.
async function skylineOf(ui: any): Promise<{ line: string; top?: string; bars: string }> {
  const line = laid(await part(ui, 'skyline'))
  const [, ...kids] = kidsOf(await part(ui, 'skyline')).map(kid => laid(kid))
  return { line, top: kids.find(kid => kid.startsWith('  max '))?.slice(6), bars: kids.filter(kid => /^[▁▂▃▄▅▆▇█]$/.test(kid)).join('') }
}

// The token scale pressed on or off through the fold, as a person does.
async function scaleTo($: any, ui: any, on: boolean) {
  await ui.press({ key: 'look-fold' })
  await ui.press({ key: on ? 'look-scale-on' : 'look-scale-off' })
  await ui.press({ key: 'look-fold' })
}
// The line at each width with the scale on, then with it off: `max` is drawn only where it fits
// beside every bar the line draws without it, so the bars are the same either way.
async function linesBothWays($: any, ui: any, widths: number[]): Promise<{ cols: number; on: { line: string; top?: string; bars: string }; off: { line: string; top?: string; bars: string } }[]> {
  const on: { line: string; top?: string; bars: string }[] = []
  for (const cols of widths) {
    await ui.redraw(paneAt(cols).props)
    on.push(await skylineOf(ui))
  }
  await scaleTo($, ui, false)
  const off: { line: string; top?: string; bars: string }[] = []
  for (const cols of widths) {
    await ui.redraw(paneAt(cols).props)
    off.push(await skylineOf(ui))
  }
  await scaleTo($, ui, true)
  return widths.map((cols, i) => ({ cols, on: on[i]!, off: off[i]! }))
}

test('in the terminal the line ends with max and the tallest drawn bar\'s figure only where it fits beside every bar', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  // 40 agents: `big` has taken five steps and ended; `tall` three and works on; the rest one each.
  await spawn($, 'big')
  await steps($, 'big', 5)
  await end($, 'big', 'answer')
  await spawn($, 'tall')
  await steps($, 'tall', 3)
  for (let i = 1; i <= 38; i++) {
    await spawn($, `a${i}`)
    await steps($, `a${i}`, 1)
  }
  const ui = await $.ui.mount(paneAt(200))
  // With room for every bar, the tallest is big's: five steps of 110.
  expect(await skylineOf(ui)).toMatchObject({ top: '550' })
  expect((await skylineOf(ui)).bars).toHaveLength(40)
  expect((await skylineOf(ui)).line.endsWith('  max 550')).toBe(true)
  // In the dock and narrower the bars fill the line, so it has no max, and no bar gives way to one.
  // The pane lays out no narrower than 30 columns.
  for (const { cols, on: line, off } of await linesBothWays($, ui, [200, DOCK, 34, 30])) {
    expect(cells(line.line) <= cols, `${cols}: ${line.line}`).toBe(true)
    expect(line.bars, `${cols}: ${line.line}`).toBe(off.bars)
    if (cols === 200) continue
    expect(line.bars.length > 0 && line.bars.length < 40, `${cols}: ${line.line}`).toBe(true)
    expect(line.top, `${cols}: ${line.line}`).toBeUndefined()
    expect(line.line, `${cols}`).toBe(off.line)
  }
  await ui.unmount()
})

test('the demo\'s line in the terminal fits every width, and where it ends with max that is the tallest drawn bar\'s figure', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'crowd')
  const ui = await $.ui.mount(paneAt(200))
  const s = scenarioById('crowd')!
  const cards = Object.values(demoCards(s, 10_000_000, 60_000)) as Card[]
  const all = cards.map(c => c.input + c.output + c.cacheRead + c.cacheWrite)
  // With room for every bar, the figure is the tallest of all.
  expect((await skylineOf(ui)).top).toBe(fmtTok(Math.max(...all)))
  for (const { cols, on: line, off } of await linesBothWays($, ui, [200, 120, 60, DOCK, 34, 30])) {
    expect(cells(line.line) <= cols, `${cols}: ${line.line}`).toBe(true)
    // The bars are the line's own whatever the scale: `max` stands after them, or not at all.
    expect(line.bars, `${cols}: ${line.line}`).toBe(off.bars)
    expect(line.line, `${cols}`).toBe(line.top === undefined ? off.line : `${off.line}  max ${line.top}`)
    if (line.top === undefined) continue
    // The figure is the tallest drawn bar's: an agent of that figure stands as high as that bar.
    expect(all.map(fmtTok).includes(line.top), `${cols}: ${line.line}`).toBe(true)
    const GLYPHS = '▁▂▃▄▅▆▇█'
    const tallest = Math.max(...[...line.bars].map(bar => GLYPHS.indexOf(bar)))
    const glyphOf = (t: number) => Math.min(7, Math.round(7 * Math.sqrt(t / Math.max(...all))))
    expect(all.some(t => fmtTok(t) === line.top && glyphOf(t) === tallest), `${cols}: ${line.line}`).toBe(true)
  }
  await ui.unmount()
})

// A small crew and the mixed demo at the widths a terminal pane is seen at: 20 columns (laid out at
// 30, the pane's least), 30, 34 and the dock. `max` stands only where the whole line fits the columns
// with it; elsewhere the line is its bars alone, as with the scale off.
test('max gives way at 20, 30 and 34 columns and stands in the dock, for three agents and for the mixed demo', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  for (const id of ['one', 'two', 'three']) {
    await spawn($, id)
    await steps($, id, 1)
  }
  const crew = await $.ui.mount(paneAt(80))
  const three = await linesBothWays($, crew, [20, 30, 34, 38])
  expect(three.map(({ on: line }) => line.line)).toEqual(['◈ skyggn  ███', '◈ skyggn  ███  max 110', '◈ skyggn  ███  max 110', '◈ skyggn  ███  max 110'])
  for (const { cols, on: line, off } of three) {
    expect(cells(line.line) <= cols, `${cols}: ${line.line}`).toBe(true)
    expect(line.bars, `${cols}`).toBe(off.bars)
  }
  await crew.unmount()

  await command($, 'skyggn-demo', 'mixed')
  const demo = await $.ui.mount(paneAt(80))
  const mixed = await linesBothWays($, demo, [20, 30, 34, 38])
  expect(mixed.map(({ on: line }) => line.top)).toEqual([undefined, undefined, undefined, '443k'])
  for (const { cols, on: line, off } of mixed) {
    // Every bar of the ten, at every width: none gives way to the figure.
    expect(line.bars, `${cols}`).toHaveLength(10)
    expect(line.line, `${cols}`).toBe(line.top === undefined ? off.line : `${off.line}  max ${line.top}`)
    if (cols >= 30) expect(cells(line.line) <= cols, `${cols}: ${line.line}`).toBe(true)
  }
  await demo.unmount()
})

// ---------- the foot ----------

// Ten demos, each drawn four times: too many for a busy machine in a test's usual five seconds.
test('the foot fits the dock in every case: the tour ends the first row that holds it, and the demo\'s menu and next demo wrap as a pair', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  for (const scenario of SCENARIOS) {
    await command($, 'skyggn-demo', scenario.id)
    const ui = await $.ui.mount(paneAt(DOCK))
    // The menu says a case in its own words, and a fixture by its id.
    const said = scenario.menu ?? scenario.id
    for (const toggle of ['what do these mean?', 'hide legend']) {
      const foot = await part(ui, 'foot')
      // The pair is one child of the foot, and can't shrink: a wrap takes both, or neither.
      const pair = kidsOf(foot).at(-1)
      expect(pair).toMatchObject({ type: 'Box', props: { key: 'demo-tools', flexDirection: 'row', columnGap: 2, flexShrink: 0 } })
      expect(pair?.props?.flexWrap).toBeUndefined()
      const rows = wrapped(foot, DOCK)
      // In the terminal each press of the foot is in its brackets.
      const head = `[ ${toggle} ]  skyggn ${VERSION}`
      const pairText = `demo: ${said} ▾  [ next demo ]`
      // Either toggle, in its brackets beside a version of five letters or more (such as 0.10.0),
      // leaves the tour to lead the second row, with the pair where it fits.
      const expected = cells(`${head}  [ tour ]`) <= DOCK ? [`${head}  [ tour ]`, pairText] : cells(`[ tour ]  ${pairText}`) <= DOCK ? [head, `[ tour ]  ${pairText}`] : [head, '[ tour ]', pairText]
      expect(expected[0]).toBe(head)
      expect(rows, scenario.id).toEqual(expected)
      for (const row of rows) expect(cells(row) <= DOCK, row).toBe(true)
      // With room for all of it, one row.
      expect(wrapped(foot, 100), scenario.id).toEqual([`[ ${toggle} ]  skyggn ${VERSION}  [ tour ]  demo: ${said} ▾  [ next demo ]`])
      await ui.press({ key: 'legend-toggle' })
    }
    await ui.unmount()
  }
})

test('a pane too narrow for the menu and next demo as a pair gets them apart, and the foot cuts nothing', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  for (const scenario of SCENARIOS) {
    await command($, 'skyggn-demo', scenario.id)
    const ui = await $.ui.mount(paneAt(30))
    const pair = cells(`demo: ${scenario.menu ?? scenario.id} ▾  [ next demo ]`)
    for (let width = 30; width <= 60; width++) {
      await ui.redraw(paneAt(width).props)
      const foot = await part(ui, 'foot')
      const where = `${scenario.id} at ${width}`
      for (const row of wrapped(foot, width)) expect(cells(row) <= width, `${where}: ${row}`).toBe(true)
      // Paired wherever the pair fits. Where it can't, the two are the foot's own to wrap.
      expect(readTree(foot).keys.includes('demo-tools'), where).toBe(pair <= width)
      expect(readTree(foot).keys.filter(key => key === 'demo-pick' || key === 'demo-next'), where).toEqual(['demo-pick', 'demo-next'])
    }
    await ui.unmount()
  }
  // The longest demo is one the narrowest pane can't pair: 39 cells in 30.
  await command($, 'skyggn-demo', 'background')
  const ui = await $.ui.mount(paneAt(30))
  expect(wrapped(await part(ui, 'foot'), 30)).toEqual(['[ what do these mean? ]', `skyggn ${VERSION}  [ tour ]`, 'demo: background tasks ▾', '[ next demo ]'])
  await ui.redraw(paneAt(39).props)
  expect(wrapped(await part(ui, 'foot'), 39)).toEqual([`[ what do these mean? ]  skyggn ${VERSION}`, '[ tour ]', 'demo: background tasks ▾  [ next demo ]'])
  await ui.unmount()
})

test('with the demo off the foot is the toggle, the version and the tour, then the menu alone', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'a1')
  const ui = await $.ui.mount(paneAt(DOCK))
  // The toggle, the version and the tour, each press in its brackets, take nine cells more than the
  // dock's 39 with a version as long as 0.10.0, so at the dock the tour leads the second row, and
  // from 48 cells it ends the first.
  expect(cells(`[ what do these mean? ]  skyggn ${VERSION}  [ tour ]`)).toBe(DOCK + 9)
  expect(wrapped(await part(ui, 'foot'), DOCK)).toEqual([`[ what do these mean? ]  skyggn ${VERSION}`, '[ tour ]  demo: off ▾'])
  expect(wrapped(await part(ui, 'foot'), DOCK + 9)).toEqual([`[ what do these mean? ]  skyggn ${VERSION}  [ tour ]`, 'demo: off ▾'])
  expect(await ui.find({ key: 'demo-next' })).toBeUndefined()
  // From 61 cells the four share a row.
  expect(wrapped(await part(ui, 'foot'), 61)).toEqual([`[ what do these mean? ]  skyggn ${VERSION}  [ tour ]  demo: off ▾`])
  expect(wrapped(await part(ui, 'foot'), 60)).toHaveLength(2)
  // Open, the legend's toggle is shorter, and the tour still leads the second row.
  await ui.press({ key: 'legend-toggle' })
  expect(wrapped(await part(ui, 'foot'), DOCK)).toEqual([`[ hide legend ]  skyggn ${VERSION}`, '[ tour ]  demo: off ▾'])
  await ui.unmount()
})

// ---------- a menu only where it can change something ----------

for (const surface of ['terminal', 'desktop'] as const) {
  test(`one spawned agent draws no filter row [${surface}]`, async ($, on) => {
    engine(on)
    await start($, surface)
    await spawn($, 'a1')
    await step($, 'a1')
    const ui = await $.ui.mount(paneAt(100, surface))
    expect(await ui.find({ key: 'ao-a1' })).toBeDefined()
    expect(await part(ui, 'tools')).toBeUndefined()
    expect(await menusOf(ui)).toEqual([])
    expect(await part(ui, 'filtered')).toBeUndefined()
    await ui.unmount()
  })
}

test('each menu comes with what it can change: sort with a second agent, show with a second state, model with a second family', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'a1')
  await step($, 'a1')
  const ui = await $.ui.mount(paneAt(80))
  expect(await menusOf(ui)).toEqual([])

  await spawn($, 'a2')
  await step($, 'a2')
  expect(await menusOf(ui)).toEqual(['f-sort'])
  expect(laid(await part(ui, 'tools'))).toBe('sort: started ▾')

  await end($, 'a2', 'answer')
  expect(await menusOf(ui)).toEqual(['f-state', 'f-sort'])
  expect(laid(await part(ui, 'tools'))).toBe('show: all ▾  sort: started ▾')

  await step($, 'a1', 'claude-haiku-5-5')
  expect(await menusOf(ui)).toEqual(['f-state', 'f-model', 'f-sort'])
  expect(laid(await part(ui, 'tools'))).toBe('show: all ▾  model: all ▾  sort: started ▾')
  expect((await ui.find({ key: 'f-model' }))?.props?.options).toEqual([{ value: 'all' }, { value: 'haiku' }, { value: 'sonnet' }])
  await ui.unmount()
})

test('two agents of one family draw no model menu, and a second family brings it from 56 cells', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'a1')
  await spawn($, 'a2')
  await step($, 'a1')
  await step($, 'a2')
  const ui = await $.ui.mount(paneAt(100))
  expect(await menusOf(ui)).toEqual(['f-sort'])

  await step($, 'a2', 'claude-opus-5-5')
  for (const [width, isDrawn] of [[100, true], [56, true], [55, false], [DOCK, false], [30, false]] as const) {
    await ui.redraw(paneAt(width).props)
    expect((await menusOf(ui)).includes('f-model'), `${width} cells`).toBe(isDrawn)
    // What is drawn fits its row: the dock has room for two menus, not three.
    expect(cells(laid(await part(ui, 'tools'))) <= width, `${width} cells`).toBe(true)
  }
  await ui.unmount()
})

test('done and stopped are one state to the show menu, which could not tell them apart', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'ok')
  await spawn($, 'halted')
  await end($, 'ok', 'answer')
  await end($, 'halted', 'aborted')
  const ui = await $.ui.mount(paneAt(80))
  expect(await menusOf(ui)).toEqual(['f-sort'])
  // A failure is a state of its own.
  await spawn($, 'bad')
  await end($, 'bad', 'error')
  expect(await menusOf(ui)).toEqual(['f-state', 'f-sort'])
  await ui.unmount()
})

test('the show menu counts background tasks, because it narrows them too', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'live')
  await shell($, 'job')
  const ui = await $.ui.mount(paneAt(80))
  // One agent and one task, both running: nothing to tell apart.
  expect(await menusOf(ui)).toEqual([])

  await notify($, 'job', 'failed')
  expect(await menusOf(ui)).toEqual(['f-state'])
  await ui.select({ key: 'f-state', value: 'live' })
  expect(await ui.find({ type: 'Text', text: 'job' })).toBeUndefined()
  expect(await rowsOf(ui)).toEqual(['live'])
  await ui.select({ key: 'f-state', value: 'failed' })
  expect(await ui.find({ type: 'Text', text: 'job' })).toBeDefined()
  expect(await rowsOf(ui)).toEqual([])
  await ui.unmount()
})

test('a filter in force keeps its menu and its way back, though nothing is left to choose between', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'bad')
  await spawn($, 'live')
  await end($, 'bad', 'error')
  const ui = await $.ui.mount(paneAt(80))
  await ui.select({ key: 'f-state', value: 'failed' })
  expect(await rowsOf(ui)).toEqual(['bad'])

  // The clear on the filter's line forgets the failed agent: one agent is left, in one state.
  await ui.press({ key: 'done-clear' })
  expect(await rowsOf(ui)).toEqual([])
  expect((await ui.find({ key: 'f-state' }))?.props?.value).toBe('failed')
  expect(await menusOf(ui)).toEqual(['f-state'])
  expect(laid(await part(ui, 'filtered'))).toBe('No agents match.  show all')

  await ui.press({ key: 'f-reset' })
  expect(await rowsOf(ui)).toEqual(['live'])
  expect(await menusOf(ui)).toEqual([])
  expect(await part(ui, 'filtered')).toBeUndefined()
  await ui.unmount()
})

test('a pane with tasks alone keeps the show menu, and the way back from its filter', async ($, on) => {
  engine(on)
  await start($)
  await shell($, 'job-a')
  await shell($, 'job-b')
  const ui = await $.ui.mount(paneAt(80))
  // Two running tasks leave nothing to tell apart. One that fails does.
  expect(await menusOf(ui)).toEqual([])
  await notify($, 'job-b', 'failed')
  expect(await rowsOf(ui)).toEqual([])
  expect(await menusOf(ui)).toEqual(['f-state'])

  await ui.select({ key: 'f-state', value: 'failed' })
  expect((await listed(ui)).tasks).toEqual(['job-b'])
  // No agent to count, so the line is its way back alone.
  expect(laid(await part(ui, 'filtered'))).toBe('show all')
  await ui.press({ key: 'f-reset' })
  expect((await listed(ui)).tasks).toEqual(['job-a', 'job-b'])
  expect(await part(ui, 'filtered')).toBeUndefined()
  await ui.unmount()
})

test('a model filter in force keeps its menu, though one family is left to choose', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'a1')
  await spawn($, 'a2')
  await step($, 'a1')
  await step($, 'a2', 'claude-haiku-5-5')
  const ui = await $.ui.mount(paneAt(80))
  await ui.select({ key: 'f-model', value: 'haiku' })
  await end($, 'a1', 'answer')
  // The clear on the filter's line forgets the one sonnet agent. Haiku is the only family left.
  await ui.press({ key: 'done-clear' })
  expect(await rowsOf(ui)).toEqual(['a2'])
  expect(await menusOf(ui)).toEqual(['f-model'])
  expect((await ui.find({ key: 'f-model' }))?.props).toMatchObject({ value: 'haiku', options: [{ value: 'all' }, { value: 'haiku' }] })
  // Lifted, there is nothing left to choose between, and the menu goes.
  await ui.select({ key: 'f-model', value: 'all' })
  expect(await menusOf(ui)).toEqual([])
  await ui.unmount()
})

test('a model filter set where its menu is drawn still shows its way back where it is not', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'a1')
  await spawn($, 'a2')
  await step($, 'a1')
  await step($, 'a2', 'claude-haiku-5-5')
  const ui = await $.ui.mount(paneAt(80))
  await ui.select({ key: 'f-model', value: 'haiku' })
  expect(await rowsOf(ui)).toEqual(['a2'])

  await ui.redraw(paneAt(DOCK).props)
  expect(await menusOf(ui)).toEqual(['f-sort'])
  expect(await rowsOf(ui)).toEqual(['a2'])
  expect(laid(await part(ui, 'filtered'))).toBe('1 of 2  show all')
  await ui.press({ key: 'f-reset' })
  expect(await rowsOf(ui)).toEqual(['a1', 'a2'])
  await ui.unmount()
})

test('with no agent and no task a filter left on draws nothing, and comes back with the next agent', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'bad')
  await spawn($, 'tidy')
  await end($, 'bad', 'error')
  await end($, 'tidy', 'answer')
  const ui = await $.ui.mount(paneAt(80))
  await ui.select({ key: 'f-state', value: 'failed' })
  await ui.press({ key: 'done-clear' })
  // The pane is empty again, and says so its own way: the clear's undo where it would say there
  // are no agents, no door to a demo now that something has run, and no filter's line.
  expect((await linesOf(ui)).map(keyOf)).toEqual(['skyline', 'undo-line', 'look-head', 'foot'])
  expect(laid(await part(ui, 'undo-line'))).toBe('cleared 2 · [ undo ]')
  expect(await ui.find({ type: 'Text', text: /^No agents/ })).toBeUndefined()

  await spawn($, 'next')
  expect(await menusOf(ui)).toEqual(['f-state'])
  expect(laid(await part(ui, 'filtered'))).toBe('No agents match.  show all')
  await ui.unmount()
})

test('from 30 cells up everything above the rows fits: the banner, the menus and the filter\'s line wrap, and cut nothing', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(paneAt(100))
  // All three menus, each on its longest word.
  await ui.select({ key: 'f-sort', value: 'duration' })
  await ui.select({ key: 'f-model', value: 'sonnet' })
  await ui.select({ key: 'f-state', value: 'finished' })
  for (let width = 30; width <= 120; width++) {
    await ui.redraw(paneAt(width).props)
    for (const key of ['demo-banner', 'tools', 'filtered', 'foot']) {
      const box = await part(ui, key)
      expect(box?.props?.flexWrap, `${key} at ${width}`).toBe('wrap')
      for (const row of wrapped(box, width)) expect(cells(row) <= width, `${key} at ${width}: ${row}`).toBe(true)
    }
  }
  // With room, the three menus share a row.
  await ui.redraw(paneAt(56).props)
  expect(wrapped(await part(ui, 'tools'), 56)).toEqual(['show: finished ▾  model: sonnet ▾  sort: duration ▾'])
  // The dock holds two menus on one row, and the filter's line whole.
  await ui.redraw(paneAt(DOCK).props)
  expect(wrapped(await part(ui, 'tools'), DOCK)).toEqual(['show: finished ▾  sort: duration ▾'])
  expect(wrapped(await part(ui, 'filtered'), DOCK)).toEqual(['3 of 10  show all  clear finished'])
  // At the narrowest each breaks between two of its parts.
  await ui.redraw(paneAt(30).props)
  expect(wrapped(await part(ui, 'tools'), 30)).toEqual(['show: finished ▾', 'sort: duration ▾'])
  expect(wrapped(await part(ui, 'filtered'), 30)).toEqual(['3 of 10  show all', 'clear finished'])
  await ui.unmount()
})

// ---------- clears, split by kind ----------

const BASE = demoCards(scenarioById('nested')!, 1_000_000, 180_000)['demo-plan']!
const card = (id: string, status: Card['status'], runId = ''): Card => ({ ...BASE, id, label: id, parentId: '', runId, status, endedAt: status === 'running' ? 0 : 999_000 })

test('what a clear forgets: every agent that has ended, unless its workflow still runs', () => {
  const list = [
    card('live', 'running'), card('ok', 'done'), card('bad', 'failed'), card('halted', 'stopped'),
    card('going-1', 'done', 'wf_going'), card('going-2', 'failed', 'wf_going'), card('going-3', 'running', 'wf_going'),
    card('over-1', 'done', 'wf_over'), card('over-2', 'stopped', 'wf_over'),
  ]
  expect(clearable(list).map(c => c.id)).toEqual(['ok', 'bad', 'halted', 'over-1', 'over-2'])
  expect(clearable([card('live', 'running'), card('going-1', 'failed', 'wf_going'), card('going-2', 'running', 'wf_going')])).toEqual([])
  expect(clearable([])).toEqual([])
})

// A finished agent, a failed one and a live one; one workflow that has ended and one still at
// work; one task that has ended and one still running.
async function world($: any) {
  for (const id of ['tidy', 'bad', 'live']) await spawn($, id)
  await end($, 'tidy', 'answer')
  await end($, 'bad', 'error')
  for (const i of [1, 2]) await spawn($, `over-${i}`, inRun('wf_over', i))
  for (const i of [1, 2]) await spawn($, `going-${i}`, inRun('wf_going', i))
  await end($, 'over-1', 'answer')
  await end($, 'over-2', 'answer')
  await end($, 'going-1', 'answer')
  await shell($, 'old-job')
  await shell($, 'live-job')
  await notify($, 'old-job', 'completed')
}

// What the pane lists: its rows, whether the finished group is there, and its tasks.
async function listed(ui: any): Promise<{ rows: string[]; hasFold: boolean; tasks: string[] }> {
  const keys = await keysOf(ui)
  return { rows: keys.filter(k => /^(ao|ro)-/.test(k)).map(k => k.slice(3)), hasFold: keys.includes('done-toggle'), tasks: keys.filter(k => k.startsWith('t-')).map(k => k.slice(2)) }
}

// The ended task is folded under the tasks' own finished line.
const ALL = { rows: ['bad', 'wf_over', 'wf_going', 'live'], hasFold: true, tasks: ['live-job'] }

test('clear beside finished forgets finished agents and finished workflows, and leaves tasks', async ($, on) => {
  engine(on)
  await start($)
  await world($)
  const ui = await $.ui.mount(paneAt(80))
  expect(await listed(ui)).toEqual(ALL)
  expect(laid(await part(ui, 'done-group'))).toBe('  ▸ finished (1)  clear')

  await ui.press({ key: 'done-clear' })
  // The workflow still at work keeps its row and its whole count, and both tasks are still listed.
  expect(await listed(ui)).toEqual({ rows: ['wf_going', 'live'], hasFold: false, tasks: ['live-job'] })
  expect(await ui.find({ type: 'Text', text: '1/2' })).toBeDefined()
  expect(await ui.find({ key: 'done-clear' })).toBeUndefined()
  expect(await ui.find({ key: 'tasks-clear' })).toBeDefined()
  await ui.unmount()
})

test('the finished group counts its agents, not the trees they stand in', async ($, on) => {
  engine(on)
  await start($)
  // One tree of three, and one agent alone: two trees, four agents, all ended.
  await spawn($, 'lead')
  await spawn($, 'kid', { parentAgentId: 'lead' })
  await spawn($, 'grandkid', { parentAgentId: 'kid' })
  await spawn($, 'solo')
  for (const id of ['grandkid', 'kid', 'lead', 'solo']) await end($, id, 'answer')
  const ui = await $.ui.mount(paneAt(80))
  expect(laid(await part(ui, 'done-group'))).toBe('  ▸ finished (4)  clear')
  await ui.press({ key: 'done-toggle' })
  expect(await rowsOf(ui)).toEqual(['lead', 'kid', 'grandkid', 'solo'])
  await ui.unmount()
})

test('a workflow its agents ended keeps the time it took, however long ago that was', async ($, on) => {
  // No session is started, so nothing ticks and ten minutes pass at once.
  const { clock } = engine(on)
  for (const i of [1, 2]) await spawn($, `w${i}`, inRun('wf_1', i))
  await clock.advance(20 * SECOND)
  await end($, 'w1', 'answer')
  await clock.advance(25 * SECOND)
  await end($, 'w2', 'answer')
  await clock.advance(600 * SECOND)
  const ui = await $.ui.mount(paneAt(60))
  // From its start to the end of the last of its agents.
  expect(laid(await part(ui, 'r-wf_1')).trimEnd()).toMatch(/^✓ ▸ ⟁ workflow 2\/2 +0 tok 45s$/)
  await ui.unmount()
})

test('the tasks\' clear stays in reach under a filter that hides the ended ones', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'live')
  await shell($, 'old-job')
  await shell($, 'live-job')
  await notify($, 'old-job', 'completed')
  const ui = await $.ui.mount(paneAt(80))
  expect(laid(await part(ui, 'tasks-head'))).toBe('background tasks (2)')
  expect(laid(await part(ui, 'tasks-done-group'))).toBe('  ▸ finished (1)  clear')
  // Only the running task shows. The ended one is hidden, not gone, so its clear is still here,
  // beside the heading as it always was: a filter folds nothing.
  await ui.select({ key: 'f-state', value: 'live' })
  expect((await listed(ui)).tasks).toEqual(['live-job'])
  expect(laid(await part(ui, 'tasks-head'))).toBe('background tasks (1)  clear')
  expect(await part(ui, 'tasks-done-group')).toBeUndefined()
  await ui.press({ key: 'tasks-clear' })
  expect(laid(await part(ui, 'tasks-head'))).toBe('background tasks (1)')
  await ui.press({ key: 'f-reset' })
  expect((await listed(ui)).tasks).toEqual(['live-job'])
  await ui.unmount()
})

test('clear beside background tasks forgets ended tasks only, and a finished agent stays in place', async ($, on) => {
  engine(on)
  await start($)
  await world($)
  const ui = await $.ui.mount(paneAt(80))
  expect(laid(await part(ui, 'tasks-head'))).toBe('background tasks (2)')
  expect(laid(await part(ui, 'tasks-done-group'))).toBe('  ▸ finished (1)  clear')

  await ui.press({ key: 'tasks-clear' })
  expect(await listed(ui)).toEqual({ ...ALL, tasks: ['live-job'] })
  expect(laid(await part(ui, 'tasks-head'))).toBe('background tasks (1)')
  expect(laid(await part(ui, 'done-group'))).toBe('  ▸ finished (1)  clear')
  await ui.unmount()
})

test('a finished workflow\'s row carries a clear of its own, which forgets that workflow alone', async ($, on) => {
  engine(on)
  await start($)
  await world($)
  const ui = await $.ui.mount(paneAt(60))
  // Folded, neither row draws its control, and the figures of both rows stay in their columns.
  const over = laid(await part(ui, 'r-wf_over')).trimEnd()
  const going = laid(await part(ui, 'r-wf_going')).trimEnd()
  expect(over).toMatch(/^✓ ▸ ⟁ workflow 2\/2 {4,}0 tok {2}0s$/)
  expect(going).toMatch(/^● ▸ ⟁ workflow 1\/2 {1,}0 tok {2}0s$/)
  expect(cells(over)).toBe(cells(going))
  expect(await ui.find({ key: 'rx-wf_over' })).toBeUndefined()
  // Opened, its clear stands under it, a real button in its brackets, where a running workflow's stop all does.
  await ui.press({ key: 'ro-wf_over' })
  expect(await ui.find({ key: 'rx-wf_over' })).toMatchObject({ type: 'Button', props: { label: 'clear' } })
  expect((await ui.find({ key: 'rx-wf_over' }))?.props?.plain).toBeUndefined()
  expect(laid(await part(ui, 're-wf_over')).trim()).toBe('[ clear ]')
  expect(await ui.find({ key: 'rs-wf_over' })).toBeUndefined()
  // A workflow still at work has no clear, and nothing that could run one.
  expect(await ui.find({ key: 'rx-wf_going' })).toBeUndefined()

  await ui.press({ key: 'rx-wf_over' })
  expect(await listed(ui)).toEqual({ ...ALL, rows: ['bad', 'wf_going', 'live'] })
  await ui.unmount()
})

test('off the terminal a finished workflow\'s clear ends its row, in the column a stop all takes', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await world($)
  const ui = await $.ui.mount(paneAt(80, 'desktop'))
  const last = async (key: string) => {
    const kids = ((await part(ui, key))?.children ?? []) as Drawn[]
    const seat = kids[kids.length - 1]
    return `${String(seat?.props?.width)} ${laid(seat).trimEnd()}`
  }
  expect(laid(await part(ui, 'r-wf_over')).trimEnd()).toMatch(/^✓ ▸ ⟁ workflow 2 of 2 +0 tok +0s clear$/)
  expect(laid(await part(ui, 'r-wf_going')).trimEnd()).toMatch(/^● ▸ ⟁ workflow 1 of 2 +0 tok +0s stop all$/)
  expect(await last('r-wf_over')).toBe(`${DESK_COLUMNS.control} clear`)
  expect(await last('r-wf_going')).toBe(`${DESK_COLUMNS.control} stop all`)
  await ui.unmount()
})

test('a finished workflow\'s row keeps its count at every width, and its clear under it once opened', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  await workflow($, 'nightly-audit')
  for (const i of [1, 2, 3]) await spawn($, `w${i}`, { ...inRun('wf_1', i), ...called('nightly-audit') })
  for (const i of [1, 2]) await end($, `w${i}`, 'answer')
  await end($, 'w3', 'error')
  const ui = await $.ui.mount(paneAt(30))
  await ui.press({ key: 'ro-wf_1' })
  for (let width = 30; width <= 120; width++) {
    await ui.redraw(paneAt(width).props)
    const row = laid(await part(ui, 'r-wf_1')).trimEnd()
    expect(cells(row) <= width, `${cells(row)} cells in ${width}: ${row}`).toBe(true)
    expect(row, `${width} cells`).toMatch(/ 3\/3 ✕1( |$)/)
    expect(laid(await part(ui, 're-wf_1')).trim(), `${width} cells`).toBe('[ clear ]')
  }
  expect(laid(await part(ui, 'r-wf_1')).trimEnd()).toMatch(/^✕ ▾ ⟁ nightly-audit 3\/3 ✕1 +0 tok {2}0s$/)
  // In the dock its whole name fits: the clear takes nothing from it.
  await ui.redraw(paneAt(DOCK).props)
  expect(laid(await part(ui, 'r-wf_1')).trimEnd()).toBe('✕ ▾ ⟁ nightly-audit 3/3 ✕1    0  0s')
  // Narrower still, its name gives way before its count.
  await ui.redraw(paneAt(30).props)
  expect(laid(await part(ui, 'r-wf_1')).trimEnd()).toBe('✕ ▾ ⟁ nightly… 3/3 ✕1    0  0s')
  await ui.unmount()
})

test('under a filter the clear sits on the line that says what is showing, whenever something has ended', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  await world($)
  const ui = await $.ui.mount(paneAt(DOCK))
  // With no filter it is beside the finished group, and nowhere else.
  expect((await keysOf(ui)).filter(key => key === 'done-clear')).toHaveLength(1)
  expect(readTree(await part(ui, 'done-group')).keys).toContain('done-clear')

  for (const [value, line] of [['live', '2 of 7'], ['failed', '1 of 7'], ['finished', '5 of 7']] as const) {
    await ui.select({ key: 'f-state', value })
    // A filter folds nothing, so the group and its clear are gone: the one clear is on this line.
    expect(await part(ui, 'done-group'), value).toBeUndefined()
    expect((await keysOf(ui)).filter(key => key === 'done-clear'), value).toHaveLength(1)
    const filtered = await part(ui, 'filtered')
    // No finished group stands beside it here, and it takes what the filter hides: it says what it clears.
    expect(laid(filtered), value).toBe(`${line}  show all  clear finished`)
    expect(cells(laid(filtered)) <= DOCK, value).toBe(true)
    expect(keyed(filtered, 'done-clear'), value).toMatchObject({ type: 'Button', props: { plain: true, dimColor: true, label: 'clear finished' } })
  }

  // It forgets what the other clear does: the hidden with the shown, and never what still runs.
  await ui.select({ key: 'f-state', value: 'live' })
  await ui.press({ key: 'done-clear' })
  expect(laid(await part(ui, 'filtered'))).toBe('2 of 3  show all')
  await ui.press({ key: 'f-reset' })
  expect(await listed(ui)).toEqual({ rows: ['wf_going', 'live'], hasFold: false, tasks: ['live-job'] })
  await ui.unmount()
})

test('the filter\'s line keeps its clear beside it at the dock for counts of two digits, and wraps it where nothing matches', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'crowd')
  const ui = await $.ui.mount(paneAt(DOCK))
  await ui.select({ key: 'f-state', value: 'live' })
  expect(wrapped(await part(ui, 'filtered'), DOCK)).toEqual(['15 of 37  show all  clear finished'])
  // The sentence is longer than a count: the clear goes beneath it, whole.
  await command($, 'skyggn-demo', 'nested')
  await ui.select({ key: 'f-state', value: 'failed' })
  expect(wrapped(await part(ui, 'filtered'), DOCK)).toEqual(['No agents match.  show all', 'clear finished'])
  await ui.unmount()
})

test('under a filter with nothing ended, the line has no clear', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'live')
  for (const i of [1, 2]) await spawn($, `going-${i}`, inRun('wf_going', i))
  // Ended, but its workflow still runs: a clear would forget nothing.
  await end($, 'going-1', 'error')
  const ui = await $.ui.mount(paneAt(80))
  await ui.select({ key: 'f-state', value: 'failed' })
  expect(laid(await part(ui, 'filtered'))).toBe('1 of 3  show all')
  expect(await ui.find({ key: 'done-clear' })).toBeUndefined()
  await ui.unmount()
})

test('with nothing folded, an ended agent that still stands has a clear that says what it clears', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'parent')
  await spawn($, 'child', { parentAgentId: 'parent' })
  const ui = await $.ui.mount(paneAt(80))
  // Nothing has ended: no clear.
  expect(await part(ui, 'done-group')).toBeUndefined()

  // A finished parent can't fold while its child works. It stands, and can be cleared.
  await end($, 'parent', 'answer')
  expect(await ui.find({ key: 'done-toggle' })).toBeUndefined()
  expect(laid(await part(ui, 'done-group'))).toBe('  clear finished')
  expect(await ui.find({ key: 'done-clear' })).toMatchObject({ props: { plain: true, dimColor: true, label: 'clear finished' } })
  await ui.press({ key: 'done-clear' })
  expect(await rowsOf(ui)).toEqual(['child'])
  expect((await ui.find({ key: 'ao-child' }))?.props?.label).toBe('▸ child')
  expect(await part(ui, 'done-group')).toBeUndefined()
  await ui.unmount()
})

test('a finished workflow alone draws no clear but its own', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'live')
  await spawn($, 'w1', inRun('wf_1', 1))
  await end($, 'w1', 'answer')
  const ui = await $.ui.mount(paneAt(80))
  expect(await part(ui, 'done-group')).toBeUndefined()
  await ui.press({ key: 'ro-wf_1' })
  expect((await keysOf(ui)).filter(key => /clear/.test(key) || key.startsWith('rx-'))).toEqual(['rx-wf_1'])
  await ui.unmount()
})

test('/skyggn-clear forgets both kinds, and no clear ever forgets what still runs', async ($, on) => {
  engine(on)
  await start($)
  await world($)
  const ui = await $.ui.mount(paneAt(80))
  const answer = await command($, 'skyggn-clear')
  expect(answer.text).toBe('Cleared 4 finished agents and 1 ended task. It has no undo; the band\'s clear has one.')
  const left = { rows: ['wf_going', 'live'], hasFold: false, tasks: ['live-job'] }
  expect(await listed(ui)).toEqual(left)
  // The workflow at work keeps the agent of its that ended, so its count stays whole.
  await ui.press({ key: 'ro-wf_going' })
  expect(await rowsOf(ui)).toEqual(['wf_going', 'going-1', 'going-2', 'live'])
  expect(await ui.find({ type: 'Text', text: '1/2' })).toBeDefined()
  // Nothing is left for a clear to forget, so none is drawn, and the command changes nothing.
  expect((await keysOf(ui)).filter(key => /clear/.test(key) || key.startsWith('rx-'))).toEqual([])
  await command($, 'skyggn-clear')
  expect(await rowsOf(ui)).toEqual(['wf_going', 'going-1', 'going-2', 'live'])
  expect((await listed(ui)).tasks).toEqual(['live-job'])
  await ui.unmount()
})

// ---------- a workflow agent's way to its controls ----------

test('a workflow agent\'s open row names its run and offers stop all, which asks once, under that agent\'s row', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await workflow($, 'nightly-audit')
  for (const i of [1, 2]) await spawn($, `w${i}`, { ...inRun('wf_1', i), ...called('nightly-audit') })
  const ui = await $.ui.mount(paneAt(60))
  await ui.press({ key: 'ro-wf_1' })
  await ui.press({ key: 'ao-w2' })

  // Where an agent of its own has its actions: the run, then a real button with a key of its own.
  const actions = await part(ui, 'l2e-w2')
  expect(actions?.props).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap', paddingLeft: 6 })
  expect(laid(actions)).toBe('      in ⟁ nightly-audit [ stop all ]')
  expect(kidsOf(actions)[0]).toMatchObject({ type: 'Text', props: { dimColor: true } })
  expect(await ui.find({ key: 'aa-w2' })).toMatchObject({ type: 'Button', props: { label: 'stop all' } })
  expect((await ui.find({ key: 'aa-w2' }))?.props?.plain).toBeUndefined()
  for (const key of ['as-w2', 'am-w2', 'av-w2']) expect(await ui.find({ key }), key).toBeUndefined()

  await ui.press({ key: 'aa-w2' })
  expect(world.stops).toEqual([])
  // One question, the run's own, right under the actions of the row it was pressed on, with
  // keys of that agent's. None under the run's row, however far above that is.
  const keys = (await linesOf(ui)).map(keyOf)
  // (A line of text carries no key: what it was asked and the summary above the actions, the
  // counters below the last call.)
  expect(keys.slice(keys.indexOf('a-w2'))).toEqual(['a-w2', '', '', 'l2e-w2', 'ac-w2', 'l2d-w2', '', 'look-head', 'foot'])
  expect(keys.filter(key => /^(rc|ac)-/.test(key))).toEqual(['ac-w2'])
  const question = await part(ui, 'ac-w2')
  expect(question?.props).toMatchObject({ flexWrap: 'wrap', paddingLeft: 6 })
  expect(kidsOf(question)[0]).toMatchObject({ type: 'Text', props: { color: RED }, children: ['stop nightly-audit and its 2 live agents?'] })
  expect(readTree(question).keys).toEqual(['ac-w2', 'ay-w2', 'an-w2'])
  const all = await keysOf(ui)
  expect(all.length).toBe(new Set(all).size)

  // Cancel takes it away. Asked again and answered, it stops the run, as the run's own button does.
  await ui.press({ key: 'an-w2' })
  expect(await part(ui, 'ac-w2')).toBeUndefined()
  expect(world.stops).toEqual([])
  await ui.press({ key: 'aa-w2' })
  await ui.press({ key: 'ay-w2' })
  expect(world.stops).toEqual(['wf_1'])
  expect(await part(ui, 'ac-w2')).toBeUndefined()
  await ui.unmount()
})

test('stop all asks where it was pressed: on the workflow\'s row there, on an agent\'s row under that agent', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await workflow($, 'nightly-audit')
  for (const i of [1, 2, 3]) await spawn($, `w${i}`, { ...inRun('wf_1', i), ...called('nightly-audit') })
  const ui = await $.ui.mount(paneAt(60))
  await ui.press({ key: 'ro-wf_1' })
  for (const key of ['ao-w1', 'ao-w3']) await ui.press({ key })
  const asked = async () => (await keysOf(ui)).filter(key => /^(rc|ac)-/.test(key))

  // On the workflow's own row, as ever: under that row and its stop all, with the run's keys.
  await ui.press({ key: 'rs-wf_1' })
  expect(await asked()).toEqual(['rc-wf_1'])
  const lines = (await linesOf(ui)).map(keyOf)
  expect(lines.slice(lines.indexOf('r-wf_1'), lines.indexOf('r-wf_1') + 3)).toEqual(['r-wf_1', 're-wf_1', 'rc-wf_1'])
  // Then on the last of its agents: the one question moves there, and no other row has it.
  await ui.press({ key: 'aa-w3' })
  expect(await asked()).toEqual(['ac-w3'])
  await ui.press({ key: 'aa-w1' })
  expect(await asked()).toEqual(['ac-w1'])
  expect((await keysOf(ui)).filter(key => /^(ay|an|ry|rn)-/.test(key))).toEqual(['ay-w1', 'an-w1'])
  // An agent that ends keeps the question while the run still lives, and counts who is left.
  await end($, 'w1', 'answer')
  expect(laid(kidsOf(await part(ui, 'ac-w1'))[0])).toBe('stop nightly-audit and its 2 live agents?')
  expect(world.stops).toEqual([])
  await ui.unmount()
})

test('in the dock, stop all asked on an agent\'s row keeps its question whole: the count of live agents gives way', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  await workflow($, 'nightly-audit')
  for (const i of [1, 2, 3]) await spawn($, `w${i}`, { ...inRun('wf_1', i), ...called('nightly-audit') })
  const ui = await $.ui.mount(paneAt(DOCK))
  await ui.press({ key: 'ro-wf_1' })
  await ui.press({ key: 'ao-w2' })
  // The question under a row, and the room that row leaves it, at a width.
  const askedAt = async (key: string, width: number) => {
    await ui.redraw(paneAt(width).props)
    const row = await part(ui, key)
    return { row, text: laid(kidsOf(row)[0]), room: width - Number(row?.props?.paddingLeft ?? 0) }
  }

  // Under the workflow's own row the dock holds the question with its count, the name cut short.
  await ui.press({ key: 'rs-wf_1' })
  expect(await askedAt('rc-wf_1', DOCK)).toMatchObject({ text: 'stop nightl… and its 3 live agents?', room: 35 })

  // An agent's row is set in two cells further, which is one too few for even a short name
  // beside the count. The question is not cut: it names the workflow whole, and ends as one.
  await ui.press({ key: 'aa-w2' })
  const docked = await askedAt('ac-w2', DOCK)
  expect(docked).toMatchObject({ text: 'stop nightly-audit?', room: 33 })
  expect(cells('stop night… and its 3 live agents?')).toBe(34)
  expect(wrapped(docked.row, DOCK)).toEqual(['      stop nightly-audit?', '      yes, stop  cancel'])
  // The row above it still says which workflow, beside the button that was pressed.
  expect(laid(await part(ui, 'l2e-w2'))).toBe('      in ⟁ nightly-audit [ stop all ]')

  // A cell more and the count is back. At every width from the dock up the question keeps its end.
  expect((await askedAt('ac-w2', DOCK + 1)).text).toBe('stop night… and its 3 live agents?')
  for (let width = DOCK; width <= 120; width++) {
    const { text, room } = await askedAt('ac-w2', width)
    expect(text, `${width} cells`).toMatch(width === DOCK ? /^stop nightly-audit\?$/ : /^stop night.* and its 3 live agents\?$/)
    expect(cells(text) <= room, `${width} cells: ${text}`).toBe(true)
  }
  expect((await askedAt('ac-w2', 120)).text).toBe('stop nightly-audit and its 3 live agents?')
  await ui.unmount()
})

test('a workflow with a short name keeps its count on an agent\'s row in the dock: all of it fits', async ($, on) => {
  engine(on)
  await start($)
  await workflow($, 'ci')
  for (const i of [1, 2]) await spawn($, `w${i}`, { ...inRun('wf_1', i), ...called('ci') })
  const ui = await $.ui.mount(paneAt(DOCK))
  await ui.press({ key: 'ro-wf_1' })
  await ui.press({ key: 'ao-w1' })
  await ui.press({ key: 'aa-w1' })
  const question = laid(kidsOf(await part(ui, 'ac-w1'))[0])
  expect(question).toBe('stop ci and its 2 live agents?')
  expect(cells(question) <= DOCK - 6).toBe(true)
  await ui.unmount()
})

// A fake agent's run is fake, and a real one's real. An id that reads as a demo's, on an agent of
// a run whose id does not, is followed nowhere: a row that could be fake never stops real work.
test('stop all asked on a row whose id reads as a demo\'s never stops a real run', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await workflow($, 'nightly-audit')
  // The kit names an agent by its description, so this real run has an agent under a fake's id.
  for (const id of ['demo-odd', 'w2']) await spawn($, id, { ...inRun('wf_1', 1), ...called('nightly-audit') })
  const ui = await $.ui.mount(paneAt(80))
  await ui.press({ key: 'ro-wf_1' })
  await ui.press({ key: 'ao-demo-odd' })
  await ui.press({ key: 'aa-demo-odd' })
  expect(await part(ui, 'ac-demo-odd')).toBeDefined()
  await ui.press({ key: 'ay-demo-odd' })
  // No call, no toast that says one was made or held back, and the question is gone.
  expect(world.tools.filter(tool => tool === 'TaskStop')).toEqual([])
  expect(world.stops).toEqual([])
  expect(world.toasts).toEqual([])
  expect(await part(ui, 'ac-demo-odd')).toBeUndefined()
  expect(laid(await part(ui, 'r-wf_1'))).toMatch(/^● ▾ ⟁ nightly-audit 0\/2/)

  // The same press on a real agent of the same run stops it.
  await ui.press({ key: 'ao-w2' })
  await ui.press({ key: 'aa-w2' })
  await ui.press({ key: 'ay-w2' })
  expect(world.stops).toEqual(['wf_1'])
  await ui.unmount()
})

test('an ended workflow agent still names its run, and offers stop all only while the run lives', async ($, on) => {
  engine(on)
  await start($)
  for (const i of [1, 2]) await spawn($, `w${i}`, inRun('wf_1', i))
  await end($, 'w1', 'error')
  const ui = await $.ui.mount(paneAt(60))
  // Folded, the run shows its failed agent beneath it, and there the row can be opened too.
  await ui.press({ key: 'ao-w1' })
  expect(laid(await part(ui, 'l2e-w1'))).toBe('      in ⟁ workflow [ stop all ]')
  await ui.press({ key: 'aa-w1' })
  expect(await part(ui, 'ac-w1')).toBeDefined()

  // The run is over: its stop goes, and the question that was up goes with it.
  await end($, 'w2', 'answer')
  expect(laid(await part(ui, 'l2e-w1'))).toBe('      in ⟁ workflow')
  expect(await ui.find({ key: 'aa-w1' })).toBeUndefined()
  expect(await part(ui, 'ac-w1')).toBeUndefined()
  await ui.unmount()
})

test('in the dock the run and its stop share a line, and narrower the stop wraps beneath', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'workflow')
  const ui = await $.ui.mount(paneAt(DOCK))
  await ui.press({ key: 'ro-demo-run-audit' })
  await ui.press({ key: 'ao-demo-wf-3' })
  expect(wrapped(await part(ui, 'l2e-demo-wf-3'), DOCK)).toEqual(['      in ⟁ nightly-audit [ stop all ]'])
  for (let width = 30; width <= 60; width++) {
    await ui.redraw(paneAt(width).props)
    const rows = wrapped(await part(ui, 'l2e-demo-wf-3'), width)
    expect(rows, `${width} cells`).toEqual(width >= 37 ? ['      in ⟁ nightly-audit [ stop all ]'] : ['      in ⟁ nightly-audit', '      [ stop all ]'])
  }
  await ui.unmount()
})

test('a long run name is cut to the room its agent\'s row has', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  const name = 'nightly-audit-of-every-service-in-the-monorepo'
  await workflow($, name)
  await spawn($, 'w1', { ...inRun('wf_1', 1), ...called(name) })
  const ui = await $.ui.mount(paneAt(30))
  await ui.press({ key: 'ro-wf_1' })
  await ui.press({ key: 'ao-w1' })
  for (let width = 30; width <= 80; width++) {
    await ui.redraw(paneAt(width).props)
    const actions = await part(ui, 'l2e-w1')
    const [where] = kidsOf(actions)
    expect(cells(laid(where)) <= width - 6, `${width} cells: ${laid(where)}`).toBe(true)
    expect(laid(where).startsWith('in ⟁ nightly-audit'), `${width} cells`).toBe(true)
    for (const row of wrapped(actions, width)) expect(cells(row) <= width, `${width} cells: ${row}`).toBe(true)
  }
  expect(laid(kidsOf(await part(ui, 'l2e-w1'))[0])).toBe(`in ⟁ ${name}`)
  await ui.redraw(paneAt(DOCK).props)
  expect(laid(kidsOf(await part(ui, 'l2e-w1'))[0])).toBe('in ⟁ nightly-audit-of-every-serv…')
  expect(cells(laid(kidsOf(await part(ui, 'l2e-w1'))[0]))).toBe(DOCK - 6)
  await ui.unmount()
})

test('stop all from a demo agent\'s row never calls TaskStop', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await command($, 'skyggn-demo', 'workflow')
  const ui = await $.ui.mount(paneAt(80))
  await ui.press({ key: 'ro-demo-run-audit' })
  await ui.press({ key: 'ao-demo-wf-4' })
  await ui.press({ key: 'aa-demo-wf-4' })
  await ui.press({ key: 'ay-demo-wf-4' })
  expect(world.tools).toEqual([])
  expect(world.stops).toEqual([])
  expect(world.toasts).toEqual(['DEMO: nothing was sent. Would have called TaskStop with task_id demo-task-audit'])
  expect(await ui.find({ type: 'Text', text: 'DEMO · nothing sent · stop all nightly…' })).toBeDefined()
  // The run is over, so its agents no longer offer its stop.
  expect(laid(await part(ui, 'l2e-demo-wf-4'))).toBe('      in ⟁ nightly-audit')
  await ui.unmount()
})

// ---------- the legend ----------

// The legend's rows: everything drawn after the foot, each as the terminal lays it out.
async function legendOf(ui: any): Promise<string[]> {
  const lines = await linesOf(ui)
  return lines.slice(lines.findIndex(el => keyOf(el) === 'foot') + 1).map(laid)
}

// What the legend says, a mark at a time: a row that several marks share gives each of them.
async function legendEntries(ui: any): Promise<string[]> {
  const lines = await linesOf(ui)
  return lines.slice(lines.findIndex(el => keyOf(el) === 'foot') + 1).flatMap(el => (el.type === 'Box' ? kidsOf(el).map(laid) : [laid(el)]))
}

// The marks, a row at a time: the three ends said in one word share theirs. Then what a row's
// bare figures are: a workflow's count, and tokens with time.
const SHARED_ROW = '✓ done  ✕ failed  ■ stopped'
const MARK_LINES = [
  '● running', '◌ quiet: running, silent for a while', SHARED_ROW, '□ ended, outcome unknown', '⟁ a workflow', '└ started by the agent it sits under',
  '2/4 ✕1  2 of 4 ended, 1 failed', '140k 7m  tokens, time',
]
// The bars' key: a sample of each color a bar takes, then its word; `model` after two models' colors.
const BARS_LINE = '▁▄█ tokens ▄▄ model ▄ quiet ▄ failed ▄ ended'
// While the line of bars ends with `max`, the legend says what it is beside the bars' line, in the
// same row where both fit, as in 78 columns.
const TOP_LINE = 'max 140k  tallest bar\'s tokens'
const BARS_TOP = `${BARS_LINE}  ${TOP_LINE}`

test('the terminal\'s legend has no hologram line: the marks, the figures, then its bars', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(paneAt(DOCK))
  expect(await legendOf(ui)).toEqual([])
  await ui.press({ key: 'legend-toggle' })
  const legend = await legendOf(ui)
  expect(legend).toEqual([...MARK_LINES, BARS_TOP])
  expect(legend.filter(line => /hologram|bracket|floor|rings|sparks|chips|pillar|arcs/i.test(line))).toEqual([])
  // Every line of it fits the dock: the bars' row breaks before what `max` is, and the key itself
  // between its two pieces, each kept whole.
  for (const line of legend.slice(0, -1)) expect(cells(line) <= DOCK, line).toBe(true)
  expect(wrapped(await part(ui, 'leg-bars'), DOCK)).toEqual([BARS_LINE, TOP_LINE])
  expect(wrapped(await part(ui, 'leg-key'), DOCK)).toEqual(['▁▄█ tokens ▄▄ model', '▄ quiet ▄ failed ▄ ended'])
  // Each piece is kept whole where a narrower pane wraps the key: a row that neither wraps nor shrinks.
  for (const i of [0, 1]) {
    const piece = await part(ui, `leg-key-${i}`)
    expect(piece?.props, `leg-key-${i}`).toMatchObject({ flexDirection: 'row', flexShrink: 0 })
    expect(piece?.props?.flexWrap, `leg-key-${i}`).toBeUndefined()
  }
  // Each sample is in the color a bar takes for its word: two models' colors, quiet's, failed's, and dim.
  const colorOf = (kid: Drawn) => (kid.props?.dimColor ? 'dim' : String(kid.props?.color))
  const [, model] = kidsOf(await part(ui, 'leg-key-0'))
  expect(kidsOf(model!).map(colorOf)).toEqual(['#c792ff', '#5ef2ff'])
  expect(kidsOf(await part(ui, 'leg-key-1')).filter(kid => laid(kid) === '▄').map(colorOf)).toEqual(['#ffd36e', RED, 'dim'])
  // Nine rows for eleven things said: three marks share one, each still in its own state's color.
  expect(legend).toHaveLength(9)
  const shared = await part(ui, 'leg-done-failed-stopped')
  expect(shared).toMatchObject({ type: 'Box', props: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 2 } })
  expect(kidsOf(shared).map(kid => `${laid(kid)} ${String(kid.props?.color)}`)).toEqual(['✓ done #7dffb2', `✕ failed ${RED}`, '■ stopped #9fb3c8'])
  expect(wrapped(shared, DOCK)).toEqual([SHARED_ROW])
  // The figures it explains are a row's own: the workflow's count, then its tokens and its time.
  const row = laid(await part(ui, 'r-demo-run-audit'))
  expect(row).toMatch(/ 2\/4 ✕1 140k {2}7m$/)
  await ui.unmount()
})

test('a child is started by the agent it sits under, which need not be the row above', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'lead')
  for (const id of ['first', 'second']) await spawn($, id, { parentAgentId: 'lead' })
  const ui = await $.ui.mount(paneAt(DOCK))
  // The second child's row above is its sibling. Both sit under the agent that started them.
  expect((await keysOf(ui)).filter(key => key.startsWith('ao-'))).toEqual(['ao-lead', 'ao-first', 'ao-second'])
  for (const id of ['first', 'second']) expect((await ui.find({ key: `ao-${id}` }))?.props?.label).toBe(`└ ▸ ${id}`)
  await ui.press({ key: 'legend-toggle' })
  expect(await legendOf(ui)).toContain('└ started by the agent it sits under')
  expect((await legendOf(ui)).filter(line => /row above/.test(line))).toEqual([])
  await ui.unmount()
})

test('Desktop\'s legend keeps the hologram\'s lines, after the same marks', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(paneAt(80, 'desktop'))
  await ui.press({ key: 'legend-toggle' })
  const legend = await legendOf(ui)
  expect(legend.slice(0, MARK_LINES.length)).toEqual(MARK_LINES)
  // Six short lines on what the hologram shows: what moves is the floor while an agent is at work, what
  // a dashed line is, who is named, and what +N stands for.
  expect(legend.slice(MARK_LINES.length)).toEqual([
    'Height is tokens, color is model, red is a failure, and hollow is finished.',
    'In the hologram: further back means spawned by the agent in front, and arcs join them.',
    'A bracket on the floor is a workflow. Chips along the bottom are background tasks.',
    'The floor flows and rings spread while an agent is at work. Still means none is.',
    'Dashed lines: a front-row pillar that reaches one has used that many tokens.',
    'Failed and quiet agents are named where there is room. +N stands for what is left out.',
  ])
  expect(legend.filter(line => line.startsWith('▁'))).toEqual([])
  await ui.unmount()
})

test('what the legend says of the hologram is true of the one drawn above it', { options: { quietMinutes: 1 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  // More than the floor holds: a failure, one that will fall quiet, and enough finished ones to be left out.
  await spawn($, 'bad')
  await end($, 'bad', 'error')
  await spawn($, 'slow')
  for (let i = 0; i < 30; i++) {
    await spawn($, `tidy-${i}`)
    await end($, `tidy-${i}`, 'answer')
  }
  await clock.advance(61 * SECOND)
  const ui = await $.ui.mount(paneAt(80, 'desktop'))
  const layersOf = () => paneLayers(ui, { layered: true })
  // Each name plate's tip, in the hover layer, starts with the agent's name.
  const named = (hover = '') => [...hover.matchAll(/<g class="name-tip"><title>([^<]*?) · [^<]*<\/title>/g)].map(m => m[1])
  const flows = (floor = '') => floor.includes('class="grid flow"') && floor.includes('class="ring ring-0"')

  // Nothing is at work, and nothing moves. The failed and the quiet one are named, and +N counts the rest.
  const still = await layersOf()
  expect(MOTION.test(still.joined)).toBe(false)
  expect(named(still.hover)).toEqual(['bad', 'slow'])
  expect(/<g class="more">[^]*?>\+9<\/text>/.test(still.picture)).toBe(true)
  // The dashed lines stand in the picture.
  expect(/<g class="levels">[^]*?stroke-dasharray="3 3"/.test(still.picture)).toBe(true)

  // An agent at work: the floor flows and its rings spread.
  await step($, 'slow')
  const moving = await layersOf()
  expect(flows(moving.floor)).toBe(true)
  expect(named(moving.hover)).toEqual(['bad'])
  await ui.unmount()
})

// Four minutes of ticks, to let one agent fall quiet: too many for a busy machine in a test's usual five seconds.
test('the legend explains every mark a row can carry', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  // Each state an agent and a task can show, a workflow, and an agent that started another.
  for (const id of ['live', 'quiet', 'ok', 'bad', 'halted']) await spawn($, id)
  await spawn($, 'child', { parentAgentId: 'live' })
  await spawn($, 'w1', inRun('wf_1', 1))
  await end($, 'ok', 'answer')
  await end($, 'bad', 'error')
  await end($, 'halted', 'aborted')
  await shell($, 'lost-job')
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [] })
  await clock.advance(4 * 60 * SECOND)
  await step($, 'live')
  await step($, 'child')
  await step($, 'w1')

  const ui = await $.ui.mount(paneAt(80))
  await ui.press({ key: 'done-toggle' })
  await ui.press({ key: 'tasks-done-toggle' })
  await ui.press({ key: 'legend-toggle' })
  const lines = await linesOf(ui)
  const rows = lines.filter(el => /^(a|r|t)-/.test(keyOf(el)))
  // Its state mark, and whatever stands with its name that is neither plain text nor the caret
  // that folds it. The names here are plain, so what is left is a mark.
  const marks = new Set<string>()
  for (const row of rows) {
    const [mark, name] = kidsOf(row)
    marks.add(laid(mark))
    for (const sign of [...laid(name)].filter(ch => !/[\x20-\x7e▸▾…]/.test(ch))) marks.add(sign)
  }
  expect([...marks].sort()).toEqual(['■', '□', '●', '◌', '└', '⟁', '✓', '✕'].sort())
  // Each mark is explained once, at the start of what the legend says of it.
  const legend = await legendEntries(ui)
  for (const mark of marks) expect(legend.filter(entry => entry.startsWith(`${mark} `)), mark).toHaveLength(1)
  await ui.unmount()
})

test('the legend\'s toggle is drawn only when there is something on screen to explain', async ($, on) => {
  engine(on)
  await start($)
  const ui = await $.ui.mount(paneAt(DOCK))
  // No agent and no task: no mark to explain, so the foot is the version and the demo's menu.
  expect(await ui.find({ key: 'legend-toggle' })).toBeUndefined()
  expect(wrapped(await part(ui, 'foot'), DOCK)).toEqual([`skyggn ${VERSION}  demo: off ▾`])

  // A task alone brings it, and so does an agent.
  await shell($, 'job')
  // In the terminal it is a real button, in its brackets, and not dim.
  expect(await ui.find({ key: 'legend-toggle' })).toMatchObject({ props: { label: 'what do these mean?' } })
  expect([(await ui.find({ key: 'legend-toggle' }))?.props?.plain, (await ui.find({ key: 'legend-toggle' }))?.props?.dimColor]).toEqual([undefined, undefined])
  await notify($, 'job', 'completed')
  await ui.press({ key: 'legend-toggle' })
  expect((await legendOf(ui)).length > 0).toBe(true)

  // Cleared away, the toggle goes, and an open legend goes with it: it would explain nothing.
  await ui.press({ key: 'tasks-clear' })
  expect(await ui.find({ key: 'legend-toggle' })).toBeUndefined()
  expect(await legendOf(ui)).toEqual([])
  expect(keyOf((await linesOf(ui)).at(-1))).toBe('foot')

  // It comes back as it was left, open, with the next agent.
  await spawn($, 'a1')
  expect((await ui.find({ key: 'legend-toggle' }))?.props?.label).toBe('hide legend')
  await ui.unmount()
})

// ---------- the legend, short of room ----------

// The terminal shows as many rows of the pane as it has room for, and says how many in
// `scroll.bodyRows`. Under 110 columns the pane is seated above the prompt, in a box a third
// of the terminal's rows tall: twelve at 44 rows, six at 24. It shows the tree's first rows,
// draws no mark that there are more, and does not move to follow a press. The kit has no box,
// so these count what is drawn against the room. Alone with a demo's banner, the bars and the
// foot, the legend's nine rows take all twelve.
const ROOM = 12
const LEGEND_LINES = [...MARK_LINES, BARS_TOP]
const seated = (placement: 'inline' | 'dock', bodyRows: number, bodyColumns = 78, surface: 'terminal' | 'desktop' = 'terminal') =>
  ({ plugin: 'skyggn', component: 'Pane', requestId: 'skyggn', surface, props: { ...BODY, bodyColumns, title: 'skyggn', placement, scroll: { offset: 0, bodyRows } } }) as const

// A line as its key, or as its words when it is one of the legend's.
const named = (el: Drawn): string => (/^(|leg-.*)$/.test(keyOf(el)) ? laid(el) : keyOf(el))
const ALONE = ['demo-banner', 'skyline', ...LEGEND_LINES, 'foot']

test('seated above the prompt, an open legend takes the list\'s place, and nothing it adds is under the box', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(seated('inline', ROOM))
  // As it opens, the mixed demo fills the box, and its last row is the foot with the toggle.
  const shut = await ui.drawn()
  expect(await linesOf(ui)).toHaveLength(ROOM)
  expect(keyOf((await linesOf(ui)).at(-1))).toBe('foot')
  expect((await rowsOf(ui)).length > 0).toBe(true)

  // Pressed, the legend stands between the picture and the foot: the banner, the bars, its nine
  // rows and the toggle that hides it, in the rows the box has. Each is one row at this width,
  // so the last of them, the way back, is the last row in the box.
  await ui.press({ key: 'legend-toggle' })
  const open = await linesOf(ui)
  expect(open.map(named)).toEqual(ALONE)
  expect(open).toHaveLength(ROOM)
  for (const line of open) expect(wrapped(line, 78), named(line)).toHaveLength(1)
  expect(wrapped(await part(ui, 'foot'), 78)).toEqual([`[ hide legend ]  skyggn ${VERSION}  [ tour ]  demo: everything ▾  [ next demo ]`])
  // The list would only be under the box, so none of it is drawn: no menu, no row, no fold.
  expect(await menusOf(ui)).toEqual([])
  expect(await rowsOf(ui)).toEqual([])
  expect(await part(ui, 'done-group')).toBeUndefined()

  // Hidden, the pane is as it was.
  await ui.press({ key: 'legend-toggle' })
  expect(stable(await ui.drawn())).toEqual(stable(shut))
  await ui.unmount()
})

// Real agents have no banner above the picture, so the legend alone is a row shorter: the bars,
// its nine rows and the foot. A terminal of 39 rows gives the box eleven.
test('with real agents the legend alone takes eleven rows, the way back the last of them', async ($, on) => {
  engine(on)
  await start($)
  for (let i = 1; i <= 12; i++) await spawn($, `agent-${i}`)
  const ui = await $.ui.mount(seated('inline', 11))
  expect((await linesOf(ui)).length > 11).toBe(true)
  await ui.press({ key: 'legend-toggle' })
  const open = await linesOf(ui)
  expect(open.map(named)).toEqual(['skyline', ...LEGEND_LINES, 'foot'])
  expect(open).toHaveLength(11)
  for (const line of open) expect(wrapped(line, 78), named(line)).toHaveLength(1)
  expect(laid(open.at(-1))).toBe(`[ hide legend ]  skyggn ${VERSION}  [ tour ]  demo: off ▾`)
  await ui.unmount()
})

test('a legend alone leaves the tasks out too, and a docked list longer than the dock gives way as well', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'background')
  const inline = await $.ui.mount(seated('inline', ROOM))
  await inline.press({ key: 'legend-toggle' })
  expect((await linesOf(inline)).map(named)).toEqual(ALONE)
  expect(await inline.find({ key: 'tasks-head' })).toBeUndefined()
  await inline.unmount()

  // A 24-row terminal's dock has 18 rows, and the crowd is longer than that.
  await command($, 'skyggn-demo', 'crowd')
  const dock = await $.ui.mount(seated('dock', 18, DOCK))
  expect((await linesOf(dock)).length > 18).toBe(true)
  await dock.press({ key: 'legend-toggle' })
  // The crowd's bars fill the dock's line, which then has no `max`, nor the legend a word of it.
  expect((await linesOf(dock)).map(named)).toEqual(['demo-banner', 'skyline', ...MARK_LINES, BARS_LINE, 'foot'])
  await dock.unmount()
})

// Under its first row a demo's banner says what the demo hides, and what each press on a fake
// agent would have done. With those lines the legend alone would end under the box, its toggle
// out of reach: so while it stands alone the banner keeps to its first row.
const HIDDEN = '1 real agent running, hidden while the demo is on'
const PRESSED = 'DEMO · nothing sent · transcript demo-plan'

test('alone above the prompt, the legend leaves out the banner\'s line about hidden real agents, which is back once it is hidden', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'real-one')
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(seated('inline', ROOM))
  const shut = await ui.drawn()
  expect((await linesOf(ui)).slice(0, 3).map(named)).toEqual(['demo-banner', HIDDEN, 'skyline'])

  // Twelve lines of one row each: the toggle that hides the legend is the box's last row.
  await ui.press({ key: 'legend-toggle' })
  const open = await linesOf(ui)
  expect(open.map(named)).toEqual(ALONE)
  expect(open).toHaveLength(ROOM)
  for (const line of open) expect(wrapped(line, 78), named(line)).toHaveLength(1)
  expect(laid(open.at(-1))).toMatch(/^\[ hide legend \] {2}skyggn /)
  expect(await textsOf(ui)).not.toContain(HIDDEN)

  // Hidden, the pane is as it was, the line included.
  await ui.press({ key: 'legend-toggle' })
  expect(stable(await ui.drawn())).toEqual(stable(shut))
  expect(await textsOf(ui)).toContain(HIDDEN)
  await ui.unmount()
})

test('alone above the prompt, the legend leaves out what a press on a fake agent would have done, which is back once it is hidden', async ($, on) => {
  engine(on)
  await start($)
  // One real agent under the demo as well: with both kinds of line the pane ran to fourteen rows.
  await spawn($, 'real-one')
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(seated('inline', ROOM))
  await ui.press({ key: 'ao-demo-plan' })
  await ui.press({ key: 'av-demo-plan' })
  expect((await linesOf(ui)).slice(0, 4).map(named)).toEqual(['demo-banner', HIDDEN, PRESSED, 'skyline'])

  await ui.press({ key: 'legend-toggle' })
  const open = await linesOf(ui)
  expect(open.map(named)).toEqual(ALONE)
  expect(open).toHaveLength(ROOM)
  expect(keyOf(open.at(-1))).toBe('foot')
  expect((await ui.find({ key: 'legend-toggle' }))?.props?.label).toBe('hide legend')
  expect((await textsOf(ui)).filter(text => text === HIDDEN || text === PRESSED)).toEqual([])

  await ui.press({ key: 'legend-toggle' })
  expect((await textsOf(ui)).filter(text => text === HIDDEN || text === PRESSED)).toEqual([HIDDEN, PRESSED])
  await ui.unmount()
})

// The tour's card stands above the pane, three rows more. With it the legend alone is longer
// than a box of twelve, and stays so: the card is never what gives way, and nor does the banner.
test('under the tour the card stays above a legend that stands alone, and so does the whole banner', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'real-one')
  await command($, 'skyggn-walkthrough')
  const ui = await $.ui.mount(seated('inline', ROOM))
  expect(await textsOf(ui)).toContain(HIDDEN)
  await ui.press({ key: 'legend-toggle' })
  const [card, pane, ...more] = await linesOf(ui)
  expect(more).toEqual([])
  expect(keyOf(card)).toBe('walk')
  expect(laid(kidsOf(card)[0])).toBe('1 of 6 · The band')
  expect(kidsOf(pane).map(named)).toEqual(['demo-banner', HIDDEN, ...ALONE.slice(1)])
  await ui.unmount()
})

test('with room for it under the foot, the legend opens there and the list stays, wherever the pane is seated', async ($, on) => {
  engine(on)
  await start($)
  // One agent: the banner, the bars, its row and the foot.
  await command($, 'skyggn-demo', 'silent')
  const under = ['demo-banner', 'skyline', 'a-demo-silent', 'foot', ...LEGEND_LINES]
  // Thirteen lines, and a row more in case the foot wraps: fourteen rows hold it, thirteen do not.
  const first = await $.ui.mount(seated('inline', 14))
  await first.press({ key: 'legend-toggle' })
  await first.unmount()
  for (const placement of ['inline', 'dock'] as const) {
    const roomy = await $.ui.mount(seated(placement, 14))
    expect((await linesOf(roomy)).map(named), placement).toEqual(under)
    await roomy.unmount()
    const tight = await $.ui.mount(seated(placement, 13))
    expect((await linesOf(tight)).map(named), placement).toEqual(ALONE)
    await tight.unmount()
  }

  // No one has seen how Desktop seats or scrolls a pane, so its drawing stays as it was: the
  // list, the foot, then the legend, whatever room it reports.
  const desktop = await $.ui.mount(seated('inline', 6, 78, 'desktop'))
  expect((await legendOf(desktop)).slice(0, MARK_LINES.length)).toEqual(MARK_LINES)
  expect(await rowsOf(desktop)).toEqual(['demo-silent'])
  await desktop.unmount()
})

test('a press that asks for a failure folds an open legend away, so the legend never hides it', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'failed')
  const ui = await $.ui.mount(seated('inline', ROOM))
  await ui.press({ key: 'legend-toggle' })
  expect(await rowsOf(ui)).toEqual([])

  // /skyggn, as the band's button, goes to the failure: its row is drawn, and open.
  await command($, 'skyggn')
  expect((await ui.find({ key: 'legend-toggle' }))?.props?.label).toBe('what do these mean?')
  expect(await rowsOf(ui)).toContain('demo-tests')
  expect(await ui.find({ type: 'Text', text: /general-purpose · background · 6 steps · failed/ })).toBeDefined()

  // With nothing left to go to, the same press leaves an open legend alone.
  await ui.press({ key: 'legend-toggle' })
  await command($, 'skyggn')
  expect((await ui.find({ key: 'legend-toggle' }))?.props?.label).toBe('hide legend')
  expect((await linesOf(ui)).map(named)).toEqual(ALONE)
  await ui.unmount()
})

// ---------- a press keeps its place ----------

// Where an element stands in a drawing, as a surface that matches a redraw to what it drew sees
// it: at each level its type and its key, or its place among its siblings where it has none.
function placeOf(node: unknown, key: string, at = '', index = 0): string | undefined {
  if (!node || typeof node !== 'object') return undefined
  const el = node as Drawn
  const here = `${at}/${el.type}:${el.props?.key === undefined ? `#${index}` : String(el.props.key)}`
  if (el.props?.key === key) return here
  let i = 0
  for (const kid of el.children ?? []) {
    const hit = placeOf(kid, key, here, i++)
    if (hit !== undefined) return hit
  }
  return undefined
}

test('a press that opens or folds a row leaves the button pressed where it was, under the same key, on every surface', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  // A pressed button keeps the focus on Desktop. Drawn again anywhere else, or under another key,
  // it would be a new element, and the focus would be left on nothing.
  for (const surface of ['desktop', 'terminal'] as const) {
    await start($, surface)
    for (const scenario of ['mixed', 'nested', 'failed']) {
      await command($, 'skyggn-demo', scenario)
      const pane = await $.ui.mount(paneAt(98, surface))
      const drawnKeys = readTree(await pane.drawn()).keys
      // Each row's own press, the finished group's, the legend's, and on Desktop each press under a pillar.
      const presses = drawnKeys.filter(k => /^(ao|ro|hp)-/.test(k) || k === 'done-toggle' || k === 'legend-toggle')
      expect(presses.length > 3, `${surface} ${scenario}`).toBe(true)
      expect(presses.some(k => k.startsWith('hp-')), `${surface} ${scenario}`).toBe(surface === 'desktop')
      for (const key of presses) {
        const before = placeOf(await pane.drawn(), key)
        await pane.press({ key })
        const opened = placeOf(await pane.drawn(), key)
        // Opened, a row shows its last call, which folds and unfolds in the same way.
        const id = key.slice(3)
        const deep = key.startsWith('ao-') && (await pane.find({ key: `ad-${id}` })) ? `ad-${id}` : ''
        const deepBefore = deep ? placeOf(await pane.drawn(), deep) : ''
        if (deep) await pane.press({ key: deep })
        const deepAfter = deep ? placeOf(await pane.drawn(), deep) : ''
        if (deep) await pane.press({ key: deep })
        await pane.press({ key })
        const folded = placeOf(await pane.drawn(), key)
        const where = `${surface} ${scenario} ${key}`
        expect(before, where).toBeDefined()
        expect([opened, folded], where).toEqual([before, before])
        expect(deepAfter, `${where} ${deep}`).toBe(deepBefore)
      }
      await pane.unmount()
    }
  }
})
