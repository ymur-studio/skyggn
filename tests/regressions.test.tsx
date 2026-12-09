import { expect, mock, test } from 'claude-code/testing'

import { paneLayers } from './picture-layers'

// The failure paths: agents that never report an end, runs that go wrong, and names that parse badly.

const BAND = {
  plugin: 'skyggn',
  component: 'AbovePrompt',
  surface: 'terminal',
  props: { hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 6, bodyColumns: 90, scroll: { offset: 0, bodyRows: 6 }, view: {} },
} as const

const PANE = {
  plugin: 'skyggn',
  component: 'Pane',
  requestId: 'skyggn',
  surface: 'terminal',
  props: { title: 'skyggn', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

const SECOND = 1000
const MINUTE = 60 * SECOND
const PROGRESS = /^\d+\/\d+/

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any, options: { listed?: () => unknown[]; toolHeld?: () => Promise<void> | undefined; duringStep?: () => Promise<void> | undefined } = {}) {
  const clock = mock.clock(on, { now: 1_000_000 })
  const polls = { count: 0 }
  on('command.register', () => ({ value: { command: 'skyggn' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.list', () => {
    polls.count++
    return { value: options.listed?.() ?? [] }
  })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('tool.call', async () => {
    await options.toolHeld?.()
    return { result: {} }
  })
  on('agent.spawn', (_: any, e: any) => ({ model: 'claude-sonnet-5-5', agentId: e.description }))
  on('turn.step', async function* (_: any, e: any) {
    // What happens while the response still streams.
    await options.duringStep?.()
    const usage = { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0, model: e.model }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage }
  })
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  return { clock, polls }
}

const start = ($: any) => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

const spawn = ($: any, description: string, workflow?: { runId: string; agentIndex: number }, extra: object = {}) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'wf-tool',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false,
    ...(workflow ? { workflow } : {}), ...extra,
  })

async function step($: any, agentId: string, model = 'claude-sonnet-5-5') {
  for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index: 0, model, messageCount: 3, agentId })) void _
}

const end = ($: any, agentId: string, reason: string) =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: reason === 'aborted', reason })

const clear = ($: any) => $.command.run({ command: 'skyggn-clear', name: 'skyggn-clear', args: '' })

async function textOf($: any, target: object, pattern: RegExp): Promise<string | undefined> {
  const ui = await $.ui.mount(target)
  const found = await ui.find({ type: 'Text', text: pattern })
  await ui.unmount()
  return found?.text
}

// Whether the band is up at all, whatever it says.
async function isBandUp($: any): Promise<boolean> {
  const ui = await $.ui.mount(BAND)
  const found = await ui.find({ key: 'skyggn-band' })
  await ui.unmount()
  return found !== undefined
}

// The poller reads the agent list only while a card still needs watching.
async function isWatching(clock: { advance: (ms: number) => Promise<void> }, polls: { count: number }): Promise<boolean> {
  polls.count = 0
  await clock.advance(5000)
  return polls.count > 0
}

// Two minutes of ticks, each one a sweep: too many for a busy machine in a test's usual five seconds.
test('an engine fork never counts as a live agent, and is swept away', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock, polls } = engine(on)
  await start($)
  await step($, 'fork-compaction')
  expect(await isBandUp($)).toBe(false)
  expect(await isWatching(clock, polls)).toBe(true)

  await clock.advance(2 * MINUTE)
  expect(await isWatching(clock, polls)).toBe(false)
})

test('a late tool call after a clear does not bring an agent back', async ($, on) => {
  const { clock, polls } = engine(on)
  await start($)
  await spawn($, 'z1')
  await end($, 'z1', 'answer')
  await clear($)
  await $.tool.call({ tool: 'Bash', command: 'late', agentId: 'z1' })
  expect(await isBandUp($)).toBe(false)

  await clock.advance(2 * MINUTE)
  expect(await isWatching(clock, polls)).toBe(false)
})

test('events that arrive before the spawn resolves are kept', async ($, on) => {
  engine(on)
  await start($)
  await step($, 'early')
  await spawn($, 'early')
  expect(await textOf($, BAND, /tok$/)).toBe('1.1k tok')
  expect(await textOf($, BAND, /live/)).toBe('1 agent live')
})

test('an agent that ends before its spawn resolves stays ended', async ($, on) => {
  engine(on)
  await start($)
  await step($, 'quick')
  await end($, 'quick', 'answer')
  await spawn($, 'quick')
  expect(await textOf($, BAND, /live/)).toBeUndefined()
  expect(await textOf($, BAND, /done/)).toBe('1 done')
})

test('a resumed agent runs again', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'back')
  await end($, 'back', 'answer')
  await spawn($, 'back', undefined, { resume: { agentId: 'back', prompt: '' } })
  expect(await textOf($, BAND, /live/)).toBe('1 agent live')
})

test('an agent the list knows but no spawn raised is adopted', async ($, on) => {
  const { clock } = engine(on, {
    listed: () => [{ id: 'resumed', status: 'running', description: 'Resumed work', type: 'Explore' }],
  })
  await start($)
  await step($, 'resumed')
  await clock.advance(2000)
  expect(await textOf($, BAND, /live/)).toBe('1 agent live')
})

// Sixteen minutes of ticks, each one a sweep: too many for a busy machine in a test's usual five seconds.
test('a silent unlisted agent is presumed gone, and a later step revives it', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'w1', { runId: 'wf_stale', agentIndex: 1 })
  await clock.advance(16 * MINUTE)
  expect(await isBandUp($)).toBe(true)
  expect(await textOf($, BAND, /live/)).toBeUndefined()

  await step($, 'w1')
  expect(await textOf($, BAND, /live/)).toBe('1 agent live')
})

// Under limits of seconds: a held call is let go after ten real seconds, and each second that
// passes here is a sweep.
test('a long tool call is neither quiet nor presumed gone', { options: { quietMinutes: 0.1, staleMinutes: 0.2 }, timeoutMs: 30_000 }, async ($, on) => {
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  const { clock } = engine(on, { toolHeld: () => held })
  await start($)
  await spawn($, 'slow')
  await step($, 'slow')
  const ui = await $.ui.mount(BAND)
  const call = $.tool.call({ tool: 'Bash', command: 'sleep 1200', agentId: 'slow' })
  // Past the quiet limit of 6 seconds and the stale limit of 12.
  await clock.advance(20 * SECOND)
  expect((await ui.find({ type: 'Text', text: /live/ }))?.text).toBe('1 agent live')
  expect(await ui.find({ type: 'Text', text: /quiet/ })).toBeUndefined()

  release()
  await call
  await clock.advance(8 * SECOND)
  expect(await ui.find({ type: 'Text', text: /quiet/ })).toBeDefined()
  await ui.unmount()
})

// The engine starts a response's tools while that response still streams, so the step that asked
// for a long tool ends with the tool already under way.
test('a tool call under way when its step ends is neither quiet nor presumed gone', { options: { quietMinutes: 0.1, staleMinutes: 0.2 }, timeoutMs: 30_000 }, async ($, on) => {
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  let reached = () => {}
  const underWay = new Promise<void>(resolve => { reached = resolve })
  let call: Promise<unknown> | undefined
  const { clock } = engine(on, {
    toolHeld: () => {
      reached()
      return held
    },
    // The step ends only once its tool has started, as a streamed response's does.
    duringStep: () => {
      call = $.tool.call({ tool: 'Bash', command: 'sleep 1200', agentId: 'slow' })
      return underWay
    },
  })
  await start($)
  await spawn($, 'slow')
  await step($, 'slow')
  const ui = await $.ui.mount(BAND)
  // Past the quiet limit of 6 seconds, then past the stale limit of 12.
  await clock.advance(8 * SECOND)
  expect(await ui.find({ type: 'Text', text: /quiet/ })).toBeUndefined()
  await clock.advance(12 * SECOND)
  expect((await ui.find({ type: 'Text', text: /live/ }))?.text).toBe('1 agent live')
  expect(await ui.find({ type: 'Text', text: /quiet/ })).toBeUndefined()

  release()
  await call
  await clock.advance(8 * SECOND)
  expect(await ui.find({ type: 'Text', text: /quiet/ })).toBeDefined()
  await ui.unmount()
})

test('a workflow with a failure says so', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'w1', { runId: 'wf_1', agentIndex: 1 })
  await spawn($, 'w2', { runId: 'wf_1', agentIndex: 2 })
  await spawn($, 'w3', { runId: 'wf_1', agentIndex: 3 })
  await end($, 'w1', 'answer')
  await end($, 'w2', 'error')

  // The band shows how far along it is, and leaves the failure to its own button.
  expect(await textOf($, BAND, /⟁/)).toBe('⟁ workflow 2/3')
  expect(await textOf($, BAND, /✕/)).toBe('✕ w2 failed')

  const ui = await $.ui.mount(PANE)
  const row = await ui.find({ type: 'Text', text: PROGRESS })
  expect(row?.text).toBe('2/3 ✕1')
  expect(row?.props?.color).toBe('#ff6b81')
  await ui.unmount()
})

test('a clean workflow stays green', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'w1', { runId: 'wf_ok', agentIndex: 1 })
  await end($, 'w1', 'answer')

  const ui = await $.ui.mount(PANE)
  const row = await ui.find({ type: 'Text', text: PROGRESS })
  expect(row?.text).toBe('1/1')
  expect(row?.props?.color).toBe('#7dffb2')
  await ui.unmount()
})

test('clearing leaves a running workflow whole', async ($, on) => {
  engine(on)
  await start($)
  for (const i of [1, 2, 3]) await spawn($, `c${i}`, { runId: 'wf_2', agentIndex: i })
  await spawn($, 'solo')
  await end($, 'solo', 'answer')
  await end($, 'c1', 'answer')
  await end($, 'c2', 'answer')

  await clear($)
  expect(await textOf($, PANE, PROGRESS)).toBe('2/3')

  await end($, 'c3', 'answer')
  await clear($)
  // Nothing is left to list, and something has run: no `yet`.
  expect(await textOf($, PANE, /^No agents\.$/)).toBeDefined()
})

test('model names read their version, never a date', async ($, on) => {
  engine(on)
  await start($)
  const names: [string, string][] = [
    ['claude-sonnet-4-20250514', 'sonnet 4'],
    ['claude-3-5-sonnet-20241022', 'sonnet 3.5'],
    ['claude-haiku-4-5-20251001', 'haiku 4.5'],
    ['claude-opus-5-5', 'opus 5.5'],
    ['claude-fable-5-1', 'fable 5.1'],
  ]
  for (const [model, short] of names) {
    await spawn($, model)
    await step($, model, model)
    // A row names the family alone. The version is in the hologram's hover text, whole and
    // with nothing of a date run on to it.
    const family = short.split(' ')[0] ?? ''
    expect(await textOf($, PANE, new RegExp(`^${family}$`))).toBe(family)
    const desktop = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const svg = String((await paneLayers(desktop, { layered: true })).hover)
    await desktop.unmount()
    expect(new RegExp(`(^|[^\\w.-])${short.replace('.', '\\.')}(?![\\w.-])`).test(svg), `${model} reads ${short}`).toBe(true)
  }
})

test('a workflow keeps its name wherever meta puts it', async ($, on) => {
  engine(on)
  await start($)
  const script = `export const meta = { description: "name: 'decoy'", phases: [{ title: 'x', name: 'nested' }], name: 'nightly-audit' }`
  await $.tool.call({ tool: 'Workflow', script, tool_use_id: 'wf-tool' })
  await spawn($, 'w1', { runId: 'wf_3', agentIndex: 1 })
  expect(await textOf($, BAND, /⟁/)).toBe('⟁ nightly-audit 0/1')
})

test('tokens add up across steps', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'twice')
  await step($, 'twice')
  await step($, 'twice')
  expect(await textOf($, BAND, /tok$/)).toBe('2.2k tok')
})

test('agents that ask at the same moment write the cards in turn, not against each other', async ($, on) => {
  engine(on)
  let writes = 0
  on('state.set', { plugin: 'skyggn', key: 'cards' }, (_: any, e: any, next: any) => {
    writes++
    return next(e)
  })
  await start($)
  const ids = Array.from({ length: 12 }, (_, i) => `w${i}`)
  for (const id of ids) await spawn($, id)
  writes = 0
  await Promise.all(ids.map(id => step($, id)))
  // Two writes a step. The second is tried again once when another agent's landed since the first.
  expect(writes).toBeLessThanOrEqual(3 * ids.length)
  expect(await textOf($, BAND, /live/)).toBe('12 agents live')
  expect(await textOf($, BAND, /tok$/)).toBe('13k tok')
})

// Eleven minutes of ticks: too many for a busy machine in a test's usual five seconds.
test('the band hides on time once everything has ended', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'done')
  await end($, 'done', 'answer')

  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ key: 'skyggn-band' })).toBeDefined()
  await clock.advance(11 * MINUTE)
  expect(await ui.find({ key: 'skyggn-band' })).toBeUndefined()
  await ui.unmount()
})

test('the terminal draws the skyline, not an empty hologram', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /◈ skyggn/ })).toBeDefined()
  await ui.unmount()
})
