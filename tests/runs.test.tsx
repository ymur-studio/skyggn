// A workflow run's own liveness. The engine starts an agent it gave up again under a new id, and
// raises no spawn for it, so a run can be at work with every agent the mod knows of ended. A run
// the main session launched is live from the launch's answer until word of its end: its
// notification, a turn-end list without it, a stop the engine takes or finds already over, or its
// agents and their second tries cut short with nothing started again.
import { expect, mock, test } from 'claude-code/testing'

import { clearable } from '../mod/hooks/register'
import { readTree } from '../mod/hooks/scenarios'
import type { Card, Run } from '../mod/types'
import { keyed, laid } from './harness'
import { paneLayers } from './picture-layers'

const SECOND = 1000

const PANE = {
  plugin: 'skyggn', component: 'Pane', requestId: 'skyggn', surface: 'terminal',
  props: { title: 'skyggn', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
} as const

const BAND = {
  plugin: 'skyggn', component: 'AbovePrompt', surface: 'terminal',
  props: { hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 6, bodyColumns: 90, scroll: { offset: 0, bodyRows: 6 }, view: {} },
} as const

type World = { stops: string[]; toasts: string[]; runs: Record<string, Run>; names: Record<string, string>; stopAnswer: object }

// Stands in for the engine. A launched workflow answers with its task and run ids, as the real
// one does, and every write of the mod's runs is kept as it lands.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any) {
  const world: World = { stops: [], toasts: [], runs: {}, names: {}, stopAnswer: { result: {} } }
  const clock = mock.clock(on, { now: 1_000_000 })
  on('command.register', () => ({ value: { command: 'skyggn' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.list', () => ({ value: [] }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('tool.call', (_: any, e: any) => {
    if (e.tool === 'Workflow') return { result: { status: 'async_launched', taskId: 'task9', runId: 'wf_real', workflowName: 'nightly-audit' } }
    if (e.tool !== 'TaskStop') return { result: {} }
    world.stops.push(e.task_id)
    return world.stopAnswer
  })
  on('prompt.submit', (_: any, e: any) => ({ text: e.text }))
  on('classic.Stop', () => ({}))
  on('ui.toast', (_: any, e: any) => {
    world.toasts.push(e.text)
    return { value: undefined }
  })
  on('agent.spawn', (_: any, e: any) => ({ model: 'claude-sonnet-5-5', agentId: e.description }))
  on('turn.step', async function* (_: any, e: any) {
    const usage = { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: e.model }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage }
  })
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  on('state.set', { plugin: 'skyggn', key: 'runs' }, (_: any, e: any, next: any) => {
    world.runs = e.value.value
    return next(e)
  })
  // The names workflows were launched under, kept by their calls, carry no shape tag.
  on('state.set', { plugin: 'skyggn', key: 'workflowNames' }, (_: any, e: any, next: any) => {
    world.names = e.value
    return next(e)
  })
  return { clock, world }
}

const start = ($: any) => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

const launch = ($: any, extra: object = {}) => $.tool.call({ tool: 'Workflow', script: 'x', tool_use_id: 'tu', ...extra })

const spawn = ($: any, description: string, extra: object = {}) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...extra,
  })

const inRun = (agentIndex: number) => ({ workflow: { runId: 'wf_real', agentIndex } })

// One request of a loop. An id no spawn named is a loop outside the list: the second try of an
// agent the engine gave up, or one of the engine's own forks.
async function step($: any, agentId: string) {
  for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index: 0, model: 'claude-sonnet-5-5', messageCount: 3, agentId })) void _
}

const end = ($: any, agentId: string, reason: string) =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: reason === 'aborted', reason })

// Holds one loop's request under way until released, ahead of the kit's answer to it. By the
// time `underWay` resolves, the mod has done all it does before a request goes out.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function heldStep(on: any, agentId: string) {
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  let reached = () => {}
  const underWay = new Promise<void>(resolve => { reached = resolve })
  on('turn.step', { agentId }, async function* (_: any, e: any, next: any) {
    reached()
    await held
    return yield* next(e)
  })
  return { underWay, release }
}

// One loop's responses as a throttled one arrives: a word, and no stop reason. The engine starts
// a workflow agent whose answer came so again, a while later, under an id no spawn names.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function throttled(on: any, agentId: string) {
  on('turn.step', { agentId }, async function* (_: any, e: any) {
    const usage = { input_tokens: 100, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: e.model }
    return { turnId: e.turnId, index: e.index, answer: 'x', toolUses: [], stopReason: null, usage }
  })
}

// Holds one agent's spawn under way until released. The engine sends a new agent's first request
// before its spawn lands, so that request can be heard meanwhile.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function heldSpawn(on: any, description: string) {
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  let reached = () => {}
  const underWay = new Promise<void>(resolve => { reached = resolve })
  on('agent.spawn', { description }, async (_: any, e: any, next: any) => {
    reached()
    await held
    return next(e)
  })
  return { underWay, release }
}

// Workflows the main session launches by name, each answered with a run of its own ahead of the
// kit's one answer, and an agent of each.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function launchable(on: any, ids: string[]) {
  for (const id of ids) {
    on('tool.call', { tool: 'Workflow', tool_use_id: `tu-${id}` }, () => ({ result: { status: 'async_launched', taskId: `task-${id}`, runId: `wf_${id}`, workflowName: id } }))
  }
}
const launchEach = async ($: any, ids: string[]) => {
  for (const id of ids) await $.tool.call({ tool: 'Workflow', name: id, tool_use_id: `tu-${id}` })
}
const inIts = (id: string, agentIndex: number) => ({ tool_use_id: `tu-${id}`, workflow: { runId: `wf_${id}`, agentIndex } })
const rowFor = async (ui: any, id: string) => laid(keyed(await ui.drawn(), `r-wf_${id}`)).trimEnd()

const notify = ($: any, id: string, status: string) =>
  $.prompt.submit({ text: `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n<summary>x</summary>\n</task-notification>`, wait: false, origin: { kind: 'task-notification' } })

const turnEnds = ($: any, background_tasks: unknown) => $.classic.Stop({ stop_hook_active: false, background_tasks })

const command = ($: any, name: string) => $.command.run({ command: name, args: '' })

// The run's row and the band, each as the terminal lays it out.
const rowOf = async (ui: any) => laid(keyed(await ui.drawn(), 'r-wf_real')).trimEnd()
const bandOf = async (band: any) => laid(keyed(await band.drawn(), 'skyggn-band'))
// The workflow and agent rows a drawing holds, top to bottom.
const rowsOf = async (ui: any): Promise<string[]> => readTree(await ui.drawn()).keys.filter(k => /^(ao|ro)-/.test(k)).map(k => k.slice(3))

const has = (r: Run | undefined, field: string) => Object.hasOwn(r ?? {}, field)

// The launched run as it is kept from its launch on: the call that launched it is what its name
// was remembered by.
const RUN = { id: 'wf_real', name: 'nightly-audit', startedAt: 1_000_000, taskId: 'task9', callId: 'tu' }

// Two agents of a launched workflow, each given up by the engine and started again under an id
// no spawn names: every agent the mod knows of has ended, and the run works on.
async function retried($: any, clock: { advance: (ms: number) => Promise<unknown> }) {
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  await spawn($, 'w2', inRun(2))
  await clock.advance(15 * SECOND)
  await end($, 'w1', 'aborted')
  await step($, 'second-try-1')
  await clock.advance(5 * SECOND)
  await end($, 'w2', 'aborted')
  await step($, 'second-try-2')
}

// Over twenty seconds of ticks, each one a sweep: too many for a busy machine in a test's usual five seconds.
test('a workflow whose agents the engine gave up and started again is still at work', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await retried($, clock)
  const ui = await $.ui.mount(PANE)
  const band = await $.ui.mount(BAND)

  // Its row is live, with its stop and no clear, and the band still names it.
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 2\/2 +0 tok 20s$/)
  expect(await ui.find({ key: 'rx-wf_real' })).toBeUndefined()
  expect(await bandOf(band)).toBe('◈ ⟁ nightly-audit 2/2 [ open ]')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })

  // No clear forgets its agents, so its row and its count stay.
  await command($, 'skyggn-clear')
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 2\/2/)
  // One of its agents, opened, still offers the run's stop.
  await ui.press({ key: 'ro-wf_real' })
  await ui.press({ key: 'ao-w1' })
  expect(await ui.find({ key: 'aa-w1' })).toBeDefined()

  // Its time moves on in a pane left alone, five seconds a step.
  await clock.advance(5 * SECOND)
  expect(await rowOf(ui)).toMatch(/ 0 tok 25s$/)
  await ui.unmount()
  await band.unmount()
})

// Desktop draws the same row, with its control at the row's end, and the bracket under the run's
// pillars takes the run's own color: live while it is at work.
test('on Desktop the row and the bracket of a run that works on unseen are live too', async ($, on) => {
  const { clock } = engine(on)
  await retried($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'ro-wf_real' })
  expect(await ui.find({ key: 'rs-wf_real' })).toBeDefined()
  expect(await ui.find({ key: 'rx-wf_real' })).toBeUndefined()
  // The bracket is the workflow's own color; its count tells how the run goes.
  const svgNow = async () => (await paneLayers(ui, { layered: true })).picture
  const bracketOf = async () => /<g class="run-bracket">[^]*?<tspan fill="(#[0-9a-f]{6})"[^>]*>\d/.exec(await svgNow())?.[1]
  expect(/<g class="run-bracket">[^]*?stroke="(#[0-9a-f]{6})"/.exec(await svgNow())?.[1]).toBe('#c792ff')
  expect(await bracketOf()).toBe('#5ef2ff')
  await notify($, 'task9', 'completed')
  expect(await bracketOf()).toBe('#7dffb2')
  expect(/<g class="run-bracket">[^]*?stroke="(#[0-9a-f]{6})"/.exec(await svgNow())?.[1]).toBe('#c792ff')
  await ui.unmount()
})

// Over a minute of ticks, most of them a draw of the pane and the band: too many for a busy machine in a test's usual five seconds.
test("the workflow's own notification ends a run that worked on unseen, and says how", { timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await retried($, clock)
  const ui = await $.ui.mount(PANE)
  const band = await $.ui.mount(BAND)
  await clock.advance(15 * SECOND)
  await end($, 'second-try-1', 'answer')
  await end($, 'second-try-2', 'answer')
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 2\/2 +0 tok 35s$/)

  // Completed: done, though the engine cut both of its known agents short. Its time ends there.
  await notify($, 'task9', 'completed')
  expect(world.runs.wf_real).toEqual({ ...RUN, endedAt: 1_035_000, ended: 'done' })
  await clock.advance(40 * SECOND)
  await ui.redraw()
  expect(await rowOf(ui)).toMatch(/^✓ ▸ ⟁ nightly-audit 2\/2 +0 tok 35s$/)
  expect(await bandOf(band)).not.toContain('nightly-audit')
  // Over, its own clear forgets it.
  await ui.press({ key: 'ro-wf_real' })
  await ui.press({ key: 'rx-wf_real' })
  expect(await ui.find({ key: 'ro-wf_real' })).toBeUndefined()
  await ui.unmount()
  await band.unmount()
})

for (const [status, mark] of [['failed', '✕'], ['killed', '■']] as const) {
  test(`a workflow whose notification says ${status} shows ${mark}`, async ($, on) => {
    const { world } = engine(on)
    await start($)
    await launch($)
    await spawn($, 'w1', inRun(1))
    await end($, 'w1', 'answer')
    const ui = await $.ui.mount(PANE)
    expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 1\/1/)
    // A notification that names another task, or comes from anyone but the engine, ends nothing.
    await notify($, 'task8', status)
    await $.prompt.submit({ text: `<task-notification><task-id>task9</task-id><status>${status}</status></task-notification>`, wait: false, origin: { kind: 'composer' } })
    expect(world.runs.wf_real?.live).toBe(true)

    await notify($, 'task9', status)
    expect(await rowOf(ui)).toMatch(new RegExp(`^${mark} ▸ ⟁ nightly-audit 1/1( |$)`))
    await ui.unmount()
  })
}

test('stop all reaches a run that works on unseen, and its question names no agents', async ($, on) => {
  const { clock, world } = engine(on)
  await retried($, clock)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ro-wf_real' })
  await ui.press({ key: 'rs-wf_real' })
  expect((await ui.find({ type: 'Text', text: /^stop / }))?.text).toBe('stop nightly-audit?')
  await clock.advance(2 * SECOND)
  await ui.press({ key: 'ry-wf_real' })
  expect(world.stops).toEqual(['task9'])

  // No notification follows a stop the engine takes: its answer is the run's end.
  expect(world.runs.wf_real).toEqual({ ...RUN, endedAt: 1_022_000, ended: 'stopped' })
  expect(await rowOf(ui)).toMatch(/^■ ▾ ⟁ nightly-audit 2\/2 +0 tok 22s$/)
  await ui.unmount()
})

test('a stop the engine refuses leaves the run at work', async ($, on) => {
  const { clock, world } = engine(on)
  world.stopAnswer = { deny: 'not a task' }
  await retried($, clock)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ro-wf_real' })
  await ui.press({ key: 'rs-wf_real' })
  await ui.press({ key: 'ry-wf_real' })
  expect(world.toasts).toEqual(['Could not stop nightly-audit: not a task'])
  expect(await rowOf(ui)).toMatch(/^● ▾ ⟁ nightly-audit 2\/2/)
  await ui.unmount()
})

// `show: live` lists what is at work. A run can be, with every agent the mod knows of ended,
// and the band names it all the while: so its row stays, alone.
test('under show: live a workflow that works on unseen keeps its row, alone, and its stop asks and works from there', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  await spawn($, 'w2', inRun(2))
  await clock.advance(15 * SECOND)
  await end($, 'w1', 'aborted')
  await step($, 'second-try-1')
  const ui = await $.ui.mount(PANE)
  const band = await $.ui.mount(BAND)
  // One agent given up and one at work: the menu has two kinds to tell apart.
  await ui.select({ key: 'f-state', value: 'live' })
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 1\/2/)
  await clock.advance(5 * SECOND)
  await end($, 'w2', 'aborted')
  await step($, 'second-try-2')

  // Every known agent has ended and the run works on: the band names it, and so does the pane.
  expect(await bandOf(band)).toBe('◈ ⟁ nightly-audit 2/2 [ open ]')
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 2\/2 +0 tok 20s$/)
  // The filter's line still counts agents, and none is listed, under the row folded or opened.
  expect(laid(keyed(await ui.drawn(), 'filtered'))).toBe('No agents match.  show all')
  expect(await rowsOf(ui)).toEqual(['wf_real'])
  await ui.press({ key: 'ro-wf_real' })
  expect(await rowOf(ui)).toMatch(/^● ▾ ⟁ nightly-audit 2\/2/)
  expect(await rowsOf(ui)).toEqual(['wf_real'])

  // The other filters are as they were: `failed` has nothing of it, and `finished` its two agents.
  await ui.select({ key: 'f-state', value: 'failed' })
  expect(await rowsOf(ui)).toEqual([])
  await ui.select({ key: 'f-state', value: 'finished' })
  expect(await rowsOf(ui)).toEqual(['wf_real', 'w1', 'w2'])
  await ui.select({ key: 'f-state', value: 'live' })

  // Its stop asks there, names no agents, and works.
  await ui.press({ key: 'rs-wf_real' })
  expect((await ui.find({ type: 'Text', text: /^stop / }))?.text).toBe('stop nightly-audit?')
  await ui.press({ key: 'ry-wf_real' })
  expect(world.stops).toEqual(['task9'])
  expect(world.runs.wf_real).toEqual({ ...RUN, endedAt: 1_020_000, ended: 'stopped' })
  // Stopped, it is at work no longer, and `live` has nothing left to list.
  expect(await rowsOf(ui)).toEqual([])
  await ui.unmount()
  await band.unmount()
})

test('under show: live with a model picked, a workflow at work keeps its row only where a known agent of it is of that model', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await retried($, clock)
  // An agent of another family, at work outside the run: two families to pick between.
  await spawn($, 'solo')
  for await (const _ of $.turn.step({ turnId: 't-solo', index: 0, model: 'claude-haiku-5-5', messageCount: 3, agentId: 'solo' })) void _
  const ui = await $.ui.mount(PANE)
  await ui.select({ key: 'f-state', value: 'live' })
  expect(await rowsOf(ui)).toEqual(['wf_real', 'solo'])
  // The run's two known agents are sonnet's.
  await ui.select({ key: 'f-model', value: 'haiku' })
  expect(await rowsOf(ui)).toEqual(['solo'])
  await ui.select({ key: 'f-model', value: 'sonnet' })
  expect(await rowsOf(ui)).toEqual(['wf_real'])
  expect(laid(keyed(await ui.drawn(), 'filtered'))).toBe('No agents match.  show all')
  await ui.unmount()
})

// Claude Code's own screen stops a workflow with no notification and no turn's end: its agents
// are cut short, and that is all there is to hear.
test('a workflow stopped outside the pane is over at once, and a later loop does not bring it back', async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  await spawn($, 'w2', inRun(2))
  const ui = await $.ui.mount(PANE)
  const band = await $.ui.mount(BAND)
  await clock.advance(5 * SECOND)
  await end($, 'w1', 'aborted')
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 1\/2/)
  expect(has(world.runs.wf_real, 'haltedAt')).toBe(false)
  await end($, 'w2', 'aborted')

  expect(world.runs.wf_real).toMatchObject({ live: true, haltedAt: 1_005_000 })
  expect(await rowOf(ui)).toMatch(/^■ ▸ ⟁ nightly-audit 2\/2 +0 tok  5s$/)
  expect(await bandOf(band)).not.toContain('nightly-audit')
  // One of the engine's own forks, a while later, is no second try.
  await clock.advance(11 * SECOND)
  await step($, 'fork')
  expect(await rowOf(ui)).toMatch(/^■ ▸ ⟁ nightly-audit 2\/2 +0 tok  5s$/)

  // The next turn's end confirms it, dated to the halt, and ended as it was taken: stopped.
  await turnEnds($, [])
  expect(world.runs.wf_real).toEqual({ ...RUN, endedAt: 1_005_000, ended: 'stopped' })
  await ui.unmount()
  await band.unmount()
})

test('stopped outside the pane while it works on unseen, a run is over when its second tries are cut short', async ($, on) => {
  const { clock, world } = engine(on)
  await retried($, clock)
  const ui = await $.ui.mount(PANE)
  await clock.advance(4 * SECOND)
  await end($, 'second-try-1', 'aborted')
  await end($, 'second-try-2', 'aborted')
  expect(world.runs.wf_real).toMatchObject({ live: true, haltedAt: 1_024_000 })
  // Its time ends at the halt, not back at its last known agent's end.
  expect(await rowOf(ui)).toMatch(/^■ ▸ ⟁ nightly-audit 2\/2 +0 tok 24s$/)
  await ui.unmount()
})

test('the last agent at work, cut short and started again at once, leaves its run at work', async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  const ui = await $.ui.mount(PANE)
  await clock.advance(15 * SECOND)
  await end($, 'w1', 'aborted')
  expect(world.runs.wf_real).toMatchObject({ live: true, haltedAt: 1_015_000 })
  await clock.advance(SECOND)
  await step($, 'second-try')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 1\/1/)
  await ui.unmount()
})

// The engine can have an agent's second try under way before the mod has heard the first cut
// short: the request finds no halt to lift, and the halt that follows must not stand.
test('a second try whose request is heard before its agent is cut short leaves the run at work too', async ($, on) => {
  const second = heldStep(on, 'second-try')
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  const ui = await $.ui.mount(PANE)
  await clock.advance(15 * SECOND)
  const asking = step($, 'second-try')
  await second.underWay
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })

  // The cut is heard at the same moment, after the request: the halt yields to it.
  await end($, 'w1', 'aborted')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 1\/1/)
  second.release()
  await asking
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  await ui.unmount()
})

test('a loop that asked before an agent was cut short is no second try of it: the run is halted', async ($, on) => {
  const fork = heldStep(on, 'fork')
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  await clock.advance(15 * SECOND)
  // One of the engine's own forks has a request out. A second later the workflow is stopped.
  const asking = step($, 'fork')
  await fork.underWay
  await clock.advance(SECOND)
  await end($, 'w1', 'aborted')
  expect(world.runs.wf_real).toMatchObject({ live: true, haltedAt: 1_016_000 })
  // Its response coming in lifts nothing: only a request does.
  fork.release()
  await asking
  expect(world.runs.wf_real).toMatchObject({ live: true, haltedAt: 1_016_000 })
})

test('a second try cut short in the moment it asked is not its own second try: the run is halted', async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  await clock.advance(15 * SECOND)
  await end($, 'w1', 'aborted')
  await step($, 'second-try')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  // The workflow is stopped from Claude Code's own screen before the clock has moved on.
  await end($, 'second-try', 'aborted')
  expect(world.runs.wf_real).toMatchObject({ live: true, haltedAt: 1_015_000 })
})

// A loop no spawn named can be the second try of an agent, and only of one that ended without
// an answer. A run with no such agent has nothing of its own in that loop.
test('a loop no spawn named that is cut short halts no workflow that only stands between two of its agents', async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  await end($, 'w1', 'answer')
  const ui = await $.ui.mount(PANE)
  const band = await $.ui.mount(BAND)
  await clock.advance(3 * SECOND)
  // One of the engine's own forks, cut short by the person, and a loop never heard of before.
  await step($, 'fork')
  await end($, 'fork', 'aborted')
  await end($, 'unheard', 'aborted')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 1\/1/)
  expect(await bandOf(band)).toBe('◈ 1 done · ⟁ nightly-audit 1/1 [ open ]')

  // Its next agent finds it as it was.
  await spawn($, 'w2', inRun(2))
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 1\/2/)
  await ui.unmount()
  await band.unmount()
})

// A second try works for the run of the agent it took over from. One cut short while another
// works on halts nothing; once none is left at work the run is halted, and a next try's first
// request lifts the halt.
test('second tries cut short halt their run once none is left at work, and a next try\'s request still lifts the halt', async ($, on) => {
  const { clock, world } = engine(on)
  await retried($, clock)
  const ui = await $.ui.mount(PANE)
  await clock.advance(4 * SECOND)
  // The engine gives one second try up as it did the first: cut short, then started again.
  await end($, 'second-try-1', 'aborted')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 2\/2/)
  await step($, 'third-try-1')
  // Then the other, and the third try: nothing is left at work for the run.
  await clock.advance(SECOND)
  await end($, 'second-try-2', 'aborted')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  await end($, 'third-try-1', 'aborted')
  expect(world.runs.wf_real).toMatchObject({ live: true, haltedAt: 1_025_000 })
  expect(await rowOf(ui)).toMatch(/^■ ▸ ⟁ nightly-audit 2\/2/)
  await clock.advance(SECOND)
  await step($, 'fourth-try-1')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 2\/2/)
  await ui.unmount()
})

test('of two workflows with nothing known at work, a loop no spawn named halts the one with an agent that ended without an answer', async ($, on) => {
  for (const id of ['between', 'retried']) {
    on('tool.call', { tool: 'Workflow', tool_use_id: `tu-${id}` }, () => ({ result: { status: 'async_launched', taskId: `task-${id}`, runId: `wf_${id}`, workflowName: id } }))
  }
  const { clock, world } = engine(on)
  await start($)
  for (const id of ['between', 'retried']) await $.tool.call({ tool: 'Workflow', name: id, tool_use_id: `tu-${id}` })
  const inIts = (id: string, agentIndex: number) => ({ tool_use_id: `tu-${id}`, workflow: { runId: `wf_${id}`, agentIndex } })
  // One has had its answer and waits for its next agent. The other's agent failed, and the
  // engine has it at work again under an id no spawn names.
  await spawn($, 'b1', inIts('between', 1))
  await end($, 'b1', 'answer')
  await spawn($, 'r1', inIts('retried', 1))
  await end($, 'r1', 'error')
  await step($, 'second-try')
  expect([has(world.runs.wf_between, 'haltedAt'), has(world.runs.wf_retried, 'haltedAt')]).toEqual([false, false])

  await clock.advance(2 * SECOND)
  await end($, 'second-try', 'aborted')
  expect(world.runs.wf_between).toMatchObject({ live: true })
  expect(has(world.runs.wf_between, 'haltedAt')).toBe(false)
  expect(world.runs.wf_retried).toMatchObject({ live: true, haltedAt: 1_002_000 })
})

// A new agent's first request is heard before its spawn lands, from a loop no spawn has named
// yet, as a second try's is. Once the spawn lands it is known for a new agent, of its own run.
for (const order of ['the cut first', 'the new agent\'s request first'] as const) {
  test(`a workflow stopped from Claude Code's own screen while another starts an agent is over, with ${order}`, async ($, on) => {
    const spawning = heldSpawn(on, 'b1')
    launchable(on, ['alpha', 'beta'])
    const { clock, world } = engine(on)
    await start($)
    await launchEach($, ['alpha', 'beta'])
    await spawn($, 'a1', inIts('alpha', 1))
    const ui = await $.ui.mount(PANE)
    const band = await $.ui.mount(BAND)
    await clock.advance(5 * SECOND)
    // beta starts its first agent, and alpha is stopped: its one agent is cut short.
    const starting = spawn($, 'b1', inIts('beta', 1))
    await spawning.underWay
    if (order === 'the cut first') {
      await end($, 'a1', 'aborted')
      await step($, 'b1')
    } else {
      await step($, 'b1')
      await end($, 'a1', 'aborted')
    }
    expect(world.runs.wf_alpha).toMatchObject({ live: true, haltedAt: 1_005_000 })
    spawning.release()
    await starting
    expect(world.runs.wf_alpha).toMatchObject({ live: true, haltedAt: 1_005_000 })
    expect(await rowFor(ui, 'alpha')).toMatch(/^■ ▸ ⟁ alpha 1\/1/)
    expect(await rowFor(ui, 'beta')).toMatch(/^● ▸ ⟁ beta 0\/1/)
    expect(await bandOf(band)).toBe('◈ 1 agent live · ⟁ beta 0/1 · 110 tok [ open ]  [ clear ]')
    // Its next requests, and its end, say nothing of alpha.
    await clock.advance(2 * SECOND)
    await step($, 'b1')
    await end($, 'b1', 'answer')
    expect(world.runs.wf_alpha).toMatchObject({ live: true, haltedAt: 1_005_000 })
    await ui.unmount()
    await band.unmount()
  })
}

// A second try works for the run of the agent it took over from, and for no other. Its later
// requests say nothing more: only a first request is one of a second try.
test("a workflow stopped while another's second try works is over, and the other works on", { timeoutMs: 30_000 }, async ($, on) => {
  launchable(on, ['alpha', 'beta'])
  const { clock, world } = engine(on)
  await start($)
  await launchEach($, ['alpha', 'beta'])
  await spawn($, 'a1', inIts('alpha', 1))
  await spawn($, 'b1', inIts('beta', 1))
  const ui = await $.ui.mount(PANE)
  await clock.advance(15 * SECOND)
  // The engine gives each one up and starts it again.
  await end($, 'a1', 'aborted')
  await step($, 'a1-second')
  await end($, 'b1', 'aborted')
  await step($, 'b1-second')
  expect([has(world.runs.wf_alpha, 'haltedAt'), has(world.runs.wf_beta, 'haltedAt')]).toEqual([false, false])
  // alpha is stopped from Claude Code's own screen, and beta's second try asks again just after.
  await clock.advance(3 * SECOND)
  await end($, 'a1-second', 'aborted')
  await clock.advance(2 * SECOND)
  await step($, 'b1-second')

  expect(world.runs.wf_alpha).toMatchObject({ live: true, haltedAt: 1_018_000 })
  expect(has(world.runs.wf_beta, 'haltedAt')).toBe(false)
  expect(await rowFor(ui, 'alpha')).toMatch(/^■ ▸ ⟁ alpha 1\/1/)
  expect(await rowFor(ui, 'beta')).toMatch(/^● ▸ ⟁ beta 1\/1/)
  // beta is stopped too: both are over.
  await clock.advance(SECOND)
  await end($, 'b1-second', 'aborted')
  expect(world.runs.wf_beta).toMatchObject({ live: true, haltedAt: 1_021_000 })
  await ui.unmount()
})

// An agent the engine gave up and tried again is answered for by its second try: it is no sign
// that the run may have a second try at work unseen.
test('a workflow whose agent was tried again, standing between two agents, is not halted by a loop no spawn named that is cut short', async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  const ui = await $.ui.mount(PANE)
  await clock.advance(15 * SECOND)
  await end($, 'w1', 'aborted')
  await step($, 'second-try')
  await clock.advance(5 * SECOND)
  await end($, 'second-try', 'answer')
  await spawn($, 'w2', inRun(2))
  await end($, 'w2', 'answer')
  // Between two agents, with one of its own known agents stopped, and one of the engine's forks
  // cut short long after.
  await clock.advance(30 * SECOND)
  await step($, 'fork')
  await end($, 'fork', 'aborted')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 2\/2/)
  await ui.unmount()
})

// Stopped from Claude Code's own screen at the moment its agent starts, a workflow has its agent
// cut short before that agent's spawn has landed. It is known for the run's own once it lands.
test('a workflow whose agent is cut short before its spawn lands is halted once it lands', async ($, on) => {
  const spawning = heldSpawn(on, 'w1')
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  const starting = spawn($, 'w1', inRun(1))
  await spawning.underWay
  await step($, 'w1')
  await clock.advance(2 * SECOND)
  await end($, 'w1', 'aborted')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  spawning.release()
  await starting
  expect(world.runs.wf_real).toMatchObject({ live: true, haltedAt: 1_002_000 })
  const ui = await $.ui.mount(PANE)
  expect(await rowOf(ui)).toMatch(/^■ ▸ ⟁ nightly-audit 1\/1/)
  await ui.unmount()
})

// An agent whose answer came throttled is done, and the engine starts it again 45 s later under
// an id no spawn names: that second try works for its run, and nothing of the run is stopped.
test('a workflow stopped from Claude Code\'s own screen while a throttled agent\'s second try works is over, and reads ■', async ($, on) => {
  throttled(on, 'w1')
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  const ui = await $.ui.mount(PANE)
  const band = await $.ui.mount(BAND)
  await clock.advance(9 * SECOND)
  await step($, 'w1')
  await end($, 'w1', 'answer')
  await clock.advance(45 * SECOND)
  await step($, 'throttle-retry')
  await clock.advance(2 * SECOND)
  await step($, 'throttle-retry')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 1\/1/)
  expect(await bandOf(band)).toBe('◈ 1 done · ⟁ nightly-audit 1/1 · 101 tok [ open ]')

  // Stopped from Claude Code's own screen: the second try is cut short, and nothing is left at
  // work. Its one known agent had answered: the run reads as stopped all the same.
  await clock.advance(2 * SECOND)
  await end($, 'throttle-retry', 'aborted')
  expect(world.runs.wf_real).toMatchObject({ live: true, haltedAt: 1_058_000 })
  expect(await rowOf(ui)).toMatch(/^■ ▸ ⟁ nightly-audit 1\/1 +101 tok 58s$/)
  expect(await bandOf(band)).not.toContain('nightly-audit')
  await turnEnds($, [])
  expect(world.runs.wf_real).toEqual({ ...RUN, endedAt: 1_058_000, ended: 'stopped' })
  expect(await rowOf(ui)).toMatch(/^■ ▸ ⟁ nightly-audit 1\/1/)
  await ui.unmount()
  await band.unmount()
})

test('a throttled agent\'s second try lifts a halt that came while it waited', async ($, on) => {
  throttled(on, 'w1')
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  await spawn($, 'w2', inRun(2))
  await clock.advance(9 * SECOND)
  await step($, 'w1')
  await end($, 'w1', 'answer')
  // The other agent is skipped from Claude Code's own screen: cut short, not tried again.
  await clock.advance(5 * SECOND)
  await end($, 'w2', 'aborted')
  expect(world.runs.wf_real).toMatchObject({ live: true, haltedAt: 1_014_000 })
  await clock.advance(40 * SECOND)
  await step($, 'throttle-retry')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  const ui = await $.ui.mount(PANE)
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 2\/2/)
  await ui.unmount()
})

// While the engine waits to try a throttled agent again, and while that second try works, the
// run is at work: a loop of another's cut short says nothing of it.
test('a loop no spawn named that is cut short halts no workflow whose throttled agent waits or is tried again', async ($, on) => {
  throttled(on, 'w1')
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  await clock.advance(9 * SECOND)
  await step($, 'w1')
  await end($, 'w1', 'answer')
  await clock.advance(20 * SECOND)
  await step($, 'fork')
  await end($, 'fork', 'aborted')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  await clock.advance(25 * SECOND)
  await step($, 'throttle-retry')
  await clock.advance(30 * SECOND)
  await step($, 'another-fork')
  await end($, 'another-fork', 'aborted')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  // Its second try answers, and the run goes on to its next agent.
  await end($, 'throttle-retry', 'answer')
  await spawn($, 'w2', inRun(2))
  const ui = await $.ui.mount(PANE)
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 1\/2/)
  await ui.unmount()
})

// A loop that first asks well before the wait has run out is no second try of the throttled
// agent. One that asks only after the time for it is gone by, as across a reload, may still be:
// cut short, it halts the run.
test('a throttled agent\'s second try heard too late to be known for it still halts its run when cut short', async ($, on) => {
  throttled(on, 'w1')
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  await clock.advance(9 * SECOND)
  await step($, 'w1')
  await end($, 'w1', 'answer')
  await clock.advance(30 * SECOND)
  await step($, 'fork')
  await end($, 'fork', 'answer')
  await clock.advance(30 * SECOND)
  await step($, 'late-try')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  await clock.advance(5 * SECOND)
  await end($, 'late-try', 'aborted')
  expect(world.runs.wf_real).toMatchObject({ live: true, haltedAt: 1_074_000 })
})

// Stopped from Claude Code's own screens, a workflow can still read as at work. Its stop is then
// answered with word that it is not running, and how it ended: that is its end.
for (const [status, word, mark] of [['killed', 'stopped', '■'], ['completed', 'finished', '✓'], ['failed', 'failed', '✕']] as const) {
  test(`stop all on a workflow the engine says is ${status} ends it, and says so`, async ($, on) => {
    const { clock, world } = engine(on)
    world.stopAnswer = { isError: true, result: 'x', text: `<tool_use_error>Task task9 is not running (status: ${status})</tool_use_error>` }
    await retried($, clock)
    const ui = await $.ui.mount(PANE)
    await clock.advance(2 * SECOND)
    await ui.press({ key: 'ro-wf_real' })
    await ui.press({ key: 'rs-wf_real' })
    await ui.press({ key: 'ry-wf_real' })
    expect(world.stops).toEqual(['task9'])
    expect(world.toasts).toEqual([`nightly-audit had already ${word}`])
    expect(world.runs.wf_real).toEqual({ ...RUN, endedAt: 1_022_000, ended: status === 'killed' ? 'stopped' : status === 'completed' ? 'done' : 'failed' })
    expect(await rowOf(ui)).toMatch(new RegExp(`^${mark} ▾ ⟁ nightly-audit 2/2( |$)`))
    expect(await ui.find({ key: 'rx-wf_real' })).toBeDefined()
    await ui.unmount()
  })
}

// Once the session's next prompt has gone, the engine lets go of a workflow that has ended, and
// knows of no such task: the run is over, with no word of how.
test('stop all on a workflow the engine knows of no more ends it, and says so', async ($, on) => {
  const { clock, world } = engine(on)
  world.stopAnswer = { isError: true, result: 'x', text: '<tool_use_error>No task found with ID: task9</tool_use_error>' }
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  await end($, 'w1', 'answer')
  const ui = await $.ui.mount(PANE)
  await clock.advance(2 * SECOND)
  await ui.press({ key: 'ro-wf_real' })
  await ui.press({ key: 'rs-wf_real' })
  await ui.press({ key: 'ry-wf_real' })
  expect(world.toasts).toEqual(['nightly-audit had already ended'])
  expect(world.runs.wf_real).toEqual({ ...RUN, endedAt: 1_002_000 })
  expect(await rowOf(ui)).toMatch(/^✓ ▾ ⟁ nightly-audit 1\/1/)
  await ui.unmount()
})

test('an agent of the run that starts after a halt lifts it, whenever it starts', async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  // Skipped by the person: cut short, and not started again.
  await end($, 'w1', 'aborted')
  await clock.advance(30 * SECOND)
  const ui = await $.ui.mount(PANE)
  expect(await rowOf(ui)).toMatch(/^■ ▸ ⟁ nightly-audit 1\/1/)
  await spawn($, 'w2', inRun(2))
  expect(has(world.runs.wf_real, 'haltedAt')).toBe(false)
  await end($, 'w2', 'answer')
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 2\/2/)
  await ui.unmount()
})

test('an agent outside every workflow that is stopped halts no run', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  await spawn($, 'solo')
  await end($, 'w1', 'answer')
  await end($, 'solo', 'aborted')
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
})

test('a turn-end list that no longer holds a run ends it', async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  await end($, 'w1', 'answer')
  const ui = await $.ui.mount(PANE)
  await clock.advance(3 * SECOND)

  // Listed, it is still at work between two of its agents. A list that cannot be read says nothing.
  await turnEnds($, [{ id: 'task9', type: 'workflow', status: 'running', description: 'x', name: 'nightly-audit' }])
  await turnEnds($, undefined)
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 1\/1/)
  await turnEnds($, [{ id: 'other', type: 'shell', status: 'running', description: 'x' }])
  expect(world.runs.wf_real).toEqual({ ...RUN, endedAt: 1_003_000 })
  expect(await rowOf(ui)).toMatch(/^✓ ▸ ⟁ nightly-audit 1\/1 +0 tok  3s$/)
  await ui.unmount()
})

// Between two of its agents a launched workflow is at work, and nothing may forget it.
for (const how of ['its own clear', 'the clear beside finished', '/skyggn-clear']) {
  test(`between two of its phases a launched workflow keeps its agents through ${how}`, async ($, on) => {
    engine(on)
    await start($)
    await launch($)
    await spawn($, 'w1', inRun(1))
    await spawn($, 'tidy')
    await end($, 'w1', 'answer')
    await end($, 'tidy', 'answer')
    const ui = await $.ui.mount(PANE)
    if (how === 'its own clear') {
      // Its row offers its stop, and no clear.
      await ui.press({ key: 'ro-wf_real' })
      expect(await ui.find({ key: 'rs-wf_real' })).toBeDefined()
      expect(await ui.find({ key: 'rx-wf_real' })).toBeUndefined()
    } else {
      if (how === '/skyggn-clear') await command($, 'skyggn-clear')
      else await ui.press({ key: 'done-clear' })
      // The agent outside it is forgotten. Its own is not.
      expect(await ui.find({ key: 'done-toggle' })).toBeUndefined()
    }
    expect(await rowOf(ui)).toMatch(/^● [▸▾] ⟁ nightly-audit 1\/1/)

    await spawn($, 'w2', inRun(2))
    expect(await rowOf(ui)).toMatch(/^● [▸▾] ⟁ nightly-audit 1\/2/)
    await ui.unmount()
  })
}

// Once word of a workflow's end has come, no agent of it starts again: nothing needs its record.
for (const how of ['its own clear', 'the clear beside finished', '/skyggn-clear']) {
  test(`once a workflow is known to be over, ${how} forgets its record and its remembered name with its last agent`, async ($, on) => {
    const { world } = engine(on)
    await start($)
    await launch($, { script: "export const meta = { name: 'nightly-audit' }" })
    await spawn($, 'w1', inRun(1))
    await spawn($, 'tidy')
    await end($, 'w1', 'answer')
    await end($, 'tidy', 'answer')
    const ui = await $.ui.mount(PANE)
    const clear = async () => {
      if (how === 'its own clear') await ui.press({ key: 'ro-wf_real' })
      if (how === 'its own clear') await ui.press({ key: 'rx-wf_real' })
      else if (how === '/skyggn-clear') await command($, 'skyggn-clear')
      else await ui.press({ key: 'done-clear' })
    }
    expect(world.names).toEqual({ tu: 'nightly-audit' })

    await notify($, 'task9', 'completed')
    expect(world.runs.wf_real).toEqual({ ...RUN, endedAt: 1_000_000, ended: 'done' })
    expect(world.names).toEqual({ tu: 'nightly-audit' })
    await clear()
    expect(await ui.find({ key: 'ro-wf_real' })).toBeUndefined()
    expect(world.runs).toEqual({})
    expect(world.names).toEqual({})
    await ui.unmount()
  })
}

test('a clear forgets the record of a workflow that ended with no agent left, and keeps every record that may still be needed', async ($, on) => {
  // Each of four launches is answered with a run of its own, ahead of the kit's one answer.
  const LAUNCHED = ['over', 'going', 'halted', 'manned']
  for (const id of LAUNCHED) {
    on('tool.call', { tool: 'Workflow', tool_use_id: `tu-${id}` }, () => ({ result: { status: 'async_launched', taskId: `task-${id}`, runId: `wf_${id}`, workflowName: id } }))
  }
  const { world } = engine(on)
  await start($)
  for (const id of LAUNCHED) await $.tool.call({ tool: 'Workflow', name: id, tool_use_id: `tu-${id}` })
  const inIts = (id: string, agentIndex: number) => ({ tool_use_id: `tu-${id}`, workflow: { runId: `wf_${id}`, agentIndex } })
  // Over, with no agent left: its one agent was cleared while it was only halted.
  await spawn($, 'o1', inIts('over', 1))
  await end($, 'o1', 'aborted')
  await command($, 'skyggn-clear')
  expect(Object.keys(world.runs).sort()).toEqual(['wf_going', 'wf_halted', 'wf_manned', 'wf_over'])
  expect(Object.keys(world.names).sort()).toEqual(['tu-going', 'tu-halted', 'tu-manned', 'tu-over'])
  await notify($, 'task-over', 'killed')
  // Still going between two agents; halted, with no word of its end; over, with an agent still at work.
  await spawn($, 'g1', inIts('going', 1))
  await end($, 'g1', 'answer')
  await spawn($, 'h1', inIts('halted', 1))
  await end($, 'h1', 'aborted')
  for (const i of [1, 2]) await spawn($, `m${i}`, inIts('manned', i))
  await end($, 'm1', 'answer')
  await notify($, 'task-manned', 'completed')
  // One no launch was heard for goes by its agents alone: over on their word, and no more.
  await spawn($, 'l1', inIts('lone', 1))
  await end($, 'l1', 'answer')

  await command($, 'skyggn-clear')
  expect(Object.keys(world.runs).sort()).toEqual(['wf_going', 'wf_halted', 'wf_lone', 'wf_manned'])
  expect(Object.keys(world.names).sort()).toEqual(['tu-going', 'tu-halted', 'tu-manned'])
  // The one with an agent at work goes once that agent has ended and is cleared.
  await end($, 'm2', 'answer')
  await command($, 'skyggn-clear')
  expect(Object.keys(world.runs).sort()).toEqual(['wf_going', 'wf_halted', 'wf_lone'])
  expect(Object.keys(world.names).sort()).toEqual(['tu-going', 'tu-halted'])
})

test('a run still going keeps the band up past the hide time, and its end lets it hide', { options: { hideAfterMinutes: 0.05 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await launch($)
  await spawn($, 'w1', inRun(1))
  await end($, 'w1', 'answer')
  // The band is drawn once and left alone: only the poller can make it hide.
  const band = await $.ui.mount(BAND)
  await clock.advance(6 * SECOND)
  expect(await bandOf(band)).toContain('⟁ nightly-audit 1/1')
  // Its last known agent ended longer ago than the hide time, so word of the run's end hides it.
  await notify($, 'task9', 'completed')
  expect(await band.find({ key: 'skyggn-band' })).toBeUndefined()
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  await band.unmount()
})

// Between its launch and its first agent a workflow has no row in the pane: no place its count
// could be checked, and no stop. So the band says nothing of it yet either.
test('a launched workflow is in the band from its first known agent on, and holds the band up no sooner', { options: { hideAfterMinutes: 0.05 } }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'solo')
  await launch($)
  const ui = await $.ui.mount(PANE)
  const band = await $.ui.mount(BAND)
  // Live by its own word, with no agent to show for it: no row, and no cell in the band.
  expect(world.runs.wf_real).toEqual({ ...RUN, live: true })
  expect(await ui.find({ key: 'ro-wf_real' })).toBeUndefined()
  expect(await bandOf(band)).toBe('◈ 1 agent live [ open ]')
  // Nor does it hold the band up once all that shows has been over for the hide time.
  await end($, 'solo', 'answer')
  await clock.advance(6 * SECOND)
  expect(await band.find({ key: 'skyggn-band' })).toBeUndefined()
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()

  // Its first agent brings its row, its cell, and the band with them.
  await spawn($, 'w1', inRun(1))
  expect(await rowOf(ui)).toMatch(/^● ▸ ⟁ nightly-audit 0\/1/)
  expect(await bandOf(band)).toBe('◈ 1 agent live · 1 done · ⟁ nightly-audit 0/1 [ open ]  [ clear ]')
  await ui.unmount()
  await band.unmount()
})

// Word of a workflow's end reaches the main session alone, so only a run launched there is live
// on its own. Any other goes by its agents, as every run did before.
for (const how of ['launched by an agent', 'with no launch heard']) {
  test(`a run ${how} goes by its agents alone`, async ($, on) => {
    const { world } = engine(on)
    await start($)
    if (how === 'launched by an agent') await launch($, { agentId: 'lead' })
    await spawn($, 'w1', inRun(1))
    await end($, 'w1', 'answer')
    expect(has(world.runs.wf_real, 'live')).toBe(false)
    const ui = await $.ui.mount(PANE)
    expect(await rowOf(ui)).toMatch(/^✓ ▸ ⟁ (nightly-audit|workflow) 1\/1/)
    await ui.unmount()
  })
}

const BASE = {
  type: '', model: '', background: true, spawned: true, startedAt: 0, lastSeenAt: 0, steps: 0, tools: 0, toolCounts: {}, busy: 0,
  input: 0, output: 0, cacheRead: 0, cacheWrite: 0, context: 0, lastTool: '', trace: [],
}
const card = (id: string, status: Card['status'], runId: string): Card => ({ ...BASE, id, label: id, parentId: '', runId, status, endedAt: status === 'running' ? 0 : 999_000 })
const run = (id: string, more: Partial<Run> = {}): Run => ({ id, name: id, startedAt: 0, taskId: `task-${id}`, ...more })

test('a clear forgets no agent of a run still going, and every ended agent of one that was halted or has ended', () => {
  const list = [card('a', 'stopped', 'going'), card('b', 'done', 'going'), card('c', 'stopped', 'halted'), card('d', 'done', 'over'), card('e', 'done', 'old')]
  const held = { going: run('going', { live: true }), halted: run('halted', { live: true, haltedAt: 5 }), over: run('over', { endedAt: 9, ended: 'done' }), old: run('old') }
  expect(clearable(list, held).map(c => c.id)).toEqual(['c', 'd', 'e'])
  // With no word of any run, every ended agent goes.
  expect(clearable(list).map(c => c.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
})
