// The band: one row that says what it counts, fitted to the terminal's width, ending in its open
// button, with what needs the person named before it; and the open button alone while the band is down.
import { expect, test } from 'claude-code/testing'

import { bandCells, cells, lookOf } from '../mod/hooks/register'
import type { Band } from '../mod/hooks/register'
import { STRIP_ALT } from '../mod/hooks/picture'
import { SCENARIOS, STEPS, demoCards, scenarioById } from '../mod/hooks/scenarios'
import type { Card, Run, Task, View } from '../mod/types'
import { bandOn, command, engine, keyed, laid, paneOn, start, stepReal } from './harness'

const SECOND = 1000
const MINUTE = 60 * SECOND
const NOW = 1_000_000
const QUIET = 3 * MINUTE
const WIDTHS = [40, 55, 64, 80, 100]
const RED = '#ff6b81'
const YELLOW = '#ffd36e'

type Drawn = { type?: string; props?: Record<string, unknown>; children?: unknown[] }

// A drawing as the terminal lays it out: a Box's children a gap apart, after its margin, and a
// real button in its brackets. The cells this takes are what the row costs.
function laidOut(node: unknown): string {
  if (typeof node === 'string') return node
  const el = (node ?? {}) as Drawn
  const props = el.props ?? {}
  const kids = (el.children ?? []).map(laidOut)
  if (el.type === 'Text') return kids.join('')
  if (el.type === 'Button') {
    const label = kids.length ? kids.join('') : String(props.label)
    return props.plain ? label : `[ ${label} ]`
  }
  return ' '.repeat(Number(props.marginLeft ?? 0)) + kids.join(' '.repeat(Number(props.columnGap ?? 0)))
}

const bandOf = async (ui: any): Promise<Drawn> => keyed(await ui.drawn(), 'skyggn-band') as Drawn
const rowOf = async (ui: any): Promise<string> => laidOut(await bandOf(ui))
const openOf = async (ui: any) => ui.find({ key: 'skyggn-open' })
const needOf = async (ui: any) => ui.find({ key: 'skyggn-need' })
const idleOf = async (ui: any): Promise<string> => laidOut(keyed(await ui.drawn(), 'skyggn-idle'))
const textsOf = async (ui: any): Promise<string[]> => (await ui.findAll({ type: 'Text' })).map((t: { text: string }) => t.text)

// Whether the drawing holds a Text that the terminal may cut short.
const holdsName = (node: unknown): boolean => {
  const el = (node ?? {}) as Drawn
  return el.props?.wrap === 'truncate-end' || (el.children ?? []).some(kid => typeof kid === 'object' && holdsName(kid))
}

// What keeps the terminal's row to one line: it never wraps, and every part is held to its
// width but a name, which is cut instead.
function staysOneRow(band: Drawn): string[] {
  const wrong: string[] = []
  const parts = (band.children ?? []) as Drawn[]
  if (band.props?.flexDirection !== 'row' || band.props?.flexWrap !== undefined) wrong.push('the band wraps')
  for (const part of parts) {
    if (part.type !== 'Box') wrong.push(`${laidOut(part)} is not in a Box`)
    else if (!holdsName(part) && part.props?.flexShrink !== 0) wrong.push(`${laidOut(part)} can shrink`)
    else if (holdsName(part) && part.props?.flexShrink !== undefined) wrong.push(`${laidOut(part)} cannot be cut`)
  }
  const last = parts[parts.length - 1]
  if (!keyed(last, 'skyggn-open') || last?.props?.flexShrink !== 0) wrong.push('the open button is not held at the end')
  if (/\s{3}|[\n\t]/.test(laidOut(band))) wrong.push('a part is empty or broken across lines')
  return wrong
}

const spawn = ($: any, description: string, extra: object = {}) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...extra,
  })

const end = ($: any, agentId: string, reason: 'answer' | 'aborted' | 'error') =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: reason === 'aborted', reason })

// A workflow of this name, with `count` agents named `<id>-1` onward.
async function workflow($: any, id: string, name: string, count: number) {
  await $.tool.call({ tool: 'Workflow', script: `export const meta = { name: '${name}' }`, tool_use_id: `tu-${id}` })
  for (let i = 1; i <= count; i++) await spawn($, `${id}-${i}`, { tool_use_id: `tu-${id}`, workflow: { runId: `wf_${id}`, agentIndex: i } })
}

// ---------- counting cells ----------

const ZWJ = '\u{200d}'
const EMOJI = '\u{fe0f}'

// Each sample with the cells the real engine gave it, read off a terminal it had drawn.
const MEASURED: [string, number][] = [
  ['abcd', 4], ['夜間監査', 8], ['カタカナ', 8], ['ひらがな', 8], ['「、。」', 8], ['한국어', 6], ['ＡＢ', 4], ['ｶﾀｶﾅ', 4], ['𠀀𠀁', 4],
  ['🚀', 2], ['⌚', 2], [`👩${ZWJ}👩${ZWJ}👧`, 2], ['👍\u{1f3fd}', 2], ['\u{1f1f3}\u{1f1f4}', 2], ['\u{1f1f3}', 1],
  ['\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}', 2], [`1${EMOJI}\u{20e3}`, 2], ['🚀\u{fe0e}', 2],
  ['❤', 1], [`❤${EMOJI}`, 2], ['☺', 1], [`☺${EMOJI}`, 2], [`©${EMOJI}`, 2],
  ['e\u{301}', 1], ['a\u{200b}b', 2], ['مرحبا', 5], ['สวัสดี', 4], ['नमस्ते', 4], ['𝒜𝒷', 2], ['─│', 2],
  ['·◈…✕◌⟁', 6], ['●✓■□▲▸▾└', 8],
]

test('cells counts what the terminal draws, not UTF-16 units', () => {
  for (const [sample, width] of MEASURED) expect(cells(sample), sample).toBe(width)
  expect(cells('')).toBe(0)
  // The lengths a string reports are the wrong ones.
  expect('夜間監査'.length).toBe(4)
  expect('🚀'.length).toBe(2)
  expect(`👩${ZWJ}👩${ZWJ}👧`.length).toBe(8)
})

// ---------- the row, as data ----------

const BASE = demoCards(scenarioById('nested')!, NOW, QUIET)['demo-plan']!
const card = (id: string, patch: Partial<Card> = {}): Card =>
  ({ ...BASE, id, label: id, parentId: '', runId: '', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, ...patch })
const doneAt = (id: string, patch: Partial<Card> = {}) => card(id, { status: 'done', endedAt: NOW - MINUTE, lastSeenAt: NOW - MINUTE, ...patch })
const failedAt = (id: string, endedAt: number, patch: Partial<Card> = {}) => card(id, { status: 'failed', endedAt, lastSeenAt: endedAt, ...patch })
const run = (id: string, name: string, startedAt = NOW - 5 * MINUTE): Run => ({ id, name, startedAt })
const task = (id: string, status: Task['status']): Task => ({ id, kind: 'shell', label: id, status, startedAt: NOW - 5 * MINUTE, endedAt: status === 'running' ? 0 : NOW - MINUTE })

const viewOf = (cards: Card[], more: { runs?: Run[]; tasks?: Task[]; seenAt?: number } = {}): View => ({
  cards: Object.fromEntries(cards.map(c => [c.id, c])), runs: Object.fromEntries((more.runs ?? []).map(r => [r.id, r])),
  tasks: Object.fromEntries((more.tasks ?? []).map(t => [t.id, t])),
  open: [], deep: [], stateFilter: 'all', modelFilter: 'all', sortBy: 'started', confirming: '', composing: '', seenAt: more.seenAt ?? 0,
})

const AT = { now: NOW, quietMs: QUIET, isDemo: false, realHidden: 0, look: lookOf('grid') }

// The row a band's data draws: the lead, each later cell behind its `·`, two cells, the need and
// two cells when there is one, the open button.
const drawn = (b: Band): string => `${[...b.lead.map(c => c.text), ...b.cells.map(c => `· ${c.text}`)].join(' ')}  ${b.need ? `[ ${b.need.text} ]  ` : ''}[ open ]`
const at = (v: View, room: number, more: Partial<typeof AT> = {}): string => drawn(bandCells(v, { ...AT, ...more }, room))

// Everything the band can say at once: two workflows, tasks, failures seen, real agents hidden.
const FULL = viewOf(
  [
    card('a1', { runId: 'wf-a' }), card('a2', { runId: 'wf-a' }), doneAt('a3', { runId: 'wf-a' }),
    card('b1', { runId: 'wf-b' }), doneAt('b2', { runId: 'wf-b', cacheRead: 829_000 }),
    card('solo'), doneAt('tidy'), failedAt('bad-1', NOW - 3 * MINUTE), failedAt('bad-2', NOW - 2 * MINUTE),
  ],
  { runs: [run('wf-a', 'nightly-audit', NOW - 9 * MINUTE), run('wf-b', 'deploy-check')], tasks: [task('t1', 'running'), task('t2', 'running'), task('t3', 'done')], seenAt: NOW - MINUTE },
)
const FULL_AT = { isDemo: true, realHidden: 1 }

test('with room to spare the band says everything, in one order', () => {
  expect(at(FULL, 200, FULL_AT)).toBe('◈ DEMO 4 agents live · 3 done · 2 failed · ⟁ nightly-audit 1/3 · ⟁ deploy-check 1/2 · 2 tasks · 829k tok · 1 real hidden  [ open ]')
})

// Which cells a row holds, by kind, so a row can be told from the one before it.
function kinds(row: string): string {
  return row.replace(/ {2}\[.*$/, '').split(' · ').map(cell =>
    / live$/.test(cell) ? 'live' : / done$/.test(cell) ? 'done' : / failed$/.test(cell) ? 'failed' : / workflows /.test(cell) ? 'merged'
      : /^⟁ \d+\/\d+$/.test(cell) ? 'bare' : /^⟁/.test(cell) ? 'named' : / tasks?$/.test(cell) ? 'tasks' : / tok$/.test(cell) ? 'tok' : / hidden$/.test(cell) ? 'hidden' : cell).join(' ')
}

test('too narrow, the band gives things up in a set order, and the open button, the live count and DEMO never go', () => {
  const steps: string[] = []
  for (let room = 140; room >= 31; room--) {
    const row = at(FULL, room, FULL_AT)
    expect(cells(row) <= room, `${cells(row)} cells in ${room}: ${row}`).toBe(true)
    expect(row.startsWith('◈ DEMO 4 agents live'), row).toBe(true)
    expect(row.endsWith('  [ open ]'), row).toBe(true)
    if (steps[steps.length - 1] !== kinds(row)) steps.push(kinds(row))
  }
  expect(steps).toEqual([
    'live done failed named named tasks tok hidden',
    'live done failed named named tasks hidden',
    'live done failed merged tasks hidden',
    'live failed merged tasks hidden',
    'live failed merged hidden',
    'live failed hidden',
    'live hidden',
    'live',
  ])
  // Narrower than the least it can say, it is drawn at its shortest and left to the terminal to cut.
  expect(at(FULL, 10, FULL_AT)).toBe('◈ DEMO 4 agents live  [ open ]')
})

test('workflow names are cut before they go, the longest first', () => {
  const rows = new Set<string>()
  for (let room = 129; room >= 91; room--) rows.add(at(FULL, room, FULL_AT).replace(/^.*failed · | · 2 tasks.*$/g, ''))
  expect([...rows]).toEqual([
    '⟁ nightly-audit 1/3 · ⟁ deploy-check 1/2',
    '⟁ nightly-aud… 1/3 · ⟁ deploy-check 1/2',
    '⟁ nightly-au… 1/3 · ⟁ deploy-che… 1/2',
    '⟁ nightly-a… 1/3 · ⟁ deploy-ch… 1/2',
    '⟁ nightly-… 1/3 · ⟁ deploy-c… 1/2',
    '⟁ nightly… 1/3 · ⟁ deploy-… 1/2',
    '⟁ nightl… 1/3 · ⟁ deploy… 1/2',
    '⟁ night… 1/3 · ⟁ deplo… 1/2',
    // Shorter than that a name says too little: several workflows become one count.
    '⟁ 2 workflows 2/5',
  ])
})

test('one workflow keeps its own count when its name has gone', () => {
  const v = viewOf([card('a1', { runId: 'wf-a' }), doneAt('a2', { runId: 'wf-a' }), doneAt('tidy')], { runs: [run('wf-a', 'nightly-audit')] })
  expect(at(v, 55)).toBe('◈ 1 agent live · 2 done · ⟁ nightly-audit 1/2  [ open ]')
  expect(at(v, 54)).toBe('◈ 1 agent live · 2 done · ⟁ nightly-aud… 1/2  [ open ]')
  expect(at(v, 48)).toBe('◈ 1 agent live · 2 done · ⟁ night… 1/2  [ open ]')
  expect(at(v, 47)).toBe('◈ 1 agent live · 2 done · ⟁ 1/2  [ open ]')
  expect(at(v, 40)).toBe('◈ 1 agent live · ⟁ 1/2  [ open ]')
  expect(at(v, 31)).toBe('◈ 1 agent live  [ open ]')
})

test('a workflow shows its progress and never a ✕: the failure is the need\'s to name', () => {
  const v = viewOf([card('a1', { runId: 'wf-a' }), doneAt('a2', { runId: 'wf-a' }), failedAt('Audit billing', NOW - MINUTE, { runId: 'wf-a' })], { runs: [run('wf-a', 'nightly-audit')] })
  expect(at(v, 100)).toBe('◈ 1 agent live · 1 done · ⟁ nightly-audit 2/3  [ ✕ Audit billing failed ]  [ open ]')
  // Seen, it is one count more, and still no mark on the workflow.
  expect(at({ ...v, seenAt: NOW }, 100)).toBe('◈ 1 agent live · 1 done · 1 failed · ⟁ nightly-audit 2/3  [ open ]')
})

test('a workflow with nothing live has left the band', () => {
  const v = viewOf([doneAt('a1', { runId: 'wf-a' }), doneAt('a2', { runId: 'wf-a' }), card('solo')], { runs: [run('wf-a', 'nightly-audit')] })
  expect(at(v, 100)).toBe('◈ 1 agent live · 2 done  [ open ]')
})

test('zero says nothing', () => {
  expect(at(viewOf([card('only')]), 100)).toBe('◈ 1 agent live  [ open ]')
  expect(at(viewOf([card('one'), card('two', { input: 1200 })]), 100)).toBe('◈ 2 agents live · 1.2k tok  [ open ]')
  expect(at(viewOf([card('one')], { tasks: [task('t1', 'running')] }), 100)).toBe('◈ 1 agent live · 1 task  [ open ]')
  expect(at(viewOf([], { tasks: [task('t1', 'running'), task('t2', 'running')] }), 100)).toBe('◈ 2 tasks  [ open ]')
})

test('a token figure is rounded before its unit is picked, so none reads 10.0k or 1000k', () => {
  const tok = (input: number) => at(viewOf([card('only', { input })]), 100).replace(/^.* · | {2}\[.*$/g, '')
  expect([999, 1000, 9949, 9950, 9999, 10_000].map(tok)).toEqual(['999 tok', '1.0k tok', '9.9k tok', '10k tok', '10k tok', '10k tok'])
  expect([999_499, 999_500, 999_999, 1_000_000, 3_254_000].map(tok)).toEqual(['999k tok', '1.00M tok', '1.00M tok', '1.00M tok', '3.25M tok'])
})

test('from a million on, a token figure has three digits, in millions and then in billions', () => {
  const tok = (input: number) => at(viewOf([card('only', { input })]), 100).replace(/^.* · | {2}\[.*$/g, '')
  const said = (pairs: [number, string][]) => expect(pairs.map(([n]) => tok(n))).toEqual(pairs.map(([, text]) => `${text} tok`))
  said([[9_994_999, '9.99M'], [9_995_000, '10.0M'], [10_000_000, '10.0M'], [34_249_999, '34.2M'], [99_949_999, '99.9M'], [99_950_000, '100M']])
  said([[341_830_000, '342M'], [999_499_999, '999M'], [999_500_000, '1.00B'], [999_950_000, '1.00B'], [1_000_000_000, '1.00B']])
  said([[1_250_000_000, '1.25B'], [9_995_000_000, '10.0B'], [99_950_000_000, '100B'], [342_000_000_000, '342B']])
})

test('with nothing live the done count leads, in its own color', () => {
  const v = viewOf([doneAt('a', { cacheRead: 829_000 }), doneAt('b'), doneAt('c'), doneAt('d'), doneAt('e'), doneAt('f')])
  const band = bandCells(v, AT, 100)
  expect(drawn(band)).toBe('◈ 6 done · 829k tok  [ open ]')
  expect(band.lead[1]).toEqual({ text: '6 done', color: '#7dffb2' })
  // Beside a live count it is a quieter cell.
  expect(bandCells({ ...v, cards: { ...v.cards, live: card('live') } }, AT, 100).cells[0]).toEqual({ text: '6 done', isDim: true })
})

test('with nothing at all to count, the band says its name', () => {
  expect(at(viewOf([]), 100)).toBe('◈ skyggn  [ open ]')
  expect(at(viewOf([]), 100, { isDemo: true })).toBe('◈ skyggn DEMO  [ open ]')
  // An agent that was stopped before it did anything is nothing to count either.
  expect(at(viewOf([card('halted', { status: 'stopped', endedAt: NOW - SECOND })]), 100)).toBe('◈ skyggn  [ open ]')
})

test('the need names one failure, counts several, then failed tasks, then the quiet agent, and with nothing needed there is none', () => {
  const quiet = card('Draft release notes', { lastSeenAt: NOW - 4 * MINUTE })
  const longer = card('Await review', { lastSeenAt: NOW - 9 * MINUTE })
  const need = (v: View) => bandCells(v, AT, 200).need
  expect(need(viewOf([card('busy')]))).toBeUndefined()
  expect('need' in bandCells(viewOf([card('busy')]), AT, 200)).toBe(false)
  expect(need(viewOf([card('busy'), failedAt('Run test suite', NOW - SECOND), quiet], { tasks: [task('job', 'failed')] }))).toEqual({ text: '✕ Run test suite failed', color: RED })
  expect(need(viewOf([failedAt('one', NOW - 2 * SECOND), failedAt('two', NOW - SECOND), quiet]))).toEqual({ text: '✕ 2 failed', color: RED })
  expect(need(viewOf([quiet], { tasks: [task('job', 'failed')] }))).toEqual({ text: '✕ 1 task failed', color: RED })
  expect(need(viewOf([quiet], { tasks: [task('job', 'failed'), task('other', 'failed')] }))?.text).toBe('✕ 2 tasks failed')
  expect(need(viewOf([quiet, card('busy')]))).toEqual({ text: '◌ Draft release… quiet 4m', color: YELLOW })
  // Of several quiet agents, the one silent the longest.
  expect(need(viewOf([quiet, longer]))?.text).toBe('◌ Await review quiet 9m')
})

test('the need cuts a failed name to 18 cells and a quiet one to 14, and tells time to the minute', () => {
  const need = (v: View) => bandCells(v, AT, 200).need?.text
  expect(need(viewOf([failedAt('Investigate the flaky login test', NOW - SECOND)]))).toBe('✕ Investigate the f… failed')
  expect(need(viewOf([failedAt('Exactly eighteen ch', NOW - SECOND)]))).toBe('✕ Exactly eighteen… failed')
  expect(need(viewOf([failedAt('Exactly eighteen c', NOW - SECOND)]))).toBe('✕ Exactly eighteen c failed')
  const silent = (ms: number) => need(viewOf([card('Draft release notes', { lastSeenAt: NOW - ms })]))
  expect(silent(3 * MINUTE + SECOND)).toBe('◌ Draft release… quiet 3m')
  expect(silent(4 * MINUTE + 59 * SECOND)).toBe('◌ Draft release… quiet 4m')
  expect(silent(75 * MINUTE)).toBe('◌ Draft release… quiet 1h15m')
  // Under a minute there is only seconds to tell.
  expect(bandCells(viewOf([card('slow', { lastSeenAt: NOW - 7 * SECOND })]), { ...AT, quietMs: 6 * SECOND }, 200).need?.text).toBe('◌ slow quiet 7s')
})

test('when even the least is too wide, the need\'s name is cut, then it counts, and last only its mark and count stay', () => {
  const failed = viewOf([card('busy'), failedAt('Run test suite', NOW - SECOND)])
  expect(at(failed, 58, { isDemo: true })).toBe('◈ DEMO 1 agent live  [ ✕ Run test suite failed ]  [ open ]')
  expect(at(failed, 57, { isDemo: true })).toBe('◈ DEMO 1 agent live  [ ✕ Run test sui… failed ]  [ open ]')
  expect(at(failed, 50, { isDemo: true })).toBe('◈ DEMO 1 agent live  [ ✕ Run t… failed ]  [ open ]')
  expect(at(failed, 49, { isDemo: true })).toBe('◈ DEMO 1 agent live  [ ✕ 1 failed ]  [ open ]')
  expect(at(failed, 45, { isDemo: true })).toBe('◈ DEMO 1 agent live  [ ✕ 1 failed ]  [ open ]')
  expect(at(failed, 44, { isDemo: true })).toBe('◈ DEMO 1 agent live  [ ✕ 1 ]  [ open ]')
  const quiet = viewOf([card('busy'), card('Draft release notes', { lastSeenAt: NOW - 4 * MINUTE })])
  expect(at(quiet, 61, { isDemo: true })).toBe('◈ DEMO 2 agents live  [ ◌ Draft release… quiet 4m ]  [ open ]')
  expect(at(quiet, 60, { isDemo: true })).toBe('◈ DEMO 2 agents live  [ ◌ Draft releas… quiet 4m ]  [ open ]')
  expect(at(quiet, 53, { isDemo: true })).toBe('◈ DEMO 2 agents live  [ ◌ Draft… quiet 4m ]  [ open ]')
  expect(at(quiet, 52, { isDemo: true })).toBe('◈ DEMO 2 agents live  [ ◌ 1 quiet ]  [ open ]')
  expect(at(quiet, 44, { isDemo: true })).toBe('◈ DEMO 2 agents live  [ ◌ 1 ]  [ open ]')
})

// The floors: the open button, the need's mark and count and the live count stay down to these.
test('with a need the row fits its room down to its floor, and the open button and the need\'s mark never go', () => {
  const room = (v: View, from: number, floor: number, more: Partial<typeof AT> = {}): [string, string] => {
    for (let cols = from; cols >= floor; cols--) {
      const row = at(v, cols, more)
      expect(cells(row) <= cols, `${cells(row)} cells in ${cols}: ${row}`).toBe(true)
      expect(row.endsWith('  [ open ]'), row).toBe(true)
      expect(row.includes('✕'), row).toBe(true)
    }
    return [at(v, floor, more), at(v, floor - 1, more)]
  }
  // One live agent in a workflow, and a failed agent with a long name, beside all else FULL holds.
  const one = viewOf([...Object.values(FULL.cards).filter(c => c.status !== 'running' || c.id === 'a1'), failedAt('Investigate the flaky login test', NOW - SECOND)], { runs: Object.values(FULL.runs), tasks: Object.values(FULL.tasks), seenAt: NOW - MINUTE })
  const [floor, under] = room(one, 140, 33)
  expect(floor).toBe('◈ 1 agent live  [ ✕ 1 ]  [ open ]')
  expect(cells(floor)).toBe(33)
  // Under its floor the row is drawn as short as it gets, still ending in the open button.
  expect(under).toBe(floor)
  // With DEMO and four live.
  const [demoFloor] = room(viewOf([...Object.values(FULL.cards), failedAt('Investigate the flaky login test', NOW - SECOND)], { runs: Object.values(FULL.runs), tasks: Object.values(FULL.tasks), seenAt: NOW - MINUTE }), 140, 39, FULL_AT)
  expect(demoFloor).toBe('◈ DEMO 4 agents live  [ ✕ 1 ]  [ open ]')
  // A failed task with nothing else.
  const [taskFloor] = room(viewOf([], { tasks: [task('job', 'failed')] }), 60, 20)
  expect(taskFloor).toBe('◈  [ ✕ 1 ]  [ open ]')
  expect(at(viewOf([], { tasks: [task('job', 'failed')] }), 40)).toBe('◈ skyggn  [ ✕ 1 task failed ]  [ open ]')
})

test('a wide glyph is counted as the two cells it takes', () => {
  const v = viewOf([card('a1', { runId: 'wf-a' }), doneAt('a2', { runId: 'wf-a' }), failedAt('夜間バッチの検証と修復を行う', NOW - SECOND)], { runs: [run('wf-a', '夜間監査バッチ処理')] })
  expect(at(v, 100)).toBe('◈ 1 agent live · 1 done · ⟁ 夜間監査バッチ処理 1/2  [ ✕ 夜間バッチの検証… failed ]  [ open ]')
  // Counted in UTF-16 units this row would pass for 75 cells: each of its 17 wide glyphs takes two.
  expect(at(v, 100).length).toBe(75)
  expect(cells(at(v, 100))).toBe(75 + 17)
  for (let room = 100; room >= 33; room--) {
    const row = at(v, room)
    expect(cells(row) <= room, `${cells(row)} cells in ${room}: ${row}`).toBe(true)
  }
  // Each name gives up whole glyphs: a wide one is never cut in half.
  expect(at(v, 82)).toBe('◈ 1 agent live · 1 done · ⟁ 夜間監… 1/2  [ ✕ 夜間バッチの検証… failed ]  [ open ]')
  expect(at(v, 80)).toBe('◈ 1 agent live · 1 done · ⟁ 夜間… 1/2  [ ✕ 夜間バッチの検証… failed ]  [ open ]')
  expect(at(v, 78)).toBe('◈ 1 agent live · 1 done · ⟁ 1/2  [ ✕ 夜間バッチの検証… failed ]  [ open ]')
  expect(at(v, 44)).toBe('◈ 1 agent live  [ ✕ 夜間… failed ]  [ open ]')
})

test('a name that holds a line break is drawn on one line', () => {
  const v = viewOf([card('a1', { runId: 'wf-a' }), failedAt('Run the\ntest  suite', NOW - SECOND)], { runs: [run('wf-a', 'nightly\n audit')] })
  expect(at(v, 100)).toBe('◈ 1 agent live · ⟁ nightly audit 0/1  [ ✕ Run the test suite failed ]  [ open ]')
})

test('the count of failures seen is of agents, and a new failure is the need beside it', () => {
  const cards = [card('busy'), failedAt('old-1', NOW - 3 * MINUTE), failedAt('old-2', NOW - 2 * MINUTE)]
  expect(at(viewOf(cards, { seenAt: NOW - MINUTE }), 100)).toBe('◈ 1 agent live · 2 failed  [ open ]')
  expect(at(viewOf([...cards, failedAt('fresh', NOW - SECOND)], { seenAt: NOW - MINUTE }), 100)).toBe('◈ 1 agent live · 2 failed  [ ✕ fresh failed ]  [ open ]')
  expect(at(viewOf(cards, { seenAt: NOW - MINUTE, tasks: [task('job', 'failed')] }), 100)).toBe('◈ 1 agent live · 2 failed  [ open ]')
  expect(bandCells(viewOf(cards, { seenAt: NOW - MINUTE }), AT, 100).cells[0]).toEqual({ text: '2 failed', color: RED })
})

// ---------- the row, as drawn ----------

// Two looks at five widths, each a draw of the band: too many for a busy machine in a test's usual five seconds.
for (const scenario of SCENARIOS.filter(s => s.id !== 'finished')) {
  test(`the terminal draws ${scenario.id} in one row that fits, at every width`, { timeoutMs: 30_000 }, async ($, on) => {
    engine(on)
    await start($)
    await command($, 'skyggn-demo', scenario.id)
    for (const seen of [false, true]) {
      if (seen) await command($, 'skyggn')
      for (const width of WIDTHS) {
        const ui = await $.ui.mount(bandOn('terminal', width))
        const band = await bandOf(ui)
        const row = laidOut(band)
        const where = `${scenario.id} at ${width}${seen ? ', seen' : ''}: ${row}`
        expect(staysOneRow(band), where).toEqual([])
        expect(cells(row) <= width, `${cells(row)} cells, ${where}`).toBe(true)
        expect(row.startsWith('◈ DEMO '), where).toBe(true)
        // The open button ends the row, or the clear beside it does.
        expect(/ {2}\[ .+ \]( {2}clear)?$/.test(row), where).toBe(true)
        await ui.unmount()
      }
    }
  })
}

// The crowd's first failure ended 36 minutes before it was loaded, long before its second.
test('the crowd\'s old failure is as unseen as its new one, so the need counts both', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  // No fixture reaches back past the kit's clock: each start and end is a time after zero.
  const oldest = Math.max(...SCENARIOS.flatMap(s => [...s.agents, ...s.runs, ...(s.tasks ?? [])]).map(item => item.startedAgo))
  expect(oldest).toBe(40 * MINUTE)
  expect(clock.now() > oldest, `the kit's clock starts at ${clock.now()}`).toBe(true)

  await command($, 'skyggn-demo', 'crowd')
  const ui = await $.ui.mount(bandOn('terminal', 100))
  const rows: Record<number, string> = {}
  for (const width of [100, 64]) {
    await ui.redraw(bandOn('terminal', width).props)
    rows[width] = await rowOf(ui)
  }
  expect(rows).toEqual({
    100: '◈ DEMO 15 agents live · 20 done · ⟁ revie… 19/30 · ⟁ ship-… 1/2 · 3 tasks  [ ✕ 2 failed ]  [ open ]',
    64: '◈ DEMO 15 agents live  [ ✕ 2 failed ]  [ open ]',
  })
  // Once looked at, both are a count, as any failures seen.
  await command($, 'skyggn')
  await ui.redraw(bandOn('terminal', 100).props)
  expect(await rowOf(ui)).toBe('◈ DEMO 15 agents live · 20 done · 2 failed · ⟁ review-s… 19/30 · ⟁ ship-not… 1/2 · 3 tasks  [ open ]')
  await ui.unmount()
})

test('the mixed demo, cell for cell, as its width narrows', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(bandOn('terminal', 100))
  const rows: Record<number, string> = {}
  // One band, drawn again as its column changes width.
  for (const width of [100, 80, 70, 64, 55, 40]) {
    await ui.redraw(bandOn('terminal', width).props)
    rows[width] = await rowOf(ui)
  }
  expect(rows).toEqual({
    // The clear is the first to give way.
    100: '◈ DEMO 5 agents live · 3 done · ⟁ nightly-audit 2/4 · 829k tok  [ ✕ 2 failed ]  [ open ]  [ clear ]',
    80: '◈ DEMO 5 agents live · 3 done · ⟁ nightly-audit 2/4  [ ✕ 2 failed ]  [ open ]',
    70: '◈ DEMO 5 agents live · 3 done · ⟁ night… 2/4  [ ✕ 2 failed ]  [ open ]',
    64: '◈ DEMO 5 agents live · 3 done · ⟁ 2/4  [ ✕ 2 failed ]  [ open ]',
    55: '◈ DEMO 5 agents live · ⟁ 2/4  [ ✕ 2 failed ]  [ open ]',
    // At its narrowest the need keeps its mark and count.
    40: '◈ DEMO 5 agents live  [ ✕ 2 ]  [ open ]',
  })
  expect(cells(rows[70] ?? '')).toBe(70)

  // Once the failures have been seen they are a count, and the need is the quiet agent.
  await command($, 'skyggn')
  await ui.redraw(bandOn('terminal', 103).props)
  expect(await rowOf(ui)).toBe('◈ DEMO 5 agents live · 3 done · 2 failed · ⟁ nightly-audit 2/4  [ ◌ Draft release… quiet 4m ]  [ open ]')
  await ui.unmount()
})

test('the model mix and the slowest agent have left the band', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(bandOn('terminal', 100))
  const row = await rowOf(ui)
  expect(/opus|sonnet|haiku|×|▲|✓/.test(row), row).toBe(false)
  await ui.unmount()
})

test('each · is drawn with the cell after it, on every surface', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(bandOn(surface, 100))
    const [lead, ...rest] = ((await bandOf(ui)).children ?? []) as Drawn[]
    expect(laidOut(lead)).toBe('◈ DEMO 5 agents live')
    const cellsDrawn = rest.slice(0, -1)
    expect(cellsDrawn.map(laidOut)).toEqual(['· 3 done', '· ⟁ nightly-audit 2/4', '· 829k tok'])
    for (const cell of cellsDrawn) {
      expect(cell.type).toBe('Box')
      expect(cell.children).toHaveLength(2)
      expect((cell.children?.[0] as Drawn).props).toEqual({ dimColor: true })
    }
    await ui.unmount()
  }
})

test('other surfaces draw every cell and wrap, whatever width they report', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(bandOn('desktop', 40))
  const band = await bandOf(ui)
  // The need and the clear are plain there, as the app draws its own buttons.
  expect(laidOut(band)).toBe('◈ DEMO 5 agents live · 3 done · ⟁ nightly-audit 2/4 · 829k tok  ✕ 2 failed  [ open ]  clear')
  expect(band.props?.flexWrap).toBe('wrap')
  // Nothing is held or cut there: that is the terminal's arithmetic.
  expect(JSON.stringify(band)).not.toMatch(/flexShrink|truncate/)
  await ui.unmount()
})

test('the first frame is the live count and the open button', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'Find the bug')
  const ui = await $.ui.mount(bandOn('terminal', 100))
  expect(await rowOf(ui)).toBe('◈ 1 agent live  [ open ]')
  await ui.unmount()
})

test('real agents: the noun once, a count as number then word, and no cell for a zero', async ($, on) => {
  engine(on)
  await start($)
  for (const id of ['one', 'two', 'three']) await spawn($, id)
  const ui = await $.ui.mount(bandOn('terminal', 100))
  expect(await rowOf(ui)).toBe('◈ 3 agents live  [ open ]')

  await stepReal($, 'one')
  await end($, 'one', 'answer')
  expect(await rowOf(ui)).toBe('◈ 2 agents live · 1 done · 110 tok  [ open ]  [ clear ]')

  // Nothing live: the done count leads, and the live count says nothing.
  await end($, 'two', 'answer')
  await end($, 'three', 'answer')
  expect(await rowOf(ui)).toBe('◈ 3 done · 110 tok  [ open ]  [ clear ]')
  expect((await textsOf(ui)).some(text => /live|^0/.test(text))).toBe(false)
  await ui.unmount()
})

test('agents that used no tokens draw no token cell', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'idle')
  await spawn($, 'spent')
  await end($, 'spent', 'answer')
  const ui = await $.ui.mount(bandOn('terminal', 100))
  expect(await rowOf(ui)).toBe('◈ 1 agent live · 1 done  [ open ]  [ clear ]')
  expect(await ui.find({ type: 'Text', text: /tok/ })).toBeUndefined()
  await ui.unmount()
})

test('two live workflows are both shown, and fold into one count when the row is narrow', async ($, on) => {
  engine(on)
  await start($)
  await workflow($, 'audit', 'nightly-audit', 2)
  await workflow($, 'deploy', 'deploy-check', 1)
  await end($, 'audit-1', 'answer')

  const ui = await $.ui.mount(bandOn('terminal', 100))
  expect(await rowOf(ui)).toBe('◈ 2 agents live · 1 done · ⟁ nightly-audit 1/2 · ⟁ deploy-check 0/1  [ open ]')
  for (const [width, row] of [
    [64, '◈ 2 agents live · 1 done · ⟁ night… 1/2 · ⟁ deplo… 0/1  [ open ]'],
    [55, '◈ 2 agents live · 1 done · ⟁ 2 workflows 1/3  [ open ]'],
    [45, '◈ 2 agents live · ⟁ 2 workflows 1/3  [ open ]'],
    // Narrower than the count of them takes, the workflows give way to the live count and the open button.
    [40, '◈ 2 agents live  [ open ]'],
  ] as const) {
    await ui.redraw(bandOn('terminal', width).props)
    expect(await rowOf(ui)).toBe(row)
    expect(staysOneRow(await bandOf(ui))).toEqual([])
  }

  // A workflow leaves the band with its last live agent.
  await end($, 'deploy-1', 'answer')
  await ui.redraw(bandOn('terminal', 100).props)
  expect(await rowOf(ui)).toBe('◈ 1 agent live · 2 done · ⟁ nightly-audit 1/2  [ open ]  [ clear ]')
  await ui.unmount()
})

test('the open button is one real button that reads open, and what needs the person is a button before it, in its color: in its brackets in the terminal, plain elsewhere', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'steady')
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(bandOn(surface, 100))
    const open = await openOf(ui)
    expect(open?.type).toBe('Button')
    expect(open?.props).toEqual({ key: 'skyggn-open', label: 'open' })
    expect(open?.children).toEqual([])
    // Nothing needs the person, so no need is drawn.
    expect(await needOf(ui)).toBeUndefined()
    expect(await ui.findAll({ type: 'Button' })).toHaveLength(1)
    await ui.unmount()
  }

  await spawn($, 'Run test suite')
  await end($, 'Run test suite', 'error')
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(bandOn(surface, 100))
    // Not plain, so the terminal draws its brackets; it reads open whatever needs the person.
    expect((await openOf(ui))?.props).toEqual({ key: 'skyggn-open', label: 'open' })
    // In the terminal a real button, drawn in its brackets as the open button is, around the colored
    // Text it holds; elsewhere plain, so it is drawn as that Text alone. The clear after it goes alike.
    const isTerminal = surface === 'terminal'
    const need = await needOf(ui)
    expect(need?.type).toBe('Button')
    expect(need?.props).toEqual(isTerminal ? { key: 'skyggn-need', label: '✕ Run test suite failed' } : { key: 'skyggn-need', plain: true, label: '✕ Run test suite failed' })
    expect(need?.children).toEqual([{ type: 'Text', props: { color: RED }, children: ['✕ Run test suite failed'] }])
    expect((await ui.find({ key: 'skyggn-clear' }))?.props).toEqual(isTerminal ? { key: 'skyggn-clear', label: 'clear' } : { key: 'skyggn-clear', plain: true, dimColor: true, label: 'clear' })
    expect(await rowOf(ui)).toBe(isTerminal ? '◈ 1 agent live  [ ✕ Run test suite failed ]  [ open ]  [ clear ]' : '◈ 1 agent live  ✕ Run test suite failed  [ open ]  clear')
    await ui.unmount()
  }

  await clock.advance(SECOND)
  await spawn($, 'Lint the repo')
  await end($, 'Lint the repo', 'error')
  const ui = await $.ui.mount(bandOn('terminal', 100))
  expect((await needOf(ui))?.props?.label).toBe('✕ 2 failed')
  expect((await openOf(ui))?.props?.label).toBe('open')
  expect(await rowOf(ui)).toBe('◈ 1 agent live  [ ✕ 2 failed ]  [ open ]  [ clear ]')
  await ui.unmount()
})

for (const key of ['skyggn-need', 'skyggn-open']) {
  test(`a press of the need or of the open button opens the pane on the failure: ${key}`, async ($, on) => {
    const { world } = engine(on)
    await start($)
    await command($, 'skyggn-demo', 'failed')
    const ui = await $.ui.mount(bandOn('terminal', 100))
    const pane = await $.ui.mount(paneOn('terminal'))
    expect(await needOf(ui)).toBeDefined()
    expect(await pane.find({ key: 'ad-demo-tests' })).toBeUndefined()
    const opens = world.opens.length
    await ui.press({ key })
    expect(world.opens.length).toBe(opens + 1)
    expect(await pane.find({ key: 'ad-demo-tests' })).toBeDefined()
    // Seen, the failure is a count and no longer a need.
    expect(await needOf(ui)).toBeUndefined()
    await ui.unmount()
    await pane.unmount()
  })
}

test('after a reveal the need is the quiet agent, and its press goes there', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(bandOn('terminal', 100))
  const pane = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'skyggn-open' })
  expect(world.opens).toHaveLength(2)

  const need = await needOf(ui)
  expect(need?.props?.label).toBe('◌ Draft release… quiet 4m')
  expect(need?.children).toEqual([{ type: 'Text', props: { color: YELLOW }, children: ['◌ Draft release… quiet 4m'] }])
  expect(await ui.find({ type: 'Text', text: /^2 failed$/ })).toMatchObject({ props: { color: RED } })

  // A press of the need opens the agent it names.
  expect(await pane.find({ key: 'l2e-demo-docs' })).toBeUndefined()
  await ui.press({ key: 'skyggn-need' })
  expect(await pane.find({ key: 'l2e-demo-docs' })).toBeDefined()
  expect(world.tools).toEqual([])
  await ui.unmount()
  await pane.unmount()
})

// ---------- the open button alone, while the band is down ----------

// The session's own figures as the engine answers them: the context at 31% and the week at 12%.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function figures(on: any) {
  on('session.usage', () => ({ value: { startedAt: 1000, context: { tokens: 310_000, window: 1_000_000, percent: 31 }, rateLimits: [{ kind: 'seven_day', percentUsed: 12 }], cost: { usd: 1 } } }))
  on('session.measure', (_: unknown, e: { changed: string[] }) => ({ changed: e.changed }))
}

test('a hide time of 0 draws the name, the figures and the open button before any agent', { options: { hideAfterMinutes: 0 } }, async ($, on) => {
  engine(on)
  figures(on)
  await start($)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(bandOn(surface, 100))
    expect(await rowOf(ui)).toBe('◈ skyggn ctx 31% · 7d 12%  [ open ]')
    expect(await ui.find({ key: 'skyggn-idle' })).toBeUndefined()
    await ui.unmount()
  }
})

test('while the band has nothing to show, ◈ skyggn and its open button stand above the prompt, and nothing else, but under a survey nothing', { options: { bandPicture: true, hideAfterMinutes: 2 }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  figures(on)
  await start($)
  const idleOnly = async (when: string) => {
    for (const surface of ['terminal', 'desktop'] as const) {
      const ui = await $.ui.mount(bandOn(surface, 100))
      const where = `${when} [${surface}]`
      expect(await idleOf(ui), where).toBe('◈ skyggn  [ open ]')
      expect(await ui.find({ key: 'skyggn-band' }), where).toBeUndefined()
      expect(await ui.find({ key: 'skyggn-clear' }), where).toBeUndefined()
      expect(await ui.find({ type: 'Svg' }), where).toBeUndefined()
      expect((await ui.findAll({ type: 'Button' })).map((b: Drawn) => b.props?.key), where).toEqual(['skyggn-open'])
      // A survey takes the row on every surface: neither the band nor the open button alone.
      await ui.redraw({ ...bandOn(surface, 100).props, hasSurvey: true })
      for (const key of ['skyggn-idle', 'skyggn-band', 'skyggn-open']) expect(await ui.find({ key }), `${where} under a survey`).toBeUndefined()
      await ui.unmount()
    }
  }
  await idleOnly('before the first agent')
  // Presence: at work, the band draws its figures, the session's own among them, and its picture.
  await spawn($, 'a1')
  const up = await $.ui.mount(bandOn('desktop', 100))
  expect(await rowOf(up)).toContain('ctx 31% · 7d 12%')
  expect(await up.find({ type: 'Svg' })).toBeDefined()
  expect(await up.find({ key: 'skyggn-idle' })).toBeUndefined()
  await up.unmount()
  await end($, 'a1', 'answer')
  await clock.advance(3 * MINUTE)
  await idleOnly('past the hide time')
})

for (const openButton of [false, true]) {
  test(`with the open button ${openButton ? 'on' : 'off'}, the row while the band is down`, { options: { openButton, hideAfterMinutes: 2 }, timeoutMs: 30_000 }, async ($, on) => {
    const { clock } = engine(on)
    await start($)
    await spawn($, 'a1')
    // At work, with a need, and with the undo, the band keeps its own open button whatever the option says.
    const opens = async (ui: any, where: string) => {
      expect(await ui.find({ key: 'skyggn-band' }), where).toBeDefined()
      expect(await ui.find({ key: 'skyggn-idle' }), where).toBeUndefined()
      const open = (await ui.findAll({ type: 'Button' })).filter((b: Drawn) => b.props?.key === 'skyggn-open')
      expect(open.map((b: Drawn) => b.props?.label), where).toEqual(['open'])
    }
    for (const surface of ['terminal', 'desktop'] as const) {
      const ui = await $.ui.mount(bandOn(surface, 100))
      await opens(ui, `at work [${surface}]`)
      await ui.unmount()
    }
    await spawn($, 'Run test suite')
    await end($, 'Run test suite', 'error')
    for (const surface of ['terminal', 'desktop'] as const) {
      const ui = await $.ui.mount(bandOn(surface, 100))
      await opens(ui, `with a need [${surface}]`)
      expect(await needOf(ui), surface).toBeDefined()
      expect(await rowOf(ui), surface).toBe(surface === 'terminal' ? '◈ 1 agent live  [ ✕ Run test suite failed ]  [ open ]  [ clear ]' : '◈ 1 agent live  ✕ Run test suite failed  [ open ]  clear')
      await ui.unmount()
    }
    const cleared = await $.ui.mount(bandOn('terminal', 100))
    await cleared.press({ key: 'skyggn-clear' })
    await opens(cleared, 'with the undo')
    expect(await rowOf(cleared)).toBe('◈ 1 agent live  [ open ]  [ undo ]')
    await cleared.unmount()
    await end($, 'a1', 'answer')
    await clock.advance(3 * MINUTE)
    const past = await $.ui.mount(bandOn('terminal', 100))
    expect(await past.find({ key: 'skyggn-band' })).toBeUndefined()
    expect(await past.find({ key: 'skyggn-idle' }) !== undefined).toBe(openButton)
    await past.unmount()
    // Cleared, as before the first agent.
    await command($, 'skyggn-clear')
    for (const surface of ['terminal', 'desktop'] as const) {
      const ui = await $.ui.mount(bandOn(surface, 100))
      expect(await ui.find({ key: 'skyggn-band' }), surface).toBeUndefined()
      expect(await ui.find({ key: 'skyggn-idle' }) !== undefined, surface).toBe(openButton)
      expect(await ui.find({ key: 'skyggn-open' }) !== undefined, surface).toBe(openButton)
      await ui.unmount()
    }
  })
}

test('a press of the open button alone opens the pane, as /skyggn does', async ($, on) => {
  const { world } = engine(on)
  await start($)
  const ui = await $.ui.mount(bandOn('terminal', 100))
  expect(await idleOf(ui)).toBe('◈ skyggn  [ open ]')
  expect(world.opens).toEqual([])
  await ui.press({ key: 'skyggn-open' })
  expect(world.opens).toEqual([{ id: 'skyggn', title: 'skyggn', closeOnEscape: true }])
  await ui.unmount()
})

// The look fold is open when the pane draws its last line.
const foldOpen = async (pane: any): Promise<boolean> => (await pane.find({ key: 'look-config' })) !== undefined

test('the open button alone opens the pane on its look fold on Desktop, with nothing needing the person, and the band\'s own at work opens the pane alone', { timeoutMs: 30_000 }, async ($, on) => {
  const { world } = engine(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneOn('desktop'))
  expect(await foldOpen(pane)).toBe(false)
  const ui = await $.ui.mount(bandOn('desktop', 100))
  await ui.press({ key: 'skyggn-open' })
  expect(await foldOpen(pane)).toBe(true)
  // A second press leaves it open.
  await ui.press({ key: 'skyggn-open' })
  expect(await foldOpen(pane)).toBe(true)
  // With an agent at work the band's own open button opens the pane alone: a fold shut stays shut.
  await pane.press({ key: 'look-fold' })
  expect(await foldOpen(pane)).toBe(false)
  await spawn($, 'a1')
  expect(await ui.find({ key: 'skyggn-band' })).toBeDefined()
  await ui.press({ key: 'skyggn-open' })
  expect(world.opens).toHaveLength(3)
  expect(await foldOpen(pane)).toBe(false)
  await ui.unmount()
  await pane.unmount()
})

test('on the phone the open button alone opens the pane and leaves its look fold shut', { timeoutMs: 30_000 }, async ($, on) => {
  const { world } = engine(on)
  await $.session.start({ cwd: '/', surface: 'mobile', isInteractive: true })
  const pane = await $.ui.mount({ ...paneOn('desktop'), surface: 'mobile' })
  const ui = await $.ui.mount({ ...bandOn('desktop', 100), surface: 'mobile' })
  expect(await idleOf(ui)).toBe('◈ skyggn  [ open ]')
  await ui.press({ key: 'skyggn-open' })
  expect(world.opens).toHaveLength(1)
  expect(await foldOpen(pane)).toBe(false)
  await ui.unmount()
  await pane.unmount()
})

test('in the terminal the open button alone opens the pane and leaves its look fold shut', { timeoutMs: 30_000 }, async ($, on) => {
  const { world } = engine(on)
  await start($, 'terminal')
  const pane = await $.ui.mount(paneOn('terminal'))
  const ui = await $.ui.mount(bandOn('terminal', 100))
  await ui.press({ key: 'skyggn-open' })
  expect(world.opens).toHaveLength(1)
  expect(await foldOpen(pane)).toBe(false)
  await ui.unmount()
  await pane.unmount()
})

test('with a failure past the hide time, the open button alone opens the pane on the failure and leaves the fold shut', { options: { hideAfterMinutes: 2 }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  await spawn($, 'Run test suite')
  await end($, 'Run test suite', 'error')
  await clock.advance(3 * MINUTE)
  const pane = await $.ui.mount(paneOn('desktop'))
  const ui = await $.ui.mount(bandOn('desktop', 100))
  // The band is down, so the failure is not named above the prompt: the pane holds it.
  expect(await idleOf(ui)).toBe('◈ skyggn  [ open ]')
  await ui.press({ key: 'skyggn-open' })
  expect(await foldOpen(pane)).toBe(false)
  expect(await pane.find({ key: 'ad-Run test suite' })).toBeDefined()
  await ui.unmount()
  await pane.unmount()
})

test('real agents hidden by a demo stay counted as the row narrows', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'real-one')
  await command($, 'skyggn-demo', 'nested')
  const ui = await $.ui.mount(bandOn('terminal', 100))
  expect(await rowOf(ui)).toBe('◈ DEMO 2 agents live · 1 done · 598k tok · 1 real hidden  [ open ]  [ clear ]')
  await ui.redraw(bandOn('terminal', 50).props)
  expect(await rowOf(ui)).toBe('◈ DEMO 2 agents live · 1 real hidden  [ open ]')
  await ui.unmount()
})

test('a row is drawn once more when it first appears, when its width changes, and when the band and the open button alone trade places, and only then', { timeoutMs: 30_000 }, async ($, on) => {
  // Beneath the mod, every draw of the band passes through here.
  const draws: number[] = []
  on('ui.render', { component: 'AbovePrompt' }, (_: any, e: any, next: any) => {
    draws.push(e.props.bodyColumns)
    return next(e)
  })
  engine(on)
  const drawn = async (ui: any): Promise<number[]> => {
    await ui.drawn()
    return draws.splice(0)
  }
  await start($)

  // Before the first agent the open button alone is mended as the band is.
  const ui = await $.ui.mount(bandOn('terminal', 100))
  expect(await ui.find({ key: 'skyggn-idle' })).toBeDefined()
  expect(await drawn(ui)).toEqual([100, 100])

  // The band in its place, at the same width, is a first draw too.
  await spawn($, 'a1')
  expect(await drawn(ui)).toEqual([100, 100])
  await ui.redraw(bandOn('terminal', 100).props)
  expect(await drawn(ui)).toEqual([100])
  await ui.redraw(bandOn('terminal', 64).props)
  expect(await drawn(ui)).toEqual([64, 64])
  await ui.redraw(bandOn('terminal', 64).props)
  expect(await drawn(ui)).toEqual([64])

  // Gone and back again is a first draw each way.
  await end($, 'a1', 'aborted')
  await command($, 'skyggn-clear')
  expect(await ui.find({ key: 'skyggn-idle' })).toBeDefined()
  expect(await drawn(ui)).toEqual([64, 64])
  await spawn($, 'a2')
  expect(await drawn(ui)).toEqual([64, 64])

  // A survey takes the row: the mod stands aside, drawing neither the band nor the open button
  // alone, and coming back is a first draw too.
  await ui.redraw({ ...bandOn('terminal', 64).props, hasSurvey: true })
  expect(await ui.find({ key: 'skyggn-band' })).toBeUndefined()
  expect(await ui.find({ key: 'skyggn-idle' })).toBeUndefined()
  expect(await drawn(ui)).toEqual([64])
  await ui.redraw(bandOn('terminal', 64).props)
  expect(await ui.find({ key: 'skyggn-band' })).toBeDefined()
  expect(await drawn(ui)).toEqual([64, 64])

  // A second band at another width is its own instance: the two never set each other off.
  const other = await $.ui.mount(bandOn('terminal', 80))
  await other.drawn()
  expect((await drawn(ui)).sort()).toEqual([64, 80, 80])
  await other.unmount()
  await ui.unmount()

  // The mend is the terminal's: elsewhere a width is no count of cells, and one draw is all.
  const desktop = await $.ui.mount(bandOn('desktop', 100))
  expect(await drawn(desktop)).toEqual([100])
  await desktop.redraw(bandOn('desktop', 64).props)
  expect(await drawn(desktop)).toEqual([64])
  // The open button alone too.
  await end($, 'a2', 'aborted')
  await command($, 'skyggn-clear')
  expect(await desktop.find({ key: 'skyggn-idle' })).toBeDefined()
  expect(await drawn(desktop)).toEqual([64])
  await desktop.unmount()
})

// A pane that docks after the band's own second draw would leave the band's open button out of reach,
// so the terminal's pane asks for one more draw of everything at each new width, and an open
// starts that over.
test('the terminal\'s pane draws the band once more at each new width, and once more after an open', { timeoutMs: 30_000 }, async ($, on) => {
  const draws: number[] = []
  on('ui.render', { component: 'AbovePrompt' }, (_: any, e: any, next: any) => {
    draws.push(e.props.bodyColumns)
    return next(e)
  })
  engine(on)
  await start($)
  await spawn($, 'a1')
  const band = await $.ui.mount(bandOn('terminal', 70))
  await band.drawn()
  draws.splice(0)
  const pane = await $.ui.mount(paneOn('terminal'))
  await pane.drawn()
  await band.drawn()
  expect(draws.splice(0)).toEqual([70])
  await pane.redraw(paneOn('terminal').props)
  await band.drawn()
  expect(draws.splice(0)).toEqual([])
  await pane.redraw({ ...paneOn('terminal').props, bodyColumns: 50 })
  await band.drawn()
  expect(draws.splice(0)).toEqual([70])
  await command($, 'skyggn')
  await pane.redraw({ ...paneOn('terminal').props, bodyColumns: 50 })
  await band.drawn()
  expect(draws.splice(0).length > 0).toBe(true)
  await pane.unmount()
  // Desktop docks no pane beside the band: one draw is all.
  const desk = await $.ui.mount(paneOn('desktop'))
  await desk.drawn()
  await band.drawn()
  expect(draws.splice(0)).toEqual([])
  await desk.unmount()
  await band.unmount()
})

// One session can be up on two surfaces, each drawing the same band. Where one of them has
// nothing to draw, its draws must not make the terminal's band draw again.
test('a band with nothing to draw on another surface leaves the terminal\'s band alone', { options: { openButton: false } }, async ($, on) => {
  const draws: string[] = []
  on('ui.render', { component: 'AbovePrompt' }, (_: any, e: any, next: any) => {
    draws.push(`${e.surface} ${e.props.bodyColumns}`)
    return next(e)
  })
  engine(on)
  await start($)
  await spawn($, 'a1')
  const seat = bandOn('terminal', 100)
  const terminal = await $.ui.mount({ ...seat, requestId: 'band' })
  expect(await terminal.find({ key: 'skyggn-band' })).toBeDefined()
  // Desktop has a survey up, so the mod stands aside there.
  const elsewhere = bandOn('desktop', 100)
  const desktop = await $.ui.mount({ ...elsewhere, requestId: 'band', props: { ...elsewhere.props, hasSurvey: true } })
  expect(await desktop.find({ key: 'skyggn-band' })).toBeUndefined()
  await terminal.drawn()
  draws.length = 0

  // The terminal's band was drawn at this width already: one draw, and nothing asked of the other.
  await terminal.redraw(seat.props)
  await terminal.drawn()
  await desktop.drawn()
  expect(draws).toEqual(['terminal 100'])
  // A draw of the other sets nothing off either.
  await desktop.redraw({ ...elsewhere.props, hasSurvey: true })
  await desktop.drawn()
  await terminal.drawn()
  expect(draws).toEqual(['terminal 100', 'desktop 100'])
  await terminal.unmount()
  await desktop.unmount()
})

test('the walkthrough judges the band at a width of its own, however narrow its pane', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-walkthrough', 'all')
  const narrow = paneOn('terminal')
  const pane = await $.ui.mount({ ...narrow, props: { ...narrow.props, bodyColumns: 39 } })
  await pane.press({ key: 'w-run' })
  const first = STEPS[0]!
  expect(first.id).toBe('band-counts')
  expect(await pane.find({ type: 'Text', text: `${first.check.length} of ${first.check.length} checks passed` })).toBeDefined()
  await pane.unmount()
})

// The crowd's reviews by tokens, most first: the order the hologram's floor and the pane's crowd
// were drawn in, kept while no figure of the crowd reads a number that looks made up.
test('the crowd\'s reviews keep their order by tokens', () => {
  const crowd = Object.values(demoCards(scenarioById('crowd')!, NOW, QUIET)).filter(c => c.id.startsWith('demo-review-'))
  const spent = (c: Card) => c.input + c.output + c.cacheRead + c.cacheWrite
  const order = [...crowd].sort((a, b) => spent(b) - spent(a)).map(c => Number(c.id.slice('demo-review-'.length)))
  expect(order).toEqual([25, 18, 11, 29, 4, 22, 15, 8, 26, 1, 19, 12, 30, 5, 23, 16, 9, 27, 2, 20, 13, 6, 24, 17, 10, 28, 3, 21, 14, 7])
})

// ---------- what gives way, at every width ----------

// What a row holds, by the give-up order's names: each is gone once nothing of it is drawn.
const GIVE_UP = ['clear', 'usage', 'tok', 'names', 'done', 'tasks', 'runs', 'failed', 'hidden', 'skyggn', 'needname', 'words'] as const
function holds(b: Band): Set<string> {
  const s = new Set<string>()
  if (b.clear) s.add('clear')
  const all = [...b.lead, ...b.cells].map(c => c.text)
  if (all.some(t => t.startsWith('ctx'))) s.add('usage')
  if (all.some(t => / tok$/.test(t))) s.add('tok')
  if (all.some(t => /^⟁ \S.* \d+\/\d+$/.test(t) && !/^⟁ \d+ workflows/.test(t))) s.add('names')
  if (all.some(t => / done$/.test(t))) s.add('done')
  if (all.some(t => / tasks?$/.test(t))) s.add('tasks')
  if (all.some(t => t.startsWith('⟁'))) s.add('runs')
  if (all.some(t => /^\d+ failed$/.test(t))) s.add('failed')
  if (all.some(t => / real hidden$/.test(t))) s.add('hidden')
  if (all.includes('skyggn')) s.add('skyggn')
  const need = b.need?.text ?? ''
  if (need && !/^[✕◌] \d+( (task|tasks) failed| failed| quiet)?$/.test(need)) s.add('needname')
  if (need && !/^[✕◌] \d+$/.test(need)) s.add('words')
  return s
}
const quietOne = (id: string) => card(id, { lastSeenAt: NOW - 5 * MINUTE })
const WIDE_NAME = '夜間監査バッチ処理の再実行'
const VIEWS: { name: string; v: View; more: Partial<typeof AT> & { isUndo?: boolean; usage?: { text: string } } }[] = [
  {
    name: 'wide glyphs, a long workflow, DEMO, two needs of two kinds, a failed task, the clear, the session\'s figures, real agents hidden',
    v: viewOf(
      [card('w1', { runId: 'wf-a' }), doneAt('w2', { runId: 'wf-a', cacheRead: 412_000 }), card('w3', { runId: 'wf-b' }), failedAt(WIDE_NAME, NOW - SECOND), failedAt('seen-old', NOW - 9 * MINUTE), quietOne('Draft release notes'), doneAt('tidy')],
      { runs: [run('wf-a', 'nightly-dependency-audit-and-license-scan'), run('wf-b', '夜間ビルド')], tasks: [task('t1', 'running'), task('tf', 'failed')], seenAt: NOW - 5 * MINUTE },
    ),
    more: { isDemo: true, realHidden: 2, usage: { text: 'ctx 31% · 7d 12%' } },
  },
  { name: 'a quiet agent and a failed task', v: viewOf([card('busy'), quietOne('Index the docs')], { tasks: [task('npm test', 'failed'), task('t2', 'running')] }), more: { usage: { text: 'ctx 31% · 7d 12%' } } },
  { name: 'two failed agents and a quiet one, with the undo', v: viewOf([card('busy'), failedAt('Lint the repo', NOW - 2 * SECOND), failedAt('Run test suite', NOW - SECOND), quietOne('Slow thinker'), doneAt('d1', { cacheRead: 41_000 })]), more: { isUndo: true } },
  { name: 'a failed task alone', v: viewOf([], { tasks: [task('go build ./...', 'failed')] }), more: { usage: { text: 'ctx 31% · 7d 12%' } } },
  { name: 'one failed agent alone', v: viewOf([failedAt('Investigate the flaky login test', NOW - SECOND)]), more: {} },
  { name: 'one quiet agent with a wide name, under DEMO', v: viewOf([quietOne(WIDE_NAME)]), more: { isDemo: true } },
]

test('at every width what the row has given up is the start of its order, and nothing comes back as it narrows', { timeoutMs: 30_000 }, () => {
  for (const { name, v, more } of VIEWS) {
    const given = { ...AT, ...more }
    const order = GIVE_UP.filter(k => holds(bandCells(v, given, 400)).has(k))
    let lastGone = 0
    for (let room = 260; room >= 8; room--) {
      const b = bandCells(v, given, room)
      const now = holds(b)
      const gone = order.filter(k => !now.has(k))
      const where = `${name} at ${room}: ${drawn(b)}`
      expect(gone, where).toEqual(order.slice(0, gone.length))
      expect(gone.length >= lastGone, where).toBe(true)
      lastGone = gone.length
      if (given.isDemo) expect(b.lead.some(c => c.text === 'DEMO'), where).toBe(true)
    }
    // At the narrowest all of it has gone: the need is its mark and count.
    expect(lastGone, name).toBe(order.length)
  }
})

// ---------- the open button alone, under a demo ----------

test('under a demo whose band is down, the open button alone says DEMO, and counts the real agents at work it hides as the band does', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  // Everything in this demo ended twenty minutes ago, so its band is down.
  await command($, 'skyggn-demo', 'finished')
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(bandOn(surface, 100))
    expect(await ui.find({ key: 'skyggn-band' }), surface).toBeUndefined()
    expect(await idleOf(ui), surface).toBe('◈ skyggn DEMO  [ open ]')
    expect((await ui.findAll({ type: 'Button' })).map((b: Drawn) => b.props?.key), surface).toEqual(['skyggn-open'])
    await ui.unmount()
  }
  await spawn($, 'real-one')
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(bandOn(surface, 100))
    expect(await ui.find({ key: 'skyggn-band' }), surface).toBeUndefined()
    expect(await idleOf(ui), surface).toBe('◈ DEMO 1 real hidden  [ open ]')
    expect(await textsOf(ui), surface).toEqual(['◈', 'DEMO', '1 real hidden'])
    expect((await ui.findAll({ type: 'Button' })).map((b: Drawn) => b.props?.key), surface).toEqual(['skyggn-open'])
    await ui.unmount()
  }
  // Narrow, the count goes first, as in the band; DEMO and the open button stay.
  const narrow = await $.ui.mount(bandOn('terminal', 29))
  expect(await idleOf(narrow)).toBe('◈ DEMO  [ open ]')
  await narrow.unmount()
  // A real agent that ended is not at work: the row is back to DEMO alone.
  await end($, 'real-one', 'answer')
  const after = await $.ui.mount(bandOn('terminal', 100))
  expect(await idleOf(after)).toBe('◈ skyggn DEMO  [ open ]')
  await after.unmount()
  // With the demo off, the band shows the real session.
  await command($, 'skyggn-demo', 'off')
  const real = await $.ui.mount(bandOn('terminal', 100))
  expect(await rowOf(real)).toContain('1 done')
  await real.unmount()
})

// ---------- the demos' figures ----------

// The number the project keeps out of every made-up figure, written so this file never spells it.
const BARRED = new RegExp(`(?<!\\d)${71 + 17}(?!\\d)`)
function textsIn(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string') {
    out.push(node)
    return out
  }
  if (Array.isArray(node)) {
    for (const kid of node) textsIn(kid, out)
    return out
  }
  if (!node || typeof node !== 'object') return out
  const el = node as Drawn
  for (const p of ['label', 'title', 'alt', 'placeholder', 'submitLabel', 'value']) if (typeof el.props?.[p] === 'string') out.push(el.props[p] as string)
  if (el.type === 'Svg' && typeof el.props?.source === 'string') {
    for (const m of (el.props.source as string).matchAll(/<(title|text|tspan)[^>]*>([^<]*)</g)) out.push(m[2]!)
  }
  if (Array.isArray(el.props?.options)) for (const o of el.props.options as { label?: string; value?: string }[]) out.push(String(o.label ?? o.value))
  textsIn(el.children ?? [], out)
  return out
}
function keysIn(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const kid of node) keysIn(kid, out)
    return out
  }
  if (!node || typeof node !== 'object') return out
  const el = node as Drawn
  if (typeof el.props?.key === 'string') out.push(el.props.key)
  keysIn(el.children ?? [], out)
  return out
}

test('no demo draws or titles the number kept out of made-up figures: the band and its picture, the pane by every sort and filter, every row and fold opened, on both surfaces', { options: { bandPicture: true }, timeoutMs: 240_000 }, async ($, on) => {
  engine(on)
  await start($)
  const hits: string[] = []
  const scanned: string[] = []
  const scan = async (ui: any, where: string) => {
    const texts = textsIn(await ui.drawn())
    scanned.push(...texts)
    for (const t of texts) if (BARRED.test(t)) hits.push(`${where}: ${t}`)
  }
  let rowsOpened = 0
  for (const scenario of SCENARIOS) {
    await command($, 'skyggn-demo', scenario.id)
    for (const surface of ['terminal', 'desktop'] as const) {
      const pane = await $.ui.mount(paneOn(surface))
      const band = await $.ui.mount(bandOn(surface, 160))
      await scan(band, `${scenario.id} band [${surface}]`)
      for (const sort of ['started', 'tokens', 'duration', 'name']) {
        if (await pane.find({ key: 'f-sort' })) await pane.select({ key: 'f-sort', value: sort })
        await scan(pane, `${scenario.id} pane [${surface}] by ${sort}`)
      }
      for (const [key, field] of [['f-state', 'show'], ['f-model', 'model']] as const) {
        const menu = keyed(await pane.drawn(), key) as Drawn | undefined
        for (const o of (menu?.props?.options ?? []) as { value: string }[]) {
          await pane.select({ key, value: o.value })
          await scan(pane, `${scenario.id} pane [${surface}] ${field} ${o.value}`)
        }
        if (menu) await pane.select({ key, value: 'all' })
      }
      for (const toggle of ['done-toggle', 'tasks-done-toggle']) if (await pane.find({ key: toggle })) await pane.press({ key: toggle })
      for (const k of keysIn(await pane.drawn()).filter(k => k.startsWith('ro-'))) {
        await pane.press({ key: k })
        await scan(pane, `${scenario.id} pane [${surface}] run ${k}`)
      }
      for (const k of keysIn(await pane.drawn()).filter(k => k.startsWith('ao-'))) {
        if (!(await pane.find({ key: k }))) continue
        await pane.press({ key: k })
        rowsOpened++
        await scan(pane, `${scenario.id} pane [${surface}] ${k}`)
        const deep = `ad-${k.slice(3)}`
        if (await pane.find({ key: deep })) {
          await pane.press({ key: deep })
          await scan(pane, `${scenario.id} pane [${surface}] ${deep}`)
          await pane.press({ key: deep })
        }
        await pane.press({ key: k })
      }
      await pane.unmount()
      await band.unmount()
    }
  }
  // Presence: the walk reached the crowd's opened rows, their deep folds, and the hologram's titles.
  expect(rowsOpened > 100).toBe(true)
  for (const seen of ['cache hit', 'read 21k', 'TOK', 'Review service 30']) expect(scanned.some(t => t.includes(seen)), seen).toBe(true)
  expect(hits).toEqual([])
})

// What stands above the prompt in a terminal 100 cells wide: the band's row, the open button alone, or nothing.
const above = async ($: any) => {
  const ui = await $.ui.mount(bandOn('terminal', 100))
  const drawn = await ui.drawn()
  const out = {
    band: keyed(drawn, 'skyggn-band') === undefined ? '' : laid(keyed(drawn, 'skyggn-band')),
    idle: keyed(drawn, 'skyggn-idle') !== undefined,
    open: (await ui.find({ key: 'skyggn-open' })) !== undefined,
  }
  await ui.unmount()
  return out
}

test('with the open button off, the band stands with its own open button until it hides, and once it has hidden nothing stands above the prompt', { options: { openButton: false, hideAfterMinutes: 10 }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  expect(await above($)).toEqual({ band: '', idle: false, open: false })
  await spawn($, 'a1')
  await end($, 'a1', 'answer')
  await clock.advance(MINUTE)
  const up = await above($)
  expect(up.band.startsWith('◈'), up.band).toBe(true)
  expect([up.idle, up.open]).toEqual([false, true])
  await clock.advance(10 * MINUTE)
  expect(await above($)).toEqual({ band: '', idle: false, open: false })
})

for (const openButton of [false, true]) {
  test(`with a hide time of 0 the band never hides, so the open button ${openButton ? 'on' : 'off'} draws the same above the prompt`, { options: { openButton, hideAfterMinutes: 0 }, timeoutMs: 30_000 }, async ($, on) => {
    const { clock } = engine(on)
    await start($)
    expect(await above($)).toEqual({ band: '◈ skyggn [ open ]', idle: false, open: true })
    await spawn($, 'a1')
    await end($, 'a1', 'answer')
    await clock.advance(60 * MINUTE)
    const late = await above($)
    expect(late.band.startsWith('◈'), late.band).toBe(true)
    expect([late.idle, late.open]).toEqual([false, true])
  })
}

// ---------- the band's picture ----------

// The band's strip, an image: one Svg alone in the Box keyed skyggn-picture-box, with no key of its
// own and nothing the pointer finds, so its source swaps with no blank; under it the rail, whose
// marks each open their agent's row in the pane; then the row. Its source changes when what it shows
// does, at a step, and never at a tool call, a tick or a draw at another width.
const elKids = (el: Drawn | undefined): Drawn[] => ((el?.children ?? []) as Drawn[]).filter(kid => kid !== null && kid !== undefined)
const elKey = (el: Drawn | undefined): string => String(el?.props?.key ?? el?.type ?? '')
async function stripOf(band: any): Promise<Drawn> {
  const column = keyed(await band.drawn(), 'skyggn-pictured') as Drawn
  expect(elKids(column).map(elKey)).toEqual(['skyggn-picture-box', 'skyggn-rail', 'skyggn-band'])
  const box = elKids(column)[0]
  expect(elKids(box).map(elKey), 'the strip\'s Box holds one Svg').toEqual(['Svg'])
  return elKids(box)[0]!
}

for (const crew of ['demo', 'real'] as const) {
  test(`the band's strip is an image alone in its keyed Box, the rail under it, each mark opening its agent's row [${crew}]`, { options: { bandPicture: true }, timeoutMs: 30_000 }, async ($, on) => {
    engine(on)
    await start($, 'desktop')
    if (crew === 'demo') await command($, 'skyggn-demo', 'mixed')
    else {
      for (const id of ['r1', 'r2', 'r3']) {
        await spawn($, id)
        await stepReal($, id)
      }
      await end($, 'r3', 'answer')
    }
    const pane = await $.ui.mount(paneOn('desktop'))
    const band = await $.ui.mount(bandOn('desktop', 83))
    const svg = await stripOf(band)
    expect(svg.props?.alt).toBe(STRIP_ALT)
    expect(svg.props?.isInteractive, 'an image, not a frame').toBeUndefined()
    expect(svg.props?.key).toBeUndefined()
    // An image holds nothing the pointer finds: no tip on a bar.
    expect(String(svg.props?.source).includes('<title>'), 'no tip in the strip').toBe(false)
    const ids = elKids(keyed(await band.drawn(), 'skyggn-rail') as Drawn).map(el => elKey(el).slice(3))
    expect(ids.length > 1, ids.join(' ')).toBe(true)
    for (const id of ids) {
      await band.press({ key: `bp-${id}` })
      expect(await pane.find({ key: `l2d-${id}` }), id).toBeDefined()
    }
    await band.unmount()
    await pane.unmount()
  })
}

// Each element from the drawn tree's root down to the one keyed `key`: its type and its key, or,
// with no key, its place among its parent's children. A change anywhere on that path draws all
// under it afresh, the strip with it.
function pathTo(node: unknown, key: string, at = 0): string[] | undefined {
  if (Array.isArray(node)) {
    const kids = node.filter(kid => kid !== null && kid !== undefined && kid !== false && kid !== '')
    for (const [k, kid] of kids.entries()) {
      const path = pathTo(kid, key, k)
      if (path) return path
    }
    return undefined
  }
  if (!node || typeof node !== 'object') return undefined
  const el = node as Drawn
  const own = el.props?.key
  const here = `${el.type ?? '?'}${own === undefined ? `@${at}` : `#${String(own)}`}`
  if (own === key) return [here]
  const below = pathTo(el.children ?? [], key)
  return below ? [here, ...below] : undefined
}

test('the band\'s strip changes at a step, and never at a tool call, a tick or a draw at another width, and the path to its Box stays as it is', { options: { bandPicture: true } }, async ($, on) => {
  const { clock } = engine(on)
  await start($, 'desktop')
  for (const id of ['r1', 'r2']) {
    await spawn($, id)
    await stepReal($, id)
  }
  const band = await $.ui.mount(bandOn('desktop', 83))
  const source = async () => String((await stripOf(band)).props?.source)
  const path = async () => pathTo(await band.drawn(), 'skyggn-picture-box')
  const first = await path()
  expect(first?.at(-1)).toBe('Box#skyggn-picture-box')
  let last = await source()
  for (let index = 1; index <= 3; index++) {
    await $.tool.call({ tool: 'Read', file_path: '/x', agentId: 'r1' })
    expect(await source(), `tool call ${index}`).toBe(last)
    expect(await path(), `the path after tool call ${index}`).toEqual(first)
    await clock.advance(5 * SECOND)
    expect(await source(), `tick ${index}`).toBe(last)
    expect(await path(), `the path after tick ${index}`).toEqual(first)
    await band.redraw(bandOn('desktop', 60 + 20 * index).props)
    expect(await source(), `a draw at another width ${index}`).toBe(last)
    expect(await path(), `the path at another width ${index}`).toEqual(first)
    for await (const _ of $.turn.step({ turnId: 't-r2', index, model: 'claude-sonnet-5-5', messageCount: 3, agentId: 'r2' })) void _
    const now = await source()
    expect(now === last, `step ${index}`).toBe(false)
    expect(await path(), `the path after step ${index}`).toEqual(first)
    last = now
  }
  await band.unmount()
})

// An hour of the refresh's ticks on a real crew, two at work, one finished and one failed: the
// strip tells no time, so its source changes once, as the two at work fall quiet together past the
// quiet limit, and at no other tick. Too much for a busy machine in a test's usual five seconds.
const barsIn = (svg: string): string[] => svg.match(/<g class="bar"[^]*?<\/g>/g) ?? []
test('over an hour of ticks on a real crew the band\'s strip changes only at the quiet moment, once', { timeoutMs: 60_000, options: { bandPicture: true, quietMinutes: 30 } }, async ($, on) => {
  // The session lists the two at work as running, so neither is taken for gone.
  const { clock } = engine(on, () => ['r1', 'r2'].map(id => ({ id, status: 'running', description: id, type: 'general-purpose' })))
  await start($, 'desktop')
  for (const id of ['r1', 'r2', 'r3', 'r4']) {
    await spawn($, id)
    await stepReal($, id)
  }
  await end($, 'r3', 'answer')
  await end($, 'r4', 'error')
  const band = await $.ui.mount(bandOn('desktop', 83))
  const source = async () => String((await stripOf(band)).props?.source)
  let last = await source()
  expect(barsIn(last).length, 'a bar for each of the four').toBe(4)
  expect(barsIn(last).filter(bar => bar.includes('stroke-dasharray')).length, 'none quiet yet').toBe(0)
  const started = clock.now()
  const changes: number[] = []
  for (let t = 0; t < 720; t++) {
    await clock.advance(5 * SECOND)
    const now = await source()
    if (now !== last) changes.push(clock.now() - started)
    last = now
  }
  expect(changes.length, `changed at ${changes.map(at => `${at / SECOND} s`).join(', ')}`).toBe(1)
  expect(changes[0]! > 30 * MINUTE && changes[0]! <= 30 * MINUTE + 5 * SECOND, `${changes[0]}`).toBe(true)
  // What changed is the two bars at work, drawn quiet: still four bars, two of them dashed.
  expect(barsIn(last).length).toBe(4)
  expect(barsIn(last).filter(bar => bar.includes('stroke-dasharray')).length).toBe(2)
  await band.unmount()
})
