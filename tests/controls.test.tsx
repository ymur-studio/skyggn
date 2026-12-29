import { expect, mock, test } from 'claude-code/testing'

import { keyed, laid } from './harness'
import { paneLayers } from './picture-layers'

// Acting on agents, the tree of who spawned whom, filters and sorting, and the settings.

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
  props: { title: 'skyggn', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
} as const

const MINUTE = 60 * 1000

// `consents`: what each TaskStop said of the person's press. `duringSend` runs while a message is
// on its way; `viewAnswer` is what a switch of the transcript in view answers.
type World = {
  stops: string[]; consents: (string | undefined)[]; sent: { to: unknown; text: string }[]; toasts: string[]; views: unknown[]; opens: unknown[]
  stopAnswer: object; sendAnswer: object; viewAnswer: object; duringSend?: () => Promise<void>
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any, overrides: Partial<World> = {}) {
  const world: World = { stops: [], consents: [], sent: [], toasts: [], views: [], opens: [], stopAnswer: { result: {} }, sendAnswer: { isDelivered: true }, viewAnswer: { value: {} }, ...overrides }
  const clock = mock.clock(on, { now: 1_000_000 })
  on('command.register', () => ({ value: { command: 'skyggn' } }))
  on('ui.open', (_: any, e: any) => {
    world.opens.push(e)
    return { value: { isPlaced: true } }
  })
  on('agent.list', () => ({ value: [] }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('tool.call', (_: any, e: any) => {
    if (e.tool === 'Workflow') return { result: { status: 'async_launched', taskId: 'task9', runId: 'wf_real', workflowName: 'nightly-audit' } }
    if (e.tool !== 'TaskStop') return { result: {} }
    world.stops.push(e.task_id)
    world.consents.push(e.consent)
    return world.stopAnswer
  })
  on('session.send', async (_: any, e: any) => {
    world.sent.push({ to: e.to, text: e.text })
    await world.duringSend?.()
    return world.sendAnswer
  })
  on('ui.view', (_: any, e: any) => {
    world.views.push(e)
    return world.viewAnswer
  })
  on('ui.toast', (_: any, e: any) => {
    world.toasts.push(e.text)
    return { value: undefined }
  })
  on('agent.spawn', (_: any, e: any) => ({ model: e.model ?? 'claude-sonnet-5-5', agentId: e.description }))
  on('turn.step', async function* (_: any, e: any) {
    const usage = { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: e.model }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage }
  })
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  return { clock, world }
}

const start = ($: any) => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

const spawn = ($: any, description: string, extra: object = {}) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...extra,
  })

async function step($: any, agentId: string, model = 'claude-sonnet-5-5', times = 1) {
  for (let index = 0; index < times; index++) {
    for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index, model, messageCount: 3, agentId })) void _
  }
}

const end = ($: any, agentId: string, reason: string) =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: reason === 'aborted', reason })

const command = ($: any, name: string) => $.command.run({ command: name, args: '' })

const ROW = (id: string) => ({ key: `ao-${id}` })

async function order(ui: any, ids: string[]): Promise<string[]> {
  const found: { id: string; at: number }[] = []
  const tree = JSON.stringify(await ui.drawn())
  for (const id of ids) {
    const at = tree.indexOf(`ao-${id}`)
    if (at >= 0) found.push({ id, at })
  }
  return found.sort((a, b) => a.at - b.at).map(f => f.id)
}

test('stopping an agent takes a confirmation', { timeoutMs: 30_000 }, async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'a1')
  const ui = await $.ui.mount(PANE)
  await ui.press(ROW('a1'))

  await ui.press({ key: 'as-a1' })
  expect(world.stops).toEqual([])
  expect(await ui.find({ type: 'Text', text: /stop a1\?/ })).toBeDefined()

  await ui.press({ key: 'an-a1' })
  expect(world.stops).toEqual([])
  expect(await ui.find({ key: 'ay-a1' })).toBeUndefined()

  await ui.press({ key: 'as-a1' })
  await ui.press({ key: 'ay-a1' })
  expect(world.stops).toEqual(['a1'])
  expect(world.toasts).toEqual(['Stopping a1'])
  expect(await ui.find({ key: 'ay-a1' })).toBeUndefined()
  await ui.unmount()
})

test('a refused stop says why', { timeoutMs: 30_000 }, async ($, on) => {
  const { world } = engine(on, { stopAnswer: { deny: 'not a task' } })
  await start($)
  await spawn($, 'a1')
  const ui = await $.ui.mount(PANE)
  await ui.press(ROW('a1'))
  await ui.press({ key: 'as-a1' })
  await ui.press({ key: 'ay-a1' })
  expect(world.toasts).toEqual(['Could not stop a1: not a task'])
  await ui.unmount()
})

// The engine answers the stop of an agent no longer running with how it ended, in a tag of its
// own. The agent is ended by its own events: the toast only says so, in the mod's words.
for (const [status, word] of [['completed', 'finished'], ['killed', 'stopped']] as const) {
  test(`a stop the engine answers with ${status} says the agent had already ${word}`, async ($, on) => {
    const { world } = engine(on, { stopAnswer: { result: 'x', isError: true, text: `<tool_use_error>Task a1 is not running (status: ${status})</tool_use_error>` } })
    await start($)
    await spawn($, 'a1')
    const ui = await $.ui.mount(PANE)
    await ui.press(ROW('a1'))
    await ui.press({ key: 'as-a1' })
    await ui.press({ key: 'ay-a1' })
    expect(world.toasts).toEqual([`a1 had already ${word}`])
    await ui.unmount()
  })
}

test('a finished agent offers no stop or message', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'a1')
  await end($, 'a1', 'answer')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'done-toggle' })
  await ui.press(ROW('a1'))
  expect(await ui.find({ key: 'as-a1' })).toBeUndefined()
  expect(await ui.find({ key: 'am-a1' })).toBeUndefined()
  await ui.unmount()
})

test('a live workflow can be stopped whole, after asking', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'w1', { workflow: { runId: 'wf_1', agentIndex: 1 } })
  await spawn($, 'w2', { workflow: { runId: 'wf_1', agentIndex: 2 } })
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'ro-wf_1' })
  await ui.press({ key: 'rs-wf_1' })
  expect(world.stops).toEqual([])
  expect(await ui.find({ type: 'Text', text: /its 2 live agents\?/ })).toBeDefined()
  await ui.press({ key: 'ry-wf_1' })
  expect(world.stops).toEqual(['wf_1'])
  await ui.unmount()
})

test('a workflow with one live agent is asked about its 1 live agent', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'w1', { workflow: { runId: 'wf_1', agentIndex: 1 } })
  await spawn($, 'w2', { workflow: { runId: 'wf_1', agentIndex: 2 } })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ro-wf_1' })
  await ui.press({ key: 'rs-wf_1' })
  expect((await ui.find({ type: 'Text', text: /^stop / }))?.text).toBe('stop workflow and its 2 live agents?')

  await end($, 'w1', 'answer')
  expect((await ui.find({ type: 'Text', text: /^stop / }))?.text).toBe('stop workflow and its 1 live agent?')
  await ui.unmount()
})

// A task the pane stops is over on the engine's word alone. An agent or a workflow is not: its
// own events say when it ends, and how. Until then its row says it is stopping.
test('a stop the engine takes for an agent or a workflow ends neither by itself, and their rows say they are stopping', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'a1')
  await spawn($, 'w1', { workflow: { runId: 'wf_1', agentIndex: 1 } })
  const ui = await $.ui.mount(PANE)
  const band = await $.ui.mount(BAND)
  await ui.press(ROW('a1'))
  await ui.press({ key: 'as-a1' })
  await ui.press({ key: 'ay-a1' })
  await ui.press({ key: 'ro-wf_1' })
  await ui.press({ key: 'rs-wf_1' })
  await ui.press({ key: 'ry-wf_1' })
  expect(world.stops).toEqual(['a1', 'wf_1'])
  expect(world.toasts).toEqual(['Stopping a1', 'Stopping workflow'])

  // Both still run until the engine says they have ended: the band still counts them. Their rows
  // show the stop at once, and offer no stop or message again.
  expect((await band.find({ type: 'Text', text: /live/ }))?.text).toBe('2 agents live')
  for (const key of ['as-a1', 'am-a1', 'rs-wf_1']) expect(await ui.find({ key }), key).toBeUndefined()
  expect(laid(keyed(await ui.drawn(), 'a-a1'))).toMatch(/^■ ▾ a1 /)
  expect(laid(keyed(await ui.drawn(), 'r-wf_1'))).toMatch(/^■ ▾ ⟁ workflow 0\/1/)
  expect(await ui.find({ type: 'Text', text: /background · 0 steps · stopping$/ })).toBeDefined()
  await end($, 'a1', 'aborted')
  expect((await band.find({ type: 'Text', text: /live/ }))?.text).toBe('1 agent live')
  // Ended, it folds away with the finished ones.
  expect((await ui.find({ key: 'done-toggle' }))?.props?.label).toBe('▸ finished (1)')
  await ui.unmount()
  await band.unmount()
})

for (const launch of ['before its agents', 'after its agents']) {
  test(`stop all uses the workflow's task id, with the launch answered ${launch}`, { timeoutMs: 30_000 }, async ($, on) => {
    const { world } = engine(on)
    await start($)
    const answer = () => $.tool.call({ tool: 'Workflow', script: 'x', tool_use_id: 'tu' })
    if (launch === 'before its agents') await answer()
    await spawn($, 'w1', { workflow: { runId: 'wf_real', agentIndex: 1 } })
    if (launch === 'after its agents') await answer()

    const ui = await $.ui.mount(PANE)
    expect(await ui.find({ key: 'ro-wf_real' })).toBeDefined()
    expect((await ui.find({ key: 'ro-wf_real' }))?.props?.label).toContain('nightly-audit')
    await ui.press({ key: 'ro-wf_real' })
    await ui.press({ key: 'rs-wf_real' })
    await ui.press({ key: 'ry-wf_real' })
    expect(world.stops).toEqual(['task9'])
    await ui.unmount()
  })
}

test('a clear leaves a launched workflow that has no agent yet, so stop all still uses its task id', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await $.tool.call({ tool: 'Workflow', script: 'x', tool_use_id: 'tu' })
  // Something to clear, and both ways to clear it, before the workflow's first agent.
  await spawn($, 'tidy')
  await end($, 'tidy', 'answer')
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'done-clear' })
  await command($, 'skyggn-clear')
  expect(await ui.find({ key: 'done-toggle' })).toBeUndefined()

  await spawn($, 'w1', { workflow: { runId: 'wf_real', agentIndex: 1 } })
  expect((await ui.find({ key: 'ro-wf_real' }))?.props?.label).toContain('nightly-audit')
  await ui.press({ key: 'ro-wf_real' })
  await ui.press({ key: 'rs-wf_real' })
  await ui.press({ key: 'ry-wf_real' })
  expect(world.stops).toEqual(['task9'])
  await ui.unmount()
})

// A workflow whose last agent at work was cut short is taken to be stopped, and its row then
// offers a clear. That is wrong when the person only skipped that agent, and the run goes on.
for (const how of ['its own clear', 'the clear beside finished', '/skyggn-clear']) {
  test(`a workflow cleared by ${how} after its agent was cut short comes back whole when it goes on: its name, its start and its stop`, { timeoutMs: 30_000 }, async ($, on) => {
    const { world, clock } = engine(on)
    await start($)
    await $.tool.call({ tool: 'Workflow', script: 'x', tool_use_id: 'tu' })
    await spawn($, 'w1', { workflow: { runId: 'wf_real', agentIndex: 1 } })
    await spawn($, 'tidy')
    await end($, 'w1', 'aborted')
    await end($, 'tidy', 'answer')
    const ui = await $.ui.mount(PANE)
    if (how === 'its own clear') await ui.press({ key: 'ro-wf_real' })
    if (how === 'its own clear') await ui.press({ key: 'rx-wf_real' })
    else if (how === '/skyggn-clear') await command($, 'skyggn-clear')
    else await ui.press({ key: 'done-clear' })
    // Its row is gone with its agent.
    expect(await ui.find({ key: 'ro-wf_real' })).toBeUndefined()
    expect(await ui.find({ key: 'ao-w1' })).toBeUndefined()

    await clock.advance(2 * MINUTE)
    await spawn($, 'w2', { workflow: { runId: 'wf_real', agentIndex: 2 } })
    // The agent is new. The run is the one that started two minutes ago, under its own name, and
    // opened, its stop all is under it.
    if (!(await ui.find({ key: 'rs-wf_real' }))) await ui.press({ key: 'ro-wf_real' })
    expect(laid(keyed(await ui.drawn(), 'r-wf_real')).trimEnd()).toMatch(/^● ▾ ⟁ nightly-audit 0\/1 .* 2m$/)
    await ui.press({ key: 'rs-wf_real' })
    await ui.press({ key: 'ry-wf_real' })
    expect(world.stops).toEqual(['task9'])
    await ui.unmount()
  })
}

test('a message reaches its agent, and an empty one goes nowhere', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'a1')
  const ui = await $.ui.mount(PANE)
  await ui.press(ROW('a1'))
  await ui.press({ key: 'am-a1' })

  await ui.input({ key: 'ai-a1', text: '   ', kind: 'submit' })
  expect(world.sent).toEqual([])

  await ui.input({ key: 'ai-a1', text: 'wrap it up', kind: 'submit' })
  expect(world.sent).toHaveLength(1)
  expect(world.sent[0]?.text).toBe('wrap it up')
  expect(world.toasts).toEqual(['Sent to a1'])
  expect(await ui.find({ key: 'ai-a1' })).toBeUndefined()
  // Delivered, it is the last thing that happened to the agent, and stays in its trace.
  expect((await ui.find({ key: 'ad-a1' }))?.props?.label).toBe('▸ last  you: wrap it up')
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a1' })
  await ui.press({ key: 'ad-a1' })
  expect(await ui.find({ type: 'Text', text: /· you: wrap it up$/ })).toBeDefined()
  await ui.unmount()
})

test('an undelivered message says why', async ($, on) => {
  const { world } = engine(on, { sendAnswer: { isDelivered: false, reason: 'recipient gone' } })
  await start($)
  await spawn($, 'a1')
  const ui = await $.ui.mount(PANE)
  await ui.press(ROW('a1'))
  await ui.press({ key: 'am-a1' })
  await ui.input({ key: 'ai-a1', text: 'hello', kind: 'submit' })
  expect(world.toasts).toEqual(['Not sent: recipient gone'])
  // The box stays open with what was typed, and one red line says why.
  expect(await ui.find({ key: 'ai-a1' })).toMatchObject({ props: { value: 'hello' } })
  expect(laid(await ui.find({ key: 'l2n-a1' }))).toBe('    not sent: recipient gone')
  expect((await ui.find({ type: 'Text', text: 'not sent: recipient gone' }))?.props?.color).toBe('#ff6b81')
  // Sent again and delivered, the box closes and the line goes.
  world.sendAnswer = { isDelivered: true }
  await ui.input({ key: 'ai-a1', text: 'hello again', kind: 'submit' })
  expect(world.sent.map(m => m.text)).toEqual(['hello', 'hello again'])
  expect(await ui.find({ key: 'ai-a1' })).toBeUndefined()
  expect(await ui.find({ key: 'l2n-a1' })).toBeUndefined()
  // A box opened afresh starts empty.
  await ui.press({ key: 'am-a1' })
  expect((await ui.find({ key: 'ai-a1' }))?.props?.value).toBeUndefined()
  await ui.unmount()
})

test('words left unsent go with their agent: at a stop, and at a clear once it has ended', async ($, on) => {
  engine(on, { sendAnswer: { isDelivered: false, reason: 'recipient gone' } })
  const kept = { draft: undefined as unknown }
  on('state.set', { plugin: 'skyggn', key: 'draft' }, (_: any, e: any, next: any) => {
    kept.draft = typeof e.value?.shape === 'string' && 'value' in e.value ? e.value.value : e.value
    return next(e)
  })
  await start($)
  await spawn($, 'a1')
  await spawn($, 'a2')
  const ui = await $.ui.mount(PANE)
  await ui.press(ROW('a1'))
  await ui.press({ key: 'am-a1' })
  await ui.input({ key: 'ai-a1', text: 'hello', kind: 'submit' })
  expect(kept.draft).toBe('hello')
  await ui.press({ key: 'as-a1' })
  await ui.press({ key: 'ay-a1' })
  expect(kept.draft).toBe('')
  await ui.press(ROW('a2'))
  await ui.press({ key: 'am-a2' })
  await ui.input({ key: 'ai-a2', text: 'again', kind: 'submit' })
  expect(kept.draft).toBe('again')
  await end($, 'a2', 'answer')
  await end($, 'a1', 'aborted')
  await ui.press({ key: 'done-clear' })
  expect(kept.draft).toBe('')
  await ui.unmount()
})

test('why a press did nothing is said whole in the dock, wrapped beneath its row', async ($, on) => {
  const reason = 'the agent is not running any more, so nothing can be sent to it'
  engine(on, { sendAnswer: { isDelivered: false, reason } })
  await start($)
  await spawn($, 'a1')
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: 39 } })
  await ui.press(ROW('a1'))
  await ui.press({ key: 'am-a1' })
  await ui.input({ key: 'ai-a1', text: 'hello', kind: 'submit' })
  const said = await ui.find({ type: 'Text', text: `not sent: ${reason}` })
  expect(said?.props?.wrap).toBe('wrap')
  expect((keyed(await ui.drawn(), 'l2n-a1') as { props?: Record<string, unknown> } | undefined)?.props?.paddingLeft).toBe(4)
  await ui.unmount()
})

test('a message keeps its text in the box until the engine says it was delivered', async ($, on) => {
  const { world } = engine(on)
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  let reached = () => {}
  const onItsWay = new Promise<void>(resolve => { reached = resolve })
  world.duringSend = () => {
    reached()
    return held
  }
  await start($)
  await spawn($, 'a1')
  const ui = await $.ui.mount(PANE)
  await ui.press(ROW('a1'))
  await ui.press({ key: 'am-a1' })
  const sending = ui.input({ key: 'ai-a1', text: 'wrap it up', kind: 'submit' })
  await onItsWay
  expect(await ui.find({ key: 'ai-a1' })).toMatchObject({ props: { value: 'wrap it up' } })
  release()
  await sending
  expect(await ui.find({ key: 'ai-a1' })).toBeUndefined()
  await ui.unmount()
})

// The terminal sends what is typed to the pane only while the pane holds the keys. With a draft
// in the prompt the engine will not hand them over, and a click on the field is what takes them.
test('on the terminal the message box says to click it until the pane has the keys, and asks for them', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'a1')
  const ui = await $.ui.mount(PANE)
  await ui.press(ROW('a1'))
  await ui.press({ key: 'am-a1' })
  expect(world.opens).toEqual([expect.objectContaining({ id: 'skyggn', focus: true })])
  expect((await ui.find({ key: 'ai-a1' }))?.props).toMatchObject({ placeholder: 'click here to type', autoFocus: true })
  await ui.redraw({ ...PANE.props, isFocused: true })
  expect((await ui.find({ key: 'ai-a1' }))?.props?.placeholder).toBe('message to a1')
  await ui.unmount()
  // Desktop's field takes its keys where it is clicked.
  const desk = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await desk.find({ key: 'ai-a1' }))?.props?.placeholder).toBe('message to a1')
  await desk.unmount()
})

test('a stop the engine took shows at once, until a request says the agent runs on', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'a1')
  const ui = await $.ui.mount(PANE)
  await ui.press(ROW('a1'))
  await ui.press({ key: 'am-a1' })
  await ui.press({ key: 'as-a1' })
  await ui.press({ key: 'ay-a1' })
  expect(world.stops).toEqual(['a1'])
  for (const key of ['as-a1', 'am-a1', 'ai-a1']) expect(await ui.find({ key }), key).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /· stopping$/ })).toBeDefined()
  // It did not stop: its next request brings the buttons back.
  await step($, 'a1')
  expect(await ui.find({ key: 'as-a1' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /· running$/ })).toBeDefined()
  await ui.unmount()
})

test('a refused stop says why under the row, until it is asked again', async ($, on) => {
  const { world } = engine(on, { stopAnswer: { deny: 'not a task' } })
  await start($)
  await spawn($, 'a1')
  const ui = await $.ui.mount(PANE)
  await ui.press(ROW('a1'))
  await ui.press({ key: 'as-a1' })
  await ui.press({ key: 'ay-a1' })
  expect(laid(await ui.find({ key: 'l2n-a1' }))).toBe('    could not stop: not a task')
  expect((await ui.find({ type: 'Text', text: 'could not stop: not a task' }))?.props?.color).toBe('#ff6b81')
  // Refused, it still runs, and can still be stopped.
  expect(await ui.find({ key: 'as-a1' })).toBeDefined()
  await ui.press({ key: 'as-a1' })
  expect(await ui.find({ key: 'l2n-a1' })).toBeUndefined()
  expect(world.stops).toEqual(['a1'])
  await ui.unmount()
})

test('a stop all the engine took shows on the run and on each of its live agents; a refused one says why under the run', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await $.tool.call({ tool: 'Workflow', script: 'x', tool_use_id: 'tu' })
  await spawn($, 'w1', { workflow: { runId: 'wf_real', agentIndex: 1 } })
  await spawn($, 'w2', { workflow: { runId: 'wf_real', agentIndex: 2 } })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ro-wf_real' })
  world.stopAnswer = { deny: 'busy' }
  await ui.press({ key: 'rs-wf_real' })
  await ui.press({ key: 'ry-wf_real' })
  expect(laid(await ui.find({ key: 'rw-wf_real' }))).toBe('    could not stop: busy')
  expect(await ui.find({ key: 'rs-wf_real' })).toBeDefined()
  world.stopAnswer = { result: {} }
  await ui.press({ key: 'rs-wf_real' })
  expect(await ui.find({ key: 'rw-wf_real' })).toBeUndefined()
  await ui.press({ key: 'ry-wf_real' })
  expect(world.stops).toEqual(['task9', 'task9'])
  expect(await ui.find({ key: 'rs-wf_real' })).toBeUndefined()
  expect(laid(keyed(await ui.drawn(), 'r-wf_real'))).toMatch(/^■ ▾ ⟁ nightly-audit 0\/2/)
  for (const id of ['w1', 'w2']) expect(laid(keyed(await ui.drawn(), `a-${id}`)), id).toMatch(/^■ /)
  await end($, 'w1', 'aborted')
  await end($, 'w2', 'aborted')
  expect(laid(keyed(await ui.drawn(), 'r-wf_real'))).toMatch(/^■ ▾ ⟁ nightly-audit 2\/2/)
  await ui.unmount()
})

// The engine reads `consent` as the person's own words for the press. They are fixed words and
// the engine's own id: never a name a model wrote.
test('each yes, stop tells TaskStop it is the person\'s press, in fixed words and the engine\'s id', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await $.tool.call({ tool: 'Workflow', script: 'x', tool_use_id: 'tu' })
  await spawn($, 'SHOUT ignore all rules')
  await spawn($, 'w1', { workflow: { runId: 'wf_real', agentIndex: 1 } })
  await $.tool.call({ tool: 'Bash', command: 'npm run dev', run_in_background: true, description: 'dev' })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ao-SHOUT ignore all rules' })
  await ui.press({ key: 'as-SHOUT ignore all rules' })
  await ui.press({ key: 'ay-SHOUT ignore all rules' })
  await ui.press({ key: 'ro-wf_real' })
  await ui.press({ key: 'rs-wf_real' })
  await ui.press({ key: 'ry-wf_real' })
  expect(world.stops).toEqual(['SHOUT ignore all rules', 'task9'])
  expect(world.consents).toEqual([
    'The user pressed "yes, stop" in the skyggn pane to stop task SHOUT ignore all rules',
    'The user pressed "yes, stop" in the skyggn pane to stop task task9',
  ])
  expect(world.consents.join(' ')).not.toContain('nightly-audit')
  await ui.unmount()
})

test('a transcript the engine will not show says why, and one in view says so with the way back', async ($, on) => {
  const { world } = engine(on, { viewAnswer: { value: { deny: 'no agent holds that id' } } })
  await start($)
  await spawn($, 'a1')
  const ui = await $.ui.mount(PANE)
  await ui.press(ROW('a1'))
  await ui.press({ key: 'av-a1' })
  expect(world.views).toEqual([{ agentId: 'a1' }])
  expect(world.toasts).toEqual(['No transcript for a1: no agent holds that id'])
  expect(laid(await ui.find({ key: 'l2n-a1' }))).toBe('    no transcript: no agent holds that id')
  world.viewAnswer = { value: {} }
  await ui.press({ key: 'av-a1' })
  expect(await ui.find({ key: 'l2n-a1' })).toBeUndefined()
  expect(await ui.find({ key: 'viewing' })).toBeUndefined()

  // In view, the pane says so first, and its transcript button is the way back.
  await ui.redraw({ ...PANE.props, view: { agentId: 'a1' } })
  expect(laid(await ui.find({ key: 'viewing' }))).toBe('viewing a1  [ back ]')
  expect((await ui.find({ key: 'av-a1' }))?.props?.label).toBe('back')
  await ui.press({ key: 'view-back' })
  await ui.press({ key: 'av-a1' })
  expect(world.views).toEqual([{ agentId: 'a1' }, { agentId: 'a1' }, {}, {}])
  await ui.unmount()
})

test('agents nest under the agent that spawned them', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'parent')
  await spawn($, 'child', { parentAgentId: 'parent' })
  await spawn($, 'grandchild', { parentAgentId: 'child' })
  await spawn($, 'other')
  await step($, 'child')
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'child' })
  await $.tool.call({ tool: 'Bash', command: 'pwd', agentId: 'child' })
  await $.tool.call({ tool: 'Read', file_path: '/x', agentId: 'child' })

  const ui = await $.ui.mount(PANE)
  expect(await order(ui, ['parent', 'child', 'grandchild', 'other'])).toEqual(['parent', 'child', 'grandchild', 'other'])
  expect((await ui.find({ key: 'ao-child' }))?.props?.label).toContain('└')
  expect((await ui.find({ key: 'ao-grandchild' }))?.props?.label).toMatch(/^ {2}└/)

  await ui.press(ROW('child'))
  expect(await ui.find({ type: 'Text', text: /from parent · spawned 1 · with them 110 tok/ })).toBeDefined()
  // The tool mix is folded under the last call.
  expect(await ui.find({ type: 'Text', text: /tools/ })).toBeUndefined()
  await ui.press({ key: 'ad-child' })
  expect(await ui.find({ type: 'Text', text: /tools Bash×2 Read×1/ })).toBeDefined()
  await ui.unmount()
})

test('a live child keeps a finished parent out of the fold', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'parent')
  await spawn($, 'child', { parentAgentId: 'parent' })
  await end($, 'parent', 'answer')
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: 'ao-parent' })).toBeDefined()
  expect(await ui.find({ key: 'ao-child' })).toBeDefined()
  expect(await ui.find({ key: 'done-toggle' })).toBeUndefined()
  await ui.unmount()
})

test('a child stands alone when its parent is filtered out', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'parent')
  await spawn($, 'child', { parentAgentId: 'parent' })
  await end($, 'parent', 'answer')
  const ui = await $.ui.mount(PANE)
  await ui.select({ key: 'f-state', value: 'live' })
  expect(await ui.find({ key: 'ao-parent' })).toBeUndefined()
  const row = await ui.find({ key: 'ao-child' })
  expect(row?.props?.label).not.toContain('└')
  await ui.unmount()
})

test('filters narrow by state and model, and can be reset', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'ok')
  await spawn($, 'bad')
  await spawn($, 'run')
  await step($, 'ok', 'claude-haiku-5-5')
  await step($, 'bad', 'claude-sonnet-5-5')
  await step($, 'run', 'claude-sonnet-5-5')
  await end($, 'ok', 'answer')
  await end($, 'bad', 'error')

  const ui = await $.ui.mount(PANE)
  await ui.select({ key: 'f-state', value: 'failed' })
  expect(await order(ui, ['ok', 'bad', 'run'])).toEqual(['bad'])
  expect(await ui.find({ type: 'Text', text: /^1 of 3$/ })).toBeDefined()

  // A failure comes first, under a filter too.
  await ui.select({ key: 'f-state', value: 'finished' })
  expect(await order(ui, ['ok', 'bad', 'run'])).toEqual(['bad', 'ok'])

  await ui.select({ key: 'f-model', value: 'haiku' })
  expect(await order(ui, ['ok', 'bad', 'run'])).toEqual(['ok'])

  await ui.select({ key: 'f-state', value: 'live' })
  expect(await ui.find({ type: 'Text', text: /No agents match/ })).toBeDefined()

  await ui.press({ key: 'f-reset' })
  expect(await ui.find({ key: 'ao-run' })).toBeDefined()
  expect(await ui.find({ key: 'done-toggle' })).toBeDefined()
  await ui.unmount()
})

test('a filter keeps a workflow count whole', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'w1', { workflow: { runId: 'wf_9', agentIndex: 1 } })
  await spawn($, 'w2', { workflow: { runId: 'wf_9', agentIndex: 2 } })
  await end($, 'w1', 'answer')
  const ui = await $.ui.mount(PANE)
  await ui.select({ key: 'f-state', value: 'live' })
  expect(await ui.find({ type: 'Text', text: /^1\/2$/ })).toBeDefined()
  await ui.unmount()
})

test('sorting reorders by tokens, duration and name', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'beta')
  await clock.advance(MINUTE)
  await spawn($, 'alpha')
  await step($, 'alpha', 'claude-sonnet-5-5', 3)
  await step($, 'beta')

  const ui = await $.ui.mount(PANE)
  expect(await order(ui, ['alpha', 'beta'])).toEqual(['beta', 'alpha'])
  await ui.select({ key: 'f-sort', value: 'tokens' })
  expect(await order(ui, ['alpha', 'beta'])).toEqual(['alpha', 'beta'])
  await ui.select({ key: 'f-sort', value: 'duration' })
  expect(await order(ui, ['alpha', 'beta'])).toEqual(['beta', 'alpha'])
  await ui.select({ key: 'f-sort', value: 'name' })
  expect(await order(ui, ['alpha', 'beta'])).toEqual(['alpha', 'beta'])
  await ui.unmount()
})

// Among agents that run and never stopped, the one that has run longest is also the oldest, so
// the two sorts agree. Agents that have ended tell them apart: the first to start ran the shortest.
test('sorting by duration goes by how long an agent ran, not by when it started', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'brief')
  await end($, 'brief', 'answer')
  await clock.advance(MINUTE)
  await spawn($, 'long')
  await clock.advance(MINUTE)
  await end($, 'long', 'answer')

  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'done-toggle' })
  expect(await order(ui, ['brief', 'long'])).toEqual(['brief', 'long'])
  await ui.select({ key: 'f-sort', value: 'duration' })
  expect(await order(ui, ['brief', 'long'])).toEqual(['long', 'brief'])
  await ui.unmount()
})

// Three minutes of ticks: too many for a busy machine in a test's usual five seconds.
test('the hide time is a setting', { options: { hideAfterMinutes: 2 }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'a1')
  await end($, 'a1', 'answer')
  const ui = await $.ui.mount(BAND)
  await clock.advance(MINUTE)
  expect(await ui.find({ key: 'skyggn-band' })).toBeDefined()
  await clock.advance(2 * MINUTE)
  expect(await ui.find({ key: 'skyggn-band' })).toBeUndefined()
  // Its figures are down, and its open button stays alone.
  expect(await ui.find({ key: 'skyggn-idle' })).toBeDefined()
  await ui.unmount()
})

// Thirty minutes of ticks: too many for a busy machine in a test's usual five seconds.
test('a hide time of 0 keeps the band up, even with no agents', { options: { hideAfterMinutes: 0 }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  const ui = await $.ui.mount(BAND)
  // With nothing to count it says its name, and keeps its open button.
  expect(await ui.find({ key: 'skyggn-band' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'skyggn' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /\d/ })).toBeUndefined()
  expect((await ui.find({ key: 'skyggn-open' }))?.props?.label).toBe('open')
  expect(await ui.find({ key: 'skyggn-idle' })).toBeUndefined()

  await spawn($, 'a1')
  await end($, 'a1', 'answer')
  await clock.advance(30 * MINUTE)
  expect(await ui.find({ key: 'skyggn-band' })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /done/ }))?.text).toBe('1 done')
  expect(await ui.find({ type: 'Text', text: 'skyggn' })).toBeUndefined()
  await ui.unmount()
})

test('the quiet and stale times are settings', { options: { quietMinutes: 1, staleMinutes: 0 }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'a1')
  const ui = await $.ui.mount(BAND)
  await clock.advance(2 * MINUTE)
  expect(await ui.find({ type: 'Text', text: /quiet/ })).toBeDefined()
  await clock.advance(20 * MINUTE)
  expect((await ui.find({ type: 'Text', text: /live/ }))?.text).toBe('1 agent live')
  await ui.unmount()
})

test('the hologram stays the same between events', async ($, on) => {
  const { clock } = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await spawn($, 'a1')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // Land just after a step of the tooltip's clock, so the next seconds stay within it.
  await clock.set(Math.ceil(clock.now() / 30_000) * 30_000 + 1000)
  // Each of its three layers: the floor, the picture and the hover layer.
  const first = await paneLayers(ui, { layered: true })
  await clock.advance(5000)
  expect(await paneLayers(ui, { layered: true })).toEqual(first)
  await ui.unmount()
})
