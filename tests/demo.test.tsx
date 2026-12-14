// The demo's promises: labeled, no model calls, no mixing, nothing left behind.
import { expect, test } from 'claude-code/testing'

import { cells } from '../mod/hooks/register'
import { CASES, SCENARIOS, STEPS } from '../mod/hooks/scenarios'
import type { Card, Run, Task } from '../mod/types'
import { bandOn, command, engine, keyed, laid, paneOn, spawnReal, stable, start, stepReal } from './harness'

const MINUTE = 60 * 1000
// The dock's width: the narrowest pane a terminal docks.
const DOCK = 39

test('/skyggn-demo fills the pane and makes no outside call', { timeoutMs: 30_000 }, async ($, on) => {
  const { world } = engine(on)
  await start($)
  const answer = await command($, 'skyggn-demo')
  expect(answer.text).toMatch(/DEMO on: mixed/)
  expect(answer.context).toBeUndefined()
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ key: 'ao-demo-plan' })).toBeDefined()
  expect(world.spawns + world.steps).toBe(0)
  expect(world.tools).toEqual([])
  await ui.unmount()
})

test('an unknown scenario changes nothing and lists the menu\'s cases', async ($, on) => {
  engine(on)
  await start($)
  const answer = await command($, 'skyggn-demo', 'nonsense')
  expect(answer.text).toBe('No /skyggn-demo nonsense. Try: /skyggn-demo, mixed, failed, quiet, nested, workflow, background, help or off. /skyggn help lists the commands.')
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ type: 'Text', text: /DEMO/ })).toBeUndefined()
  await ui.unmount()
})

test('real agents stay out of the demo, and are owned up to', async ($, on) => {
  engine(on)
  await start($)
  await spawnReal($, 'real-one')
  await stepReal($, 'real-one')
  await command($, 'skyggn-demo', 'nested')

  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ key: 'ao-real-one' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /1 real agent running, hidden/ })).toBeDefined()
  await ui.unmount()

  const band = await $.ui.mount(bandOn('terminal'))
  expect(await band.find({ type: 'Text', text: /^2 agents live$/ })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /^1 real hidden$/ })).toBeDefined()
  await band.unmount()
})

test('only the real agents still running are counted as hidden', async ($, on) => {
  engine(on)
  await start($)
  const end = (agentId: string, reason: 'answer' | 'error') => $.turn.complete({ turnId: 't', agentId, answer: '', durationMs: 1, isAborted: false, reason })
  for (const id of ['real-done', 'real-failed']) await spawnReal($, id)
  await end('real-done', 'answer')
  await end('real-failed', 'error')
  await command($, 'skyggn-demo', 'nested')
  // Two real agents, both over: nothing real is hidden, and the band says nothing of it.
  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await band.find({ type: 'Text', text: /real hidden/ })).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: /hidden while the demo is on/ })).toBeUndefined()

  await spawnReal($, 'real-live')
  await band.redraw()
  await pane.redraw()
  expect((await band.find({ type: 'Text', text: /real hidden/ }))?.text).toBe('1 real hidden')
  expect((await pane.find({ type: 'Text', text: /hidden while the demo is on/ }))?.text).toBe('1 real agent running, hidden while the demo is on')
  await band.unmount()
  await pane.unmount()
})

test('demo agents never reach real counts, and real work carries on beneath', async ($, on) => {
  engine(on)
  await start($)
  await spawnReal($, 'real-one')
  await command($, 'skyggn-demo', 'mixed')
  // Real events land while the demo is up.
  await stepReal($, 'real-one')
  await command($, 'skyggn-demo', 'off')

  const band = await $.ui.mount(bandOn('terminal'))
  expect(await band.find({ type: 'Text', text: /^1 agent live$/ })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /^110 tok$/ })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /DEMO/ })).toBeUndefined()
  await band.unmount()

  const ui = await $.ui.mount(paneOn('terminal'))
  expect(JSON.stringify(await ui.drawn())).not.toContain('ao-demo-')
  await ui.unmount()
})

// What the engine answers a workflow's launch, and a shell it will end along with its agent.
// The shared kit answers both with less: no run is then kept at a launch, and no shell ends
// with its agent.
const LAUNCH = { result: { status: 'async_launched', runId: 'wf_real', taskId: 'task-wf', workflowName: 'real-run' } }
const OWNED = { result: { backgroundTaskId: 'owned', backgroundEndsWithFinalResponse: true } }

// The mod's writes under one of its keys, seen from beneath it: the value it last took, and
// what was landing at each write.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function writes<T>(on: any, key: 'cards' | 'runs' | 'tasks' | 'demo', landing: () => string) {
  const seen = { value: {} as T, at: [] as string[] }
  on('state.set', { plugin: 'skyggn', key }, (_: any, e: any, next: any) => {
    // A tagged value crosses as { shape, value }. The tasks carry no tag, and cross as they are.
    seen.value = key === 'tasks' ? e.value : e.value.value
    seen.at.push(landing())
    return next(e)
  })
  return seen
}

test('every kind of real event leaves the demo alone, and is kept beneath it', async ($, on) => {
  on('tool.call', { tool: 'Workflow' }, () => LAUNCH)
  on('tool.call', { tool: 'Bash', description: 'owned' }, () => OWNED)
  engine(on)
  let landing = 'before the demo'
  const cards = writes<Record<string, Card>>(on, 'cards', () => landing)
  const runs = writes<Record<string, Run>>(on, 'runs', () => landing)
  const tasks = writes<Record<string, Task>>(on, 'tasks', () => landing)
  const demo = writes<unknown>(on, 'demo', () => landing)
  const shell = (description: string, agentId?: string) =>
    $.tool.call({ tool: 'Bash', command: 'npm run dev', description, run_in_background: true, ...(agentId === undefined ? {} : { agentId }) })
  const end = (agentId: string, reason: 'answer' | 'error') => $.turn.complete({ turnId: 't', agentId, answer: '', durationMs: 1, isAborted: false, reason })

  await start($)
  await shell('before')
  landing = 'the demo'
  await command($, 'skyggn-demo', 'background')
  const ui = await $.ui.mount(paneOn('terminal'))
  const before = JSON.stringify(stable(await ui.drawn()))

  const events: [string, () => Promise<unknown>][] = [
    ['a spawn', () => spawnReal($, 'born')],
    ['a step', () => stepReal($, 'born')],
    ['a tool call', () => $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'born' })],
    ["a workflow's launch", () => $.tool.call({ tool: 'Workflow', tool_use_id: 'tu-wf', name: 'real-run', script: 'x' })],
    ["a workflow agent's spawn", () => $.agent.spawn({
      prompt: 'go', description: 'worker', subagentType: 'general-purpose', tool_use_id: 'tu-wf', workflow: { runId: 'wf_real', agentIndex: 1 },
      provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false,
    })],
    ['a background shell', () => shell('during')],
    ["an agent's own shell", () => shell('owned', 'born')],
    ['a notification', () => $.prompt.submit({ text: '<task-notification>\n<task-id>before</task-id>\n<status>failed</status>\n</task-notification>', wait: false, origin: { kind: 'task-notification' } })],
    ['a turn-end list', () => $.classic.Stop({ stop_hook_active: false, background_tasks: [{ id: 'owned', type: 'shell', status: 'running', description: 'owned' }] })],
    ["an agent's end", () => end('born', 'answer')],
    ["a failed agent's end", () => end('worker', 'error')],
  ]
  for (const [what, land] of events) {
    landing = what
    await land()
  }

  // The demo took its one write as it loaded, and with no real agent left running it draws as it did.
  expect(demo.at).toEqual(['the demo'])
  expect(JSON.stringify(stable(await ui.drawn()))).toBe(before)
  // Beneath it, each event is kept where it belongs.
  expect(cards.value.born).toMatchObject({ spawned: true, status: 'done', steps: 1, input: 100, tools: 2, busy: 0 })
  expect(cards.value.worker).toMatchObject({ spawned: true, status: 'failed', runId: 'wf_real' })
  expect(runs.value.wf_real).toMatchObject({ name: 'real-run', taskId: 'task-wf' })
  expect(Object.fromEntries(Object.values(tasks.value).map(t => [t.id, t.status]))).toEqual({ before: 'failed', during: 'ended', owned: 'ended' })
  await ui.unmount()
})

test('the poller leaves demo cards alone', { timeoutMs: 30_000 }, async ($, on) => {
  const { world, clock } = engine(on)
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(paneOn('desktop'))
  const before = JSON.stringify(stable(await ui.drawn()))

  await clock.advance(30 * MINUTE)
  // Past the stale and quiet limits: nothing moved, and the session's list was never asked.
  expect(world.listed).toBe(0)
  expect(JSON.stringify(stable(await ui.drawn()))).toBe(before)
  await ui.unmount()
})

// Twenty minutes of ticks, each one a draw of the pane: too many for a busy machine in a test's usual five seconds.
test('the poller leaves demo cards alone while it works on real ones', { timeoutMs: 30_000 }, async ($, on) => {
  const { world, clock } = engine(on)
  await start($)
  await spawnReal($, 'real-one')
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(paneOn('terminal'))
  // The one line about real agents is meant to change. Everything else must not.
  const demoRows = async () => {
    const tree = stable(await ui.drawn()) as { children: unknown[] }
    return JSON.stringify(tree.children.filter(c => !/real agents? running, hidden/.test(JSON.stringify(c))))
  }
  const before = await demoRows()

  await clock.advance(20 * MINUTE)
  expect(world.listed > 0).toBe(true)
  expect(await demoRows()).toBe(before)
  await command($, 'skyggn-demo', 'off')
  // The real agent went stale as it should have, untouched by the demo.
  expect(await ui.find({ key: 'done-toggle' })).toBeDefined()
  await ui.unmount()
})

test('stop on a demo agent never calls TaskStop, and says what it would have done', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await command($, 'skyggn-demo', 'nested')
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'ao-demo-plan' })
  await ui.press({ key: 'as-demo-plan' })
  await ui.press({ key: 'ay-demo-plan' })
  expect(world.tools).toEqual([])
  // The toast says the call in full. The pane's line says the point first, then what was pressed.
  expect(world.toasts).toEqual(['DEMO: nothing was sent. Would have called TaskStop with task_id demo-plan'])
  expect(await ui.find({ type: 'Text', text: 'DEMO · nothing sent · stop demo-plan' })).toBeDefined()
  await ui.unmount()
})

test('the demo\'s own lines say the point first, and what was pressed gives way to the dock', async ($, on) => {
  const { world } = engine(on)
  await start($)
  const seat = paneOn('terminal')
  const ui = await $.ui.mount({ ...seat, props: { ...seat.props, bodyColumns: DOCK } })
  const lines = async () => (await ui.findAll({ type: 'Text', text: /^DEMO · nothing sent/ })).map((t: { text: string }) => t.text)

  await command($, 'skyggn-demo', 'nested')
  for (const key of ['ao-demo-plan', 'av-demo-plan', 'am-demo-plan']) await ui.press({ key })
  await ui.input({ key: 'ai-demo-plan', text: 'wrap up' })
  for (const key of ['as-demo-plan', 'ay-demo-plan']) await ui.press({ key })
  // An agent is said by its id, whole: the dock itself cuts the one line that is wider than it.
  expect(await lines()).toEqual(['DEMO · nothing sent · transcript demo-plan', 'DEMO · nothing sent · message demo-plan', 'DEMO · nothing sent · stop demo-plan'])
  expect((await lines()).map(cells)).toEqual([42, DOCK, 36])
  for (const line of await ui.findAll({ type: 'Text', text: /^DEMO · nothing sent/ })) expect(line.props?.wrap).toBe('truncate-end')
  // What was typed is in the toast alone.
  expect(world.toasts[1]).toBe('DEMO: nothing was sent. Would have called session.send to demo-plan: wrap up')

  // A workflow is said by its name and a task by its label, each cut to what the dock has left.
  await command($, 'skyggn-demo', 'workflow')
  // In the terminal the workflow's stop all stands under its row once opened.
  for (const key of ['ro-demo-run-audit', 'rs-demo-run-audit', 'ry-demo-run-audit']) await ui.press({ key })
  expect(await lines()).toEqual(['DEMO · nothing sent · stop all nightly…'])
  await command($, 'skyggn-demo', 'background')
  for (const key of ['ts-demo-task-dev', 'ty-demo-task-dev', 'ts-demo-task-logs', 'ty-demo-task-logs']) await ui.press({ key })
  expect(await lines()).toEqual(['DEMO · nothing sent · stop npm run dev', 'DEMO · nothing sent · stop Watch the d…'])
  expect((await lines()).map(cells)).toEqual([38, DOCK])
  expect(world.toasts.slice(-3)).toEqual([
    'DEMO: nothing was sent. Would have called TaskStop with task_id demo-task-audit',
    'DEMO: nothing was sent. Would have called TaskStop with task_id demo-task-dev',
    'DEMO: nothing was sent. Would have called TaskStop with task_id demo-task-logs',
  ])
  expect([world.tools, world.stops, world.sent, world.views]).toEqual([[], [], [], []])
  await ui.unmount()
})

test('a demo task that is stopped shows as stopped, and loses its stop', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await command($, 'skyggn-demo', 'background')
  const ui = await $.ui.mount(paneOn('terminal'))
  const marks = async () => (keyed(await ui.drawn(), 't-demo-task-dev') as { children?: unknown[] } | undefined)?.children?.slice(0, 1).map(laid)
  expect(await marks()).toEqual(['●'])
  await ui.press({ key: 'ts-demo-task-dev' })
  await ui.press({ key: 'ty-demo-task-dev' })
  // Stopped, it folds under the tasks' finished line: opened, it is its row, marked stopped.
  await ui.press({ key: 'tasks-done-toggle' })
  expect(await marks()).toEqual(['■'])
  expect(await ui.find({ key: 'ts-demo-task-dev' })).toBeUndefined()
  // The other running task is as it was.
  expect(await ui.find({ key: 'ts-demo-task-logs' })).toBeDefined()
  expect(world.tools).toEqual([])
  await ui.unmount()
})

test('stop all on a demo workflow never calls TaskStop', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await command($, 'skyggn-demo', 'workflow')
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'ro-demo-run-audit' })
  await ui.press({ key: 'rs-demo-run-audit' })
  await ui.press({ key: 'ry-demo-run-audit' })
  expect(world.tools).toEqual([])
  await ui.unmount()
})

test('message on a demo agent never calls session.send', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await command($, 'skyggn-demo', 'nested')
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'ao-demo-plan' })
  await ui.press({ key: 'am-demo-plan' })
  await ui.input({ key: 'ai-demo-plan', text: 'hello' })
  expect(world.sent).toEqual([])
  expect(await ui.find({ type: 'Text', text: 'DEMO · nothing sent · message demo-plan' })).toBeDefined()
  expect(world.toasts).toEqual(['DEMO: nothing was sent. Would have called session.send to demo-plan: hello'])
  await ui.unmount()
})

test('a real stop still works once a demo has come and gone', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawnReal($, 'real-one')
  await command($, 'skyggn-demo', 'mixed')
  await command($, 'skyggn-demo', 'off')
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'ao-real-one' })
  await ui.press({ key: 'as-real-one' })
  await ui.press({ key: 'ay-real-one' })
  expect(world.stops).toEqual(['real-one'])
  await ui.unmount()
})

test('clearing during a demo leaves real agents alone', async ($, on) => {
  engine(on)
  await start($)
  await spawnReal($, 'real-done')
  await $.turn.complete({ turnId: 't', agentId: 'real-done', answer: '', durationMs: 1, isAborted: false, reason: 'answer' })
  await command($, 'skyggn-demo', 'failed')
  const answer = await command($, 'skyggn-clear')
  expect(answer.text).toMatch(/DEMO/)
  await command($, 'skyggn-demo', 'off')
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ key: 'done-toggle' })).toBeDefined()
  await ui.unmount()
})

test('filters set in a demo stay in the demo', async ($, on) => {
  engine(on)
  await start($)
  await spawnReal($, 'real-one')
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.select({ key: 'f-state', value: 'failed' })
  await ui.press({ key: 'ao-demo-tests' })
  await command($, 'skyggn-demo', 'off')
  expect(await ui.find({ key: 'ao-real-one' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^\d+ of \d+$/ })).toBeUndefined()
  expect(JSON.stringify(await ui.drawn())).not.toContain('ao-demo-')
  await ui.unmount()
})

test('loading a demo starts it fresh', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'nested')
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'ao-demo-plan' })
  await ui.press({ key: 'as-demo-plan' })
  await ui.press({ key: 'ay-demo-plan' })
  expect(await ui.find({ type: 'Text', text: /nothing sent/ })).toBeDefined()
  await command($, 'skyggn-demo', 'nested')
  expect(await ui.find({ type: 'Text', text: /nothing sent/ })).toBeUndefined()
  expect(await ui.find({ key: 'ad-demo-plan' })).toBeUndefined()
  await ui.unmount()
})

// ---------- the menu: six cases under their own words, and fixtures kept out of it ----------

const FIXTURES = SCENARIOS.filter(s => !s.menu)
const MENU = [
  { value: 'off' }, { value: 'mixed', label: 'everything' }, { value: 'failed', label: 'a failure' }, { value: 'quiet', label: 'a quiet agent' },
  { value: 'nested', label: 'nested agents' }, { value: 'workflow', label: 'a workflow' }, { value: 'background', label: 'background tasks' },
]
const menuOf = async (ui: any) => (await ui.find({ key: 'demo-pick' }))?.props as { value: string; options: { value: string; label?: string }[] }

test('the demo menu lists off and six cases, each under words that say what it shows', async ($, on) => {
  engine(on)
  await start($)
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await menuOf(ui)).toMatchObject({ value: 'off', options: MENU })
  expect(laid(keyed(await ui.drawn(), 'demo-tools'))).toBe('demo: off ▾')
  // Every case is one pick away, and the menu then reads its words, not its id.
  for (const scenario of CASES) {
    await ui.select({ key: 'demo-pick', value: scenario.id })
    expect(await menuOf(ui), scenario.id).toMatchObject({ value: scenario.id, options: MENU })
    expect(laid(keyed(await ui.drawn(), 'demo-tools')), scenario.id).toBe(`demo: ${scenario.menu} ▾  [ next demo ]`)
    expect(await ui.find({ type: 'Text', text: 'DEMO · fake agents' }), scenario.id).toBeDefined()
  }
  expect(CASES.map(s => s.id)).toEqual(MENU.slice(1).map(option => option.value))
  await ui.unmount()
})

test('a scenario without a menu label is a fixture: it loads by command and by a step, and is listed only while it is on', async ($, on) => {
  engine(on)
  await start($)
  const ui = await $.ui.mount(paneOn('terminal'))
  // The five docs/guide.md names only by their count, as the fixtures the tests use: the menu's six cases are every other scenario.
  expect(FIXTURES.map(s => s.id).sort()).toEqual(['crowd', 'finished', 'releases', 'silent', 'sorting'])
  for (const fixture of FIXTURES) {
    const answer = await command($, 'skyggn-demo', fixture.id)
    expect(answer.text, fixture.id).toMatch(new RegExp(`^DEMO on: ${fixture.id}\\.`))
    expect(await ui.find({ type: 'Text', text: 'DEMO · fake agents' }), fixture.id).toBeDefined()
    // That draw's options gain the fixture, by its id, so the menu's value names a listed option.
    expect(await menuOf(ui), fixture.id).toMatchObject({ value: fixture.id, options: [...MENU, { value: fixture.id }] })
    expect(laid(keyed(await ui.drawn(), 'demo-tools')), fixture.id).toBe(`demo: ${fixture.id} ▾  [ next demo ]`)
  }
  // Off, or on a case, the menu is the seven again.
  await ui.select({ key: 'demo-pick', value: 'nested' })
  expect((await menuOf(ui)).options).toEqual(MENU)
  await command($, 'skyggn-demo', 'off')
  expect(await menuOf(ui)).toMatchObject({ value: 'off', options: MENU })
  // The steps still reach every fixture.
  const loaded = new Set(STEPS.flatMap(step => step.run).flatMap(act => (act.do === 'demo' ? [act.scenario] : [])))
  for (const fixture of FIXTURES) expect(loaded.has(fixture.id), fixture.id).toBe(true)
  await ui.unmount()
})

test('next demo visits every case and comes back round, and never lands on a fixture', { timeoutMs: 30_000 }, async ($, on) => {
  const { world } = engine(on)
  await start($)
  await command($, 'skyggn-demo', CASES[0]!.id)
  const ui = await $.ui.mount(paneOn('terminal'))
  for (const s of [...CASES.slice(1), CASES[0]!, CASES[1]!]) {
    await ui.press({ key: 'demo-next' })
    // The menu names the case. The banner stays the one short row, whatever the case.
    expect((await menuOf(ui)).value, s.id).toBe(s.id)
    expect(await ui.find({ type: 'Text', text: 'DEMO · fake agents' }), s.id).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^Shows:/ }), s.id).toBeUndefined()
  }
  // From a fixture, next demo is the first case, and the round from there holds no fixture.
  for (const fixture of FIXTURES) {
    await command($, 'skyggn-demo', fixture.id)
    const visited: string[] = []
    for (let i = 0; i < CASES.length + 1; i++) {
      await ui.press({ key: 'demo-next' })
      visited.push((await menuOf(ui)).value)
    }
    expect(visited, fixture.id).toEqual([...CASES.map(s => s.id), CASES[0]!.id])
  }
  expect(world.tools).toEqual([])
  await ui.unmount()
})

test('the picker sits in a real pane without touching it', async ($, on) => {
  engine(on)
  await start($)
  await spawnReal($, 'real-one')
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ key: 'demo-pick' })).toBeDefined()
  expect(await ui.find({ key: 'demo-next' })).toBeUndefined()
  await ui.select({ key: 'demo-pick', value: 'nested' })
  expect(await ui.find({ key: 'ao-real-one' })).toBeUndefined()
  await ui.select({ key: 'demo-pick', value: 'off' })
  expect(await ui.find({ key: 'ao-real-one' })).toBeDefined()
  await ui.unmount()
})

test('the message box takes the keyboard when it opens, and only then', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawnReal($, 'real-one')
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'ao-real-one' })
  await ui.press({ key: 'am-real-one' })
  expect(world.opens).toHaveLength(1)
  expect(world.opens[0]).toMatchObject({ id: 'skyggn', focus: true })
  // Cancel closes it, and pulls no focus.
  await ui.press({ key: 'am-real-one' })
  expect(world.opens).toHaveLength(1)
  await ui.unmount()
})
