// Whether an agent is working, held or over: what the session's agent list says of it, the time
// a resumed agent leaves out, a loop of parents, and what ended a failed run.
import { expect, mock, test } from 'claude-code/testing'

import { readTree } from '../mod/hooks/scenarios'
import type { Card } from '../mod/types'
import { bandOn, paneOn, start } from './harness'
import { paneLayers } from './picture-layers'

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

// One agent as the session's list gives it. Its description is its id unless the test says.
type Listed = { id: string; status: string; description?: string; type?: string; parentId?: string; name?: string }

// What the engine beneath answers, as the test sets it while it runs: the agent list (or a
// refusal to give one), and why each response stopped (null: none arrived). `duringStep` and
// `duringTool` run while a request or a tool call is under way.
type World = { listed: Listed[]; isListRefused: boolean; stop: string | null; steps: number; duringStep?: () => Promise<void> | void; duringTool?: () => void }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any) {
  const world: World = { listed: [], isListRefused: false, stop: 'end_turn', steps: 0 }
  const clock = mock.clock(on, { now: 1_000_000 })
  on('command.register', () => ({ value: { command: 'skyggn' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.list', () => (world.isListRefused ? { deny: 'not now' } : { value: world.listed.map(a => ({ description: a.id, type: 'general-purpose', ...a })) }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('tool.call', () => {
    world.duringTool?.()
    return { result: {} }
  })
  // A new agent's id is its description. A resume names the agent it wakes, whatever it is described as.
  on('agent.spawn', (_: any, e: any) => ({ model: 'claude-sonnet-5-5', agentId: e.resume?.agentId ?? e.description }))
  on('turn.step', async function* (_: any, e: any) {
    world.steps++
    await world.duringStep?.()
    const usage = world.stop === null ? null : { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: e.model }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: world.stop, usage }
  })
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  return { clock, world }
}

// The cards as the mod last wrote them, and how often it wrote. While `isRefusing`, each write
// is refused instead.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function kept(on: any) {
  const seen = { cards: {} as Record<string, Card>, writes: 0, isRefusing: false, refused: 0 }
  on('state.set', { plugin: 'skyggn', key: 'cards' }, (_: any, e: any, next: any) => {
    if (seen.isRefusing) {
      seen.refused++
      return { deny: 'refused by the test' }
    }
    seen.writes++
    // A tagged value crosses as { shape, value }.
    seen.cards = e.value.value
    return next(e)
  })
  return seen
}

const spawn = ($: any, description: string, extra: object = {}) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...extra,
  })

// The engine's word that an agent that had ended runs again: a spawn that names it.
const resume = ($: any, agentId: string, extra: object = {}) => spawn($, agentId, { resume: { agentId, prompt: 'carry on' }, ...extra })

// One request of an agent's, read to its end: what the whole chain answered.
async function step($: any, agentId: string) {
  const stream = $.turn.step({ turnId: `t-${agentId}`, index: 0, model: 'claude-sonnet-5-5', messageCount: 3, agentId })
  for (;;) {
    const piece = await stream.next()
    if (piece.done) return piece.value
  }
}

const end = ($: any, agentId: string, reason: string, refusal?: { category: string | null; explanation: string | null }) =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: reason === 'aborted', reason, ...(refusal ? { refusal } : {}) })

// Everything a drawing shows as text, one line per element.
const textOf = async (ui: { drawn: () => Promise<unknown> }) => readTree(await ui.drawn()).texts.join('\n')

// The pane as it draws right now. A pane left mounted is drawn again only when something asks.
async function paneText($: any, surface: 'terminal' | 'desktop' = 'terminal'): Promise<string> {
  const pane = await $.ui.mount(paneOn(surface))
  const text = await textOf(pane)
  await pane.unmount()
  return text
}

// A row's time: the cell after its name, its model's family and its tokens.
const timeOf = (text: string, name: string) => new RegExp(`▸ ${name}\\n.*\\n.*\\n(.*)`).exec(text)?.[1]

const has = (card: Card | undefined, field: keyof Card) => card !== undefined && field in card

// ---------- the list's word: waiting ----------

// Half a minute of ticks, each one a draw of the band and the pane: too many for a busy machine in a test's usual five seconds.
test('an agent the list calls waiting is never quiet, and is quiet again once the list calls it running', { options: { quietMinutes: 0.1 }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  const seen = kept(on)
  world.listed = [{ id: 'held', status: 'waiting' }]
  await start($)
  await spawn($, 'held')
  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  const before = seen.writes
  // Silent for far longer than the six seconds that make an agent quiet.
  await clock.advance(30 * SECOND)
  expect(seen.cards.held?.waiting).toBe(true)
  // The list's word is written when it changes, not each second it is read.
  expect(seen.writes).toBe(before + 1)
  expect(await band.find({ type: 'Text', text: /quiet/ })).toBeUndefined()
  expect((await band.find({ type: 'Text', text: /live/ }))?.text).toBe('1 agent live')
  // Drawn with the mark of any running agent.
  expect(await textOf(pane)).toContain('●')
  expect(await textOf(pane)).not.toContain('◌')

  world.listed = [{ id: 'held', status: 'running' }]
  await clock.advance(SECOND)
  expect(has(seen.cards.held, 'waiting')).toBe(false)
  expect(seen.writes).toBe(before + 2)
  expect(await band.find({ type: 'Text', text: /quiet/ })).toBeDefined()
  expect(await textOf(pane)).toContain('◌')
  await band.unmount()
  await pane.unmount()
})

// An agent that answers while a background shell of its own still runs is not over: the engine
// wakes it when the shell ends, and only then does it report. At the end of that first turn the
// session's list already calls it waiting.
test('an agent that answers while the list calls it waiting is held, not finished', { options: { quietMinutes: 0.1 }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  const seen = kept(on)
  await start($)
  await spawn($, 'parked')
  await step($, 'parked')
  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))

  world.listed = [{ id: 'parked', status: 'waiting' }]
  await end($, 'parked', 'answer')
  expect(seen.cards.parked).toMatchObject({ status: 'running', endedAt: 0, waiting: true })
  expect((await band.find({ type: 'Text', text: /live/ }))?.text).toBe('1 agent live')
  expect(await pane.find({ key: 'ao-parked' })).toBeDefined()
  expect(await pane.find({ key: 'done-toggle' })).toBeUndefined()
  await clock.advance(30 * SECOND)
  expect(await band.find({ type: 'Text', text: /quiet/ })).toBeUndefined()
  expect(await textOf(pane)).toContain('●')

  // Woken: it runs a turn of its own, and that turn's end is its end.
  world.listed = [{ id: 'parked', status: 'running' }]
  await step($, 'parked')
  world.listed = [{ id: 'parked', status: 'completed' }]
  await end($, 'parked', 'answer')
  expect(seen.cards.parked).toMatchObject({ status: 'done', endedAt: clock.now() })
  expect(has(seen.cards.parked, 'waiting')).toBe(false)
  // It was never over in between, so no time is left out of how long it ran.
  expect(has(seen.cards.parked, 'pausedMs')).toBe(false)
  expect(await band.find({ type: 'Text', text: /live/ })).toBeUndefined()
  expect((await band.find({ type: 'Text', text: /done/ }))?.text).toMatch(/1 done/)
  expect(await pane.find({ key: 'done-toggle' })).toBeDefined()
  await band.unmount()
  await pane.unmount()
})

// The answer is the last that was heard of a held agent. Once the list calls it running again,
// its silence is counted from there, not from whatever it did before it answered.
test('an agent held at its answer was last heard from at that answer', { options: { quietMinutes: 0.1 } }, async ($, on) => {
  const { clock, world } = engine(on)
  const seen = kept(on)
  await start($)
  await spawn($, 'parked')
  const band = await $.ui.mount(bandOn('terminal'))
  // Four seconds with no event: two short of quiet.
  await clock.advance(4 * SECOND)
  world.listed = [{ id: 'parked', status: 'waiting' }]
  await end($, 'parked', 'answer')
  expect(seen.cards.parked).toMatchObject({ status: 'running', waiting: true, lastSeenAt: clock.now() })

  // Woken, with no word from it yet: four seconds after its answer it is not quiet, though eight
  // have passed since its spawn. Three more and it is.
  world.listed = [{ id: 'parked', status: 'running' }]
  await clock.advance(4 * SECOND)
  expect(has(seen.cards.parked, 'waiting')).toBe(false)
  expect(await band.find({ type: 'Text', text: /quiet/ })).toBeUndefined()
  await clock.advance(3 * SECOND)
  // Counted from its spawn it would read 10s, by the clock the band draws by, five seconds a step.
  expect((await band.find({ key: 'skyggn-need' }))?.props?.label).toBe('◌ parked quiet 6s')
  await band.unmount()
})

for (const [listed, status, mark] of [['completed', 'done', '✓'], ['failed', 'failed', '✕'], ['killed', 'stopped', '■']] as const) {
  test(`a held agent the list calls ${listed} shows as ${status}`, async ($, on) => {
    const { clock, world } = engine(on)
    const seen = kept(on)
    await start($)
    await spawn($, 'parked')
    world.listed = [{ id: 'parked', status: 'waiting' }]
    await end($, 'parked', 'answer')
    await clock.advance(5 * SECOND)
    expect(seen.cards.parked?.status).toBe('running')

    world.listed = [{ id: 'parked', status: listed }]
    await clock.advance(SECOND)
    expect(seen.cards.parked).toMatchObject({ status, endedAt: clock.now() })
    expect(has(seen.cards.parked, 'waiting')).toBe(false)
    // Only a turn's own end says why a run failed.
    expect(has(seen.cards.parked, 'why')).toBe(false)
    const pane = await $.ui.mount(paneOn('terminal'))
    // A done or stopped agent folds away; a failed one stays a row.
    if (await pane.find({ key: 'done-toggle' })) await pane.press({ key: 'done-toggle' })
    expect(await textOf(pane)).toContain(mark)
    await pane.unmount()
  })
}

test('a held agent the list then calls idle is over, as it answered', async ($, on) => {
  const { clock, world } = engine(on)
  const seen = kept(on)
  await start($)
  await spawn($, 'parked')
  await spawn($, 'busy')
  world.listed = [{ id: 'parked', status: 'waiting' }, { id: 'busy', status: 'idle' }]
  await end($, 'parked', 'answer')
  await clock.advance(2 * SECOND)
  expect(seen.cards.parked?.status).toBe('running')

  world.listed = [{ id: 'parked', status: 'idle' }, { id: 'busy', status: 'idle' }]
  await clock.advance(SECOND)
  expect(seen.cards.parked).toMatchObject({ status: 'done', endedAt: clock.now() })
  expect(has(seen.cards.parked, 'waiting')).toBe(false)
  // An agent the list calls idle that was never held is left as it was.
  expect(seen.cards.busy?.status).toBe('running')
})

test('an answered turn is held on the list\'s word alone', async ($, on) => {
  const { world } = engine(on)
  const seen = kept(on)
  await start($)
  for (const id of ['held', 'broke', 'halted', 'unlisted', 'unread']) await spawn($, id)
  // A workflow's agents are never listed.
  await spawn($, 'w1', { workflow: { runId: 'wf_1', agentIndex: 1 } })
  world.listed = ['held', 'broke', 'halted', 'unread'].map(id => ({ id, status: 'waiting' }))

  // What ended an earlier run of it says nothing about one the engine holds.
  await end($, 'held', 'error')
  expect(seen.cards.held?.why).toBe('API error')
  await end($, 'held', 'answer')
  expect(seen.cards.held).toMatchObject({ status: 'running', endedAt: 0, waiting: true })
  expect(has(seen.cards.held, 'why')).toBe(false)
  // A turn that failed or was stopped is over, whatever the list says.
  await end($, 'broke', 'error')
  await end($, 'halted', 'aborted')
  expect(seen.cards.broke).toMatchObject({ status: 'failed', why: 'API error' })
  expect(seen.cards.halted?.status).toBe('stopped')
  // So is the turn of an agent the list does not name.
  await end($, 'unlisted', 'answer')
  await end($, 'w1', 'answer')
  expect(seen.cards.unlisted?.status).toBe('done')
  expect(seen.cards.w1?.status).toBe('done')
  // And one that ends while the list cannot be read: its end is kept, and the turn goes on.
  world.isListRefused = true
  expect(await end($, 'unread', 'answer')).toEqual({ text: '' })
  expect(seen.cards.unread?.status).toBe('done')
  for (const id of ['broke', 'halted', 'unlisted', 'w1', 'unread']) expect(has(seen.cards[id], 'waiting'), id).toBe(false)
})

// ---------- the list's word: who started an agent ----------

const BEL = '\u0007'

test('an agent adopted from the list takes its parent, and its name when it has no description', async ($, on) => {
  const { clock, world } = engine(on)
  const seen = kept(on)
  world.listed = [
    { id: 'lead', status: 'running' },
    { id: 'kid', status: 'running', description: '', name: `sc${BEL}out\n ${'x'.repeat(100)}`, parentId: 'lead' },
    { id: 'named', status: 'running', description: 'Audit auth', name: 'auditor', parentId: 'lead' },
    { id: 'top', status: 'running' },
  ]
  await start($)
  await spawn($, 'lead')
  // No spawn was heard for these: each is first seen at a step.
  for (const id of ['kid', 'named', 'top']) await step($, id)
  await clock.advance(SECOND)

  expect(seen.cards.kid).toMatchObject({ spawned: true, parentId: 'lead' })
  // A name is a model's word: cleaned, and cut to a label's length.
  expect(seen.cards.kid?.label).toBe(`scout ${'x'.repeat(73)}…`)
  expect(seen.cards.named).toMatchObject({ label: 'Audit auth', parentId: 'lead' })
  expect(seen.cards.top).toMatchObject({ label: 'top', parentId: '' })

  const pane = await $.ui.mount(paneOn('terminal'))
  expect((await pane.find({ key: 'ao-named' }))?.props?.label).toContain('└')
  expect((await pane.find({ key: 'ao-top' }))?.props?.label).not.toContain('└')
  await pane.unmount()
})

// ---------- an ended agent that runs again ----------

const WAKES: [string, ($: any, id: string) => Promise<unknown>][] = [['a spawn that resumes it', resume], ['a step', step]]

for (const [how, wake] of WAKES) {
  // No session is started here, so nothing ticks each second and three hours pass at once.
  test(`an agent that ends at +2 minutes and runs again at +3 hours, by ${how}, reads two minutes and then grows`, async ($, on) => {
    const { clock, world } = engine(on)
    const seen = kept(on)
    // How it stands while a request of its own is out.
    const during: (string | undefined)[] = []
    world.duringStep = () => {
      during.push(seen.cards.back?.status)
    }
    await spawn($, 'early')
    await clock.advance(MINUTE)
    await spawn($, 'back')
    const startedAt = clock.now()
    await clock.advance(2 * MINUTE)
    await end($, 'back', 'answer')
    await clock.advance(3 * HOUR - 2 * MINUTE)
    expect(seen.cards.back).toMatchObject({ status: 'done', startedAt })

    await wake($, 'back')
    expect(seen.cards.back).toMatchObject({ status: 'running', endedAt: 0, startedAt, pausedMs: 3 * HOUR - 2 * MINUTE })
    // A step brings it back before its request goes out, not once the response is in.
    expect(during).toEqual(wake === step ? ['running'] : [])
    // The other agent has run for 3h01m. This one reads the two minutes it ran.
    const text = await paneText($)
    expect(timeOf(text, 'back')).toBe('2m')
    expect(timeOf(text, 'early')).toBe('3h01m')
    // It kept its start, so it stays where it was: after the agent that started before it.
    expect(text.indexOf('▸ early')).toBeGreaterThanOrEqual(0)
    expect(text.indexOf('▸ back')).toBeGreaterThan(text.indexOf('▸ early'))

    await clock.advance(MINUTE)
    expect(timeOf(await paneText($), 'back')).toBe('3m')

    // A second end and a second gap are left out too.
    await end($, 'back', 'answer')
    await clock.advance(HOUR)
    await wake($, 'back')
    expect(seen.cards.back?.pausedMs).toBe(4 * HOUR - 2 * MINUTE)
    expect(timeOf(await paneText($), 'back')).toBe('3m')
  })
}

test('a resume keeps an agent under the one that first started it', async ($, on) => {
  engine(on)
  const seen = kept(on)
  await start($)
  await spawn($, 'lead')
  await spawn($, 'kid', { parentAgentId: 'lead' })
  await spawn($, 'other')
  await end($, 'kid', 'answer')
  // Woken from the main loop, which names no parent.
  await resume($, 'kid')
  expect(seen.cards.kid).toMatchObject({ status: 'running', parentId: 'lead' })
  await end($, 'kid', 'answer')
  // Woken from another agent's loop.
  await resume($, 'kid', { parentAgentId: 'other' })
  expect(seen.cards.kid).toMatchObject({ status: 'running', parentId: 'lead' })

  const pane = await $.ui.mount(paneOn('terminal'))
  expect((await pane.find({ key: 'ao-kid' }))?.props?.label).toContain('└')
  await pane.unmount()

  // An agent no spawn was heard for has no first parent: the loop that wakes it is the best word there is.
  await resume($, 'unseen', { parentAgentId: 'lead' })
  expect(seen.cards.unseen).toMatchObject({ status: 'running', parentId: 'lead', spawned: true })
  // It never stood ended here, so nothing is left out of its time.
  expect(has(seen.cards.unseen, 'pausedMs')).toBe(false)
})

// The engine describes a resumed agent it holds no description for as `(resumed)`.
test('a resume keeps the name and the run an agent was first given', async ($, on) => {
  engine(on)
  const seen = kept(on)
  await start($)
  await spawn($, 'Plan the migration')
  await spawn($, 'w1', { workflow: { runId: 'wf_1', agentIndex: 1 } })
  for (const id of ['Plan the migration', 'w1']) await end($, id, 'answer')

  for (const id of ['Plan the migration', 'w1']) await spawn($, '(resumed)', { resume: { agentId: id, prompt: 'carry on' } })
  expect(seen.cards['Plan the migration']).toMatchObject({ status: 'running', label: 'Plan the migration', runId: '' })
  // Woken with no word of its workflow, it is still that workflow's agent.
  expect(seen.cards.w1).toMatchObject({ status: 'running', label: 'w1', runId: 'wf_1' })
  expect(seen.cards['(resumed)']).toBeUndefined()

  const text = await paneText($)
  expect(text).toContain('▸ Plan the migration')
  expect(text).not.toContain('(resumed)')
  expect(text).toMatch(/⟁ workflow\n0\/1/)

  // An agent no spawn was heard for has no first name: what the resume calls it is the best word there is.
  await spawn($, 'Carry on the audit', { resume: { agentId: 'unseen', prompt: '' }, workflow: { runId: 'wf_1', agentIndex: 2 } })
  expect(seen.cards.unseen).toMatchObject({ status: 'running', label: 'Carry on the audit', runId: 'wf_1', spawned: true })
})

test('two agents that wake each other do not become each other\'s parent', async ($, on) => {
  engine(on)
  const seen = kept(on)
  await start($)
  await spawn($, 'first')
  await spawn($, 'second', { parentAgentId: 'first' })
  await end($, 'first', 'answer')
  // The second wakes the first: the spawn comes from the second's loop.
  await resume($, 'first', { parentAgentId: 'second' })
  expect(seen.cards.first?.parentId).toBe('')
  expect(seen.cards.second?.parentId).toBe('first')

  const pane = await $.ui.mount(paneOn('terminal'))
  expect((await pane.find({ key: 'ao-first' }))?.props?.label).not.toContain('└')
  expect((await pane.find({ key: 'ao-second' }))?.props?.label).toContain('└')
  await pane.unmount()
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`three agents in a loop of parents draw three rows [${surface}]`, async ($, on) => {
    engine(on)
    await start($, surface)
    // Each is spawned from the loop of the next, and the last from the loop of the first.
    await spawn($, 'a', { parentAgentId: 'b' })
    await spawn($, 'b', { parentAgentId: 'c' })
    await spawn($, 'c', { parentAgentId: 'a' })
    // One more hangs off the loop without being part of it, and one names itself.
    await spawn($, 'd', { parentAgentId: 'a' })
    await spawn($, 'e', { parentAgentId: 'e' })

    const pane = await $.ui.mount(paneOn(surface))
    const rows = (await pane.findAll({ type: 'Button' })).flatMap((b: { key?: string; text: string }) => (b.key?.startsWith('ao-') ? [b.text] : []))
    // No agent in the loop has a top to stand under, so each leads its own tree.
    expect(rows).toEqual(['▸ a', '└ ▸ d', '▸ b', '▸ c', '▸ e'])
    if (surface === 'desktop') {
      // A pillar's column in the hover layer for each.
      const { hover } = await paneLayers(pane, { layered: true })
      expect(String(hover).match(/class="pillar /g)).toHaveLength(5)
    }
    await pane.unmount()
    const band = await $.ui.mount(bandOn(surface))
    expect((await band.find({ type: 'Text', text: /live/ }))?.text).toBe('5 agents live')
    await band.unmount()
  })
}

// ---------- busy, and the stop reason, around a request ----------

test('each request starts with no tool running, whatever count was left', async ($, on) => {
  const { world } = engine(on)
  const seen = kept(on)
  await start($)
  await spawn($, 'a1')
  // The write that ends a tool call is refused, so the call stays counted as running.
  world.duringTool = () => {
    seen.isRefusing = true
  }
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a1' })
  seen.isRefusing = false
  world.duringTool = undefined
  expect(seen.cards.a1?.busy).toBe(1)

  // The count is put right before the request goes out, not after its response.
  let during: number | undefined
  world.duringStep = () => {
    during = seen.cards.a1?.busy
  }
  await step($, 'a1')
  expect(during).toBe(0)
  expect(seen.cards.a1?.busy).toBe(0)
})

test('a request going out is a sign of life, and one that then hangs is silence', { options: { quietMinutes: 0.1 } }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'a1')
  const band = await $.ui.mount(bandOn('terminal'))
  // Five seconds of silence: one short of quiet.
  await clock.advance(5 * SECOND)
  let release = () => {}
  const streaming = new Promise<void>(resolve => { release = resolve })
  world.duringStep = () => streaming
  const answered = step($, 'a1')
  // Three seconds into the request: eight since the agent was last heard before it.
  await clock.advance(3 * SECOND)
  expect(await band.find({ type: 'Text', text: /quiet/ })).toBeUndefined()
  // No response for longer than the quiet limit: that is the stall quiet exists to show.
  await clock.advance(4 * SECOND)
  expect(await band.find({ type: 'Text', text: /quiet/ })).toBeDefined()
  release()
  await answered
  await band.unmount()
})

test('the stop reason kept is that of the last response to arrive, and none while a request is out', async ($, on) => {
  const { world } = engine(on)
  const seen = kept(on)
  await start($)
  await spawn($, 'a1')
  world.stop = 'tool_use'
  await step($, 'a1')
  expect(seen.cards.a1?.lastStop).toBe('tool_use')

  // A request that brings no response: the reason of the one before does not stand in for it.
  const during: boolean[] = []
  world.duringStep = () => {
    during.push(has(seen.cards.a1, 'lastStop'))
  }
  world.stop = null
  await step($, 'a1')
  expect(during).toEqual([false])
  expect(has(seen.cards.a1, 'lastStop')).toBe(false)
  expect(seen.cards.a1?.steps).toBe(2)

  // A response made up by another mod may carry anything: it is kept short and clean.
  world.stop = `odd${BEL}\n ${'reason '.repeat(40)}`
  await step($, 'a1')
  expect(seen.cards.a1?.lastStop).toBe(`odd ${'reason '.repeat(5)}…`)
  expect(seen.cards.a1?.lastStop).toHaveLength(40)
})

test("a subagent's request goes out when the mod cannot write its cards, and its response comes back whole", async ($, on) => {
  const { world } = engine(on)
  const seen = kept(on)
  await start($)
  await spawn($, 'a1')
  let refusedBefore: number | undefined
  world.duringStep = () => {
    refusedBefore = seen.refused
  }
  seen.isRefusing = true
  const result = await step($, 'a1')
  seen.isRefusing = false
  expect(result).toMatchObject({ stopReason: 'end_turn', index: 0, turnId: 't-a1' })
  // The write ahead of the request was really refused, and the request was still made, once.
  expect(refusedBefore).toBe(1)
  expect(seen.refused).toBe(1)
  expect(world.steps).toBe(1)
})

// A workflow's agents are never listed, so only the stale limit can end one that went silent.
test('an agent presumed gone while its response streamed is back when the response ends, with its tool still counted', { options: { staleMinutes: 0.2 } }, async ($, on) => {
  const { clock, world } = engine(on)
  const seen = kept(on)
  await start($)
  await spawn($, 'w1', { workflow: { runId: 'wf_1', agentIndex: 1 } })
  let release = () => {}
  const streaming = new Promise<void>(resolve => { release = resolve })
  let call: Promise<unknown> | undefined
  world.duringStep = () => streaming
  const answered = step($, 'w1')
  // The response streams for longer than the twelve seconds an unlisted agent may stay silent.
  await clock.advance(15 * SECOND)
  expect(seen.cards.w1).toMatchObject({ status: 'stopped', presumed: true })
  expect(clock.now() - (seen.cards.w1?.endedAt ?? 0)).toBeGreaterThan(0)

  // Its last block asks for a tool, which the engine starts before the response has ended.
  world.duringTool = () => release()
  call = $.tool.call({ tool: 'Bash', command: 'sleep 1200', agentId: 'w1' })
  await answered
  await call
  expect(seen.cards.w1).toMatchObject({ status: 'running', endedAt: 0, steps: 1, tools: 1 })
  // It ran all along: it was only presumed gone, and none of that time is left out of its own.
  expect(has(seen.cards.w1, 'pausedMs')).toBe(false)
  expect(has(seen.cards.w1, 'presumed')).toBe(false)
})

// No poller ticks through the minutes here: the stale rule is the poller's, so a session is started.
test('the time an agent stood presumed gone is not taken off its time, and a real end still is', { options: { staleMinutes: 0.2 }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  const seen = kept(on)
  await start($)
  const startedAt = clock.now()
  for (const id of ['gone', 'over']) await spawn($, id)
  // One really ends. The other only falls silent, past the twelve seconds an unlisted agent may.
  await clock.advance(5 * SECOND)
  await end($, 'over', 'answer')
  await clock.advance(15 * SECOND)
  expect(seen.cards.gone).toMatchObject({ status: 'stopped', presumed: true })
  expect(has(seen.cards.over, 'presumed')).toBe(false)
  // Presumed gone, its time stands still, at the moment it was taken to have ended.
  const stoodAt = (seen.cards.gone?.endedAt ?? 0) - startedAt
  expect(stoodAt > 12 * SECOND && stoodAt <= 15 * SECOND, `${stoodAt}`).toBe(true)

  await clock.advance(40 * SECOND)
  await step($, 'gone')
  await step($, 'over')
  // Both run again after a minute. The one that never ended has run for all of it.
  expect(seen.cards.gone).toMatchObject({ status: 'running', endedAt: 0, startedAt })
  expect(has(seen.cards.gone, 'pausedMs')).toBe(false)
  expect(has(seen.cards.gone, 'presumed')).toBe(false)
  expect(seen.cards.over).toMatchObject({ status: 'running', pausedMs: 55 * SECOND })
  const text = await paneText($)
  expect(timeOf(text, 'gone')).toBe('1m')
  expect(timeOf(text, 'over')).toBe('5s')

  // Presumed gone once more, and then its turn really ends: that is an end, and nothing is presumed.
  await clock.advance(20 * SECOND)
  expect(seen.cards.gone).toMatchObject({ status: 'stopped', presumed: true })
  await end($, 'gone', 'answer')
  expect(seen.cards.gone).toMatchObject({ status: 'done', endedAt: clock.now() })
  expect(has(seen.cards.gone, 'presumed')).toBe(false)
})

// Only the stale rule presumes. The list's word that an agent is over is word of an end, as its
// own turn's is. Half a minute of ticks, each one a sweep: too many for a busy machine in a
// test's usual five seconds.
test('an agent the list calls completed has ended: resumed, the time in between is taken off, and nothing was presumed', { options: { staleMinutes: 0.2 }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  const seen = kept(on)
  await start($)
  const startedAt = clock.now()
  await spawn($, 'listed')
  world.listed = [{ id: 'listed', status: 'running' }]
  await clock.advance(5 * SECOND)
  // No end of a turn is heard for it: the list alone says it is over.
  world.listed = [{ id: 'listed', status: 'completed' }]
  await clock.advance(SECOND)
  expect(seen.cards.listed).toMatchObject({ status: 'done', endedAt: startedAt + 6 * SECOND })
  expect(has(seen.cards.listed, 'presumed')).toBe(false)
  // It stands ended for twice the twelve seconds an unlisted agent may stay silent.
  await clock.advance(24 * SECOND)
  expect(seen.cards.listed).toMatchObject({ status: 'done', endedAt: startedAt + 6 * SECOND })
  expect(has(seen.cards.listed, 'presumed')).toBe(false)

  // Resumed, it has run for its first six seconds, and not for the twenty-four it stood ended.
  world.listed = [{ id: 'listed', status: 'running' }]
  await resume($, 'listed')
  expect(seen.cards.listed).toMatchObject({ status: 'running', endedAt: 0, startedAt, pausedMs: 24 * SECOND })
  expect(has(seen.cards.listed, 'presumed')).toBe(false)
  expect(timeOf(await paneText($), 'listed')).toBe('6s')
})

test('a response cut short by a stop does not bring the stopped agent back', async ($, on) => {
  const { world } = engine(on)
  const seen = kept(on)
  await start($)
  await spawn($, 'a1')
  let release = () => {}
  const streaming = new Promise<void>(resolve => { release = resolve })
  let reached = () => {}
  const underWay = new Promise<void>(resolve => { reached = resolve })
  world.duringStep = () => {
    reached()
    return streaming
  }
  // No response arrives whole: the stop cuts it short.
  world.stop = null
  const answered = step($, 'a1')
  await underWay
  await end($, 'a1', 'aborted')
  expect(seen.cards.a1?.status).toBe('stopped')
  release()
  await answered
  expect(seen.cards.a1).toMatchObject({ status: 'stopped', steps: 1 })
  expect(has(seen.cards.a1, 'pausedMs')).toBe(false)
})

// ---------- what ended a failed run ----------

const REFUSED = { category: null, explanation: null }

test('a refused run says so, with the category when the API gave one', async ($, on) => {
  engine(on)
  const seen = kept(on)
  await start($)
  for (const id of ['plain', 'named', 'long', 'blank']) await spawn($, id)
  await end($, 'plain', 'refusal', REFUSED)
  await end($, 'named', 'refusal', { category: 'cyber', explanation: 'no' })
  // The category is the API's text: cleaned, and cut to 40.
  await end($, 'long', 'refusal', { category: `bio${BEL}\n\t ${'weapons '.repeat(30)}`, explanation: null })
  await end($, 'blank', 'refusal', { category: ` ${BEL}\n`, explanation: null })

  expect(seen.cards.plain).toMatchObject({ status: 'failed', why: 'refused' })
  expect(seen.cards.named).toMatchObject({ status: 'failed', why: 'refused: cyber' })
  expect(seen.cards.long?.why).toBe(`refused: bio ${'weapons '.repeat(4)}wea…`)
  expect(seen.cards.long?.why).toHaveLength('refused: '.length + 40)
  expect(seen.cards.blank?.why).toBe('refused')
})

test('a run an API error ended says context full when its last response stopped on the limit, else API error', async ($, on) => {
  const { world } = engine(on)
  const seen = kept(on)
  await start($)
  for (const id of ['full', 'plain', 'unasked', 'retried']) await spawn($, id)

  world.stop = 'model_context_window_exceeded'
  await step($, 'full')
  await end($, 'full', 'error')
  expect(seen.cards.full).toMatchObject({ status: 'failed', why: 'context full' })

  world.stop = 'tool_use'
  await step($, 'plain')
  await end($, 'plain', 'error')
  expect(seen.cards.plain).toMatchObject({ status: 'failed', why: 'API error' })

  // No request was ever made.
  await end($, 'unasked', 'error')
  expect(seen.cards.unasked).toMatchObject({ status: 'failed', why: 'API error' })

  // The limit stopped one response, then a later request died with no response: the limit is
  // not what ended the run.
  world.stop = 'model_context_window_exceeded'
  await step($, 'retried')
  world.stop = null
  await step($, 'retried')
  await end($, 'retried', 'error')
  expect(seen.cards.retried).toMatchObject({ status: 'failed', why: 'API error' })
})

for (const reason of ['answer', 'aborted'] as const) {
  test(`a turn that ends in ${reason} clears what ended the run before`, async ($, on) => {
    engine(on)
    const seen = kept(on)
    await start($)
    await spawn($, 'a1')
    await end($, 'a1', 'error')
    expect(seen.cards.a1?.why).toBe('API error')
    await end($, 'a1', reason)
    expect(seen.cards.a1?.status).toBe(reason === 'answer' ? 'done' : 'stopped')
    expect(has(seen.cards.a1, 'why')).toBe(false)
  })
}

test('a failure learned only from the agent list has no why, even after one that had', async ($, on) => {
  const { clock, world } = engine(on)
  const seen = kept(on)
  await start($)
  for (const id of ['fresh', 'stepped', 'resumed']) await spawn($, id)
  await end($, 'stepped', 'refusal', REFUSED)
  await end($, 'resumed', 'error')
  expect(seen.cards.stepped?.why).toBe('refused')
  expect(seen.cards.resumed?.why).toBe('API error')

  // An agent that runs again no longer says what ended it before.
  await step($, 'stepped')
  await resume($, 'resumed')
  for (const id of ['stepped', 'resumed']) {
    expect(seen.cards[id]?.status, id).toBe('running')
    expect(has(seen.cards[id], 'why'), id).toBe(false)
  }

  world.listed = ['fresh', 'stepped', 'resumed'].map(id => ({ id, status: 'failed' }))
  await clock.advance(SECOND)
  for (const id of ['fresh', 'stepped', 'resumed']) {
    expect(seen.cards[id]?.status, id).toBe('failed')
    expect(has(seen.cards[id], 'why'), id).toBe(false)
  }
})
