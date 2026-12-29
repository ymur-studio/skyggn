// Real background tasks: seen through tool.call, ended by a notification, by the end of the
// agent that owns them, or by the turn-end list.
import { expect, mock, test } from 'claude-code/testing'

import { DONE_GROUP, TASKS_DONE, readTree, taskEndings } from '../mod/hooks/scenarios'
import type { Task } from '../mod/types'
import { bandOn, command, drive, engine, keyed, laid, paneOn, spawnReal, start } from './harness'

const SECOND = 1000
const MINUTE = 60 * SECOND

const shell = ($: any, description: string) => $.tool.call({ tool: 'Bash', command: 'sleep 9', description, run_in_background: true })

const monitor = ($: any, description: string) => $.tool.call({ tool: 'Monitor', description, command: 'tail -f x', timeout_ms: 1000 })

const notice = ($: any, text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'task-notification' } })

const block = (id: string, rest: string) => `<task-notification>\n<task-id>${id}</task-id>\n${rest}\n</task-notification>`

const notify = ($: any, id: string, status: string) => notice($, block(id, `<status>${status}</status>\n<summary>x</summary>`))

// What the engine sends for each line a monitor reports, and for its own notices about that
// monitor: a task id, a summary and the line, with no status.
const eventOf = (id: string, line: string) => block(id, `<summary>Monitor event: "${id}"</summary>\n<event>${line}</event>`)

const stopHook = ($: any, background_tasks: unknown) => $.classic.Stop({ stop_hook_active: false, background_tasks })

// The tasks the mod keeps, as it last wrote them, and how often it wrote.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function kept(on: any) {
  const seen = { tasks: {} as Record<string, Task>, writes: 0 }
  on('state.set', { plugin: 'skyggn', key: 'tasks' }, (_: any, e: any, next: any) => {
    seen.writes++
    // The tasks are kept under no tag, so the value crosses as it is.
    seen.tasks = e.value
    return next(e)
  })
  return seen
}

// An ended task folds under the tasks' own finished line: opened, it is the row it was.
async function unfold(ui: any) {
  const toggle = await ui.find({ key: 'tasks-done-toggle' })
  if (toggle && String(toggle.props?.label).startsWith('▸')) await ui.press({ key: 'tasks-done-toggle' })
}

const lasted = (t: Task | undefined) => (t ? t.endedAt - t.startedAt : undefined)

test('a background shell shows in the band and the pane', async ($, on) => {
  engine(on)
  await start($)
  await shell($, 'dev-server')
  const band = await $.ui.mount(bandOn('terminal'))
  expect(await band.find({ type: 'Text', text: '1 task' })).toBeDefined()
  await band.unmount()
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ key: 'ts-dev-server' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'dev-server' })).toBeDefined()
  await ui.unmount()
})

// Ctrl+B and a time-out send a shell to the background that was never asked to go there: the
// call carries no flag, and its answer names the task all the same.
test('a shell the engine sent to the background itself is a task, by its answer alone', async ($, on) => {
  engineAnswering(on, { serve: { backgroundTaskId: 't1' }, watch: { taskId: 't2' } })
  const seen = kept(on)
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'serve' })
  // A foreground call that stayed in the foreground answers with no task, and is none.
  await $.tool.call({ tool: 'Bash', command: 'ls', description: 'list' })
  expect(Object.values(seen.tasks).map(t => [t.id, t.kind, t.label, t.status])).toEqual([['t1', 'shell', 'serve', 'running']])
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ type: 'Text', text: 'background tasks (1)' })).toBeDefined()
  expect(await ui.find({ key: 'ts-t1' })).toBeDefined()
  await ui.unmount()
  const band = await $.ui.mount(bandOn('terminal'))
  expect(await band.find({ type: 'Text', text: '1 task' })).toBeDefined()
  await band.unmount()
})

test('a foreground shell is not a task', async ($, on) => {
  engine(on)
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ type: 'Text', text: /background tasks/ })).toBeUndefined()
  await ui.unmount()
})

test('a monitor is a task', async ($, on) => {
  engine(on)
  await start($)
  await monitor($, 'watch-log')
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ type: 'Text', text: 'monitor' })).toBeDefined()
  await ui.unmount()
})

test("a monitor's event leaves it running with its stop, and nothing is written for it", { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  const seen = kept(on)
  await start($)
  await monitor($, 'watch-log')
  await notice($, eventOf('watch-log', 'ERROR deploy failed'))

  expect(seen.tasks['watch-log']?.status).toBe('running')
  // The one write is the monitor's start.
  expect(seen.writes).toBe(1)
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ key: 'ts-watch-log' })).toBeDefined()
  await ui.unmount()
  const band = await $.ui.mount(bandOn('terminal'))
  expect(await band.find({ type: 'Text', text: '1 task' })).toBeDefined()
  await band.unmount()
})

// The engine's notices about a shell that is still running, as it words them. Neither carries
// a status. What follows the block is not read: a stalled command's last output can say anything.
const STILL_RUNNING: [string, string, string][] = [
  ['waits for input', 'appears to be waiting for interactive input', 'Last output:\nReplace <status>failed</status>? (y/n)\n\nThe command is likely blocked on an interactive prompt.'],
  ['only checks in', 'is still running after 10m, with no new output for 5m', 'This is a check-in, not a completion. The command may be working quietly, or it may be hung.'],
]
for (const [what, summary, after] of STILL_RUNNING) {
  test(`a shell that ${what} is still running`, { timeoutMs: 30_000 }, async ($, on) => {
    engine(on)
    const seen = kept(on)
    await start($)
    await shell($, 'job')
    await notice($, `${block('job', `<tool-use-id>toolu_1</tool-use-id>\n<output-file>/tmp/tasks/job.output</output-file>\n<summary>Background command "job" ${summary}</summary>`)}\n${after}`)

    expect(seen.tasks.job?.status).toBe('running')
    const ui = await $.ui.mount(paneOn('terminal'))
    expect(await ui.find({ key: 'ts-job' })).toBeDefined()
    await ui.unmount()
  })
}

test('a monitor that reported lines ends when the engine says so, and its time runs until then', async ($, on) => {
  const { clock } = engine(on)
  const seen = kept(on)
  await start($)
  await monitor($, 'watch-log')
  await clock.advance(SECOND)
  await notice($, eventOf('watch-log', 'line one'))
  await clock.advance(2 * SECOND)
  await notice($, block('watch-log', '<tool-use-id>toolu_w</tool-use-id>\n<output-file>/tmp/tasks/watch-log.output</output-file>\n<status>completed</status>\n<summary>Monitor "watch-log" stream ended</summary>'))

  expect(seen.tasks['watch-log']?.status).toBe('done')
  expect(lasted(seen.tasks['watch-log'])).toBe(3 * SECOND)
  const ui = await $.ui.mount(paneOn('terminal'))
  await unfold(ui)
  expect(await ui.find({ type: 'Text', text: '✓' })).toBeDefined()
  expect(await ui.find({ key: 'ts-watch-log' })).toBeUndefined()
  await ui.unmount()
})

// The engine's own word that a monitor is over: at its deadline, or stopped. Each comes as one
// more event of that monitor, with no status, and no other notification follows.
const MONITOR_OVER = [
  '[Monitor expired after 5m with 3 events delivered. Re-arm it if you still need the watch.]',
  '[Monitor expired after 5s with no events delivered. Re-arm it if you still need the watch — and widen the filter if silence was unexpected.]',
  '[Monitor timed out — re-arm if needed.]',
  '[Monitor stopped]',
  '[Monitor stopped — too much output (40 events suppressed over 12s). Restart with a more selective source.]',
]

test('a monitor the engine says is over shows as stopped, from that moment', async ($, on) => {
  const { clock } = engine(on)
  const seen = kept(on)
  await start($)
  for (const [i, line] of MONITOR_OVER.entries()) {
    await monitor($, `watch-${i}`)
    await clock.advance(SECOND)
    await notice($, eventOf(`watch-${i}`, line))
  }
  await clock.advance(SECOND)

  const tasks = MONITOR_OVER.map((_, i) => seen.tasks[`watch-${i}`])
  expect(tasks.map(t => t?.status)).toEqual(MONITOR_OVER.map(() => 'stopped'))
  expect(tasks.map(lasted)).toEqual(MONITOR_OVER.map(() => SECOND))
  const ui = await $.ui.mount(paneOn('terminal'))
  await unfold(ui)
  expect(await ui.find({ type: 'Text', text: '■' })).toBeDefined()
  for (const i of MONITOR_OVER.keys()) expect(await ui.find({ key: `ts-watch-${i}` })).toBeUndefined()
  await ui.unmount()
})

for (const [status, mark] of [['completed', '✓'], ['failed', '✕'], ['killed', '■'], ['stopped', '■']] as const) {
  test(`a notification marks a task ${status}`, async ($, on) => {
    engine(on)
    await start($)
    await shell($, 'job')
    await notify($, 'job', status)
    const ui = await $.ui.mount(paneOn('terminal'))
    await unfold(ui)
    expect(await ui.find({ type: 'Text', text: mark })).toBeDefined()
    expect(await ui.find({ key: 'ts-job' })).toBeUndefined()
    await ui.unmount()
  })
}

test('a typed prompt that looks like a notification changes nothing', async ($, on) => {
  engine(on)
  await start($)
  await shell($, 'job')
  await $.prompt.submit({ text: '<task-notification><task-id>job</task-id><status>failed</status></task-notification>', wait: false, origin: { kind: 'composer' } })
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ key: 'ts-job' })).toBeDefined()
  await ui.unmount()
})

// The end of an agent or a workflow comes the same way, under an id that is no task's.
const AGENT_OVER = block('a1b2c3', '<tool-use-id>toolu_1</tool-use-id>\n<status>completed</status>\n<summary>Agent "Audit auth" finished</summary>\n<result>done</result>')

test('an ending that names no kept task writes nothing', async ($, on) => {
  engine(on)
  const seen = kept(on)
  await start($)
  await shell($, 'job')
  await notice($, AGENT_OVER)
  // An id that is also the name of something every object has is no kept task either.
  for (const word of ['constructor', 'toString', '__proto__']) await notify($, word, 'completed')
  // The one write is the shell's start, so the pane has only that shell to draw.
  expect(seen.writes).toBe(1)
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ key: 'ts-job' })).toBeDefined()
  await ui.unmount()

  // Beside an ending for a kept task, such an ending still changes nothing of its own.
  await notice($, [AGENT_OVER, block('constructor', '<status>completed</status>'), block('job', '<status>failed</status>')].join('\n'))
  expect(seen.writes).toBe(2)
  expect(Object.entries(seen.tasks).map(([id, t]) => [id, t.status])).toEqual([['job', 'failed']])
})

test('a prompt that ends nothing is passed on with the kept tasks unread', async ($, on) => {
  engine(on)
  let reads = 0
  on('state.get', { plugin: 'skyggn', key: 'tasks' }, (_: any, e: any, next: any) => {
    reads++
    return next(e)
  })
  await start($)
  await monitor($, 'watch-log')
  const before = reads
  // Keeping the monitor read them, so the count is a live one.
  expect(before).toBeGreaterThan(0)
  await $.prompt.submit({ text: 'hello', wait: false, origin: { kind: 'composer' } })
  // A monitor can report a line a second, and each one arrives as a prompt.
  await notice($, eventOf('watch-log', 'line one'))
  expect(reads).toBe(before)
})

test('a task gone from the turn-end list shows as ended, and a notification can correct it', async ($, on) => {
  const { clock } = engine(on)
  const seen = kept(on)
  await start($)
  await shell($, 'gone')
  await shell($, 'kept')
  await clock.advance(SECOND)
  await stopHook($, [{ id: 'kept', type: 'shell', status: 'running', description: 'kept' }])
  const ui = await $.ui.mount(paneOn('terminal'))
  await unfold(ui)
  expect(await ui.find({ type: 'Text', text: '□' })).toBeDefined()
  expect(await ui.find({ key: 'ts-gone' })).toBeUndefined()
  expect(await ui.find({ key: 'ts-kept' })).toBeDefined()
  await clock.advance(2 * SECOND)
  await notify($, 'gone', 'failed')
  expect(await ui.find({ type: 'Text', text: '✕' })).toBeDefined()
  // The correction is news, so the end is dated when it came: a failure dated back to the
  // turn's end could pass for one already seen.
  expect(lasted(seen.tasks.gone)).toBe(3 * SECOND)
  await ui.unmount()
})

test('a failure learned after a look is new, and the band names it', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await shell($, 'gone')
  await clock.advance(SECOND)
  await stopHook($, [])
  const band = await $.ui.mount(bandOn('terminal'))
  const needOf = async () => (await band.find({ key: 'skyggn-need' }))?.props?.label
  // The person looks while the task is known only to be over.
  await clock.advance(SECOND)
  await command($, 'skyggn')
  expect(await needOf()).toBeUndefined()

  await clock.advance(SECOND)
  await notify($, 'gone', 'failed')
  expect(await needOf()).toBe('✕ 1 task failed')
  await band.unmount()
})

test('a notification that says again how a task ended leaves its end where it was', async ($, on) => {
  const { clock } = engine(on)
  const seen = kept(on)
  await start($)
  await shell($, 'job')
  await clock.advance(SECOND)
  await notify($, 'job', 'failed')
  await clock.advance(2 * SECOND)
  await notify($, 'job', 'failed')
  expect(seen.tasks.job?.status).toBe('failed')
  expect(lasted(seen.tasks.job)).toBe(SECOND)
})

test('a turn end with no list leaves tasks alone', async ($, on) => {
  engine(on)
  await start($)
  await shell($, 'job')
  await stopHook($, undefined)
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ key: 'ts-job' })).toBeDefined()
  await ui.unmount()
})

test('stop on a real task calls TaskStop with its id, after asking', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await shell($, 'job')
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'ts-job' })
  expect(world.stops).toEqual([])
  await ui.press({ key: 'ty-job' })
  expect(world.stops).toEqual(['job'])
  await ui.unmount()
})

// The engine sends no notification for a task it was asked to stop: its answer is all there is.
test('a stop the engine takes ends a real task at once, as stopped', async ($, on) => {
  const { world, clock } = engine(on)
  const seen = kept(on)
  await start($)
  await shell($, 'job')
  const ui = await $.ui.mount(paneOn('terminal'))
  const band = await $.ui.mount(bandOn('terminal'))
  await clock.advance(2 * SECOND)
  await ui.press({ key: 'ts-job' })
  // Asked, and unanswered: nothing has ended.
  expect(seen.tasks.job?.status).toBe('running')
  await ui.press({ key: 'ty-job' })
  expect(world.stops).toEqual(['job'])
  expect(world.toasts).toEqual(['Stopping job'])

  expect(seen.tasks.job?.status).toBe('stopped')
  expect(lasted(seen.tasks.job)).toBe(2 * SECOND)
  await unfold(ui)
  expect(await ui.find({ type: 'Text', text: '■' })).toBeDefined()
  expect(await ui.find({ key: 'ts-job' })).toBeUndefined()
  expect(await band.find({ type: 'Text', text: '1 task' })).toBeUndefined()
  // Its time stands still from then on, and the turn's end finds nothing left to end.
  await clock.advance(5 * SECOND)
  await stopHook($, [])
  await ui.redraw()
  expect(await ui.find({ type: 'Text', text: /^2s$/ })).toBeDefined()
  expect(seen.tasks.job?.status).toBe('stopped')
  expect(lasted(seen.tasks.job)).toBe(2 * SECOND)
  await ui.unmount()
  await band.unmount()
})

test('a notification can still correct a task the pane stopped, and the correction is dated when it came', async ($, on) => {
  const { clock } = engine(on)
  const seen = kept(on)
  await start($)
  await shell($, 'job')
  const ui = await $.ui.mount(paneOn('terminal'))
  await clock.advance(SECOND)
  await ui.press({ key: 'ts-job' })
  await ui.press({ key: 'ty-job' })
  expect(seen.tasks.job?.status).toBe('stopped')

  // Word that it was killed says nothing new: it ended when the stop was taken.
  await clock.advance(2 * SECOND)
  await notify($, 'job', 'killed')
  expect(seen.tasks.job?.status).toBe('stopped')
  expect(lasted(seen.tasks.job)).toBe(SECOND)

  await clock.advance(SECOND)
  await notify($, 'job', 'failed')
  expect(seen.tasks.job?.status).toBe('failed')
  expect(lasted(seen.tasks.job)).toBe(4 * SECOND)
  expect(await ui.find({ type: 'Text', text: '✕' })).toBeDefined()
  await ui.unmount()
})

test('clear forgets ended tasks and keeps running ones', async ($, on) => {
  engine(on)
  await start($)
  await shell($, 'done-job')
  await shell($, 'live-job')
  await notify($, 'done-job', 'completed')
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'tasks-clear' })
  expect(await ui.find({ type: 'Text', text: 'done-job' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'live-job' })).toBeDefined()
  await ui.unmount()
})

// Thirty minutes of ticks: too many for a busy machine in a test's usual five seconds.
test('a running task keeps the band up, and the poller never asks for the agent list for it', { timeoutMs: 30_000 }, async ($, on) => {
  const { world, clock } = engine(on)
  await start($)
  await shell($, 'job')
  await clock.advance(30 * MINUTE)
  expect(world.listed).toBe(0)
  const band = await $.ui.mount(bandOn('terminal'))
  expect(await band.find({ key: 'skyggn-band' })).toBeDefined()
  await band.unmount()
})

test("a running task's time moves in a pane left alone, with no agent and no event", async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await shell($, 'job')
  // The pane is drawn once and left alone: only the poller can draw it again.
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ type: 'Text', text: '0s' })).toBeDefined()
  // Times are told five seconds a step.
  await clock.advance(2 * SECOND)
  expect(await ui.find({ type: 'Text', text: '0s' })).toBeDefined()
  await clock.advance(3 * SECOND)
  expect(await ui.find({ type: 'Text', text: '5s' })).toBeDefined()
  await ui.unmount()
})

test('with tasks and no agents, the band hides on time once the last task has ended', { options: { hideAfterMinutes: 0.1 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await shell($, 'job')
  await clock.advance(2 * SECOND)
  await notify($, 'job', 'completed')

  // The band is drawn once and left alone: only the poller can make it hide.
  const band = await $.ui.mount(bandOn('terminal'))
  await clock.advance(5 * SECOND)
  expect(await band.find({ key: 'skyggn-band' })).toBeDefined()
  await clock.advance(2 * SECOND)
  expect(await band.find({ key: 'skyggn-band' })).toBeUndefined()
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  await band.unmount()
})

// The shared kit names a task after its description. Here each background call is answered as
// the test says, the way the engine answers for a shell it will end with the agent that owns it.
// `listed` is the session's agent list as the test sets it, read each time the mod asks.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engineAnswering(on: any, answers: Record<string, object>, stopAnswer: object | Promise<object> = { result: {} }, listed: () => object[] = () => []) {
  const clock = mock.clock(on, { now: 1_000_000 })
  on('command.register', () => ({ value: { command: 'skyggn' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', () => ({ value: undefined }))
  on('agent.list', () => ({ value: listed() }))
  on('agent.spawn', (_: any, e: any) => ({ model: 'claude-sonnet-5-5', agentId: e.description }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('tool.call', (_: any, e: any) => (e.tool === 'TaskStop' ? stopAnswer : { result: answers[e.description] ?? {} }))
  on('prompt.submit', (_: any, e: any) => ({ text: e.text }))
  on('classic.Stop', () => ({}))
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  return { clock }
}

const ENDS_WITH_OWNER = { backgroundEndsWithFinalResponse: true }

// The end of a turn: an agent's, or the main loop's when no agent is named.
const end = ($: any, agentId: string | undefined, reason = 'answer') =>
  $.turn.complete({
    turnId: `t-${agentId}`, answer: '', durationMs: 1, isAborted: reason === 'aborted', reason,
    ...(reason === 'refusal' ? { refusal: { category: null, explanation: null } } : {}), ...(agentId === undefined ? {} : { agentId }),
  })

// Such a shell may have finished or failed on its own before its agent answered. Word of that
// goes to the agent, never through a hook, so at the agent's end it is over and no more is known.
test("a shell the engine ends with its agent's final answer shows as ended from that moment, with no word of how", async ($, on) => {
  const { clock } = engineAnswering(on, { serve: { backgroundTaskId: 't1', ...ENDS_WITH_OWNER } })
  const seen = kept(on)
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'serve', run_in_background: true, agentId: 'a' })
  const ui = await $.ui.mount(paneOn('terminal'))
  const band = await $.ui.mount(bandOn('terminal'))
  expect(await ui.find({ key: 'ts-t1' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: '1 task' })).toBeDefined()

  await clock.advance(2 * SECOND)
  await end($, 'a')
  await unfold(ui)
  expect(await ui.find({ type: 'Text', text: '□' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '■' })).toBeUndefined()
  expect(await ui.find({ key: 'ts-t1' })).toBeUndefined()
  expect(await band.find({ type: 'Text', text: '1 task' })).toBeUndefined()

  // No notification follows, and the main turn's end list has nothing left to end.
  await clock.advance(3 * SECOND)
  await stopHook($, [])
  expect(seen.tasks.t1?.status).toBe('ended')
  expect(lasted(seen.tasks.t1)).toBe(2 * SECOND)
  await ui.unmount()
  await band.unmount()
})

for (const [how, stopAnswer] of [['refuses', { deny: 'not now' }], ['answers with an error', { result: {}, isError: true, text: 'no such task' }]] as const) {
  test(`a stop the engine ${how} leaves the task running`, async ($, on) => {
    engineAnswering(on, { serve: { backgroundTaskId: 't1' } }, stopAnswer)
    const seen = kept(on)
    await start($)
    await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'serve', run_in_background: true })
    const ui = await $.ui.mount(paneOn('terminal'))
    await ui.press({ key: 'ts-t1' })
    await ui.press({ key: 'ty-t1' })
    expect(seen.tasks.t1?.status).toBe('running')
    // The one write is the shell's start.
    expect(seen.writes).toBe(1)
    expect(await ui.find({ key: 'ts-t1' })).toBeDefined()
    await ui.unmount()
  })
}

// A task stopped where no hook heard of it, as by an earlier version's pane, reads as running.
// The engine answers its stop with word that it is not running, and how it ended: its end.
for (const [status, state, mark] of [['killed', 'stopped', '■'], ['completed', 'done', '✓'], ['failed', 'failed', '✕']] as const) {
  test(`a stop the engine answers with ${status} ends the task as ${state}`, async ($, on) => {
    const toasts: string[] = []
    on('ui.toast', { text: /./ }, (_: any, e: any) => {
      toasts.push(e.text)
      return { value: undefined }
    })
    const stopAnswer = { result: 'x', isError: true, text: `<tool_use_error>Task t1 is not running (status: ${status})</tool_use_error>` }
    const { clock } = engineAnswering(on, { serve: { backgroundTaskId: 't1' } }, stopAnswer)
    const seen = kept(on)
    await start($)
    await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'serve', run_in_background: true })
    const ui = await $.ui.mount(paneOn('terminal'))
    await clock.advance(3 * SECOND)
    await ui.press({ key: 'ts-t1' })
    await ui.press({ key: 'ty-t1' })
    expect(toasts).toEqual([`serve had already ${status === 'completed' ? 'finished' : state}`])
    expect(seen.tasks.t1?.status).toBe(state)
    expect(lasted(seen.tasks.t1)).toBe(3 * SECOND)
    await unfold(ui)
    expect(await ui.find({ type: 'Text', text: mark })).toBeDefined()
    expect(await ui.find({ key: 'ts-t1' })).toBeUndefined()
    await ui.unmount()
  })
}

// Once the session's next prompt has gone, the engine lets go of a task that has ended: a stop
// is then answered with word that it knows of no such task, which says only that it is over.
test('a stop the engine answers with no such task ends the task, with no word of how', async ($, on) => {
  const toasts: string[] = []
  on('ui.toast', { text: /./ }, (_: any, e: any) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  const stopAnswer = { result: 'x', isError: true, text: '<tool_use_error>No task found with ID: t1. Running background agents: a9 (beta-works)</tool_use_error>' }
  const { clock } = engineAnswering(on, { serve: { backgroundTaskId: 't1' } }, stopAnswer)
  const seen = kept(on)
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'serve', run_in_background: true })
  const ui = await $.ui.mount(paneOn('terminal'))
  const band = await $.ui.mount(bandOn('terminal'))
  expect(await band.find({ type: 'Text', text: '1 task' })).toBeDefined()
  await clock.advance(3 * SECOND)
  await ui.press({ key: 'ts-t1' })
  await ui.press({ key: 'ty-t1' })
  expect(toasts).toEqual(['serve had already ended'])
  expect(seen.tasks.t1?.status).toBe('ended')
  await unfold(ui)
  expect(await ui.find({ type: 'Text', text: '□' })).toBeDefined()
  expect(await ui.find({ key: 'ts-t1' })).toBeUndefined()
  expect(await band.find({ type: 'Text', text: '1 task' })).toBeUndefined()
  await ui.unmount()
  await band.unmount()
})

// The engine wraps the text of a call it refuses in a tag of its own.
test('a refused stop says why without the engine\'s tag, and leaves the task running', { timeoutMs: 30_000 }, async ($, on) => {
  const toasts: string[] = []
  on('ui.toast', { text: /./ }, (_: any, e: any) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  engineAnswering(on, { serve: { backgroundTaskId: 't1' } }, { result: 'x', isError: true, text: '<tool_use_error>Task t1 could not be stopped</tool_use_error>' })
  const seen = kept(on)
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'serve', run_in_background: true })
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'ts-t1' })
  await ui.press({ key: 'ty-t1' })
  expect(toasts).toEqual(['Could not stop serve: Task t1 could not be stopped'])
  expect(seen.tasks.t1?.status).toBe('running')
  await ui.unmount()
})

test('a task that ended while its stop was on its way keeps how it ended', async ($, on) => {
  let take = () => {}
  const taken = new Promise<object>(resolve => { take = () => resolve({ result: {} }) })
  engineAnswering(on, { serve: { backgroundTaskId: 't1' } }, taken)
  const seen = kept(on)
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'serve', run_in_background: true })
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'ts-t1' })
  // The stop is asked for, and the engine has yet to answer when word of a failure comes.
  const pressed = ui.press({ key: 'ty-t1' })
  await notify($, 't1', 'failed')
  expect(seen.tasks.t1?.status).toBe('failed')
  take()
  await pressed
  expect(seen.tasks.t1?.status).toBe('failed')
  expect(await ui.find({ type: 'Text', text: '✕' })).toBeDefined()
  await ui.unmount()
})

for (const reason of ['error', 'aborted', 'refusal']) {
  test(`an agent whose run ends in ${reason} takes such a shell with it`, async ($, on) => {
    engineAnswering(on, { serve: { backgroundTaskId: 't1', ...ENDS_WITH_OWNER } })
    const seen = kept(on)
    await start($)
    await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'serve', run_in_background: true, agentId: 'a' })
    await end($, 'a', reason)
    expect(seen.tasks.t1?.status).toBe('ended')
  })
}

// At a turn's end, that is. The session's list ends the rest: see below.
test("only the owner's end ends a shell, and only one the engine said it would end", async ($, on) => {
  engineAnswering(on, {
    'ends with a': { backgroundTaskId: 't1', ...ENDS_WITH_OWNER },
    'outlives a': { backgroundTaskId: 't2' },
    'ends with b': { backgroundTaskId: 't3', ...ENDS_WITH_OWNER },
    // The engine says the same of a session that takes no more input, where no agent owns the shell.
    'no owner': { backgroundTaskId: 't4', ...ENDS_WITH_OWNER },
    'already over': { backgroundTaskId: 't5', ...ENDS_WITH_OWNER },
  })
  const seen = kept(on)
  await start($)
  const background = (description: string, agentId?: string) =>
    $.tool.call({ tool: 'Bash', command: 'sleep 9', description, run_in_background: true, ...(agentId === undefined ? {} : { agentId }) })
  await background('ends with a', 'a')
  await background('outlives a', 'a')
  await background('ends with b', 'b')
  await background('no owner')
  await background('already over', 'a')
  await notify($, 't5', 'failed')

  await end($, 'a')
  const statuses = () => Object.fromEntries(Object.values(seen.tasks).map(t => [t.id, t.status]))
  expect(statuses()).toEqual({ t1: 'ended', t2: 'running', t3: 'running', t4: 'running', t5: 'failed' })

  // The main loop's end, and the end of an agent with nothing to take with it, write nothing.
  const { writes } = seen
  await end($, undefined)
  await end($, 'c')
  await end($, 'a')
  expect(seen.writes).toBe(writes)

  await end($, 'b')
  expect(statuses()).toEqual({ t1: 'ended', t2: 'running', t3: 'ended', t4: 'running', t5: 'failed' })
})

// One agent as the session's list names it.
const listedAs = (id: string, status: string) => ({ id, status, description: id, type: 'general-purpose' })

// A background agent's shell is not one the engine ends at a final answer: the agent is held
// until the shell ends. Stopped while held, it ends no turn, the engine takes the shell down with
// it, and tells the main loop nothing. The session's list is the only word of either end.
test("a held agent that is stopped takes its own shell with it, on the list's word", { options: { hideAfterMinutes: 0.1 } }, async ($, on) => {
  const listed: object[] = []
  const { clock } = engineAnswering(on, { serve: { backgroundTaskId: 't1' } }, { result: {} }, () => listed)
  const seen = kept(on)
  await start($)
  await spawnReal($, 'a')
  await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'serve', run_in_background: true, agentId: 'a' })
  listed[0] = listedAs('a', 'waiting')
  await end($, 'a')
  const ui = await $.ui.mount(paneOn('terminal'))
  const band = await $.ui.mount(bandOn('terminal'))
  await clock.advance(3 * SECOND)
  expect(seen.tasks.t1?.status).toBe('running')
  expect(await ui.find({ key: 'ts-t1' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: '1 task' })).toBeDefined()

  listed[0] = listedAs('a', 'killed')
  await clock.advance(SECOND)
  expect(seen.tasks.t1).toMatchObject({ status: 'ended', endedAt: clock.now() })
  expect(lasted(seen.tasks.t1)).toBe(4 * SECOND)
  await unfold(ui)
  expect(await ui.find({ type: 'Text', text: '□' })).toBeDefined()
  expect(await ui.find({ key: 'ts-t1' })).toBeUndefined()
  expect(await band.find({ type: 'Text', text: '1 task' })).toBeUndefined()

  // Nothing runs any more, so the band hides on time, with no turn and no prompt in between.
  await clock.advance(5 * SECOND)
  expect(await band.find({ key: 'skyggn-band' })).toBeDefined()
  await clock.advance(2 * SECOND)
  expect(await band.find({ key: 'skyggn-band' })).toBeUndefined()
  await ui.unmount()
  await band.unmount()
})

test("a task ends with its owner once the list calls that agent ended, and not before", async ($, on) => {
  const owners = { done: 'completed', broke: 'failed', halted: 'killed', held: 'waiting', busy: 'running', resting: 'idle', fresh: 'pending' }
  const listed = Object.entries(owners).map(([id, status]) => listedAs(id, status))
  const answers: Record<string, object> = Object.fromEntries(Object.keys(owners).map(id => [`shell of ${id}`, { backgroundTaskId: `s-${id}` }]))
  answers.watch = { taskId: 'm-halted' }
  answers['over already'] = { backgroundTaskId: 's-over' }
  // A workflow's agents are never listed.
  answers['shell of unlisted'] = { backgroundTaskId: 's-unlisted' }
  answers['shell of main'] = { backgroundTaskId: 's-main' }
  const { clock } = engineAnswering(on, answers, { result: {} }, () => listed)
  const seen = kept(on)
  await start($)
  const background = (description: string, agentId?: string) =>
    $.tool.call({ tool: 'Bash', command: 'sleep 9', description, run_in_background: true, ...(agentId === undefined ? {} : { agentId }) })
  for (const id of [...Object.keys(owners), 'unlisted']) await background(`shell of ${id}`, id)
  await background('shell of main')
  await $.tool.call({ tool: 'Monitor', description: 'watch', command: 'tail -f x', timeout_ms: 1000, agentId: 'halted' })
  await background('over already', 'halted')
  await notify($, 's-over', 'failed')
  const failedAt = seen.tasks['s-over']?.endedAt

  await clock.advance(SECOND)
  const statuses = () => Object.fromEntries(Object.values(seen.tasks).map(t => [t.id, t.status]))
  expect(statuses()).toEqual({
    's-done': 'ended', 's-broke': 'ended', 's-halted': 'ended', 'm-halted': 'ended',
    's-held': 'running', 's-busy': 'running', 's-resting': 'running', 's-fresh': 'running', 's-unlisted': 'running', 's-main': 'running',
    's-over': 'failed',
  })
  expect(seen.tasks['s-halted']?.endedAt).toBe(clock.now())
  // How a task ended on its own is kept, with when.
  expect(seen.tasks['s-over']?.endedAt).toBe(failedAt)

  // Once ended, nothing more is written for them.
  const { writes } = seen
  await clock.advance(3 * SECOND)
  expect(seen.writes).toBe(writes)
})

// An agent stopped in the middle of a turn ends that turn, which ends its card. Its shell was
// not one the engine said it would end at a final answer, so the list is still asked about it.
test("the list is asked about a running task's owner when no agent runs, and no longer once the task is over", async ($, on) => {
  const listed: object[] = []
  let asked = 0
  const { clock } = engineAnswering(on, { serve: { backgroundTaskId: 't1' } }, { result: {} }, () => {
    asked++
    return listed
  })
  const seen = kept(on)
  await start($)
  await spawnReal($, 'a')
  await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'serve', run_in_background: true, agentId: 'a' })
  listed[0] = listedAs('a', 'killed')
  await end($, 'a', 'aborted')
  expect(seen.tasks.t1?.status).toBe('running')
  expect(asked).toBe(0)

  await clock.advance(SECOND)
  expect(asked).toBe(1)
  expect(seen.tasks.t1).toMatchObject({ status: 'ended', endedAt: clock.now() })
  await clock.advance(3 * SECOND)
  expect(asked).toBe(1)
})

test('real tasks stay out of a demo, and come back after it', async ($, on) => {
  engine(on)
  await start($)
  await shell($, 'real-job')
  await command($, 'skyggn-demo', 'background')
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ type: 'Text', text: 'real-job' })).toBeUndefined()
  await command($, 'skyggn-demo', 'off')
  expect(await ui.find({ type: 'Text', text: 'real-job' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /npm run dev/ })).toBeUndefined()
  await ui.unmount()
})

test('notifications are read whole, several at once, and an odd status is not a guess', () => {
  const text = '<task-notification><task-id>a</task-id><status>completed</status></task-notification>\n<task-notification><task-id>b</task-id><status>weird</status></task-notification>'
  expect(taskEndings(text)).toEqual([{ id: 'a', status: 'done' }, { id: 'b', status: 'ended' }])
  expect(taskEndings('no notification here')).toEqual([])
  // A word that is also the name of something every object has is as unknown as any other.
  expect(taskEndings(['constructor', 'toString', '__proto__'].map(word => block(word, `<status>${word}</status>`)).join('\n')).map(t => t.status)).toEqual(['ended', 'ended', 'ended'])
})

test('a task stopped by another agent reads as stopped', () => {
  expect(taskEndings(block('a', '<tool-use-id>toolu_1</tool-use-id>\n<status>stopped</status>\n<summary>Task "serve" was stopped by the lead agent</summary>'))).toEqual([{ id: 'a', status: 'stopped' }])
})

test('a notification with no status ends nothing, among others that do', () => {
  const text = [block('a', '<status>failed</status>'), eventOf('b', 'line one'), block('c', '<summary>still at it</summary>'), block('d', '<status>killed</status>')].join('\n')
  expect(taskEndings(text)).toEqual([{ id: 'a', status: 'failed' }, { id: 'd', status: 'stopped' }])
})

test('a notification that names no task is passed over, and the ones after it are still read', () => {
  // What the engine sends about an artifact's live room: a task type, and no task id.
  const room = '<task-notification>\n<task-type>artifact-watch-lifecycle</task-type>\n<summary>Left the live room of 1 artifact (the user stopped background activity)</summary>\n<event>No room was open.</event>\n</task-notification>'
  expect(taskEndings(room)).toEqual([])
  expect(taskEndings(`${room}\n${block('a', '<status>failed</status>')}`)).toEqual([{ id: 'a', status: 'failed' }])
})

test('only a notice that opens the event is the engine saying a monitor is over', () => {
  for (const line of MONITOR_OVER) expect(taskEndings(eventOf('a', line))).toEqual([{ id: 'a', status: 'stopped' }])
  // A line the watched command printed may mention the same words. The monitor is still running.
  // Only a line that opens with them is taken for the engine's: nothing tells those two apart.
  for (const line of ['deploy: [Monitor stopped]', 'ready\n[Monitor stopped]', '[Monitoring 3 hosts]', '[Monitor stoppedness: 0]', 'Monitor stopped']) {
    expect(taskEndings(eventOf('a', line)), line).toEqual([])
  }
})

// ---------- the finished fold ----------

// The task rows a drawing holds, top to bottom, and the line of its fold as the terminal lays it.
const taskRowsOf = async (ui: any): Promise<string[]> => readTree(await ui.drawn()).keys.filter(k => k.startsWith('t-')).map(k => k.slice(2))
const foldOf = async (ui: any): Promise<string | undefined> => {
  const line = keyed(await ui.drawn(), 'tasks-done-group')
  return line === undefined ? undefined : laid(line)
}

// Five tasks: one running, one failed, and three ended some other way (done, stopped, and gone
// from the turn-end list with no word of how), started in that order.
async function fiveTasks($: any, clock: any) {
  for (const id of ['live', 'bad', 'built', 'killed', 'gone']) {
    await shell($, id)
    await clock.advance(SECOND)
  }
  // The turn ends with `gone` left off the engine's list of what still runs.
  await stopHook($, ['live', 'bad', 'built', 'killed'].map(id => ({ id, type: 'shell', status: 'running', description: id })))
  await notify($, 'bad', 'failed')
  await notify($, 'built', 'completed')
  await notify($, 'killed', 'killed')
}

for (const surface of ['terminal', 'desktop'] as const) {
  test(`ended tasks fold under one line as finished agents do; running and failed ones stand, and the heading counts all [${surface}]`, async ($, on) => {
    const { clock } = engine(on)
    await start($, surface)
    await fiveTasks($, clock)
    const ui = await $.ui.mount(paneOn(surface))
    expect(laid(keyed(await ui.drawn(), 'tasks-head'))).toBe('background tasks (5)')
    expect(await taskRowsOf(ui)).toEqual(['live', 'bad'])
    expect(await foldOf(ui)).toBe('  ▸ finished (3)  clear')
    // Opened, the ended tasks are the rows they were, in the order they started, under the line.
    await ui.press({ key: 'tasks-done-toggle' })
    expect(await foldOf(ui)).toBe('  ▾ finished (3)  clear')
    expect(await taskRowsOf(ui)).toEqual(['live', 'bad', 'built', 'killed', 'gone'])
    const keys = readTree(await ui.drawn()).keys
    expect(keys.indexOf('t-bad') < keys.indexOf('tasks-done-group') && keys.indexOf('tasks-done-group') < keys.indexOf('t-built')).toBe(true)
    for (const mark of ['✓', '■', '□']) expect(await ui.find({ type: 'Text', text: mark }), mark).toBeDefined()
    // A second press shuts it. The agents' fold is another's.
    await ui.press({ key: 'tasks-done-toggle' })
    expect(await taskRowsOf(ui)).toEqual(['live', 'bad'])
    expect(await ui.find({ key: 'done-toggle' })).toBeUndefined()
    await ui.unmount()
  })
}

test('a failed task never folds: with nothing else ended, the tasks\' clear stands beside the heading', async ($, on) => {
  engine(on)
  await start($)
  await shell($, 'live')
  await shell($, 'bad')
  await notify($, 'bad', 'failed')
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await taskRowsOf(ui)).toEqual(['live', 'bad'])
  expect(await ui.find({ key: 'tasks-done-toggle' })).toBeUndefined()
  expect(await foldOf(ui)).toBeUndefined()
  expect(laid(keyed(await ui.drawn(), 'tasks-head'))).toBe('background tasks (2)  clear')
  await ui.press({ key: 'tasks-clear' })
  expect(await taskRowsOf(ui)).toEqual(['live'])
  expect(laid(keyed(await ui.drawn(), 'tasks-head'))).toBe('background tasks (1)')
  // Nothing ended: no clear at all.
  expect(await ui.find({ key: 'tasks-clear' })).toBeUndefined()
  await ui.unmount()
})

test('under each filter nothing folds, and the tasks\' clear stands beside the heading', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await fiveTasks($, clock)
  const ui = await $.ui.mount(paneOn('terminal'))
  for (const [value, rows] of [['live', ['live']], ['failed', ['bad']], ['finished', ['bad', 'built', 'killed', 'gone']]] as const) {
    await ui.select({ key: 'f-state', value })
    expect(await taskRowsOf(ui), value).toEqual(rows)
    expect(await ui.find({ key: 'tasks-done-toggle' }), value).toBeUndefined()
    expect(await foldOf(ui), value).toBeUndefined()
    expect(laid(keyed(await ui.drawn(), 'tasks-head')), value).toBe(`background tasks (${rows.length})  clear`)
  }
  // The filter lifted, the fold is back as it was left: shut.
  await ui.press({ key: 'f-reset' })
  expect(await foldOf(ui)).toBe('  ▸ finished (3)  clear')
  // Under a filter its clear forgets what the filter hides too.
  await ui.select({ key: 'f-state', value: 'live' })
  await ui.press({ key: 'tasks-clear' })
  await ui.press({ key: 'f-reset' })
  expect(await taskRowsOf(ui)).toEqual(['live'])
  await ui.unmount()
})

test('sort changes nothing of the tasks\' fold', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawnReal($, 'a1')
  await spawnReal($, 'a2')
  await fiveTasks($, clock)
  const ui = await $.ui.mount(paneOn('terminal'))
  for (const value of ['tokens', 'duration', 'name', 'started']) {
    await ui.select({ key: 'f-sort', value })
    expect(await taskRowsOf(ui), value).toEqual(['live', 'bad'])
    expect(await foldOf(ui), value).toBe('  ▸ finished (3)  clear')
  }
  await ui.unmount()
})

test('the clear beside the fold forgets every ended task; its undo line stands where the fold stood, and the undo brings the fold back', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await fiveTasks($, clock)
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'tasks-done-toggle' })
  await ui.press({ key: 'tasks-clear' })
  expect(await taskRowsOf(ui)).toEqual(['live'])
  const keys = readTree(await ui.drawn()).keys
  expect(keys.filter(k => /^(t-|undo-line$|tasks-)/.test(k))).toEqual(['tasks-head', 't-live', 'undo-line'])
  expect(laid(keyed(await ui.drawn(), 'undo-line'))).toBe('  cleared 4 · [ undo ]')
  await ui.press({ key: 'undo-clear' })
  // Back as it was: open, as it was left.
  expect(await foldOf(ui)).toBe('  ▾ finished (3)  clear')
  expect(await taskRowsOf(ui)).toEqual(['live', 'bad', 'built', 'killed', 'gone'])
  expect(await ui.find({ key: 'undo-line' })).toBeUndefined()
  await ui.unmount()
})

test('with no task left on show, the undo line of a tasks\' clear stands where their section stood', async ($, on) => {
  engine(on)
  await start($)
  await spawnReal($, 'a1')
  await shell($, 'built')
  await notify($, 'built', 'completed')
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'tasks-clear' })
  const keys = readTree(await ui.drawn()).keys
  expect(keys.includes('tasks-head')).toBe(false)
  expect(keys.indexOf('undo-line') > keys.indexOf('ao-a1') && keys.indexOf('undo-line') < keys.indexOf('foot')).toBe(true)
  await ui.unmount()
})

test('the fold\'s open state is kept under an id of its own and survives a reload', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawnReal($, 'a1')
  await $.turn.complete({ turnId: 't-a1', agentId: 'a1', answer: '', durationMs: 1, isAborted: false, reason: 'answer' })
  await fiveTasks($, clock)
  const ui = await $.ui.mount(paneOn('terminal'))
  await drive($, ui, { do: 'open', id: TASKS_DONE })
  await start($)
  expect(await foldOf(ui)).toBe('  ▾ finished (3)  clear')
  // The agents' group is not opened with it, nor does it open the tasks'.
  expect(laid(keyed(await ui.drawn(), 'done-toggle'))).toBe('▸ finished (1)')
  await drive($, ui, { do: 'open', id: DONE_GROUP })
  await drive($, ui, { do: 'open', id: TASKS_DONE })
  expect(laid(keyed(await ui.drawn(), 'done-toggle'))).toBe('▾ finished (1)')
  expect(await foldOf(ui)).toBe('  ▸ finished (3)  clear')
  await ui.unmount()
})

test('a demo\'s fold is the demo\'s own: the real one stays as it was', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await fiveTasks($, clock)
  await command($, 'skyggn-demo', 'background')
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await foldOf(ui)).toBe('  ▸ finished (1)  clear')
  await ui.press({ key: 'tasks-done-toggle' })
  expect(await taskRowsOf(ui)).toEqual(['demo-task-dev', 'demo-task-e2e', 'demo-task-logs', 'demo-task-build'])
  await command($, 'skyggn-demo', 'off')
  expect(await foldOf(ui)).toBe('  ▸ finished (3)  clear')
  await ui.unmount()
})

test('in a terminal box the shut fold takes one row: the rows it folds are not counted', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'background')
  const seat = paneOn('terminal')
  const box = (bodyRows: number) => ({ ...seat, props: { ...seat.props, bodyColumns: 78, scroll: { offset: 0, bodyRows } } })
  // Each top-level line is a row at least, and the foot is counted as two: with that many rows,
  // the look fold's line just fits.
  const roomy = await $.ui.mount(box(60))
  const rows = (((await roomy.drawn()) as { children?: unknown[] }).children ?? []).length + 1
  await roomy.unmount()
  const pane = await $.ui.mount(box(rows))
  expect(readTree(await pane.drawn()).keys.includes('look-head')).toBe(true)
  // Opened, the folded task takes a row of its own, and the look fold's line gives way.
  await pane.press({ key: 'tasks-done-toggle' })
  const open = readTree(await pane.drawn()).keys
  expect(open.includes('t-demo-task-build')).toBe(true)
  expect(open.includes('look-head')).toBe(false)
  expect(open.includes('foot')).toBe(true)
  await pane.unmount()
})

test('the band\'s open button still opens the pane on a failed task, the fold shut or open', async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await fiveTasks($, clock)
  const band = await $.ui.mount(bandOn('terminal'))
  expect((await band.find({ key: 'skyggn-need' }))?.props?.label).toBe('✕ 1 task failed')
  const ui = await $.ui.mount(paneOn('terminal'))
  // The open button itself is pressed, with the fold shut and then open: the pane opens on the failed
  // task each time.
  for (const isOpen of [false, true]) {
    if (isOpen) await ui.press({ key: 'tasks-done-toggle' })
    const before = world.opens.length
    await band.press({ key: 'skyggn-open' })
    expect(world.opens.length, String(isOpen)).toBe(before + 1)
    expect(await taskRowsOf(ui), String(isOpen)).toEqual(isOpen ? ['live', 'bad', 'built', 'killed', 'gone'] : ['live', 'bad'])
    expect(await foldOf(ui), String(isOpen)).toBe(`  ${isOpen ? '▾' : '▸'} finished (3)  clear`)
  }
  await band.unmount()
  await ui.unmount()
})

test('with a filter on, no two buttons read the same: the agents\' clear on the filter line, the tasks\' beside their heading', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawnReal($, 'a1')
  await $.turn.complete({ turnId: 't-a1', agentId: 'a1', answer: '', durationMs: 1, isAborted: false, reason: 'answer' })
  await fiveTasks($, clock)
  const ui = await $.ui.mount(paneOn('terminal'))
  // Unfiltered, each `clear` stands beside its own `finished` line.
  expect(await foldOf(ui)).toBe('  ▸ finished (3)  clear')
  for (const value of ['live', 'finished', 'failed']) {
    await ui.select({ key: 'f-state', value })
    const buttons: { key?: string; label?: string }[] = []
    const walk = (n: any) => {
      if (!n || typeof n !== 'object') return
      if (Array.isArray(n)) return n.forEach(walk)
      if (n.type === 'Button') buttons.push({ key: n.props?.key, label: n.props?.label })
      walk(n.children)
    }
    walk(await ui.drawn())
    const labels = buttons.map(b => b.label)
    expect(labels.filter((l, i) => labels.indexOf(l) !== i), value).toEqual([])
    expect(laid(keyed(await ui.drawn(), 'tasks-head')), value).toMatch(/  clear$/)
  }
  await ui.unmount()
})
