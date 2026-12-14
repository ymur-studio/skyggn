// The hologram's three layers: how a test finds them in what the pane draws, what each holds and
// what it never does, and the one Svg they join into.
import { expect, test } from 'claude-code/testing'

import { FLOOR_ALT, HOLOGRAM_ALT, hologramLayers, HOVER_ALT, joinLayers, lookOf } from '../mod/hooks/register'
import type { HologramLayers } from '../mod/hooks/register'
import { demoCards, demoRuns, demoTasks, SCENARIOS } from '../mod/hooks/scenarios'
import { command, engine, paneOn, start } from './harness'
import { JOINED_BOX, LAYER_BOXES, paneLayers } from './picture-layers'

const MINUTE = 60 * 1000

// A demo's layers as the pane would draw them, frozen at one moment.
function demoLayers(id: string): HologramLayers {
  const s = SCENARIOS.find(x => x.id === id)
  if (!s) throw new Error(`no demo ${id}`)
  const now = 10_000_000
  const quietMs = 3 * MINUTE
  const list = Object.values(demoCards(s, now, quietMs)).filter(c => c.spawned).sort((a, b) => a.startedAt - b.startedAt)
  const runs = Object.values(demoRuns(s, now)).sort((a, b) => a.startedAt - b.startedAt)
  const tasks = Object.values(demoTasks(s, now)).sort((a, b) => a.startedAt - b.startedAt)
  return hologramLayers(list, runs, tasks, now, quietMs, true, lookOf('grid'))
}

// A made-up agent, running in the front row unless told otherwise.
function card(id: string, input: number, more: Record<string, unknown> = {}) {
  return {
    id, label: id, type: 'general-purpose', model: 'claude-sonnet-5-5', runId: '', parentId: '', background: true, spawned: true, status: 'running' as const,
    startedAt: 1, endedAt: 0, lastSeenAt: 10, steps: 1, tools: 0, toolCounts: {}, busy: 0, input, output: 0, cacheRead: 0, cacheWrite: 0, context: 0, lastTool: '', trace: [],
    ...more,
  } as any
}
const madeUp = (cards: any[], runs: any[] = [], tasks: any[] = []) => hologramLayers(cards, runs, tasks, 10, MINUTE, false, lookOf('grid'))

// A nested floor: a lead, two it spawned, and one spawned by one of those, in a workflow, with a
// failure and a background task.
function nested(tokens: (i: number) => number): HologramLayers {
  const cards = [
    card('lead', tokens(0), { startedAt: 1 }),
    card('scout', tokens(1), { startedAt: 2, parentId: 'lead', runId: 'wf_1' }),
    card('fixer', tokens(2), { startedAt: 3, parentId: 'lead', runId: 'wf_1', status: 'failed', endedAt: 5 }),
    card('digger', tokens(3), { startedAt: 4, parentId: 'scout' }),
  ]
  const runs = [{ id: 'wf_1', name: 'sweep', taskId: 'wf_1', startedAt: 2 }]
  const tasks = [{ id: 'job-1', kind: 'shell', label: 'npm test', status: 'running' as const, startedAt: 3, endedAt: 0 }]
  return madeUp(cards, runs, tasks)
}

// A drawn tree as the kit gives it, for a made-up pane.
const el = (type: string, props: Record<string, unknown>, children: unknown[] = []) => ({ type, props, children })
const svg = (source: string, alt: string) => el('Svg', { source, alt, width: 4000, height: 340 })
const ui = (tree: unknown) => ({ drawn: async () => tree })
// The keys the pane gives the three Boxes, as written in it.
const KEYS = ['holo-box-floor', 'holo-box-picture', 'holo-box-hover']
const layered = (l: HologramLayers, boxes: string[] = KEYS) =>
  el('Box', { key: 'skyggn-pane' }, [
    el('Text', {}, ['rows']),
    el('Box', { key: 'holo-layers', position: 'relative', width: '100%' }, [
      el('Box', { key: boxes[0] }, [svg(l.floor, FLOOR_ALT)]),
      el('Box', { key: boxes[1], position: 'absolute', top: 0, left: 0, width: '100%' }, [svg(l.picture, HOLOGRAM_ALT)]),
      el('Box', { key: boxes[2], position: 'absolute', top: 0, left: 0, width: '100%' }, [svg(l.hover, HOVER_ALT)]),
    ]),
  ])

// What fails, as its words, or '' for nothing.
async function fails(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
    return ''
  } catch (e) {
    return String((e as Error).message)
  }
}

// ---------- finding the layers ----------

test('the layers are found by the keys of the Boxes that hold them, each Box holding its one Svg', async () => {
  const l = demoLayers('mixed')
  const found = await paneLayers(ui(layered(l)), { layered: true })
  expect([found.floor, found.picture, found.hover]).toEqual([l.floor, l.picture, l.hover])
  expect(found.joined).toBe(joinLayers(l))
  expect(found.boxes).toEqual(['holo-layers', ...KEYS])
  expect([...LAYER_BOXES]).toEqual(KEYS)
  // Without asking for layers, the same.
  expect((await paneLayers(ui(layered(l)))).picture).toBe(l.picture)
})

test('a layer\'s Box with its key lost, two Svgs in one Box, or a Box twice, is not taken for the layers', async () => {
  const l = demoLayers('mixed')
  // A key lost: the layers are not there, and asked for they fail.
  const lost = layered(l, ['holo-box-floor', 'holo-box-image', 'holo-box-hover'])
  expect(await fails(() => paneLayers(ui(lost), { layered: true }))).toContain('0 Boxes keyed holo-box-picture')
  expect(await fails(() => paneLayers(ui(layered(l, ['skyggn-floor', 'skyggn-picture', 'skyggn-hover'])), { layered: true }))).toContain('is not in layers')
  // A Box with a second child.
  const crowded = el('Box', {}, [el('Box', { key: 'holo-box-floor' }, [svg(l.floor, FLOOR_ALT), svg(l.picture, HOLOGRAM_ALT)]), el('Box', { key: 'holo-box-picture' }, [svg(l.picture, HOLOGRAM_ALT)]), el('Box', { key: 'holo-box-hover' }, [svg(l.hover, HOVER_ALT)])])
  expect(await fails(() => paneLayers(ui(crowded)))).toContain('holds 2 children')
  // A Box holding something else than an Svg.
  const boxed = el('Box', {}, [el('Box', { key: 'holo-box-floor' }, [el('Box', {}, [svg(l.floor, FLOOR_ALT)])]), el('Box', { key: 'holo-box-picture' }, [svg(l.picture, HOLOGRAM_ALT)]), el('Box', { key: 'holo-box-hover' }, [svg(l.hover, HOVER_ALT)])])
  expect(await fails(() => paneLayers(ui(boxed)))).toContain('holds 1 children (Box)')
  // A layer twice.
  const twice = el('Box', {}, [layered(l), el('Box', { key: 'holo-box-hover' }, [svg(l.hover, HOVER_ALT)])])
  expect(await fails(() => paneLayers(ui(twice)))).toContain('2 Boxes keyed holo-box-hover')
  // Each layer is read from its own Box: the floor is never read as the picture.
  const found = await paneLayers(ui(layered(l)))
  expect(found.picture === l.floor || found.floor === l.picture).toBe(false)
})

test('a pane drawn as one Svg is found by its alt, or by its keyed Box, and never passes for layers', async () => {
  const one = joinLayers(demoLayers('mixed'))
  const bare = el('Box', { key: 'skyggn-pane' }, [el('Text', {}, ['rows']), svg(one, HOLOGRAM_ALT)])
  const found = await paneLayers(ui(bare))
  expect([found.joined, found.picture, found.floor, found.hover]).toEqual([one, one, undefined, undefined])
  expect(await fails(() => paneLayers(ui(bare), { layered: true }))).toContain('is not in layers')
  // On the phone and in the editor: the one Svg in its keyed Box.
  const boxed = el('Box', { key: 'skyggn-pane' }, [el('Box', { key: JOINED_BOX }, [svg(one, HOLOGRAM_ALT)])])
  expect((await paneLayers(ui(boxed))).joined).toBe(one)
  expect((await paneLayers(ui(boxed))).boxes).toEqual([JOINED_BOX])
  expect(await fails(() => paneLayers(ui(boxed), { layered: true }))).toContain('is not in layers')
})

test('the pane\'s own picture is found on every surface that draws one', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
    const pane = await $.ui.mount({ ...paneOn('desktop'), surface })
    const { joined } = await paneLayers(pane)
    expect(joined.includes('SKYGGN DEMO') && joined.includes('<g class="pillar '), surface).toBe(true)
    await pane.unmount()
  }
})

// ---------- what each layer holds ----------

// Every hologram a test can make: every demo, the nested floor, and a full floor of 24 with a count.
function everyHologram(): [string, HologramLayers][] {
  const full = [
    ...Array.from({ length: 24 }, (_, i) => card(`a${i}`, 500 + 300 * i, { startedAt: 10 + i, parentId: i ? `a${i - 1}` : '' })),
    ...Array.from({ length: 4 }, (_, i) => card(`d${i}`, 900, { startedAt: 1 + i, status: 'done', endedAt: 5 })),
  ]
  return [...SCENARIOS.map(s => [s.id, demoLayers(s.id)] as [string, HologramLayers]), ['nested floor', nested(i => 1000 * (i + 1))], ['full floor', madeUp(full)]]
}

// A layer's own style rules, one to a line.
const rulesOf = (source: string) => (/<style>\n([^]*?)<\/style>/.exec(source)?.[1] ?? '').split('\n').filter(Boolean)

test('the picture holds no tip, readout or hit area, and no pillar\'s id', () => {
  for (const [name, l] of everyHologram()) {
    expect(l.picture.includes('<title>'), name).toBe(false)
    expect(l.picture.includes('class="readout"'), name).toBe(false)
    expect(l.picture.includes('fill-opacity="0"'), name).toBe(false)
    expect(l.picture.includes('id="pillar-'), name).toBe(false)
    // Nor do they stand in the floor.
    expect(/<title>|class="readout"|id="pillar-/.test(l.floor), name).toBe(false)
  }
})

test('the hover layer holds each readout in its own column\'s group, and its own rule shows it', () => {
  for (const [name, l] of everyHologram()) {
    const groups = [...l.hover.matchAll(/<g class="pillar depth-\d" id="pillar-(\d+)"><title>[^<]*<\/title>\n<rect [^>]*fill-opacity="0"\/>\n<g class="readout" display="none">[^]*?<\/g><\/g>/g)]
    const readouts = l.hover.match(/class="readout"/g) ?? []
    expect(groups.length > 0, name).toBe(true)
    expect(readouts.length, name).toBe(groups.length)
    // Every pillar of the picture has its column, each id once.
    expect(groups.length, name).toBe((l.picture.match(/<g class="body /g) ?? []).length)
    expect(new Set(groups.map(g => g[1])).size, name).toBe(groups.length)
    // The rule is in the hover layer's own style, not only in the joined form's.
    expect(rulesOf(l.hover), name).toContain('.pillar:hover .readout{display:inline}')
    expect(rulesOf(l.hover), name).toContain('.readout{display:none}')
    // The hover layer draws nothing a pillar's height places: no body.
    expect(l.hover.includes('<g class="body '), name).toBe(false)
  }
})

test('in the hover layer every hit area has a tip, and every tip a hit area under it', () => {
  for (const [name, l] of everyHologram()) {
    const titles = l.hover.match(/<title>/g) ?? []
    // A tip, then at once its hit area: an unseen rect.
    const paired = l.hover.match(/<\/title>\n?<rect [^>]*fill="#[0-9a-f]+" fill-opacity="0"\/>/g) ?? []
    const hits = (l.hover.match(/<rect [^>]*fill-opacity="0"\/>/g) ?? []).length
    expect([paired.length, hits], name).toEqual([titles.length, titles.length])
    // Each kind of tip the hologram draws stands in a group of its own with its hit area.
    for (const kind of ['run-tip', 'task-tip', 'name-tip', 'more-tip', 'more-tasks-tip', 'levels-tip']) {
      for (const group of l.hover.match(new RegExp(`<g class="${kind}"><title>[^<]*</title>[^]*?</g>`, 'g')) ?? []) {
        expect(/<\/title><rect [^>]*fill-opacity="0"\/><\/g>$/.test(group), `${name}: ${group}`).toBe(true)
      }
    }
  }
})

test('two floors that differ only in tokens have the same hover layer', () => {
  const low = nested(i => 400 + 100 * i)
  const high = nested(i => [90_000, 1_200, 40_000, 7_000][i] ?? 0)
  expect(low.picture === high.picture).toBe(false)
  expect(high.hover).toBe(low.hover)
  // On a flat floor too, one far taller than the rest.
  const flat = (tall: number) => madeUp([card('a', tall, { startedAt: 1 }), card('b', 300, { startedAt: 2 }), card('c', 2_000, { startedAt: 3 })])
  expect(flat(600).hover).toBe(flat(3_000_000).hover)
})

// ---------- the one Svg they join into ----------

test('the joined form holds the layers in order, one frame, every id once, and each readout in its column', () => {
  for (const [name, l] of everyHologram()) {
    const joined = joinLayers(l)
    // In order: the floor's ground, then the picture's header, then the hover layer's columns.
    const at = [joined.indexOf('fill="url(#bg)"'), joined.indexOf('class="hd"'), joined.indexOf('<g class="pillar ')]
    expect(at.every(i => i > 0) || !joined.includes('<g class="pillar '), `${name}: ${at.join(', ')}`).toBe(true)
    if (joined.includes('<g class="pillar ')) expect(at[0]! < at[1]! && at[1]! < at[2]!, name).toBe(true)
    // One defs block, one frame clip, one clipped group, every id once.
    expect((joined.match(/<defs>/g) ?? []).length, name).toBe(1)
    expect((joined.match(/<clipPath id="frame">/g) ?? []).length, name).toBe(1)
    expect((joined.match(/<g clip-path="url\(#frame\)">/g) ?? []).length, name).toBe(1)
    const ids = [...joined.matchAll(/ id="([^"]+)"/g)].map(m => m[1])
    expect(new Set(ids).size, `${name}: ${ids.join(' ')}`).toBe(ids.length)
    // Each style rule once, the hover rule among them.
    const rules = rulesOf(joined)
    expect(new Set(rules).size, name).toBe(rules.length)
    if (joined.includes('<g class="pillar ')) expect(rules, name).toContain('.pillar:hover .readout{display:inline}')
    // Everything the layers draw, and nothing more.
    for (const layer of [l.floor, l.picture, l.hover]) {
      const body = /<g clip-path="url\(#frame\)">\n([^]*)\n<\/g>\n<\/svg>$/.exec(layer)?.[1] ?? ''
      expect(joined.includes(body), name).toBe(true)
    }
  }
})

test('on the mixed demo, the sixth column\'s readout is in the group a rule can pick out by its id', () => {
  const joined = joinLayers(demoLayers('mixed'))
  const sixth = /<g class="pillar depth-\d" id="pillar-5"><title>([^<]*)<\/title>\n<rect [^>]*\/>\n(<g class="readout" display="none">[^]*?<\/g>)<\/g>/.exec(joined)
  expect(sixth?.[2]).toContain('class="ro"')
  expect((joined.match(/id="pillar-5"/g) ?? []).length).toBe(1)
})
