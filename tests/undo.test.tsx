// The band's clear, and the undo of a clear made by a press: what it keeps and for how long, what
// it puts back and over what, and that a demo's and the real state's never cross.
import { expect, mock, test } from 'claude-code/testing'

import { bandCells, cells, clearsInBand, lookOf, undoCount, undoOpen } from '../mod/hooks/register'
import type { Band } from '../mod/hooks/register'
import { demoCards, readTree, scenarioById } from '../mod/hooks/scenarios'
import type { Card, Run, Task, Undo, View } from '../mod/types'
import { bandOn, keyed, laid, paneOn } from './harness'

const SECOND = 1000
const MINUTE = 60 * SECOND
const NOW = 1_000_000
const QUIET = 3 * MINUTE

// ---------- as data ----------

const BASE = demoCards(scenarioById('nested')!, NOW, QUIET)['demo-plan']!
const card = (id: string, patch: Partial<Card> = {}): Card =>
  ({ ...BASE, id, label: id, parentId: '', runId: '', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, ...patch })
const doneAt = (id: string, patch: Partial<Card> = {}) => card(id, { status: 'done', endedAt: NOW - MINUTE, lastSeenAt: NOW - MINUTE, ...patch })
const task = (id: string, status: Task['status']): Task => ({ id, kind: 'shell', label: id, status, startedAt: NOW - 5 * MINUTE, endedAt: status === 'running' ? 0 : NOW - MINUTE })
const viewOf = (list: Card[], more: { runs?: Run[]; tasks?: Task[] } = {}): View => ({
  cards: Object.fromEntries(list.map(c => [c.id, c])), runs: Object.fromEntries((more.runs ?? []).map(r => [r.id, r])),
  tasks: Object.fromEntries((more.tasks ?? []).map(t => [t.id, t])),
  open: [], deep: [], stateFilter: 'all', modelFilter: 'all', sortBy: 'started', confirming: '', composing: '', seenAt: 0,
})
const AT = { now: NOW, quietMs: QUIET, isDemo: false, realHidden: 0, look: lookOf('grid') }

// The row a band's data draws: the need when there is one, the open button, its clear last, each
// press in its brackets as the terminal draws it.
const drawn = (b: Band): string =>
  `${[...b.lead.map(c => c.text), ...b.cells.map(c => `· ${c.text}`)].join(' ')}  ${b.need ? `[ ${b.need.text} ]  ` : ''}[ open ]${b.clear ? `  [ ${b.clear.text} ]` : ''}`

test('the band offers its clear for an agent a clear would forget, or a task that has ended', () => {
  expect(clearsInBand(viewOf([]))).toBe(false)
  expect(clearsInBand(viewOf([card('live')]))).toBe(false)
  expect(clearsInBand(viewOf([card('live'), doneAt('tidy')]))).toBe(true)
  expect(clearsInBand(viewOf([doneAt('broke', { status: 'failed' })]))).toBe(true)
  expect(clearsInBand(viewOf([doneAt('gone', { status: 'stopped' })]))).toBe(true)
  // A workflow still at work keeps its agents, by an agent of it running or by its own word.
  expect(clearsInBand(viewOf([card('w1', { runId: 'wf' }), doneAt('w2', { runId: 'wf' })]))).toBe(false)
  expect(clearsInBand(viewOf([doneAt('w2', { runId: 'wf' })], { runs: [{ id: 'wf', name: 'nightly', startedAt: NOW, live: true }] }))).toBe(false)
  expect(clearsInBand(viewOf([doneAt('w2', { runId: 'wf' })], { runs: [{ id: 'wf', name: 'nightly', startedAt: NOW, endedAt: NOW, ended: 'done' }] }))).toBe(true)
  // An agent no spawn vouched for has no row, so it is nothing to offer a clear for.
  expect(clearsInBand(viewOf([doneAt('fork', { spawned: false })]))).toBe(false)
  expect(clearsInBand(viewOf([], { tasks: [task('dev', 'running')] }))).toBe(false)
  for (const status of ['done', 'failed', 'stopped', 'ended'] as const) expect(clearsInBand(viewOf([], { tasks: [task('job', status)] })), status).toBe(true)
})

test('the band\'s clear is dim, its undo is not, and with nothing to clear there is neither but the undo', () => {
  const v = viewOf([card('live'), doneAt('tidy')])
  expect(bandCells(v, AT, 100).clear).toEqual({ text: 'clear', isDim: true })
  expect(bandCells(v, { ...AT, isUndo: true }, 100).clear).toEqual({ text: 'undo', isDim: false })
  expect(bandCells(viewOf([card('live')]), AT, 100).clear).toBeUndefined()
  // Left with nothing, the band says its name, its open button and the undo.
  expect(drawn(bandCells(viewOf([]), { ...AT, isUndo: true }, 100))).toBe('◈ skyggn  [ open ]  [ undo ]')
})

test('too narrow, the clear is the first to give way, and its undo too, before any other cell', () => {
  const v = viewOf([card('live', { input: 2000 }), doneAt('tidy')], { tasks: [task('dev', 'running')] })
  for (const isUndo of [false, true]) {
    const word = `[ ${isUndo ? 'undo' : 'clear'} ]`
    const whole = drawn(bandCells(v, { ...AT, isUndo }, Infinity))
    expect(whole).toBe(`◈ 1 agent live · 1 done · 1 task · 2.0k tok  [ open ]  ${word}`)
    expect(drawn(bandCells(v, { ...AT, isUndo }, cells(whole)))).toBe(whole)
    // One cell short, the clear goes and nothing else does.
    for (let room = cells(whole) - 1; room >= cells(whole) - 2 - word.length; room--) {
      expect(drawn(bandCells(v, { ...AT, isUndo }, room)), `${room}`).toBe('◈ 1 agent live · 1 done · 1 task · 2.0k tok  [ open ]')
    }
    expect(drawn(bandCells(v, { ...AT, isUndo }, cells(whole) - 3 - word.length))).toBe('◈ 1 agent live · 1 done · 1 task  [ open ]')
    // At its narrowest the row keeps its live count and its open button, and no clear.
    expect(drawn(bandCells(v, { ...AT, isUndo }, 10))).toBe('◈ 1 agent live  [ open ]')
  }
})

test('an undo is open for 30 seconds on the session\'s clock, and only over what it was made in', () => {
  const real: Undo = { at: NOW, cards: {}, runs: {}, tasks: {}, reports: {}, notes: {}, workflowNames: {} }
  const off = { scenario: '', frozenAt: 0 }
  expect(undoOpen(real, NOW, off)).toBe(true)
  expect(undoOpen(real, NOW + 30 * SECOND - 1, off)).toBe(true)
  expect(undoOpen(real, NOW + 30 * SECOND, off)).toBe(false)
  expect(undoOpen({ ...real, at: 0 }, NOW, off)).toBe(false)
  // A real clear's undo is not offered over a demo, nor a demo's over the real state or another demo.
  expect(undoOpen(real, NOW, { scenario: 'failed', frozenAt: NOW })).toBe(false)
  const fake: Undo = { ...real, demo: { scenario: 'failed', frozenAt: NOW - MINUTE } }
  expect(undoOpen(fake, NOW, { scenario: 'failed', frozenAt: NOW - MINUTE })).toBe(true)
  expect(undoOpen(fake, NOW, off)).toBe(false)
  expect(undoOpen(fake, NOW, { scenario: 'failed', frozenAt: NOW })).toBe(false)
  expect(undoOpen(fake, NOW, { scenario: 'mixed', frozenAt: NOW - MINUTE })).toBe(false)
  // Its count is of the agents that had rows, and of tasks.
  expect(undoCount({ ...real, cards: { a: doneAt('a'), fork: doneAt('fork', { spawned: false }) }, tasks: { t: task('t', 'done') } })).toBe(2)
})

// ---------- in the kit ----------

type World = { tools: string[]; sent: string[]; toasts: string[]; undo: Undo[]; names: Record<string, string> }

// Stands in for the engine. A launched workflow answers with its task and run ids, as the real
// one does. Every write of the undo is kept as it lands.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any) {
  const world: World = { tools: [], sent: [], toasts: [], undo: [], names: {} }
  const clock = mock.clock(on, { now: 10_000_000 })
  on('command.register', () => ({ value: { command: 'skyggn' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.list', () => ({ value: [] }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('tool.call', (_: any, e: any) => {
    world.tools.push(e.tool)
    if (e.tool === 'Workflow') return { result: { status: 'async_launched', taskId: 'task9', runId: 'wf_real', workflowName: 'nightly-audit' } }
    if (e.tool === 'Bash' && e.run_in_background) return { result: { stdout: '', backgroundTaskId: e.description } }
    return { result: {} }
  })
  on('prompt.submit', (_: any, e: any) => ({ text: e.text }))
  on('classic.Stop', () => ({}))
  on('session.send', (_: any, e: any) => {
    world.sent.push(e.text)
    return { isDelivered: true }
  })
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
  // Kept under no tag, so the value crosses as it is.
  on('state.set', { plugin: 'skyggn', key: 'undo' }, (_: any, e: any, next: any) => {
    world.undo.push(e.value)
    return next(e)
  })
  on('state.set', { plugin: 'skyggn', key: 'workflowNames' }, (_: any, e: any, next: any) => {
    world.names = e.value
    return next(e)
  })
  return { clock, world }
}

const start = ($: any) => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
const command = ($: any, name: string, args = '') => $.command.run({ command: name, args })
const spawn = ($: any, description: string, extra: object = {}) =>
  $.agent.spawn({
    prompt: `do ${description}`, description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...extra,
  })
const end = ($: any, agentId: string, answer = '') =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer, durationMs: 1, isAborted: false, reason: 'answer' })
const shell = ($: any, description: string) => $.tool.call({ tool: 'Bash', command: 'sleep 9', description, run_in_background: true })
const notify = ($: any, id: string, status: string) =>
  $.prompt.submit({ text: `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n<summary>x</summary>\n</task-notification>`, wait: false, origin: { kind: 'task-notification' } })

const keysOf = async (ui: any): Promise<string[]> => readTree(await ui.drawn()).keys
const rowsOf = async (ui: any): Promise<string[]> => (await keysOf(ui)).filter(k => /^(ao|ro|t)-/.test(k))
const bandRow = async (band: any): Promise<string | undefined> => {
  const row = keyed(await band.drawn(), 'skyggn-band')
  return row ? laid(row) : undefined
}
const lineOf = async (ui: any): Promise<string | undefined> => {
  const line = keyed(await ui.drawn(), 'undo-line')
  return line ? laid(line) : undefined
}

test('the band\'s clear forgets every finished agent and ended task, and its undo puts them back', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'live')
  await spawn($, 'tidy')
  await end($, 'tidy', 'all tidy')
  await shell($, 'job')
  await shell($, 'dev')
  await notify($, 'job', 'completed')
  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await bandRow(band)).toBe('◈ 1 agent live · 1 done · 1 task [ open ]  [ clear ]')
  expect((await band.find({ key: 'skyggn-clear' }))?.props).toEqual({ key: 'skyggn-clear', label: 'clear' })

  await band.press({ key: 'skyggn-clear' })
  expect(await rowsOf(pane)).toEqual(['ao-live', 't-dev'])
  expect(await bandRow(band)).toBe('◈ 1 agent live · 1 task [ open ]  [ undo ]')
  expect((await band.find({ key: 'skyggn-clear' }))?.props).toEqual({ key: 'skyggn-clear', label: 'undo' })
  expect(await lineOf(pane)).toBe('  cleared 2 · [ undo ]')

  await band.press({ key: 'skyggn-clear' })
  // The finished agent folds into its group again, and both tasks are back, the ended one folded
  // under the tasks' own finished line.
  expect(await rowsOf(pane)).toEqual(['ao-live', 't-dev'])
  expect(await pane.find({ key: 'tasks-done-toggle' })).toBeDefined()
  await pane.press({ key: 'tasks-done-toggle' })
  expect(await rowsOf(pane)).toEqual(['ao-live', 't-dev', 't-job'])
  // The finished agent is back in its group, with its report.
  await pane.press({ key: 'done-toggle' })
  await pane.press({ key: 'ao-tidy' })
  expect(await pane.find({ type: 'Text', text: /all tidy/ })).toBeDefined()
  expect(await rowsOf(pane)).toEqual(['ao-live', 'ao-tidy', 't-dev', 't-job'])
  expect(world.toasts).toEqual(['restored 2'])
  expect(await lineOf(pane)).toBeUndefined()
  expect(await bandRow(band)).toBe('◈ 1 agent live · 1 done · 1 task [ open ]  [ clear ]')
  // The undo is spent.
  expect(world.undo[world.undo.length - 1]?.at).toBe(0)
  expect([world.tools.filter(t => t !== 'Bash'), world.sent]).toEqual([[], []])
  await band.unmount()
  await pane.unmount()
})

test('an undo never overwrites an id that is back: what is there now stands', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'a1')
  await spawn($, 'a2')
  await end($, 'a1', 'first report')
  await end($, 'a2', 'second report')
  const pane = await $.ui.mount(paneOn('terminal'))
  await pane.press({ key: 'done-clear' })
  expect(await rowsOf(pane)).toEqual([])
  // The same id runs again, as a resumed agent does, while the undo is open.
  await spawn($, 'a1', { resume: { agentId: 'a1' } })
  await pane.press({ key: 'undo-clear' })
  expect(world.toasts).toEqual(['restored 1'])
  // a1 is as it is now, running, with no report; a2 is back with its own.
  expect(await rowsOf(pane)).toEqual(['ao-a1'])
  await pane.press({ key: 'done-toggle' })
  await pane.press({ key: 'ao-a1' })
  await pane.press({ key: 'ao-a2' })
  expect(await pane.find({ type: 'Text', text: /first report/ })).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: /second report/ })).toBeDefined()
  expect(await pane.find({ key: 'as-a1' })).toBeDefined()
  await pane.unmount()
})

test('a workflow\'s clear is undone with its record and the name its launch was remembered by', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await $.tool.call({ tool: 'Workflow', script: "export const meta = { name: 'nightly-audit' }", tool_use_id: 'tu' })
  await spawn($, 'w1', { workflow: { runId: 'wf_real', agentIndex: 1 } })
  await end($, 'w1')
  await notify($, 'task9', 'completed')
  const pane = await $.ui.mount(paneOn('terminal'))
  await pane.press({ key: 'ro-wf_real' })
  await pane.press({ key: 'rx-wf_real' })
  expect(await rowsOf(pane)).toEqual([])
  expect(world.names).toEqual({})
  // Nothing is left to list, so the line stands where the pane would say so.
  expect(await lineOf(pane)).toBe('cleared 1 · [ undo ]')
  await pane.press({ key: 'undo-clear' })
  expect(world.names).toEqual({ tu: 'nightly-audit' })
  // Back as it was left: opened, its agent under it.
  expect(await rowsOf(pane)).toEqual(['ro-wf_real', 'ao-w1'])
  expect(laid(keyed(await pane.drawn(), 'r-wf_real')).trimEnd()).toMatch(/^✓ ▾ ⟁ nightly-audit 1\/1/)
  await pane.unmount()
})

test('the undo line stands where the finished group stood, else at the top of the list', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'failed')
  const pane = await $.ui.mount(paneOn('terminal'))
  await pane.press({ key: 'done-clear' })
  expect((await keysOf(pane)).filter(k => /^(ao-|undo-line$)/.test(k))).toEqual(['ao-demo-schema', 'undo-line'])
  await command($, 'skyggn-demo', 'mixed')
  await pane.press({ key: 'ro-demo-run-audit' })
  await pane.press({ key: 'rs-demo-run-audit' })
  await pane.press({ key: 'ry-demo-run-audit' })
  await pane.press({ key: 'rx-demo-run-audit' })
  expect((await keysOf(pane)).filter(k => /^(ao-|undo-line$)/.test(k))[0]).toBe('undo-line')
  expect(await lineOf(pane)).toBe('  cleared 4 · [ undo ]')
  await command($, 'skyggn-demo', 'background')
  await pane.press({ key: 'tasks-clear' })
  expect(await lineOf(pane)).toBe('  cleared 2 · [ undo ]')
  await pane.unmount()
})

test('only the last clear is kept: a new one replaces it', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'background')
  const pane = await $.ui.mount(paneOn('terminal'))
  await pane.press({ key: 'tasks-clear' })
  await pane.press({ key: 'ao-demo-schema' })
  await pane.press({ key: 'as-demo-schema' })
  await pane.press({ key: 'ay-demo-schema' })
  await pane.press({ key: 'done-clear' })
  expect(await lineOf(pane)).toBe('cleared 1 · [ undo ]')
  await pane.press({ key: 'undo-clear' })
  // The agent is back; the tasks the first clear forgot are not.
  expect(await rowsOf(pane)).toEqual(['t-demo-task-dev', 't-demo-task-logs'])
  await pane.press({ key: 'done-toggle' })
  expect(await rowsOf(pane)).toEqual(['ao-demo-schema', 't-demo-task-dev', 't-demo-task-logs'])
  await pane.unmount()
})

test('a demo\'s clear and its undo touch the demo alone, and a real one\'s the real state alone', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'real-done')
  await end($, 'real-done')
  await command($, 'skyggn-demo', 'failed')
  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  await band.press({ key: 'skyggn-clear' })
  expect(await rowsOf(pane)).toEqual(['ao-demo-schema'])
  await band.press({ key: 'skyggn-clear' })
  expect(await rowsOf(pane)).toEqual(['ao-demo-tests', 'ao-demo-schema'])
  // The demo off, the real agent is as it was, and no undo is offered.
  await command($, 'skyggn-demo', 'off')
  await pane.press({ key: 'done-toggle' })
  expect(await rowsOf(pane)).toEqual(['ao-real-done'])

  // A real clear's undo does not survive the demo coming on, nor its going off again.
  await band.press({ key: 'skyggn-clear' })
  expect(await lineOf(pane)).toBe('cleared 1 · [ undo ]')
  await command($, 'skyggn-demo', 'failed')
  expect(await lineOf(pane)).toBeUndefined()
  expect((await band.find({ key: 'skyggn-clear' }))?.props?.label).toBe('clear')
  await command($, 'skyggn-demo', 'off')
  expect(await lineOf(pane)).toBeUndefined()
  expect(await rowsOf(pane)).toEqual([])
  expect(world.undo[world.undo.length - 1]?.at).toBe(0)

  // A demo's undo goes with a change of demo too.
  await command($, 'skyggn-demo', 'failed')
  await band.press({ key: 'skyggn-clear' })
  await command($, 'skyggn-demo', 'failed')
  expect(await lineOf(pane)).toBeUndefined()
  expect(world.undo.filter(u => u.at > 0).map(u => u.demo?.scenario ?? 'real')).toEqual(['failed', 'real', 'failed'])
  expect([world.tools, world.sent]).toEqual([[], []])
  await band.unmount()
  await pane.unmount()
})

test('an undo goes after 30 seconds, by the poller, under a demo too', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  for (const isDemo of [false, true]) {
    if (isDemo) await command($, 'skyggn-demo', 'failed')
    else {
      await spawn($, 'live')
      await spawn($, 'tidy')
      await end($, 'tidy')
    }
    const band = await $.ui.mount(bandOn('terminal', 120))
    const pane = await $.ui.mount(paneOn('terminal'))
    await band.press({ key: 'skyggn-clear' })
    await clock.advance(29 * SECOND)
    expect(await lineOf(pane), `${isDemo}`).toMatch(/^ {2}cleared \d · \[ undo \]$/)
    expect((await band.find({ key: 'skyggn-clear' }))?.props?.label).toBe('undo')
    const writes = world.undo.length
    await clock.advance(SECOND)
    expect(await lineOf(pane)).toBeUndefined()
    // Nothing is left to clear, so the band offers nothing in its place.
    expect(await band.find({ key: 'skyggn-clear' })).toBeUndefined()
    expect(world.undo.slice(writes).map(u => u.at)).toEqual([0])
    // Gone, it stays gone: a press of the pane's undo is no longer drawn, and nothing came back.
    expect(await rowsOf(pane)).toEqual([isDemo ? 'ao-demo-schema' : 'ao-live'])
    await band.unmount()
    await pane.unmount()
  }
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`a clear that leaves no agent: its undo stands where the pane says there is none, then the pane says so with no yet, and offers no demo of its own [${surface}]`, { timeoutMs: 30_000 }, async ($, on) => {
    const { clock } = engine(on)
    await start($)
    for (const id of ['a1', 'a2']) {
      await spawn($, id)
      await end($, id)
    }
    const pane = await $.ui.mount(paneOn(surface))
    const lines = async () => (((await pane.drawn()) as { children?: { props?: { key?: string } }[] }).children ?? []).map(el => el.props?.key ?? '')
    const picture = async () => JSON.stringify(await pane.drawn())
    await pane.press({ key: 'done-clear' })
    expect(await pane.find({ type: 'Text', text: /^No agents/ })).toBeUndefined()
    if (surface === 'terminal') {
      // In the empty line's place, its undo a real button in its brackets.
      expect(await lines()).toEqual(['skyline', 'undo-line', 'look-head', 'foot'])
      expect(await lineOf(pane)).toBe('cleared 2 · [ undo ]')
    } else {
      // The hologram says there is none, and the line is the list's first.
      expect(await lineOf(pane)).toBe('  cleared 2 · undo')
      expect(await picture()).toContain('no agents · they appear here as they spawn')
    }
    await clock.advance(30 * SECOND)
    expect(await lineOf(pane)).toBeUndefined()
    if (surface === 'terminal') expect(await pane.find({ type: 'Text', text: /^No agents/ })).toMatchObject({ text: 'No agents.' })
    expect(await picture()).not.toContain('no agents yet')
    // Something has run: no door to a demo of the empty pane's own, and the foot carries the tour.
    expect((await keysOf(pane)).filter(key => /^empty/.test(key))).toEqual([])
    expect(await pane.find({ key: 'foot-tour' })).toBeDefined()
    await pane.unmount()
  })
}

// A clear made in a demo forgets fake agents alone: once the demo ends, nothing counts as having run.
for (const surface of ['terminal', 'desktop'] as const) {
  test(`a clear made in a demo leaves the empty pane as a fresh session has it once the demo ends: yet, and both its doors [${surface}]`, async ($, on) => {
    engine(on)
    await start($)
    await command($, 'skyggn-demo', 'finished')
    await command($, 'skyggn-clear')
    await command($, 'skyggn-demo', 'off')
    const pane = await $.ui.mount(paneOn(surface))
    if (surface === 'terminal') expect(await pane.find({ type: 'Text', text: /^No agents/ })).toMatchObject({ text: 'No agents yet.' })
    else expect(JSON.stringify(await pane.drawn())).toContain('no agents yet · they appear here as they spawn')
    expect((await keysOf(pane)).filter(key => /^empty-/.test(key))).toEqual(['empty-demo', 'empty-tour'])
    await pane.unmount()
  })
}

test('/skyggn-clear forgets at once and drops the last press\'s undo, and so does a session start', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'a1')
  await spawn($, 'a2')
  await end($, 'a1')
  const pane = await $.ui.mount(paneOn('terminal'))
  await pane.press({ key: 'done-clear' })
  expect(await lineOf(pane)).toBe('  cleared 1 · [ undo ]')
  await end($, 'a2')
  await command($, 'skyggn-clear')
  expect(await lineOf(pane)).toBeUndefined()
  expect(world.undo[world.undo.length - 1]?.at).toBe(0)
  expect(world.undo.filter(u => u.at > 0)).toHaveLength(1)

  await spawn($, 'a3')
  await end($, 'a3')
  await pane.press({ key: 'done-clear' })
  expect(await lineOf(pane)).toBe('cleared 1 · [ undo ]')
  await start($)
  expect(await lineOf(pane)).toBeUndefined()
  expect(await rowsOf(pane)).toEqual([])
  await pane.unmount()
})

test('while an undo is open the band stays up, though the clear left it nothing to show', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'only')
  await end($, 'only')
  const band = await $.ui.mount(bandOn('terminal'))
  expect(await bandRow(band)).toBe('◈ 1 done [ open ]  [ clear ]')
  await band.press({ key: 'skyggn-clear' })
  expect(await bandRow(band)).toBe('◈ skyggn [ open ]  [ undo ]')
  await clock.advance(30 * SECOND)
  expect(await band.find({ key: 'skyggn-band' })).toBeUndefined()

  // Undone, the band is as it was.
  await spawn($, 'next')
  await end($, 'next')
  await band.press({ key: 'skyggn-clear' })
  expect(await bandRow(band)).toBe('◈ skyggn [ open ]  [ undo ]')
  await band.press({ key: 'skyggn-clear' })
  expect(await bandRow(band)).toBe('◈ 1 done [ open ]  [ clear ]')
  await band.unmount()
})

test('a clear in the pane keeps the band up to offer its undo, after the band had hidden', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'old')
  await end($, 'old')
  await clock.advance(11 * MINUTE)
  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await band.find({ key: 'skyggn-band' })).toBeUndefined()
  await pane.press({ key: 'done-clear' })
  expect(await bandRow(band)).toBe('◈ skyggn [ open ]  [ undo ]')
  await clock.advance(30 * SECOND)
  expect(await band.find({ key: 'skyggn-band' })).toBeUndefined()
  await band.unmount()
  await pane.unmount()
})

test('an undo with nothing left to bring back says nothing', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'a1')
  await end($, 'a1', 'first report')
  const pane = await $.ui.mount(paneOn('terminal'))
  await pane.press({ key: 'done-clear' })
  expect(await lineOf(pane)).toBe('cleared 1 · [ undo ]')
  // The only id it kept runs again, so there is nothing for the undo to put back.
  await spawn($, 'a1', { resume: { agentId: 'a1' } })
  await pane.press({ key: 'undo-clear' })
  expect(world.toasts).toEqual([])
  expect(await lineOf(pane)).toBeUndefined()
  expect(await rowsOf(pane)).toEqual(['ao-a1'])
  await pane.unmount()
})

test('ending a demo that was never on leaves a real undo open', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'a1')
  await end($, 'a1')
  const pane = await $.ui.mount(paneOn('terminal'))
  await pane.press({ key: 'done-clear' })
  expect(await lineOf(pane)).toBe('cleared 1 · [ undo ]')
  await command($, 'skyggn-demo', 'off')
  expect(await lineOf(pane)).toBe('cleared 1 · [ undo ]')
  await pane.press({ key: 'undo-clear' })
  expect(world.toasts).toEqual(['restored 1'])
  // A demo that is on and then ended still takes the undo with it.
  await pane.press({ key: 'done-clear' })
  await command($, 'skyggn-demo', 'nested')
  await command($, 'skyggn-demo', 'off')
  expect(await lineOf(pane)).toBeUndefined()
  await pane.unmount()
})
