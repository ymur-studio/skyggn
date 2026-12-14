// Rows you can scan: the state mark first, the name with room to be read, the figures in
// columns, and one layout for an opened row.
import { expect, test } from 'claude-code/testing'

import { DESK_COLUMNS, cells, lookOf, packed, pictureTokens, roomForWords, tableFor } from '../mod/hooks/register'
import type { RowSpec } from '../mod/hooks/register'
import { demoCards, LOOK_FOLD, SCENARIOS, readTree, scenarioById } from '../mod/hooks/scenarios'
import { fmtTok } from '../mod/hooks/view'
import type { Card } from '../mod/types'
import { BODY, command, drive, engine, keyed, laid, start, wrapped } from './harness'

const SECOND = 1000
const MINUTE = 60 * SECOND
const WIDTHS = [39, 60, 100]
const MARKS = ['●', '◌', '✓', '✕', '■', '□']
const LIVE = '#5ef2ff'
const RED = '#ff6b81'
const GRAY = '#9fb3c8'
const GREEN = '#7dffb2'

type Drawn = { type?: string; props?: Record<string, unknown>; children?: unknown[] }

const paneAt = (bodyColumns: number, surface: 'terminal' | 'desktop' = 'terminal') =>
  ({ plugin: 'skyggn', component: 'Pane', requestId: 'skyggn', surface, props: { ...BODY, bodyColumns, title: 'skyggn', placement: 'dock' } }) as const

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

const shell = ($: any, description: string) => $.tool.call({ tool: 'Bash', command: 'sleep 9', description, run_in_background: true })

// Stands in for the hook that records what ended a run: failed cards are stored with this reason.
function storeWhy(on: any, why: string) {
  on('state.set', { plugin: 'skyggn', key: 'cards' }, (_: any, e: any, next: any) => {
    const isShaped = 'shape' in e.value
    const held = (isShaped ? e.value.value : e.value) as Record<string, Card>
    const cards = Object.fromEntries(Object.entries(held).map(([id, c]) => [id, c.status === 'failed' ? { ...c, why } : c]))
    return next({ ...e, value: isShaped ? { ...e.value, value: cards } : cards })
  })
}

// Everything the pane draws, top to bottom.
const linesOf = async (ui: any): Promise<Drawn[]> => (((await ui.drawn()) as Drawn).children ?? []) as Drawn[]

const keyOf = (el: Drawn): string => String(el.props?.key ?? '')

// The rows among them: an agent's, a workflow's, a task's, and the count of failures held back.
const isRow = (el: Drawn) => /^(a|r|t|rf)-/.test(keyOf(el))
const rowsOf = async (ui: any): Promise<Drawn[]> => (await linesOf(ui)).filter(isRow)

// The pane as the terminal shows it, from its first row to its last.
async function screen(ui: any): Promise<string[]> {
  const lines = await linesOf(ui)
  const at = lines.map((el, i) => (isRow(el) ? i : -1)).filter(i => i >= 0)
  return lines.slice(at[0] ?? 0, (at[at.length - 1] ?? -1) + 1).map(el => laid(el).trimEnd())
}

const kidsOf = (el: Drawn): Drawn[] => (el.children ?? []) as Drawn[]

// A row's columns, by what seats them: a Box of fixed width, flush right when it holds a figure.
const seatsOf = (row: Drawn) => kidsOf(row).filter(el => el.type === 'Box' && typeof el.props?.width === 'number')
const figuresOf = (row: Drawn) => seatsOf(row).filter(el => el.props?.justifyContent === 'flex-end')
const widthOf = (el: Drawn | undefined) => Number(el?.props?.width)

// What is wrong with a list of rows, if anything: each must start with its mark, fit the width,
// overflow no column, and share its columns' widths with every other row.
function faults(rows: Drawn[], width: number): string[] {
  const wrong: string[] = []
  const tok = new Set<number>()
  const time = new Set<number>()
  // A task's name and its kind are a table of their own: its time is the one column all rows share.
  const names: Record<string, Set<number>> = { agents: new Set(), tasks: new Set() }
  const words: Record<string, Set<number>> = { agents: new Set(), tasks: new Set() }
  for (const row of rows) {
    const text = laid(row)
    const [mark] = kidsOf(row)
    if (mark?.type !== 'Text' || !MARKS.includes(laid(mark)) || typeof mark.props?.color !== 'string') wrong.push(`no mark first: ${text}`)
    if (cells(text) > width) wrong.push(`${cells(text)} cells in ${width}: ${text}`)
    for (const seat of seatsOf(row)) {
      const held = kidsOf(seat).map(laid).join(' '.repeat(Number(seat.props?.columnGap ?? 0)))
      if (cells(held) > widthOf(seat)) wrong.push(`${held} overflows a column of ${widthOf(seat)}: ${text}`)
      if (seat.props?.justifyContent === 'flex-end' && seat.props?.flexShrink !== 0) wrong.push(`a figure can shrink: ${text}`)
    }
    if (keyOf(row).startsWith('rf-')) continue
    const isTask = keyOf(row).startsWith('t-')
    const figures = figuresOf(row)
    if (figures.length === 0) continue
    if (figures.length !== (isTask ? 1 : 2)) wrong.push(`${figures.length} figures: ${text}`)
    if (!isTask) tok.add(widthOf(figures[0]))
    time.add(widthOf(figures[figures.length - 1]))
    const [name, word] = seatsOf(row).filter(seat => !figures.includes(seat))
    names[isTask ? 'tasks' : 'agents']?.add(widthOf(name))
    if (word) words[isTask ? 'tasks' : 'agents']?.add(widthOf(word))
  }
  if (tok.size > 1) wrong.push(`token columns of ${[...tok].join(' and ')} cells`)
  if (time.size > 1) wrong.push(`time columns of ${[...time].join(' and ')} cells`)
  for (const [kind, widths] of Object.entries(names)) if (widths.size > 1) wrong.push(`${kind}: name columns of ${[...widths].join(' and ')} cells`)
  for (const [kind, widths] of Object.entries(words)) if (widths.size > 1) wrong.push(`${kind}: family columns of ${[...widths].join(' and ')} cells`)
  return wrong
}

// What a scenario folds away: its workflow's agents, and its finished group.
async function unfoldAll(ui: any) {
  for (const key of ['ro-demo-run-audit', 'done-toggle']) if (await ui.find({ key })) await ui.press({ key })
}

// ---------- the grammar, at the dock's width and two wider ----------

// Ten demos, each drawn folded and unfolded: too many for a busy machine in a test's usual five seconds.
for (const width of WIDTHS) {
  test(`at ${width} cells every row starts with its mark, fits, and shares its columns`, { timeoutMs: 30_000 }, async ($, on) => {
    engine(on)
    await start($)
    for (const scenario of SCENARIOS) {
      await command($, 'skyggn-demo', scenario.id)
      const ui = await $.ui.mount(paneAt(width))
      for (const isOpen of [false, true]) {
        if (isOpen) await unfoldAll(ui)
        const rows = await rowsOf(ui)
        if (isOpen) expect(rows.length > 0, scenario.id).toBe(true)
        expect(faults(rows, width), `${scenario.id}${isOpen ? ', unfolded' : ''}`).toEqual([])
      }
      await ui.unmount()
    }
  })
}

test('real agents, a deep tree, a busy workflow and long names keep to the grammar at every width', { timeoutMs: 60_000 }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'Investigate why the nightly export job fails on the largest tenants')
  await spawn($, 'child', { parentAgentId: 'Investigate why the nightly export job fails on the largest tenants' })
  await spawn($, 'grandchild', { parentAgentId: 'child' })
  await spawn($, 'great-grandchild with a name that is long as well', { parentAgentId: 'grandchild' })
  await spawn($, '夜間バッチの検証と修復を行う')
  for (let i = 1; i <= 12; i++) await spawn($, `worker ${i}`, inRun('wf_big', i))
  for (const id of ['worker 1', 'worker 2', 'worker 3', 'worker 4', 'worker 5']) await end($, id, 'error')
  await end($, 'worker 6', 'answer')
  await step($, 'child')
  await shell($, 'Run the development server with hot reload on port 3000')
  await shell($, 'short')
  await clock.advance(75 * SECOND)
  await end($, 'grandchild', 'aborted')

  const ui = await $.ui.mount(paneAt(30))
  // Folded, the workflow shows three of its five failures and counts the rest. Then opened, with a row unfolded and a stop asked.
  for (const key of [undefined, 'ro-wf_big', 'ao-child', 'rs-wf_big']) {
    if (key) await ui.press({ key })
    for (let width = 30; width <= 120; width++) {
      await ui.redraw(paneAt(width).props)
      const drawn = await ui.drawn()
      expect(faults(((drawn as Drawn).children as Drawn[]).filter(isRow), width), `${width} cells, after ${key ?? 'nothing'}`).toEqual([])
      // The count is there at every width, whatever the name had to give up, and once the row is
      // opened its stop all under it, in its brackets.
      expect(laid(keyed(drawn, 'r-wf_big')), `${width} cells`).toMatch(/ 6\/12 ✕5( |$)/)
      if (key) expect(laid(keyed(drawn, 're-wf_big')).trim(), `${width} cells`).toBe('[ stop all ]')
    }
  }
  await ui.unmount()
})

test('from 30 cells to 120, at every width, no row or opened line overflows and the columns hold', { timeoutMs: 120_000 }, async ($, on) => {
  engine(on)
  await start($)
  for (const scenario of SCENARIOS) {
    await command($, 'skyggn-demo', scenario.id)
    const ui = await $.ui.mount(paneAt(30))
    await unfoldAll(ui)
    // Open what there is to open, and the fold under each.
    for (const id of ['demo-plan', 'demo-schema', 'demo-tests', 'demo-wf-2', 'demo-docs']) {
      if (await ui.find({ key: `ao-${id}` })) await ui.press({ key: `ao-${id}` })
      if (await ui.find({ key: `ad-${id}` })) await ui.press({ key: `ad-${id}` })
    }
    for (let width = 30; width <= 120; width++) {
      await ui.redraw(paneAt(width).props)
      const lines = await linesOf(ui)
      const where = `${scenario.id} at ${width}`
      expect(faults(lines.filter(isRow), width), where).toEqual([])
      // The list runs from its first row to the foot of the pane.
      const from = lines.findIndex(isRow)
      const foot = lines.findIndex(el => keyOf(el) === 'foot')
      for (const el of from < 0 ? [] : lines.slice(from, foot)) {
        // A row of buttons wraps where it stands: each of its parts must fit beside its padding.
        const parts = el.props?.flexWrap === 'wrap' ? kidsOf(el) : [el]
        const room = width - (el.props?.flexWrap === 'wrap' ? Number(el.props.paddingLeft ?? 0) : 0)
        // An earlier call is as long as its command: the one line left to the terminal to cut.
        const isCall = (part: Drawn) => part.type === 'Text' && /^ +· /.test(laid(part)) && part.props?.wrap === 'truncate-end'
        for (const part of parts) if (!isCall(part)) expect(cells(laid(part)) <= room, `${where}: ${laid(part)}`).toBe(true)
      }
    }
    await ui.unmount()
  }
})

test('the mixed demo, row for row, at the dock\'s 39 cells and at 60 and 100', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  const seen: Record<number, string[]> = {}
  for (const width of WIDTHS) {
    const ui = await $.ui.mount(paneAt(width))
    seen[width] = await screen(ui)
    await ui.unmount()
  }
  // In the dock the names are whole, the workflow's too: its stop all is under its opened row.
  expect(seen[39]).toEqual([
    '● ▸ ⟁ nightly-audit 2/4 ✕1 140k  7m',
    '✕   ▸ Audit billing         34k  3m',
    '✕ ▸ Run test suite          72k  4m',
    '◌ ▸ Draft release notes     11k  9m',
    '● ▸ Plan the migration     443k  6m',
    '● └ ▸ Check schema drift   133k  4m',
    '✓   └ ▸ Scan indexes        21k  1m',
  ])
  for (const row of seen[39] ?? []) expect(cells(row) <= 39, row).toBe(true)
  // With room, each failure says why, the family word joins, and tokens carry their unit. The
  // table is no wider than its rows need.
  const wide = [
    '● ▸ ⟁ nightly-audit 2/4 ✕1              140k tok  7m',
    '✕   ▸ Audit billing context full sonnet  34k tok  3m',
    '✕ ▸ Run test suite API error     sonnet  72k tok  4m',
    '◌ ▸ Draft release notes          haiku   11k tok  9m',
    '● ▸ Plan the migration           opus   443k tok  6m',
    '● └ ▸ Check schema drift         sonnet 133k tok  4m',
    '✓   └ ▸ Scan indexes             haiku   21k tok  1m',
  ]
  expect(seen[60]).toEqual(wide)
  expect(seen[100]).toEqual(wide)
})

test('Plan the migration and Check schema drift are whole at 39 cells, open or closed', async ($, on) => {
  engine(on)
  await start($)
  for (const scenario of ['mixed', 'nested']) {
    await command($, 'skyggn-demo', scenario)
    const ui = await $.ui.mount(paneAt(39))
    expect((await ui.find({ key: 'ao-demo-plan' }))?.props?.label).toBe('▸ Plan the migration')
    expect((await ui.find({ key: 'ao-demo-schema' }))?.props?.label).toBe('└ ▸ Check schema drift')
    expect((await ui.find({ key: 'ao-demo-index' }))?.props?.label).toBe('  └ ▸ Scan indexes')
    await ui.press({ key: 'ao-demo-plan' })
    await ui.press({ key: 'ao-demo-schema' })
    expect((await ui.find({ key: 'ao-demo-plan' }))?.props?.label).toBe('▾ Plan the migration')
    expect((await ui.find({ key: 'ao-demo-schema' }))?.props?.label).toBe('└ ▾ Check schema drift')
    await ui.unmount()
  }
})

// ---------- what a closed row says ----------

test('a closed row names the family from 56 cells, and never the version or the tool count', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'nested')
  for (const [width, hasFamily] of [[39, false], [55, false], [56, true], [100, true]] as const) {
    const ui = await $.ui.mount(paneAt(width))
    const texts = (await ui.findAll({ type: 'Text' })).map((t: { text: string }) => t.text)
    expect(texts.includes('opus'), `opus at ${width}`).toBe(hasFamily)
    expect(texts.includes('sonnet'), `sonnet at ${width}`).toBe(hasFamily)
    expect(texts.filter((text: string) => /5\.5|^\d+t\b|\dt \d/.test(text)), `at ${width}`).toEqual([])
    if (hasFamily) expect(await ui.find({ type: 'Text', text: 'opus' })).toMatchObject({ props: { color: '#c792ff' } })
    await ui.unmount()
  }
})

test('the version and the tool count stay in the opened row, under its last call', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'nested')
  const ui = await $.ui.mount(paneAt(39))
  const closed = laid(keyed(await ui.drawn(), 'a-demo-plan'))
  await ui.press({ key: 'ao-demo-plan' })
  // Opening a row changes its caret and nothing else on it: the figures stay where they stood.
  expect(laid(keyed(await ui.drawn(), 'a-demo-plan'))).toBe(closed.replace('▸', '▾'))
  expect(await ui.find({ type: 'Text', text: /claude-opus-5-5|Read×9/ })).toBeUndefined()
  await ui.press({ key: 'ad-demo-plan' })
  expect((await ui.find({ type: 'Text', text: /claude-opus-5-5/ }))?.text).toBe('      claude-opus-5-5')
  expect((await ui.find({ type: 'Text', text: /Read×9/ }))?.text).toBe('      tools Read×9 Grep×5 Agent×1')
  await ui.unmount()
})

test('tokens carry their unit while every name still gets 18 cells', async ($, on) => {
  engine(on)
  await start($)
  const tokensAt = async (width: number) => {
    const ui = await $.ui.mount(paneAt(width))
    const text = (await ui.find({ type: 'Text', text: /^443k/ }))?.text
    await ui.unmount()
    return text
  }
  // Three deep, the last name starts six cells in: at 39 it has its 18 cells, at 38 it has 17.
  await command($, 'skyggn-demo', 'nested')
  expect(await tokensAt(39)).toBe('443k tok')
  expect(await tokensAt(38)).toBe('443k')
  // A workflow's row also holds its count, so its name runs short sooner.
  await command($, 'skyggn-demo', 'mixed')
  expect(await tokensAt(43)).toBe('443k')
  expect(await tokensAt(44)).toBe('443k tok')
  // From 56 the family word takes seven cells of its own, and the unit still fits.
  expect(await tokensAt(56)).toBe('443k tok')
})

test('in a row a duration past a minute drops its seconds', async ($, on) => {
  // No session is started, so no poller ticks through the hour.
  const { clock } = engine(on)
  await spawn($, 'young')
  const ui = await $.ui.mount(paneAt(60))
  // With no poller nothing redraws as the clock moves, so each look draws the pane again.
  const drawn = async () => {
    await ui.redraw(paneAt(60).props)
    return ui.drawn()
  }
  const timeOf = async (key: string) => laid(figuresOf(keyed(await drawn(), key) as Drawn).at(-1))

  await clock.advance(45 * SECOND)
  expect(await timeOf('a-young')).toBe('45s')
  await clock.advance(5 * MINUTE + 45 * SECOND)
  expect(await timeOf('a-young')).toBe(' 6m')
  // The same for a workflow's row and a task's.
  await spawn($, 'w1', inRun('wf_1', 1))
  await shell($, 'job')
  await clock.advance(MINUTE + 59 * SECOND)
  expect(await timeOf('a-young')).toBe(' 8m')
  expect(await timeOf('r-wf_1')).toBe(' 1m')
  expect(await timeOf('t-job')).toBe(' 1m')
  // One column for the time on every row: the hour widens it for the workflow and the task too.
  await clock.advance(54 * MINUTE + SECOND)
  expect(await timeOf('a-young')).toBe('1h02m')
  expect(await timeOf('r-wf_1')).toBe('  56m')
  expect(await timeOf('t-job')).toBe('  56m')
  // No seconds anywhere in a row, so a pane of them sits still between minutes.
  const rows = async () => (((await drawn()) as Drawn).children as Drawn[]).filter(isRow).map(laid)
  const before = await rows()
  await clock.advance(20 * SECOND)
  expect(await rows()).toEqual(before)
  await ui.unmount()
})

test('a task older than every agent widens the time column on the agents\' rows too', async ($, on) => {
  // No session is started, so no poller ticks through the hour.
  const { clock } = engine(on)
  await shell($, 'job')
  await clock.advance(57 * MINUTE)
  await spawn($, 'young')
  await spawn($, 'w1', inRun('wf_1', 1))
  await clock.advance(5 * MINUTE)
  const ui = await $.ui.mount(paneAt(60))
  const drawn = await ui.drawn()
  const timeOf = (key: string) => figuresOf(keyed(drawn, key) as Drawn).at(-1)
  // The task's hour takes five cells. No agent's time needs more than two, and each gets five.
  expect(laid(timeOf('t-job'))).toBe('1h02m')
  expect(laid(timeOf('a-young'))).toBe('   5m')
  expect(laid(timeOf('r-wf_1'))).toBe('   5m')
  expect(['t-job', 'a-young', 'r-wf_1'].map(key => widthOf(timeOf(key)))).toEqual([5, 5, 5])
  expect(faults(((drawn as Drawn).children as Drawn[]).filter(isRow), 60)).toEqual([])
  await ui.unmount()
})

// ---------- other surfaces ----------

// Desktop draws a row's words in a proportional face and counts a Box's width in cells of its
// code font, about 7.55 CSS px each. Widths in CSS px of the longest values each column takes,
// from Desktop's body face at its usual size and a little over (`140k tok` measured 59 px,
// `sonnet` 45 px and `stop all` 44 px in a Desktop app window).
const FACE: Record<string, number> = { '.': 4, ' ': 4, i: 4, l: 4, t: 5, r: 5.5, s: 7, c: 7, m: 12.5, B: 9 }
const pxOf = (text: string) => [...text].reduce((sum, ch) => sum + (FACE[ch] ?? (/\d/.test(ch) ? 8 : 8.5)), 0)
const CELL_PX = 7.55

test('Desktop\'s columns hold the longest value each takes, in the face the words are drawn in', () => {
  const longest: [keyof typeof DESK_COLUMNS, string[]][] = [
    ['family', ['sonnet', 'mythos', 'monitor', 'haiku']],
    ['tok', ['999k', '1.00B', '342M']],
    ['tokUnit', ['999k tok', '1.00B tok', '342M tok']],
    ['time', ['3h01m', '59m', '23h59m'.slice(0, 5)]],
    ['control', ['stop all', 'clear', 'stop']],
  ]
  for (const [column, values] of longest) {
    for (const value of values) expect(pxOf(value) <= DESK_COLUMNS[column] * CELL_PX, `${value} in ${column}`).toBe(true)
  }
  // Counting characters would have said otherwise: `monitor` is seven, and wider than seven cells.
  expect(pxOf('monitor') > 6 * CELL_PX).toBe(true)
})

// Each part of a Desktop row: the mark's column, the name's, then each fixed column, as
// `width` or `width>` for a figure set flush right; `name` for the name's column, which may
// shrink and clips what overflows, so no name pushes a figure.
const columnsOf = (row: Drawn) => kidsOf(row).map((el, i) => {
  if (i === 1) return el.props?.flexShrink === 1 && el.props?.minWidth === 0 && el.props?.overflow === 'hidden' ? 'name' : 'name that can push'
  return `${String(el.props?.width)}${el.props?.justifyContent === 'flex-end' ? '>' : ''}`
})

for (const width of [50, 59, 80, 120]) {
  test(`on Desktop at ${width} cells agents, workflows and tasks share one set of columns`, { timeoutMs: 30_000 }, async ($, on) => {
    engine(on)
    await start($, 'desktop')
    // A row with its figures has them all: the family word from 56 cells, the tokens on every
    // row but a task's, whose place stands empty, and a place for a control on every row.
    for (const scenario of SCENARIOS) {
      await command($, 'skyggn-demo', scenario.id)
      const ui = await $.ui.mount(paneAt(width, 'desktop'))
      for (const isOpen of [false, true]) {
        if (isOpen) await unfoldAll(ui)
        const rows = (await rowsOf(ui)).filter(row => !keyOf(row).startsWith('rf-'))
        // Folded, the finished demo has no row at all.
        if (rows.length === 0 && !isOpen) continue
        const shapes = new Set(rows.map(row => columnsOf(row).join(' ')))
        expect(shapes.size, `${scenario.id}: ${[...shapes].join(' | ')}`).toBe(1)
        const [shape] = shapes
        const control = rows.some(row => /^r-/.test(keyOf(row)) || (keyOf(row).startsWith('t-') && readTree(row).keys.some(k => k.startsWith('ts-')))) ? ` ${DESK_COLUMNS.control}` : ''
        const family = width >= 56 && rows.some(row => !keyOf(row).startsWith('r-')) ? ` ${DESK_COLUMNS.family}` : ''
        const tok = rows.some(row => !keyOf(row).startsWith('t-')) ? ` (${DESK_COLUMNS.tok}|${DESK_COLUMNS.tokUnit})>` : ''
        expect(shape, scenario.id).toMatch(new RegExp(`^1 name${family}${tok} ${DESK_COLUMNS.time}>${control}$`))
        // One name column for every row, no wider than the room the fixed ones leave.
        const names = new Set(rows.map(row => Number(kidsOf(row)[1]?.props?.width)))
        expect(names.size, scenario.id).toBe(1)
        expect(Math.max(...rows.map(row => cells(laid(row)))) <= width, scenario.id).toBe(true)
      }
      await ui.unmount()
    }
  })
}

// The room a Desktop row's name column gets: the pane less every other column and the gaps.
// The name's Box grows into it, and clips what overflows with no ellipsis, so its words must fit.
const nameRoomOf = (row: Drawn, width: number) => {
  const kids = kidsOf(row)
  return width - kids.filter((_, i) => i !== 1).reduce((sum, el) => sum + widthOf(el), 0) - (kids.length - 1)
}
const nameWordsOf = (row: Drawn) => {
  const box = kidsOf(row)[1]
  return laid({ ...box, props: { ...box?.props, width: undefined } })
}

test('on a narrow Desktop pane every name fits the room its column gets, and a workflow\'s count is whole', { timeoutMs: 60_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const widths = Array.from({ length: 17 }, (_, i) => 30 + i)
  for (const scenario of SCENARIOS) {
    await command($, 'skyggn-demo', scenario.id)
    const ui = await $.ui.mount(paneAt(widths[0] ?? 30, 'desktop'))
    await unfoldAll(ui)
    for (const width of widths) {
      await ui.redraw(paneAt(width, 'desktop').props)
      for (const row of (await rowsOf(ui)).filter(row => !keyOf(row).startsWith('rf-'))) {
        const words = nameWordsOf(row)
        expect(cells(words) <= nameRoomOf(row, width), `${scenario.id} at ${width}: ${words} in ${nameRoomOf(row, width)}`).toBe(true)
        if (keyOf(row).startsWith('r-')) expect(words, `${scenario.id} at ${width}`).toMatch(/ (\d+\/\d+( ✕\d+)?|\d+ of \d+( · \d+ failed)?)$/)
      }
    }
    await ui.unmount()
  }
})

test('on Desktop the rows line up in columns: mark, name, model, tokens, time, then the control', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(paneAt(80, 'desktop'))
  const rows = await rowsOf(ui)
  expect(rows.map(row => laid(row).trimEnd())).toEqual([
    '● ▸ ⟁ nightly-audit 2 of 4 · 1 failed             140k tok      7m stop all',
    '✕   ▸ Audit billing                     sonnet     34k tok      3m',
    '✕ ▸ Run test suite                      sonnet     72k tok      4m',
    '◌ ▸ Draft release notes                 haiku      11k tok      9m',
    '● ▸ Plan the migration                  opus      443k tok      6m',
    '● └ ▸ Check schema drift                sonnet    133k tok      4m',
    '✓   └ ▸ Scan indexes                    haiku      21k tok      1m',
  ])
  // Every row is as wide as its widest needs, the workflow's here, and two cells to spare: the
  // room left ends it.
  for (const row of rows) expect(cells(laid(row)), laid(row)).toBe(1 + 1 + 35 + 2 + 1 + DESK_COLUMNS.family + 1 + DESK_COLUMNS.tokUnit + 1 + DESK_COLUMNS.time + 1 + DESK_COLUMNS.control)
  // The mark has a column of its own, so a wider glyph moves no name.
  for (const row of rows) {
    const [mark] = kidsOf(row)
    expect(mark?.props?.width).toBe(1)
    expect(MARKS.includes(laid(mark))).toBe(true)
  }

  // A task's row shares the columns: its tokens' place stands empty, its stop is in the control's.
  // The ended one is folded under the tasks' finished line: opened, it follows that line.
  await command($, 'skyggn-demo', 'background')
  await ui.press({ key: 'tasks-done-toggle' })
  expect((await rowsOf(ui)).map(row => laid(row).trimEnd())).toEqual([
    '● ▸ Check schema drift   sonnet    133k tok      4m',
    '● npm run dev            shell                  12m stop',
    '✕ npm run test:e2e       shell                   5m',
    '● Watch the deploy log   monitor                 5m stop',
    '✓ go build ./...         shell                   1m',
  ])
  await ui.unmount()
})

test('on Desktop the name column is as wide as the widest name shown, so a wide pane keeps the figures by the names', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(paneAt(50, 'desktop'))
  const drawn = async (width: number) => {
    await ui.redraw(paneAt(width, 'desktop').props)
    const rows = await rowsOf(ui)
    return { rows: rows.map(row => laid(row).trimEnd()), names: [...new Set(rows.map(row => widthOf(kidsOf(row)[1])))], widest: Math.max(...rows.map(row => cells(laid(row)))) }
  }
  // At 50 cells the room the fixed columns leave is all the widest row needs, with its short
  // count, and none is to spare.
  const narrow = await drawn(50)
  expect([narrow.names, narrow.widest]).toEqual([[24], 50])
  // At 120 and 200 the column is the workflow's row, count in words, with two cells to spare
  // for a face wider than its cells, and the rows read the same: the room left ends them, after
  // the control, and the figures stay where they were.
  const wide = await drawn(120)
  expect(wide.names).toEqual([cells('▸ ⟁ nightly-audit 2 of 4 · 1 failed') + 2])
  expect(wide.widest < 120).toBe(true)
  expect(await drawn(200)).toEqual(wide)
  await ui.unmount()
})

test('on Desktop a name is held to 40 cells in a wide pane, and the terminal holds none', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const long = 'Investigate every flaky integration test in the payments service'
  await spawn($, long)
  await spawn($, 'Plan')
  for (const width of [120, 200]) {
    const ui = await $.ui.mount(paneAt(width, 'desktop'))
    const rows = await rowsOf(ui)
    expect([...new Set(rows.map(row => widthOf(kidsOf(row)[1])))], `${width}`).toEqual([cells('▸ ') + 40 + 2])
    const label = String((keyed(rows[0], `ao-${long}`) as Drawn).props?.label)
    expect([cells(label), label.endsWith('…'), label.startsWith('▸ Investigate every flaky')], `${width}`).toEqual([cells('▸ ') + 40, true, true])
    await ui.unmount()
  }
  // The terminal's name column is as wide as its widest name, as it always was.
  const terminal = await $.ui.mount(paneAt(200, 'terminal'))
  expect((keyed((await rowsOf(terminal))[0], `ao-${long}`) as Drawn).props?.label).toBe(`▸ ${long}`)
  await terminal.unmount()
})

test('in fixed columns a name is held to 40 cells, and a shorter widest name sets the column', () => {
  const long = row('y'.repeat(70))
  const t = tableFor([long, row('Plan')], 200, DESK)
  expect([t.name, t.spare]).toEqual([cells('▸ ') + 40, 2])
  expect(t.rows[0]?.label).toBe(`▸ ${'y'.repeat(39)}…`)
  // Two cells are kept to spare where the room allows, fewer where it does not, and the names
  // are fitted to the column without them.
  // The gutter, the family, the bare tokens and the time, each with its gap, then the name and one cell.
  const tight = 2 + 9 + 7 + 8 + cells('▸ Plan') + 1
  expect([tableFor([row('Plan')], 50, DESK).spare, tableFor([row('Plan')], tight, DESK).spare]).toEqual([2, 1])
  expect(tableFor([row('Plan'), row('Scan', { lead: '  └ ▸ ' })], 200, DESK).name).toBe(cells('  └ ▸ Scan'))
  // What a workflow's row holds beside its name is not held: only the name is.
  const run = row('z'.repeat(50), { lead: '▸ ⟁ ', after: 1 + cells('19 of 30 · 1 failed'), family: undefined })
  expect(tableFor([run], 200, DESK).name).toBe(cells('▸ ⟁ ') + 40 + 1 + cells('19 of 30 · 1 failed'))
  // The terminal's table is not held, and keeps nothing to spare.
  expect([tableFor([long], 200, { hasFamily: true }).name, tableFor([long], 200, { hasFamily: true }).spare]).toEqual([cells('▸ ') + 70, undefined])
})

test('on Desktop a failed agent says why on a line of its own, red and dim, under its name', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(paneAt(80, 'desktop'))
  const lines = await linesOf(ui)
  const at = (key: string) => lines.findIndex(el => keyOf(el) === key)
  for (const [id, why, lead] of [['demo-wf-2', 'context full', '  ▸ '], ['demo-tests', 'API error', '▸ ']] as const) {
    const line = lines[at(`aw-${id}`)]
    expect(at(`aw-${id}`), id).toBe(at(`a-${id}`) + 1)
    expect(laid(line)).toBe(`${' '.repeat(2 + cells(lead))}${why}`)
    const [text] = kidsOf(line!)
    expect(text?.props).toMatchObject({ color: RED, dimColor: true })
    // The row itself says nothing of it, so it lines up like every other.
    expect(laid(lines[at(`a-${id}`)])).not.toContain(why)
  }
  // Opened, it says why once: the first line of what unfolds.
  await ui.press({ key: 'ao-demo-tests' })
  const said = readTree(await ui.drawn()).texts.filter(text => text.includes('API error'))
  expect(said).toEqual(['    API error'])
  expect(await ui.find({ key: 'aw-demo-tests' })).toBeUndefined()
  await ui.unmount()
})

test('on Desktop a workflow\'s count is said in words where the pane has room for every one, and shortly where it has not', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'crowd')
  const countsAt = async (width: number) => {
    const ui = await $.ui.mount(paneAt(width, 'desktop'))
    const counts = await Promise.all(['r-demo-run-review', 'r-demo-run-ship'].map(async key => laid(kidsOf(kidsOf(keyed(await ui.drawn(), key) as Drawn)[1]!)[1])))
    await ui.unmount()
    return counts
  }
  expect(await countsAt(120)).toEqual(['19 of 30 · 1 failed', '1 of 2'])
  expect(await countsAt(80)).toEqual(['19 of 30 · 1 failed', '1 of 2'])
  // Where the longer name would be cut too short, every workflow row takes the short count,
  // the one with room to spare as well.
  expect(await countsAt(59)).toEqual(['19/30 ✕1', '1/2'])
  expect(await countsAt(50)).toEqual(['19/30 ✕1', '1/2'])
  // The width it turns at is the same for both rows, and only one form is ever drawn at once.
  for (let width = 50; width <= 120; width++) {
    const [review, ship] = await countsAt(width)
    expect(review?.includes(' of ') === ship?.includes(' of '), `${width}: ${review} and ${ship}`).toBe(true)
  }
})

test('the terminal keeps the short count at every width', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'workflow')
  for (const width of [39, 80, 160]) {
    const ui = await $.ui.mount(paneAt(width))
    expect(await ui.find({ type: 'Text', text: '2/4 ✕1' }), `${width}`).toBeDefined()
    await ui.unmount()
  }
})

test('on Desktop a finished row stands back a step, and a failed or live one never does', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(paneAt(80, 'desktop'))
  await ui.press({ key: 'done-toggle' })
  await ui.press({ key: 'ro-demo-run-audit' })
  // Every part of a row that is drawn dim: its mark, its name, its family word, its tokens.
  const dimParts = async (key: string) => {
    const row = keyed(await ui.drawn(), key) as Drawn
    const out: string[] = []
    const walk = (el: Drawn) => {
      if ((el.type === 'Text' || el.type === 'Button') && el.props?.dimColor === true) out.push(el.type === 'Button' ? 'name' : laid(el))
      for (const kid of kidsOf(el)) if (typeof kid === 'object') walk(kid)
    }
    walk(row)
    return out
  }
  // The time is dim on every row. A finished one dims the rest as well.
  expect(await dimParts('a-demo-index')).toEqual(['✓', 'name', 'haiku', '21k tok', '1m'])
  expect(await dimParts('a-demo-lint')).toEqual(['✓', 'name', 'haiku', '8.6k tok', '1m'])
  expect(await dimParts('a-demo-wf-1')).toEqual(['✓', 'name', 'sonnet', '54k tok', '1m'])
  for (const key of ['a-demo-tests', 'a-demo-wf-2', 'a-demo-plan', 'a-demo-docs', 'r-demo-run-audit']) {
    expect((await dimParts(key)).length, key).toBe(1)
  }
  // A workflow that ended with a failure keeps its strength: only its time and its clear are dim.
  await ui.press({ key: 'rs-demo-run-audit' })
  await ui.press({ key: 'ry-demo-run-audit' })
  expect(await dimParts('r-demo-run-audit')).toEqual(['7m', 'name'])
  // A stopped agent stands back as a finished one does.
  await command($, 'skyggn-demo', 'nested')
  for (const key of ['ao-demo-plan', 'as-demo-plan', 'ay-demo-plan', 'ao-demo-plan']) await ui.press({ key })
  expect(await dimParts('a-demo-plan')).toEqual(['■', 'name', 'opus', '443k tok', '6m'])
  await ui.unmount()
})

// ---------- a workflow's row ----------

test('a workflow row\'s mark is the run\'s own state, live until its last agent ends', async ($, on) => {
  engine(on)
  await start($)
  for (const i of [1, 2, 3]) await spawn($, `w${i}`, inRun('wf_1', i))
  const ui = await $.ui.mount(paneAt(60))
  const markOf = async () => {
    const [mark] = kidsOf(keyed(await ui.drawn(), 'r-wf_1') as Drawn)
    return `${laid(mark)} ${String(mark?.props?.color)}`
  }
  const countOf = async () => ui.find({ type: 'Text', text: /^\d+\/\d+/ })

  expect(await markOf()).toBe(`● ${LIVE}`)
  // A failure colors the count at once, and the row still says it runs.
  await end($, 'w1', 'error')
  expect(await markOf()).toBe(`● ${LIVE}`)
  expect(await countOf()).toMatchObject({ text: '1/3 ✕1', props: { color: RED } })
  await end($, 'w2', 'aborted')
  expect(await markOf()).toBe(`● ${LIVE}`)
  // Ended, it shows its worst ending: a failure before a stop.
  await end($, 'w3', 'answer')
  expect(await markOf()).toBe(`✕ ${RED}`)
  expect(await ui.find({ key: 'rs-wf_1' })).toBeUndefined()
  await ui.unmount()
})

for (const [endings, mark, color] of [[['answer', 'aborted'], '■', GRAY], [['answer', 'answer'], '✓', GREEN]] as const) {
  test(`a workflow that ended with ${endings.join(' and ')} is marked ${mark}`, async ($, on) => {
    engine(on)
    await start($)
    await spawn($, 'w1', inRun('wf_1', 1))
    await spawn($, 'w2', inRun('wf_1', 2))
    await end($, 'w1', endings[0])
    await end($, 'w2', endings[1])
    const ui = await $.ui.mount(paneAt(60))
    const [first] = kidsOf(keyed(await ui.drawn(), 'r-wf_1') as Drawn)
    expect(laid(first)).toBe(mark)
    expect(first?.props?.color).toBe(color)
    await ui.unmount()
  })
}

test('a workflow row keeps its count at every width, its name is what gives way, and opened it has its stop all under it', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'workflow')
  const rowAt = async (width: number) => {
    const ui = await $.ui.mount(paneAt(width))
    const row = laid(keyed(await ui.drawn(), 'r-demo-run-audit')).trimEnd()
    // Folded, the row is its mark, name, count and figures: its stop all is not on it.
    expect(await ui.find({ key: 'rs-demo-run-audit' })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: '2/4 ✕1' })).toBeDefined()
    expect(cells(row) <= width, `${cells(row)} cells in ${width}: ${row}`).toBe(true)
    // Opened, the stop all stands under it, a real button in its brackets, and the row is as it was.
    await ui.press({ key: 'ro-demo-run-audit' })
    expect(laid(keyed(await ui.drawn(), 'r-demo-run-audit')).trimEnd()).toBe(row.replace('▸', '▾'))
    expect(laid(keyed(await ui.drawn(), 're-demo-run-audit'))).toBe('    [ stop all ]')
    expect((await ui.find({ key: 'rs-demo-run-audit' }))?.props?.plain).toBeUndefined()
    await ui.press({ key: 'ro-demo-run-audit' })
    await ui.unmount()
    return row
  }
  // Its family column stands empty: a workflow's agents need not share a model.
  expect(await rowAt(100)).toBe('● ▸ ⟁ nightly-audit 2/4 ✕1              140k tok  7m')
  expect(await rowAt(44)).toBe('● ▸ ⟁ nightly-audit 2/4 ✕1 140k tok  7m')
  expect(await rowAt(39)).toBe('● ▸ ⟁ nightly-audit 2/4 ✕1 140k  7m')
  expect(await rowAt(35)).toBe('● ▸ ⟁ nightly-audit 2/4 ✕1 140k  7m')
  // Narrower, the name gives way, and the count and the figures stay.
  expect(await rowAt(34)).toBe('● ▸ ⟁ nightly-aud… 2/4 ✕1 140k  7m')
  expect(await rowAt(30)).toBe('● ▸ ⟁ nightly… 2/4 ✕1 140k  7m')
})

test('a workflow row with a long count still fits the narrowest pane: its name is what gives way', async ($, on) => {
  engine(on)
  await start($)
  for (let i = 1; i <= 12; i++) await spawn($, `w${i}`, inRun('wf_busy', i))
  for (let i = 1; i <= 10; i++) await end($, `w${i}`, 'error')
  const ui = await $.ui.mount(paneAt(30))
  const rowAt = async (width: number) => {
    await ui.redraw(paneAt(width).props)
    const drawn = await ui.drawn()
    expect(faults(((drawn as Drawn).children as Drawn[]).filter(isRow), width), `${width} cells`).toEqual([])
    return laid(keyed(drawn, 'r-wf_busy')).trimEnd()
  }
  // The count takes ten cells after the name. The name is cut to keep the figures while it can,
  // and in the narrowest pane the row keeps its name whole and gives up its figures.
  expect(await rowAt(33)).toBe('● ▸ ⟁ workflow 10/12 ✕10    0  0s')
  expect(await rowAt(32)).toBe('● ▸ ⟁ workfl… 10/12 ✕10    0  0s')
  expect(await rowAt(31)).toBe('● ▸ ⟁ workf… 10/12 ✕10    0  0s')
  expect(await rowAt(30)).toBe('● ▸ ⟁ workflow 10/12 ✕10')
  await ui.unmount()
})

// ---------- tasks ----------

test('a task\'s row follows the same grammar, and its stop ends the row', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'background')
  const ui = await $.ui.mount(paneAt(39))
  // The ended one opened from under the tasks' finished line.
  await ui.press({ key: 'tasks-done-toggle' })
  const tasks = (await rowsOf(ui)).filter(row => keyOf(row).startsWith('t-'))
  // In the dock the longest label is whole, and the kinds and the times stack.
  expect(tasks.map(row => laid(row).trimEnd())).toEqual([
    '● npm run dev          shell   12m stop',
    '✕ npm run test:e2e     shell    5m',
    '● Watch the deploy log monitor  5m stop',
    '✓ go build ./...       shell    1m',
  ])
  expect(faults(tasks, 39)).toEqual([])
  for (const row of tasks) {
    expect(kidsOf(row).at(-1)?.type === 'Button', laid(row)).toBe(/ {2}\d+m stop$/.test(laid(row)))
  }
  await ui.unmount()
})

// ---------- the opened row ----------

// What an opened row unfolds, top to bottom, as kinds: each Text by what it says, each Box by its
// key and what it holds. A button is named by its key, and a Box inside it stands in brackets.
async function opened(ui: any, id: string): Promise<string[]> {
  const lines = await linesOf(ui)
  const from = lines.findIndex(el => keyOf(el) === `a-${id}`) + 1
  const upTo = lines.findIndex((el, i) => i >= from && (isRow(el) || ['done-group', 'tasks-head', 'look-head', 'foot'].includes(keyOf(el))))
  const held = (kid: Drawn): string => {
    if (kid.type === 'Button' || kid.type === 'Input') return keyOf(kid)
    return kid.type === 'Box' ? `[${kidsOf(kid).map(held).join(' ')}]` : laid(kid)
  }
  return lines.slice(from, upTo < 0 ? lines.length : upTo).map(el => (el.type === 'Text' ? laid(el) : `<${keyOf(el)}> ${kidsOf(el).map(held).join(' ')}`))
}

test('an opened row, top to bottom: why, its words, summary, actions, the last call, counters, lineage', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'nested')
  const ui = await $.ui.mount(paneAt(60))
  await ui.press({ key: 'ao-demo-schema' })
  expect(await opened(ui, 'demo-schema')).toEqual([
    '      asked  Compare db/expected.sql with the live schema a…',
    '      general-purpose · background · 8 steps · running',
    '<l2e-demo-schema> av-demo-schema am-demo-schema as-demo-schema',
    '<l2d-demo-schema> ad-demo-schema',
    '      context 26k · out 2.6k · cache hit 92%',
    '      from Plan the migration',
    '      spawned 1 · with them 155k tok',
  ])
  // Its call is still open, and says for how long.
  expect((await ui.find({ key: 'ad-demo-schema' }))?.props?.label).toBe('▸ now  Bash  pg_dump --schema-only · 2m')

  // What an action asks stands right under the actions: the question, or the message box.
  await ui.press({ key: 'as-demo-schema' })
  expect((await opened(ui, 'demo-schema')).slice(2, 5)).toEqual([
    '<l2e-demo-schema> av-demo-schema am-demo-schema as-demo-schema',
    '<ac-demo-schema> stop Check schema drift? [ay-demo-schema an-demo-schema]',
    '<l2d-demo-schema> ad-demo-schema',
  ])
  await ui.press({ key: 'an-demo-schema' })
  await ui.press({ key: 'am-demo-schema' })
  expect((await opened(ui, 'demo-schema')).slice(2, 5)).toEqual([
    '<l2e-demo-schema> av-demo-schema am-demo-schema as-demo-schema',
    '<l2i-demo-schema> ai-demo-schema',
    '<l2d-demo-schema> ad-demo-schema',
  ])
  // The box is set in like the lines around it, and says who the message is for.
  expect(keyed(await ui.drawn(), 'l2i-demo-schema')).toMatchObject({ props: { paddingLeft: 6 } })
  // Until the pane has the keys, the box says where they are to be had: a click on it.
  expect(await ui.find({ key: 'ai-demo-schema' })).toMatchObject({ props: { placeholder: 'click here to type', submitLabel: 'send', autoFocus: true } })
  await ui.redraw({ ...paneAt(60).props, isFocused: true })
  expect(await ui.find({ key: 'ai-demo-schema' })).toMatchObject({ props: { placeholder: 'message to Check schema drift', submitLabel: 'send', autoFocus: true } })
  expect((await ui.find({ key: 'ai-demo-schema' }))?.props?.label).toBeUndefined()
  await ui.redraw(paneAt(60).props)
  await ui.press({ key: 'am-demo-schema' })

  // The last call folds the calls before it, newest last, then the token breakdown and the tool mix.
  await ui.press({ key: 'ad-demo-schema' })
  expect((await ui.find({ key: 'ad-demo-schema' }))?.props?.label).toBe('▾ now  Bash  pg_dump --schema-only · 2m')
  expect(await opened(ui, 'demo-schema')).toEqual([
    '      asked  Compare db/expected.sql with the live schema a…',
    '      general-purpose · background · 8 steps · running',
    '<l2e-demo-schema> av-demo-schema am-demo-schema as-demo-schema',
    '<l2d-demo-schema> ad-demo-schema',
    '        · Read  db/expected.sql',
    '        · Agent  Scan indexes',
    '        in 1.8k · read 120k · write 9.0k · claude-sonnet-5-5',
    '        tools Bash×4 Read×3 Agent×1',
    '      context 26k · out 2.6k · cache hit 92%',
    '      from Plan the migration',
    '      spawned 1 · with them 155k tok',
  ])
  await ui.unmount()
})

test('a failed row opens on its why, and offers only what it can still do', async ($, on) => {
  engine(on)
  storeWhy(on, 'context full')
  await start($)
  await spawn($, 'bad')
  await step($, 'bad')
  await $.tool.call({ tool: 'Bash', command: 'go test ./...', agentId: 'bad' })
  await end($, 'bad', 'error')
  const ui = await $.ui.mount(paneAt(60))
  await ui.press({ key: 'ao-bad' })
  expect(await opened(ui, 'bad')).toEqual([
    '    context full',
    '    asked  go',
    '    general-purpose · background · 1 step · failed',
    '<l2e-bad> av-bad',
    '<l2d-bad> ad-bad',
    '    context 100 · out 10 · cache hit 0%',
  ])
  const [why] = kidsOf(((await ui.drawn()) as Drawn)).filter(el => laid(el) === '    context full')
  expect(why?.props?.color).toBe(RED)
  await ui.unmount()
})

test('the actions are real buttons, the last call is the fold, and nothing says trace', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'nested')
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(paneAt(60, surface))
    await ui.press({ key: 'ao-demo-plan' })
    for (const [key, label] of [['av-demo-plan', 'transcript'], ['am-demo-plan', 'message'], ['as-demo-plan', 'stop']] as const) {
      const button = await ui.find({ key })
      expect(button?.type).toBe('Button')
      expect(button?.props).toEqual({ key, label })
    }
    // On the terminal that is `[ transcript ] [ message ] [ stop ]`, set in under the name.
    expect(laid(keyed(await ui.drawn(), 'l2e-demo-plan'))).toBe('    [ transcript ] [ message ] [ stop ]')
    expect(await ui.find({ key: 'ad-demo-plan' })).toMatchObject({ props: { plain: true, label: '▸ last  Agent  Check schema drift' } })
    await ui.press({ key: 'ad-demo-plan' })
    const said = JSON.stringify(await ui.drawn())
    expect(/trace|→/.test(said), surface).toBe(false)
    await ui.press({ key: 'ad-demo-plan' })
    await ui.press({ key: 'ao-demo-plan' })
    await ui.unmount()
  }
})

test('a workflow agent\'s opened row names its run where the actions go, and still folds its calls', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'workflow')
  const ui = await $.ui.mount(paneAt(60))
  await ui.press({ key: 'ro-demo-run-audit' })
  await ui.press({ key: 'ao-demo-wf-3' })
  expect(await opened(ui, 'demo-wf-3')).toEqual([
    '      asked  List unchecked errors in services/search.go.',
    '      said  Two so far, both in search/query.go.',
    '      workflow-agent · background · 6 steps · running',
    '<l2e-demo-wf-3> in ⟁ nightly-audit aa-demo-wf-3',
    '<l2d-demo-wf-3> ad-demo-wf-3',
    '      context 8.5k · out 900 · cache hit 86%',
  ])
  await ui.unmount()
})

test('an agent with no call yet folds its token breakdown alone', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'fresh')
  const ui = await $.ui.mount(paneAt(60))
  await ui.press({ key: 'ao-fresh' })
  expect((await ui.find({ key: 'ad-fresh' }))?.props?.label).toBe('▸ last  -')
  await ui.press({ key: 'ad-fresh' })
  expect(await opened(ui, 'fresh')).toEqual([
    '    asked  go',
    '    general-purpose · background · 0 steps · running',
    '<l2e-fresh> av-fresh am-fresh as-fresh',
    '<l2d-fresh> ad-fresh',
    '      in 0 · read 0 · write 0 · claude-sonnet-5-5',
    '    context 0 · out 0 · cache hit 0%',
  ])
  await ui.unmount()
})

test('at 39 cells an opened row cuts no fact: a line breaks between two', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'nested')
  const ui = await $.ui.mount(paneAt(39))
  for (const key of ['ao-demo-plan', 'ad-demo-plan', 'ao-demo-schema']) await ui.press({ key })
  const lines = await linesOf(ui)
  expect(lines.filter(el => el.type === 'Text').map(laid).filter(text => text.startsWith(' '))).toEqual([
    '    asked  Plan the move to Postgres 1…',
    '    said  Two ALTER TABLE steps lock',
    '    orders. Waiting on the drift check',
    '    Plan · background · 14 steps',
    '    running',
    '      · Read  db/schema.sql',
    '      · Grep  ALTER TABLE',
    '      in 3.2k · read 410k · write 21k',
    '      claude-opus-5-5',
    '      tools Read×9 Grep×5 Agent×1',
    '    context 53k · out 9.1k',
    '    cache hit 94%',
    '    spawned 2 · with them 598k tok',
    '      asked  Compare db/expected.sql w…',
    '      general-purpose · background',
    '      8 steps · running',
    '      context 26k · out 2.6k',
    '      cache hit 92%',
    '      from Plan the migration',
    '      spawned 1 · with them 155k tok',
  ])
  // Every line of the pane's list fits the dock, but a row of buttons, which wraps where it stands.
  const from = lines.findIndex(el => keyOf(el) === 'a-demo-plan')
  const foot = lines.findIndex(el => keyOf(el) === 'foot')
  expect(foot > from).toBe(true)
  for (const el of lines.slice(from, foot)) {
    if (el.props?.flexWrap === 'wrap') {
      const room = 39 - Number(el.props.paddingLeft)
      expect(el.props.paddingLeft, keyOf(el)).toBe(keyOf(el).endsWith('demo-plan') ? 4 : 6)
      for (const kid of kidsOf(el)) expect(cells(laid(kid)) <= room, laid(kid)).toBe(true)
    } else expect(cells(laid(el)) <= 39, laid(el)).toBe(true)
  }
  // The dock holds the three actions of a top row on one line.
  expect(laid(keyed(await ui.drawn(), 'l2e-demo-plan'))).toBe('    [ transcript ] [ message ] [ stop ]')
  expect(cells(laid(keyed(await ui.drawn(), 'l2e-demo-plan')))).toBe(39)
  expect((await ui.find({ key: 'ad-demo-plan' }))?.props?.label).toBe('▾ last  Agent  Check schema drift')
  await ui.unmount()
})

test('how many an agent spawned and their tokens share a line, unless it is too narrow for both', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'nested')
  const ui = await $.ui.mount(paneAt(62))
  await ui.press({ key: 'ao-demo-plan' })
  await ui.press({ key: 'ao-demo-schema' })
  const lineageAt = async (width: number) => {
    await ui.redraw(paneAt(width).props)
    return (await linesOf(ui)).filter(el => el.type === 'Text').map(laid).filter(text => /^ +(from|spawned|with them) /.test(text))
  }
  const top = '    spawned 2 · with them 598k tok'
  // With room for all of it, one line.
  expect(await lineageAt(62)).toEqual([top, '      from Plan the migration · spawned 1 · with them 155k tok'])
  // Narrower, the line breaks after who started it, and never between the count and its tokens.
  for (const width of [61, 60, 56, 39, 36]) {
    expect(await lineageAt(width), `${width} cells`).toEqual([top, '      from Plan the migration', '      spawned 1 · with them 155k tok'])
  }
  // Too narrow for both, a line breaks between them and cuts neither: first the row set in by six cells, then the one by four.
  const apart = ['      from Plan the migration', '      spawned 1', '      with them 155k tok']
  for (const width of [35, 34]) expect(await lineageAt(width), `${width} cells`).toEqual([top, ...apart])
  for (const width of [33, 30]) expect(await lineageAt(width), `${width} cells`).toEqual(['    spawned 2', '    with them 598k tok', ...apart])
  await ui.unmount()
})

test('an opened row names who started it in 24 cells at most, cut with an ellipsis', async ($, on) => {
  engine(on)
  await start($)
  const long = 'Investigate why the nightly export job fails on the largest tenants'
  await spawn($, long)
  await spawn($, 'short')
  await spawn($, 'kid of long', { parentAgentId: long })
  await spawn($, 'kid of short', { parentAgentId: 'short' })
  const ui = await $.ui.mount(paneAt(100))
  await ui.press({ key: 'ao-kid of long' })
  await ui.press({ key: 'ao-kid of short' })
  const lineage = (await linesOf(ui)).filter(el => el.type === 'Text').map(el => laid(el).trim()).filter(text => text.startsWith('from '))
  // The line has room to spare at this width: the cut is the name's own.
  expect(lineage).toEqual(['from Investigate why the nig…', 'from short'])
  expect(cells('Investigate why the nig…')).toBe(24)
  await ui.unmount()
})

test('a stop\'s question is whole in the dock, and its two answers wrap beneath it as a pair', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'nested')
  const ui = await $.ui.mount(paneAt(39))
  await ui.press({ key: 'ao-demo-plan' })
  await ui.press({ key: 'as-demo-plan' })
  const row = keyed(await ui.drawn(), 'ac-demo-plan') as Drawn
  expect(row.props).toMatchObject({ flexWrap: 'wrap', paddingLeft: 4, columnGap: 2 })
  // The question, then one Box that holds both answers and can't shrink: a wrap takes both, or neither.
  const [question, answers, ...more] = kidsOf(row)
  expect(more).toEqual([])
  expect(question).toMatchObject({ type: 'Text', props: { color: RED }, children: ['stop Plan the migration?'] })
  expect(answers).toMatchObject({ type: 'Box', props: { flexDirection: 'row', columnGap: 2, flexShrink: 0 } })
  expect(answers?.props?.flexWrap).toBeUndefined()
  expect(kidsOf(answers ?? {}).map(kid => `${kid.type} ${keyOf(kid)}: ${laid(kid)}`)).toEqual(['Button ay-demo-plan: yes, stop', 'Button an-demo-plan: cancel'])
  // In the dock the question and `yes, stop` would fit one line, and leave `cancel` alone on the next.
  expect(cells('    stop Plan the migration?  yes, stop')).toBe(39)
  expect(wrapped(row, 39)).toEqual(['    stop Plan the migration?', '    yes, stop  cancel'])
  // With room for all of it, one line.
  expect(wrapped(row, 47)).toEqual(['    stop Plan the migration?  yes, stop  cancel'])
  expect(wrapped(row, 46)).toEqual(['    stop Plan the migration?', '    yes, stop  cancel'])
  await ui.unmount()
})

test('a workflow\'s question and a task\'s stand under their names, and the dock cuts the name, not the question', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'workflow')
  const ui = await $.ui.mount(paneAt(39))
  await ui.press({ key: 'ro-demo-run-audit' })
  await ui.press({ key: 'rs-demo-run-audit' })
  const forRun = keyed(await ui.drawn(), 'rc-demo-run-audit') as Drawn
  expect(forRun.props).toMatchObject({ flexWrap: 'wrap', paddingLeft: 4 })
  // 41 cells of question in the dock's 35: the name gives way, and the question keeps its end.
  expect(kidsOf(forRun).map(laid)).toEqual(['stop nightl… and its 2 live agents?', 'yes, stop  cancel'])
  expect(wrapped(forRun, 39)).toEqual(['    stop nightl… and its 2 live agents?', '    yes, stop  cancel'])
  expect(cells(laid(kidsOf(forRun)[0]))).toBe(35)
  // From 45 cells it is whole.
  await ui.redraw(paneAt(45).props)
  expect(laid(kidsOf(keyed(await ui.drawn(), 'rc-demo-run-audit') as Drawn)[0])).toBe('stop nightly-audit and its 2 live agents?')
  await ui.redraw(paneAt(44).props)
  expect(laid(kidsOf(keyed(await ui.drawn(), 'rc-demo-run-audit') as Drawn)[0])).toBe('stop nightly-aud… and its 2 live agents?')
  await ui.redraw(paneAt(39).props)

  // A short question holds its answers on its own line. A longer one puts both beneath it.
  await command($, 'skyggn-demo', 'background')
  await ui.press({ key: 'ts-demo-task-dev' })
  const forTask = keyed(await ui.drawn(), 'tc-demo-task-dev') as Drawn
  expect(forTask.props).toMatchObject({ flexWrap: 'wrap', paddingLeft: 2 })
  expect(wrapped(forTask, 39)).toEqual(['  stop npm run dev?  yes, stop  cancel'])
  await ui.press({ key: 'ts-demo-task-logs' })
  expect(wrapped(keyed(await ui.drawn(), 'tc-demo-task-logs') as Drawn, 39)).toEqual(['  stop Watch the deploy log?', '  yes, stop  cancel'])
  await ui.unmount()
})

test('a stop\'s question keeps its end at every real width: a long name is cut, never the question mark', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  const long = 'Investigate why the nightly export job fails on the largest tenants'
  await spawn($, long)
  await $.tool.call({ tool: 'Workflow', script: `export const meta = { name: 'audit-of-every-service-in-the-monorepo' }`, tool_use_id: 'tu-wf' })
  for (const i of [1, 2]) await spawn($, `w${i}`, { ...inRun('wf_1', i), tool_use_id: 'tu-wf' })
  await shell($, 'Run the development server with hot reload on port 3000')
  const ui = await $.ui.mount(paneAt(39))
  await ui.press({ key: `ao-${long}` })
  await ui.press({ key: 'ro-wf_1' })
  // One question is up at a time: an agent's, a workflow's, a task's.
  const asks: [string, string, RegExp][] = [
    [`as-${long}`, `ac-${long}`, /^stop Investigate .*\?$/],
    ['rs-wf_1', 'rc-wf_1', /^stop audit-.* and its 2 live agents\?$/],
    ['ts-Run the development server with hot reload on port 3000', 'tc-Run the development server with hot reload on port 3000', /^stop Run the .*\?$/],
  ]
  for (const [press, key, whole] of asks) {
    await ui.press({ key: press })
    // The dock is the narrowest pane a terminal docks. From there up, the question ends as it should.
    for (let width = 39; width <= 120; width++) {
      await ui.redraw(paneAt(width).props)
      const row = keyed(await ui.drawn(), key) as Drawn
      const question = laid(kidsOf(row)[0])
      const where = `${key} at ${width}: ${question}`
      expect(question, where).toMatch(whole)
      expect(cells(question) <= width - Number(row.props?.paddingLeft ?? 0), where).toBe(true)
      // In the dock what is cut is the name, and it says so. With room, nothing is.
      if (width === 39 || width === 120) expect(question.includes('…'), where).toBe(width === 39)
    }
    await ui.redraw(paneAt(39).props)
  }
  expect(laid(kidsOf(keyed(await ui.drawn(), 'tc-Run the development server with hot reload on port 3000') as Drawn)[0])).toBe('stop Run the development server wit…?')
  // Narrower than any dock, where not even a short name fits beside the rest, the question is cut to the pane.
  await ui.press({ key: 'rs-wf_1' })
  await ui.redraw(paneAt(30).props)
  const narrow = laid(kidsOf(keyed(await ui.drawn(), 'rc-wf_1') as Drawn)[0])
  expect(narrow).toBe('stop audit… and its 2 liv…')
  expect(cells(narrow)).toBe(26)
  await ui.unmount()
})

test('at every width a stop\'s two answers share a line, whatever is being stopped', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  // An agent's stop at two depths, a workflow's stop all, and a task's, short and long.
  const asks = [
    { scenario: 'nested', presses: ['ao-demo-plan', 'as-demo-plan'], key: 'ac-demo-plan' },
    { scenario: 'nested', presses: ['ao-demo-schema', 'as-demo-schema'], key: 'ac-demo-schema' },
    { scenario: 'workflow', presses: ['ro-demo-run-audit', 'rs-demo-run-audit'], key: 'rc-demo-run-audit' },
    { scenario: 'background', presses: ['ts-demo-task-dev'], key: 'tc-demo-task-dev' },
    { scenario: 'background', presses: ['ts-demo-task-logs'], key: 'tc-demo-task-logs' },
  ]
  for (const ask of asks) {
    await command($, 'skyggn-demo', ask.scenario)
    const ui = await $.ui.mount(paneAt(30))
    for (const key of ask.presses) await ui.press({ key })
    const shapes = new Set<number>()
    for (let width = 30; width <= 120; width++) {
      await ui.redraw(paneAt(width).props)
      const lines = wrapped(keyed(await ui.drawn(), ask.key) as Drawn, width)
      const where = `${ask.key} at ${width}: ${lines.join(' | ')}`
      // One line, or the question with both answers beneath it: an answer never stands alone.
      expect(lines.length <= 2, where).toBe(true)
      expect(lines.at(-1)?.endsWith('yes, stop  cancel'), where).toBe(true)
      expect(lines[0]?.trimStart().startsWith('stop '), where).toBe(true)
      for (const line of lines) expect(cells(line) <= width, where).toBe(true)
      shapes.add(lines.length)
    }
    // Every one of them is long enough to take both shapes somewhere from 30 cells to 120.
    expect([...shapes].sort(), ask.key).toEqual([1, 2])
    await ui.unmount()
  }
})

// ---------- the terminal's skyline ----------

// Each bar as its glyph and how it is drawn: a color, or dim; then the count of the bars left out.
// The line's last Text, `max` and the tallest drawn bar's figure, is read apart by `topOf`.
async function barsOf(ui: any): Promise<string[]> {
  const [, ...bars] = kidsOf(keyed(await ui.drawn(), 'skyline') as Drawn)
  return bars.filter(bar => !laid(bar).startsWith('  max ')).map(bar => `${laid(bar)} ${bar.props?.dimColor ? 'dim' : String(bar.props?.color)}`)
}
// The line's `max` and its figure, as drawn (dim, last on the line), or undefined where there is none.
async function topOf(ui: any): Promise<string | undefined> {
  const [, ...kids] = kidsOf(keyed(await ui.drawn(), 'skyline') as Drawn)
  const tops = kids.filter(kid => laid(kid).startsWith('  max '))
  expect(tops.length <= 1).toBe(true)
  if (tops.length === 0) return undefined
  expect(kids.at(-1)).toBe(tops[0])
  expect(tops[0]!.props?.dimColor).toBe(true)
  return laid(tops[0]).slice(6)
}

// A demo's agents, each with the tokens its bar counts (all of them), and the figure `max` says of the tallest.
function demoTokens(id: string): { cards: Card[]; topOf: (cards: Card[]) => string } {
  const cards = Object.values(demoCards(scenarioById(id)!, 10_000_000, 60_000)) as Card[]
  return { cards, topOf: some => fmtTok(Math.max(...some.map(c => pictureTokens(c, 'all')))) }
}

test('the skyline draws one bar per agent in the order the rows unfold, the finished ones dim, a quiet one in the quiet color, and ends with max and the tallest bar\'s figure', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  const { cards, topOf: figureOf } = demoTokens('mixed')
  const ui = await $.ui.mount(paneAt(39))
  const HAIKU = '#7dffb2'
  const SONNET = '#5ef2ff'
  const OPUS = '#c792ff'
  const QUIET = '#ffd36e'
  // The workflow first, its failed agent leading; then the failed agent, the live ones as they
  // nest, the quiet one in the quiet color, and last the one folded into finished.
  expect(await barsOf(ui)).toEqual([
    `▃ ${RED}`, '▃ dim', `▃ ${HAIKU}`, `▃ ${HAIKU}`,
    `▄ ${RED}`, `▂ ${QUIET}`, `█ ${OPUS}`, `▅ ${SONNET}`, '▃ dim',
    '▂ dim',
  ])
  // Every bar fits beside `max`, so its figure is the tallest of them all: the opus agent's.
  expect(await topOf(ui)).toBe(figureOf(cards))
  // The rows, unfolded, stand in that order.
  await unfoldAll(ui)
  const order = (await rowsOf(ui)).map(keyOf).filter(key => key.startsWith('a-'))
  expect(order).toEqual(['a-demo-wf-2', 'a-demo-wf-1', 'a-demo-wf-3', 'a-demo-wf-4', 'a-demo-tests', 'a-demo-docs', 'a-demo-plan', 'a-demo-schema', 'a-demo-index', 'a-demo-lint'])

  // A sort moves the bars with the rows, and a filter leaves a bar for each row it shows.
  await ui.select({ key: 'f-sort', value: 'tokens' })
  expect((await barsOf(ui)).slice(4, 7)).toEqual([`▄ ${RED}`, `█ ${OPUS}`, `▅ ${SONNET}`])
  expect(await topOf(ui)).toBe(figureOf(cards))
  await ui.select({ key: 'f-state', value: 'failed' })
  expect(await barsOf(ui)).toEqual([`▃ ${RED}`, `▄ ${RED}`])
  // The figure is the tallest bar's that is drawn: of the two failures, not of an agent filtered out.
  expect(await topOf(ui)).toBe(figureOf(cards.filter(c => c.status === 'failed')))
  expect(await topOf(ui)).not.toBe(figureOf(cards))
  await ui.unmount()
})

test('a stopped agent\'s bar goes dim, and a failed one\'s stays red', async ($, on) => {
  engine(on)
  await start($)
  for (const id of ['live', 'halted', 'bad']) await spawn($, id)
  await end($, 'halted', 'aborted')
  await end($, 'bad', 'error')
  const ui = await $.ui.mount(paneAt(39))
  expect(await barsOf(ui)).toEqual([`▁ ${RED}`, '▁ #5ef2ff', '▁ dim'])
  // None has spent a token yet, and the figure says so.
  expect(await topOf(ui)).toBe('0')
  await ui.unmount()
})

test('a running agent of a model with no hue of its own has its bar in the accent color, not the ended gray', async ($, on) => {
  engine(on)
  await start($)
  await spawn($, 'odd')
  await step($, 'odd', 'some-new-model')
  await spawn($, 'known')
  await step($, 'known', 'claude-haiku-5-5')
  const ui = await $.ui.mount(paneAt(39))
  const grid = lookOf('grid')
  expect(grid.cool).not.toBe(grid.family.other)
  const colors = async () => (await barsOf(ui)).map(bar => bar.split(' ')[1])
  expect(await colors()).toEqual([grid.cool, grid.family.haiku])
  // Ended, it is dim as any other.
  await end($, 'odd', 'answer')
  expect(await colors()).toEqual([grid.family.haiku, 'dim'])
  await ui.unmount()
})

test('with more agents than cells the skyline ends with a count of the bars left out, and with max only where it fits beside every bar; with the token scale off there is no max', async ($, on) => {
  engine(on)
  await start($)
  for (let i = 1; i <= 40; i++) await spawn($, `a${i}`)
  await end($, 'a1', 'answer')
  await end($, 'a40', 'error')
  const ui = await $.ui.mount(paneAt(39))
  const bars = await barsOf(ui)
  // "◈ skyggn  " takes ten cells of the 39 and the count four of the rest: 25 bars, and 15 left out.
  // "  max 0" would take seven more than the line has, so it is not drawn and no bar gives way to it.
  expect(bars).toHaveLength(26)
  expect(bars.at(-1)).toBe(' +15 dim')
  expect(await topOf(ui)).toBeUndefined()
  expect(laid(keyed(await ui.drawn(), 'skyline'))).toBe(`◈ skyggn  ${'▁'.repeat(25)} +15`)
  expect(cells(laid(keyed(await ui.drawn(), 'skyline')))).toBe(39)
  // The failure keeps its bar, first as its row is. Then the running, and the finished one has none.
  expect(bars[0]).toBe(`▁ ${RED}`)
  expect(bars.slice(1, -1)).toEqual(Array.from({ length: 24 }, () => '▁ #5ef2ff'))

  // With room for a bar each and max, max is drawn: 10 + 40 + 7 cells.
  await ui.redraw(paneAt(57).props)
  const all = await barsOf(ui)
  expect(all).toHaveLength(40)
  expect(all.at(-1)).toBe('▁ dim')
  expect(laid(keyed(await ui.drawn(), 'skyline'))).toBe(`◈ skyggn  ${'▁'.repeat(40)}  max 0`)
  // One cell short of that, every bar stays and max is left out.
  await ui.redraw(paneAt(56).props)
  expect(laid(keyed(await ui.drawn(), 'skyline'))).toBe(`◈ skyggn  ${'▁'.repeat(40)}`)

  // With the token scale off the line has no max, and its bars are the same.
  await drive($, ui, { do: 'open', id: LOOK_FOLD })
  await drive($, ui, { do: 'switch', what: 'scale', on: false })
  await ui.redraw(paneAt(39).props)
  expect(await topOf(ui)).toBeUndefined()
  expect(laid(keyed(await ui.drawn(), 'skyline'))).toBe(`◈ skyggn  ${'▁'.repeat(25)} +15`)
  expect((await barsOf(ui)).slice(1, -1)).toEqual(Array.from({ length: 24 }, () => '▁ #5ef2ff'))
  await ui.redraw(paneAt(57).props)
  expect(laid(keyed(await ui.drawn(), 'skyline'))).toBe(`◈ skyggn  ${'▁'.repeat(40)}`)
  await ui.redraw(paneAt(49).props)
  expect(laid(keyed(await ui.drawn(), 'skyline'))).toBe(`◈ skyggn  ${'▁'.repeat(36)} +4`)
  // And on again, max is back where it fits.
  await drive($, ui, { do: 'switch', what: 'scale', on: true })
  expect(laid(keyed(await ui.drawn(), 'skyline'))).toBe(`◈ skyggn  ${'▁'.repeat(36)} +4`)
  await ui.redraw(paneAt(57).props)
  expect(laid(keyed(await ui.drawn(), 'skyline'))).toBe(`◈ skyggn  ${'▁'.repeat(40)}  max 0`)
  await ui.unmount()
})

// In the crowd the lead that has run the longest and spent the most is the last of the rows.
test('in a crowd the bars that stay are the ones to watch, as on the hologram\'s floor: the lead keeps its bar, and max says its figure where it fits', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'crowd')
  const { cards, topOf: figureOf } = demoTokens('crowd')
  const ui = await $.ui.mount(paneAt(39))
  const [HAIKU, SONNET, OPUS, FABLE] = ['#7dffb2', '#5ef2ff', '#c792ff', '#7b93ff']
  const bars = await barsOf(ui)
  // 37 agents and room for 24 cells after "◈ skyggn DEMO  ": the count takes four of them and twenty
  // bars stay. "  max 708k" would not fit beside them, so the line has none.
  expect(await topOf(ui)).toBeUndefined()
  expect(bars).toHaveLength(21)
  expect(bars.at(-1)).toBe(' +17 dim')
  expect(cells(laid(keyed(await ui.drawn(), 'skyline')))).toBe(39)
  // Every agent to watch keeps its bar: the two failures and the fifteen still running, the lead and
  // its two running children last, in the rows' order. The finished ones give their bars up first.
  const lit = bars.slice(0, -1).map(bar => bar.split(' ')[1]).filter(color => color !== 'dim')
  expect(lit).toHaveLength(17)
  expect(lit.filter(color => color === RED)).toHaveLength(2)
  expect(lit.slice(-3)).toEqual([OPUS, FABLE, FABLE])
  expect(lit.every(color => [RED, HAIKU, SONNET, OPUS, FABLE].includes(color ?? ''))).toBe(true)
  // Height is by the tallest of all: the lead's own bar, which the row now holds.
  expect(bars.filter(bar => bar.startsWith('█'))).toEqual([`█ ${OPUS}`])
  // With room for every bar and the figure, the line ends with max, the lead's figure.
  await ui.redraw(paneAt(62).props)
  expect(await barsOf(ui)).toHaveLength(37)
  expect(await topOf(ui)).toBe(figureOf(cards))
  await ui.redraw(paneAt(61).props)
  expect(await barsOf(ui)).toHaveLength(37)
  expect(await topOf(ui)).toBeUndefined()
  // A filter leaves fewer rows: the fifteen live ones, each with its bar; max beside them from 40 columns.
  await ui.redraw(paneAt(39).props)
  await ui.select({ key: 'f-state', value: 'live' })
  expect(laid(keyed(await ui.drawn(), 'skyline'))).toBe('◈ skyggn DEMO  ▃▃▃▃▃▃▃▃▃▃▃▃█▆▅')
  await ui.redraw(paneAt(40).props)
  expect(laid(keyed(await ui.drawn(), 'skyline'))).toBe('◈ skyggn DEMO  ▃▃▃▃▃▃▃▃▃▃▃▃█▆▅  max 708k')
  expect((await barsOf(ui)).filter(bar => bar.endsWith(' dim'))).toEqual([])
  await ui.unmount()
})

// ---------- what stands between the rows ----------

test('the fold and the count of more failures stand in the rows\' columns', async ($, on) => {
  engine(on)
  await start($)
  for (const i of [1, 2, 3, 4, 5]) await spawn($, `f${i}`, inRun('wf_many', i))
  await spawn($, 'still', inRun('wf_many', 6))
  for (const i of [1, 2, 3, 4, 5]) await end($, `f${i}`, 'error')
  await spawn($, 'tidy')
  await end($, 'tidy', 'answer')

  const ui = await $.ui.mount(paneAt(39))
  const shown = await screen(ui)
  expect(shown).toEqual([
    '● ▸ ⟁ workflow 5/6 ✕5    0  0s',
    '✕   ▸ f1                 0  0s',
    '✕   ▸ f2                 0  0s',
    '✕   ▸ f3                 0  0s',
    '✕   2 more',
  ])
  for (const line of shown.slice(0, 4)) expect(cells(line)).toBe(30)
  // The count is a row of its own kind: the mark in the gutter, then the button.
  const more = keyed(await ui.drawn(), 'rf-wf_many') as Drawn
  expect(kidsOf(more)[0]).toMatchObject({ type: 'Text', props: { color: RED }, children: ['✕'] })
  expect((await ui.find({ key: 'rm-wf_many' }))?.props?.label).toBe('  2 more')
  // The fold has no state to mark: it is set in by the gutter, its caret under the rows' carets.
  const fold = keyed(await ui.drawn(), 'done-group') as Drawn
  expect(laid(fold)).toBe('  ▸ finished (1)  clear')
  expect(fold.props?.paddingLeft).toBe(2)
  await ui.unmount()
})

// ---------- the table, as data ----------

const row = (name: string, more: Partial<RowSpec> = {}): RowSpec => ({ lead: '▸ ', name, family: 'sonnet', tok: '12k', time: '3m', ...more })
const AT = { hasFamily: false }

// A row as the table seats it: the gutter, the name's column, then each figure in its own.
function seated(rows: RowSpec[], cols: number, at: { hasFamily: boolean; trail?: number; time?: number } = AT): string[] {
  const t = tableFor(rows, cols, at)
  return rows.map((r, i) => {
    const fitted = t.rows[i]!
    const named = [fitted.label, ...(fitted.why ? [fitted.why] : [])].join(' ')
    if (!fitted.hasFigures) return `● ${named}`
    const fill = (text: string, width: number, isRight = false) => (isRight ? ' '.repeat(width - cells(text)) + text : text + ' '.repeat(width - cells(text)))
    return ['●', fill(named, t.name), ...(t.family ? [fill(r.family ?? '', t.family)] : []), ...(t.tok ? [fill(`${r.tok ?? ''}${t.hasUnit ? ' tok' : ''}`, t.tok, true)] : []), fill(r.time, t.time, true)].join(' ')
  })
}

test('the table is as wide as its rows need, and no wider than the pane', () => {
  expect(seated([row('Plan'), row('Check schema drift', { lead: '└ ▸ ' })], 100)).toEqual([
    '● ▸ Plan                  12k tok  3m',
    '● └ ▸ Check schema drift  12k tok  3m',
  ])
  // Too narrow, a name is cut before a figure goes, and each row is cut to the same edge.
  const tight = seated([row('Investigate the flaky login test'), row('Check schema drift', { lead: '└ ▸ ' })], 30)
  expect(tight).toEqual([
    '● ▸ Investigate the…   12k  3m',
    '● └ ▸ Check schema d…  12k  3m',
  ])
  for (const line of tight) expect(cells(line)).toBe(30)
})

test('the columns are as wide as their widest, and never narrower than a short figure', () => {
  const t = tableFor([row('a', { tok: '9', time: '5s' }), row('b', { tok: '12.40M', time: '1h02m' })], 60, AT)
  expect([t.tok, t.time, t.hasUnit]).toEqual([10, 5, true])
  const short = tableFor([row('a', { tok: '9', time: '5s' })], 60, AT)
  expect([short.tok, short.time]).toEqual([8, 3])
  // A time another table needs is this one's floor, so both draw one column.
  expect(tableFor([row('a')], 60, { hasFamily: false, time: 5 }).time).toBe(5)
  // The family column is the widest word, when it is drawn at all.
  expect(tableFor([row('a', { family: 'opus' }), row('b', { family: 'sonnet' })], 60, { hasFamily: true }).family).toBe(6)
  expect(tableFor([row('a')], 60, AT).family).toBe(0)
})

test('a wide glyph is counted as the two cells it takes', () => {
  const rows = [row('夜間バッチの検証と修復を行う'), row('plain')]
  for (const cols of [24, 30, 39, 60]) {
    for (const line of seated(rows, cols)) expect(cells(line) <= cols, `${cells(line)} cells in ${cols}: ${line}`).toBe(true)
  }
  // Counted in UTF-16 units the first name would pass for 14 cells: it takes 28. Cut, it gives
  // up whole glyphs.
  expect(seated(rows, 30)[0]).toBe('● ▸ 夜間バッチの検証…  12k  3m')
  expect(cells(seated(rows, 30)[0] ?? '')).toBe(30)
  expect(seated(rows, 29)[0]).toBe('● ▸ 夜間バッチの検…   12k  3m')
  expect(cells(seated(rows, 29)[0] ?? '')).toBe(29)
  expect(seated(rows, 60)[0]).toBe('● ▸ 夜間バッチの検証と修復を行う  12k tok  3m')
})

test('a row whose name would say too little keeps its name and gives up its figures', () => {
  // A workflow's row also holds its count and its stop: 16 cells after its name.
  const run = row('nightly-audit', { lead: '▸ ⟁ ', after: 16 })
  const agent = row('Audit billing')
  // At 37 cells the name's column is 26: the workflow's name gets the six cells left of it.
  expect(seated([run, agent], 37)).toEqual(['● ▸ ⟁ night…                  12k  3m', '● ▸ Audit billing             12k  3m'])
  // At 36 it would get five. Out of the table, it no longer holds the other rows' unit back.
  expect(seated([run, agent], 36)).toEqual(['● ▸ ⟁ nightly-audit', '● ▸ Audit billing  12k tok  3m'])
  expect(tableFor([run, agent], 36, AT).hasUnit).toBe(true)
  expect(tableFor([run, agent], 37, AT).hasUnit).toBe(false)
  // Narrower still, its name is cut to what the pane has left.
  const fitted = tableFor([run], 30, AT).rows[0]
  expect(fitted).toEqual({ label: '▸ ⟁ nightly…', why: '', hasFigures: false })
  // However little that is: a long count leaves the name three cells of 30, and the row still fits.
  const busy = row('nightly-audit', { lead: '▸ ⟁ ', after: 21 })
  expect(tableFor([busy, agent], 30, AT).rows[0]).toEqual({ label: '▸ ⟁ ni…', why: '', hasFigures: false })
  for (let cols = 30; cols <= 45; cols++) {
    const { label, hasFigures } = tableFor([busy, agent], cols, AT).rows[0]!
    // Its figures come back once its name has six cells beside them.
    expect(hasFigures, `${cols} cells`).toBe(cols >= 42)
    if (!hasFigures) expect(2 + cells(label) + 21 <= cols, `${cols} cells: ${label}`).toBe(true)
  }
  // With nothing left at all, the name is its ellipsis.
  expect(tableFor([row('nightly-audit', { lead: '▸ ⟁ ', after: 30 })], 30, AT).rows[0]?.label).toBe('▸ ⟁ …')
})

test('a why takes what room is left beside its name, from 56 cells, and needs 8', () => {
  const bad = row('Run test suite', { why: 'API error' })
  expect(seated([bad], 55, { hasFamily: false })).toEqual(['● ▸ Run test suite  12k tok  3m'])
  expect(seated([bad], 56, { hasFamily: true })).toEqual(['● ▸ Run test suite API error sonnet  12k tok  3m'])
  // A long one is cut to the room, and gone when less than 8 cells are left for it.
  const long = row('Run test suite', { why: `refused: ${'x'.repeat(40)}` })
  expect(seated([long], 60, { hasFamily: true })[0]).toBe('● ▸ Run test suite refused: xxxxxxxxxxx… sonnet  12k tok  3m')
  expect(cells(seated([long], 60, { hasFamily: true })[0] ?? '')).toBe(60)
  const crowded = row('A name that takes nearly all of the room it has', { why: 'API error' })
  expect(tableFor([crowded], 60, { hasFamily: true }).rows[0]?.why).toBe('')
})

test('room kept clear after the last column comes out of the name', () => {
  const tasks = [row('Watch the deploy log', { lead: '', family: 'monitor', tok: undefined }), row('npm run dev', { lead: '', family: 'shell', tok: undefined })]
  expect(seated(tasks, 39, { hasFamily: true, trail: 5 })).toEqual(['● Watch the deploy log monitor  3m', '● npm run dev          shell    3m'])
  expect(seated(tasks, 38, { hasFamily: true, trail: 5 })[0]).toBe('● Watch the deploy l… monitor  3m')
  expect(seated(tasks, 38, { hasFamily: true })[0]).toBe('● Watch the deploy log monitor  3m')
})

const DESK = { hasFamily: true, fixed: DESK_COLUMNS }

test('in fixed columns the figures take their fixed widths and the name what its widest row needs of the rest', () => {
  const t = tableFor([row('Plan'), row('Check schema drift', { lead: '└ ▸ ' })], 80, DESK)
  expect([t.family, t.tok, t.time, t.trail, t.hasUnit]).toEqual([DESK_COLUMNS.family, DESK_COLUMNS.tokUnit, DESK_COLUMNS.time, 0, true])
  // The widest row's lead and name.
  expect(t.name).toBe(cells('└ ▸ Check schema drift'))
  // However short or long the figures, the widths stay: they do not follow the widest.
  const short = tableFor([row('a', { tok: '9', time: '5s', family: 'opus' })], 80, DESK)
  expect([short.family, short.tok, short.time]).toEqual([t.family, t.tok, t.time])
  // The rest: the mark and its gap, then each fixed column and the gap before it. A name that
  // needs more than that is cut to it.
  const rest = 60 - 2 - (DESK_COLUMNS.family + 1) - (DESK_COLUMNS.tokUnit + 1) - (DESK_COLUMNS.time + 1)
  const long = tableFor([row('x'.repeat(36))], 60, DESK)
  expect([long.name, cells(long.rows[0]?.label ?? '')]).toEqual([rest, rest])
  // A control's place comes out of the rest, and the unit goes before a name falls under 18 cells.
  const kept = tableFor([row('x'.repeat(36))], 60, { ...DESK, trail: 1 + DESK_COLUMNS.control })
  expect([kept.trail, kept.name]).toEqual([1 + DESK_COLUMNS.control, rest - 1 - DESK_COLUMNS.control])
  const tight = tableFor([row('Plan', { lead: '  └ ▸ ' })], 50, { ...DESK, trail: 1 + DESK_COLUMNS.control })
  expect([tight.tok, tight.hasUnit]).toEqual([DESK_COLUMNS.tok, false])
  // A row with no tokens leaves their place to the others; a table with none has none.
  expect(tableFor([row('npm run dev', { tok: undefined, family: 'shell' })], 80, DESK).tok).toBe(0)
  expect(tableFor([row('a', { family: undefined })], 80, DESK).family).toBe(0)
})

test('in fixed columns a why is never beside the name: it is fitted to the line under it', () => {
  const bad = row('Run test suite', { why: 'API error' })
  const t = tableFor([bad], 80, DESK)
  expect(t.rows[0]).toEqual({ label: '▸ Run test suite', why: 'API error', hasFigures: true })
  // Even where the terminal would say nothing of it, the line under the name has room.
  expect(tableFor([bad], 40, DESK).rows[0]?.why).toBe('API error')
  const long = row('Run test suite', { lead: '  └ ▸ ', why: `refused: ${'x'.repeat(80)}` })
  const why = tableFor([long], 60, DESK).rows[0]?.why ?? ''
  expect(cells(why)).toBe(60 - 2 - 6)
  expect(why.endsWith('…')).toBe(true)
})

test('a workflow\'s count is said in words only where every workflow row keeps its name', () => {
  const words = (name: string, count: string) => row(name, { lead: '▸ ⟁ ', after: 1 + cells(count), family: undefined })
  const agent = row('Audit billing')
  const both = [words('review-services', '19 of 30 · 1 failed'), words('ship-notes', '1 of 2'), agent]
  const at = (cols: number) => roomForWords(both, tableFor(both, cols, { ...DESK, trail: 1 + DESK_COLUMNS.control }))
  expect(at(80)).toBe(true)
  expect(at(59)).toBe(false)
  // One row short of room is enough to say no for all of them.
  const turn = Array.from({ length: 80 }, (_, i) => 41 + i).find(cols => at(cols))
  expect(turn !== undefined && turn > 59 && turn <= 80).toBe(true)
  // A name shorter than NAME_ROOM needs only its own length.
  const tiny = [words('wf', '2 of 4 · 1 failed')]
  expect(roomForWords(tiny, tableFor(tiny, 50, DESK))).toBe(true)
  // Rows that are not workflows say nothing.
  expect(roomForWords([agent], tableFor([agent], 30, DESK))).toBe(true)
})

// ---------- sections ----------

test('on Desktop each kind of row has a small dim heading, with space above it, where two or more show', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const ui = await $.ui.mount(paneAt(80, 'desktop'))
  const heads = async () => (await linesOf(ui))
    .filter(el => /^(h-|done-group$|tasks-head$)/.test(keyOf(el)))
    // The line that only clears, with no group to fold, is no heading.
    .map(el => `${keyOf(el) === 'done-group' && !readTree(el).keys.includes('done-toggle') ? 'clear' : keyOf(el)}${el.props?.marginTop ? ' +1' : ''}`)
  await command($, 'skyggn-demo', 'mixed')
  expect(await heads()).toEqual(['h-workflows', 'h-agents +1', 'done-group +1'])
  const head = keyed(await ui.drawn(), 'h-workflows') as Drawn
  expect(kidsOf(head)[0]).toMatchObject({ type: 'Text', props: { dimColor: true, size: 'footnote' }, children: ['workflows'] })
  expect(laid(keyed(await ui.drawn(), 'h-agents'))).toBe('agents')
  // Workflows first, then agents, failures first within each.
  expect(readTree(await ui.drawn()).keys.filter(k => /^(h-|ro-|ao-|done-toggle)/.test(k))).toEqual(['h-workflows', 'ro-demo-run-audit', 'ao-demo-wf-2', 'h-agents', 'ao-demo-tests', 'ao-demo-docs', 'ao-demo-plan', 'ao-demo-schema', 'ao-demo-index', 'done-toggle'])
  // Background tasks keep their own heading's words.
  await command($, 'skyggn-demo', 'background')
  expect(await heads()).toEqual(['h-agents', 'tasks-head +1'])
  // In the same small dim words as the others.
  expect(kidsOf(keyed(await ui.drawn(), 'tasks-head') as Drawn).find(el => el.type === 'Text')).toMatchObject({ props: { dimColor: true, size: 'footnote' }, children: ['background tasks (4)'] })
  // A crowd: the clear of finished agents is no section, and does not stand apart.
  await command($, 'skyggn-demo', 'crowd')
  expect(await heads()).toEqual(['h-workflows', 'h-agents +1', 'clear', 'tasks-head +1'])
  // One kind alone needs no heading, and no space.
  for (const scenario of ['workflow', 'sorting']) {
    await command($, 'skyggn-demo', scenario)
    expect(await heads(), scenario).toEqual([])
  }
  await command($, 'skyggn-demo', 'nested')
  expect(await heads()).toEqual(['clear'])
  // The agents' rows and the finished group are two.
  await command($, 'skyggn-demo', 'failed')
  expect(await heads()).toEqual(['h-agents', 'done-group +1'])
  // The finished group alone has its fold line and nothing more.
  await command($, 'skyggn-demo', 'finished')
  expect(await heads()).toEqual(['done-group'])
  await ui.unmount()
})

test('the terminal draws no heading, no line of space and no line of its own for a why', async ($, on) => {
  engine(on)
  await start($)
  for (const scenario of ['mixed', 'background', 'crowd']) {
    await command($, 'skyggn-demo', scenario)
    const ui = await $.ui.mount(paneAt(80))
    const keys = readTree(await ui.drawn()).keys
    expect(keys.filter(k => /^(h-|aw-)/.test(k)), scenario).toEqual([])
    expect(JSON.stringify(await ui.drawn()), scenario).not.toMatch(/marginTop|"size"|minWidth|flexGrow/)
    await ui.unmount()
  }
})

test('facts pack into lines that fit, and break only between two', () => {
  const facts = ['context 53k', 'out 9.1k', 'cache hit 94%']
  expect(packed(facts, 80)).toEqual(['context 53k · out 9.1k · cache hit 94%'])
  expect(packed(facts, 38)).toEqual(['context 53k · out 9.1k · cache hit 94%'])
  expect(packed(facts, 37)).toEqual(['context 53k · out 9.1k', 'cache hit 94%'])
  expect(packed(facts, 21)).toEqual(['context 53k', 'out 9.1k', 'cache hit 94%'])
  // A fact wider than the room stands alone, for the surface to cut.
  expect(packed(facts, 5)).toEqual(facts)
  expect(packed(['tools Read×9', 'Grep×5', 'Agent×1'], 20, ' ')).toEqual(['tools Read×9 Grep×5', 'Agent×1'])
  expect(packed([], 10)).toEqual([])
})
