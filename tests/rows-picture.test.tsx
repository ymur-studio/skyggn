// The look fold's three rows of the pane's picture, against what each surface draws. `token scale`
// and `tokens counted` are offered wherever the pane draws its picture or its bar line: Desktop, the
// phone and the editor draw the picture, the terminal and a pane with its picture off draw the bar
// line. `floor motion` is offered on Desktop alone, where the floor is drawn as a layer of its own;
// the phone and the editor draw the picture still. Each row does what it says on each of them, at
// every value, for a demo and for a real crew; each row's note, and the legend, say only what that
// surface draws; the band above the prompt is drawn the same whatever the rows hold.
import { expect, test } from 'claude-code/testing'

import { pictureTokens } from '../mod/hooks/register'
import { demoCards, LOOK_FOLD, scenarioById } from '../mod/hooks/scenarios'
import type { Act } from '../mod/hooks/scenarios'
import { fmtTok } from '../mod/hooks/view'
import type { Card } from '../mod/types'
import { bandOn, command, drive, engine, keyed, laid, paneOn, spawnReal, stable, start } from './harness'
import { paneLayers } from './picture-layers'

type Surface = 'desktop' | 'mobile' | 'vscode' | 'terminal'
type Row = 'scale' | 'fresh' | 'motion'
type Rows = Partial<Record<Row, boolean>>

const fold: Act = { do: 'open', id: LOOK_FOLD }
const sw = (what: Row | 'pane', on: boolean): Act => ({ do: 'switch', what, on }) as Act

// The words of each row's note, by what the surface draws.
const NOTES = {
  picture: { scale: 'dashed lines with round figures', fresh: 'the pillars\' heights and dashed lines; the rows and header count all', motion: 'the floor flows and rings spread while an agent works, unless the system asks for less motion' },
  bars: { scale: 'the tallest bar\'s figure at the line\'s end', fresh: 'the bars and their figure; the rows still count all' },
} as const

// The legend's lines of the floor's motion, of the dashed lines by what a pillar counts, and of the
// bar line's `max` by what the bars count.
const LEGEND_MOTION = 'The floor flows and rings spread while an agent is at work. Still means none is.'
const LEGEND_SCALE = {
  all: 'Dashed lines: a front-row pillar that reaches one has used that many tokens.',
  fresh: 'Dashed lines: a front-row pillar that reaches one has used that many tokens, cache reads left out.',
} as const
const LEGEND_TOP = { all: 'max 140k  tallest bar\'s tokens', fresh: 'max 140k  tallest bar, no cache reads' } as const
const countOf = (rows: Rows) => (rows.fresh ? 'fresh' : 'all')
const otherCount = (rows: Rows) => (rows.fresh ? 'all' : 'fresh')

// Every place a person reads the pane: where it is, whether its picture is switched off, and whose
// agents it shows.
type Place = { name: string; surface: Surface; isPaneOff?: boolean; crew: 'demo' | 'real' }
const PLACES: Place[] = [
  { name: 'Desktop, a demo', surface: 'desktop', crew: 'demo' },
  { name: 'Desktop, a real crew', surface: 'desktop', crew: 'real' },
  { name: 'Desktop with the picture off, a demo', surface: 'desktop', isPaneOff: true, crew: 'demo' },
  { name: 'Desktop with the picture off, a real crew', surface: 'desktop', isPaneOff: true, crew: 'real' },
  { name: 'the terminal, a demo', surface: 'terminal', crew: 'demo' },
  { name: 'the terminal, a real crew', surface: 'terminal', crew: 'real' },
  { name: 'the phone, a demo', surface: 'mobile', crew: 'demo' },
  { name: 'the phone, a real crew', surface: 'mobile', crew: 'real' },
  { name: 'the editor, a demo', surface: 'vscode', crew: 'demo' },
  { name: 'the editor, a real crew', surface: 'vscode', crew: 'real' },
]

// The real crew: three agents whose tokens tell the two counts apart. `big` has read most of its
// tokens from the cache, so it stands tallest counting all and lowest without cache reads; `wide`
// the other way round. `done` has ended; `big` and `wide` are at work.
const USAGE: Record<string, { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number }> = {
  big: { input_tokens: 1_000, output_tokens: 200, cache_read_input_tokens: 90_000, cache_creation_input_tokens: 0 },
  wide: { input_tokens: 20_000, output_tokens: 600, cache_read_input_tokens: 0, cache_creation_input_tokens: 400 },
  done: { input_tokens: 4_000, output_tokens: 100, cache_read_input_tokens: 6_000, cache_creation_input_tokens: 0 },
}
const realCard = (id: string): Card => {
  const u = USAGE[id] ?? USAGE.done!
  return { input: u.input_tokens, output: u.output_tokens, cacheRead: u.cache_read_input_tokens, cacheWrite: u.cache_creation_input_tokens } as Card
}

// Each step answers with its agent's usage: `engine` registers every hook but its own step, and this
// one in its place.
function realUsage(on: any) {
  engine((name: string, ...rest: unknown[]) => (name === 'turn.step' ? undefined : on(name, ...rest)))
  on('turn.step', async function* (_: any, e: any) {
    const usage = { ...(USAGE[e.agentId] ?? USAGE.done), model: e.model }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage }
  })
}

async function crewOf($: any, place: Place): Promise<Card[]> {
  if (place.crew === 'demo') {
    await command($, 'skyggn-demo', 'mixed')
    return Object.values(demoCards(scenarioById('mixed')!, 10_000_000, 60_000))
  }
  for (const id of Object.keys(USAGE)) {
    await spawnReal($, id)
    for await (const _ of $.turn.step({ turnId: `t-${id}`, index: 0, model: 'claude-sonnet-5-5', messageCount: 3, agentId: id })) void _
  }
  await $.turn.complete({ turnId: 't-done', agentId: 'done', answer: '', durationMs: 1, isAborted: false, reason: 'answer' })
  return Object.keys(USAGE).map(realCard)
}

// The rows the fold offers of the three, each with what is in force and its note.
function offered(tree: unknown): Record<string, { isOn: boolean; note: string }> {
  const out: Record<string, { isOn: boolean; note: string }> = {}
  for (const what of ['scale', 'fresh', 'motion'] as const) {
    if (keyed(tree, `look-${what}`) === undefined) continue
    const on = keyed(tree, `look-${what}-on`) as { props: Record<string, unknown> }
    out[what] = { isOn: !on.props.dimColor, note: laid(keyed(tree, `look-${what}-note`)).trim() }
  }
  return out
}

// What the pane draws of the three, read from its tree: the picture's levels, heights and floor
// motion, or the bar line's bars and its `max` figure. The agents' rows, which count all whatever the
// rows hold, are read too.
type Drawn = { kind: 'picture' | 'bars'; levels?: boolean; dashed?: boolean; heights: string; flows?: boolean; top?: string; rows: string; svgs: number }
const FACE = /<g class="body depth-\d">\s*<g opacity="[\d.]+">[^]*?<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="([\d.]+)"/g
function svgCount(node: unknown): number {
  if (Array.isArray(node)) return node.reduce((n: number, kid) => n + svgCount(kid), 0)
  if (!node || typeof node !== 'object') return 0
  const el = node as { type?: string; children?: unknown[] }
  return (el.type === 'Svg' ? 1 : 0) + svgCount(el.children ?? [])
}
function rowKeys(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach(kid => rowKeys(kid, out))
  else if (node && typeof node === 'object') {
    const el = node as { props?: Record<string, unknown>; children?: unknown[] }
    if (typeof el.props?.key === 'string' && /^a-/.test(el.props.key)) out.push(el.props.key)
    rowKeys(el.children ?? [], out)
  }
  return out
}
async function drawnOf(pane: any, place: Place): Promise<Drawn> {
  const tree = await pane.drawn()
  const rows = rowKeys(tree).map(key => laid(keyed(tree, key))).join('\n')
  const svgs = svgCount(tree)
  const skyline = keyed(tree, 'skyline') as { children?: unknown[] } | undefined
  if (skyline) {
    // After the head: a Text a bar, then the count of the bars left out, then `max` and its figure.
    const [, ...kids] = ((skyline.children ?? []) as unknown[]).map(kid => laid(kid))
    const top = kids.find(kid => kid.startsWith('  max '))
    const bars = kids.filter(kid => /^[▁▂▃▄▅▆▇█]$/.test(kid)).join('')
    expect(kids.filter(kid => kid !== top && !/^[▁▂▃▄▅▆▇█]$/.test(kid) && !/^ \+\d+$/.test(kid))).toEqual([])
    return { kind: 'bars', heights: bars, top, rows, svgs }
  }
  const layers = await paneLayers(pane, { layered: place.surface === 'desktop' })
  const heights = [...layers.picture.matchAll(FACE)].map(m => m[1]).join(' ')
  const levels = layers.picture.includes('<g class="levels">')
  const dashed = /<g class="levels"><path [^>]*stroke-dasharray="3 3"/.test(layers.picture)
  return { kind: 'picture', levels, dashed, heights, flows: layers.joined.includes('class="grid flow"'), rows, svgs }
}

const VALUES: Rows[] = [false, true].flatMap(scale => [false, true].flatMap(fresh => [false, true].map(motion => ({ scale, fresh, motion }))))

for (const place of PLACES) {
  test(`the picture's rows offer what ${place.name} draws, at every value, and leave the band as it was`, { options: { bandPicture: true }, timeoutMs: 60_000 }, async ($, on) => {
    if (place.crew === 'real') realUsage(on)
    else engine(on)
    await $.session.start({ cwd: '/', surface: place.surface, isInteractive: true })
    const crew = await crewOf($, place)
    const seat = paneOn(place.surface === 'terminal' ? 'terminal' : 'desktop')
    const pane = await $.ui.mount({ ...seat, surface: place.surface })
    const band = place.surface === 'terminal' ? undefined : await $.ui.mount({ ...bandOn('desktop'), surface: place.surface })
    const bandAt = async () => (band ? JSON.stringify(stable(await band.drawn())) : '')
    await drive($, pane, fold)
    if (place.isPaneOff) await drive($, pane, sw('pane', false))
    const bandBefore = await bandAt()
    const isPicture = place.surface !== 'terminal' && !place.isPaneOff
    const notes = isPicture ? NOTES.picture : NOTES.bars
    const hasMotion = isPicture && place.surface === 'desktop'
    const where = (rows: Rows) => `${place.name} at ${JSON.stringify(rows)}`
    // Every value of the rows offered here, each pressed as a person would.
    const seen: [Rows, Drawn][] = []
    for (const value of VALUES.filter(v => hasMotion || v.motion)) {
      for (const what of ['scale', 'fresh', ...(hasMotion ? ['motion'] : [])] as Row[]) await drive($, pane, sw(what, value[what]!))
      const tree = await pane.drawn()
      const rows = offered(tree)
      // What is offered, here: the scale and the count everywhere, the floor's motion on Desktop's picture.
      expect(Object.keys(rows), where(value)).toEqual(['scale', 'fresh', ...(hasMotion ? ['motion'] : [])])
      for (const [what, row] of Object.entries(rows)) {
        expect(row.isOn, `${where(value)}: ${what} in force`).toBe(value[what as Row])
        expect(row.note, `${where(value)}: ${what}'s note`).toBe(notes[what as keyof typeof notes])
      }
      const drawn = await drawnOf(pane, place)
      expect(drawn.kind, where(value)).toBe(isPicture ? 'picture' : 'bars')
      if (drawn.kind === 'picture') {
        // The dashed lines with round figures, while the scale is on, and none while it is off.
        expect(drawn.levels, `${where(value)}: the levels`).toBe(value.scale)
        expect(drawn.dashed, `${where(value)}: the levels dashed`).toBe(value.scale)
        expect(drawn.top, where(value)).toBeUndefined()
        // The floor flows on Desktop with the motion on, an agent at work; the phone and the editor draw it still.
        expect(drawn.flows, `${where(value)}: the floor flowing`).toBe(hasMotion && value.motion)
      } else {
        // No picture: the bar line ends with `max` and the tallest drawn bar's figure while the scale is on.
        expect(drawn.svgs, where(value)).toBe(0)
        const tallest = Math.max(...crew.map(c => pictureTokens(c, value.fresh ? 'fresh' : 'all')))
        expect(drawn.top, `${where(value)}: the line's end`).toBe(value.scale ? `  max ${fmtTok(tallest)}` : undefined)
        // Every agent has its bar here, and the bars are measured against the tallest as they count:
        // the tallest stands full height under either count.
        expect(drawn.heights.length, where(value)).toBe(crew.length)
        expect(drawn.heights.includes('█'), `${where(value)}: the tallest bar full height`).toBe(true)
      }
      // The legend says what is drawn: the floor's motion where it moves, the dashed lines where they stand.
      await pane.press({ key: 'legend-toggle' })
      const said = (await pane.findAll({ type: 'Text' })).map((t: { text: string }) => t.text)
      expect(said.includes(LEGEND_MOTION), `${where(value)}: the legend's floor line`).toBe(hasMotion && value.motion)
      expect(said.includes(LEGEND_SCALE[countOf(value)]), `${where(value)}: the legend's dashed lines`).toBe(isPicture && value.scale)
      expect(said.includes(LEGEND_SCALE[otherCount(value)]), `${where(value)}: the other count's dashed lines`).toBe(false)
      // Beside the bars, what `max` is, while the line ends with it.
      expect(said.includes(LEGEND_TOP[countOf(value)]), `${where(value)}: the legend's top`).toBe(!isPicture && value.scale)
      expect(said.includes(LEGEND_TOP[otherCount(value)]), `${where(value)}: the other count's top`).toBe(false)
      await pane.press({ key: 'legend-toggle' })
      // The band above the prompt is drawn as it was before any press.
      expect(await bandAt(), `${where(value)}: the band`).toBe(bandBefore)
      seen.push([value, drawn])
    }
    // The count: the same heights at each value of the other rows, and others without cache reads.
    // The rows count all at every value.
    const heightsAt = (fresh: boolean) => [...new Set(seen.filter(([v]) => v.fresh === fresh).map(([, d]) => d.heights))]
    expect(heightsAt(false).length, `${place.name}: one set of heights counting all`).toBe(1)
    expect(heightsAt(true).length, `${place.name}: one set of heights without cache reads`).toBe(1)
    expect(heightsAt(true)[0] === heightsAt(false)[0], `${place.name}: the count changes the heights`).toBe(false)
    expect(new Set(seen.map(([, d]) => d.rows)).size, `${place.name}: the rows count all at every value`).toBe(1)
    if (band) expect(bandBefore.includes('"type":"Svg"'), `${place.name}: the band draws its picture`).toBe(true)
    await pane.unmount()
    await band?.unmount()
  })
}

// The rows read by each surface from one record: the floor's motion pressed off on Desktop is not
// offered on the phone, and the phone's picture is still at either value.
test('the floor\'s motion is not offered on the phone or in the editor, and their picture is still whatever it holds', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const desk = await $.ui.mount(paneOn('desktop'))
  await drive($, desk, fold)
  for (const motion of [true, false]) {
    await drive($, desk, sw('motion', motion))
    expect((await paneLayers(desk, { layered: true })).floor?.includes('class="grid flow"')).toBe(motion)
    for (const surface of ['mobile', 'vscode'] as const) {
      const pane = await $.ui.mount({ ...paneOn('desktop'), surface })
      await drive($, pane, fold)
      expect(keyed(await pane.drawn(), 'look-motion'), surface).toBeUndefined()
      const { joined, floor } = await paneLayers(pane)
      expect(floor, surface).toBeUndefined()
      expect(joined.includes('class="grid flow"') || joined.includes('class="ring '), surface).toBe(false)
      await pane.unmount()
    }
  }
  await desk.unmount()
})

// Background tasks and no agent: no pillar stands, so the picture draws no dashed line, and the legend
// says none, though the scale is on. With an agent at work the lines and the legend's line come.
for (const surface of ['desktop', 'mobile'] as const) {
  test(`with tasks and no agent the legend says no dashed line on ${surface === 'desktop' ? 'Desktop' : 'the phone'}, and with an agent it does`, async ($, on) => {
    engine(on)
    await $.session.start({ cwd: '/', surface, isInteractive: true })
    await $.tool.call({ tool: 'Bash', command: 'sleep 9', run_in_background: true, description: 'a task' })
    const pane = await $.ui.mount({ ...paneOn('desktop'), surface })
    const legendSays = async () => {
      await pane.press({ key: 'legend-toggle' })
      const said = (await pane.findAll({ type: 'Text' })).map((t: { text: string }) => t.text)
      await pane.press({ key: 'legend-toggle' })
      return said.filter((text: string) => text.startsWith('Dashed lines'))
    }
    await drive($, pane, fold)
    expect(offered(await pane.drawn()).scale?.isOn).toBe(true)
    await drive($, pane, fold)
    expect((await paneLayers(pane, { layered: surface === 'desktop' })).picture.includes('<g class="levels">')).toBe(false)
    expect(await legendSays()).toEqual([])
    await spawnReal($, 'one')
    expect((await paneLayers(pane, { layered: surface === 'desktop' })).picture.includes('<g class="levels">')).toBe(true)
    expect(await legendSays()).toEqual([LEGEND_SCALE.all])
    await pane.unmount()
  })
}
