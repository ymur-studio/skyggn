// The band above the prompt as data: its cells, what needs the person, the open button, the clear
// or its undo, and when it hides; its row, the open button alone while it is down, and its
// AbovePrompt hook (bandHooks).
import { atom, read } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { AgentState, View } from '../types'
import { BAND_GAP, BUTTON_CHROME, CLEAR, CLEAR_GAP, NAME_MIN, NEED_GAP, NEED_NAME, NEED_QUIET_NAME, OPEN, UNDO } from './constants'
import { NO_DEMO, NO_SHOWN } from './defaults'
import type { Look } from './palette'
import { limits } from './options'
import { cells, fit, fmtAge, oneLine } from './text'
import type { Cell } from './text'
import { fmtTok, isGoing, needsYou, runLive, seen, shown, tokens } from './view'
import type { Alert } from './view'
import { currentView, demoOn, drawnLook, isOff, openButtonInForce, viewClock } from './state'
import { barColor, FILL_WIDTH, rail, strip, STRIP_ALT, stripHeight, stripRail } from './picture'
import { shownCell } from './usage'
import { clearable, undoShown } from './changes'
import { perform } from './acts'

const cards = atom({ plugin: 'skyggn', key: 'cards' } as const, {}, { shape: 'cards-3' })
const demo = atom({ plugin: 'skyggn', key: 'demo' } as const, NO_DEMO, { shape: 'demo-1' })
const usageShown = atom({ plugin: 'skyggn', key: 'usageShown' } as const, NO_SHOWN, { shape: 'usage-shown-1' })

// ---------- layer 0: the band, as data ----------

// The band as data: the lead, each later cell behind a `·` of its own, what needs the person when
// anything does, then the open button, and after it the clear, or the undo of the last one, when
// there is either.
export type Band = { lead: Cell[]; cells: Cell[]; need?: { text: string; color?: string }; clear?: { text: string; isDim: boolean } }

// What needs the person most, in words and in the band's color for it, or nothing. A name gets
// at most `room` cells, and with less than NAME_MIN the need counts instead of naming; `isMark`
// keeps only its mark and count. A quiet agent's silence is told by the shown clock, which can
// trail the true one: never as less than it takes to be quiet.
function needWords(needs: Alert[], now: number, room: number, look: Look, quietMs = 0, isMark = false): Band['need'] {
  const failed = needs.flatMap(n => (n.kind === 'failed' ? [n.card] : []))
  const failedTasks = needs.filter(n => n.kind === 'task').length
  const quiet = needs.flatMap(n => (n.kind === 'quiet' ? [n.card] : []))
  const isNamed = room >= NAME_MIN && !isMark
  const one = failed.length === 1 ? failed[0] : undefined
  if (one && isNamed) return { color: look.state.failed, text: `✕ ${fit(oneLine(one.label), Math.min(room, NEED_NAME))} failed` }
  if (failed.length) return { color: look.state.failed, text: isMark ? `✕ ${failed.length}` : `✕ ${failed.length} failed` }
  if (failedTasks) return { color: look.state.failed, text: isMark ? `✕ ${failedTasks}` : `✕ ${failedTasks} task${failedTasks === 1 ? '' : 's'} failed` }
  const first = quiet[0]
  if (first && isNamed) return { color: look.state.quiet, text: `◌ ${fit(oneLine(first.label), Math.min(room, NEED_QUIET_NAME))} quiet ${fmtAge(Math.max(quietMs, now - first.lastSeenAt))}` }
  if (first) return { color: look.state.quiet, text: isMark ? `◌ ${quiet.length}` : `◌ ${quiet.length} quiet` }
  return undefined
}

// The cells a row lays out: its parts and gaps, each `·` and its gap, then each press in its
// brackets: the need and its gap, the open button, and the clear or its undo after its gap.
function bandWidth(b: Band): number {
  const lead = b.lead.reduce((sum, c) => sum + 1 + cells(c.text), -1)
  const rest = b.cells.reduce((sum, c) => sum + 3 + cells(c.text), 0)
  const need = b.need ? BUTTON_CHROME + cells(b.need.text) + NEED_GAP : 0
  return lead + rest + BAND_GAP + need + BUTTON_CHROME + cells(OPEN) + (b.clear ? CLEAR_GAP + BUTTON_CHROME + cells(b.clear.text) : 0)
}

// Whether the band offers its clear: an agent a clear would forget, or a task that has ended.
// Pure, so a test can ask it directly.
export function clearsInBand(v: View): boolean {
  return clearable(seen(v.cards), v.runs).length > 0 || Object.values(v.tasks).some(t => t.status !== 'running')
}

// What the band says, fitted to `room` cells. Zero says nothing: no `0 done`, no `0 tok`. `✕`
// is kept for a failure the person has yet to look at, so a workflow shows its progress alone.
// Pure, so a test can ask it directly.
// `isUndo`: the last clear can still be undone, and the clear's place offers that instead.
// `at.shownAt` is the time it tells, where it is not `at.now`.
// `at.usage` is the session's own figures' cell, when there is one to draw.
// `at.look` is the band's look, which it is drawn in.
export function bandCells(v: View, at: { now: number; shownAt?: number; quietMs: number; isDemo: boolean; realHidden: number; isUndo?: boolean; usage?: Cell; look: Look }, room: number): Band {
  const look = at.look
  const all = seen(v.cards)
  const count = (state: AgentState) => all.filter(c => c.status === state).length
  const live = count('running')
  const done = count('done')
  const needs = needsYou(v, at.now, at.quietMs)
  // A failure already looked at is no longer a need, and stays as a count.
  const failed = count('failed') - needs.filter(n => n.kind === 'failed').length
  const tasks = Object.values(v.tasks).filter(t => t.status === 'running').length
  const total = all.reduce((sum, c) => sum + tokens(c), 0)
  const runs = Object.values(v.runs)
    .sort((a, b) => a.startedAt - b.startedAt)
    .map(r => ({ r, name: oneLine(r.name), mine: all.filter(c => c.runId === r.id) }))
    // A run with no agent known yet has no row in the pane, so the band waits for its first too.
    .filter(({ r, mine }) => mine.length > 0 && runLive(r, mine))
    .map(r => ({ name: r.name, finished: r.mine.filter(c => c.status !== 'running').length, total: r.mine.length }))
  const progress = (list: typeof runs) => `${list.reduce((n, r) => n + r.finished, 0)}/${list.reduce((n, r) => n + r.total, 0)}`
  const isBare = !live && !done && !failed && !runs.length && !tasks && !total && !at.realHidden

  // One way to draw the row: what has been given up, the cells a workflow's name may take (0
  // for none) and the cells a name in the need may take.
  type Shape = { gone: string[]; names: number; need: number }
  const build = (s: Shape): Band => {
    const has = (what: string) => !s.gone.includes(what)
    const runCells: Cell[] = s.names > 0
      ? runs.map(r => ({ text: ['⟁', fit(r.name, s.names), progress([r])].filter(Boolean).join(' '), color: look.workflow, isName: true }))
      : [{ text: runs.length > 1 ? `⟁ ${runs.length} workflows ${progress(runs)}` : `⟁ ${progress(runs)}`, color: look.workflow }]
    const counted: Cell[] = [
      ...(live ? [{ text: `${live} agent${live === 1 ? '' : 's'} live`, color: look.state.running }] : []),
      // With nothing live, the done count leads the row, in its own color.
      ...(done && has('done') ? [live ? { text: `${done} done`, isDim: true } : { text: `${done} done`, color: look.state.done }] : []),
      ...(failed && has('failed') ? [{ text: `${failed} failed`, color: look.state.failed }] : []),
      ...(runs.length && has('runs') ? runCells : []),
      ...(tasks && has('tasks') ? [{ text: `${tasks} task${tasks === 1 ? '' : 's'}`, color: look.state.running }] : []),
      ...(total && has('tok') ? [{ text: `${fmtTok(total)} tok` }] : []),
      ...(at.usage && has('usage') ? [at.usage] : []),
      ...(at.realHidden && has('hidden') ? [{ text: `${at.realHidden} real hidden`, color: look.demo }] : []),
    ]
    const lead: Cell[] = [
      { text: '◈', color: look.cool, isBold: true },
      ...(isBare && has('skyggn') ? [{ text: 'skyggn', color: look.cool, isBold: true }] : []),
      ...(at.isDemo ? [{ text: 'DEMO', color: look.demo, isBold: true }] : []),
      ...counted.slice(0, 1),
    ]
    const clear = !has('clear') ? undefined : at.isUndo ? { text: UNDO, isDim: false } : clearsInBand(v) ? { text: CLEAR, isDim: true } : undefined
    const need = needWords(needs, at.shownAt ?? at.now, s.need, look, at.quietMs, !has('words'))
    return { lead, cells: counted.slice(1), ...(need ? { need } : {}), ...(clear ? { clear } : {}) }
  }

  // Too narrow, the row gives things up in this order: the clear, or its undo, which the pane
  // offers too; the session's own figures, which the pane's foot has too; the token total; the
  // workflows' names, cut shorter and then gone, which leaves one workflow its count and folds
  // several into one cell; the done count; tasks; the workflows; the failures seen; the real
  // agents hidden; `skyggn`; the name in the need, cut and then counted; and last the need's
  // words, which leaves its mark and count. The open button, the need's mark, the live count and
  // DEMO never go.
  let shape: Shape = { gone: [], names: Math.max(0, ...runs.map(r => cells(r.name))), need: NEED_NAME }
  const tries = [shape]
  const next = (change: Partial<Shape>) => {
    shape = { ...shape, ...change }
    tries.push(shape)
  }
  next({ gone: ['clear'] })
  next({ gone: [...shape.gone, 'usage'] })
  next({ gone: [...shape.gone, 'tok'] })
  for (let n = shape.names - 1; n >= NAME_MIN; n--) next({ names: n })
  next({ names: 0 })
  for (const what of ['done', 'tasks', 'runs', 'failed', 'hidden', 'skyggn']) next({ gone: [...shape.gone, what] })
  for (let n = NEED_NAME - 1; n >= NAME_MIN - 1; n--) next({ need: n })
  next({ gone: [...shape.gone, 'words'] })

  for (const s of tries) {
    const band = build(s)
    if (bandWidth(band) <= room) return band
  }
  // Narrower than the least it can say: the row is drawn as short as it gets, and the terminal cuts it.
  return build(shape)
}

// Whether the band is down, by the true clock: once every agent and task has stood ended for
// `hideMs`, and before the first. A hide time of 0 keeps it up always, even before the first
// agent, and so does an undo still open. Pure, so the poller can ask it as the band would.
function bandHidden(v: Pick<View, 'cards' | 'runs' | 'tasks'>, now: number, hideMs: number, isUndo: boolean): boolean {
  const all = seen(v.cards)
  const taskList = Object.values(v.tasks)
  const isLive = all.some(c => c.status === 'running') || taskList.some(t => t.status === 'running')
  const lastEnd = Math.max(0, ...all.map(c => c.endedAt), ...taskList.map(t => t.endedAt))
  const isEmpty = all.length === 0 && taskList.length === 0
  // A run still going is at work, whatever its agents say, so the band stays up for it: from
  // its first known agent on, which is when the band and the pane have something of it to show.
  const hasGoingRun = Object.values(v.runs).some(r => isGoing(r) && all.some(c => c.runId === r.id))
  return hideMs > 0 && !isUndo && (isEmpty || (!isLive && !hasGoingRun && now - lastEnd > hideMs))
}

// ---------- layer 0: the band's row ----------

// Layer 0's row, under its picture when that is on, or null when the band is hidden: its hook then
// draws the open button alone (idleRow). The walkthrough reads it too. `cols` is the room across, which only the terminal counts in cells.
async function bandRow($: EngineInterface, els: { Box: any; Text: any; Button: any; Svg?: any }, cols: number, surface: string): Promise<JSX.Element | null> {
  const { Box, Text, Button } = els
  const isDemo = await demoOn($)
  const v = await currentView($)
  const all = seen(v.cards)
  const { now, shownAt, quietMs, hideMs } = await viewClock($)
  // The picture goes by the fold's press, else the setting, unless the step that loaded the demo
  // asked otherwise.
  const picks = await drawnLook($)
  const picture = (await read($, demo)).picture ?? picks.band
  // While the last clear can be undone the band stays up to offer it, even with nothing left.
  // Its time runs on the session's clock, under a demo too.
  const { isUndo } = await undoShown($)
  if (bandHidden(v, now, hideMs, isUndo)) return null

  const realHidden = isDemo ? seen(await read($, cards)).filter(c => c.status === 'running').length : 0
  // The session's own figures in one cell, with `usage` on. They are real, and a demo draws the
  // same every time, so a demo shows none.
  const look = picks.bandLook
  const figures = limits.usage && !isDemo ? shownCell(await read($, usageShown), look) : undefined
  // The terminal gets one row that never wraps: the cells that fit, each held to its width, with
  // only a name left free to be cut. Elsewhere the width has no unit to count in, so every cell
  // is drawn and the row wraps.
  const isTerminal = surface === 'terminal'
  const band = bandCells(v, { now, shownAt, quietMs, isDemo, realHidden, isUndo, look, ...(figures ? { usage: figures } : {}) }, isTerminal ? cols : Infinity)
  const held = isTerminal ? 0 : undefined
  const words = (c: Cell) =>
    c.isDim
      ? <Text dimColor>{c.text}</Text>
      : <Text color={c.color} bold={c.isBold} wrap={isTerminal && c.isName ? 'truncate-end' : undefined}>{c.text}</Text>
  // The need and the open button press alike: the pane opens at what needs the person, if anything does.
  const press = () => perform($, { do: 'reveal' })
  // A press on the clear does what it said when it was drawn.
  const pressClear = () => perform($, isUndo ? { do: 'undo-clear', via: 'band' } : { do: 'clear-all' })
  // The need, the open button and the clear share one Box, so a wrap can't strand one of them. In
  // the terminal each is a real button, drawn in its brackets as the open button is, so every press
  // reads as one; elsewhere the need and the clear are plain, as the app draws its own buttons.
  const ending = [
    ...(band.need
      ? [isTerminal
        ? <Button key="skyggn-need" label={band.need.text} onPress={press}><Text color={band.need.color}>{band.need.text}</Text></Button>
        : <Button key="skyggn-need" plain label={band.need.text} onPress={press}><Text color={band.need.color}>{band.need.text}</Text></Button>]
      : []),
    <Button key="skyggn-open" label={OPEN} onPress={press} />,
    ...(band.clear
      ? [isTerminal
        ? <Button key="skyggn-clear" label={band.clear.text} onPress={pressClear} />
        : band.clear.isDim
          ? <Button key="skyggn-clear" plain dimColor label={band.clear.text} onPress={pressClear} />
          : <Button key="skyggn-clear" plain label={band.clear.text} onPress={pressClear} />]
      : []),
  ]

  const row = (
    <Box key="skyggn-band" flexDirection="row" flexWrap={isTerminal ? undefined : 'wrap'} columnGap={1}>
      <Box flexDirection="row" columnGap={1} flexShrink={held}>{band.lead.map(words)}</Box>
      {band.cells.map(c => (
        // Each `·` shares a Box with the cell after it, so a wrap can't strand one.
        <Box flexDirection="row" columnGap={1} flexShrink={c.isName ? undefined : held}>
          <Text dimColor>·</Text>
          {words(c)}
        </Box>
      ))}
      {ending.length > 1
        ? <Box flexDirection="row" columnGap={NEED_GAP} flexShrink={held} marginLeft={BAND_GAP - 1}>{ending}</Box>
        : <Box flexShrink={held} marginLeft={BAND_GAP - 1}>{ending}</Box>}
    </Box>
  )
  // The terminal draws no Svg, though its table names one. With no agent there is nothing to picture.
  const Svg = !isTerminal && picture && all.length > 0 && 'Svg' in els ? els.Svg : undefined
  if (!Svg) return row
  const floor = [...all].sort((a, b) => a.startedAt - b.startedAt)
  // A press under a bar opens the pane on that agent's row.
  const spots = stripRail(floor, now, quietMs, isDemo, cols)
  // LAYERS-BEGIN: the strip is an image, which swaps with no blank when a step changes it. Its Svg
  // takes no key of its own (the drawn tree keeps none) and is the only child of a keyed Box.
  const stripBox = (
    <Box key="skyggn-picture-box" width="100%">
      <Svg alt={STRIP_ALT} source={strip(floor, now, quietMs, isDemo, look, shownAt)} width={FILL_WIDTH} height={stripHeight(cols)} />
    </Box>
  )
  // LAYERS-END
  return (
    <Box key="skyggn-pictured" flexDirection="column">
      {stripBox}
      {rail(els, 'skyggn-rail', 'b', spots, c => barColor(c, shown(c, now, quietMs), look), id => () => perform($, { do: 'reveal', id }), look)}
      {row}
    </Box>
  )
}

// The row while the band is down: `◈ skyggn` and the open button. Under a demo it says DEMO,
// and while the demo hides real agents at work it counts them, each in the band's own words and
// given up in the band's order as the terminal narrows; nothing else joins it. On Desktop its
// press opens the pane on its look fold; elsewhere on the pane alone, where in the terminal an
// open fold can take the list's place.
async function idleRow($: EngineInterface, els: { Box: any; Text: any; Button: any }, cols: number, surface: string): Promise<JSX.Element> {
  const { Box, Text, Button } = els
  const isDemo = await demoOn($)
  const realHidden = isDemo ? seen(await read($, cards)).filter(c => c.status === 'running').length : 0
  const { now, quietMs } = await viewClock($)
  const isTerminal = surface === 'terminal'
  // The band as it reads with nothing of its own to count: no agent, workflow or task, so no need
  // and no clear.
  const v = await currentView($)
  const { bandLook } = await drawnLook($)
  const idle = bandCells({ ...v, cards: {}, runs: {}, tasks: {} }, { now, quietMs, isDemo, realHidden, look: bandLook }, isTerminal ? cols : Infinity)
  const held = isTerminal ? 0 : undefined
  const press = () => perform($, surface === 'desktop' ? { do: 'reveal', look: true } : { do: 'reveal' })
  return (
    <Box key="skyggn-idle" flexDirection="row" columnGap={1}>
      <Box flexDirection="row" columnGap={1} flexShrink={held}>
        {idle.lead.map(c => <Text color={c.color} bold={c.isBold}>{c.text}</Text>)}
      </Box>
      {idle.cells.map(c => (
        <Box flexDirection="row" columnGap={1} flexShrink={held}>
          <Text dimColor>·</Text>
          <Text color={c.color} bold={c.isBold}>{c.text}</Text>
        </Box>
      ))}
      <Box flexShrink={held} marginLeft={BAND_GAP - 1}><Button key="skyggn-open" label={OPEN} onPress={press} /></Box>
    </Box>
  )
}

// The band's hook, which `register` registers in its place.
export function bandHooks(on: Parameters<Register>[0]): void {
  // What each terminal row was last drawn as, by instance: the band or the open button alone, and
  // the width. A row that has only just appeared beside a docked pane, or as one docks, can be
  // left showing an open button that no press reaches, until it is next drawn. So a row's first
  // draw, its first at a new width, and its first after the band and the open button alone trade
  // places, ask for one more.
  const drawnAt = new Map<string, string>()

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // Off in this thread: the band draws nothing of its own, on every surface, whatever is at work (an open
    // pane, which a narrow terminal stands above the prompt, draws only the way back).
    if (await isOff($)) {
      if (e.surface === 'terminal') drawnAt.delete(e.requestId)
      return next(e)
    }
    const els = $.ui.resolve(e)
    const cols = e.props.bodyColumns
    const band = e.props.hasSurvey ? null : await bandRow($, els, cols, e.surface)
    // While the band is down and no survey holds the row, its open button stands alone.
    const isIdle = !band && !e.props.hasSurvey && openButtonInForce()
    const row = band ?? (isIdle ? await idleRow($, els, cols, e.surface) : null)
    if (!row) {
      // Only the terminal keeps what it drew. Another surface that draws the same band with
      // nothing in it must leave that alone, or the two would draw each other again without end.
      if (e.surface === 'terminal') drawnAt.delete(e.requestId)
      return next(e)
    }
    const drawnAs = `${band ? 'band' : 'idle'} ${cols}`
    if (e.surface === 'terminal' && cols > 0 && drawnAt.get(e.requestId) !== drawnAs) {
      drawnAt.set(e.requestId, drawnAs)
      $.ui.invalidate('ui.render')
    }
    const below = await next(e)
    const { Box } = els
    return below ? <Box flexDirection="column">{row}{below}</Box> : row
  })
}

export { bandHidden, bandRow }
