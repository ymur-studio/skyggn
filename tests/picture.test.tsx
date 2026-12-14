// How big the pane draws the hologram, its scale, and the small picture above the band's row: who
// stands in it and in what order, its colors, that nothing in it moves, when it is drawn and when
// it is not.
import { expect, test } from 'claude-code/testing'

import { FLOOR_ALT, groupOf, HOLOGRAM_ALT, hologramHeight, hologramLayers, hologramRail, HOVER_ALT, levelsOf, levelWord, lookOf, measureOf, PICTURE_BUILT_IN, RAIL_FIT, railLine, stripHeight, stripRail } from '../mod/hooks/register'
import { readTree } from '../mod/hooks/scenarios'
import { bandOn, command, engine, keyed, paneOn, stable, start } from './harness'
import { paneLayers } from './picture-layers'

const MINUTE = 60 * 1000
const SVG_LIMIT = 131072
const ON = { options: { bandPicture: true } }

const spawn = ($: any, description: string) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false,
  })

async function step($: any, agentId: string) {
  for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index: 0, model: 'claude-sonnet-5-5', messageCount: 3, agentId })) void _
}

const paneAt = (bodyColumns: number, surface: 'terminal' | 'desktop' = 'desktop') => {
  const seat = paneOn(surface)
  return { ...seat, props: { ...seat.props, bodyColumns } }
}

const pictureOf = async (band: any) => (await band.find({ type: 'Svg' }))?.props as { source: string; alt: string; isInteractive?: boolean; width?: number; height?: number } | undefined

// The pane's hologram as one source, however many Svgs draw it.
const hologramOf = async (pane: any) => (await paneLayers(pane)).joined

// Every Svg that draws the pane's hologram, in the order drawn.
const hologramSvgs = async (pane: any) => (((await pane.findAll({ type: 'Svg' })) ?? []) as { props?: Record<string, any> }[]).filter(svg => [FLOOR_ALT, HOLOGRAM_ALT, HOVER_ALT].includes(svg.props?.alt))

// Anything that moves by itself: a CSS animation (CSS reads its words in any case), SMIL (an
// `<animate…>` or a `<set>`), or a class named for motion.
const MOTION = /@keyframes|animation|<animate|<set\b|class="[^"]*\b(flow|ring|spark|pulse|ripple)\b/i

type Bar = { x: number; y: number; w: number; h: number; fill: string; fade: string; fillOpacity: string; glows: boolean; dashed: boolean; mark?: { x: number; y: number } }

// Each bar of the strip, in the order drawn: where it stands, its fill, fade and outline, and its failure's mark.
function bars(svg: string): Bar[] {
  return [...svg.matchAll(/<g class="bar" opacity="([\d.]+)"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="([^"]+)" fill-opacity="([\d.]+)"([^>]*)\/>(?:<g class="fail-mark" transform="translate\(([\d.]+) ([\d.]+)\) scale\(0\.7\)">)?/g)].map(m => ({
    fade: m[1] ?? '', x: Number(m[2]), y: Number(m[3]), w: Number(m[4]), h: Number(m[5]), fill: m[6] ?? '', fillOpacity: m[7] ?? '',
    glows: (m[8] ?? '').includes('filter="url(#glow)"'), dashed: (m[8] ?? '').includes('stroke-dasharray'),
    mark: m[9] === undefined ? undefined : { x: Number(m[9]), y: Number(m[10]) },
  }))
}

// The count of the agents a picture leaves out, as it reads.
const countOf = (svg: string) => /<g class="more">[^]*?<text [^>]*>(\+\d+)<\/text><\/g>/.exec(svg)?.[1]

type Pillar = { tip: string; state: string; color: string; from: number; to: number; mid: number; top: number }

// Each pillar of the hologram, by its place on the floor, not the order it is drawn in: what
// hovering its column says and the state it ends with, the color of its front, its column's
// span, its front's middle, and its front's top.
function pillars(svg: string): Pillar[] {
  const bodies = [...svg.matchAll(/<g class="body depth-\d">\n<g opacity="[\d.]+">\n[^]*?<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="[\d.]+" fill="(#[0-9a-f]{6})"/g)]
  const columns = [...svg.matchAll(/<g class="pillar depth-\d" id="pillar-(\d+)"><title>([^<]*)<\/title>\n<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)]
  if (bodies.length !== columns.length) return []
  return columns
    .map((m, k) => {
      const body = bodies[k] ?? []
      const tip = m[2] ?? ''
      const state = tip.replace(/ · spawned by [^]*$/, '').split(' · ').at(-1) ?? ''
      return { at: Number(m[1]), tip, state, color: body[4] ?? '', from: Number(m[3]), to: Number(m[3]) + Number(m[4]), mid: Number(body[1]) + Number(body[3]) / 2, top: Number(body[2]) }
    })
    .sort((a, b) => a.at - b.at)
    .map(({ at: _, ...p }) => p)
}

// The first key met going down a tree level by level: the outermost Box the mod named. The
// surface's own wrapping, which differs between builds, carries none.
function outermostKey(tree: unknown): string | undefined {
  let level = [tree]
  while (level.length) {
    const keyed = level.find(n => (n as { props?: { key?: string } })?.props?.key)
    if (keyed) return (keyed as { props: { key: string } }).props.key
    level = level.flatMap(n => ((n as { children?: unknown[] })?.children ?? []).filter(c => typeof c === 'object'))
  }
  return undefined
}

// ---------- the hologram's size in the pane ----------

test('the hologram is as tall as the pane\'s width keeps it in shape, never under its own height nor over 720', () => {
  // Narrow panes keep the drawing's own 210.
  expect([0, 30, 39, 50, 63].map(hologramHeight)).toEqual([210, 210, 210, 210, 210])
  // Ordinary ones: 7.3 px a column, at the drawing's 460 by 210.
  expect([64, 80, 102, 150].map(hologramHeight)).toEqual([213, 267, 340, 500])
  // Very wide ones stop at 720.
  expect([216, 217, 235, 400, 4000].map(hologramHeight)).toEqual([720, 720, 720, 720, 720])
  // A width that is no number is the narrowest.
  expect(hologramHeight(Number.NaN)).toBe(210)
})

test('on Desktop the pane\'s hologram fills its width at the height its width gives, and grows as the pane does', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneAt(102))
  // Every Svg of the hologram at one size, and the one drawn last, on top, answers the pointer.
  const props = async () => {
    const svgs = await hologramSvgs(pane)
    return { sizes: [...new Set(svgs.map(svg => `${svg.props?.width} ${svg.props?.height}`))], isInteractive: svgs.at(-1)?.props?.isInteractive, source: await hologramOf(pane) }
  }
  const ordinary = await props()
  expect([ordinary.sizes, ordinary.isInteractive]).toEqual([['4000 340'], true])
  await pane.redraw(paneAt(50).props)
  const small = await props()
  expect(small.sizes).toEqual(['4000 210'])
  await pane.redraw(paneAt(235).props)
  const wide = await props()
  expect(wide.sizes).toEqual(['4000 720'])
  // The markup stays the drawing's own, whatever the size: the hover readouts and tips with it.
  expect(small.source).toBe(ordinary.source)
  expect(wide.source).toBe(ordinary.source)
  expect(wide.source).toMatch(/^<svg [^>]*viewBox="0 0 460 210" width="460" height="210">/)
  expect(wide.source).toContain('.pillar:hover .readout{display:inline}')
  expect(wide.source).toContain('<title>DEMO · Run test suite · ')
  await pane.unmount()
})

test('the hologram draws nothing outside its frame, so a pane of another shape shows only margins', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (const scenario of ['mixed', 'crowd', 'background']) {
    await command($, 'skyggn-demo', scenario)
    const pane = await $.ui.mount(paneAt(235))
    const { floor, picture, hover, joined } = await paneLayers(pane)
    // Each Svg drawn, and the whole as one.
    for (const source of [floor, picture, hover, joined].filter((s): s is string => s !== undefined)) {
      expect(source, scenario).toContain('<clipPath id="frame"><rect width="460" height="210" rx="10"/></clipPath>')
      // All that is drawn sits in the one clipped group: it opens as the defs close, and closes last.
      const body = source.slice(source.indexOf('</defs>') + '</defs>'.length).trim()
      expect(body.startsWith('<g clip-path="url(#frame)">'), scenario).toBe(true)
      expect(body.endsWith('</g>\n</svg>'), scenario).toBe(true)
      let depth = 0
      for (const m of body.slice(0, -'</g>\n</svg>'.length).matchAll(/<g[\s>]|<\/g>/g)) {
        depth += m[0] === '</g>' ? -1 : 1
        expect(depth > 0, scenario).toBe(true)
      }
    }
    await pane.unmount()
  }
})

test('every surface but the terminal sizes the hologram so', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
    const pane = await $.ui.mount({ ...paneAt(150), surface })
    const svgs = await hologramSvgs(pane)
    expect(svgs.length > 0, surface).toBe(true)
    for (const svg of svgs) expect([svg.props?.width, svg.props?.height], surface).toEqual([4000, 500])
    await pane.unmount()
  }
})

test('the terminal\'s pane is untouched: its skyline, and nothing sized', async ($, on) => {
  engine(on)
  await start($, 'terminal')
  await command($, 'skyggn-demo', 'mixed')
  for (const cols of [50, 102, 235]) {
    const pane = await $.ui.mount(paneAt(cols, 'terminal'))
    expect(await pane.find({ type: 'Svg' })).toBeUndefined()
    expect(await pane.find({ key: 'skyline' })).toBeDefined()
    expect(JSON.stringify(await pane.drawn())).not.toMatch(/"(width|height)":(4000|[2-7]\d\d)\b/)
    await pane.unmount()
  }
})

// ---------- the picture above the band's row ----------

test('the band draws no picture unless the setting is on', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const band = await $.ui.mount(bandOn('desktop'))
  expect(await band.find({ key: 'skyggn-band' })).toBeDefined()
  expect(await pictureOf(band)).toBeUndefined()
  await band.unmount()
})

test('on, the picture stands above the band\'s row, which is as it was, open button and all', ON, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const band = await $.ui.mount(bandOn('desktop'))
  const picture = await pictureOf(band)
  // As wide as the band, at the height its width gives: a frame no taller than the drawing.
  expect(picture && { width: picture.width, height: picture.height }).toEqual({ width: 4000, height: 63 })
  expect(picture?.source).toMatch(/^<svg [^>]*viewBox="0 0 460 40" width="460" height="40">/)
  expect(picture?.alt.length).toBeGreaterThan(0)
  // The picture first, then the row, which holds the open button. The picture holds nothing to press.
  const drawn = JSON.stringify(stable(await band.drawn()))
  expect(drawn.indexOf('"type":"Svg"')).toBeLessThan(drawn.indexOf('"key":"skyggn-band"'))
  expect(JSON.stringify(keyed(stable(await band.drawn()), 'skyggn-band'))).not.toContain('"type":"Svg"')
  expect(keyed(await band.drawn(), 'skyggn-open')).toBeDefined()
  expect(Object.keys(picture ?? {}).filter(k => /press|select|submit|change|input/i.test(k))).toEqual([])
  await band.unmount()
})

test('the row under the picture is the row drawn with the picture off', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const band = await $.ui.mount(bandOn('desktop'))
  const off = JSON.stringify(keyed(stable(await band.drawn()), 'skyggn-band'))
  await band.unmount()
  // A step's options turn the picture on for the demo it loads, as the walkthrough does.
  await command($, 'skyggn-walkthrough', 'all')
  const pane = await $.ui.mount(paneOn('desktop'))
  while (!(await pane.find({ type: 'Text', text: /Band: the picture$/ }))) await pane.press({ key: 'w-skip' })
  await pane.press({ key: 'w-run' })
  const shown = await $.ui.mount(bandOn('desktop'))
  expect(await pictureOf(shown)).toBeDefined()
  expect(JSON.stringify(keyed(stable(await shown.drawn()), 'skyggn-band'))).toBe(off)
  await shown.unmount()
  await pane.unmount()
})

test('the terminal never draws the picture, and its row is the same with the setting on', ON, async ($, on) => {
  engine(on)
  await start($, 'terminal')
  await command($, 'skyggn-demo', 'mixed')
  const band = await $.ui.mount(bandOn('terminal'))
  expect(await pictureOf(band)).toBeUndefined()
  expect(await band.find({ key: 'skyggn-picture-box' })).toBeUndefined()
  const drawn = stable(await band.drawn())
  expect(JSON.stringify(drawn)).not.toContain('Svg')
  // The kit draws a terminal's Svg as a bare Box, so what tells is the band's shape: its row is
  // the outermost thing it keys, with nothing of its own wrapped around it to hold a picture.
  expect(await band.find({ key: 'skyggn-pictured' })).toBeUndefined()
  expect(outermostKey(drawn)).toBe('skyggn-band')
  await band.unmount()
})

test('the terminal\'s band with the picture asked for is the band without it', async ($, on) => {
  engine(on)
  let picture = false
  const card = {
    id: 'demo-a', label: 'Kept', type: 'general-purpose', model: 'claude-haiku-4-5', runId: '', parentId: '', background: true, spawned: true, status: 'running',
    startedAt: 1, endedAt: 0, lastSeenAt: 1, steps: 1, tools: 0, toolCounts: {}, busy: 0, input: 10, output: 1, cacheRead: 0, cacheWrite: 0, context: 0, lastTool: '', trace: [],
  }
  const view = { cards: { 'demo-a': card }, runs: {}, tasks: {}, open: [], deep: [], stateFilter: 'all', modelFilter: 'all', sortBy: 'started', confirming: '', composing: '', seenAt: 0 }
  on('state.get', { plugin: 'skyggn', key: 'demo' }, () => ({ value: { value: { shape: 'demo-1', value: { scenario: 'mixed', frozenAt: 1, quietMs: MINUTE, hideMs: MINUTE, picture, view, log: [] } }, version: 1 } }))
  await start($, 'terminal')
  const band = await $.ui.mount(bandOn('terminal'))
  const off = JSON.stringify(stable(await band.drawn()))
  expect(off).toContain('skyggn-band')
  picture = true
  await band.redraw(bandOn('terminal').props)
  expect(JSON.stringify(stable(await band.drawn()))).toBe(off)
  // The same demo on Desktop does draw it, so the switch above was seen.
  await band.redraw({ ...bandOn('desktop').props })
  await band.unmount()
  const desktop = await $.ui.mount(bandOn('desktop'))
  expect(await pictureOf(desktop)).toBeDefined()
  await desktop.unmount()
})

test('a demo keeps the picture setting only when a step asks, and otherwise follows the setting', async ($, on) => {
  engine(on)
  const stored: unknown[] = []
  on('state.set', { plugin: 'skyggn', key: 'demo' }, (_: any, e: any, next: any) => {
    stored.push(e.value.value)
    return next(e)
  })
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  expect((stored.at(-1) as { scenario?: string }).scenario).toBe('mixed')
  expect(Object.keys(stored.at(-1) as object)).not.toContain('picture')
  await command($, 'skyggn-walkthrough', 'all')
  const pane = await $.ui.mount(paneOn('desktop'))
  for (const [title, picture] of [[/Band: the picture$/, true], [/Band: no picture by default$/, false]] as const) {
    while (!(await pane.find({ type: 'Text', text: title }))) await pane.press({ key: 'w-skip' })
    await pane.press({ key: 'w-run' })
    expect((stored.at(-1) as { picture?: boolean }).picture, String(title)).toBe(picture)
    await pane.press({ key: 'w-next' })
  }
  await pane.unmount()
})

test('the picture holds the hologram\'s floor: the same agents in the same order, the same stub past the crowd limit', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneOn('desktop'))
  const band = await $.ui.mount(bandOn('desktop'))
  for (const scenario of ['mixed', 'nested', 'workflow', 'crowd']) {
    await command($, 'skyggn-demo', scenario)
    const floor = pillars(await hologramOf(pane))
    const svg = (await pictureOf(band))?.source ?? ''
    const strip = bars(svg)
    // A bar for each pillar, in the floor's order: each failed one marked, each quiet one dashed.
    expect([strip.length > 0, strip.length], scenario).toEqual([true, floor.length])
    expect(strip.map(b => b.mark !== undefined), scenario).toEqual(floor.map(p => p.state === 'failed'))
    expect(strip.map(b => b.dashed), scenario).toEqual(floor.map(p => p.state === 'quiet'))
    expect(svg.length < SVG_LIMIT, scenario).toBe(true)
  }
  // Past the limit, the stub counts the rest, as the hologram's does, whose tip says what it holds.
  const hologram = await hologramOf(pane)
  const svg = (await pictureOf(band))?.source ?? ''
  expect(bars(svg)).toHaveLength(23)
  expect(countOf(svg)).toBe('+14')
  expect(countOf(hologram)).toBe('+14')
  expect(/<g class="more-tip"><title>([^<]*)<\/title>/.exec(hologram)?.[1]).toBe('DEMO · 14 finished agents not drawn')
  await band.unmount()
  await pane.unmount()
})

test('the picture colors its bars by the hologram\'s rules, a quiet one amber, and nothing in it moves', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneOn('desktop'))
  const band = await $.ui.mount(bandOn('desktop'))
  for (const scenario of ['mixed', 'failed', 'quiet', 'nested', 'crowd']) {
    await command($, 'skyggn-demo', scenario)
    const floor = pillars(await hologramOf(pane))
    const source = (await pictureOf(band))?.source ?? ''
    const strip = bars(source)
    expect(strip.length > 0 && strip.length === floor.length, scenario).toBe(true)
    // Nothing in the strip moves, and nothing in it has a tip.
    expect(MOTION.test(source), `${scenario}: ${MOTION.exec(source)?.[0]}`).toBe(false)
    expect(source.includes('<title>'), scenario).toBe(false)
    strip.forEach((bar, i) => {
      const pillar = floor[i]
      const state = pillar?.state
      const where = `${scenario} ${pillar?.tip}`
      expect(bar.fill, where).toBe(state === 'quiet' ? '#ffd36e' : pillar?.color ?? '')
      expect(bar.dashed, where).toBe(state === 'quiet')
      expect(bar.mark !== undefined, where).toBe(state === 'failed')
      if (state === 'failed') expect(bar.fill).toBe('#ff6b81')
    })
    expect(floor.some(p => p.state === 'quiet') || scenario !== 'quiet', scenario).toBe(true)
  }
  await band.unmount()
  await pane.unmount()
})

test('DEMO stands in the picture only in a demo', ON, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await spawn($, 'Real work')
  await step($, 'Real work')
  const band = await $.ui.mount(bandOn('desktop'))
  const real = (await pictureOf(band))?.source ?? ''
  expect(bars(real).map(b => b.fill)).toEqual([lookOf('grid').family.sonnet])
  expect(real).not.toContain('DEMO')
  await command($, 'skyggn-demo', 'mixed')
  const demo = (await pictureOf(band))?.source ?? ''
  expect(demo).toContain('class="demo">DEMO</text>')
  expect(bars(demo).length > 1).toBe(true)
  await command($, 'skyggn-demo', 'off')
  expect((await pictureOf(band))?.source).toBe(real)
  await band.unmount()
})

test('with nothing for the band to show, there is no picture either', { options: { bandPicture: true, hideAfterMinutes: 1 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  const band = await $.ui.mount(bandOn('desktop'))
  expect(await band.find({ key: 'skyggn-band' })).toBeUndefined()
  expect(await pictureOf(band)).toBeUndefined()
  await spawn($, 'a1')
  expect(await pictureOf(band)).toBeDefined()
  await $.turn.complete({ turnId: 't-a1', agentId: 'a1', answer: '', durationMs: 1, isAborted: false, reason: 'answer' })
  await clock.advance(2 * MINUTE)
  expect(await band.find({ key: 'skyggn-band' })).toBeUndefined()
  expect(await pictureOf(band)).toBeUndefined()
  // A survey takes the band, picture and all.
  await spawn($, 'a2')
  await band.redraw({ ...bandOn('desktop').props, hasSurvey: true })
  expect(await pictureOf(band)).toBeUndefined()
  await band.unmount()
})

test('a band up with no agent at all draws its row and no empty picture', { options: { bandPicture: true, hideAfterMinutes: 0 } }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const band = await $.ui.mount(bandOn('desktop'))
  expect(await band.find({ key: 'skyggn-band' })).toBeDefined()
  expect(await pictureOf(band)).toBeUndefined()
  await band.unmount()
})

test('the picture stays the same between events, and an event changes it', ON, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  await spawn($, 'a1')
  await step($, 'a1')
  await spawn($, 'a2')
  const band = await $.ui.mount(bandOn('desktop'))
  const first = (await pictureOf(band))?.source
  // A minute of ticks, past two half minutes.
  for (let k = 0; k < 12; k++) {
    await clock.advance(5000)
    expect((await pictureOf(band))?.source, `${5 * (k + 1)} s`).toBe(first)
  }
  // An event changes it.
  await step($, 'a2')
  expect((await pictureOf(band))?.source).not.toBe(first)
  await band.unmount()
})

test('a demo kept by the version before, which had no picture, goes by the setting', ON, async ($, on) => {
  engine(on)
  const view = { cards: {}, runs: {}, tasks: {}, open: [], deep: [], stateFilter: 'all', modelFilter: 'all', sortBy: 'started', confirming: '', composing: '', seenAt: 0 }
  const card = {
    id: 'demo-old', label: 'Kept', type: 'general-purpose', model: 'claude-haiku-4-5', runId: '', parentId: '', background: true, spawned: true, status: 'running',
    startedAt: 1, endedAt: 0, lastSeenAt: 1, steps: 1, tools: 0, toolCounts: {}, busy: 0, input: 10, output: 1, cacheRead: 0, cacheWrite: 0, context: 0, lastTool: '', trace: [],
  }
  const old = { scenario: 'mixed', frozenAt: 1, quietMs: MINUTE, hideMs: MINUTE, view: { ...view, cards: { 'demo-old': card } }, log: [] }
  on('state.get', { plugin: 'skyggn', key: 'demo' }, () => ({ value: { value: { shape: 'demo-1', value: old }, version: 1 } }))
  await start($, 'desktop')
  const band = await $.ui.mount(bandOn('desktop'))
  const kept = (await pictureOf(band))?.source ?? ''
  expect(bars(kept).map(b => b.fill)).toEqual([lookOf('grid').family.haiku])
  expect(kept).toContain('class="demo">DEMO</text>')
  await band.unmount()
})

// ---------- the rails under the pictures: hover groups and presses ----------

// A drawing holds an element's hover beside its props.
type El = { type?: string; props?: Record<string, any>; hover?: Record<string, any>; children?: unknown[] }
const kids = (el: unknown): El[] => (((el as El)?.children ?? []).filter(k => typeof k === 'object') as El[])
// What skyggn-picture-box holds: its one child's type, key and frame, or what it holds instead. The
// drawn tree keeps no Svg's key, so a key written on the strip is held by scripts/specs/layers.spec.mjs.
const stripIn = (drawn: unknown): { type?: string; key?: unknown; isInteractive?: unknown } | El[] => {
  const held = kids(keyed(drawn, 'skyggn-picture-box'))
  if (held.length !== 1) return held
  return { type: held[0]!.type, key: held[0]!.props?.key, isInteractive: held[0]!.props?.isInteractive }
}
// Every element in a drawing, depth first.
const everyEl = (node: unknown): El[] => (Array.isArray(node) ? node.flatMap(everyEl) : node && typeof node === 'object' ? [node as El, ...kids(node).flatMap(everyEl)] : [])
// The marks in a span of a rail: hidden until their group lights them.
const marksIn = (span: unknown) => kids(span).filter(el => el.props?.display === 'none')
// A span's press, and the line it draws.
const pressIn = (span: unknown) => kids(span).find(el => el.type === 'Button')

// Desktop's cell as mod/hooks/picture.tsx takes it (CELL_PX), and where a picture's own x falls among
// the cells of its rail: the hologram drawn as wide as its height allows and centered, the strip
// filling the band.
const CELL = 7.55
const holoCell = (x: number, cols: number) => {
  const drawn = Math.min(cols * CELL, (hologramHeight(cols) * 460) / 210)
  return ((cols * CELL - drawn) / 2 + (x / 460) * drawn) / CELL
}
const stripCell = (x: number, cols: number) => {
  const drawn = Math.min(cols * CELL, (stripHeight(cols) * 460) / 40)
  return ((cols * CELL - drawn) / 2 + (x / 460) * drawn) / CELL
}

// A tenth of the markup's unit, in cells at the widest the hologram is drawn: more than a middle
// read off places written to a tenth can be off by.
const TENTH = (0.1 * 720) / 210 / CELL

// Each pillar by its place on the floor: its slot's left edge and width, and its front's middle.
const slots = (svg: string) => pillars(svg).map(({ from, to, mid }) => ({ from, to, mid }))
// Each bar of the strip, in order: its slot is not drawn, so its middle stands for it.
const barMids = (svg: string) => bars(svg).map(b => b.x + b.w / 2)

// The spans of a rail as drawn, in order: who, where, and where the mark stands.
const spansOf = (rail: unknown) => kids(rail).map(span => ({
  id: String(span.props?.key).slice(3), left: Number(span.props?.left), width: Number(span.props?.width), mark: Number(span.props?.left) + Number(marksIn(span)[0]?.props?.left),
}))

test('an agent\'s row, its spans and marks under both pictures share one hover group, and a workflow\'s row lights its agents\' marks', ON, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneAt(98))
  const band = await $.ui.mount(bandOn('desktop'))
  const drawn = [await pane.drawn(), await band.drawn()]
  const shade = (key: string) => (keyed(drawn, key) as El)?.hover
  const agents = ['demo-plan', 'demo-schema', 'demo-index', 'demo-tests', 'demo-docs', 'demo-lint', 'demo-wf-1', 'demo-wf-2', 'demo-wf-3', 'demo-wf-4']
  await pane.press({ key: 'ro-demo-run-audit' })
  await pane.press({ key: 'done-toggle' }).catch(() => undefined)
  const opened = [await pane.drawn(), await band.drawn()]
  for (const id of agents) {
    const group = groupOf('agent', id)
    // Its row, wherever it stands, shades with the group.
    expect((keyed(opened, `a-${id}`) as El)?.hover, id).toEqual({ scope: group, backgroundColor: '#1f2a36' })
    for (const prefix of ['h', 'b']) {
      const span = keyed(drawn, `${prefix}h-${id}`) as El
      expect(span?.hover?.scope, `${prefix} ${id}`).toBe(group)
      // The press's line lights from dim, and its first mark shows, with the group.
      const press = pressIn(span)
      expect(press?.props?.key, id).toBe(`${prefix}p-${id}`)
      expect([kids(press)[0]?.props?.dimColor, kids(press)[0]?.hover], id).toEqual([true, { scope: group, dimColor: false }])
      expect(marksIn(span)[0]?.hover, id).toEqual({ display: 'flex', scope: group })
      // A workflow's agent has a second mark, in its workflow's group. No other agent has one.
      const second = id.startsWith('demo-wf-') ? [{ display: 'flex', scope: groupOf('workflow', 'demo-run-audit') }] : []
      expect(marksIn(span).slice(1).map(mark => mark.hover), id).toEqual(second)
    }
  }
  expect((keyed(opened, 'r-demo-run-audit') as El)?.hover).toEqual({ scope: groupOf('workflow', 'demo-run-audit'), backgroundColor: '#1f2a36' })
  // Every row's shade is the same quiet one, and nothing else in the pane carries a group.
  const shaded = everyEl(opened).filter(el => el.hover?.backgroundColor)
  expect(new Set(shaded.map(el => el.hover?.backgroundColor))).toEqual(new Set(['#1f2a36']))
  // A failed agent's line under its name shades with its row.
  expect((keyed(opened, 'aw-demo-tests') as El)?.hover).toEqual({ scope: groupOf('agent', 'demo-tests'), backgroundColor: '#1f2a36' })
  await band.unmount()
  await pane.unmount()
})

test('a group\'s name is short and plain, whatever the id', () => {
  expect(groupOf('agent', 'a1')).toBe('agent:a1')
  expect(groupOf('workflow', 'wf_1')).toBe('workflow:wf_1')
  const long = groupOf('agent', 'x'.repeat(200))
  expect(long.length <= 64).toBe(true)
  expect(long).not.toBe(groupOf('agent', `${'x'.repeat(199)}y`))
  expect(/\p{Cc}/u.test(groupOf('agent', 'a\u0007b'))).toBe(false)
  expect(groupOf('agent', 'a\u0007b')).not.toBe(groupOf('agent', 'ab'))
})

test('under the hologram each pillar has a span of the rail, and its mark stands under the pillar, at every width', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (const scenario of ['mixed', 'nested', 'crowd']) {
    await command($, 'skyggn-demo', scenario)
    const pane = await $.ui.mount(paneAt(40))
    for (const cols of [40, 61, 63, 80, 98, 150, 235]) {
      await pane.redraw(paneAt(cols).props)
      const floor = slots(await hologramOf(pane))
      const rail = keyed(await pane.drawn(), 'holo-rail') as El
      expect(rail?.props, `${scenario} ${cols}`).toMatchObject({ position: 'relative', height: 1, width: '100%' })
      const spans = spansOf(rail)
      // One span for each pillar: the stub has none.
      expect(spans.length, `${scenario} ${cols}`).toBe(floor.length)
      spans.forEach((span, i) => {
        const pillar = floor[i]!
        const where = `${scenario} at ${cols}, ${span.id}`
        // The mark's cell holds the pillar's middle, read off the markup to a tenth of a unit; the
        // span holds its mark and keeps to its slot.
        const mid = holoCell(pillar.mid, cols)
        expect(Math.abs(span.mark + 0.5 - mid) <= 0.5 + TENTH, `${where}: mark ${span.mark}, pillar ${mid.toFixed(2)}`).toBe(true)
        expect(span.left <= span.mark && span.mark < span.left + span.width, where).toBe(true)
        expect(Math.abs(span.left - holoCell(pillar.from, cols)) <= 1, where).toBe(true)
        expect(Math.abs(span.left + span.width - holoCell(pillar.to, cols)) <= 1, where).toBe(true)
        // In order, apart, and on the rail.
        expect(span.left >= (i ? spans[i - 1]!.left + spans[i - 1]!.width : 0) && span.left + span.width <= cols, where).toBe(true)
      })
    }
    await pane.unmount()
  }
})

test('a rail with more pillars than cells gives a span to those it has a cell for, each under its own pillar', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'crowd')
  const pane = await $.ui.mount(paneAt(98))
  // The floor's order, from a pane wide enough for a span each.
  const order = spansOf(keyed(await pane.drawn(), 'holo-rail')).map(s => s.id)
  for (const cols of [12, 16, 20, 24]) {
    await pane.redraw(paneAt(cols).props)
    const floor = slots(await hologramOf(pane))
    const spans = spansOf(keyed(await pane.drawn(), 'holo-rail'))
    expect([floor.length, spans.length > 0 && spans.length < floor.length], `${cols}: ${spans.length} of ${floor.length}`).toEqual([order.length, true])
    spans.forEach((span, i) => {
      const where = `${cols}, ${span.id}`
      // Each in cells of its own, in the floor's order, its mark under its own pillar.
      expect(span.left >= (i ? spans[i - 1]!.left + spans[i - 1]!.width : 0) && span.left + span.width <= cols, where).toBe(true)
      expect(order.indexOf(span.id) > (i ? order.indexOf(spans[i - 1]!.id) : -1), where).toBe(true)
      expect(Math.abs(span.mark + 0.5 - holoCell(floor[order.indexOf(span.id)]!.mid, cols)) <= 0.5 + TENTH, where).toBe(true)
      expect(span.left <= span.mark && span.mark < span.left + span.width, where).toBe(true)
    })
  }
  await pane.unmount()
})

test('the hologram\'s rail is placed by the true width of a cell, not the short one its height is worked out with', () => {
  // At 98 cells the picture is about 94.9 cells wide and starts about 1.6 cells in: a pillar in
  // the middle stands at the middle, and one near the edge a cell further in than its share says.
  const one = (n: number) => ({ id: `a${n}`, label: `a${n}`, type: 'general-purpose', model: 'claude-sonnet-5-5', runId: '', parentId: '', background: true, spawned: true, status: 'running' as const, startedAt: n, endedAt: 0, lastSeenAt: n, steps: 1, tools: 0, toolCounts: {}, busy: 0, input: 100, output: 1, cacheRead: 0, cacheWrite: 0, context: 0, lastTool: '', trace: [] })
  const three = [one(1), one(2), one(3)]
  const spots = hologramRail(three, 10, 60_000, 98)
  // Three slots of 129.3 from 48, right of the scale's figures: middles at 112.7, 242 and 371.3 of 460.
  expect(spots.map(s => s.mark)).toEqual([24, 51, 78])
  expect(spots.map(s => [s.left, s.width])).toEqual([[11, 27], [38, 27], [65, 26]])
  // With the scale off, three slots of 137.3 from 24: middles at 92.7, 230 and 367.3 of 460.
  const plain = hologramRail(three, 10, 60_000, 98, { ...PICTURE_BUILT_IN, scale: false })
  expect(plain.map(s => s.mark)).toEqual([20, 49, 77])
  expect(plain.map(s => [s.left, s.width])).toEqual([[7, 28], [35, 28], [63, 28]])
  // At 100 cells the strip is 63 px tall, so about 96 cells wide, and starts about 2 cells in.
  // Middles at 84.7, 230 and 375.3 of 460.
  expect(stripRail(three, 10, 60_000, false, 100).map(s => s.mark)).toEqual([19, 50, 80])
  // No room, no rail.
  expect(hologramRail(three, 10, 60_000, 0)).toEqual([])
  expect(stripRail(three, 10, 60_000, false, Number.NaN)).toEqual([])
})

test('under the band\'s picture each bar has a span, and its mark stands under the bar, in a band narrower or wider than the markup', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (const scenario of ['mixed', 'crowd']) {
    await command($, 'skyggn-demo', scenario)
    // 40 cells is about 300 px, narrower than the strip's 460; 120 is about 900.
    for (const cols of [40, 63, 80, 99, 120]) {
      const band = await $.ui.mount(bandOn('desktop', cols))
      const mids = barMids((await pictureOf(band))?.source ?? '')
      const rail = keyed(await band.drawn(), 'skyggn-rail') as El
      const spans = spansOf(rail)
      expect([spans.length, mids.length > 0], `${scenario} ${cols}`).toEqual([mids.length, true])
      spans.forEach((span, i) => {
        const mid = stripCell(mids[i]!, cols)
        const where = `${scenario} at ${cols}, ${span.id}`
        expect(Math.abs(span.mark + 0.5 - mid) <= 0.5 + 1e-9, `${where}: mark ${span.mark}, bar ${mid.toFixed(2)}`).toBe(true)
        expect(span.left <= span.mark && span.mark < span.left + span.width && span.left + span.width <= cols, where).toBe(true)
        expect(span.left >= (i ? spans[i - 1]!.left + spans[i - 1]!.width : 0), where).toBe(true)
      })
      // Under the picture, over the row with the open button: the picture is the keyless image alone
      // in skyggn-picture-box, the rail stands next, then the row.
      const order = readTree(await band.drawn()).keys
      expect(order.indexOf('skyggn-picture-box') >= 0 && order.indexOf('skyggn-picture-box') < order.indexOf('skyggn-rail') && order.indexOf('skyggn-rail') < order.indexOf('skyggn-band'), `${scenario} ${cols}`).toBe(true)
      expect(stripIn(await band.drawn()), `${scenario} ${cols}`).toEqual({ type: 'Svg', key: undefined, isInteractive: undefined })
      await band.unmount()
    }
  }
})

test('a press under a pillar opens that agent\'s row and a second folds it, as a press on the row does', async ($, on) => {
  const { world } = engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'nested')
  const pane = await $.ui.mount(paneAt(98))
  const isOpen = async (id: string) => (await pane.find({ key: `l2d-${id}` })) !== undefined
  const opens = world.opens.length
  await pane.press({ key: 'hp-demo-schema' })
  expect([await isOpen('demo-schema'), await isOpen('demo-plan')]).toEqual([true, false])
  await pane.press({ key: 'hp-demo-schema' })
  expect(await isOpen('demo-schema')).toBe(false)
  // The row's own press and the pillar's are one and the same switch.
  await pane.press({ key: 'hp-demo-plan' })
  await pane.press({ key: 'ao-demo-plan' })
  expect(await isOpen('demo-plan')).toBe(false)
  // Nothing is opened: the pane is where the press was.
  expect([world.tools, world.stops, world.sent, world.views, world.opens.length - opens]).toEqual([[], [], [], [], 0])
  await pane.unmount()
})

test('a press under a pillar opens whatever holds its row folded: its workflow, the finished group, a filter', async ($, on) => {
  const { world } = engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneAt(98))
  const has = async (key: string) => (await pane.find({ key })) !== undefined
  // A workflow's agent, folded inside it: the workflow opens too, and stays open when the row folds.
  expect(await has('ao-demo-wf-3')).toBe(false)
  await pane.press({ key: 'hp-demo-wf-3' })
  expect([await has('ao-demo-wf-3'), await has('l2d-demo-wf-3'), await has('l2d-demo-wf-4')]).toEqual([true, true, false])
  await pane.press({ key: 'hp-demo-wf-3' })
  expect([await has('ao-demo-wf-3'), await has('l2d-demo-wf-3')]).toEqual([true, false])
  // A finished agent folded into the finished group.
  await command($, 'skyggn-demo', 'failed')
  expect(await has('ao-demo-lint')).toBe(false)
  await pane.press({ key: 'hp-demo-lint' })
  expect([await has('ao-demo-lint'), await has('l2d-demo-lint')]).toEqual([true, true])
  // An agent a filter hides: the filter is lifted.
  await command($, 'skyggn-demo', 'mixed')
  await pane.select({ key: 'f-state', value: 'failed' })
  expect(await has('ao-demo-plan')).toBe(false)
  await pane.press({ key: 'hp-demo-plan' })
  expect([await has('ao-demo-plan'), await has('l2d-demo-plan'), await has('f-reset')]).toEqual([true, true, false])
  expect([world.tools, world.stops, world.sent, world.views]).toEqual([[], [], [], []])
  await pane.unmount()
})

test('a press under a pillar brings out an open row that is folded away, and does not fold it unseen', async ($, on) => {
  const { world } = engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneAt(98))
  const has = async (key: string) => (await pane.find({ key })) !== undefined
  // Opened inside its workflow, then the workflow folded: one press shows the row again, open.
  await pane.press({ key: 'ro-demo-run-audit' })
  await pane.press({ key: 'ao-demo-wf-3' })
  await pane.press({ key: 'ro-demo-run-audit' })
  expect([await has('ao-demo-wf-3'), await has('l2d-demo-wf-3')]).toEqual([false, false])
  await pane.press({ key: 'hp-demo-wf-3' })
  expect([await has('ao-demo-wf-3'), await has('l2d-demo-wf-3')]).toEqual([true, true])
  // In sight, the next press folds it.
  await pane.press({ key: 'hp-demo-wf-3' })
  expect([await has('ao-demo-wf-3'), await has('l2d-demo-wf-3')]).toEqual([true, false])
  // Opened in the finished group, then the group folded.
  await command($, 'skyggn-demo', 'failed')
  await pane.press({ key: 'done-toggle' })
  await pane.press({ key: 'ao-demo-lint' })
  await pane.press({ key: 'done-toggle' })
  expect(await has('ao-demo-lint')).toBe(false)
  await pane.press({ key: 'hp-demo-lint' })
  expect([await has('ao-demo-lint'), await has('l2d-demo-lint')]).toEqual([true, true])
  // Opened, then hidden by a filter: the filter is lifted and the row stays open.
  await command($, 'skyggn-demo', 'mixed')
  await pane.press({ key: 'ao-demo-plan' })
  await pane.select({ key: 'f-state', value: 'failed' })
  expect(await has('ao-demo-plan')).toBe(false)
  await pane.press({ key: 'hp-demo-plan' })
  expect([await has('ao-demo-plan'), await has('l2d-demo-plan'), await has('f-reset')]).toEqual([true, true, false])
  expect([world.tools, world.stops, world.sent, world.views]).toEqual([[], [], [], []])
  await pane.unmount()
})

test('a press under a bar above the prompt opens the pane on that agent, its row open, and takes nothing as seen', ON, async ($, on) => {
  const { world } = engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const band = await $.ui.mount(bandOn('desktop'))
  const pane = await $.ui.mount(paneAt(98))
  await pane.press({ key: 'legend-toggle' })
  const opens = world.opens.length
  await band.press({ key: 'bp-demo-wf-3' })
  expect(world.opens.slice(opens)).toEqual([expect.objectContaining({ id: 'skyggn' })])
  const has = async (key: string) => (await pane.find({ key })) !== undefined
  expect([await has('ao-demo-wf-3'), await has('l2d-demo-wf-3')]).toEqual([true, true])
  // The legend folds away, as it does for the band's open button.
  expect(await has('leg-done-failed-stopped')).toBe(false)
  // The failures were not what was asked for, so the band still names them.
  expect((await band.find({ key: 'skyggn-need' }))?.props?.label).toBe('✕ 2 failed')
  // A second press keeps the row open: it is the way to that agent, not a switch.
  await band.press({ key: 'bp-demo-wf-3' })
  expect(await has('l2d-demo-wf-3')).toBe(true)
  expect([world.tools, world.stops, world.sent, world.views]).toEqual([[], [], [], []])
  await pane.unmount()
  await band.unmount()
})

test('the terminal draws no rail, no hover group and no press under a picture', ON, async ($, on) => {
  engine(on)
  await start($, 'terminal')
  await command($, 'skyggn-demo', 'mixed')
  for (const cols of [39, 80, 160]) {
    const pane = await $.ui.mount(paneAt(cols, 'terminal'))
    const band = await $.ui.mount(bandOn('terminal', cols))
    await pane.press({ key: 'ro-demo-run-audit' })
    const drawn = JSON.stringify([await pane.drawn(), await band.drawn()])
    expect(drawn, `${cols}`).not.toMatch(/"hover"|"scope"|holo-rail|skyggn-rail|"key":"[hb][hp]-/)
    await pane.press({ key: 'ro-demo-run-audit' })
    await band.unmount()
    await pane.unmount()
  }
})

test('presses under the pictures in a demo act on the demo\'s agents, send nothing, and leave the real ones as they were', ON, async ($, on) => {
  const { world } = engine(on)
  await start($, 'desktop')
  await spawn($, 'real-one')
  await step($, 'real-one')
  await command($, 'skyggn-demo', 'nested')
  const pane = await $.ui.mount(paneAt(98))
  const band = await $.ui.mount(bandOn('desktop'))
  // Only the demo's agents have spans while it is on.
  expect(spansOf(keyed(await pane.drawn(), 'holo-rail')).map(s => s.id)).toEqual(['demo-plan', 'demo-schema', 'demo-index'])
  expect(spansOf(keyed(await band.drawn(), 'skyggn-rail')).map(s => s.id)).toEqual(['demo-plan', 'demo-schema', 'demo-index'])
  await pane.press({ key: 'hp-demo-plan' })
  await band.press({ key: 'bp-demo-index' })
  expect([await pane.find({ key: 'l2d-demo-plan' }), await pane.find({ key: 'l2d-demo-index' })].every(Boolean)).toBe(true)
  // The one spawn is the real agent's, above.
  expect([world.tools, world.stops, world.sent, world.views, world.spawns]).toEqual([[], [], [], [], 1])
  // The real pane is as it was: nothing opened there.
  await command($, 'skyggn-demo', 'off')
  expect(spansOf(keyed(await pane.drawn(), 'holo-rail')).map(s => s.id)).toEqual(['real-one'])
  expect(await pane.find({ key: 'l2d-real-one' })).toBeUndefined()
  // And a real agent's span works on the real row.
  await pane.press({ key: 'hp-real-one' })
  expect(await pane.find({ key: 'l2d-real-one' })).toBeDefined()
  await band.unmount()
  await pane.unmount()
})

// ---------- a tight band, and labels that fit their spans ----------

test('the band\'s picture is as tall as the band\'s width keeps it in shape, and never taller than 64 nor under 24', () => {
  // 7.3 px a column, at the markup's 460 by 40.
  expect([60, 83, 100].map(stripHeight)).toEqual([38, 53, 63])
  expect([0, 10, 37].map(stripHeight)).toEqual([24, 24, 24])
  expect([101, 120, 235, 4000].map(stripHeight)).toEqual([64, 64, 64, 64])
  expect(stripHeight(Number.NaN)).toBe(24)
})

test('the band\'s picture is set to the height its band\'s width gives, so its frame holds no blank above or below it', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  for (const cols of [40, 63, 83, 99, 120]) {
    const band = await $.ui.mount(bandOn('desktop', cols))
    const picture = await pictureOf(band)
    expect([picture?.width, picture?.height], `${cols}`).toEqual([4000, stripHeight(cols)])
    // The drawn strip, filling that height in its own shape, is never wider than the band.
    expect((stripHeight(cols) * 460) / 40 <= cols * 7.55 || stripHeight(cols) === 24, `${cols}`).toBe(true)
    // Strip, rail and row follow one another with nothing between them.
    const column = keyed(await band.drawn(), 'skyggn-pictured') as El
    expect(kids(column).map(el => el.props?.key ?? el.type), `${cols}`).toEqual(['skyggn-picture-box', 'skyggn-rail', 'skyggn-band'])
    // The box holds the strip alone, a keyless image, at that height.
    expect(stripIn(column), `${cols}`).toEqual({ type: 'Svg', key: undefined, isInteractive: undefined })
    expect(kids(kids(column)[0])[0]?.props?.height, `${cols}`).toBe(stripHeight(cols))
    expect(kids(column).some(el => el.props?.marginTop || el.props?.marginBottom || el.props?.paddingTop) || column.props?.rowGap || column.props?.gap, `${cols}`).toBeFalsy()
    await band.unmount()
  }
})

test('a failure\'s mark sits on its own bar, inside the strip, and the strip is as tall with a failure as without', ON, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const band = await $.ui.mount(bandOn('desktop', 83))
  const heads: string[] = []
  const heights: unknown[] = []
  for (const scenario of ['nested', 'mixed', 'failed', 'crowd']) {
    await command($, 'skyggn-demo', scenario)
    const picture = await pictureOf(band)
    const svg = picture?.source ?? ''
    heads.push(svg.slice(0, svg.indexOf('>') + 1))
    heights.push(picture?.height)
    const drawn = bars(svg)
    expect(drawn.length > 0, scenario).toBe(true)
    let marks = 0
    for (const { x, y, w, h, mark } of drawn) {
      // Every bar, the tallest too, stands under the strip's top with room for a mark above.
      expect(y >= 8 - 0.05 && y + h <= 34 + 0.05, `${scenario}: bar at ${y}, ${h} tall`).toBe(true)
      if (mark === undefined) continue
      marks++
      const [mx, my] = [mark.x, mark.y]
      // On the middle of its own bar: at its top, or on the floor when the bar is shorter than it.
      expect(Math.abs(mx - (x + w / 2)) < 0.1, scenario).toBe(true)
      expect(Math.abs(my - Math.min(y, 29)) < 0.1, `${scenario}: mark at ${my}, bar top ${y}`).toBe(true)
      // Ring and glow-free stroke inside the strip.
      expect(my - 7 * 0.7 - 1 >= 0 && my + 7 * 0.7 + 1 <= 40, scenario).toBe(true)
    }
    expect(marks > 0, scenario).toBe(scenario !== 'nested')
  }
  // One markup size and one frame, failure or none.
  expect(new Set(heads).size).toBe(1)
  expect(heads[0]).toContain('viewBox="0 0 460 40"')
  expect(new Set(heights)).toEqual(new Set([53]))
  await band.unmount()
})

test('a span\'s line is as many glyphs as its width holds by Desktop\'s estimate, and never none', () => {
  expect(RAIL_FIT).toEqual({ glyph: 2, spare: 4 })
  expect([0, 1, 3, 5, 6, 7, 8, 10, 11, 28].map(w => railLine(w).length)).toEqual([1, 1, 1, 1, 1, 1, 2, 3, 3, 12])
  expect(railLine(10)).toBe('───')
})

// Whether a label of `n` glyphs fits a span `width` cells wide, by the estimate the mod sizes it by.
const fits = (n: number, width: number) => n * RAIL_FIT.glyph + RAIL_FIT.spare <= width

test('no line on a rail is wider than its span in Desktop\'s face, by the estimate, at any pane or band width', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  let checked = 0
  for (const scenario of ['mixed', 'nested', 'crowd']) {
    await command($, 'skyggn-demo', scenario)
    const pane = await $.ui.mount(paneAt(40))
    const rails: [string, unknown][] = []
    for (const cols of [40, 63, 83, 98, 150, 235]) {
      await pane.redraw(paneAt(cols).props)
      rails.push([`pane ${cols}`, keyed(await pane.drawn(), 'holo-rail')])
      const band = await $.ui.mount(bandOn('desktop', cols))
      rails.push([`band ${cols}`, keyed(await band.drawn(), 'skyggn-rail')])
      await band.unmount()
    }
    for (const [where, rail] of rails) {
      for (const span of kids(rail)) {
        const width = Number(span.props?.width)
        const press = pressIn(span)
        const label = String(press?.props?.label)
        const at = `${scenario} ${where}, ${String(span.props?.key)}: ${label.length} in ${width}`
        expect(/^─+$/.test(label), at).toBe(true)
        // The line drawn is the label.
        expect(kids(press)[0]?.children, at).toEqual([label])
        // At least one glyph; past one, it fits; and it is as long as fits.
        expect(label.length === 1 || fits(label.length, width), at).toBe(true)
        expect(fits(label.length + 1, width), at).toBe(false)
        checked++
      }
    }
    await pane.unmount()
  }
  expect(checked > 100).toBe(true)
})

test('a finished bar is hollow and unlit like its pillar; running, quiet and failed bars are as they were', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const band = await $.ui.mount(bandOn('desktop'))
  const pane = await $.ui.mount(paneOn('desktop'))
  let finished = 0
  for (const scenario of ['mixed', 'crowd']) {
    await command($, 'skyggn-demo', scenario)
    const each = bars((await pictureOf(band))?.source ?? '')
    // Each bar's state is its pillar's, the one in its place on the floor.
    const states = pillars(await hologramOf(pane)).map(p => p.state)
    expect(each.length > 0 && each.length === states.length, scenario).toBe(true)
    for (const [i, { fade, fillOpacity: fill, glows }] of each.entries()) {
      const state = states[i]
      if (state === 'done' || state === 'stopped' || state === 'ended') {
        finished++
        expect([fade, fill, glows], `${scenario} ${state}`).toEqual(['0.70', '0.03', false])
      } else {
        expect([fade, fill, glows], `${scenario} ${state}`).toEqual(['1.00', state === 'failed' ? '0.42' : '0.22', true])
      }
    }
  }
  expect(finished > 3).toBe(true)
  await pane.unmount()
  await band.unmount()
})

// ---------- the hologram's scale ----------

test('the measure is the first 1, 2 or 5 times a power of ten at or over the tallest, and never under 10k', () => {
  const cases: [number, number][] = [
    [0, 10_000], [1, 10_000], [9_999, 10_000], [10_000, 10_000], [10_001, 20_000], [20_000, 20_000], [20_001, 50_000],
    [50_001, 100_000], [200_001, 500_000], [999_999, 1_000_000], [1_000_001, 2_000_000], [3_200_000, 5_000_000], [Number.NaN, 10_000],
  ]
  for (const [tallest, measure] of cases) expect(measureOf(tallest), `${tallest}`).toBe(measure)
})

test('the levels are the measure, then twice the largest 1, 2 or 5 figure at or under a quarter of the one above, each written round', () => {
  const cases: [number, number[]][] = [
    [10_000, [10_000, 2_000, 500]], [20_000, [20_000, 5_000, 1_000]], [50_000, [50_000, 10_000, 2_000]], [500_000, [500_000, 100_000, 20_000]],
    [1_000_000, [1_000_000, 200_000, 50_000]], [2_000_000, [2_000_000, 500_000, 100_000]], [5_000_000, [5_000_000, 1_000_000, 200_000]],
  ]
  for (const [measure, levels] of cases) expect(levelsOf(measure), `${measure}`).toEqual(levels)
  expect([500, 1_000, 2_000, 50_000, 1_000_000, 10_000_000, 500_000_000].map(levelWord)).toEqual(['500', '1k', '2k', '50k', '1M', '10M', '500M'])
  // Every measure from 10k to 500M: three levels, none twice, each written in one of these words alone.
  const words = ['500', '1k', '2k', '5k', '10k', '20k', '50k', '100k', '200k', '500k', '1M', '2M', '5M', '10M', '20M', '50M', '100M', '200M', '500M']
  for (let p = 10_000; p <= 100_000_000; p *= 10) {
    for (const measure of [p, 2 * p, 5 * p]) {
      const levels = levelsOf(measure)
      expect(new Set(levels).size, `${measure}`).toBe(3)
      for (const v of levels) expect(words, `${measure}: ${v}`).toContain(levelWord(v))
    }
  }
})

// A reader that cannot see the pane hears what each of the three layers holds: the floor's motion
// while an agent works, the picture's pillars, and under the pointer each pillar's name, model and state.
test('each layer\'s alt says what it holds', () => {
  expect(FLOOR_ALT).toMatch(/floor/)
  expect(FLOOR_ALT).toMatch(/lines flow/)
  expect(FLOOR_ALT).toMatch(/rings spread/)
  expect(FLOOR_ALT).toMatch(/while an agent works/)
  expect(HOVER_ALT).toMatch(/pointer/)
  expect(HOVER_ALT).toMatch(/each pillar's name, model and state/)
  expect(HOLOGRAM_ALT).toMatch(/one glowing pillar per agent/)
  expect(new Set([FLOOR_ALT, HOLOGRAM_ALT, HOVER_ALT]).size).toBe(3)
})

// From a billion a level is written in billions, as the rows write a figure: no figure is wider than
// four letters, so each ends left of the slots' edge at 48, its letters 0.62 of the 11 px face wide from x 14.
test('a level from a billion is written 1B, 2B, 5B, and no level figure reaches the slots\' edge', () => {
  expect([1_000_000_000, 2_000_000_000, 5_000_000_000, 10_000_000_000, 500_000_000_000].map(levelWord)).toEqual(['1B', '2B', '5B', '10B', '500B'])
  for (let p = 10_000; p <= 100_000_000_000; p *= 10) {
    for (const measure of [p, 2 * p, 5 * p]) {
      for (const v of levelsOf(measure)) {
        const word = levelWord(v)
        expect(word, `${measure}: ${v}`).toMatch(/^\d{1,3}[kMB]?$/)
        expect(14 + word.length * 0.62 * 11 < 48, `${measure}: ${word}`).toBe(true)
      }
    }
  }
  // Drawn: an agent past a billion tokens stands under figures in billions and millions.
  for (const [tallest, words] of [[1_200_000_000, ['2B', '500M', '100M']], [3_000_000_000, ['5B', '1B', '200M']]] as const) {
    const { picture } = hologramLayers([card('long', tallest)], [], [], 100, 10 * MINUTE, false, lookOf('grid'), 100, PICTURE_BUILT_IN)
    const drawn = [...picture.matchAll(/<text x="14" y="[\d.]+" class="lv">([^<]*)<\/text>/g)].map(m => m[1])
    expect(drawn, `${tallest}`).toEqual(words)
  }
})

// A made-up agent, running in the front row unless told otherwise, with `input` tokens of its own.
function card(id: string, input: number, more: Record<string, unknown> = {}) {
  return {
    id, label: id, type: 'general-purpose', model: 'claude-sonnet-5-5', runId: '', parentId: '', background: true, spawned: true, status: 'running' as const,
    startedAt: 1, endedAt: 0, lastSeenAt: 10, steps: 1, tools: 0, toolCounts: {}, busy: 0, input, output: 0, cacheRead: 0, cacheWrite: 0, context: 0, lastTool: '', trace: [],
    ...more,
  } as any
}
const layersOf = (cards: any[], set = PICTURE_BUILT_IN) => hologramLayers(cards, [], [], 10, 60_000, false, lookOf('grid'), 10, set)

// The dashed levels, top down: the height each stands at, and its figure where it is written.
function levelsIn(svg: string): { y: number; word: string; at: number }[] {
  const group = /<g class="levels">([^]*?)<\/g>/.exec(svg)?.[1] ?? ''
  return [...group.matchAll(/<path d="M48 ([\d.]+)H\d+"[^>]*\/>(?:<text x="14" y="([\d.]+)" class="lv">([^<]*)<\/text>)?/g)].map(m => ({ y: Number(m[1]), at: Number(m[2]), word: m[3] ?? '' }))
}

test('a level stands at the height of a front-row pillar of that many tokens, counted as the row says', async () => {
  // The tallest at 10k, so the levels are 10k, 2k and 500, and a pillar stands at each.
  const { picture, hover } = layersOf([card('a', 10_000, { startedAt: 1 }), card('b', 2_000, { startedAt: 2 }), card('c', 500, { startedAt: 3 })])
  const levels = levelsIn(picture)
  expect(levels.map(l => l.word)).toEqual(['10k', '2k', '500'])
  const tops = pillars(picture + hover).map(p => p.top)
  levels.forEach((level, i) => expect(Math.abs(level.y - (tops[i] ?? NaN)) <= 0.2, `${level.word} at ${level.y}, its pillar's top at ${tops[i]}`).toBe(true))
  // Fresh tokens alone: cache reads leave a pillar and the measure.
  const cached = [card('a', 10_000, { startedAt: 1, cacheRead: 30_000 }), card('b', 2_000, { startedAt: 2, cacheRead: 9_000 })]
  const fresh = layersOf(cached, { ...PICTURE_BUILT_IN, count: 'fresh' })
  const both = pillars(fresh.picture + fresh.hover)
  expect(levelsIn(fresh.picture).map(l => l.word)).toEqual(['10k', '2k', '500'])
  expect(levelsIn(fresh.picture).slice(0, 2).map(l => l.y)).toEqual(both.map(p => p.top))
  expect(levelsIn(layersOf(cached).picture).map(l => l.word)).toEqual(['50k', '10k', '2k'])
  // Its tip says what a line means, with no figure, as the row counts.
  expect(fresh.hover).toContain('<title>Dashed lines: a front-row pillar that reaches a line has used that many tokens, cache reads left out. Pillars further back stand higher.</title>')
  expect(layersOf(cached).hover).toContain('cache reads included.')
})

test('with the scale drawn the slots start right of its figures; with it off, or nobody standing, no level is drawn', () => {
  const two = [card('a', 3_000, { startedAt: 1 }), card('b', 800, { startedAt: 2 })]
  const scaled = layersOf(two)
  expect(pillars(scaled.picture + scaled.hover).map(p => p.from)[0]).toBe(48)
  const plain = layersOf(two, { ...PICTURE_BUILT_IN, scale: false })
  expect(pillars(plain.picture + plain.hover).map(p => p.from)[0]).toBe(24)
  expect(plain.picture.includes('class="levels"') || plain.hover.includes('levels-tip')).toBe(false)
  const empty = layersOf([])
  expect(empty.picture.includes('class="levels"') || empty.hover.includes('levels-tip')).toBe(false)
})

test('with 24 agents, with a count of those left out or without, no level\'s figure meets a slot or the count', () => {
  // Twenty-four running, tall and short, and six finished left out for the count.
  const standing = Array.from({ length: 24 }, (_, i) => card(`a${i}`, [9_000, 400, 2_100, 60][i % 4] ?? 0, { startedAt: 10 + i }))
  const done = Array.from({ length: 6 }, (_, i) => card(`d${i}`, 1_000, { startedAt: 1 + i, status: 'done', endedAt: 5 }))
  // With a count, and with 24 standing alone, where the first pillar has the first slot.
  for (const crowd of [[...standing, ...done], [...standing.slice(0, 23), ...done], standing]) {
    const { picture, hover } = layersOf(crowd)
    const count = /<g class="more">[^]*?<text x="([\d.]+)" y="([\d.]+)" text-anchor="end" class="lbl">(\+\d+)<\/text><\/g>/.exec(picture)
    expect(count !== null, `${crowd.length} agents`).toBe(crowd.length > 24)
    const letter = 0.62 * 11
    const countBox = count
      ? { left: Number(count[1]) - (count[3] ?? '').length * letter, right: Number(count[1]), top: Number(count[2]) - 0.76 * 11, bottom: Number(count[2]) + 0.3 * 11 }
      : { left: NaN, right: NaN, top: NaN, bottom: NaN }
    // The first slot: the count's, where there is one, else the first pillar's.
    const columns = pillars(picture + hover)
    const first = Math.min(...columns.map(p => p.from)) - (count ? (columns[0]?.to ?? 0) - (columns[0]?.from ?? 0) : 0)
    const levels = levelsIn(picture)
    expect(levels.length > 0).toBe(true)
    for (const level of levels.filter(l => l.word !== '')) {
      const box = { left: 14, right: 14 + level.word.length * letter, top: level.at - 0.76 * 11, bottom: level.at + 0.3 * 11 }
      expect(box.right < first, `${level.word} ends at ${box.right}, the first slot starts at ${first}`).toBe(true)
      const meets = box.left < countBox.right && countBox.left < box.right && box.top < countBox.bottom && countBox.top < box.bottom
      expect(meets, `${level.word} at ${box.top} to ${box.bottom}, the count at ${countBox.left} to ${countBox.right}, ${countBox.top} to ${countBox.bottom}`).toBe(false)
    }
  }
})

// ---------- the band's strip: bars against the measure ----------

test('the strip\'s bars stand against the measure of the tallest, in whole units, with no level, tip or motion', ON, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // 110 tokens a step: 110, 440 and 990 against the 10k measure.
  for (const [name, steps] of [['one', 1], ['four', 4], ['nine', 9]] as const) {
    await spawn($, name)
    for (let k = 0; k < steps; k++) await step($, name)
  }
  const band = await $.ui.mount(bandOn('desktop'))
  const svg = (await pictureOf(band))?.source ?? ''
  const heights = bars(svg).map(b => b.h)
  expect(heights).toEqual([110, 440, 990].map(t => Math.round(3 + 23 * Math.sqrt(t / 10_000))))
  // The tallest is far short of the strip's top: the bars are not drawn against the tallest.
  expect(Math.max(...heights) < 26).toBe(true)
  await band.unmount()
  // Every demo's strip: no level, no tip, no hit area, nothing that moves.
  const shown = await $.ui.mount(bandOn('desktop'))
  for (const scenario of ['mixed', 'failed', 'quiet', 'nested', 'crowd', 'workflow', 'background']) {
    await command($, 'skyggn-demo', scenario)
    const strip = (await pictureOf(shown))?.source ?? ''
    expect(bars(strip).length > 0, scenario).toBe(true)
    for (const b of bars(strip)) expect(Number.isInteger(b.h) && Number.isInteger(b.y), `${scenario}: ${b.y} ${b.h}`).toBe(true)
    expect(/class="lv"|class="levels"|stroke-dasharray="3 3"/.test(strip), scenario).toBe(false)
    expect(/<title>|class="readout"|fill-opacity="0"/.test(strip), scenario).toBe(false)
    expect(MOTION.test(strip), `${scenario}: ${MOTION.exec(strip)?.[0]}`).toBe(false)
  }
  await shown.unmount()
})

// The strip counts every token, cache reads among them: each step here reads 1,000 tokens from the
// cache beside its 110.
test('the strip\'s bars stand by all their tokens, cache reads among them', ON, async ($, on) => {
  engine((event: string, ...rest: any[]) => {
    if (event !== 'turn.step') return (on as any)(event, ...rest)
    return on(event, async function* (_: any, e: any) {
      const usage = { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0, model: e.model }
      return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage }
    })
  })
  await start($, 'desktop')
  // 1,110 tokens a step: 1,110, 4,440 and 9,990 against the 10k measure.
  for (const [name, steps] of [['one', 1], ['four', 4], ['nine', 9]] as const) {
    await spawn($, name)
    for (let k = 0; k < steps; k++) await step($, name)
  }
  const band = await $.ui.mount(bandOn('desktop'))
  const heights = bars((await pictureOf(band))?.source ?? '').map(b => b.h)
  expect(heights).toEqual([1110, 4440, 9990].map(t => Math.round(3 + 23 * Math.sqrt(t / 10_000))))
  await band.unmount()
})
