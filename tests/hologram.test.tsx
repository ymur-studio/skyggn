// The hologram's own rules, read off the SVG the pane draws: how its text is set and fitted,
// which color it gives a model, the lanes that keep one thing from printing over another, who
// stands on a crowded floor, what moves, what height means, who is named, and what hovering shows.
import { expect, test } from 'claude-code/testing'

import { dropShared, HOLOGRAM_ALT, hologramLayers, joinLayers, lookOf, PALETTE_NAMES, PICTURE_BUILT_IN, shownTime } from '../mod/hooks/register'
import type { HologramLayers, PictureSet } from '../mod/hooks/register'
import { demoCards, demoRuns, demoTasks, SCENARIOS } from '../mod/hooks/scenarios'
import { command, engine, paneOn, start } from './harness'
import { paneLayers } from './picture-layers'

// The runner has it, the mod's types don't: a mod has no console.
declare const console: { log: (line: string) => void }

const MINUTE = 60 * 1000
const HEX = /^#[0-9a-f]{6}$/
// A letter's width as a share of its font size, in a monospace face: what the mod fits text by.
const LETTER = 0.62
// How far a workflow's caption keeps from each end of its bracket.
const CAPTION_PAD = 4.5
// The most pillars the floor holds, the stub for the rest among them.
const FLOOR = 24
// The most characters an Svg's source may hold.
const SVG_LIMIT = 131072
// Anything that moves by itself: a CSS animation (CSS reads its words in any case), SMIL (an
// `<animate…>` or a `<set>`), or a class named for motion.
const MOTION = /@keyframes|animation|<animate|<set\b|class="[^"]*\b(flow|ring|spark|pulse|ripple)\b/i
const TEXT_CLASSES = ['hd', 'st', 'lbl', 'lv', 'dim', 'wf', 'nm', 'ro']
// The hologram's width, and how close to its edge a name's plate may come.
const WIDTH = 460
const FRAME = 8
// The most letters a name on a plate may have.
const NAME_LETTERS = 22
// How far the header's text keeps from each side, and the readout's with it.
const MARGIN = 16
// The SVG writes its measures to a tenth, so two that should agree can differ by this much.
const NEAR = 0.2

const spawn = ($: any, description: string, more: object = {}) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...more,
  })

// Each step carries the same tokens, so an agent's steps set its pillar's height.
async function step($: any, agentId: string, model = 'claude-sonnet-5-5', times = 1) {
  for (let index = 0; index < times; index++) {
    for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index, model, messageCount: 3, agentId })) void _
  }
}

const end = ($: any, agentId: string, reason: string) =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: reason === 'aborted', reason })

// A workflow of `count` agents, named `<name>-1` and up.
async function workflow($: any, name: string, count: number, more: object = {}) {
  await $.tool.call({ tool: 'Workflow', name, tool_use_id: `tu-${name}` })
  for (let i = 1; i <= count; i++) await spawn($, `${name}-${i}`, { tool_use_id: `tu-${name}`, workflow: { runId: `wf_${name}`, agentIndex: i }, ...more })
}

const shell = ($: any, description: string) => $.tool.call({ tool: 'Bash', command: 'sleep 9', description, run_in_background: true })

// The engine's word of how a background task ended. The kit names a task after its description.
const notify = ($: any, id: string, status: string) =>
  $.prompt.submit({ text: `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n<summary>x</summary>\n</task-notification>`, wait: false, origin: { kind: 'task-notification' } })

// The whole picture the pane draws, as one Svg source.
async function svgOf(pane: any): Promise<string> {
  return (await paneLayers(pane)).joined
}

// What the pane draws on Desktop right now.
async function drawn($: any): Promise<string> {
  const pane = await $.ui.mount(paneOn('desktop'))
  const svg = await svgOf(pane)
  await pane.unmount()
  return svg
}

// The empty hologram, then each demo's, as [name, svg].
async function everyHologram($: any): Promise<[string, string][]> {
  const pane = await $.ui.mount(paneOn('desktop'))
  const out: [string, string][] = [['empty', await svgOf(pane)]]
  for (const { id } of SCENARIOS) {
    await command($, 'skyggn-demo', id)
    out.push([id, await svgOf(pane)])
  }
  await pane.unmount()
  return out
}

// A text class's rule in the style block, as a renderer reads it. A property left out reads as NaN.
function textStyle(svg: string, name: string): { family: string; size: number; weight: number; spacing: number } {
  const rule = new RegExp(`\\.${name}\\{([^}]*)\\}`).exec(svg)?.[1] ?? ''
  const value = (property: string) => new RegExp(`(?:^|;)${property}:([^;]+)`).exec(rule)?.[1] ?? ''
  const px = (property: string) => Number(/^(-?[\d.]+)px$/.exec(value(property))?.[1])
  return { family: value('font-family'), size: px('font-size'), weight: Number(value('font-weight') || NaN), spacing: px('letter-spacing') }
}

function letterWidth(svg: string, name: string): number {
  const { size, spacing } = textStyle(svg, name)
  return LETTER * size + spacing
}

// The scripts set full-width: a renderer draws each of their glyphs as wide as the font's size.
const FULL_WIDTH = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff01-\uff60\uffe0-\uffe6]/

// How wide a text of some class is drawn: a full-width glyph takes the font's size, any other a letter's width.
function drawnWidth(svg: string, name: string, text: string): number {
  const { size, spacing } = textStyle(svg, name)
  return [...text].reduce((sum, ch) => sum + (FULL_WIDTH.test(ch) ? size : LETTER * size) + spacing, 0)
}

// How far below its baseline a text class can reach: the tail of a g or a y.
function tail(svg: string, name: string): number {
  return 0.3 * textStyle(svg, name).size
}

// And how far above it: the top of a d or an l.
function rise(svg: string, name: string): number {
  return 0.76 * textStyle(svg, name).size
}

type Box = { left: number; right: number; top: number; bottom: number }

const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

type Pillar = {
  tip: string; name: string; state: string; id: string; depth: number; fade: number; color: string
  x: number; y: number; w: number; h: number; mark?: { x: number; y: number }
  // The column that answers the pointer, the faded group's markup, its name's markup (outside
  // the fade), and the readout's.
  column: Box; markup: string; label: string; readout: string
}

// Each pillar in the order drawn, back to front. A pillar is drawn twice over: its body in the
// picture (the group that fades with the pillar itself inside, its row, its color, its front face,
// a failure's mark, then its name if it has one, outside the fade), and in the hover layer the
// group that takes the hover (its tip, the unseen rect over its column, its readout, hidden), in
// the same order. Anything shaped otherwise is not read as a pillar, so the tests that count
// pillars catch it, and so do they when the two counts differ.
function pillars(svg: string): Pillar[] {
  const bodies = [...svg.matchAll(/<g class="body depth-(\d)">\n<g opacity="([\d.]+)">\n([^]*?)<\/g>\n(<text [^>]*class="lbl"[^>]*>[^<]*<\/text>)?<\/g>/g)]
  const tips = [...svg.matchAll(/<g class="pillar depth-(\d)" id="(pillar-\d+)"><title>([^<]*)<\/title>\n<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="#000" fill-opacity="0"\/>\n<g class="readout" display="none">([^]*?)<\/g><\/g>/g)]
  if (bodies.length !== tips.length) return []
  return tips.map((m, k) => {
    const body = bodies[k] ?? []
    const markup = body[3] ?? ''
    const tip = m[3] ?? ''
    const said = tip.replace(/^DEMO · /, '').replace(/ · spawned by [^]*$/, '').split(' · ')
    const face = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(markup)
    const mark = /class="fail-mark" transform="translate\(([\d.]+) ([\d.]+)\)"/.exec(markup)
    return {
      tip, name: said[0] ?? '', state: said[said.length - 1] ?? '', id: m[2] ?? '', depth: body[1] === m[1] ? Number(m[1]) : NaN, fade: Number(body[2]),
      color: /<polygon[^>]*?\sfill="(#[0-9a-f]{6})"/.exec(markup)?.[1] ?? '',
      x: Number(face?.[1]), y: Number(face?.[2]), w: Number(face?.[3]), h: Number(face?.[4]),
      mark: mark ? { x: Number(mark[1]), y: Number(mark[2]) } : undefined,
      column: { left: Number(m[4]), right: Number(m[4]) + Number(m[6]), top: Number(m[5]), bottom: Number(m[5]) + Number(m[7]) },
      markup, label: body[4] ?? '', readout: m[8] ?? '',
    }
  })
}

const pillarOf = (svg: string, name: string): Pillar | undefined => pillars(svg).find(p => p.name === name)

// The plain names under the pillars, left to right: each in its pillar's own group, outside its fade.
function names(svg: string): { x: number; y: number; text: string }[] {
  return pillars(svg)
    .flatMap(p => {
      const m = /^<text x="([\d.]+)" y="([\d.]+)" text-anchor="middle" class="lbl"(?: style="[^"]*")?>([^<]*)<\/text>$/.exec(p.label)
      return m ? [{ x: Number(m[1]), y: Number(m[2]), text: m[3] ?? '' }] : []
    })
    .sort((a, b) => a.x - b.x)
}

type Plate = Box & { tip: string; text: string; lead: string; name: string; color: string; at: number; baseline: number; index: number }

// What a plate leads with: the rows' mark of its state, or the state's word where the palette's
// color for it is a gray.
const LEAD = /^(?:[✕◌] |failed |quiet )/

// The names on plates, left to right: whose it is (by the tip over it, in the hover layer, which
// stands over the plate's own box), what it reads (all of it, the mark it leads with, and the name
// after that), its color, the plate's box, where the text is centered and stands, and where in the
// SVG it is drawn.
function plates(svg: string): Plate[] {
  const each = /<g class="name"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*\/><text x="([\d.]+)" y="([\d.]+)" text-anchor="middle" class="nm" fill="(#[0-9a-f]{6})" style="fill:\7">([^<]*)<\/text><\/g>/g
  const tips = [...svg.matchAll(/<g class="name-tip"><title>([^<]*)<\/title><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*\/><\/g>/g)]
  return [...svg.matchAll(each)]
    .map(m => ({
      tip: tips.find(t => [1, 2, 3, 4].every(k => Math.abs(Number(t[k + 1]) - Number(m[k])) <= NEAR))?.[1] ?? '',
      left: Number(m[1]), top: Number(m[2]), right: Number(m[1]) + Number(m[3]), bottom: Number(m[2]) + Number(m[4]),
      at: Number(m[5]), baseline: Number(m[6]), color: m[7] ?? '', text: m[8] ?? '', index: m.index ?? -1,
      lead: LEAD.exec(m[8] ?? '')?.[0] ?? '', name: (m[8] ?? '').replace(LEAD, ''),
    }))
    .sort((a, b) => a.left - b.left)
}

const plateOf = (svg: string, name: string): Plate | undefined => plates(svg).find(p => p.tip.replace(/^DEMO · /, '').startsWith(`${name} · `))

// The leaders: thin lines from a pillar's foot down to its name's plate.
function leaders(svg: string): { x: number; from: number; to: number; color: string }[] {
  return [...svg.matchAll(/<path class="leader" d="M([\d.]+) ([\d.]+)V([\d.]+)" stroke="(#[0-9a-f]{6})"/g)].map(m => ({ x: Number(m[1]), from: Number(m[2]), to: Number(m[3]), color: m[4] ?? '' }))
}

type Readout = { band: Box; plate: string; who: string; whoAt: Point; ink: string; said: string; saidEnd: Point }

// A pillar's readout, as hovering would show it: the band over its column, the plate's path,
// the name with where it starts and its color, the facts with where they end.
function readoutOf(p: Pillar): Readout | undefined {
  const m = /^<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="#[0-9a-f]{6}" fill-opacity="0\.\d+"\/><path d="([^"]*)" fill="#[0-9a-f]{6}"\/><text x="([\d.]+)" y="([\d.]+)" class="nm" fill="(#[0-9a-f]{6})" style="fill:\8">([^<]*)<\/text><text x="([\d.]+)" y="([\d.]+)" text-anchor="end" class="ro">([^<]*)<\/text>$/.exec(p.readout)
  if (!m) return undefined
  return {
    band: { left: Number(m[1]), right: Number(m[1]) + Number(m[3]), top: Number(m[2]), bottom: Number(m[2]) + Number(m[4]) },
    plate: m[5] ?? '', whoAt: { x: Number(m[6]), y: Number(m[7]) }, ink: m[8] ?? '', who: m[9] ?? '',
    saidEnd: { x: Number(m[10]), y: Number(m[11]) }, said: m[12] ?? '',
  }
}

// What a pillar's readout says, as [name, facts].
function reads(svg: string, name: string): [string, string] {
  const readout = pillars(svg).flatMap(p => (p.name === name ? [readoutOf(p)] : []))[0]
  return [readout?.who ?? '', readout?.said ?? '']
}

type Bracket = { title: string; left: number; right: number; line: number; caption: string; at: number; baseline: number }

// Each workflow's bracket, left to right: what hovering it says (the tip over it in the hover
// layer, over the bracket's own span), its two ends, its line, and the caption on that line with
// where it is centered. No caption reads as ''.
function brackets(svg: string): Bracket[] {
  const each = /<g class="run-bracket">([^]*?)<\/g>/g
  const tips = [...svg.matchAll(/<g class="run-tip"><title>([^<]*)<\/title><rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)]
  return [...svg.matchAll(each)]
    .map(m => {
      const path = /<path d="M([\d.]+) [\d.]+V([\d.]+)[^"]*H([\d.]+)V[\d.]+"/.exec(m[1] ?? '')
      const text = /<text x="([\d.]+)" y="([\d.]+)" text-anchor="middle" class="wf"[^>]*>((?:<tspan[^>]*>[^<]*<\/tspan>)*)<\/text>/.exec(m[1] ?? '')
      const left = Number(path?.[1])
      const right = Number(path?.[3])
      const title = tips.find(t => Math.abs(Number(t[2]) - left) <= NEAR && Math.abs(Number(t[2]) + Number(t[3]) - right) <= NEAR)?.[1] ?? ''
      return { title, left, line: Number(path?.[2]), right, caption: (text?.[3] ?? '').replace(/<[^>]+>/g, ''), at: Number(text?.[1]), baseline: Number(text?.[2]) }
    })
    .sort((a, b) => a.left - b.left)
}

// A caption's two ends, by the width the mod fits it with.
function captionSpan(svg: string, b: Bracket): [number, number] {
  const half = (b.caption.length * letterWidth(svg, 'wf')) / 2
  return [b.at - half, b.at + half]
}

type Point = { x: number; y: number }

// Each arc: the strokes that draw it, whether it holds a tip, and where it starts, peaks and ends.
function arcs(svg: string): { hasTitle: boolean; strokes: { d: string; width: number; opacity: number }[]; from: Point; lift: number; to: Point }[] {
  const each = /<g class="link">([^]*?)<\/g>/g
  return [...svg.matchAll(each)].map(m => {
    const strokes = [...(m[1] ?? '').matchAll(/<path d="([^"]*)"[^>]*\sstroke-opacity="([\d.]+)" stroke-width="([\d.]+)"/g)].map(p => ({ d: p[1] ?? '', opacity: Number(p[2]), width: Number(p[3]) }))
    const at = (/^M([\d.]+) ([\d.]+)C[\d.]+ ([\d.]+) [\d.]+ [\d.]+ ([\d.]+) ([\d.]+)$/.exec(strokes[0]?.d ?? '') ?? []).map(Number)
    return { hasTitle: (m[1] ?? '').includes('<title>'), strokes, from: { x: at[1] ?? NaN, y: at[2] ?? NaN }, lift: at[3] ?? NaN, to: { x: at[4] ?? NaN, y: at[5] ?? NaN } }
  })
}

// Who spawned whom, as each spawned agent's own tip says it, left to right: `<parent> spawned <name>`.
function spawnedBy(svg: string): string[] {
  return pillars(svg)
    .sort((a, b) => a.x - b.x)
    .flatMap(p => {
      const parent = / · spawned by ([^]*)$/.exec(p.tip)?.[1]
      return parent === undefined ? [] : [`${parent} spawned ${p.name}`]
    })
}

// The background tasks' chips, left to right, and the note beside them.
function chips(svg: string): { x: number; y: number }[] {
  return [...svg.matchAll(/<rect class="task" x="([\d.]+)" y="([\d.]+)" width="9" height="9"/g)].map(m => ({ x: Number(m[1]), y: Number(m[2]) }))
}

// What hovering each chip says, left to right: the tip over it in the hover layer.
function chipTips(svg: string): string[] {
  return [...svg.matchAll(/<g class="task-tip"><title>([^<]*)<\/title>/g)].map(m => m[1] ?? '')
}

// The count that stands for the tasks with no chip: what hovering it says, what it reads, and where it starts and stands.
function moreTasks(svg: string): { title: string; text: string; x: number; y: number } | undefined {
  const m = /<g class="more-tasks"><text x="([\d.]+)" y="([\d.]+)" class="lbl">([^<]*)<\/text><\/g>/.exec(svg)
  const title = /<g class="more-tasks-tip"><title>([^<]*)<\/title>/.exec(svg)?.[1] ?? ''
  return m ? { title, x: Number(m[1]), y: Number(m[2]), text: m[3] ?? '' } : undefined
}

// The note that ends the tasks' lane: how many run. Behind a count it starts with a `·`.
function taskNote(svg: string): { x: number; y: number; text: string } | undefined {
  const m = /<text x="([\d.]+)" y="([\d.]+)" class="lbl">((?:· )?\d+ tasks? running)<\/text>/.exec(svg)
  return m ? { x: Number(m[1]), y: Number(m[2]), text: m[3] ?? '' } : undefined
}

// The stub that stands for the agents left out: what hovering it says, what it reads, and where that ends and stands.
function stub(svg: string): { title: string; text: string; end: number; baseline: number } | undefined {
  const m = /<g class="more">[^]*?<text x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]*)<\/text><\/g>/.exec(svg)
  const title = /<g class="more-tip"><title>([^<]*)<\/title>/.exec(svg)?.[1] ?? ''
  return m ? { title, end: Number(m[1]), baseline: Number(m[2]), text: m[3] ?? '' } : undefined
}

// A name as the markup holds it.
const escaped = (name: string) => name.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// The header's counts, as one line of text.
function counts(svg: string): string {
  return (/class="st">([^]*?)<\/text>/.exec(svg)?.[1] ?? '').replace(/<[^>]+>/g, '')
}

// Where the header's text ends, the tail of a letter included.
function headerFloor(svg: string): number {
  return Number(/<text x="16" y="([\d.]+)" class="hd"/.exec(svg)?.[1]) + tail(svg, 'hd')
}

// Ten demos, each drawn as a hologram: too many for a busy machine in a test's usual five seconds.
test('no hologram sets its text with the font shorthand', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const all = await everyHologram($)
  expect(all.length).toBe(SCENARIOS.length + 1)
  for (const [name, svg] of all) {
    expect(svg.startsWith('<svg'), name).toBe(true)
    expect(/\bfont\s*:/.test(svg), `${name} holds a font shorthand`).toBe(false)
  }
})

test('every text in the hologram names its face, size, weight and spacing', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const used = new Set<string>()
  for (const [name, svg] of await everyHologram($)) {
    for (const tag of svg.match(/<text\b[^>]*>/g) ?? []) {
      const cls = /\sclass="([^"]+)"/.exec(tag)?.[1] ?? ''
      expect(cls !== '', `a text with no class in ${name}`).toBe(true)
      used.add(cls)
      const style = textStyle(svg, cls)
      expect(style.family.endsWith('monospace'), `${cls} in ${name}: face ${style.family}`).toBe(true)
      // Nothing smaller: below this the names are hard to read at the size Desktop draws them.
      expect(style.size >= 11, `${cls} in ${name}: size ${style.size}`).toBe(true)
      expect(style.weight >= 100, `${cls} in ${name}: weight ${style.weight}`).toBe(true)
      expect(style.spacing >= 0, `${cls} in ${name}: spacing ${style.spacing}`).toBe(true)
    }
  }
  // The demos between them draw every kind of text, so none went unchecked.
  for (const cls of TEXT_CLASSES) expect(used.has(cls), cls).toBe(true)
})

// The room two names side by side keep between them, in the markup's units: under half a letter.
const NAME_GAP = 3

test('a name is cut to what its slot holds, less a small gap so two names never touch', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneOn('desktop'))
  let spawned = 0
  // Three wide slots, then eight narrow ones: the most that are named.
  for (const count of [3, 8]) {
    while (spawned < count) await spawn($, `Agent ${spawned++} with a name far longer than any slot on the floor could ever hold`)
    const svg = await svgOf(pane)
    const shown = names(svg)
    expect(shown.length).toBe(count)
    const slot = (shown[1]?.x ?? 0) - (shown[0]?.x ?? 0)
    const letter = letterWidth(svg, 'lbl')
    for (const { text } of shown) {
      expect(text.endsWith('…'), text).toBe(true)
      expect(text.length * letter + NAME_GAP <= slot, `"${text}" and a gap in ${slot}`).toBe(true)
      expect((text.length + 1) * letter + NAME_GAP > slot, `"${text}" is shorter than ${slot} allows`).toBe(true)
    }
  }
  await pane.unmount()
})

test('a workflow caption sits on its bracket, cut to the room between its ends', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // As long as a kept name gets: longer ones lose their tails where they enter.
  const name = 'a-workflow-name-that-goes-on-and-on-far-past-its-floor'
  await workflow($, name, 12)
  for (let i = 1; i <= 8; i++) await end($, `${name}-${i}`, 'answer')
  for (let i = 9; i <= 10; i++) await end($, `${name}-${i}`, 'error')

  const svg = await drawn($)
  const [b] = brackets(svg)
  if (!b) throw new Error('no bracket drawn')
  // A long count: the name gives up exactly the room the count takes.
  expect(b.caption.endsWith('… 10/12 ✕2'), b.caption).toBe(true)
  const room = b.right - b.left - 2 * CAPTION_PAD
  const letter = letterWidth(svg, 'wf')
  expect(b.caption.length * letter <= room, `"${b.caption}" in ${room}`).toBe(true)
  expect((b.caption.length + 1) * letter > room, `"${b.caption}" is shorter than ${room} allows`).toBe(true)
  // On the line, not under it: the line runs through the middle of the letters.
  const { size } = textStyle(svg, 'wf')
  expect(b.baseline > b.line && b.baseline - size < b.line, `baseline ${b.baseline}, line ${b.line}`).toBe(true)
  // Hovering gives the whole of it.
  expect(b.title).toBe(`${name} 10/12 ✕2`)
})

test('two workflows side by side each keep their caption inside their own bracket', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (const loose of ['plan', 'lint', 'docs']) await spawn($, loose)
  await workflow($, 'nightly-security-audit-of-everything', 3)
  await workflow($, 'upgrade-every-dependency', 1)

  const svg = await drawn($)
  const [wide, narrow] = brackets(svg)
  if (!wide || !narrow) throw new Error('two brackets expected')
  expect(brackets(svg).length).toBe(2)
  // With room, the clipped name and the count. With less, the count alone.
  expect(/^nightly-secur.*… 0\/3$/.test(wide.caption), wide.caption).toBe(true)
  expect(narrow.caption).toBe('0/1')
  expect(wide.title).toBe('nightly-security-audit-of-everything 0/3')
  expect(narrow.title).toBe('upgrade-every-dependency 0/1')
  for (const b of [wide, narrow]) {
    const [from, to] = captionSpan(svg, b)
    expect(from >= b.left + CAPTION_PAD && to <= b.right - CAPTION_PAD, `"${b.caption}" spans ${from} to ${to}, its bracket ${b.left} to ${b.right}`).toBe(true)
  }
  // One lane for both, and no shared floor.
  expect(narrow.baseline).toBe(wide.baseline)
  expect(wide.right < narrow.left, `${wide.right} against ${narrow.left}`).toBe(true)
})

test('a bracket reaches for the room its caption needs, and stops short of the next slot', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await spawn($, 'plan')
  await workflow($, 'upgrade-dependency', 1)

  // One pillar wide, yet the whole caption is there: the bracket grew to hold it.
  const alone = await drawn($)
  const [fits] = brackets(alone)
  const under = pillarOf(alone, 'upgrade-dependency-1')
  if (!fits || !under) throw new Error('a bracket under a pillar expected')
  expect(fits.caption).toBe('upgrade-dependency 0/1')
  expect(fits.right - fits.left > 5 * under.w, `${fits.left} to ${fits.right} under a pillar ${under.w} wide`).toBe(true)

  // A second workflow takes floor: both names are cut now, and the brackets still stand apart.
  await workflow($, 'verify-every-single-service', 1)
  const svg = await drawn($)
  const pair = brackets(svg)
  expect(pair.map(b => b.caption)).toEqual(['upgrade-d… 0/1', 'verify-ev… 0/1'])
  expect((pair[1]?.left ?? 0) - (pair[0]?.right ?? 0) >= 10, `${pair[0]?.right} against ${pair[1]?.left}`).toBe(true)
  pair.forEach((b, i) => {
    const [from, to] = captionSpan(svg, b)
    expect(from >= b.left + CAPTION_PAD && to <= b.right - CAPTION_PAD, `"${b.caption}" spans ${from} to ${to}, its bracket ${b.left} to ${b.right}`).toBe(true)
    // Each still stands under its own pillar.
    const mine = pillarOf(svg, `${b.title.split(' ')[0]}-1`)
    expect(mine !== undefined && b.left < mine.x && b.right > mine.x + mine.w, `bracket ${i}`).toBe(true)
  })
})

test('a bracket with no room for its count keeps only what hovering says', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (let i = 0; i < FLOOR - 6; i++) await spawn($, `loose-${i}`)
  await workflow($, 'solo', 1)
  await workflow($, 'pair', 2)
  await workflow($, 'trio', 3)
  await end($, 'pair-1', 'answer')
  await end($, 'trio-1', 'error')

  const svg = await drawn($)
  const [pair, solo, trio] = brackets(svg)
  if (!pair || !solo || !trio) throw new Error('three brackets expected')
  // One slot in 24 has no room for a count at all, nor two beside the scale's column.
  expect(solo.caption).toBe('')
  expect(solo.title).toBe('solo 0/1')
  expect(pair.caption).toBe('')
  expect(pair.title).toBe('pair 1/2')
  // Three slots hold the count, but not the failures after it. Hovering still says them.
  expect(trio.caption).toBe('1/3')
  expect(trio.title).toBe('trio 1/3 ✕1')
  const all = brackets(svg)
  all.forEach((b, i) => {
    const [from, to] = b.caption ? captionSpan(svg, b) : [b.left + CAPTION_PAD, b.right - CAPTION_PAD]
    expect(from >= b.left + CAPTION_PAD && to <= b.right - CAPTION_PAD, `"${b.caption}" in ${b.title}`).toBe(true)
    const next = all[i + 1]
    if (next) expect(b.right < next.left, `${b.title} runs into ${next.title}`).toBe(true)
  })
})

test('no two brackets share floor, however the workflows are mixed', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // Two workflows whose agents start in turn under one parent stand apart, each together.
  await spawn($, 'parent')
  await $.tool.call({ tool: 'Workflow', name: 'east', tool_use_id: 'tu-east' })
  await $.tool.call({ tool: 'Workflow', name: 'west', tool_use_id: 'tu-west' })
  for (let i = 1; i <= 3; i++) {
    await spawn($, `east-${i}`, { tool_use_id: 'tu-east', workflow: { runId: 'wf_east', agentIndex: i }, parentAgentId: 'parent' })
    await spawn($, `west-${i}`, { tool_use_id: 'tu-west', workflow: { runId: 'wf_west', agentIndex: i }, parentAgentId: 'parent' })
  }
  const apart = brackets(await drawn($))
  expect(apart.map(b => b.title)).toEqual(['east 0/3', 'west 0/3'])
  expect((apart[0]?.right ?? 0) < (apart[1]?.left ?? 0)).toBe(true)

  expect(apart.map(b => b.caption)).toEqual(['east 0/3', 'west 0/3'])

  // A workflow started from inside another breaks the outer bracket where it stands.
  await workflow($, 'inner', 2, { parentAgentId: 'east-1' })
  const nested = brackets(await drawn($))
  expect(nested.map(b => b.title)).toEqual(['east 0/3', 'inner 0/2', 'east 0/3', 'west 0/3'])
  nested.forEach((b, i) => {
    const next = nested[i + 1]
    if (next) expect(b.right < next.left, `${b.title} runs into ${next.title}`).toBe(true)
  })
  // Parted in two, the outer workflow says its name and count once, on its wider part: said on
  // both, it would read as two workflows of three agents each. The other part keeps its tip.
  expect(nested.map(b => b.caption)).toEqual(['', 'inner 0/2', 'east 0/3', 'west 0/3'])
  const [bare, , said] = nested
  expect(bare !== undefined && said !== undefined && said.right - said.left > bare.right - bare.left).toBe(true)
})

test('a workflow parted into equal halves says its name and count on the first', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await spawn($, 'parent')
  await $.tool.call({ tool: 'Workflow', name: 'est', tool_use_id: 'tu-est' })
  for (let i = 1; i <= 2; i++) await spawn($, `est-${i}`, { tool_use_id: 'tu-est', workflow: { runId: 'wf_est', agentIndex: i }, parentAgentId: 'parent' })
  await workflow($, 'inner', 2, { parentAgentId: 'est-1' })
  const parted = brackets(await drawn($))
  expect(parted.map(b => b.title)).toEqual(['est 0/2', 'inner 0/2', 'est 0/2'])
  expect(parted.map(b => b.caption)).toEqual(['est 0/2', 'inner 0/2', ''])
  // One agent of it ends: every part's tip moves on, and so does the one caption.
  await end($, 'est-2', 'answer')
  const later = brackets(await drawn($))
  expect(later.map(b => b.title)).toEqual(['est 1/2', 'inner 0/2', 'est 1/2'])
  expect(later.map(b => b.caption)).toEqual(['est 1/2', 'inner 0/2', ''])
})

test('a failure\'s mark stays clear of the header, even on the tallest pillar', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await spawn($, 'small')
  await step($, 'small')
  await spawn($, 'tall')
  await step($, 'tall', 'claude-sonnet-5-5', 6)
  await end($, 'tall', 'error')

  const svg = await drawn($)
  const tall = pillarOf(svg, 'tall')
  const small = pillarOf(svg, 'small')
  if (!tall?.mark || !small) throw new Error('the failed pillar has no mark')
  expect(tall.h > small.h).toBe(true)
  // The mark is a ring 7 wide with a 1.5 stroke.
  const top = tall.mark.y - 7.75
  expect(top > headerFloor(svg), `the mark starts at ${top}, the header ends at ${headerFloor(svg)}`).toBe(true)
})

test('a tall pillar in a back row stays clear of the header too', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await spawn($, 'front')
  await step($, 'front')
  await spawn($, 'middle', { parentAgentId: 'front' })
  await step($, 'middle')
  await spawn($, 'back', { parentAgentId: 'middle' })
  await step($, 'back', 'claude-sonnet-5-5', 9)
  await end($, 'back', 'error')

  const svg = await drawn($)
  const back = pillarOf(svg, 'back')
  if (!back?.mark) throw new Error('the failed pillar has no mark')
  expect(back.depth).toBe(2)
  expect(back.mark.y - 7.75 > headerFloor(svg), `the mark starts at ${back.mark.y - 7.75}`).toBe(true)
  for (const p of pillars(svg)) expect(p.y > headerFloor(svg), `${p.name} starts at ${p.y}`).toBe(true)
})

test('agents with equal tokens stand equally tall, whatever row they stand in', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await spawn($, 'front')
  await step($, 'front')
  await spawn($, 'middle', { parentAgentId: 'front' })
  await step($, 'middle', 'claude-sonnet-5-5', 2)
  await spawn($, 'back', { parentAgentId: 'middle' })
  await step($, 'back')

  const svg = await drawn($)
  const [front, middle, back] = ['front', 'middle', 'back'].map(name => pillarOf(svg, name))
  if (!front || !middle || !back) throw new Error('three pillars expected')
  expect([front.depth, middle.depth, back.depth]).toEqual([0, 1, 2])
  expect(back.h).toBe(front.h)
  expect(middle.h > front.h, 'twice the tokens stands taller').toBe(true)
  // Depth still shows: further back is narrower, and stands higher up the floor.
  expect(back.w < middle.w && middle.w < front.w).toBe(true)
  expect(back.y + back.h < middle.y + middle.h && middle.y + middle.h < front.y + front.h).toBe(true)
})

test('background tasks keep a lane no bracket or caption crosses, with the note after the last chip', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // A workflow alone, so its bracket starts at the far left, above the chips.
  await workflow($, 'nightly-audit', 4)
  for (let i = 0; i < 6; i++) await shell($, `job-${i}`)

  const svg = await drawn($)
  const [b] = brackets(svg)
  const row = chips(svg)
  const note = taskNote(svg)
  const last = row[row.length - 1]
  const label = names(svg)[0]
  if (!b || !last || !note || !label) throw new Error('a bracket, six chips, a note and names expected')
  expect(row.length).toBe(6)
  expect(note.text).toBe('6 tasks running')
  // Three lanes, top to bottom: the names, the bracket with its caption, the tasks.
  expect(label.y + tail(svg, 'lbl') < b.line - 5, `names end at ${label.y + tail(svg, 'lbl')}, the bracket starts at ${b.line - 5}`).toBe(true)
  for (const chip of row) expect(chip.y > b.baseline + tail(svg, 'wf'), `a chip at ${chip.y}, the caption ends at ${b.baseline + tail(svg, 'wf')}`).toBe(true)
  // The note stands after the last chip, on the chips' own line.
  expect(note.x > last.x + 9, `the note at ${note.x}, the last chip ends at ${last.x + 9}`).toBe(true)
  expect(note.y > last.y && note.y <= last.y + 9, `the note's baseline ${note.y}, the chips from ${last.y}`).toBe(true)
})

test('past twenty tasks the chips that stay are the ones to watch, and a count of the rest stands before the note', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await spawn($, 'a1')
  // A server started first and still running, then twenty jobs that have all finished.
  await shell($, 'dev server')
  for (let i = 1; i <= 20; i++) {
    await shell($, `job-${i}`)
    await notify($, `job-${i}`, 'completed')
  }
  const svg = await drawn($)
  // Twenty chips, in the order the tasks started: the running one first, and the oldest finished one left out.
  expect(chips(svg).length).toBe(20)
  expect(chipTips(svg).map(tip => tip.split(' · ')[0])).toEqual(['dev server', ...Array.from({ length: 19 }, (_, i) => `job-${i + 2}`)])
  // A running task's tip tells no time, which only the clock would move; a finished one's says how long it ran.
  expect(chipTips(svg)[0]).toBe('dev server · shell · running')
  expect(chipTips(svg)[1]).toBe('job-2 · shell · 0s · done')
  const [row, more, note] = [chips(svg), moreTasks(svg), taskNote(svg)]
  const last = row[row.length - 1]
  if (!more || !note || !last) throw new Error('twenty chips, a count and a note expected')
  // The count and the note are two figures, so a `·` stands between them: `+1 · 1 task running`.
  expect([more.text, more.title, note.text]).toEqual(['+1', '1 task not drawn', '· 1 task running'])
  // On the chips' own line: the count a little after the last chip, the note a letter after the count.
  const letter = letterWidth(svg, 'lbl')
  expect(more.x > last.x + 9 && more.y === note.y, `the count at ${more.x}, the last chip ends at ${last.x + 9}`).toBe(true)
  expect(Math.abs(note.x - (more.x + (more.text.length + 1) * letter)) <= NEAR, `the note at ${note.x}, the count from ${more.x}`).toBe(true)
  expect(note.x + note.text.length * letter < WIDTH - FRAME, `the note ends at ${note.x + note.text.length * letter}`).toBe(true)

  // More running and failed ones than that: the failed and the running come first, then the newest finished.
  for (let i = 1; i <= 4; i++) await shell($, `late-${i}`)
  for (const i of [3, 4]) await notify($, `late-${i}`, 'failed')
  const crowded = await drawn($)
  expect(chipTips(crowded).map(tip => tip.split(' · ')[0])).toEqual(['dev server', ...Array.from({ length: 15 }, (_, i) => `job-${i + 6}`), 'late-1', 'late-2', 'late-3', 'late-4'])
  expect(chipTips(crowded).filter(tip => / · (running|failed)$/.test(tip)).length).toBe(5)
  expect([moreTasks(crowded)?.text, moreTasks(crowded)?.title, taskNote(crowded)?.text]).toEqual(['+5', '5 tasks not drawn', '· 3 tasks running'])
})

test('twenty tasks or fewer each have a chip, and no count stands before the note', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (let i = 1; i <= 20; i++) await shell($, `job-${i}`)
  const svg = await drawn($)
  const [row, note] = [chips(svg), taskNote(svg)]
  const last = row[row.length - 1]
  if (!note || !last) throw new Error('twenty chips and a note expected')
  expect(row.length).toBe(20)
  expect(moreTasks(svg)).toBeUndefined()
  expect(svg.includes('more-tasks')).toBe(false)
  // The note stands right after the last chip, as it always has.
  expect(note.x).toBe(last.x + 9 + 7)
  expect(note.text).toBe('20 tasks running')
})

test('an arc joins each agent to the one it spawned in one thin stroke, and the spawned agent\'s tip names its parent', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await spawn($, 'Plan the move')
  await spawn($, 'Check <the> drift', { parentAgentId: 'Plan the move' })
  await spawn($, 'Scan indexes', { parentAgentId: 'Check <the> drift' })

  const svg = await drawn($)
  expect(spawnedBy(svg)).toEqual(['Plan the move spawned Check &lt;the&gt; drift', 'Check &lt;the&gt; drift spawned Scan indexes'])
  expect(pillarOf(svg, 'Plan the move')?.tip).toBe('Plan the move · sonnet 5.5 · running')
  const drawnArcs = arcs(svg)
  expect(drawnArcs.length).toBe(2)
  for (const { hasTitle, strokes } of drawnArcs) {
    // No tip and nothing unseen for the pointer: the arc is drawn, the tips are the pillars'.
    expect(hasTitle).toBe(false)
    expect(strokes.length).toBe(1)
    expect((strokes[0]?.opacity ?? 0) > 0.5 && (strokes[0]?.width ?? 9) < 2).toBe(true)
  }
})

test('an arc meets a failed pillar at the top of its mark, never across it', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await spawn($, 'parent')
  await step($, 'parent', 'claude-sonnet-5-5', 4)
  await spawn($, 'child', { parentAgentId: 'parent' })
  await step($, 'child')
  await spawn($, 'grandchild', { parentAgentId: 'child' })
  await step($, 'grandchild')
  await end($, 'parent', 'error')
  await end($, 'child', 'error')

  const svg = await drawn($)
  const [parent, child, grandchild] = ['parent', 'child', 'grandchild'].map(name => pillarOf(svg, name))
  const [first, second] = arcs(svg)
  if (!parent?.mark || !child?.mark || !grandchild || !first || !second) throw new Error('two marks and two arcs expected')
  // The mark is a ring 7 wide with a 1.5 stroke: the arc stops at its upper edge, give or take a rounding.
  const onTopOf = (at: Point, mark: Point) => at.x === mark.x && Math.abs(at.y - (mark.y - 7.75)) <= 0.1
  expect(onTopOf(first.from, parent.mark), `the arc leaves at ${first.from.y}, the mark is at ${parent.mark.y}`).toBe(true)
  expect(onTopOf(first.to, child.mark), `the arc arrives at ${first.to.y}, the mark is at ${child.mark.y}`).toBe(true)
  expect(second.from).toEqual(first.to)
  // A pillar with no mark is met at its own top, as ever.
  expect(second.to.y > grandchild.y - 0.18 * grandchild.w && second.to.y < grandchild.y, `the arc ends at ${second.to.y}, the pillar starts at ${grandchild.y}`).toBe(true)
  // And no arc climbs into the header.
  for (const arc of [first, second]) expect(Math.min(arc.lift, arc.from.y, arc.to.y) > headerFloor(svg), `an arc rises to ${arc.lift}`).toBe(true)
})

test('a spawned agent\'s tip cuts its parent\'s name to 40 letters, and says its own name whole', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const parent = 'Plan the migration of every service in the monorepo to the new database'
  const child = 'Check <staging> & production for schema drift, table by table by table'
  await spawn($, parent)
  await spawn($, child, { parentAgentId: parent })
  await spawn($, 'Scan', { parentAgentId: child })

  const svg = await drawn($)
  expect(parent.length > 40 && child.length > 40).toBe(true)
  // Cut first, then written as markup: 40 letters of the name, however many characters those take.
  expect(cut(child, 40)).toBe('Check <staging> & production for schema…')
  expect(spawnedBy(svg)).toEqual([`${cut(parent, 40)} spawned ${escaped(child)}`, `${escaped(cut(child, 40))} spawned Scan`])
  expect(pillars(svg).map(p => p.name).sort()).toEqual([escaped(child), parent, 'Scan'].sort())
})

test('agents in a loop of parents stand in the front row, with no arc among them', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // Each is spawned from the loop of the next, and the last from the loop of the first.
  await spawn($, 'a', { parentAgentId: 'b' })
  await spawn($, 'b', { parentAgentId: 'c' })
  await spawn($, 'c', { parentAgentId: 'a' })
  // One hangs off the loop without being part of it, and one names itself.
  await spawn($, 'd', { parentAgentId: 'a' })
  await spawn($, 'e', { parentAgentId: 'e' })

  const svg = await drawn($)
  // As the rows have it: a loop has no top, so each agent in it leads a tree of its own.
  expect(Object.fromEntries(pillars(svg).map(p => [p.name, p.depth]))).toEqual({ a: 0, b: 0, c: 0, d: 1, e: 0 })
  expect(spawnedBy(svg)).toEqual(['a spawned d'])
  expect(arcs(svg).length).toBe(1)
  expect(pillars(svg).sort((p, q) => p.x - q.x).map(p => p.name)).toEqual(['a', 'd', 'b', 'c', 'e'])
  // Front row and back row differ in more than a class: the one spawned agent is the narrow one.
  const width = Object.fromEntries(pillars(svg).map(p => [p.name, p.w]))
  expect(new Set([width.a, width.b, width.c, width.e]).size).toBe(1)
  expect((width.d ?? 0) < (width.a ?? 0)).toBe(true)
})

// Twenty-seven spawns: too many for a busy machine in a test's usual five seconds.
test('a loop of parents with one of its agents left off a crowded floor still stands in the front row', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // Each is spawned from the loop of the next, and the last from the loop of the first. The one
  // that started first has finished: on a floor too crowded for everyone, it is left out.
  await spawn($, 'loop-c', { parentAgentId: 'loop-a' })
  await end($, 'loop-c', 'answer')
  await spawn($, 'loop-a', { parentAgentId: 'loop-b' })
  await spawn($, 'loop-b', { parentAgentId: 'loop-c' })
  // One hangs off the loop without being part of it.
  await spawn($, 'child', { parentAgentId: 'loop-a' })
  for (let i = 0; i < 23; i++) await spawn($, `going-${i}`)

  const svg = await drawn($)
  expect(pillars(svg).length).toBe(FLOOR - 1)
  expect(stub(svg)?.text).toBe('+4')
  expect(pillarOf(svg, 'loop-c')).toBeUndefined()
  // As the rows have it: the two that stand are in a loop all the same, so neither stands under
  // the other, and no arc joins them.
  expect([pillarOf(svg, 'loop-a')?.depth, pillarOf(svg, 'loop-b')?.depth, pillarOf(svg, 'child')?.depth]).toEqual([0, 0, 1])
  expect(spawnedBy(svg)).toEqual(['loop-a spawned child'])
  expect(arcs(svg).length).toBe(1)

  const pane = await $.ui.mount(paneOn('terminal'))
  const rows = (await pane.findAll({ type: 'Button' })).flatMap((b: { key?: string; text: string }) => (b.key?.startsWith('ao-loop') || b.key === 'ao-child' ? [b.text] : []))
  expect(rows).toEqual(['▸ loop-a', '└ ▸ child', '▸ loop-b'])
  await pane.unmount()
})

test('past 24 agents, the ones to watch stay and a stub counts the finished ones left out', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // A long-running parent and an early failure, then twenty that finish and eight still going.
  await spawn($, 'lead')
  await spawn($, 'early')
  await end($, 'early', 'error')
  for (let i = 1; i <= 20; i++) {
    await spawn($, `done-${i}`)
    await end($, `done-${i}`, i === 20 ? 'aborted' : 'answer')
  }
  for (let i = 1; i <= 2; i++) await spawn($, `going-${i}`)
  // 24 still fit: everyone stands, and there is no stub.
  const full = await drawn($)
  expect(pillars(full).length).toBe(FLOOR)
  expect(stub(full)).toBeUndefined()
  for (let i = 3; i <= 8; i++) await spawn($, `going-${i}`)

  const svg = await drawn($)
  const floor = pillars(svg).sort((a, b) => a.x - b.x)
  // In their usual order: the oldest two, the newest of the finished, then the ones still going.
  const expected = ['lead', 'early', ...Array.from({ length: 13 }, (_, i) => `done-${i + 8}`), ...Array.from({ length: 8 }, (_, i) => `going-${i + 1}`)]
  expect(floor.map(p => p.name)).toEqual(expected)
  expect(floor.length).toBe(FLOOR - 1)
  expect(pillarOf(svg, 'early')?.mark).toBeDefined()

  const more = stub(svg)
  if (!more) throw new Error('no stub drawn')
  expect(more.text).toBe('+7')
  expect(more.title).toBe('7 finished agents not drawn')
  // It takes the first slot: its count ends before the first pillar starts.
  expect(more.end < (floor[0]?.x ?? 0), `the count ends at ${more.end}, the first pillar starts at ${floor[0]?.x}`).toBe(true)
  // The header still counts everyone.
  expect(counts(svg)).toBe('9 LIVE · 1 FAILED · 0 TOK')
})

// Thirty-two spawns and a minute of ticks: too many for a busy machine in a test's usual five seconds.
test('when even the ones to watch overflow, failures stay and the stub says what it holds', { options: { quietMinutes: 1 }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  await spawn($, 'early')
  await end($, 'early', 'error')
  await spawn($, 'finished')
  await end($, 'finished', 'answer')
  for (let i = 1; i <= 30; i++) await spawn($, `going-${i}`)
  // The first ten go quiet. The rest are heard from again.
  await clock.advance(MINUTE + 1000)
  for (let i = 11; i <= 30; i++) await step($, `going-${i}`)

  const svg = await drawn($)
  const floor = pillars(svg).sort((a, b) => a.x - b.x).map(p => p.name)
  // The failure first, then the quiet, then the first of the running to start.
  const expected = ['early', ...Array.from({ length: 10 }, (_, i) => `going-${i + 1}`), ...Array.from({ length: 12 }, (_, i) => `going-${i + 11}`)]
  expect(floor).toEqual(expected)
  const more = stub(svg)
  expect(more?.text).toBe('+9')
  expect(more?.title).toBe('8 running, 1 finished agents not drawn')
  expect(counts(svg).startsWith('30 LIVE · 1 FAILED · '), counts(svg)).toBe(true)
})

// Twenty-five spawns and thirty-three steps: too many for a busy machine in a test's usual five seconds.
test('when the running or the quiet overflow, the first to start stay, so a lead keeps its place and its arcs', { timeoutMs: 30_000, options: { quietMinutes: 1 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  // A lead that has run the longest and spent the most, and the workers it spawned, all still going.
  await spawn($, 'lead')
  await step($, 'lead', 'claude-sonnet-5-5', 9)
  const hire = async (i: number) => {
    await spawn($, `worker-${i}`, { parentAgentId: 'lead' })
    await step($, `worker-${i}`)
  }
  for (let i = 1; i <= 23; i++) await hire(i)
  // 24 still fit: the lead in front, each worker a row back and joined to it.
  const full = await drawn($)
  expect(pillars(full).length).toBe(FLOOR)
  expect(arcs(full).length).toBe(FLOOR - 1)
  await hire(24)

  // The lead keeps its place, and the two left out are the last of its workers to start.
  const workers = Array.from({ length: 22 }, (_, i) => `worker-${i + 1}`)
  const stands = (svg: string, state: string) => {
    const floor = pillars(svg).sort((a, b) => a.x - b.x)
    expect(floor.map(p => p.name)).toEqual(['lead', ...workers])
    expect(floor.map(p => p.depth)).toEqual([0, ...workers.map(() => 1)])
    expect(floor.every(p => p.state === state), state).toBe(true)
    expect(spawnedBy(svg)).toEqual(workers.map(name => `lead spawned ${name}`))
    expect(arcs(svg).length).toBe(workers.length)
    expect(stub(svg)?.text).toBe('+2')
    expect(stub(svg)?.title).toBe('2 running agents not drawn')
    expect(counts(svg)).toBe('25 LIVE · 3.6K TOK')
    // The tallest pillar still stands, so the same tokens stand as tall as before.
    expect(pillarOf(svg, 'worker-1')?.h).toBe(pillarOf(full, 'worker-1')?.h)
    expect((pillarOf(svg, 'lead')?.h ?? 0) > (pillarOf(svg, 'worker-1')?.h ?? 0)).toBe(true)
  }
  stands(await drawn($), 'running')

  // All of them silent past the quiet limit: the same floor.
  await clock.advance(MINUTE + 1000)
  stands(await drawn($), 'quiet')
})

// A hundred and twenty-three spawns: too many for a busy machine in a test's usual five seconds.
test('with a hundred left out, the count keeps clear of the pillar beside it, and of the mark that pillar carries once it has failed', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // The pillar right after the stub: with no tokens, as short as a pillar gets.
  await spawn($, 'early')
  for (let i = 0; i < 100; i++) {
    await spawn($, `done-${i}`)
    await end($, `done-${i}`, 'answer')
  }
  for (let i = 0; i < 22; i++) await spawn($, `going-${i}`)
  const beside = (svg: string) => {
    const more = stub(svg)
    const first = pillars(svg).sort((a, b) => a.x - b.x)[0]
    if (!more || !first) throw new Error('a stub and a pillar beside it expected')
    const letter = letterWidth(svg, 'lbl')
    const count: Box = { left: more.end - more.text.length * letter, right: more.end, top: more.baseline - rise(svg, 'lbl'), bottom: more.baseline + tail(svg, 'lbl') }
    return { more, first, count }
  }

  // While it runs it has no mark: the count, too wide to stand centered, ends 2 short of the pillar.
  const running = beside(await drawn($))
  expect([running.more.text, running.first.name, running.first.mark]).toEqual(['+100', 'early', undefined])
  expect(Math.abs(running.first.x - running.count.right - 2) <= NEAR, `the count ends at ${running.count.right}, the pillar starts at ${running.first.x}`).toBe(true)

  await end($, 'early', 'error')
  const { more, first, count } = beside(await drawn($))
  if (!first.mark) throw new Error('the failed pillar has no mark')
  expect([more.text, first.name, first.state]).toEqual(['+100', 'early', 'failed'])
  // The mark is a ring 7 wide with a 1.5 stroke. On a pillar this short it stands level with the count.
  const ring: Box = { left: first.mark.x - 7.75, right: first.mark.x + 7.75, top: first.mark.y - 7.75, bottom: first.mark.y + 7.75 }
  expect(count.top < ring.bottom && ring.top < count.bottom, `the count from ${count.top} to ${count.bottom}, the ring from ${ring.top} to ${ring.bottom}`).toBe(true)
  // And it reaches further left than its pillar: the count ends 2 short of the ring.
  expect(ring.left < first.x, `the ring starts at ${ring.left}, the pillar at ${first.x}`).toBe(true)
  expect(ring.left - count.right >= 2 - NEAR, `the count ends at ${count.right}, the ring starts at ${ring.left}`).toBe(true)
  expect(overlap(count, ring)).toBe(false)
})

test('in the quiet demo no pillar moves, the quiet one dashed, and the floor flows for the running one', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'quiet')
  const svg = await drawn($)
  const quiet = pillars(svg).find(p => p.state === 'quiet')
  const busy = pillars(svg).find(p => p.state === 'running')
  if (!quiet || !busy) throw new Error('a quiet pillar and a running one expected')
  // It stands still, with its dashed outline.
  expect(quiet.markup.includes('stroke-dasharray')).toBe(true)
  // Neither pillar moves: no motion is drawn in a pillar, working or not.
  for (const p of [quiet, busy]) expect(MOTION.test(p.markup), p.markup).toBe(false)
  // The floor moves while one works: its lines flow and its rings spread.
  expect(svg.includes('class="grid flow"')).toBe(true)
  expect(svg.includes('class="ring ring-0"')).toBe(true)
})

test('the floor flows and its rings spread only while some agent is running and not quiet', { options: { quietMinutes: 1 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  await spawn($, 'one')
  await spawn($, 'two')
  const working = await drawn($)
  expect(working.includes('class="grid flow"') && working.includes('class="ring ')).toBe(true)

  // Both silent past the quiet limit: live, but nothing shows work, so nothing moves.
  await clock.advance(MINUTE + 1000)
  const still = await drawn($)
  expect(pillars(still).map(p => p.state)).toEqual(['quiet', 'quiet'])
  expect(counts(still).startsWith('2 LIVE')).toBe(true)
  expect(MOTION.test(still), MOTION.exec(still)?.[0]).toBe(false)

  // One is heard from again: the floor moves, and no pillar does.
  await step($, 'two')
  const moving = await drawn($)
  expect(moving.includes('class="grid flow"') && moving.includes('class="ring ')).toBe(true)
  expect(pillars(moving).every(p => !MOTION.test(p.markup))).toBe(true)
})

// The dashed levels, top down: the height each stands at and the figure written beside it ('' where none is).
function levelLines(svg: string): { y: number; word: string }[] {
  const group = /<g class="levels">([^]*?)<\/g>/.exec(svg)?.[1] ?? ''
  return [...group.matchAll(/<path d="M[\d.]+ ([\d.]+)H[^>]*\/>(?:<text x="[\d.]+" y="[\d.]+" class="lv">([^<]*)<\/text>)?/g)].map(m => ({ y: Number(m[1]), word: m[2] ?? '' }))
}

// Each pillar's place and height, by name.
const standing = (svg: string) => Object.fromEntries(pillars(svg).map(p => [p.name, `${p.y} ${p.h}`]))

// The names whose pillar moved between two drawings.
const moved = (before: string, after: string) => {
  const [was, now] = [standing(before), standing(after)]
  return Object.keys(now).filter(name => now[name] !== was[name]).sort()
}

// Ninety steps: too much for a busy machine in a test's usual five seconds.
test('a step moves its own pillar alone while the tallest stays within the measure, and heights are whole units', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // A flat floor.
  for (const [name, steps] of [['Alpha', 5], ['Bravo', 3], ['Charlie', 1]] as const) {
    await spawn($, name)
    await step($, name, 'claude-sonnet-5-5', steps)
  }
  let before = await drawn($)
  for (const name of ['Charlie', 'Bravo', 'Alpha']) {
    await step($, name)
    const after = await drawn($)
    expect(moved(before, after), `a step of ${name}`).toEqual([name])
    expect(levelLines(after), `a step of ${name}`).toEqual(levelLines(before))
    before = after
  }
  // A nested floor whose child is the tallest, near the measure in its back row: a step of
  // either moves that one alone.
  await spawn($, 'Child', { parentAgentId: 'Alpha' })
  await step($, 'Child', 'claude-sonnet-5-5', 85)
  before = await drawn($)
  expect(pillarOf(before, 'Child')?.depth).toBe(1)
  expect(Math.min(...pillars(before).map(p => p.y))).toBe(pillarOf(before, 'Child')?.y)
  // Near the measure a step can leave a height on the same whole unit: it moves its own pillar or none.
  const childBefore = pillarOf(before, 'Child')?.h ?? NaN
  for (const name of ['Child', 'Alpha', 'Child', 'Child', 'Alpha', 'Child']) {
    await step($, name)
    const after = await drawn($)
    expect(moved(before, after).filter(other => other !== name), `a step of ${name}`).toEqual([])
    expect(levelLines(after), `a step of ${name}`).toEqual(levelLines(before))
    before = after
  }
  expect((pillarOf(before, 'Child')?.h ?? NaN) > childBefore, `the child stood ${childBefore} tall`).toBe(true)
  // Every height, place and level is written in whole units.
  for (const p of pillars(before)) expect(Number.isInteger(p.h) && Number.isInteger(p.y), `${p.name}: ${p.y} ${p.h}`).toBe(true)
  for (const level of levelLines(before)) expect(Number.isInteger(level.y), `${level.y}`).toBe(true)
})

// A hundred steps: too much for a busy machine in a test's usual five seconds.
test('when the tallest passes the measure, every pillar moves at once and every level takes its new figure', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // Each step carries 110 tokens: 90 steps stand at 9,900, within the 10k measure.
  await spawn($, 'Tall')
  await step($, 'Tall', 'claude-sonnet-5-5', 90)
  for (const [name, steps] of [['Mid', 30], ['Low', 4]] as const) {
    await spawn($, name)
    await step($, name, 'claude-sonnet-5-5', steps)
  }
  const before = await drawn($)
  expect(levelLines(before).map(l => l.word)).toEqual(['10k', '2k', '500'])
  // The 91st passes 10,000: the measure is 20k now, and the whole floor stands to it.
  await step($, 'Tall')
  const after = await drawn($)
  expect(levelLines(after).map(l => l.word)).toEqual(['20k', '5k', '1k'])
  expect(moved(before, after)).toEqual(['Low', 'Mid', 'Tall'])
  // Tall stood near the top and stands lower now. The top line stands where the 10k line stood,
  // as 20k; the middle line moves; the lowest, a twentieth of the measure either way, stays where
  // it was with its new figure.
  expect((pillarOf(after, 'Tall')?.h ?? 0) < (pillarOf(before, 'Tall')?.h ?? 0)).toBe(true)
  const [top, middle, low] = [0, 1, 2].map(k => [levelLines(before)[k]?.y, levelLines(after)[k]?.y])
  expect(top?.[0]).toBe(top?.[1])
  expect(middle?.[0] !== middle?.[1], `the middle line at ${middle?.join(' and ')}`).toBe(true)
  expect(low?.[0]).toBe(low?.[1])
})

// Every value of the picture's rows.
const EVERY_SET: PictureSet[] = [true, false].flatMap(motion => [true, false].flatMap(scale => (['all', 'fresh'] as const).map(count => ({ motion, scale, count }))))
const setWord = (set: PictureSet) => `motion=${set.motion ? 'on' : 'off'} scale=${set.scale ? 'on' : 'off'} count=${set.count}`

// Each demo's layers at every value of the rows, in every palette.
function demoLayers(): { where: string; set: PictureSet; layers: HologramLayers }[] {
  return SCENARIOS.flatMap(s => {
    const now = 10_000_000
    const quietMs = 3 * MINUTE
    const list = Object.values(demoCards(s, now, quietMs)).filter(c => c.spawned).sort((a, b) => a.startedAt - b.startedAt)
    const runs = Object.values(demoRuns(s, now)).sort((a, b) => a.startedAt - b.startedAt)
    const tasks = Object.values(demoTasks(s, now)).sort((a, b) => a.startedAt - b.startedAt)
    return PALETTE_NAMES.flatMap(palette => EVERY_SET.map(set => ({ where: `${s.id} in ${palette}, ${setWord(set)}`, set, layers: hologramLayers(list, runs, tasks, now, quietMs, true, lookOf(palette), now, set) })))
  })
}

test('the picture and the hover layer never move: every motion is the floor\'s, each held by the reduced-motion rule, none in a style attribute', { timeoutMs: 30_000 }, async () => {
  const all = demoLayers()
  expect(all.length).toBe(SCENARIOS.length * PALETTE_NAMES.length * EVERY_SET.length)
  for (const { where, set, layers } of all) {
    expect(MOTION.test(layers.picture), `the picture of ${where}: ${MOTION.exec(layers.picture)?.[0]}`).toBe(false)
    expect(MOTION.test(layers.hover), `the hover layer of ${where}: ${MOTION.exec(layers.hover)?.[0]}`).toBe(false)
    // No style attribute in any layer holds an animation: a flow line's holds its two figures alone.
    for (const layer of [layers.floor, layers.picture, layers.hover]) {
      for (const [, style] of layer.matchAll(/ style="([^"]*)"/gi)) expect(/animation|transition/i.test(style ?? ''), `${where}: style="${style}"`).toBe(false)
    }
    // The floor moves by its classes alone: no SMIL.
    expect(/<animate|<set\b/i.test(layers.floor), `the floor of ${where}`).toBe(false)
    // In the floor, each class that moves is held by the rule for less motion.
    const moving = [...new Set([...layers.floor.matchAll(/\.([\w-]+)\s*\{[^}]*animation\s*:\s*[a-z]/gi)].map(m => m[1] ?? ''))].sort()
    const rule = /@media \(prefers-reduced-motion:reduce\)\{([^{}]*)\{animation:none\}\}/.exec(layers.floor)
    const held = (rule?.[1] ?? '').split(',').map(c => c.replace(/^\./, '')).sort()
    for (const name of moving) expect(held, `${where}: .${name} moves`).toContain(name)
    // With the motion off, nothing moves anywhere, and the joined form holds no motion either.
    if (!set.motion) {
      expect(MOTION.test(layers.floor), `the floor of ${where}: ${MOTION.exec(layers.floor)?.[0]}`).toBe(false)
      expect(MOTION.test(joinLayers(layers)), where).toBe(false)
    }
  }
})

test('nothing at work, or the motion off, and the floor holds no class that moves', async ($, on) => {
  const { clock } = engine(on)
  const held = heldState(on)
  await start($, 'desktop')
  await spawn($, 'one')
  await end($, 'one', 'answer')
  await spawn($, 'two')
  await step($, 'two')
  const layersOf = (set: PictureSet) => {
    const now = clock.now()
    const list = Object.values(held.cards).filter((c: any) => c.spawned).sort((a: any, b: any) => a.startedAt - b.startedAt) as any[]
    return hologramLayers(list, Object.values(held.runs) as any[], Object.values(held.tasks) as any[], now, 3 * MINUTE, false, lookOf('grid'), now, set)
  }
  // One at work: the floor flows, with the motion on alone.
  expect(MOTION.test(layersOf(PICTURE_BUILT_IN).floor)).toBe(true)
  expect(MOTION.test(layersOf({ ...PICTURE_BUILT_IN, motion: false }).floor)).toBe(false)
  // Nothing at work: no class that moves, at any value of the rows.
  await end($, 'two', 'answer')
  for (const set of EVERY_SET) expect(MOTION.test(joinLayers(layersOf(set))), setWord(set)).toBe(false)
})

// A full floor: every agent running under a parent and in one workflow, with a long name, and
// twenty running tasks.
async function fullFloor($: any, agents: number): Promise<void> {
  const long = (what: string, i: number) => `${what} ${i}: read every file in the service & report <each> finding with "its" line`
  await $.tool.call({ tool: 'Workflow', name: 'a-workflow-name-that-goes-on-and-on-and-on-far-past-the-floor-it-stands-on', tool_use_id: 'tu-full' })
  for (let i = 0; i < agents; i++) {
    await spawn($, long('Agent', i), { tool_use_id: 'tu-full', workflow: { runId: 'wf_full', agentIndex: i }, ...(i ? { parentAgentId: long('Agent', i - 1) } : {}) })
    await step($, long('Agent', i), 'claude-sonnet-5-5', 1 + (i % 4))
  }
  for (let i = 0; i < 20; i++) await shell($, long('Task', i))
}

// A quote is the heaviest character a name can hold: six characters once written as markup.
const QUOTE = '"'
const QUOTED = '&quot;'

// A full floor at its heaviest: 24 agents in a chain, each in a workflow of its own; every
// agent's name, workflow's name and task's label made of quotes, to the length each is kept at;
// `failed` of the agents ended in failure, the rest at work; and twenty running tasks. What tells
// one agent or task from another stands after the cut, where no drawing holds it. Each failure
// adds its mark to the picture, and a plate where its name finds room, so the heaviest floor of
// all is every agent failed.
async function heaviestFloor($: any, failed: number): Promise<string[]> {
  const id = (i: number) => `${QUOTE.repeat(200)} agent ${i}`
  for (let i = 0; i < FLOOR; i++) {
    await $.tool.call({ tool: 'Workflow', name: QUOTE.repeat(200), tool_use_id: `tu-${i}` })
    await spawn($, id(i), { tool_use_id: `tu-${i}`, workflow: { runId: `wf_${i}`, agentIndex: 1 }, ...(i ? { parentAgentId: id(i - 1) } : {}) })
    await step($, id(i), 'claude-sonnet-5-5', 1 + (i % 4))
    await $.tool.call({ tool: 'Bash', command: 'ls', agentId: id(i) })
  }
  // Spread along the floor, so each failure's name finds a lane.
  const ended = Array.from({ length: failed }, (_, k) => id(Math.floor(((k + 0.5) * FLOOR) / failed)))
  for (const agent of ended) await end($, agent, 'error')
  for (let i = 0; i < 20; i++) await shell($, `${QUOTE.repeat(200)} task ${i}`)
  return ended
}

// What the engine last wrote of the cards, the runs and the tasks, as the pane reads them.
function heldState(on: any): { cards: Record<string, any>; runs: Record<string, any>; tasks: Record<string, any> } {
  const held = { cards: {}, runs: {}, tasks: {} } as Record<'cards' | 'runs' | 'tasks', Record<string, any>>
  for (const key of ['cards', 'runs', 'tasks'] as const) {
    on('state.set', { plugin: 'skyggn', key }, (_: any, e: any, next: any) => {
      // A tagged value crosses as { shape, value }.
      held[key] = typeof e.value?.shape === 'string' && 'value' in e.value ? e.value.value : e.value
      return next(e)
    })
  }
  return held
}

// Twenty-four agents, each with a workflow, steps and a call of its own, and twenty tasks: too much for a busy machine in a test's usual five seconds.
// Every agent at work, four failed, and every agent failed: the heaviest Svgs of all.
const FAILURE_WORD = (failed: number) => (failed === 0 ? 'every agent at work' : failed === FLOOR ? 'every agent failed' : `${failed} of its agents failed`)
for (const failed of [0, 4, FLOOR]) {
  test(`the heaviest full floor, ${FAILURE_WORD(failed)}, keeps each Svg within its size, at every value of the picture's rows`, { timeoutMs: 30_000 }, async ($, on) => {
    const { clock } = engine(on)
    const held = heldState(on)
    await start($, 'desktop')
    await heaviestFloor($, failed)
    const svg = await drawn($)
    // Everything is there to be counted: each pillar with its column and its readout, each arc,
    // each workflow's bracket, each failure's mark, each chip.
    const floor = pillars(svg)
    expect(floor.length, `${svg.match(/<g class="body depth-/g)?.length} bodies, ${svg.match(/<g class="pillar depth-/g)?.length} columns`).toBe(FLOOR)
    expect(floor.every(p => readoutOf(p)?.who.endsWith('…'))).toBe(true)
    // The model gives way to a name this long: the state stands alone.
    expect(floor.filter(p => readoutOf(p)?.said === 'running').length).toBe(FLOOR - failed)
    expect(floor.filter(p => p.mark !== undefined && readoutOf(p)?.said === 'failed').length).toBe(failed)
    expect(arcs(svg).length).toBe(FLOOR - 1)
    expect(arcs(svg).every(a => a.strokes.length === 1 && !a.hasTitle)).toBe(true)
    expect(brackets(svg).length).toBe(FLOOR)
    expect(plates(svg).length > 0).toBe(failed > 0)
    expect(chips(svg).length).toBe(20)
    // Each name is at its kept length: 79 quotes and the cut in a tip, 59 in a workflow's, 119 in a task's.
    expect(floor.every(p => p.tip.startsWith(`${QUOTED.repeat(79)}… · `))).toBe(true)
    expect(brackets(svg).every(b => b.title.startsWith(`${QUOTED.repeat(59)}… `))).toBe(true)
    expect(chipTips(svg).every(tip => tip.startsWith(`${QUOTED.repeat(119)}… · `))).toBe(true)

    // The layers, from the state the pane drew: joined, they are what the pane drew.
    const now = clock.now()
    const list = Object.values(held.cards).filter((c: any) => c.spawned).sort((a: any, b: any) => a.startedAt - b.startedAt) as any[]
    const runList = Object.values(held.runs).sort((a: any, b: any) => a.startedAt - b.startedAt) as any[]
    const taskList = Object.values(held.tasks).sort((a: any, b: any) => a.startedAt - b.startedAt) as any[]
    const layersOf = (set: PictureSet) => hologramLayers(list, runList, taskList, now, 3 * MINUTE, false, lookOf('grid'), shownTime(now), set)
    expect(joinLayers(layersOf(PICTURE_BUILT_IN))).toBe(svg)
    for (const set of EVERY_SET) {
      const layers = layersOf(set)
      const joined = joinLayers(layers)
      const size = { floor: layers.floor.length, picture: layers.picture.length, hover: layers.hover.length, joined: joined.length }
      const sum = size.floor + size.picture + size.hover
      console.log(`SKYGGN-SIZE failed=${failed} ${setWord(set)} floor=${size.floor} picture=${size.picture} hover=${size.hover} joined=${size.joined} sum=${sum} limit=${SVG_LIMIT}`)
      const where = `${setWord(set)}: ${JSON.stringify(size)}, sum ${sum}`
      expect(size.floor < 6000, where).toBe(true)
      expect(size.picture < 45_000, where).toBe(true)
      expect(size.hover < 75_000, where).toBe(true)
      // Measured at its most, every agent failed: about 112,000.
      expect(size.joined < 115_000, where).toBe(true)
      expect(sum < 120_000, where).toBe(true)
      for (const each of [size.floor, size.picture, size.hover, size.joined]) expect(each < SVG_LIMIT, where).toBe(true)
      // Each layer is measured from its own source: the hover layer is no copy of the joined form,
      // and holds no pillar's body; the picture is drawn once.
      expect(size.hover < size.joined, where).toBe(true)
      expect(layers.hover.includes('<g class="body '), where).toBe(false)
      expect(layers.picture.match(/<g class="body /g)?.length, where).toBe(FLOOR)
    }
  })
}

// Thirty-two agents, each with steps of its own, and twenty tasks: too much for a busy machine in a test's usual five seconds.
test('a crowded hologram stays the same between events', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  await fullFloor($, FLOOR + 8)
  for (let i = 0; i < 12; i++) await end($, `Agent ${i}: read every file in the service & report <each> finding with "its" line`, i % 5 ? 'answer' : 'error')
  const pane = await $.ui.mount(paneOn('desktop'))
  // Land just after a step of the tooltip's clock, so the next seconds stay within it.
  await clock.set(Math.ceil(clock.now() / 30_000) * 30_000 + 1000)
  const first = await svgOf(pane)
  expect(stub(first)?.text).toBe('+9')
  expect(arcs(first).length > 0 && brackets(first).length > 0 && chips(first).length === 20).toBe(true)
  // The failures are named, and every pillar carries a readout with a time in it.
  expect(plates(first).length > 0).toBe(true)
  expect(pillars(first).length).toBe(FLOOR - 1)
  await clock.advance(5000)
  expect(await svgOf(pane)).toBe(first)
  await pane.unmount()
})

test('no model family is drawn in the quiet or the failed color', async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  const families = { opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5', haiku: 'claude-haiku-5-5', fable: 'claude-fable-5-2', mythos: 'claude-mythos-5-1' }
  for (const [family, model] of Object.entries(families)) {
    await spawn($, family)
    await step($, family, model)
  }
  await spawn($, 'broken')
  await end($, 'broken', 'error')
  // Past the quiet limit, so every family's agent is quiet and named in the quiet color.
  await clock.advance(4 * MINUTE)

  const pane = await $.ui.mount(paneOn('desktop'))
  const svg = await svgOf(pane)
  const colorOf = (label: string) => pillarOf(svg, label)?.color ?? ''
  const failed = colorOf('broken')
  const quiet = plateOf(svg, 'opus')?.color ?? ''
  expect(HEX.test(failed), `failed is drawn in "${failed}"`).toBe(true)
  expect(HEX.test(quiet), `quiet is drawn in "${quiet}"`).toBe(true)
  // The same two colors the rows give those states.
  expect(String((await pane.find({ type: 'Text', text: /^◌\s*$/ }))?.props?.color ?? '')).toBe(quiet)
  expect(plateOf(svg, 'broken')?.color).toBe(failed)
  expect(failed === quiet).toBe(false)
  for (const family of Object.keys(families)) {
    const hue = colorOf(family)
    expect(HEX.test(hue), `${family} is drawn in "${hue}"`).toBe(true)
    expect(hue === quiet, `${family} is drawn in the quiet color`).toBe(false)
    expect(hue === failed, `${family} is drawn in the failed color`).toBe(false)
  }
  await pane.unmount()
})

// How a name is cut to a number of letters: the last one gives way to an ellipsis.
const cut = (name: string, letters: number) => (name.length <= letters ? name : `${name.slice(0, letters - 1)}…`)

// Whether everything before this point in the SVG is closed but the frame's clip: true of something
// drawn at the top level, inside no group that could fade or hide it.
const atTopLevel = (svg: string, index: number) => {
  const before = svg.slice(0, index)
  return before.includes('<g clip-path="url(#frame)">') && (before.match(/<g[\s>]/g)?.length ?? 0) - 1 === (before.match(/<\/g>/g)?.length ?? 0)
}

test('past eight pillars only a failed or a quiet agent is named, on a plate in its state\'s color', { options: { quietMinutes: 1 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  for (let i = 0; i < 9; i++) await spawn($, `Agent ${i}`)
  await spawn($, 'Agent 9', { parentAgentId: 'Agent 8' })
  await end($, 'Agent 3', 'error')
  await end($, 'Agent 5', 'answer')
  // Agent 7 falls silent past the quiet limit. The other running ones are heard from again.
  await clock.advance(MINUTE + 1000)
  for (const i of [0, 1, 2, 4, 6, 8, 9]) await step($, `Agent ${i}`)

  const pane = await $.ui.mount(paneOn('desktop'))
  const svg = await svgOf(pane)
  expect(pillars(svg).length).toBe(10)
  expect(pillars(svg).filter(p => p.state === 'running').length).toBe(7)
  // Ten is too many for a row of names: the two that need the person are the only ones named.
  expect(names(svg)).toEqual([])
  const named = plates(svg)
  expect(named.map(p => p.text)).toEqual(['✕ Agent 3', '◌ Agent 7'])
  expect(named.map(p => p.tip.split(' · ').pop())).toEqual(['failed', 'quiet'])
  // In the colors the rows give those two states, and no other.
  const failed = pillarOf(svg, 'Agent 3')?.color ?? ''
  const quiet = String((await pane.find({ type: 'Text', text: /^◌\s*$/ }))?.props?.color ?? '')
  expect(HEX.test(failed) && HEX.test(quiet) && failed !== quiet, `failed "${failed}", quiet "${quiet}"`).toBe(true)
  expect(named.map(p => p.color)).toEqual([failed, quiet])
  // The quiet pillar itself keeps its model's color: only its name carries the warning.
  expect(pillarOf(svg, 'Agent 7')?.color).toBe(pillarOf(svg, 'Agent 6')?.color)
  // Drawn after every pillar and arc, at the top level: nothing fades a name or stands in front of it.
  for (const p of named) {
    expect(p.index > svg.lastIndexOf('class="body '), p.text).toBe(true)
    expect(p.index > svg.lastIndexOf('class="link"'), p.text).toBe(true)
    expect(atTopLevel(svg, p.index), p.text).toBe(true)
  }
  expect(arcs(svg).length).toBe(1)
  // Each on a dark plate that holds its text with room to spare.
  for (const p of named) {
    expect(p.text.length * letterWidth(svg, 'nm') < p.right - p.left, p.text).toBe(true)
    expect(new RegExp(`<rect x="${p.left.toFixed(1)}"[^>]*fill="#0[0-9a-f]{5}"[^>]*/><text[^>]*>${p.text}<`).test(svg), p.text).toBe(true)
  }
  // A name is not a pillar, and has no readout of its own: hovering it gives the agent's tip.
  expect(named.map(p => p.tip)).toEqual([pillarOf(svg, 'Agent 3')?.tip, pillarOf(svg, 'Agent 7')?.tip])
  await pane.unmount()
})

test('a name stands centered under its pillar, and the frame pushes it no further than its edge', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const long = (i: number) => `Agent ${i} with a long name`
  for (let i = 0; i < 12; i++) await spawn($, i === 5 ? 'Mid' : long(i))
  for (const name of [long(0), 'Mid', long(11)]) await end($, name, 'error')

  const svg = await drawn($)
  const [first, mid, last] = plates(svg)
  if (!first || !mid || !last) throw new Error('three names expected')
  expect(plates(svg).length).toBe(3)
  // A long name is cut to the most a plate holds.
  // Under the feet a plate grows by the mark it leads with, so the name keeps its letters.
  expect([first.text, mid.text, last.text]).toEqual([`✕ ${cut(long(0), NAME_LETTERS)}`, '✕ Mid', `✕ ${cut(long(11), NAME_LETTERS)}`])
  expect(first.name.length).toBe(NAME_LETTERS)
  const center = (name: string) => {
    const p = pillarOf(svg, name)
    return p ? p.x + p.w / 2 : NaN
  }
  // With room on both sides, the plate is centered on its pillar.
  expect(Math.abs((mid.left + mid.right) / 2 - center('Mid')) < NEAR, `${mid.left} to ${mid.right} under ${center('Mid')}`).toBe(true)
  // At the edges it would leave the frame: it stops at the frame's inset, still under its pillar.
  expect(Math.abs(first.left - FRAME) < NEAR, `starts at ${first.left}`).toBe(true)
  expect(Math.abs(last.right - (WIDTH - FRAME)) < NEAR, `ends at ${last.right}`).toBe(true)
  expect(first.left < center(long(0)) && center(long(0)) < first.right).toBe(true)
  expect(last.left < center(long(11)) && center(long(11)) < last.right).toBe(true)
  for (const p of [first, mid, last]) {
    expect(p.left >= FRAME - NEAR && p.right <= WIDTH - FRAME + NEAR, `${p.text} spans ${p.left} to ${p.right}`).toBe(true)
    expect(p.text.length * letterWidth(svg, 'nm') < p.right - p.left, p.text).toBe(true)
    expect(Math.abs(p.at - (p.left + p.right) / 2) < NEAR, p.text).toBe(true)
  }
  // All three in one lane, right under the feet.
  expect(new Set([first.baseline, mid.baseline, last.baseline]).size).toBe(1)
  // The two that were pushed aside get a leader, from the pillar's foot to the plate. The centered one needs none.
  const lines = leaders(svg)
  expect(lines.length).toBe(2)
  for (const [name, plate] of [[long(0), first], [long(11), last]] as const) {
    const p = pillarOf(svg, name)
    const line = lines.find(l => Math.abs(l.x - center(name)) < NEAR)
    if (!p || !line) throw new Error(`no leader for ${name}`)
    expect(line.from >= p.y + p.h && line.from < plate.top, `the leader starts at ${line.from}, the pillar ends at ${p.y + p.h}`).toBe(true)
    expect(line.to).toBe(plate.top)
    expect(line.color).toBe(plate.color)
  }
})

test('a name that would cover another takes the second lane, and with both taken it is left out', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // Twenty letters: with the mark it leads with, a plate of 22.
  const long = (i: number) => `Agent ${i}, a long name`
  for (let i = 0; i < 12; i++) await spawn($, long(i))
  for (const i of [4, 5, 6, 9]) await end($, long(i), 'error')

  const svg = await drawn($)
  const [a, b, c, d] = [4, 5, 6, 9].map(i => plateOf(svg, long(i)))
  if (!a || !b || !d) throw new Error('three of the four names expected')
  expect(plates(svg).length).toBe(3)
  // The first takes the lane under the feet. The next would print over it, so it stands a lane lower.
  expect(b.baseline > a.baseline, `${b.baseline} against ${a.baseline}`).toBe(true)
  expect(b.top >= a.bottom, `the second starts at ${b.top}, the first ends at ${a.bottom}`).toBe(true)
  expect(a.left < b.right && b.left < a.right, 'side by side they would overlap').toBe(true)
  // The third would cover both, so it has no name. Hovering its pillar still says who it is.
  expect(c).toBeUndefined()
  expect(pillarOf(svg, long(6))?.mark).toBeDefined()
  expect(reads(svg, long(6))[0]).toBe(long(6))
  // Further along the first lane is free again.
  expect(d.baseline).toBe(a.baseline)
  expect(d.left > a.right, `${d.left} against ${a.right}`).toBe(true)
  // No two names touch.
  const all = plates(svg)
  for (const p of all) for (const q of all) if (p !== q) expect(overlap(p, q), `${p.text} on ${q.text}`).toBe(false)
  // The one that moved down stands under the first name, which lies between it and its pillar:
  // a leader would have to cross that name, so there is none. The others are under their own feet.
  const moved = pillarOf(svg, long(5))
  expect(moved !== undefined && a.left < moved.x + moved.w / 2 && moved.x + moved.w / 2 < a.right).toBe(true)
  expect(leaders(svg)).toEqual([])
})

test('two names in one lane keep apart: closer than that, the second moves down', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // Ten pillars, and four failures. Side by side, the first two names (each led by its mark)
  // would stand under 2 apart.
  const agents = ['a', 'b', 'Scan idx', 'c', 'Check ty', 'Drift ck', 'd', 'e', 'Lint all', 'f']
  for (const name of agents) await spawn($, name)
  for (const name of ['Scan idx', 'Check ty', 'Drift ck', 'Lint all']) await end($, name, 'error')

  const svg = await drawn($)
  const [first, tight, third, fourth] = ['Scan idx', 'Check ty', 'Drift ck', 'Lint all'].map(name => plateOf(svg, name))
  if (!first || !tight || !third || !fourth) throw new Error('four names expected')
  const center = (name: string) => {
    const p = pillarOf(svg, name)
    return p ? p.x + p.w / 2 : NaN
  }
  const half = (first.right - first.left) / 2
  const apart = center('Check ty') - half - (center('Scan idx') + half)
  expect(apart > 0 && apart < 2, `side by side they would stand ${apart} apart`).toBe(true)
  // So the second takes the lane below, though the two would not overlap.
  expect(tight.baseline > first.baseline).toBe(true)
  // The next two have room: one lane, with a gap between every pair in it.
  expect([third.baseline, fourth.baseline]).toEqual([first.baseline, first.baseline])
  expect(third.left - first.right >= 2 && fourth.left - third.right >= 2, `${first.right} | ${third.left} to ${third.right} | ${fourth.left}`).toBe(true)
})

test('a leader ties a name to its pillar where they came apart, clear of every other name', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // Short names, so a plate led by its mark stays clear of its neighbor's column.
  for (let i = 0; i < 11; i++) await spawn($, `Run ${i}`)
  await spawn($, 'Child', { parentAgentId: 'Run 10' })
  for (const name of ['Run 4', 'Run 5', 'Child']) await end($, name, 'error')

  const svg = await drawn($)
  const [first, second, child] = ['Run 4', 'Run 5', 'Child'].map(name => plateOf(svg, name))
  if (!first || !second || !child) throw new Error('three names expected')
  // The second name moved down a lane, and its pillar stands clear of the first name.
  expect(second.baseline > first.baseline).toBe(true)
  // The child's pillar stands a row back, away from the lane under the front row's feet.
  expect(pillarOf(svg, 'Child')?.depth).toBe(1)
  expect(child.baseline).toBe(first.baseline)
  // Those two are tied to their pillars: a line from the foot to the plate, in the name's color.
  // The first stands right under its own pillar's feet, and needs none.
  const lines = leaders(svg)
  expect(lines.length).toBe(2)
  for (const [name, plate] of [['Run 5', second], ['Child', child]] as const) {
    const p = pillarOf(svg, name)
    const line = lines.find(l => p !== undefined && Math.abs(l.x - (p.x + p.w / 2)) < NEAR)
    if (!p || !line) throw new Error(`no leader for ${name}`)
    expect(line.from >= p.y + p.h && line.from < p.y + p.h + 2, `the leader starts at ${line.from}, the pillar ends at ${p.y + p.h}`).toBe(true)
    expect(line.to).toBe(plate.top)
    expect(line.color).toBe(plate.color)
    expect(plate.left < line.x && line.x < plate.right, `the leader at ${line.x} misses its plate`).toBe(true)
  }
  // No line runs across a name on its way down.
  for (const line of lines) {
    for (const p of plates(svg)) expect(p.left < line.x && line.x < p.right && p.top < line.to && p.bottom > line.from, `a leader crosses ${p.text}`).toBe(false)
  }
})

test('a name keeps clear of the header, the pillars, the brackets and the tasks', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await workflow($, 'nightly-audit', 12)
  for (const i of [2, 3]) await end($, `nightly-audit-${i}`, 'error')
  for (let i = 0; i < 6; i++) await shell($, `job-${i}`)

  const svg = await drawn($)
  const named = plates(svg)
  const [b] = brackets(svg)
  if (!b) throw new Error('no bracket drawn')
  // Both lanes are in use, over a bracket that runs the whole floor, over the chips.
  expect(named.map(p => p.name)).toEqual(['nightly-audit-2', 'nightly-audit-3'])
  expect(new Set(named.map(p => p.baseline)).size).toBe(2)
  expect(b.caption).toBe('nightly-audit 2/12 ✕2')
  expect(chips(svg).length).toBe(6)
  const floor = Math.max(...pillars(svg).map(p => p.y + p.h))
  for (const p of named) {
    expect(p.top > headerFloor(svg), `${p.text} starts at ${p.top}`).toBe(true)
    expect(p.top > floor, `${p.text} starts at ${p.top}, the pillars stand on ${floor}`).toBe(true)
    // The bracket's ticks start 5 above its line, and its caption's letters stand on that line.
    // A plate is a solid edge, so it keeps a gap the eye can see.
    expect(b.line - 5 - p.bottom >= 2, `${p.text} ends at ${p.bottom}, the bracket starts at ${b.line - 5}`).toBe(true)
    expect(p.bottom < b.baseline - rise(svg, 'wf'), `${p.text} ends at ${p.bottom}, the caption starts at ${b.baseline - rise(svg, 'wf')}`).toBe(true)
    for (const chip of chips(svg)) expect(p.bottom < chip.y, `${p.text} ends at ${p.bottom}, a chip starts at ${chip.y}`).toBe(true)
    // A plate holds its letters whole, tails and all.
    expect(p.baseline - rise(svg, 'nm') > p.top && p.baseline + tail(svg, 'nm') <= p.bottom + 0.5, `${p.text} at ${p.baseline} in ${p.top} to ${p.bottom}`).toBe(true)
  }
})

test('at eight pillars or fewer every agent is still named, the failed and the quiet on plates', { options: { quietMinutes: 1 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  const agents = ['Plan', 'Review the authentication flow', 'Review the billing webhooks', 'Vet', 'Scan', 'Audit', 'Draft the release notes', 'Smoke']
  for (const name of agents) await spawn($, name)
  for (const name of ['Review the authentication flow', 'Review the billing webhooks', 'Vet']) await end($, name, 'error')
  // One goes quiet. The other running ones are heard from again.
  await clock.advance(MINUTE + 1000)
  for (const name of ['Plan', 'Scan', 'Audit', 'Smoke']) await step($, name)

  const svg = await drawn($)
  const row = names(svg)
  const [auth, billing, lint, draft] = ['Review the authentication flow', 'Review the billing webhooks', 'Vet', 'Draft the release notes'].map(name => plateOf(svg, name))
  if (!auth || !billing || !lint || !draft) throw new Error('four names on plates expected')
  // The plain names keep their row, and the other four are on plates: all eight are named.
  expect(row.map(n => n.text)).toEqual(['Plan', 'Scan', 'Audit', 'Smoke'])
  expect(plates(svg).length).toBe(4)
  const rowY = row[0]?.y ?? NaN
  const slotOf = (name: string) => pillarOf(svg, name)?.column ?? { left: NaN, right: NaN, top: NaN, bottom: NaN }
  // A name its slot holds whole joins the row, on its plate.
  expect(lint.text).toBe('✕ Vet')
  expect(lint.baseline).toBe(rowY)
  // One too long for its slot goes under the feet instead, whole.
  expect(auth.text).toBe(`✕ ${cut('Review the authentication flow', NAME_LETTERS)}`)
  expect(draft.text).toBe(`◌ ${cut('Draft the release notes', NAME_LETTERS)}`)
  expect(auth.baseline < rowY && draft.baseline === auth.baseline, `${auth.baseline} and ${draft.baseline} above ${rowY}`).toBe(true)
  expect(auth.bottom <= rowY - rise(svg, 'lbl'), `the lane ends at ${auth.bottom}, the row's letters start at ${rowY - rise(svg, 'lbl')}`).toBe(true)
  // With that lane taken beside it, the next is cut to its own slot in the row, like its neighbors.
  expect(billing.baseline).toBe(rowY)
  expect(billing.text.endsWith('…') && 'Review the billing webhooks'.startsWith(billing.text.slice(0, -1)), billing.text).toBe(true)
  expect(billing.left > slotOf('Review the billing webhooks').left && billing.right < slotOf('Review the billing webhooks').right, `${billing.left} to ${billing.right}`).toBe(true)
  const letter = letterWidth(svg, 'nm')
  const slot = slotOf('Vet').right - slotOf('Vet').left
  expect((billing.text.length + 1) * letter + (billing.right - billing.left - billing.text.length * letter) > slot - 2, `"${billing.text}" is shorter than ${slot} allows`).toBe(true)
  // Nothing in the row touches its neighbor.
  const inRow: Box[] = [...row.map(n => ({ left: n.x - (n.text.length * letterWidth(svg, 'lbl')) / 2, right: n.x + (n.text.length * letterWidth(svg, 'lbl')) / 2, top: rowY - 8, bottom: rowY + 3 })), lint, billing].sort((p, q) => p.left - q.left)
  inRow.forEach((p, i) => {
    const next = inRow[i + 1]
    if (next) expect(p.right < next.left, `${p.right} against ${next.left}`).toBe(true)
  })
  // The two that left the row are tied to their pillars. In the row, nothing is.
  expect(leaders(svg).length).toBe(2)
  expect(leaders(svg).every(l => l.to === auth.top)).toBe(true)
})

test('with one pillar or two, a failed or a quiet agent\'s name holds what its slot holds, past 22 letters', { options: { quietMinutes: 1 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  const failed = 'Investigate why the nightly export job fails on the largest tenants'
  const quiet = 'Draft the release notes for every package that changed'
  expect(failed.length > 58 && quiet.length > 28).toBe(true)
  // What a slot holds: the plate keeps its text 4 from each end, and stands 2 clear of the next.
  const fills = (svg: string, plate: Plate, name: string) => {
    const slot = pillarOf(svg, name)?.column ?? { left: NaN, right: NaN, top: NaN, bottom: NaN }
    const letter = letterWidth(svg, 'nm')
    expect(plate.left >= slot.left + 1 - NEAR && plate.right <= slot.right - 1 + NEAR, `${plate.left} to ${plate.right} in ${slot.left} to ${slot.right}`).toBe(true)
    expect((plate.text.length + 1) * letter + 10 > slot.right - slot.left, `"${plate.text}" is shorter than its slot allows`).toBe(true)
    expect(Math.abs((plate.left + plate.right) / 2 - (slot.left + slot.right) / 2) < NEAR, 'centered in its slot').toBe(true)
  }

  await spawn($, failed)
  await end($, failed, 'error')
  const one = await drawn($)
  const alone = plateOf(one, failed)
  if (!alone) throw new Error('the failed agent has no name')
  // One slot is the whole floor beside the scale's column: 55 letters, where a plate among more pillars takes 22.
  expect(alone.name).toBe(cut(failed, 55))
  fills(one, alone, failed)
  expect(alone.left >= FRAME && alone.right <= WIDTH - FRAME).toBe(true)

  // A second pillar halves the slot, for a quiet agent's name as for a failed one's.
  await spawn($, quiet)
  await clock.advance(MINUTE + 1000)
  const two = await drawn($)
  const [first, second] = [plateOf(two, failed), plateOf(two, quiet)]
  if (!first || !second) throw new Error('two names expected')
  expect([first.name, second.name]).toEqual([cut(failed, 26), cut(quiet, 26)])
  expect(second.tip.endsWith(' · quiet')).toBe(true)
  fills(two, first, failed)
  fills(two, second, quiet)
  // Both in the row where every pillar is named, a gap apart, each right under its own pillar.
  expect(first.baseline).toBe(second.baseline)
  expect(second.left - first.right >= 2).toBe(true)
  expect(leaders(two)).toEqual([])

  // From three pillars up a plate takes 22 letters at the most: under the feet, or cut shorter to its slot in the row.
  await spawn($, 'third')
  const three = await drawn($)
  expect(plateOf(three, failed)?.name).toBe(cut(failed, NAME_LETTERS))
  expect(plateOf(three, quiet)?.name).toBe(cut(quiet, 17))
  expect((plateOf(three, failed)?.baseline ?? NaN) < (plateOf(three, quiet)?.baseline ?? NaN)).toBe(true)
})

test('a name that looks like markup is written as text on its plate and in its readout', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const name = 'Fix <b> & "it"'
  // Ten pillars, two of them failed: each of the two has its name on a plate, and every pillar has a readout.
  await spawn($, name)
  for (let i = 0; i < 9; i++) await spawn($, i === 4 ? '<i>&"' : `Agent ${i}`)
  await end($, name, 'error')
  await end($, '<i>&"', 'error')

  const svg = await drawn($)
  expect(escaped(name)).toBe('Fix &lt;b&gt; &amp; &quot;it&quot;')
  expect(plates(svg).map(p => p.name).sort()).toEqual(['&lt;i&gt;&amp;&quot;', escaped(name)])
  expect(reads(svg, escaped(name))).toEqual([escaped(name), 'sonnet 5.5 · failed'])
  expect(reads(svg, '&lt;i&gt;&amp;&quot;')[0]).toBe('&lt;i&gt;&amp;&quot;')
  // Every pillar is still read as one, so no name broke the markup around it.
  expect(pillars(svg).length).toBe(10)
  expect(svg.includes('<b>') || svg.includes('<i>') || svg.includes('"it"')).toBe(false)
})

// Every element the hologram is made of. Anything else between two angle brackets is not markup of the mod's.
const TAGS = 'svg|defs|radialGradient|linearGradient|stop|filter|feGaussianBlur|feMerge|feMergeNode|pattern|clipPath|style|rect|text|tspan|line|ellipse|circle|polygon|path|g|title|animate'

// What is wrong with a drawing as XML, as far as text a model wrote can break it: an ampersand
// that opens no entity, or an angle bracket that is no tag of the mod's own.
function unescaped(svg: string): string[] {
  const loose = svg.match(/&(?!(?:amp|lt|gt|quot|apos);)[^<]{0,20}/g) ?? []
  const text = svg.replace(new RegExp(`</?(?:${TAGS})(?=[\\s/>])[^<>]*>`, 'g'), '')
  return [...loose, ...(text.match(/[^<>]{0,20}[<>][^<>]{0,20}/g) ?? [])]
}

test('a workflow\'s name and a task\'s label that look like markup are written as text: in a bracket\'s tip, on its caption, and in a chip\'s tip', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await workflow($, 'R&D <x>', 3)
  await shell($, 'a && b <c> "d"')
  await end($, 'R&D <x>-2', 'error')

  const svg = await drawn($)
  const [b] = brackets(svg)
  if (!b) throw new Error('no bracket drawn')
  expect(escaped('R&D <x>')).toBe('R&amp;D &lt;x&gt;')
  expect(b.title).toBe('R&amp;D &lt;x&gt; 1/3 ✕1')
  expect(b.caption).toBe('R&amp;D &lt;x&gt; 1/3 ✕1')
  expect(chipTips(svg)).toEqual(['a &amp;&amp; b &lt;c&gt; &quot;d&quot; · shell · running'])
  // Every part of the drawing is still read as what it is, and nothing in it is loose markup.
  expect(pillars(svg).length).toBe(3)
  expect(plates(svg).map(p => p.name)).toEqual(['R&amp;D &lt;x&gt;-2'])
  expect(chips(svg).length).toBe(1)
  expect(unescaped(svg)).toEqual([])
  // The check itself sees a name written as it came.
  expect(unescaped(svg.replace('R&amp;D &lt;x&gt; 1/3', 'R&D <x> 1/3')).length > 0).toBe(true)
})

// Ten demos and a floor of hostile names, each drawn as a hologram: too many for a busy machine in a test's usual five seconds.
test('no hologram of the demos, and none of names made of markup, holds a loose ampersand or angle bracket', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (const [name, svg] of await everyHologram($)) expect(unescaped(svg), name).toEqual([])
  await command($, 'skyggn-demo', 'off')
  // Names that close the text, the title and the drawing they stand in, and open something else.
  const hostile = ['</text></g><script>x</script>', ']]></title><svg onload="x">', '&lt;&amp;&#60;&bogus;', '<!-- --> <![CDATA[ x ]]>', '\'" > < & ; &']
  for (const [i, name] of hostile.entries()) {
    await $.tool.call({ tool: 'Workflow', name, tool_use_id: `tu-${i}` })
    await spawn($, `${name} ${i}`, { tool_use_id: `tu-${i}`, workflow: { runId: `wf_${i}`, agentIndex: 1 }, ...(i ? { parentAgentId: `${hostile[i - 1]} ${i - 1}` } : {}) })
    await shell($, `${name} job ${i}`)
  }
  for (const i of [1, 3]) await end($, `${hostile[i]} ${i}`, 'error')
  const svg = await drawn($)
  expect(pillars(svg).length).toBe(hostile.length)
  expect(arcs(svg).length).toBe(hostile.length - 1)
  expect(brackets(svg).length).toBe(hostile.length)
  expect(plates(svg).length).toBe(2)
  expect(chips(svg).length).toBe(hostile.length)
  expect(unescaped(svg)).toEqual([])
  expect(/<script|<svg onload|<!--|<!\[CDATA/.test(svg)).toBe(false)
})

test('a name in a full-width script is cut by the room it is drawn in: in the row, on a plate, in a caption and in a readout', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // Sixteen kana: drawn 176 wide at 11px, where sixteen letters take 109.
  const kana = 'スキーマのドリフトを確認する作業'
  const korean = '테스트 스위트 전체를 실행하고 보고'
  const hanzi = '数据库迁移计划的全面审查与验证工作'
  const run = '夜间安全审计工作流程'
  // A plate holds its text 4 from each end, centered, and stays inside the frame.
  const held = (svg: string, p: Plate) => {
    expect(drawnWidth(svg, 'nm', p.text) + 8 <= p.right - p.left + NEAR, `"${p.text}" is drawn ${drawnWidth(svg, 'nm', p.text)} wide on a plate of ${p.right - p.left}`).toBe(true)
    expect(Math.abs(p.at - (p.left + p.right) / 2) < NEAR, p.text).toBe(true)
    expect(p.left >= FRAME - NEAR && p.right <= WIDTH - FRAME + NEAR, `${p.text} spans ${p.left} to ${p.right}`).toBe(true)
  }
  // A caption keeps inside its bracket, and the bracket's line breaks for all of what is drawn.
  const onItsLine = (svg: string, b: Bracket) => {
    const half = drawnWidth(svg, 'wf', b.caption) / 2
    expect(b.at - half >= b.left + CAPTION_PAD && b.at + half <= b.right - CAPTION_PAD, `"${b.caption}" spans ${b.at - half} to ${b.at + half}, its bracket ${b.left} to ${b.right}`).toBe(true)
    const gap = new RegExp(`<path d="M${b.left.toFixed(1)} [\\d.]+V[\\d.]+H([\\d.]+)M([\\d.]+) `).exec(svg)
    expect(gap !== null && Number(gap[1]) <= b.at - half && Number(gap[2]) >= b.at + half, `"${b.caption}": the line breaks from ${gap?.[1]} to ${gap?.[2]}`).toBe(true)
  }

  // Three wide slots: the bracket reaches for the room its caption is drawn in, and holds it whole.
  await spawn($, kana)
  await end($, kana, 'error')
  await workflow($, run, 2)
  const roomy = await drawn($)
  const [wide] = brackets(roomy)
  if (!wide) throw new Error('no bracket drawn')
  expect(wide.caption).toBe(`${run} 0/2`)
  onItsLine(roomy, wide)

  // Eight narrow ones, and a second failure beside the first.
  for (const name of [hanzi, korean, '发布说明草稿', 'Lint', 'ＦＵＬＬ ＷＩＤＴＨ']) await spawn($, name)
  await end($, korean, 'error')
  const svg = await drawn($)
  // In the row: two glyphs and the ellipsis where five letters and it would stand, a letter short of the slot.
  const row = names(svg)
  // The workflow's two agents, `夜间安全审计工作流程-1` and `-2`, would both cut to `夜间…`: they
  // drop the prefix they share, as the names that cut alike do.
  expect(row.map(n => n.text)).toEqual(['数据…', '发布…', 'Lint', 'ＦＵ…', '1', '2'])
  const slotOf = (name: string) => pillarOf(svg, name)?.column ?? { left: NaN, right: NaN, top: NaN, bottom: NaN }
  const slot = slotOf('Lint').right - slotOf('Lint').left
  for (const n of row) expect(drawnWidth(svg, 'lbl', n.text) + letterWidth(svg, 'lbl') <= slot, `"${n.text}" and a gap in ${slot}`).toBe(true)
  // On a plate: cut to the 22 letters' room a plate takes, each glyph counting for two. Under the
  // feet the first stops at the frame. The second has only its slot in the row, and keeps inside it.
  const [first, second] = [plateOf(svg, kana), plateOf(svg, korean)]
  if (!first || !second) throw new Error('two names on plates expected')
  // Under the feet the plate leads with its mark; in the row there is no room left for one.
  expect([first.text, second.text]).toEqual(['✕ スキーマのドリフトを…', '테스…'])
  for (const p of [first, second]) held(svg, p)
  expect(Math.abs(first.left - FRAME) < NEAR, `starts at ${first.left}`).toBe(true)
  expect(second.baseline).toBe(row[0]?.y)
  expect(second.left > slotOf(korean).left && second.right < slotOf(korean).right, `${second.left} to ${second.right} in ${slotOf(korean).left} to ${slotOf(korean).right}`).toBe(true)
  // Nothing in the row touches its neighbor.
  const inRow = [...row.map(n => ({ left: n.x - drawnWidth(svg, 'lbl', n.text) / 2, right: n.x + drawnWidth(svg, 'lbl', n.text) / 2 })), second].sort((p, q) => p.left - q.left)
  inRow.forEach((p, i) => {
    const next = inRow[i + 1]
    if (next) expect(p.right < next.left, `${p.right} against ${next.left}`).toBe(true)
  })
  // In a caption: the name gives up its glyphs for the count's room, inside its bracket.
  const [narrow] = brackets(svg)
  if (!narrow) throw new Error('no bracket drawn')
  expect(narrow.caption).toBe('夜间… 0/2')
  expect(narrow.title).toBe(`${run} 0/2`)
  onItsLine(svg, narrow)
  // In a readout: the facts give way to a name that is whole, and one too long is cut clear of them.
  const room = WIDTH - 2 * MARGIN
  const taken = ([who, said]: [string, string]) => drawnWidth(svg, 'nm', who) + 2 * letterWidth(svg, 'nm') + drawnWidth(svg, 'ro', said)
  expect(reads(svg, kana)).toEqual([kana, 'sonnet 5.5 · failed'])
  expect(reads(svg, hanzi)).toEqual([hanzi, 'sonnet 5.5 · running'])
  for (const p of pillars(svg)) expect(taken(reads(svg, p.name)) <= room, `"${reads(svg, p.name).join('" and "')}" take ${taken(reads(svg, p.name))} of ${room}`).toBe(true)

  // Eleven: both names stand under the feet, and a bracket with room for less than five letters
  // of a name, or all of a shorter one, says the count alone.
  await spawn($, 'Docs')
  await workflow($, '审计组', 2)
  const crowded = await drawn($)
  expect(pillars(crowded).length).toBe(11)
  expect(plates(crowded).map(p => p.text)).toEqual(['✕ スキーマのドリフトを…', '✕ 테스트 스위트 전체를 …'])
  for (const p of plates(crowded)) held(crowded, p)
  expect(brackets(crowded).map(b => b.caption)).toEqual(['0/2', '0/2'])
  expect(brackets(crowded).map(b => b.title).sort()).toEqual([`${run} 0/2`, '审计组 0/2'].sort())
})

test('every pillar has a readout, hidden until its column is hovered', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  let seen = 0
  for (const [name, svg] of await everyHologram($)) {
    const all = pillars(svg)
    seen += all.length
    // Each pillar drawn is shaped as a pillar: tip, column, faded group, and a readout hidden by its own attribute.
    expect(all.length, `pillars read in ${name}`).toBe(svg.match(/class="pillar /g)?.length ?? 0)
    expect(svg.match(/class="readout"/g)?.length ?? 0, `readouts in ${name}`).toBe(all.length)
    expect(svg.match(/class="readout" display="none"/g)?.length ?? 0, `hidden readouts in ${name}`).toBe(all.length)
    for (const p of all) expect(readoutOf(p), `${p.name} in ${name}`).toBeDefined()
    // Hidden by a rule as well, and shown by one rule alone: the one that needs the pointer over the pillar's group.
    const rules = (/<style>([^]*?)<\/style>/.exec(svg)?.[1] ?? '').split('\n').filter(rule => rule.includes('readout') || rule.includes('display'))
    expect(rules, name).toEqual(['.readout{display:none}', '.pillar:hover .readout{display:inline}'])
    // Nothing leans on an attribute the frame may strip, and no readout moves.
    expect(svg.includes('pointer-events'), name).toBe(false)
    expect(all.some(p => MOTION.test(p.readout)), name).toBe(false)
    // Each pillar can be told from the others, so a style rule can pick one out.
    expect(new Set(all.map(p => p.id)).size, name).toBe(all.length)
  }
  // The demos between them draw some fifty pillars, so the checks above had something to check.
  expect(seen >= 50, `${seen} pillars`).toBe(true)
})

test('DEMO stands in a readout only in a demo', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await spawn($, 'Check the docs')
  const real = await drawn($)
  expect(reads(real, 'Check the docs')[0]).toBe('Check the docs')
  expect(pillars(real).some(p => p.readout.includes('DEMO'))).toBe(false)

  await command($, 'skyggn-demo', 'nested')
  const demo = await drawn($)
  expect(pillars(demo).length).toBe(3)
  for (const p of pillars(demo)) expect(readoutOf(p)?.who.startsWith('DEMO · '), p.name).toBe(true)
  expect(reads(demo, 'Plan the migration')).toEqual(['DEMO · Plan the migration', 'opus 5.5 · running'])
})

test('the readout takes the header\'s place on an opaque plate, outside the group that fades', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await spawn($, 'finished')
  await end($, 'finished', 'answer')
  await spawn($, 'broken')
  await end($, 'broken', 'error')

  const svg = await drawn($)
  const faded = pillarOf(svg, 'finished')
  const readout = faded && readoutOf(faded)
  if (!faded || !readout) throw new Error('a pillar with a readout expected')
  // The pillar is faded, by the group inside. The readout stands beside that group, not in it,
  // and nothing in it but the band over the column is see-through.
  expect(faded.fade < 1, `fade ${faded.fade}`).toBe(true)
  expect(faded.markup.includes('readout')).toBe(false)
  expect(faded.readout.replace(/^<rect[^>]*>/, '').includes('opacity')).toBe(false)
  // The plate runs from edge to edge of the header's strip, down past the tails of its letters,
  // and stops where the columns start: no pillar, mark or arc can stand in front of it.
  const plate = /^M1 (\d+)V10a9 9 0 0 1 9-9H(\d+)a9 9 0 0 1 9 9V\1z$/.exec(readout.plate)
  if (!plate) throw new Error(`the plate is drawn as ${readout.plate}`)
  const [bottom, right] = [Number(plate[1]), Number(plate[2]) + 9]
  expect(right).toBe(WIDTH - 1)
  expect(bottom > headerFloor(svg), `the plate ends at ${bottom}, the header's letters at ${headerFloor(svg)}`).toBe(true)
  expect(bottom).toBe(faded.column.top)
  // The name starts where the header's title does, the facts end where its counts do, on its baseline.
  const title = /<text x="([\d.]+)" y="([\d.]+)" class="hd"/.exec(svg)
  const count = /<text x="([\d.]+)" y="([\d.]+)" text-anchor="end" class="st"/.exec(svg)
  expect(readout.whoAt).toEqual({ x: Number(title?.[1]), y: Number(title?.[2]) })
  expect(readout.saidEnd).toEqual({ x: Number(count?.[1]), y: Number(count?.[2]) })
  expect(readout.whoAt.x).toBe(MARGIN)
  expect(readout.saidEnd.x).toBe(WIDTH - MARGIN)
  // The name is in plain ink, or in the color of what needs the person.
  const failed = pillarOf(svg, 'broken')
  expect(HEX.test(readout.ink)).toBe(true)
  expect(failed && readoutOf(failed)?.ink).toBe(failed?.color)
  expect(readout.ink === failed?.color).toBe(false)
})

test('a pillar\'s whole column answers the pointer', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await workflow($, 'nightly-audit', 10)
  await spawn($, 'child', { parentAgentId: 'nightly-audit-10' })
  await spawn($, 'grandchild', { parentAgentId: 'child' })
  for (let i = 1; i <= 10; i++) await step($, `nightly-audit-${i}`, 'claude-sonnet-5-5', i)
  for (const i of [2, 3]) await end($, `nightly-audit-${i}`, 'error')

  const svg = await drawn($)
  const all = pillars(svg).sort((a, b) => a.column.left - b.column.left)
  const [b] = brackets(svg)
  if (!b) throw new Error('no bracket drawn')
  expect(all.length).toBe(12)
  expect(all.map(p => p.depth).sort()).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2])
  const lowest = Math.max(...plates(svg).map(p => p.bottom))
  expect(plates(svg).length).toBe(2)
  all.forEach((p, i) => {
    const { column } = p
    // It holds the pillar with its leaning side, and the mark above a failure.
    expect(column.left <= p.x && column.right >= p.x + 1.3 * p.w, `${p.name}: ${column.left} to ${column.right} around ${p.x} to ${p.x + 1.3 * p.w}`).toBe(true)
    // From under the header's letters down to the foot of the names, short of the brackets' lane.
    expect(column.top > headerFloor(svg) && column.top <= p.y - 0.18 * p.w, `${p.name} starts at ${column.top}`).toBe(true)
    if (p.mark) expect(column.top <= p.mark.y - 7.75, `${p.name}'s mark starts at ${p.mark.y - 7.75}`).toBe(true)
    expect(column.bottom >= lowest && column.bottom <= b.line - 5, `${p.name} ends at ${column.bottom}`).toBe(true)
    // Side by side with no gap and no overlap, so the pointer is always over exactly one.
    const next = all[i + 1]
    if (next) expect(Math.abs(column.right - next.column.left) < NEAR, `${column.right} against ${next.column.left}`).toBe(true)
    // The band the readout lays over the column is the column itself.
    expect(readoutOf(p)?.band).toEqual(column)
  })
})

test('the readout names the agent first and whole, then its model and state, and the model gives way to the name', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const agents = ['Lint', 'Review the authentication flow', 'Review the authentication flow and the billing', 'An agent with a name far longer than the header could ever hold']
  for (const name of agents) await spawn($, name)
  await step($, 'Lint')
  await $.tool.call({ tool: 'Read', file_path: 'a.ts', agentId: 'Lint' })

  const svg = await drawn($)
  const [short, medium, long, longest] = agents.map(name => reads(svg, name))
  if (!short || !medium || !long || !longest) throw new Error('four readouts expected')
  // With room for both: the model and the state. No tokens, tools or time: the rows tell those.
  expect(short).toEqual(['Lint', 'sonnet 5.5 · running'])
  expect(medium).toEqual(['Review the authentication flow', 'sonnet 5.5 · running'])
  // A longer name keeps its letters, and the model goes.
  expect(long).toEqual(['Review the authentication flow and the billing', 'running'])
  // Only then is the name cut, to exactly the room that is left.
  expect(longest[1]).toBe('running')
  expect(longest[0].endsWith('…') && agents[3]?.startsWith(longest[0].slice(0, -1)), longest[0]).toBe(true)
  // One line between the header's margins, with two letters between the name and the facts.
  const width = (who: string, said: string) => (who.length + 2) * letterWidth(svg, 'nm') + said.length * letterWidth(svg, 'ro')
  const room = WIDTH - 2 * MARGIN
  for (const [who, said] of [short, medium, long, longest]) expect(width(who, said) <= room, `"${who}" and "${said}" take ${width(who, said)} of ${room}`).toBe(true)
  expect(width(`${longest[0]}x`, longest[1]) > room, `"${longest[0]}" is shorter than ${room} allows`).toBe(true)
  // The model that went would not have fitted.
  expect(width(long[0], 'sonnet 5.5 · running') > room).toBe(true)
})

test('a tip and a readout tell no time, so the clock leaves them as they are until the agent goes quiet', { options: { quietMinutes: 2 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  await spawn($, 'a1')
  const pane = await $.ui.mount(paneOn('desktop'))
  const first = await svgOf(pane)
  expect(pillarOf(first, 'a1')?.tip).toBe('a1 · sonnet 5.5 · running')
  expect(reads(first, 'a1')).toEqual(['a1', 'sonnet 5.5 · running'])
  // A second, half a minute, a minute: the markup stays as it is.
  for (const later of [1000, 29_000, 30_000]) {
    await clock.advance(later)
    expect(await svgOf(pane), `${later} ms later`).toBe(first)
  }
  // Silent past the quiet limit: its state is what moves, in its tip and its readout alike.
  await clock.advance(2 * MINUTE)
  const quiet = await svgOf(pane)
  expect(pillarOf(quiet, 'a1')?.tip).toBe('a1 · sonnet 5.5 · quiet')
  expect(reads(quiet, 'a1')).toEqual(['a1', 'sonnet 5.5 · quiet'])
  await pane.unmount()
})

test('on a real floor an ended task\'s tip says how long it ran, to the minute once past the first; a running one\'s says no time', async ($, on) => {
  // No session is started, so nothing ticks and an hour passes at once.
  const { clock } = engine(on)
  await spawn($, 'a1')
  await shell($, 'quick')
  await shell($, 'slow')
  await shell($, 'long')
  const pane = await $.ui.mount(paneOn('desktop'))
  const tips = async () => {
    await pane.redraw(paneOn('desktop').props)
    return chipTips(await svgOf(pane)).sort()
  }
  await clock.advance(45_000)
  await notify($, 'quick', 'completed')
  await clock.advance(80_000)
  await notify($, 'slow', 'failed')
  const told = await tips()
  expect(told).toEqual(['long · shell · running', 'quick · shell · 45s · done', 'slow · shell · 2m · failed'])
  // An hour on, every tip says the same: an ended task's time is how long it ran, not how long ago.
  await clock.advance(60 * MINUTE)
  expect(await tips()).toEqual(told)
  await pane.unmount()
})

// Over two minutes of ticks, each one a draw of the pane: too many for a busy machine in a test's usual five seconds.
test('a demo draws the same whenever it was loaded, and tells an ended task\'s time by its own clock', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneOn('desktop'))
  for (const scenario of ['mixed', 'background']) {
    // Loaded at five moments, none of them a step of the tips' clock apart.
    const seen = new Set<string>()
    for (const later of [0, 7000, 12_000, 23_000, 31_000]) {
      await clock.advance(later)
      await command($, 'skyggn-demo', scenario)
      seen.add(await svgOf(pane))
    }
    expect(seen.size, scenario).toBe(1)
  }
  // An ended task's time is told to the second, by the clock that stands still; no agent's tip tells one.
  await command($, 'skyggn-demo', 'mixed')
  const svg = await svgOf(pane)
  expect(pillarOf(svg, 'Plan the migration')?.tip).toBe('DEMO · Plan the migration · opus 5.5 · running')
  expect(pillarOf(svg, 'Audit uploads')?.tip).toBe('DEMO · Audit uploads · haiku 5.5 · running')
  await command($, 'skyggn-demo', 'background')
  expect(chipTips(await svgOf(pane))).toEqual([
    'DEMO · npm run dev · shell · running', 'DEMO · go build ./... · shell · 1m00s · done',
    'DEMO · npm run test:e2e · shell · 5m00s · failed', 'DEMO · Watch the deploy log · monitor · running',
  ])
  await pane.unmount()
})

test('no tip or readout holds a token or tool count, nor an agent\'s time, on a real floor or in a demo', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await spawn($, 'Lint')
  await spawn($, 'Scan')
  await step($, 'Lint')
  await $.tool.call({ tool: 'Read', file_path: 'a.ts', agentId: 'Lint' })
  for (const file_path of ['a.ts', 'b.ts']) await $.tool.call({ tool: 'Read', file_path, agentId: 'Scan' })
  const svg = await drawn($)
  expect(pillarOf(svg, 'Lint')?.tip).toBe('Lint · sonnet 5.5 · running')
  expect(pillarOf(svg, 'Scan')?.tip).toBe('Scan · sonnet 5.5 · running')
  expect(reads(svg, 'Lint')[1]).toBe('sonnet 5.5 · running')

  // In the default demo: on the pillars and on a name's plate, the same words.
  await command($, 'skyggn-demo', 'mixed')
  const demo = await drawn($)
  expect(pillarOf(demo, 'Draft release notes')?.tip).toBe('DEMO · Draft release notes · haiku 5.5 · quiet')
  expect(plateOf(demo, 'Draft release notes')?.tip).toBe(pillarOf(demo, 'Draft release notes')?.tip)
  expect(pillarOf(demo, 'Lint the repo')?.tip).toBe('DEMO · Lint the repo · haiku 5.5 · done')
  for (const picture of [svg, demo]) {
    const titles = [...picture.matchAll(/<title>([^<]*)<\/title>/g)].map(m => m[1] ?? '')
    const said = pillars(picture).flatMap(p => [p.tip, readoutOf(p)?.said ?? ''])
    expect(titles.length > 0 && said.length > 0).toBe(true)
    expect([...titles, ...said].filter(w => /\d\s*(tok|tools?)\b/i.test(w)), titles.join(' | ')).toEqual([])
    expect(said.filter(w => /\b\d+(s|m|h\d\dm)\b|\dm\d\ds\b/.test(w)), said.join(' | ')).toEqual([])
  }
})

test('the hologram\'s alt text says what is drawn: who is named, what stands for the rest past 24, and what the chips are', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneOn('desktop'))
  const alts = async () => ((await pane.findAll({ type: 'Svg' })) ?? []).map((svg: any) => String(svg?.props?.alt))
  const alt = HOLOGRAM_ALT
  expect(await alts()).toContain(alt)
  expect(alt.startsWith('Agent hologram: one glowing pillar per agent, height by tokens, color by model, hollow and unlit once finished. ')).toBe(true)
  for (const said of ['Failed and quiet agents are named where there is room.', `Past ${FLOOR} agents a stub counts the rest.`, 'Chips along the bottom are background tasks.']) {
    expect(alt.includes(said), said).toBe(true)
  }
  // Words for a reader who cannot see it: no markup, and nothing a model wrote.
  expect(/[<>&]/.test(alt)).toBe(false)
  await spawn($, 'Fix <b> & "it"')
  expect(await alts()).toContain(alt)
  await pane.unmount()
})

test('the pillar the hover image picks out is the mixed demo\'s first failure', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const svg = await drawn($)
  // scripts/lib/visual.mjs draws `mixed-hover` by showing the readout inside #pillar-5.
  const picked = pillars(svg).find(p => p.id === 'pillar-5')
  if (!picked) throw new Error('no pillar with that id')
  expect(picked.name).toBe('Run test suite')
  expect(picked.state).toBe('failed')
  expect(readoutOf(picked)?.who).toBe('DEMO · Run test suite')
  expect(readoutOf(picked)?.said).toBe('sonnet 5.5 · failed')
  // An id is a pillar's place on the floor, left to right.
  const floor = pillars(svg).sort((a, b) => a.x - b.x)
  expect(floor.map(p => p.id)).toEqual(floor.map((_, i) => `pillar-${i}`))
})

// ---------- a finished agent is hollow, and the floor's words say what they are ----------

// A pillar's faces as drawn: the side's, the top's and the front's fill, whether the front glows,
// how wide and whether dashed its edge is, what its reflection starts at, and the outline's color.
function facesOf(p: Pillar): { side: number; top: number; front: number; glow: boolean; edge: number; dashed: boolean; reflect: number; stroke: string } {
  const polys = [...p.markup.matchAll(/<polygon [^>]*fill-opacity="([\d.]+)" stroke="(#[0-9a-f]{6})"/g)]
  const front = /<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+" fill="#[0-9a-f]{6}" fill-opacity="([\d.]+)" stroke="(#[0-9a-f]{6})" stroke-opacity="[\d.]+" stroke-width="([\d.]+)"([^>]*)>/.exec(p.markup)
  return {
    side: Number(polys[0]?.[1]), top: Number(polys[1]?.[1]), front: Number(front?.[1]),
    glow: (front?.[4] ?? '').includes('filter="url(#glow)"'), edge: Number(front?.[3]), dashed: (front?.[4] ?? '').includes('stroke-dasharray'),
    reflect: Number(/<stop offset="0" stop-color="#[0-9a-f]{6}" stop-opacity="([\d.]+)"/.exec(p.markup)?.[1]), stroke: front?.[2] ?? '',
  }
}

test('a finished pillar is hollow and unlit, its outline in its model\'s color; running, quiet and failed are drawn as they were', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const svg = await drawn($)
  const all = pillars(svg)
  const finished = all.filter(p => ['done', 'stopped', 'ended'].includes(p.state))
  expect(finished.map(p => p.name).sort()).toEqual(['Audit auth', 'Lint the repo', 'Scan indexes'])
  for (const p of finished) {
    expect(facesOf(p), p.name).toEqual({ side: 0.02, top: 0.14, front: 0.03, glow: false, edge: 1, dashed: false, reflect: 0.08, stroke: p.color })
    // Fainter than live, by depth too, but far less than a solid pillar once faded.
    expect(p.fade, p.name).toBe(Number((0.7 * (1 - 0.1 * p.depth)).toFixed(2)))
  }
  // The outline keeps the model's color: a finished haiku is the color of a running one.
  expect(pillarOf(svg, 'Lint the repo')?.color).toBe('#7dffb2')
  expect(pillarOf(svg, 'Lint the repo')?.color).toBe(pillarOf(svg, 'Draft release notes')?.color)
  for (const p of all.filter(p => p.state === 'running')) expect(facesOf(p), p.name).toEqual({ side: 0.09, top: 0.6, front: 0.18, glow: true, edge: 1, dashed: false, reflect: 0.22, stroke: p.color })
  for (const p of all.filter(p => p.state === 'failed')) expect(facesOf(p), p.name).toEqual({ side: 0.26, top: 0.6, front: 0.42, glow: true, edge: 1, dashed: false, reflect: 0.22, stroke: '#ff6b81' })
  // A quiet one keeps its faces and glow, with a dashed edge 1.3 wide.
  expect(facesOf(pillarOf(svg, 'Draft release notes') as Pillar)).toEqual({ side: 0.09, top: 0.6, front: 0.18, glow: true, edge: 1.3, dashed: true, reflect: 0.22, stroke: '#7dffb2' })
  expect(all.filter(p => p.state === 'running' || p.state === 'quiet').every(p => p.fade === Number((1 - 0.1 * p.depth).toFixed(2)))).toBe(true)
  // Nothing about a finished one moves.
  for (const p of finished) expect(MOTION.test(p.markup), p.name).toBe(false)
})

test('a stopped pillar is hollow too, and its name leads with the rows\' mark for it', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (const name of ['Plan', 'Lint', 'Scan']) await spawn($, name)
  await end($, 'Lint', 'answer')
  await end($, 'Scan', 'aborted')
  const svg = await drawn($)
  expect(pillarOf(svg, 'Scan')?.state).toBe('stopped')
  for (const name of ['Lint', 'Scan']) expect(facesOf(pillarOf(svg, name) as Pillar).front, name).toBe(0.03)
  expect(facesOf(pillarOf(svg, 'Plan') as Pillar).front).toBe(0.18)
  expect(names(svg).map(n => n.text).sort()).toEqual(['Plan', '■ Scan', '✓ Lint'].sort())
})

test('a finished name stands outside the fade in the muted ink, whole with its mark only where the slot holds both', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'nested')
  const svg = await drawn($)
  const look = lookOf('grid')
  // Each name is the pillar's own, after its faded group: never inside it.
  for (const p of pillars(svg)) {
    expect(p.markup.includes('class="lbl"'), p.name).toBe(false)
    expect(p.label.includes('class="lbl"'), p.name).toBe(true)
  }
  const label = (name: string) => pillarOf(svg, name)?.label ?? ''
  // Finished: the muted ink at full strength, led by its mark.
  expect(label('Scan indexes')).toContain(`style="fill:${look.muted};opacity:1">✓ Scan indexes<`)
  // Live: the label at 0.8 of the pillar's fade where it stands back, plain in front, each whole where
  // its slot holds it: these slots hold eighteen letters and a gap.
  expect(label('Plan the migration')).toMatch(/class="lbl">Plan the migration</)
  expect(label('Check schema drift')).toMatch(/class="lbl" style="opacity:0\.72">Check schema drift</)
  // The `.lbl` rule is the live name's: the label color at 0.8.
  expect(svg).toMatch(new RegExp(`\\.lbl\\{[^}]*fill:${look.label};opacity:\\.8\\}`))
})

test('a finished name too long for its slot with the mark is cut as it was while live, with no mark', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const long = 'Review the authentication flow'
  for (const name of ['a', 'b', 'c', 'd', 'e', 'f', long, 'Lint']) await spawn($, name)
  const live = names(await drawn($)).map(n => n.text)
  await end($, long, 'answer')
  await end($, 'Lint', 'answer')
  const done = names(await drawn($)).map(n => n.text)
  const cutLong = live.find(text => text.startsWith('Revi')) ?? ''
  expect(cutLong.endsWith('…')).toBe(true)
  // The mark takes no letter from a name: the cut name is the same, and only a name that fits with it gets it.
  expect(done).toContain(cutLong)
  expect(done).toContain('✓ Lint')
  expect(live).toContain('Lint')
})

test('a plate leads with its state\'s mark, or with the word where the palette\'s color for it is a gray', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const grid = plates(await drawn($)).map(p => p.text)
  for (const text of ['✕ Run test suite', '✕ Audit billing', '◌ Draft release notes']) expect(grid, text).toContain(text)
})

for (const [palette, quietLead] of [['paper', 'quiet '], ['warm', 'quiet '], ['mono', 'quiet '], ['lit', '◌ '], ['hologram', '◌ '], ['ember', '◌ ']] as const) {
  test(`in ${palette} a quiet plate leads with ${quietLead === '◌ ' ? 'its mark' : 'the word'}, and a failed one with ✕`, { options: { palette } }, async ($, on) => {
    engine(on)
    await start($, 'desktop')
    await command($, 'skyggn-demo', 'mixed')
    const all = plates(await drawn($))
    expect(all.find(p => p.tip.endsWith(' · quiet'))?.text).toBe(`${quietLead}Draft release notes`)
    expect(all.filter(p => p.tip.endsWith(' · failed')).map(p => p.lead)).toEqual(['✕ ', '✕ '])
  })
}

test('a workflow\'s bracket and name are the workflow\'s color, and only its count the run\'s state', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'workflow')
  const svg = await drawn($)
  const look = lookOf('grid')
  const group = /<g class="run-bracket">[^]*?<\/g>/.exec(svg)?.[0] ?? ''
  expect(group).toContain(`stroke="${look.workflow}" stroke-width="1.4" filter="url(#glow)"`)
  expect(group).toContain(`<tspan fill="${look.workflow}" style="fill:${look.workflow}">nightly-audit </tspan><tspan fill="${look.state.failed}" style="fill:${look.state.failed}">2/4 ✕1</tspan>`)
  expect(brackets(svg)[0]?.caption).toBe('nightly-audit 2/4 ✕1')
})

test('workflows whose names share a prefix drop it on the floor, and the tip keeps the whole name', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (const name of ['release-notes-draft', 'release-notes-check', 'release-notes-publish']) await workflow($, name, 2)
  const svg = await drawn($)
  expect(brackets(svg).map(b => b.caption).sort()).toEqual(['…check 0/2', '…draft 0/2', '…publish 0/2'])
  expect(brackets(svg).map(b => b.title).sort()).toEqual(['release-notes-check 0/2', 'release-notes-draft 0/2', 'release-notes-publish 0/2'])
})

test('a prefix shared to the letter but not to a word\'s edge is not dropped', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // `rel` is shared to the letter, not to a word's edge: nothing is dropped.
  for (const name of ['relabel', 'release']) await workflow($, name, 2)
  expect(brackets(await drawn($)).map(b => b.caption).sort()).toEqual(['relabel 0/2', 'release 0/2'])
})

test('a prefix of three letters is not dropped, though it ends at a word\'s edge', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (const name of ['ab-one', 'ab-two']) await workflow($, name, 2)
  expect(brackets(await drawn($)).map(b => b.caption).sort()).toEqual(['ab-one 0/2', 'ab-two 0/2'])
})

test('a workflow alone keeps its whole name, however it is written', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await workflow($, 'release-notes-draft', 2)
  expect(brackets(await drawn($)).map(b => b.caption)).toEqual(['release-notes-draft 0/2'])
})

test('a name its bracket has no room for drops to the lane below, under the bracket\'s end, in the workflow\'s color', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'releases')
  const svg = await drawn($)
  const look = lookOf('grid')
  expect(brackets(svg).map(b => b.caption)).toEqual(['…check 3/6 ✕1', '…draft 6/6', ''])
  expect(brackets(svg)[2]?.title).toBe('release-notes-publish 0/1')
  const publish = [...svg.matchAll(/<g class="run-bracket">[^]*?<\/g>/g)].map(m => m[0]).find(group => group.includes('>…publish<')) ?? ''
  const right = brackets(svg)[2]?.right ?? NaN
  // A thin tick from the bracket's end down to the lane, then the name and the count, ending there.
  expect(publish).toContain(`<path d="M${right.toFixed(1)} 186V194" stroke="${look.workflow}" stroke-opacity="0.6" stroke-width="0.8"/>`)
  expect(publish).toMatch(new RegExp(`<text x="[\\d.]+" y="203" text-anchor="end" class="wf"><tspan fill="${look.workflow}" style="fill:${look.workflow}">…publish</tspan><tspan fill="${look.state.running}" style="fill:${look.state.running}"> 0/1</tspan></text>`))
  // The crowd's short bracket has no room for its count either: its name and count drop below it.
  await command($, 'skyggn-demo', 'crowd')
  const crowd = await drawn($)
  expect(brackets(crowd).map(b => b.caption)).toEqual(['review-services 19/30 ✕1', ''])
  expect(crowd).toMatch(/y="203" text-anchor="end" class="wf"><tspan fill="#c792ff" style="fill:#c792ff">ship-notes<\/tspan><tspan fill="#[0-9a-f]{6}" style="fill:#[0-9a-f]{6}"> 1\/2<\/tspan><\/text>/)
  // Clear of the chips and the note in that lane.
  const note = taskNote(crowd)
  const dropAt = Number(/<text x="([\d.]+)" y="203" text-anchor="end" class="wf">/.exec(crowd)?.[1])
  expect(note !== undefined && dropAt - 'ship-notes 1/2'.length * letterWidth(crowd, 'wf') > note.x + drawnWidth(crowd, 'lbl', note.text), `${dropAt} against ${note?.x}`).toBe(true)
})

// The names dropped to the task lane, each as the span it is drawn over.
function drops(svg: string): { text: string; from: number; to: number }[] {
  return [...svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" text-anchor="end" class="wf">((?:<tspan[^>]*>[^<]*<\/tspan>)*)<\/text>/g)].map(m => {
    const text = (m[2] ?? '').replace(/<[^>]+>/g, '')
    const to = Number(m[1])
    return { text, from: to - drawnWidth(svg, 'wf', text), to }
  })
}

for (const [label, names, loose] of [
  ['two long names', ['alpha-workflow-for-docs', 'bravo-workflow-for-tests'], 8],
  ['three short ones', ['lint-pass', 'type-pass', 'docs-pass'], 12],
] as const) {
  test(`names dropped to the task lane never print over each other: ${label} side by side`, async ($, on) => {
    engine(on)
    await start($, 'desktop')
    for (let i = 1; i <= loose; i++) await spawn($, `Loose ${i}`)
    for (const name of names) await workflow($, name, 1)
    const svg = await drawn($)
    const lane = drops(svg)
    // At least one drops, so the rule is put to the test, and no two drops share the lane.
    expect(lane.length, JSON.stringify(lane)).toBeGreaterThan(0)
    for (const [i, a] of lane.entries()) for (const b of lane.slice(i + 1)) expect(a.to <= b.from || b.to <= a.from, `${a.text} [${a.from}, ${a.to}] over ${b.text} [${b.from}, ${b.to}]`).toBe(true)
    // Each drop is one workflow's whole name, with its count when the bracket had no room for it.
    for (const d of lane) expect(names.some(name => d.text === name || d.text === `${name} 0/1`), d.text).toBe(true)
  })
}

// A second run of a workflow already on the floor, under a run id of its own.
async function rerun($: any, name: string, count: number) {
  await $.tool.call({ tool: 'Workflow', name, tool_use_id: `tu-${name}-again` })
  for (let i = 1; i <= count; i++) await spawn($, `${name}-again-${i}`, { tool_use_id: `tu-${name}-again`, workflow: { runId: `wf_${name}_again`, agentIndex: i } })
}

test('two runs of one workflow are not siblings: both keep their whole name', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await workflow($, 'nightly-audit', 2)
  await rerun($, 'nightly-audit', 2)
  const svg = await drawn($)
  expect(brackets(svg).map(b => b.title)).toEqual(['nightly-audit 0/2', 'nightly-audit 0/2'])
  expect(brackets(svg).map(b => b.caption)).toEqual(['nightly-audit 0/2', 'nightly-audit 0/2'])
})

test('an unrelated workflow beside siblings leaves their shared prefix dropped, and keeps its own name', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (const name of ['release-notes-draft', 'release-notes-check', 'release-notes-publish', 'lint']) await workflow($, name, 2)
  const all = brackets(await drawn($))
  expect(all.find(b => b.title === 'lint 0/2')?.caption).toBe('lint 0/2')
  // Each sibling's caption leads with `…` and what is left of its own name, never `releas…`.
  for (const tail of ['draft', 'check', 'publ']) expect(all.find(b => b.title.startsWith(`release-notes-${tail}`))?.caption, tail).toMatch(new RegExp(`^…${tail}`))
})

test('the bracket lane and the task lane sit two lower than they did', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'crowd')
  const svg = await drawn($)
  // The floor is at 144: the bracket's line at 186, its caption on 190; chips from 195, the note on 203.
  expect(brackets(svg).map(b => [b.line, b.caption ? b.baseline : 190])).toEqual([[186, 190], [186, 190]])
  expect(brackets(svg)[0]?.caption).not.toBe('')
  expect(new Set(chips(svg).map(c => c.y))).toEqual(new Set([195]))
  expect(taskNote(svg)?.y).toBe(203)
})

// ---------- names that cut alike ----------

// Eight pillars: every agent is named in the row, each cut to six letters.
const EIGHT = ['review:docs', 'review:changes', 'review:runs', 'build:join', 'build:follow4', 'Plan', 'Lint', 'Scan']

test('names that would cut to the same letters drop the prefix they share, by the workflows\' rule, then are cut to the row\'s letters', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (const name of EIGHT) await spawn($, name)
  const svg = await drawn($)
  // Cut with no prefix dropped, four would read `revie…` or `build…`.
  expect(cut('review:docs', 6)).toBe('revie…')
  expect(names(svg).map(n => n.text)).toEqual(['docs', 'chang…', 'runs', 'join', 'follo…', 'Plan', 'Lint', 'Scan'])
  // The tip and the readout keep the whole name.
  for (const name of EIGHT) {
    expect(pillarOf(svg, name)?.name, name).toBe(name)
    expect(pillarOf(svg, name)?.readout, name).toContain(`>${name}</text>`)
  }
  // The same agents draw the same picture.
  expect(await drawn($)).toBe(svg)
})

test('three alike drop the prefix they share; a fourth cut alike that shares none at a word\'s edge keeps its own', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // `reviewer-notes` cuts to `revie…` too, but shares only `review`, which ends at no word's edge.
  for (const name of ['review:docs', 'review:changes', 'review:runs', 'reviewer-notes', 'Plan', 'Lint', 'Scan', 'Audit']) await spawn($, name)
  expect(names(await drawn($)).map(n => n.text)).toEqual(['docs', 'chang…', 'runs', 'revie…', 'Plan', 'Lint', 'Scan', 'Audit'])
})

test('names that do not cut alike keep their prefix, though they share one', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // Short enough for the row: nothing is cut, so nothing drops.
  for (const name of ['ab:one', 'ab:two', 'Plan', 'Lint']) await spawn($, name)
  expect(names(await drawn($)).map(n => n.text)).toEqual(['ab:one', 'ab:two', 'Plan', 'Lint'])
})

test('a name that would be left empty keeps its whole text and is cut as any name is; the other still drops', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  for (const name of ['review:', 'review:changes', ...EIGHT.slice(3), 'Audit']) await spawn($, name)
  // `review:` is all prefix: it keeps itself, cut as any name is, beside `chang…`.
  expect(names(await drawn($)).map(n => n.text)).toEqual([cut('review:', 6), 'chang…', 'join', 'follo…', 'Plan', 'Lint', 'Scan', 'Audit'])
})

test('names that would still read like another keep their whole text and are cut as any name is', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // `review:docs` would read `docs`, which another agent is called: neither of the pair drops.
  for (const name of ['review:docs', 'review:runs', 'docs', 'build:join', 'build:follow4', 'Plan', 'Lint', 'Scan']) await spawn($, name)
  expect(names(await drawn($)).map(n => n.text)).toEqual(['revie…', 'revie…', 'docs', 'join', 'follo…', 'Plan', 'Lint', 'Scan'])
})

test('two groups that would drop to the same word both keep their whole text; a third group still drops', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // `review:docs` and `buildx:docs` would both read `docs`: each of their groups keeps its names.
  for (const name of ['review:docs', 'review:runs', 'buildx:docs', 'buildx:join', 'check:alpha', 'check:beta1', 'Plan', 'Lint']) await spawn($, name)
  const texts = names(await drawn($)).map(n => n.text)
  expect(texts).toEqual(['revie…', 'revie…', 'build…', 'build…', 'alpha', 'beta1', 'Plan', 'Lint'])
  // No two different names ever read the same where one of them dropped.
  expect(texts.filter(t => !t.endsWith('…')).length).toBe(new Set(texts.filter(t => !t.endsWith('…'))).size)
})

test('a name that would drop to another agent\'s whole name keeps its whole text, with its group', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // `review:review:notes` would read `review:notes`, the other agent's whole name.
  for (const name of ['review:notes', 'review:review:notes', ...EIGHT.slice(3), 'Audit']) await spawn($, name)
  expect(names(await drawn($)).map(n => n.text)).toEqual(['revie…', 'revie…', 'join', 'follo…', 'Plan', 'Lint', 'Scan', 'Audit'])
})

test('the same names on plates, past eight pillars: a failed and a quiet agent drop what they share', { options: { quietMinutes: 1 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  const failed = 'review-services:billing-webhooks'
  const quiet = 'review-services:billing-events'
  for (const name of [failed, quiet, ...Array.from({ length: 8 }, (_, i) => `Helper ${i + 1}`)]) await spawn($, name)
  await end($, failed, 'error')
  await clock.advance(MINUTE + 1000)
  for (let i = 1; i <= 8; i++) await step($, `Helper ${i}`)
  const svg = await drawn($)
  // Cut with no prefix dropped, both plates would read `review-services:billi…`.
  expect(cut(failed, NAME_LETTERS)).toBe(cut(quiet, NAME_LETTERS))
  expect(plateOf(svg, failed)?.name).toBe('webhooks')
  expect(plateOf(svg, quiet)?.name).toBe('events')
  expect(plateOf(svg, failed)?.tip.startsWith(`${failed} · `)).toBe(true)
})

test('every demo\'s names cut like no other, so each is drawn whole or cut at its end', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const wholeOrCut = (text: string, name: string) => text === name || (text.endsWith('…') && name.startsWith(text.slice(0, -1)))
  for (const [scene, svg] of await everyHologram($)) {
    for (const p of pillars(svg)) {
      const said = /class="lbl"[^>]*>([^<]*)</.exec(p.label)?.[1]
      if (said !== undefined) expect(wholeOrCut(said.replace(/^[✓■□] /, ''), p.name), `${scene}: ${said} for ${p.name}`).toBe(true)
    }
    for (const p of plates(svg)) {
      const name = p.tip.replace(/^DEMO · /, '').split(' · ')[0] ?? ''
      expect(wholeOrCut(p.name, name), `${scene}: ${p.name} for ${name}`).toBe(true)
    }
  }
})

test('one rule for the workflows\' names and the agents\': what each name reads as', () => {
  const bare = (_: string, rest: string) => rest
  expect([...dropShared(['release-notes-draft', 'release-notes-check'], (_, rest) => `…${rest}`)]).toEqual([['release-notes-draft', '…draft'], ['release-notes-check', '…check']])
  expect([...dropShared(['review:docs', 'review:changes', 'review:runs'], bare).values()]).toEqual(['docs', 'changes', 'runs'])
  // Read like a name beside them: none drops.
  expect([...dropShared(['review:docs', 'review:runs'], bare, ['docs']).values()]).toEqual(['review:docs', 'review:runs'])
  // All prefix: that name keeps itself, and the other still drops.
  expect([...dropShared(['review:', 'review:changes'], bare).values()]).toEqual(['review:', 'changes'])
  // Under four letters, or not at a word's edge: nothing drops.
  expect([...dropShared(['ab-one', 'ab-two'], bare).values()]).toEqual(['ab-one', 'ab-two'])
  expect([...dropShared(['relabel', 'release'], bare).values()]).toEqual(['relabel', 'release'])
  // The same name twice is one name.
  expect([...dropShared(['nightly-audit', 'nightly-audit'], bare)]).toEqual([['nightly-audit', 'nightly-audit']])
})
