// The pane's picture on Desktop as the pane draws it: three Svgs, one over another, each found by the
// key of the Box that holds it. An image's source changes only when what it shows changes: a tool
// call that neither brings a quiet agent back nor starts a background task, a tick, a draw at
// another width and a scroll change no layer; a step changes the picture alone; an agent coming,
// going or ending changes the picture and the hover layer; work starting or stopping changes the
// floor, once each time. The Boxes keep their keys at every draw, the one that holds the three too,
// and so does every Box on the way to it from the pane's root. Read while a tool call is still
// open, the three layers and the band's strip are as they were before the call and after it.
import { expect, test } from 'claude-code/testing'

import { bandOn, engine, keyed, paneOn, start } from './harness'
import { LAYER_BOXES, paneLayers } from './picture-layers'

const SECOND = 1000
const KINDS = ['floor', 'picture', 'hover'] as const
type Kind = (typeof KINDS)[number]

const spawn = ($: any, description: string) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false,
  })
const steps = new Map<string, number>()
async function step($: any, agentId: string) {
  const index = steps.get(agentId) ?? 0
  steps.set(agentId, index + 1)
  for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index, model: 'claude-sonnet-5-5', messageCount: 3, agentId })) void _
}
const end = ($: any, agentId: string) => $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: false, reason: 'answer' })
const toolOf = ($: any, agentId: string) => $.tool.call({ tool: 'Read', file_path: '/x', agentId })

// The pane on Desktop at a width and a scroll offset.
const seat = (bodyColumns = 80, offset = 0) => {
  const at = paneOn('desktop')
  return { ...at, props: { ...at.props, bodyColumns, scroll: { offset, bodyRows: 60 } } }
}

type El = { type?: string; props?: Record<string, unknown>; children?: unknown[] }
const isEl = (node: unknown): node is El => !!node && typeof node === 'object' && !Array.isArray(node)

// Each element from the drawn tree's root down to the one keyed `key`: its type and its key, or,
// with no key, its place among its parent's children. A change anywhere on that path draws all
// under it afresh, the three layers with it.
function pathTo(node: unknown, key: string, at = 0): string[] | undefined {
  if (Array.isArray(node)) {
    const kids = node.filter(kid => kid !== null && kid !== undefined && kid !== false && kid !== '')
    for (const [k, kid] of kids.entries()) {
      const path = pathTo(kid, key, k)
      if (path) return path
    }
    return undefined
  }
  if (!isEl(node)) return undefined
  const own = node.props?.key
  const here = `${node.type ?? '?'}${own === undefined ? `@${at}` : `#${String(own)}`}`
  if (own === key) return [here]
  const below = pathTo(node.children ?? [], key)
  return below ? [here, ...below] : undefined
}

// Each look at the drawn pane after an event: which layers changed since the last look, that the
// three Boxes stand under the same keys, and that the path from the root to the Box that holds
// them is the same at every look.
function watcher(ui: () => any) {
  let last: Record<Kind, string> | undefined
  let lastPath: string[] | undefined
  return async (cause: string): Promise<Kind[]> => {
    const path = pathTo(await ui().drawn(), 'holo-layers')
    expect(path?.at(-1), `${cause}: the Box that holds the three`).toBe('Box#holo-layers')
    if (lastPath) expect(path, `${cause}: the path to the three layers`).toEqual(lastPath)
    lastPath = path
    const now = await paneLayers(ui(), { layered: true })
    expect(now.boxes.filter(key => key !== 'holo-rail'), cause).toEqual(['holo-layers', ...LAYER_BOXES])
    const layers = { floor: now.floor ?? '', picture: now.picture, hover: now.hover ?? '' }
    const changed = last ? KINDS.filter(kind => layers[kind] !== last?.[kind]) : [...KINDS]
    last = layers
    return changed
  }
}

test('on Desktop a tool call, a tick, a draw at another width and a scroll change no layer; a step changes the picture alone', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  steps.clear()
  await start($, 'desktop')
  await spawn($, 'a1')
  await spawn($, 'a2')
  await step($, 'a1')
  await step($, 'a2')
  let ui = await $.ui.mount(seat())
  const look = watcher(() => ui)
  await look('first draw')
  for (let i = 0; i < 4; i++) {
    await toolOf($, 'a1')
    expect(await look(`tool call ${i}`)).toEqual([])
    await clock.advance(5 * SECOND)
    expect(await look(`tick ${i}`)).toEqual([])
    await step($, 'a2')
    expect(await look(`step ${i}`)).toEqual(['picture'])
  }
  // Another width draws the same three sources, at another height.
  await ui.redraw(seat(120).props)
  expect(await look('a draw at another width')).toEqual([])
  await ui.redraw(seat(80).props)
  expect(await look('a draw at the first width again')).toEqual([])
  // A scroll: the pane drawn again at the same width with another offset.
  await ui.unmount()
  ui = await $.ui.mount(seat(80, 40))
  expect(await look('a scroll')).toEqual([])
  await ui.unmount()
  ui = await $.ui.mount(seat(80, 0))
  expect(await look('scrolled back')).toEqual([])
  await ui.unmount()
})

test('on Desktop an agent coming or ending changes the picture and the hover layer, and the floor only when work starts or stops', async ($, on) => {
  engine(on)
  steps.clear()
  await start($, 'desktop')
  const ui = await $.ui.mount(seat())
  const look = watcher(() => ui)
  await look('the empty pane')
  // The first agent at work: the floor starts to flow, once.
  await spawn($, 'a1')
  expect(await look('work starts')).toEqual(['floor', 'picture', 'hover'])
  await step($, 'a1')
  expect(await look('a step')).toEqual(['picture'])
  await spawn($, 'a2')
  expect(await look('a second agent comes')).toEqual(['picture', 'hover'])
  await step($, 'a2')
  expect(await look('its step')).toEqual(['picture'])
  await end($, 'a1')
  expect(await look('one ends, one works on')).toEqual(['picture', 'hover'])
  await toolOf($, 'a2')
  expect(await look('a tool call of the one at work')).toEqual([])
  // The last at work ends: the floor stands still again.
  await end($, 'a2')
  expect(await look('work stops')).toEqual(['floor', 'picture', 'hover'])
  await ui.unmount()
})

// A tool call is open while the engine runs it: the agent counts as busy, and the pane may draw
// then, as it tells a running tool's time in the rows. The three layers and the band's strip read
// inside the call, on each of three calls, are those before the calls and after them.
test('on Desktop the three layers and the band\'s strip read while a tool call is open are those before and after it', { timeoutMs: 30_000, options: { bandPicture: true } }, async ($, on) => {
  type Seen = Record<'floor' | 'picture' | 'hover' | 'strip', string>
  const SEEN = ['floor', 'picture', 'hover', 'strip'] as const
  let read: () => Promise<Seen> = async () => ({ floor: '', picture: '', hover: '', strip: '' })
  const inside: { busy: number; seen: Seen }[] = []
  let isWatching = false
  // What the engine last wrote of the cards, so a look can show the call is open.
  let cards: Record<string, any> = {}
  // The engine's own running of a call, with a look taken first: the mod has counted the call
  // open and waits on it.
  engine((event: string, ...rest: any[]) => {
    if (event !== 'tool.call') return (on as any)(event, ...rest)
    const run = rest[0]
    return on(event, async (_: any, e: any) => {
      if (isWatching && e.tool === 'Read') inside.push({ busy: Number(cards[e.agentId]?.busy ?? 0), seen: await read() })
      return run(_, e)
    })
  })
  steps.clear()
  on('state.set', { plugin: 'skyggn', key: 'cards' }, (_: any, e: any, next: any) => {
    // A tagged value crosses as { shape, value }.
    cards = typeof e.value?.shape === 'string' && 'value' in e.value ? e.value.value : e.value
    return next(e)
  })
  await start($, 'desktop')
  for (const id of ['a1', 'a2', 'a3']) {
    await spawn($, id)
    await step($, id)
  }
  const pane = await $.ui.mount(seat())
  const band = await $.ui.mount(bandOn('desktop', 83))
  read = async () => {
    const layers = await paneLayers(pane, { layered: true })
    const box = keyed(await band.drawn(), 'skyggn-picture-box') as El | undefined
    const svg = (box?.children ?? []).find(isEl)
    return { floor: layers.floor ?? '', picture: layers.picture, hover: layers.hover ?? '', strip: String(svg?.props?.source ?? '') }
  }
  const before = await read()
  expect(before.strip.startsWith('<svg'), 'the band draws its strip').toBe(true)
  isWatching = true
  for (let i = 0; i < 3; i++) await toolOf($, 'a2')
  isWatching = false
  const after = await read()
  // Each read stood inside its call: the agent was busy with it.
  expect(inside.map(look => look.busy)).toEqual([1, 1, 1])
  for (const [i, look] of inside.entries()) {
    for (const kind of SEEN) expect(look.seen[kind] === before[kind], `call ${i}, open: the ${kind}`).toBe(true)
  }
  for (const kind of SEEN) expect(after[kind] === before[kind], `after the calls: the ${kind}`).toBe(true)
  await band.unmount()
  await pane.unmount()
})
