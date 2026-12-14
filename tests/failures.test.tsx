// A failure is never folded away: what folds, what comes first, what a folded workflow still
// shows, what needs the person, and the one press that goes to it.
import { expect, test } from 'claude-code/testing'

import { cells, needsYou } from '../mod/hooks/register'
import { demoCards, readTree, scenarioById } from '../mod/hooks/scenarios'
import type { Card, Task, View } from '../mod/types'
import { BODY, bandOn, command, engine, keyed, laid, paneOn, start } from './harness'

const SECOND = 1000
const MINUTE = 60 * SECOND
const NOW = 1_000_000
const QUIET = 3 * MINUTE

const paneAt = (bodyColumns: number) =>
  ({ plugin: 'skyggn', component: 'Pane', requestId: 'skyggn', surface: 'terminal', props: { ...BODY, bodyColumns, title: 'skyggn', placement: 'dock' } }) as const

const spawn = ($: any, description: string, extra: object = {}) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...extra,
  })

const inRun = (runId: string, agentIndex: number) => ({ workflow: { runId, agentIndex } })

async function step($: any, agentId: string, model = 'claude-sonnet-5-5') {
  for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index: 0, model, messageCount: 3, agentId })) void _
}

const end = ($: any, agentId: string, reason: 'answer' | 'aborted' | 'error') =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: reason === 'aborted', reason })

async function failTask($: any, id: string) {
  await $.tool.call({ tool: 'Bash', command: 'exit 3', description: id, run_in_background: true })
  await $.prompt.submit({ text: `<task-notification>\n<task-id>${id}</task-id>\n<status>failed</status>\n<summary>x</summary>\n</task-notification>`, wait: false, origin: { kind: 'task-notification' } })
}

const keysOf = async (ui: any): Promise<string[]> => readTree(await ui.drawn()).keys

// The agent and workflow rows a drawing holds, top to bottom.
const rowsOf = async (ui: any): Promise<string[]> => (await keysOf(ui)).filter(k => /^(ao|ro)-/.test(k)).map(k => k.slice(3))

const count = (keys: string[], key: string) => keys.filter(k => k === key).length

// The agents whose rows are open: each open row carries the fold of its last call.
const openOf = async (ui: any): Promise<string[]> => (await keysOf(ui)).filter(k => k.startsWith('ad-')).map(k => k.slice(3))

// What the button that ends the band says.
// What the band names before its open button as needing the person: undefined when nothing does.
const needOf = async (band: any): Promise<string | undefined> => (await band.find({ key: 'skyggn-need' }))?.props?.label

// The band's count of failures already looked at, or undefined when it has none.
const seenOf = async (band: any): Promise<string | undefined> => (await band.find({ type: 'Text', text: /^\d+ failed$/ }))?.text

type Drawn = { type?: string; props?: Record<string, unknown>; children?: unknown[] }

// The first lines an open row unfolds, top to bottom: the texts between the row and what follows them.
function unfolded(node: unknown, id: string): { text: string; props: Record<string, unknown> }[] {
  const kids = (Array.isArray(node) ? node : ((node as Drawn | null)?.children ?? [])) as Drawn[]
  const at = kids.findIndex(el => el?.props?.key === `a-${id}`)
  if (at >= 0) {
    const rest = kids.slice(at + 1)
    const end = rest.findIndex(el => el?.type !== 'Text')
    return rest.slice(0, end < 0 ? rest.length : end).map(el => ({ text: (el.children ?? []).join(''), props: el.props ?? {} }))
  }
  for (const kid of kids) {
    const found = typeof kid === 'object' ? unfolded(kid, id) : []
    if (found.length) return found
  }
  return []
}

// One row as the terminal lays it out.
const rowText = (drawn: unknown, key: string): string => laid(keyed(drawn, key))

// An opened row's summary: one line with room, more when the pane is narrow.
const summaryOf = (lines: { text: string }[]): string => lines.map(line => line.text.trim()).join(' · ')

// Stands in for the hook that records what ended a run: cards are stored with this reason.
function storeWhy(on: any, why: string, which: (c: Card) => boolean = c => c.status === 'failed') {
  on('state.set', { plugin: 'skyggn', key: 'cards' }, (_: any, e: any, next: any) => {
    const isShaped = 'shape' in e.value
    const held = (isShaped ? e.value.value : e.value) as Record<string, Card>
    const cards = Object.fromEntries(Object.entries(held).map(([id, c]) => [id, which(c) ? { ...c, why } : c]))
    return next({ ...e, value: isShaped ? { ...e.value, value: cards } : cards })
  })
}

// ---------- what needs the person ----------

const BASE = demoCards(scenarioById('nested')!, NOW, QUIET)['demo-plan']!
const card = (id: string, patch: Partial<Card> = {}): Card => ({ ...BASE, id, label: id, parentId: '', ...patch })
const failedAt = (id: string, endedAt: number) => card(id, { status: 'failed', endedAt, lastSeenAt: endedAt })
const silentFor = (id: string, ms: number) => card(id, { lastSeenAt: NOW - ms })
const task = (id: string, status: Task['status'], endedAt: number): Task => ({ id, kind: 'shell', label: id, status, startedAt: NOW - 10 * MINUTE, endedAt })

const viewOf = (cards: Card[], tasks: Task[] = [], seenAt?: number): View => ({
  cards: Object.fromEntries(cards.map(c => [c.id, c])), runs: {}, tasks: Object.fromEntries(tasks.map(t => [t.id, t])),
  open: [], deep: [], stateFilter: 'all', modelFilter: 'all', sortBy: 'started', confirming: '', composing: '',
  ...(seenAt === undefined ? {} : { seenAt }),
})

const named = (v: View) => needsYou(v, NOW, QUIET).map(n => `${n.kind} ${n.kind === 'task' ? n.task.id : n.card.id}`)

test('what needs you: failures newest first, then failed tasks, then the longest silence', () => {
  const cards = [
    failedAt('f-old', NOW - 3 * SECOND), silentFor('q-short', 4 * MINUTE), failedAt('f-new', NOW - SECOND), silentFor('q-long', 9 * MINUTE),
    card('busy'), card('done', { status: 'done', endedAt: NOW - SECOND }), card('halted', { status: 'stopped', endedAt: NOW - SECOND }),
    // What no spawn vouched for never needs anyone.
    { ...failedAt('fork-failed', NOW - SECOND), spawned: false }, { ...silentFor('fork-silent', 9 * MINUTE), spawned: false },
  ]
  const tasks = [task('t-old', 'failed', NOW - 5 * SECOND), task('t-ok', 'done', NOW - SECOND), task('t-new', 'failed', NOW - 2 * SECOND), task('t-live', 'running', 0)]
  expect(named(viewOf(cards, tasks))).toEqual(['failed f-new', 'failed f-old', 'task t-new', 'task t-old', 'quiet q-long', 'quiet q-short'])
})

test('a failure that ended at or before seenAt has been seen', () => {
  const cards = [failedAt('before', NOW - 2 * SECOND), failedAt('at', NOW - SECOND), failedAt('after', NOW - SECOND + 1), silentFor('still', 9 * MINUTE)]
  const tasks = [task('t-at', 'failed', NOW - SECOND), task('t-after', 'failed', NOW - 1)]
  expect(named(viewOf(cards, tasks, NOW - SECOND))).toEqual(['failed after', 'task t-after', 'quiet still'])
  expect(named(viewOf(cards, tasks, NOW))).toEqual(['quiet still'])
})

test('a view kept from before seenAt existed has seen nothing', () => {
  expect(named(viewOf([failedAt('bad', NOW - SECOND)], [task('t-bad', 'failed', NOW - SECOND)]))).toEqual(['failed bad', 'task t-bad'])
})

// ---------- the fold ----------

for (const surface of ['terminal', 'desktop'] as const) {
  test(`only agents that are done or stopped fold into finished [${surface}]`, { timeoutMs: 30_000 }, async ($, on) => {
    engine(on)
    await start($, surface)
    for (const id of ['ok', 'halted', 'bad', 'live']) await spawn($, id)
    await end($, 'ok', 'answer')
    await end($, 'halted', 'aborted')
    await end($, 'bad', 'error')

    const ui = await $.ui.mount(paneOn(surface))
    expect(await rowsOf(ui)).toEqual(['bad', 'live'])
    expect((await ui.find({ key: 'done-toggle' }))?.props?.label).toBe('▸ finished (2)')

    await ui.press({ key: 'done-toggle' })
    expect(await rowsOf(ui)).toEqual(['bad', 'live', 'ok', 'halted'])
    await ui.unmount()
  })
}

test('a failed agent keeps its whole tree out of the fold', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'parent')
  await spawn($, 'child', { parentAgentId: 'parent' })
  await spawn($, 'tidy')
  await end($, 'parent', 'answer')
  await end($, 'child', 'error')
  await end($, 'tidy', 'answer')

  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await rowsOf(ui)).toEqual(['parent', 'child'])
  expect((await ui.find({ key: 'ao-child' }))?.props?.label).toContain('└')
  expect((await ui.find({ key: 'done-toggle' }))?.props?.label).toBe('▸ finished (1)')
  await ui.unmount()
})

// ---------- the order ----------

test('whatever holds a failure comes first, then the rest in the chosen sort', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  for (const id of ['zeta', 'alpha', 'bad-b', 'bad-a']) {
    await spawn($, id)
    await clock.advance(SECOND)
  }
  await end($, 'bad-b', 'error')
  await end($, 'bad-a', 'error')

  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await rowsOf(ui)).toEqual(['bad-b', 'bad-a', 'zeta', 'alpha'])
  await ui.select({ key: 'f-sort', value: 'name' })
  expect(await rowsOf(ui)).toEqual(['bad-a', 'bad-b', 'alpha', 'zeta'])
  await ui.unmount()
})

test('a workflow that holds a failure comes before one that does not', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'clean-1', inRun('wf_clean', 1))
  await clock.advance(SECOND)
  await spawn($, 'solo')
  await spawn($, 'oops')
  await spawn($, 'broken-1', inRun('wf_broken', 1))
  await spawn($, 'broken-2', inRun('wf_broken', 2))
  await end($, 'oops', 'error')
  await end($, 'broken-1', 'error')

  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await rowsOf(ui)).toEqual(['wf_broken', 'broken-1', 'oops', 'wf_clean', 'solo'])
  await ui.unmount()
})

test('a tree comes first for a failure anywhere in it, not only at its root', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'early')
  await clock.advance(SECOND)
  await spawn($, 'parent')
  await spawn($, 'child', { parentAgentId: 'parent' })
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await rowsOf(ui)).toEqual(['early', 'parent', 'child'])
  // The parent still runs. Its child failed, so the whole tree leads the agent that started first.
  await end($, 'child', 'error')
  expect(await rowsOf(ui)).toEqual(['parent', 'child', 'early'])
  await ui.unmount()
})

test('a workflow keeps its place for a failure a filter hides', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'clean-1', inRun('wf_clean', 1))
  await clock.advance(SECOND)
  await spawn($, 'broken-1', inRun('wf_broken', 1))
  await spawn($, 'broken-2', inRun('wf_broken', 2))
  await end($, 'broken-1', 'error')
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await rowsOf(ui)).toEqual(['wf_broken', 'broken-1', 'wf_clean'])
  // Narrowed to what is live, its failed agent is not shown. It still holds one, and still leads.
  await ui.select({ key: 'f-state', value: 'live' })
  expect(await rowsOf(ui)).toEqual(['wf_broken', 'wf_clean'])
  await ui.unmount()
})

// ---------- a folded workflow ----------

test('a folded workflow shows its failed agents beneath it, and an open one draws each once', async ($, on) => {
  engine(on)
  await start($)
  for (const i of [1, 2, 3]) await spawn($, `w${i}`, inRun('wf_1', i))
  await end($, 'w1', 'answer')
  await end($, 'w2', 'error')

  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await rowsOf(ui)).toEqual(['wf_1', 'w2'])
  expect((await ui.find({ key: 'ao-w2' }))?.props?.label).toBe('  ▸ w2')

  // Opened where it stands, under the folded run.
  await ui.press({ key: 'ao-w2' })
  expect(await openOf(ui)).toEqual(['w2'])

  // Opening the run adds the rest beneath: the failed row stays where it was.
  await ui.press({ key: 'ro-wf_1' })
  expect(await rowsOf(ui)).toEqual(['wf_1', 'w2', 'w1', 'w3'])
  const open = await keysOf(ui)
  expect(open.length).toBe(new Set(open).size)
  expect(count(open, 'ao-w2')).toBe(1)
  expect(await openOf(ui)).toEqual(['w2'])

  await ui.press({ key: 'ro-wf_1' })
  expect(await rowsOf(ui)).toEqual(['wf_1', 'w2'])
  await ui.unmount()
})

test('past three failures, a folded workflow shows three and counts the rest', async ($, on) => {
  engine(on)
  await start($)
  for (const i of [1, 2, 3, 4, 5]) await spawn($, `f${i}`, inRun('wf_many', i))
  await spawn($, 'still', inRun('wf_many', 6))
  for (const i of [1, 2, 3, 4, 5]) await end($, `f${i}`, 'error')

  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await rowsOf(ui)).toEqual(['wf_many', 'f1', 'f2', 'f3'])
  expect((await ui.find({ key: 'rm-wf_many' }))?.props?.label).toBe('  2 more')
  expect(rowText(await ui.drawn(), 'rf-wf_many')).toBe('✕   2 more')

  // The count is a way to the rest: it asks for the failed, and then nothing is held back.
  await ui.press({ key: 'rm-wf_many' })
  expect((await ui.find({ key: 'f-state' }))?.props?.value).toBe('failed')
  expect(await rowsOf(ui)).toEqual(['wf_many', 'f1', 'f2', 'f3', 'f4', 'f5'])
  expect(await ui.find({ key: 'rm-wf_many' })).toBeUndefined()
  const keys = await keysOf(ui)
  expect(keys.length).toBe(new Set(keys).size)
  await ui.unmount()
})

test('three failures in a folded workflow are simply shown', async ($, on) => {
  engine(on)
  await start($)
  for (const i of [1, 2, 3]) await spawn($, `f${i}`, inRun('wf_three', i))
  for (const i of [1, 2, 3]) await end($, `f${i}`, 'error')

  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await rowsOf(ui)).toEqual(['wf_three', 'f1', 'f2', 'f3'])
  expect(await ui.find({ key: 'rm-wf_three' })).toBeUndefined()
  await ui.unmount()
})

test('a filter decides which failed agents a folded workflow shows', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'w-bad', inRun('wf_1', 1))
  await spawn($, 'w-live', inRun('wf_1', 2))
  await end($, 'w-bad', 'error')

  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.select({ key: 'f-state', value: 'live' })
  expect(await rowsOf(ui)).toEqual(['wf_1'])
  await ui.select({ key: 'f-state', value: 'failed' })
  expect(await rowsOf(ui)).toEqual(['wf_1', 'w-bad'])
  await ui.unmount()
})

// ---------- clear ----------

test('clear stays in reach when failed agents stand and nothing has folded', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'bad')
  await spawn($, 'live')
  await end($, 'bad', 'error')

  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ key: 'done-toggle' })).toBeUndefined()
  expect(await ui.find({ key: 'done-clear' })).toBeDefined()

  await ui.press({ key: 'done-clear' })
  expect(await rowsOf(ui)).toEqual(['live'])
  expect(await ui.find({ key: 'done-clear' })).toBeUndefined()
  await ui.unmount()
})

// ---------- the press that goes to it ----------

test('the band\'s open button goes to the one failure, and a failure seen is no longer a need', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'bad')
  await spawn($, 'live')
  await end($, 'bad', 'error')

  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await needOf(band)).toBe('✕ bad failed')
  expect(await seenOf(band)).toBeUndefined()
  expect(await openOf(pane)).toEqual([])

  await band.press({ key: 'skyggn-open' })
  expect(world.opens).toHaveLength(1)
  expect(world.opens[0]).toMatchObject({ id: 'skyggn' })
  expect(await openOf(pane)).toEqual(['bad'])

  // Seen: the row keeps its mark, the band keeps the count, and nothing is named as a need.
  expect(await pane.find({ type: 'Text', text: '✕' })).toBeDefined()
  expect(await needOf(band)).toBeUndefined()
  expect(await seenOf(band)).toBe('1 failed')
  expect(await band.find({ type: 'Text', text: /✕/ })).toBeUndefined()
  expect(world.tools).toEqual([])
  expect(world.sent).toEqual([])
  await band.unmount()
  await pane.unmount()
})

test('/skyggn does the same, and adds to what is open: it never closes a row', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'bad')
  await spawn($, 'other')
  await end($, 'bad', 'error')

  const pane = await $.ui.mount(paneOn('terminal'))
  await pane.press({ key: 'ao-bad' })
  await pane.press({ key: 'ao-other' })
  const answer = await command($, 'skyggn')
  expect(answer.text).toBeUndefined()
  expect(world.opens).toHaveLength(1)
  expect(await openOf(pane)).toEqual(['bad', 'other'])
  await pane.unmount()
})

test('several failures open nothing, and a later one is new again', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  for (const id of ['bad-1', 'bad-2', 'live']) await spawn($, id)
  await end($, 'bad-1', 'error')
  await end($, 'bad-2', 'error')

  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await needOf(band)).toBe('✕ 2 failed')
  await command($, 'skyggn')
  expect(await openOf(pane)).toEqual([])
  expect(await rowsOf(pane)).toEqual(['bad-1', 'bad-2', 'live'])
  expect(await needOf(band)).toBeUndefined()
  expect(await seenOf(band)).toBe('2 failed')

  // Only the failure since the last look is the need, and the next press goes to it.
  await clock.advance(SECOND)
  await spawn($, 'bad-3')
  await end($, 'bad-3', 'error')
  expect(await needOf(band)).toBe('✕ bad-3 failed')
  expect(await seenOf(band)).toBe('2 failed')
  await command($, 'skyggn')
  expect(await openOf(pane)).toEqual(['bad-3'])
  expect(await seenOf(band)).toBe('3 failed')
  await band.unmount()
  await pane.unmount()
})

// The press reads the view and dates the look. A failure that lands between the two was not in
// the view it worked from, so it must not be dated as seen.
test('a failure that lands while the press is at work is not taken as seen', async ($, on) => {
  const { clock } = engine(on)
  let lands: (() => Promise<void>) | undefined
  // The last thing a view reads. What lands here is missing from the view that is being read.
  on('state.get', { plugin: 'skyggn', key: 'seenAt' }, async (_: any, e: any, next: any) => {
    const land = lands
    lands = undefined
    await land?.()
    return next(e)
  })
  await start($)
  await spawn($, 'bad')
  await spawn($, 'live')
  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await needOf(band)).toBeUndefined()

  lands = async () => {
    await clock.advance(SECOND)
    await end($, 'bad', 'error')
  }
  await command($, 'skyggn')
  expect(lands).toBeUndefined()
  // It was not shown, so it is still new: the band names it, and the next press goes to it.
  expect(await openOf(pane)).toEqual([])
  expect(await needOf(band)).toBe('✕ bad failed')
  expect(await seenOf(band)).toBeUndefined()
  await command($, 'skyggn')
  expect(await openOf(pane)).toEqual(['bad'])
  expect(await needOf(band)).toBeUndefined()
  expect(await seenOf(band)).toBe('1 failed')
  await band.unmount()
  await pane.unmount()
})

test('a failure inside a workflow opens inside it, as its first row', async ($, on) => {
  engine(on)
  await start($)
  for (const i of [1, 2, 3]) await spawn($, `w${i}`, inRun('wf_1', i))
  await end($, 'w1', 'answer')
  await end($, 'w3', 'error')

  const pane = await $.ui.mount(paneOn('terminal'))
  await command($, 'skyggn')
  expect((await pane.find({ key: 'ro-wf_1' }))?.props?.label).toMatch(/^▾/)
  expect(await rowsOf(pane)).toEqual(['wf_1', 'w3', 'w1', 'w2'])
  expect(await openOf(pane)).toEqual(['w3'])
  await pane.unmount()
})

test('with only a task failed, nothing opens and the band moves on', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'live')
  await failTask($, 'job')

  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await needOf(band)).toBe('✕ 1 task failed')
  await command($, 'skyggn')
  expect(await openOf(pane)).toEqual([])
  // The count of failures seen is of agents: a task seen leaves the band.
  expect(await needOf(band)).toBeUndefined()
  expect(await band.find({ type: 'Text', text: /failed/ })).toBeUndefined()
  // Its row keeps its mark.
  expect(await pane.find({ type: 'Text', text: '✕' })).toBeDefined()
  await band.unmount()
  await pane.unmount()
})

test('a failed task comes before a quiet agent: the first press opens nothing, the next the agent', { options: { quietMinutes: 0.1 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'slow')
  await clock.advance(7 * SECOND)
  await failTask($, 'job')

  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await needOf(band)).toBe('✕ 1 task failed')
  await command($, 'skyggn')
  expect(await openOf(pane)).toEqual([])
  // Seven seconds silent, told by the clock the band draws by, five seconds a step: 5s, which
  // is less than it takes to be quiet, so it says that much.
  expect(await needOf(band)).toBe('◌ slow quiet 6s')
  await command($, 'skyggn')
  expect(await openOf(pane)).toEqual(['slow'])
  await band.unmount()
  await pane.unmount()
})

test('with no failure, the press opens the agent silent the longest', { options: { quietMinutes: 0.1 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'early')
  await clock.advance(2 * SECOND)
  await spawn($, 'late')
  await clock.advance(SECOND)
  // The first to start spoke last, so the other has been silent longer.
  await step($, 'early')
  await clock.advance(8 * SECOND)

  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  // Nine seconds silent, told by the clock the band draws by, five seconds a step.
  expect(await needOf(band)).toBe('◌ late quiet 8s')
  await band.press({ key: 'skyggn-open' })
  expect(await openOf(pane)).toEqual(['late'])
  // Quiet is not something a look can settle: it stays named until the agent speaks.
  expect(await needOf(band)).toBe('◌ late quiet 8s')
  await band.unmount()
  await pane.unmount()
})

test('a failure outranks a quiet agent, until it has been seen', { options: { quietMinutes: 0.1 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'slow')
  await spawn($, 'bad')
  await clock.advance(7 * SECOND)
  await end($, 'bad', 'error')

  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(await needOf(band)).toBe('✕ bad failed')
  expect(await band.find({ type: 'Text', text: /quiet/ })).toBeUndefined()
  await command($, 'skyggn')
  expect(await openOf(pane)).toEqual(['bad'])
  expect(await needOf(band)).toBe('◌ slow quiet 6s')
  await command($, 'skyggn')
  expect(await openOf(pane)).toEqual(['bad', 'slow'])
  await band.unmount()
  await pane.unmount()
})

test('a filter cannot hide what the press goes to', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'bad')
  await spawn($, 'live')
  await step($, 'live', 'claude-haiku-5-5')
  await end($, 'bad', 'error')

  const pane = await $.ui.mount(paneOn('terminal'))
  for (const [key, value] of [['f-state', 'live'], ['f-model', 'haiku']] as const) {
    await pane.select({ key, value })
    expect(await rowsOf(pane)).toEqual(['live'])
    await command($, 'skyggn')
    expect((await pane.find({ key }))?.props?.value).toBe('all')
    expect(await openOf(pane)).toEqual(['bad'])
    // Fold it back, and let it fail again later, for the next filter.
    await pane.press({ key: 'ao-bad' })
    await clock.advance(SECOND)
    await spawn($, 'bad', { resume: { agentId: 'bad', prompt: '' } })
    await end($, 'bad', 'error')
  }
  await pane.unmount()
})

test('a filter that already shows the failure is left alone', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'bad')
  await spawn($, 'live')
  await end($, 'bad', 'error')

  const pane = await $.ui.mount(paneOn('terminal'))
  await pane.select({ key: 'f-state', value: 'failed' })
  await command($, 'skyggn')
  expect((await pane.find({ key: 'f-state' }))?.props?.value).toBe('failed')
  expect(await openOf(pane)).toEqual(['bad'])
  await pane.unmount()
})

test('a model filter nobody matches any more hides nothing, so the press leaves the filters be', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'gone')
  await step($, 'gone', 'claude-haiku-5-5')
  await spawn($, 'bad')
  const pane = await $.ui.mount(paneOn('terminal'))
  await pane.select({ key: 'f-model', value: 'haiku' })
  await end($, 'gone', 'answer')
  await command($, 'skyggn-clear')
  expect(await rowsOf(pane)).toEqual(['bad'])

  // A second agent, in another state: with one state alone there is no show menu to set.
  await spawn($, 'tidy')
  await end($, 'tidy', 'answer')
  await pane.select({ key: 'f-state', value: 'failed' })
  await end($, 'bad', 'error')
  await command($, 'skyggn')
  expect((await pane.find({ key: 'f-state' }))?.props?.value).toBe('failed')
  expect(await openOf(pane)).toEqual(['bad'])
  await pane.unmount()
})

test('a filter that hides the quiet agent is lifted too', { options: { quietMinutes: 0.1 } }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'slow')
  // One that has finished, so the show menu has a second state to offer.
  await spawn($, 'tidy')
  await end($, 'tidy', 'answer')
  await clock.advance(7 * SECOND)
  const pane = await $.ui.mount(paneOn('terminal'))
  await pane.select({ key: 'f-state', value: 'finished' })
  expect(await rowsOf(pane)).toEqual(['tidy'])
  await command($, 'skyggn')
  expect((await pane.find({ key: 'f-state' }))?.props?.value).toBe('all')
  expect(await openOf(pane)).toEqual(['slow'])
  await pane.unmount()
})

test('a filter that hides a failed task is lifted too', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'live')
  // An agent of another family, so the model menu has a second one to offer.
  await spawn($, 'other')
  await step($, 'other', 'claude-haiku-5-5')

  const pane = await $.ui.mount(paneOn('terminal'))
  for (const [key, value] of [['f-state', 'live'], ['f-model', 'sonnet']] as const) {
    await clock.advance(SECOND)
    await failTask($, `job-${key}`)
    await pane.select({ key, value })
    expect(await pane.find({ type: 'Text', text: `job-${key}` })).toBeUndefined()
    await command($, 'skyggn')
    expect((await pane.find({ key }))?.props?.value).toBe('all')
    expect(await pane.find({ type: 'Text', text: `job-${key}` })).toBeDefined()
  }
  await pane.unmount()
})

// ---------- seen, in the demo and out of it ----------

test('the demo keeps a seen mark of its own', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'real-bad')
  await end($, 'real-bad', 'error')
  const band = await $.ui.mount(bandOn('terminal'))

  // A look at the demo's failures is not a look at the real one.
  await command($, 'skyggn-demo', 'mixed')
  expect(await needOf(band)).toBe('✕ 2 failed')
  await command($, 'skyggn')
  expect(await needOf(band)).toBe('◌ Draft release… quiet 4m')
  expect(await seenOf(band)).toBe('2 failed')
  await command($, 'skyggn-demo', 'off')
  expect(await needOf(band)).toBe('✕ real-bad failed')
  expect(await seenOf(band)).toBeUndefined()

  // And the other way round: a demo loaded after a real look starts unseen.
  await command($, 'skyggn')
  expect(await needOf(band)).toBeUndefined()
  expect(await seenOf(band)).toBe('1 failed')
  await command($, 'skyggn-demo', 'failed')
  expect(await needOf(band)).toBe('✕ Run test suite failed')
  expect(await seenOf(band)).toBeUndefined()
  await band.unmount()
})

test('a press in a demo opens the demo\'s row, and writes nothing to the real list of open rows', async ($, on) => {
  engine(on)
  const writes: unknown[] = []
  on('state.set', { plugin: 'skyggn', key: 'open' }, (_: any, e: any, next: any) => {
    writes.push(e.value)
    return next(e)
  })
  await start($)
  await spawn($, 'real-one')
  const ui = await $.ui.mount(paneOn('terminal'))
  await command($, 'skyggn-demo', 'failed')
  await command($, 'skyggn')
  expect(await openOf(ui)).toEqual(['demo-tests'])
  expect(writes).toEqual([])
  await command($, 'skyggn-demo', 'off')
  expect(await openOf(ui)).toEqual([])
  // The same press on the real pane is what writes there.
  await ui.press({ key: 'ao-real-one' })
  expect(await openOf(ui)).toEqual(['real-one'])
  expect(writes).toEqual([['real-one']])
  await ui.unmount()
})

test('a demo loaded again starts unseen', async ($, on) => {
  engine(on)
  await start($)
  const band = await $.ui.mount(bandOn('terminal'))
  await command($, 'skyggn-demo', 'mixed')
  await command($, 'skyggn')
  expect(await needOf(band)).not.toBe('✕ 2 failed')
  expect(await seenOf(band)).toBe('2 failed')
  await command($, 'skyggn-demo', 'mixed')
  expect(await needOf(band)).toBe('✕ 2 failed')
  expect(await seenOf(band)).toBeUndefined()
  await band.unmount()
})

// ---------- why ----------

for (const [cols, isShown] of [[39, false], [55, false], [56, true], [100, true]] as const) {
  test(`at ${cols} cells a failed row ${isShown ? 'says why beside its name' : 'keeps why for when it is opened'}`, async ($, on) => {
    engine(on)
    await start($)
    await command($, 'skyggn-demo', 'mixed')
    const pane = await $.ui.mount(paneAt(cols))
    for (const [id, why] of [['demo-tests', 'API error'], ['demo-wf-2', 'context full']] as const) {
      const beside = await pane.find({ type: 'Text', text: why })
      expect(beside === undefined, `${id} at ${cols}`).toBe(!isShown)
      if (isShown) expect(beside?.props?.dimColor).toBe(true)
      const row = rowText(await pane.drawn(), `a-${id}`)
      expect(cells(row) <= cols, `${id} fits ${cols}`).toBe(true)
      expect(row.includes(` ${why} `), `${id} at ${cols}: ${row}`).toBe(isShown)

      // Opened, why is the first line, ahead of the summary.
      await pane.press({ key: `ao-${id}` })
      const lines = unfolded(await pane.drawn(), id)
      expect(lines[0]?.text.trim()).toBe(why)
      expect(summaryOf(lines.slice(1))).toMatch(/ steps · failed$/)
      // And said once: the open row leaves it off, its place clear, so no figure moves.
      const open = rowText(await pane.drawn(), `a-${id}`)
      expect(open.includes(why), `${id} open at ${cols}: ${open}`).toBe(false)
      expect(open).toBe(row.replace('▸', '▾').replace(why, ' '.repeat(why.length)))
    }
    await pane.unmount()
  })
}

test('a real failed agent says the why it was stored with, and only a failed one does', async ($, on) => {
  engine(on)
  // Every card is stored with a reason here, as one left on an agent that went on to run again would be.
  storeWhy(on, 'context full', () => true)
  await start($)
  for (const id of ['bad', 'fine', 'live']) await spawn($, id)
  await end($, 'bad', 'error')
  await end($, 'fine', 'answer')

  const pane = await $.ui.mount(paneOn('terminal'))
  await pane.press({ key: 'done-toggle' })
  const closed = await pane.drawn()
  expect(rowText(closed, 'a-bad')).toMatch(/^✕ ▸ bad context full +sonnet /)
  expect(rowText(closed, 'a-fine')).toMatch(/^✓ {3}▸ fine +sonnet /)
  expect(rowText(closed, 'a-live')).toMatch(/^● ▸ live +sonnet /)

  for (const id of ['bad', 'fine', 'live']) await pane.press({ key: `ao-${id}` })
  const drawn = await pane.drawn()
  // The why first, then what it was asked, then the summary.
  const [first, , third] = unfolded(drawn, 'bad')
  expect(first?.text).toBe('    context full')
  expect(first?.props.color).toBe('#ff6b81')
  expect(third?.text).toMatch(/ steps · failed$/)
  expect(unfolded(drawn, 'fine')[1]?.text).toMatch(/ steps · done$/)
  expect(unfolded(drawn, 'live')[1]?.text).toMatch(/ steps · running$/)
  await pane.unmount()
})

test('a long why is cut to the room the row has left', async ($, on) => {
  engine(on)
  const why = `refused: ${'x'.repeat(40)}`
  storeWhy(on, why)
  await start($)
  await spawn($, 'bad')
  await end($, 'bad', 'error')

  for (const cols of [56, 64, 100]) {
    const pane = await $.ui.mount(paneAt(cols))
    const row = rowText(await pane.drawn(), 'a-bad')
    expect(cells(row) <= cols, `${cells(row)} cells at ${cols}`).toBe(true)
    if (cols < 100) expect(row).toMatch(/^✕ ▸ bad refused: x+… sonnet /)
    else expect(row).toContain(` ${why} `)
    // Opened, it is there whole.
    await pane.press({ key: 'ao-bad' })
    expect(unfolded(await pane.drawn(), 'bad')[0]?.text).toBe(`    ${why}`)
    await pane.press({ key: 'ao-bad' })
    await pane.unmount()
  }
})
