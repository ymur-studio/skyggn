// What each agent was asked, is at and found: taken from the events the mod already hears,
// cleaned and cut, kept in session state and nowhere else, and forgotten with the agent.
import { expect, mock, test } from 'claude-code/testing'

import { readTree } from '../mod/hooks/scenarios'
import type { Card } from '../mod/types'
import { command, keyed, laid, paneOn, start } from './harness'

const SECOND = 1000
const MINUTE = 60 * SECOND
const BEL = '\u0007'

// What the engine beneath answers, as the test sets it: each response's words, the report a turn
// hands back, the agent list, and a tool call that stays open while `duringTool` waits.
type World = { answer: string; report: string; listed: { id: string; status: string }[]; duringTool?: () => Promise<void> | void; duringStep?: () => Promise<void> | void; chunks: object[] }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any) {
  const world: World = { answer: '', report: '', listed: [], chunks: [] }
  const clock = mock.clock(on, { now: 10_000_000 })
  on('command.register', () => ({ value: { command: 'skyggn' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', () => ({ value: undefined }))
  on('agent.list', () => ({ value: world.listed.map(a => ({ description: a.id, type: 'general-purpose', ...a })) }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('tool.call', async () => {
    await world.duringTool?.()
    return { result: {} }
  })
  on('agent.spawn', (_: any, e: any) => ({ model: 'claude-sonnet-5-5', agentId: e.description }))
  on('turn.step', async function* (_: any, e: any) {
    for (const chunk of world.chunks) yield chunk
    await world.duringStep?.()
    const usage = { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: e.model }
    return { turnId: e.turnId, index: e.index, answer: world.answer, toolUses: [], stopReason: 'end_turn', usage }
  })
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  return { clock, world }
}

// What the mod last wrote under a key, and how often.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function writes(on: any, key: string) {
  const seen = { value: undefined as any, landed: 0 }
  on('state.set', { plugin: 'skyggn', key }, (_: any, e: any, next: any) => {
    const isTagged = typeof e.value?.shape === 'string' && 'value' in e.value
    seen.value = isTagged ? e.value.value : e.value
    seen.landed++
    return next(e)
  })
  return seen
}

// A store no plugin may use for this: what an agent said must not outlive the session.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function stored(on: any) {
  const keys: string[] = []
  on('store.set', (_: any, e: any, next: any) => {
    keys.push(String(e.key))
    return next(e)
  })
  return keys
}

const spawn = ($: any, description: string, prompt = 'go', extra: object = {}) =>
  $.agent.spawn({
    prompt, description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...extra,
  })

async function step($: any, agentId: string) {
  for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index: 0, model: 'claude-sonnet-5-5', messageCount: 3, agentId })) void _
}

const end = ($: any, agentId: string, reason: string, answer = '') =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer, durationMs: 1, isAborted: reason === 'aborted', reason })

// The lines an opened row draws as text, from its row down to the next row or the foot.
async function words(ui: any, id: string): Promise<string[]> {
  const kids = ((await ui.drawn()) as { children?: { type?: string; props?: Record<string, unknown> }[] }).children ?? []
  const from = kids.findIndex(el => el.props?.key === `a-${id}`) + 1
  const out: string[] = []
  for (const el of kids.slice(from)) {
    const key = String(el.props?.key ?? '')
    if (/^(a|r|t)-/.test(key) || key === 'foot' || key === 'done-group') break
    // A whole report's lines wrap, each in a Box that sets it in.
    if (el.type === 'Text' || key.startsWith(`l2f-${id}`) || key.startsWith(`l2s-${id}`)) out.push(laid(el))
  }
  return out
}

const pane = (surface: 'terminal' | 'desktop' = 'terminal') => paneOn(surface)
// The terminal's pane as a 110-column terminal docks it.
const dock = () => ({ ...paneOn('terminal'), props: { ...paneOn('terminal').props, bodyColumns: 39 } })

test('an opened row says what its agent was asked, dim, and not when that is only its name', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'a1', 'Find every caller of parse() and list them')
  await spawn($, 'same', 'same')
  await spawn($, 'none', '')
  const ui = await $.ui.mount(pane())
  for (const id of ['a1', 'same', 'none']) await ui.press({ key: `ao-${id}` })
  expect((await words(ui, 'a1'))[0]).toBe('    asked  Find every caller of parse() and list them')
  const asked = readTree(await ui.drawn()).texts.filter(text => text.includes('asked'))
  expect(asked).toHaveLength(1)
  expect((await ui.find({ type: 'Text', text: /asked {2}Find/ }))?.props?.dimColor).toBe(true)
  await ui.unmount()
})

test('a live agent says what it last said, and a response with no words leaves the last ones', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'a1')
  world.answer = 'Reading the three files now.'
  await step($, 'a1')
  world.answer = ''
  await step($, 'a1')
  const ui = await $.ui.mount(pane())
  await ui.press({ key: 'ao-a1' })
  expect(await words(ui, 'a1')).toContain('    said  Reading the three files now.')
  world.answer = 'Two of them call it.'
  await step($, 'a1')
  expect(await words(ui, 'a1')).toContain('    said  Two of them call it.')
  await ui.unmount()
})

test('what a model wrote is cleaned and cut before it is kept: the task to 240, the words to 200, the report to 2,000', async ($, on) => {
  const { world } = engine(on)
  const cards = writes(on, 'cards')
  const reports = writes(on, 'reports')
  await start($)
  const hostile = `bad${BEL}\r\n\u0000${'x'.repeat(40_000)}`
  await spawn($, 'a1', hostile)
  world.answer = hostile
  await step($, 'a1')
  await end($, 'a1', 'answer', `line one${BEL}\r\nline two\u0000\n\n\n\nline three\r${'y'.repeat(40_000)}`)
  const card = cards.value.a1 as Card
  expect(card.task).toHaveLength(240)
  expect(card.task?.startsWith('bad x')).toBe(true)
  expect(card.said).toHaveLength(200)
  expect(/[\u0000-\u001f]/.test(`${card.task}${card.said}`)).toBe(false)
  // A report keeps its lines, and no more than one blank line between two.
  const report = reports.value.a1 as string
  expect(report).toHaveLength(2000)
  expect(report.startsWith('line one\nline two\n\nline three\nyyy')).toBe(true)
  expect(/[\u0000-\u0009\u000b-\u001f]/.test(report)).toBe(false)
  // The report is in an atom of its own: the cards stay small.
  expect(JSON.stringify(cards.value)).not.toContain('line two')
  // And it all still draws.
  const ui = await $.ui.mount(pane())
  await ui.press({ key: 'done-toggle' })
  await ui.press({ key: 'ao-a1' })
  expect((await words(ui, 'a1'))[1]).toMatch(/^ {6}found {2}line one$/)
  await ui.unmount()
})

test('a finished agent says what it found: the first lines, and a fold for the rest', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'a1', 'Audit the parser')
  await end($, 'a1', 'answer', 'All good.\n\n- one\n- two\n- three\n- four')
  const ui = await $.ui.mount(pane())
  await ui.press({ key: 'done-toggle' })
  await ui.press({ key: 'ao-a1' })
  // Under the finished group, its lines are set in as its row is.
  expect((await words(ui, 'a1')).slice(0, 4)).toEqual(['      asked  Audit the parser', '      found  All good.', '      - one', '      - two'])
  expect((await ui.find({ key: 'ar-a1' }))?.props).toMatchObject({ plain: true, label: '▸ 2 more' })
  await ui.press({ key: 'ar-a1' })
  expect((await words(ui, 'a1')).slice(0, 6)).toEqual(['      asked  Audit the parser', '      found  All good.', '      - one', '      - two', '      - three', '      - four'])
  expect((await ui.find({ key: 'ar-a1' }))?.props?.label).toBe('▾ less')
  await ui.press({ key: 'ar-a1' })
  expect(await ui.find({ type: 'Text', text: /- three/ })).toBeUndefined()
  await ui.unmount()
})

test('a report written as one long paragraph wraps in a narrow pane, and folds what is past its first lines', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'a1', 'Audit the parser')
  const report = 'The parser drops the last token of every line that ends in a comment, so the final argument of each call there is lost before it reaches the checker.'
  await end($, 'a1', 'answer', report)
  const ui = await $.ui.mount(dock())
  await ui.press({ key: 'done-toggle' })
  await ui.press({ key: 'ao-a1' })
  const shown = await words(ui, 'a1')
  expect(shown.slice(1, 4)).toEqual(['      found  The parser drops the last', '      token of every line that ends in', '      a comment, so the final argument'])
  expect(shown.every(text => text.length <= 39)).toBe(true)
  expect((await ui.find({ key: 'ar-a1' }))?.props?.label).toBe('▸ 2 more')
  await ui.press({ key: 'ar-a1' })
  expect((await words(ui, 'a1')).join(' ').replace(/\s+/g, ' ')).toContain(`found ${report}`)
  await ui.unmount()
})

test('one long line of a report is folded too, though the report has no more lines than show', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'a1', 'Audit the parser')
  await end($, 'a1', 'answer', `Done.\n${'word '.repeat(30)}`)
  const ui = await $.ui.mount(dock())
  await ui.press({ key: 'done-toggle' })
  await ui.press({ key: 'ao-a1' })
  expect((await ui.find({ key: 'ar-a1' }))?.props?.label).toMatch(/^▸ \d+ more$/)
  await ui.unmount()
})

test('what a live agent last said wraps to two lines in a narrow pane, and folds the rest', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'a1')
  world.answer = 'billing.go runs to 4,200 lines, so I will read it in four parts and note each caller of charge() as I go.'
  await step($, 'a1')
  const ui = await $.ui.mount(dock())
  await ui.press({ key: 'ao-a1' })
  const shown = await words(ui, 'a1')
  expect(shown.slice(1, 3)).toEqual(['    said  billing.go runs to 4,200', '    lines, so I will read it in four'])
  expect((await ui.find({ key: 'ar-a1' }))?.props?.label).toBe('▸ 2 more')
  await ui.press({ key: 'ar-a1' })
  expect((await words(ui, 'a1')).join(' ').replace(/\s+/g, ' ')).toContain(`said ${world.answer}`)
  await ui.unmount()
})

test('a short report has no fold, and an agent that failed with no report says what it last said', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'ok', 'x')
  await end($, 'ok', 'answer', 'Done.')
  await spawn($, 'bad', 'y')
  world.answer = 'Hit the limit.'
  await step($, 'bad')
  await end($, 'bad', 'error')
  const ui = await $.ui.mount(pane())
  await ui.press({ key: 'done-toggle' })
  await ui.press({ key: 'ao-ok' })
  await ui.press({ key: 'ao-bad' })
  expect(await ui.find({ key: 'ar-ok' })).toBeUndefined()
  expect(await words(ui, 'ok')).toContain('      found  Done.')
  expect(await words(ui, 'bad')).toContain('    said  Hit the limit.')
  await ui.unmount()
})

test('a clear forgets what its agents said, and so does /skyggn-clear', async ($, on) => {
  engine(on)
  const reports = writes(on, 'reports')
  await start($)
  for (const id of ['a1', 'a2', 'live']) await spawn($, id)
  await end($, 'a1', 'answer', 'first')
  await end($, 'a2', 'answer', 'second')
  expect(Object.keys(reports.value)).toEqual(['a1', 'a2'])
  const ui = await $.ui.mount(pane())
  await ui.press({ key: 'done-clear' })
  expect(reports.value).toEqual({})
  await spawn($, 'a3')
  await end($, 'a3', 'answer', 'third')
  await command($, 'skyggn-clear')
  expect(reports.value).toEqual({})
  await ui.unmount()
})

test('no more than the newest 50 reports are kept', async ($, on) => {
  engine(on)
  const reports = writes(on, 'reports')
  await start($)
  for (let i = 0; i < 55; i++) {
    await spawn($, `a${i}`)
    await end($, `a${i}`, 'answer', `report ${i}`)
  }
  const ids = Object.keys(reports.value)
  expect(ids).toHaveLength(50)
  expect(ids[0]).toBe('a5')
  expect(ids.at(-1)).toBe('a54')
})

// What an earlier write left, as an earlier version would have: each value changed on its way down.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function landing(on: any, key: string, isOld: () => boolean, soil: (held: Record<string, any>) => Record<string, any>) {
  on('state.set', { plugin: 'skyggn', key }, (_: any, e: any, next: any) => {
    if (!isOld()) return next(e)
    const isTagged = typeof e.value?.shape === 'string' && 'value' in e.value
    const soiled = soil(isTagged ? e.value.value : e.value)
    return next({ ...e, value: isTagged ? { ...e.value, value: soiled } : soiled })
  })
}

test('a session start forgets reports with no agent, and cleans what an earlier version kept', async ($, on) => {
  engine(on)
  let isOld = true
  landing(on, 'cards', () => isOld, held => Object.fromEntries(Object.entries(held).map(([id, c]) => [id, { ...c, task: `do${BEL} it`, said: 'x'.repeat(500), now: { kind: 'odd', since: 1 } }])))
  landing(on, 'reports', () => isOld, held => ({ ...Object.fromEntries(Object.keys(held).map(id => [id, `kept${BEL}\r\nhere`])), gone: 'nobody' }))
  const cards = writes(on, 'cards')
  const reports = writes(on, 'reports')
  await start($)
  await spawn($, 'a1')
  await end($, 'a1', 'answer', 'whatever')
  expect(reports.value).toEqual({ a1: `kept${BEL}\r\nhere`, gone: 'nobody' })
  isOld = false
  await start($)
  expect(reports.value).toEqual({ a1: 'kept\nhere' })
  const card = cards.value.a1 as Card
  expect(card.task).toBe('do it')
  expect(card.said).toHaveLength(200)
  expect('now' in card).toBe(false)
  // Clean, nothing is written again.
  const landed = [cards.landed, reports.landed]
  await start($)
  expect([cards.landed, reports.landed]).toEqual(landed)
})

test('nothing an agent said goes to the store', async ($, on) => {
  const { world } = engine(on)
  const keys = stored(on)
  await start($)
  await spawn($, 'a1', 'a task')
  world.answer = 'words'
  await step($, 'a1')
  await end($, 'a1', 'answer', 'a report')
  const ui = await $.ui.mount(pane())
  await ui.press({ key: 'done-toggle' })
  await ui.press({ key: 'ao-a1' })
  await ui.unmount()
  expect(keys).toEqual([])
})

test('a tool call still open says how long it has run, twenty minutes too, and the last call once it returns', { timeoutMs: 30_000 }, async ($, on) => {
  const { world, clock } = engine(on)
  await start($)
  await spawn($, 'a1')
  await step($, 'a1')
  let release = () => {}
  const open = new Promise<void>(resolve => { release = resolve })
  let reached = () => {}
  const underWay = new Promise<void>(resolve => { reached = resolve })
  world.duringTool = () => {
    reached()
    return open
  }
  let ui = await $.ui.mount(pane())
  await ui.press({ key: 'ao-a1' })
  const call = $.tool.call({ tool: 'Bash', command: 'go test ./...', agentId: 'a1' })
  await underWay
  expect((await ui.find({ key: 'ad-a1' }))?.props?.label).toBe('▸ now  Bash  go test ./... · 0s')
  // Twenty minutes is 1,200 ticks of the poller. With no pane up they draw nothing, so the
  // test stays inside the engine's budget for a hook held open; the row stays open by its atom.
  await ui.unmount()
  await clock.advance(20 * MINUTE)
  ui = await $.ui.mount(pane())
  expect((await ui.find({ key: 'ad-a1' }))?.props?.label).toBe('▸ now  Bash  go test ./... · 20m')
  // A second call beside it: the age is the oldest's, the one that may be stuck.
  world.duringTool = undefined
  await $.tool.call({ tool: 'Read', file_path: '/x', agentId: 'a1' })
  expect((await ui.find({ key: 'ad-a1' }))?.props?.label).toBe('▸ now  Bash  go test ./... · 20m')
  release()
  await call
  expect((await ui.find({ key: 'ad-a1' }))?.props?.label).toBe('▸ last  Read  /x')
  await ui.unmount()
})

test('when the oldest of two open calls returns, the row names the one still open, and its age', { timeoutMs: 30_000 }, async ($, on) => {
  const { world, clock } = engine(on)
  await start($)
  await spawn($, 'a1')
  await step($, 'a1')
  // The first call returns at once; the second stays open until it is let go.
  let release = () => {}
  const open = new Promise<void>(resolve => { release = resolve })
  let first = () => {}
  const firstIn = new Promise<void>(resolve => { first = resolve })
  let second = () => {}
  const secondIn = new Promise<void>(resolve => { second = resolve })
  let letFirstGo = () => {}
  const firstHeld = new Promise<void>(resolve => { letFirstGo = resolve })
  let calls = 0
  world.duringTool = () => {
    calls++
    if (calls === 1) {
      first()
      return firstHeld
    }
    second()
    return open
  }
  const ui = await $.ui.mount(pane())
  await ui.press({ key: 'ao-a1' })
  const quick = $.tool.call({ tool: 'Read', file_path: '/quick', agentId: 'a1', tool_use_id: 'tu-read' })
  await firstIn
  await clock.advance(MINUTE)
  const slow = $.tool.call({ tool: 'Bash', command: 'sleep 1200', agentId: 'a1', tool_use_id: 'tu-bash' })
  await secondIn
  expect((await ui.find({ key: 'ad-a1' }))?.props?.label).toBe('▸ now  Read  /quick · 1m')
  letFirstGo()
  await quick
  await clock.advance(20 * MINUTE)
  expect((await ui.find({ key: 'ad-a1' }))?.props?.label).toBe('▸ now  Bash  sleep 1200 · 20m')
  release()
  await slow
  expect((await ui.find({ key: 'ad-a1' }))?.props?.label).toBe('▸ last  Bash  sleep 1200')
  await ui.unmount()
})

test('an agent the list calls waiting says so, and for how long', { timeoutMs: 30_000 }, async ($, on) => {
  const { world, clock } = engine(on)
  await start($)
  await spawn($, 'a1')
  world.answer = 'Started the build.'
  await step($, 'a1')
  world.listed = [{ id: 'a1', status: 'waiting' }]
  await clock.advance(2 * SECOND)
  // Held from the tick after the list said so, and told by the shown clock, five seconds a step.
  await clock.advance(2 * MINUTE + 5 * SECOND)
  const ui = await $.ui.mount(pane())
  await ui.press({ key: 'ao-a1' })
  expect(await words(ui, 'a1')).toContain('    waiting · 2m')
  expect((await words(ui, 'a1')).some(line => line.includes('said'))).toBe(false)
  await ui.unmount()
})

test('an agent held waiting that takes a stop says it is stopping, and not that it waits', async ($, on) => {
  const { world, clock } = engine(on)
  on('tool.call', { tool: 'TaskStop' }, () => ({ result: {} }))
  await start($)
  await spawn($, 'a1')
  world.answer = 'Started the build.'
  await step($, 'a1')
  world.listed = [{ id: 'a1', status: 'waiting' }]
  await clock.advance(2 * SECOND)
  const ui = await $.ui.mount(pane())
  await ui.press({ key: 'ao-a1' })
  expect((await words(ui, 'a1')).some(line => /^ {4}waiting · \d+s$/.test(line))).toBe(true)
  await ui.press({ key: 'as-a1' })
  await ui.press({ key: 'ay-a1' })
  const shown = await words(ui, 'a1')
  expect(shown.some(line => line.includes('waiting'))).toBe(false)
  expect(shown).toContain('    said  Started the build.')
  expect(shown.some(line => line.endsWith('· stopping'))).toBe(true)
  await ui.unmount()
})

// The engine charges code run per chunk against a ten-second budget, so a response's words are
// kept once, at its end, however long it streamed.
test('a response writes the cards as often whether it streams one chunk or two hundred', async ($, on) => {
  const { world } = engine(on)
  const cards = writes(on, 'cards')
  await start($)
  await spawn($, 'a1')
  world.answer = 'words'
  world.chunks = [{ kind: 'text', index: 0, text: 'w' }]
  let before = cards.landed
  await step($, 'a1')
  const once = cards.landed - before
  world.chunks = Array.from({ length: 200 }, () => ({ kind: 'text', index: 0, text: 'w' }))
  before = cards.landed
  await step($, 'a1')
  expect(cards.landed - before).toBe(once)
  expect(once).toBe(2)
})

test('the demo\'s agents have fake words, and no word of them reaches a real card', async ($, on) => {
  engine(on)
  const cards = writes(on, 'cards')
  const reports = writes(on, 'reports')
  await start($)
  await command($, 'skyggn-demo', 'nested')
  const ui = await $.ui.mount(pane())
  await ui.press({ key: 'ao-demo-plan' })
  await ui.press({ key: 'ao-demo-index' })
  const text = readTree(await ui.drawn()).texts.join('\n')
  expect(text).toMatch(/asked {2}Plan the move to Postgres 16/)
  expect(text).toMatch(/said {2}Two ALTER TABLE steps lock orders/)
  expect(text).toMatch(/found {2}Three indexes sit on tables the migration changes:/)
  expect(text).toContain('DEMO')
  expect(cards.landed).toBe(0)
  expect(reports.landed).toBe(0)
  expect(laid(keyed(await ui.drawn(), 'l2r-demo-index'))).toBe('        ▸ 2 more')
  await ui.unmount()
})
