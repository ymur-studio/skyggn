// The pane, layers 1 to 3: its demo menu and banner, and its `Pane` hook, which `register`
// registers in its place.
import { atom, read } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { Card, Run, Task, Walk } from '../types'
import { runEnd } from './export'
import { DONE_GROUP, eyeChecks, LEGEND, LOOK_FOLD, readTree, TASKS_DONE, VERSION } from './scenarios'
import type { Act, Surface } from './scenarios'
import { BUTTON_CHROME, CLEAR, DEMO_MENU, DEMO_SAYS, DESK_COLUMNS, FAILED_SHOWN, FAMILY_FROM, FOUND, GUTTER, IN_RUN, NAME_MIN, NEXT_CASE, STOP, STOP_ALL, TIME_MIN, UNDO, UNIT } from './constants'
import { NO_DEMO, NO_SHOWN, NOT_EXPORTED } from './defaults'
import { dotOf, EXTRAS, extrasOffered, HUE_ROWS, isSame, look, shownKeys } from './palette'
import type { Extra, HueKey } from './palette'
import { HUE_NAMES } from './look/hue'
import type { Hue } from './look/hue'
import { isIdea, ownDot } from './look'
import { limits } from './options'
import { cells, fit, fmtAge, oneLine, wrapped } from './text'
import { elapsed, family, fmtTok, forest, hue, isKnownModel, isStopping, matchesState, own, REPORT_LINES, runColor, runLive, runProgress, runState, SAID_LINES, seen, shown, SORTERS, STATE_MARK, subtree, tokens, toolMix } from './view'
import { currentView, currentWords, defaultStands, demoOn, drawnLook, freshLook, isOff, viewClock } from './state'
import { FILL_WIDTH, FLOOR_ALT, groupOf, hologram, HOLOGRAM_ALT, hologramHeight, hologramLayers, hologramRail, HOVER_ALT, mostWatched, PICTURE_BUILT_IN, pictureTokens, pillarColor, rail } from './picture'
import { shownLines, toldOf } from './usage'
import { clearable, undoCount, undoShown } from './changes'
import { paneDrawnAt, perform, setPaneDrawnAt, turnSkyggn } from './acts'
import { startTour } from './walk'
import { bandRow } from './band'
import { packed, roomForWords, tableFor } from './rows'
import type { RowFit, RowSpec, Table } from './rows'
import { eyesCard, tourCard, walkCard } from './walkcards'
import { BAND_COLORS_OPTIONS, COLORS_OPTIONS, COPIES_OPTIONS, DEMO_OPTIONS, extraDrawn, extrasNote, hologramLegend, HUE_WORDS, IDEA_OPTIONS, LABEL_OPTIONS, LEGEND_BARS, LEGEND_FIGURES, LEGEND_KEY, LEGEND_MARKS, LEGEND_SIGNS, LEGEND_TOP, LOOK_NAME, LOOK_WORDS, PALETTE_OPTIONS, SORT_OPTIONS, STATE_OPTIONS } from './legend'
import { canBackdrop, ideaShown } from './backdrop'

const cards = atom({ plugin: 'skyggn', key: 'cards' } as const, {}, { shape: 'cards-3' })
const exported = atom({ plugin: 'skyggn', key: 'exported' } as const, NOT_EXPORTED)
const demo = atom({ plugin: 'skyggn', key: 'demo' } as const, NO_DEMO, { shape: 'demo-1' })
const walk = atom({ plugin: 'skyggn', key: 'walk' } as const, { active: false, index: 0, stage: 'intro', results: {} } as Walk, { shape: 'walk-1' })
const usageShown = atom({ plugin: 'skyggn', key: 'usageShown' } as const, NO_SHOWN, { shape: 'usage-shown-1' })
const ran = atom({ plugin: 'skyggn', key: 'ran' } as const, false)

const PANE = 'skyggn'
// What the picture's markup holds while it draws its dashed lines, which the legend speaks of then alone.
const LEVELS_MARK = '<g class="levels">'

// ---------- the pane's foot: the demo's menu and banner ----------

// Always in the pane's foot, so a demo is one click away while building or showing the mod.
// The menu and its button share a Box that can't shrink: the foot wraps them as a pair. A pane
// too narrow for the pair gets the two apart, and the foot wraps them one by one. In the terminal
// the button is a real one, in its brackets, as every press of the foot is there.
async function demoPicker($: EngineInterface, els: { Box: any; Button: any; Select?: any }, cols: number, isTerminal: boolean): Promise<JSX.Element[]> {
  const { Box, Button, Select } = els
  if (!Select) return []
  const d = await read($, demo)
  const value = d.scenario || 'off'
  // A fixture is listed only while it is on, so the menu's value always names one of its options.
  const options = DEMO_OPTIONS.some(o => o.value === value) ? DEMO_OPTIONS : [...DEMO_OPTIONS, { value }]
  const picked = options.find(o => o.value === value)
  const menu = <Select key="demo-pick" label={DEMO_MENU} value={value} options={options} onSelect={(scenario: string) => perform($, { do: 'pick-demo', scenario })} />
  const next = !d.scenario
    ? null
    : isTerminal
      ? <Button key="demo-next" label={NEXT_CASE} onPress={() => perform($, { do: 'next-demo' })} />
      : <Button key="demo-next" plain label={NEXT_CASE} onPress={() => perform($, { do: 'next-demo' })} />
  // What the terminal spends on the pair: the menu as `demo: mixed ▾`, a gap, and the button in its brackets.
  const pair = cells(`${DEMO_MENU}: ${picked?.label ?? value} ▾`) + 2 + BUTTON_CHROME + cells(NEXT_CASE)
  if (next && pair > cols) return [menu, next]
  return [<Box key="demo-tools" flexDirection="row" columnGap={2} flexShrink={0}>{menu}{next}</Box>]
}

// On top while a demo is on: one row that says so, with the way out. Then what the demo hides,
// and that a press on a fake agent sent nothing: the point first, so no width cuts it.
async function demoBanner($: EngineInterface, els: { Box: any; Text: any; Button: any }): Promise<JSX.Element[]> {
  const { Box, Text, Button } = els
  const d = await read($, demo)
  const realLive = seen(await read($, cards)).filter(c => c.status === 'running').length
  return [
    <Box key="demo-banner" flexDirection="row" flexWrap="wrap" columnGap={2}>
      <Text color={look.demo} bold>DEMO · fake agents</Text>
      <Button key="demo-off" label="end demo" onPress={() => perform($, { do: 'demo-off' })} />
    </Box>,
    ...(realLive ? [<Text key="demo-real" color={look.demo}>{`${realLive} real agent${realLive === 1 ? '' : 's'} running, hidden while the demo is on`}</Text>] : []),
    ...d.log.map((line, i) => <Text key={`demo-log-${i}`} color={look.demo} wrap="truncate-end">{`${DEMO_SAYS}${line}`}</Text>),
  ]
}

// ---------- layers 1 to 3: the pane ----------

// The pane's hook, which `register` registers in its place.
export function paneHooks(on: Parameters<Register>[0]): void {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    if (e.surface === 'terminal' && e.props.bodyColumns !== paneDrawnAt) {
      setPaneDrawnAt(e.props.bodyColumns)
      $.ui.invalidate('ui.render')
    }
    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els
    // Off in this thread: one dim line and the way back, nothing else. A demo, the tour and the eye checks
    // stay as they are, hidden, and show again at on. Too narrow for both, the button goes under the line,
    // and the line breaks between its words.
    if (await isOff($)) {
      return (
        <Box key="skyggn-off" flexDirection="row" flexWrap="wrap" columnGap={2}>
          <Text dimColor wrap="wrap">skyggn is off in this thread</Text>
          <Button key="skyggn-on" label="turn on" onPress={() => turnSkyggn($, true)} />
        </Box>
      )
    }
    const Select = 'Select' in els ? els.Select : undefined
    const Input = 'Input' in els ? els.Input : undefined
    const isTerminal = e.surface === 'terminal'
    // What this session draws, and the palette it draws in.
    const picks = await drawnLook($)
    // While a demo a step loaded is on, the picture is drawn with its built-in rows, so the step sees
    // what it judges; the person's own come back with the demo's end. The fold still shows them.
    const set = (await read($, demo)).builtInRows === true ? PICTURE_BUILT_IN : picks.pictureSet
    // The name alone won't do: the terminal's table answers to Svg too, and draws it as nothing.
    // With its picture switched off the pane is drawn as where none can be.
    const hasHologram = !isTerminal && 'Svg' in els && picks.pane
    const isDemo = await demoOn($)
    const v = { ...(await currentView($)), ...(await currentWords($)) }
    // What each thing is goes by the true clock, `now`; every time the pane tells, by `shownAt`.
    const { now, shownAt, quietMs } = await viewClock($)
    const everyone = seen(v.cards).sort((a, b) => a.startedAt - b.startedAt)
    const runList = Object.values(v.runs).sort((a, b) => a.startedAt - b.startedAt)
    const taskList = Object.values(v.tasks).sort((a, b) => a.startedAt - b.startedAt)
    const opened = new Set(v.open)
    const traced = new Set(v.deep)
    const cols = Math.max(30, e.props.bodyColumns)
    const wantState = v.stateFilter
    const wantModel = v.modelFilter
    const order = v.sortBy
    const asking = v.confirming
    const writingTo = v.composing
    const saidOn = (about: string) => own(v.notes ?? {}, about) ?? ''
    // Why a press did nothing, in red, set in under the row it was pressed on.
    const noteLine = (key: string, said: string, indent: number) => (
      <Box key={key} flexDirection="row" paddingLeft={indent}>
        <Text color={look.state.failed} wrap="wrap">{said}</Text>
      </Box>
    )
    // The terminal sends keys to the pane only while it holds them. The engine refuses to hand
    // them over while the prompt holds a draft, and then the message box says to click it: a
    // click on the field takes them. Desktop's field takes its keys where it is clicked.
    const hasKeys = !isTerminal || e.props.isFocused
    // The agent whose transcript is in view: the prompt's next Enter goes to it. It is a real
    // agent whatever is on show, so it is named from the real cards.
    const viewing = typeof e.props.view?.agentId === 'string' ? e.props.view.agentId : ''

    const families = [...new Set(everyone.map(c => family(c.model)))].sort()
    const modelPick = families.includes(wantModel) ? wantModel : 'all'
    const compare = SORTERS[order] ?? SORTERS.started
    const all = everyone
      .filter(c => matchesState(c, wantState) && (modelPick === 'all' || family(c.model) === modelPick))
      .sort((a, b) => compare?.(a, b, shownAt) ?? 0)
    const isFiltering = wantState !== 'all' || modelPick !== 'all'
    // Whether there is anything to list at all: an agent, or a background task.
    const hasRows = everyone.length > 0 || taskList.length > 0
    // The empty pane: nothing to list, and no demo that was emptied by hand. Whether anything has
    // run in this session: a clear has forgotten something real.
    const isEmpty = !hasRows && !isDemo
    const w = await read($, walk)
    // The walkthrough and the eye checks judge the empty pane a fresh session gives, so while one is on
    // nothing counts as having run.
    const hasRun = !(w.active && w.mode !== 'tour') && (await read($, ran))
    // The tour and the eye checks speak for themselves: every other way into a demo or the tour
    // stands aside while one is up. The full walkthrough judges the pane as it is, doors and all.
    const isGuided = w.active && (w.mode === 'tour' || w.mode === 'eyes')

    const act = (a: Act) => () => perform($, a)
    // The pane's two doors to the tour. The full walkthrough judges them where they stand, so
    // they stay drawn while it is on, and a press on one does nothing: a tour started there
    // would throw the walkthrough's place and results away.
    const tour = async () => {
      if (!(await read($, walk)).active) await startTour($)
    }

    // A stop takes two presses: the first only asks, by name. The question keeps its end: in a
    // row too narrow for all of it the name gives way, and only where even a short name can't
    // fit is the question itself cut. Too narrow for the answers too, they wrap beneath the
    // question. They share a Box, so they wrap as a pair and no width leaves one behind.
    const confirmRow = (prefix: string, id: string, yes: Act, indent: number, name: string, end = '?') => {
      const room = Math.max(12, cols - indent)
      const named = fit(oneLine(name), Math.max(NAME_MIN, room - cells(STOP) - 1 - cells(end)))
      return (
        <Box key={`${prefix}c-${id}`} flexDirection="row" flexWrap="wrap" columnGap={2} paddingLeft={indent}>
          <Text color={look.state.failed}>{fit(`${STOP} ${named}${end}`, room)}</Text>
          <Box flexDirection="row" columnGap={2} flexShrink={0}>
            <Button key={`${prefix}y-${id}`} plain label="yes, stop" onPress={act(yes)} />
            <Button key={`${prefix}n-${id}`} plain label="cancel" onPress={act({ do: 'cancel-stop', id })} />
          </Box>
        </Box>
      )
    }

    // How a workflow's question ends: with the agents of it that still run, when any do.
    const liveEnd = (mine: Card[]) => {
      const live = mine.filter(c => c.status === 'running').length
      return live ? ` and its ${live} live agent${live === 1 ? '' : 's'}?` : '?'
    }
    // Asked on an agent's row, the question is set in further than under the workflow's own.
    // Where even a short name would push that end off the row, the count of live agents gives
    // way to the name: the row above already says which workflow, and the question stays whole.
    const endOn = (indent: number, name: string, end: string) =>
      cells(STOP) + 1 + Math.min(NAME_MIN, cells(oneLine(name))) + cells(end) <= cols - indent ? end : '?'

    // A row of the list: one to be seated in the table, or a line drawn as it stands.
    type Line = { row: RowSpec; draw: (table: Table, fitted: RowFit) => JSX.Element[] } | { plain: JSX.Element[] }

    // A part of a row in its column: a Box of fixed width, so the figures stack down the pane.
    const seat = (width: number, part: JSX.Element | null, isFigure = false) =>
      <Box width={width} flexShrink={0} justifyContent={isFigure ? 'flex-end' : undefined}>{part}</Box>

    // Off the terminal an agent's row and a workflow's take a quiet shade while their hover group
    // is lit: from the row itself, or from that agent's place under a picture. The terminal has
    // no hover.
    const shade = (group: string) => (group && !isTerminal ? { hover: { scope: group, backgroundColor: look.hover } } : {})

    // Off the terminal a finished row stands back a step, so what runs or failed stands out.
    // A failure never fades.
    const fades = (state: string) => !isTerminal && (state === 'done' || state === 'stopped')

    // One grammar for every row: the state mark, the name and what belongs with it, then the
    // family word, the tokens and the time. `trail` ends the row. The name's column is as wide
    // as the table says. Elsewhere than the terminal it may shrink, since its cells are not
    // counted in the face the words are drawn in, and every row keeps a place for a control so
    // the columns stay put. `group` is the row's hover group.
    const rowOf = (
      key: string, state: string, named: (JSX.Element | null)[], table: Table, fitted: RowFit,
      figures: { family?: JSX.Element; tok?: string; time: string }, trail: JSX.Element | null = null, group = '',
    ) => {
      const tokens = `${figures.tok ?? ''}${table.hasUnit ? UNIT : ''}`
      if (isTerminal) {
        return (
          <Box key={key} flexDirection="row" columnGap={1}>
            <Text color={look.state[state]}>{STATE_MARK[state]}</Text>
            {fitted.hasFigures ? <Box width={table.name} flexDirection="row" columnGap={1}>{named}</Box> : named}
            {fitted.hasFigures && table.family ? seat(table.family, figures.family ?? null) : null}
            {fitted.hasFigures && table.tok ? seat(table.tok, <Text tabular>{tokens}</Text>, true) : null}
            {fitted.hasFigures ? seat(table.time, <Text dimColor tabular>{figures.time}</Text>, true) : null}
            {trail}
          </Box>
        )
      }
      const isFaded = fades(state)
      const mark = isFaded ? <Text color={look.state[state]} dimColor>{STATE_MARK[state]}</Text> : <Text color={look.state[state]}>{STATE_MARK[state]}</Text>
      const tok = isFaded ? <Text tabular dimColor>{tokens}</Text> : <Text tabular>{tokens}</Text>
      // The name's column is as wide as the table says, so the figures stand by the names and
      // any room to spare ends the row. A row without its figures gives its name all of it.
      return (
        <Box key={key} flexDirection="row" columnGap={1} {...shade(group)}>
          {seat(1, mark)}
          <Box {...(fitted.hasFigures ? { width: table.name + (table.spare ?? 0) } : { flexGrow: 1 })} flexShrink={1} minWidth={0} overflow="hidden" flexDirection="row" columnGap={1}>{named}</Box>
          {fitted.hasFigures && table.family ? seat(table.family, figures.family ?? null) : null}
          {fitted.hasFigures && table.tok ? seat(table.tok, figures.tok === undefined ? null : tok, true) : null}
          {fitted.hasFigures ? seat(table.time, <Text dimColor tabular>{figures.time}</Text>, true) : null}
          {table.trail ? seat(table.trail - 1, trail) : null}
        </Box>
      )
    }

    // A family word, or a task's kind, in its column. Desktop's is held to its fixed width.
    const familyWord = (word: string, color: string | undefined, isDim: boolean) => {
      const said = isTerminal ? word : fit(word, DESK_COLUMNS.family)
      return isDim ? <Text color={color} dimColor>{said}</Text> : <Text color={color}>{said}</Text>
    }

    // An agent's state on its row: as everywhere, save that a stop the engine took shows at once.
    const rowState = (c: Card) => (c.status === 'running' && c.stopping !== undefined ? 'stopping' : shown(c, now, quietMs))

    // Layers 2 and 3: what an opened row unfolds, top to bottom. The order is set here, once:
    // why it failed; the summary; the actions, and what one of them asks; the last call, which
    // folds the calls before it, the token breakdown and the tool mix; the counters; then who
    // started it and what it spawned. A workflow's agents are stopped together, never one by
    // one, so where the actions go one of them names its run and offers the run's stop, which
    // asks its question here, under the row it was pressed on.
    const unfolded = (c: Card, indent: number, kids: Map<string, Card[]>): JSX.Element[] => {
      const state = rowState(c)
      const pad = ' '.repeat(indent)
      const room = cols - indent
      const isDeep = traced.has(c.id)
      const lineage = subtree(c, kids)
      const parent = everyone.find(p => p.id === c.parentId)
      const canAct = c.status === 'running' && c.stopping === undefined && !c.runId
      const cacheIn = c.input + c.cacheRead + c.cacheWrite
      const hit = cacheIn ? Math.round((100 * c.cacheRead) / cacheIn) : 0
      const why = c.status === 'failed' ? oneLine(c.why ?? '') : ''
      // Facts as lines of text, as many to a line as fit: a narrow pane breaks between two
      // facts and cuts neither.
      const say = (key: string, facts: string[], style: { color?: string; isDim?: boolean } = {}, step = '', joiner = ' · ') =>
        packed(facts, room - step.length, joiner).map((line, i) => (
          <Text key={i ? `${key}-${i}` : key} color={style.color} dimColor={style.isDim} wrap="truncate-end">{`${pad}${step}${line}`}</Text>
        ))
      const run = c.runId ? own(v.runs, c.runId) : undefined
      const itsAgents = run ? everyone.filter(k => k.runId === run.id) : []
      const canStopAll = run !== undefined && runLive(run, itsAgents) && !isStopping(run, itsAgents)
      const isViewed = viewing === c.id
      const actions = [
        run ? <Text dimColor>{`${IN_RUN}${fit(oneLine(run.name), Math.max(NAME_MIN, room - cells(IN_RUN)))}`}</Text> : null,
        canStopAll ? <Button key={`aa-${c.id}`} label={STOP_ALL} onPress={act({ do: 'ask-stop-all-from', id: c.id })} /> : null,
        // In view, its transcript's button is the way back.
        c.runId ? null : <Button key={`av-${c.id}`} label={isViewed ? 'back' : 'transcript'} onPress={act(isViewed ? { do: 'back' } : { do: 'transcript', id: c.id })} />,
        canAct && Input ? <Button key={`am-${c.id}`} label={writingTo === c.id ? 'cancel message' : 'message'} onPress={act({ do: 'compose', id: c.id })} /> : null,
        canAct ? <Button key={`as-${c.id}`} label={STOP} onPress={act({ do: 'ask-stop', id: c.id })} /> : null,
      ].filter(part => part !== null)
      // How many it spawned and their tokens together are one fact: only a line too narrow for
      // both breaks between them.
      const spawns = lineage.length > 1 ? [`spawned ${lineage.length - 1}`, `with them ${fmtTok(lineage.reduce((s, k) => s + tokens(k), 0))} tok`] : []
      const links = [
        ...(parent ? [`from ${fit(oneLine(parent.label), 24)}`] : []),
        ...(spawns.length && cells(spawns.join(' · ')) <= room ? [spawns.join(' · ')] : spawns),
      ]
      // Its words: what it was asked, then while it runs what it last said or that it is held,
      // and once it has ended what it found. What it was asked is one line, cut where it runs
      // out of room. What it said and found wrap: the first lines show, and whatever is left
      // over, a long line's end too, folds.
      const line = (key: string, text: string, isDim = false) => {
        const said = `${pad}${fit(text, Math.max(NAME_MIN, room))}`
        return isDim ? <Text key={key} dimColor wrap="truncate-end">{said}</Text> : <Text key={key} wrap="truncate-end">{said}</Text>
      }
      const isWhole = traced.has(`${FOUND}${c.id}`)
      // Its first lines as they wrap, then the fold that shows the rest, or folds it again.
      const firstLines = (key: string, text: string[], most: number) => {
        // Whole, each line wraps, set in by its Box so a wrapped line stays under the first.
        if (isWhole) return text.map((said, i) => <Box key={i ? `${key}-${i}` : key} flexDirection="row" paddingLeft={indent}><Text wrap="wrap">{said}</Text></Box>)
        return text.flatMap(said => wrapped(said, Math.max(NAME_MIN, room))).slice(0, most).map((said, i) => line(i ? `${key}-${i}` : key, said))
      }
      const fold = (text: string[], most: number) => {
        const more = text.flatMap(said => wrapped(said, Math.max(NAME_MIN, room))).length - most
        if (more <= 0 && !isWhole) return []
        return [
          <Box key={`l2r-${c.id}`} flexDirection="row" paddingLeft={indent}>
            <Button key={`ar-${c.id}`} plain dimColor label={isWhole ? '▾ less' : `▸ ${more} more`} onPress={act({ do: 'found', id: c.id })} />
          </Box>,
        ]
      }
      const told = (key: string, text: string[], most: number) => [...firstLines(key, text, most), ...fold(text, most)]
      const task = oneLine(c.task ?? '')
      const words: JSX.Element[] = task && task !== oneLine(c.label) ? [line(`l2k-${c.id}`, `asked  ${task}`, true)] : []
      const report = (own(v.reports ?? {}, c.id) ?? '').split('\n').filter(l => l.trim() !== '')
      const isLive = c.status === 'running'
      // A stop it has taken is what the row says of it now, and not that it is held.
      if (isLive && c.waiting && c.stopping === undefined) words.push(line(`l2s-${c.id}`, `waiting · ${fmtAge(shownAt - (c.now?.kind === 'waiting' ? c.now.since : c.lastSeenAt))}`))
      else if (report.length && !isLive) {
        const text = report.map((said, i) => (i ? said : `found  ${said}`))
        words.push(...told(`l2f-${c.id}`, text, REPORT_LINES))
      } else if (c.said) {
        const text = [`said  ${oneLine(c.said)}`]
        words.push(...told(`l2s-${c.id}`, text, SAID_LINES))
      }
      // What a press on it came to, when that was nothing: why, in red, under its buttons.
      const said = saidOn(`agent:${c.id}`)
      // A call still open says how long it has been: one stuck for long must not pass for work.
      const isCalling = isLive && c.busy > 0 && c.now?.kind === 'tool'
      // How long it has run ends the line whole: the call is what gives way.
      const ran = isCalling ? ` · ${fmtAge(shownAt - (c.now?.since ?? shownAt))}` : ''
      const call = `${fit(isCalling ? `now  ${c.now?.text || c.lastTool || '-'}` : `last  ${c.lastTool || '-'}`, Math.max(NAME_MIN, room - 2 - cells(ran)))}${ran}`
      const isSending = writingTo === c.id && (v.draft ?? '') !== ''
      return [
        ...(why ? say(`l2w-${c.id}`, [why], { color: look.state.failed }) : []),
        ...words,
        ...say(`l2a-${c.id}`, [c.type || 'agent', ...(c.background ? ['background'] : []), `${c.steps} step${c.steps === 1 ? '' : 's'}`, state], { isDim: true }),
        // Real buttons, so the terminal draws each in its brackets. They wrap, set in, when the row is too narrow for all.
        ...(actions.length ? [<Box key={`l2e-${c.id}`} flexDirection="row" flexWrap="wrap" columnGap={1} paddingLeft={indent}>{actions}</Box>] : []),
        ...(said ? [noteLine(`l2n-${c.id}`, said, indent)] : []),
        ...(canAct && asking === `agent:${c.id}` ? [confirmRow('a', c.id, { do: 'confirm-stop', id: c.id }, indent, c.label)] : []),
        // The run's own question, with keys of this agent's: its yes stops the whole run.
        ...(run && canStopAll && asking === `run-from:${c.id}` ? [confirmRow('a', c.id, { do: 'confirm-stop-all-from', id: c.id }, indent, run.name, endOn(indent, run.name, liveEnd(itsAgents)))] : []),
        ...(canAct && Input && writingTo === c.id
          ? [
              // Set in by its Box, with no label: a label of spaces would draw a colon of its own.
              <Box key={`l2i-${c.id}`} flexDirection="row" paddingLeft={indent}>
                <Input
                  key={`ai-${c.id}`} placeholder={hasKeys ? `message to ${fit(oneLine(c.label), 24)}` : 'click here to type'} submitLabel="send" autoFocus
                  {...(isSending ? { value: v.draft } : {})} onSubmit={text => perform($, { do: 'send', id: c.id, text })}
                />
              </Box>,
            ]
          : []),
        <Box key={`l2d-${c.id}`} flexDirection="row" paddingLeft={indent}>
          <Button key={`ad-${c.id}`} plain label={`${isDeep ? '▾' : '▸'} ${call}`} onPress={act({ do: 'trace', id: c.id })} />
        </Box>,
        ...(isDeep
          ? [
              ...c.trace.slice(0, -1).map((call, i) => <Text key={`l3-${c.id}-${i}`} dimColor wrap="truncate-end">{`${pad}  · ${call}`}</Text>),
              ...say(`l2c-${c.id}`, [`in ${fmtTok(c.input)}`, `read ${fmtTok(c.cacheRead)}`, `write ${fmtTok(c.cacheWrite)}`, c.model || 'model ?'], { isDim: true }, '  '),
              ...(c.tools > 0 ? say(`l2t-${c.id}`, toolMix(c).split(' ').map((mix, i) => (i ? mix : `tools ${mix}`)), { isDim: true }, '  ', ' ') : []),
            ]
          : []),
        ...say(`l2b-${c.id}`, [`context ${fmtTok(c.context)}`, `out ${fmtTok(c.output)}`, `cache hit ${hit}%`]),
        ...(links.length ? say(`l2p-${c.id}`, links, { isDim: true }) : []),
      ]
    }

    // Layer 1: one agent's row. Layers 2 and 3 unfold beneath it.
    const agentLines = (c: Card, lead: string, kids: Map<string, Card[]>): Line[] => {
      const state = rowState(c)
      const isOpen = opened.has(c.id)
      const row: RowSpec = {
        lead: `${lead}${isOpen ? '▾' : '▸'} `, name: oneLine(c.label),
        // What ended a failed run, beside its name where the row has room to spare.
        why: c.status === 'failed' ? oneLine(c.why ?? '') : '',
        family: family(c.model), tok: fmtTok(tokens(c)), time: fmtAge(elapsed(c, shownAt)),
      }
      // Opened, the row says why once: as the first line beneath it. Its place beside the name
      // stays clear, so the figures do not move as the row opens. Off the terminal the why has
      // a line of its own under the name, so the row lines up like every other.
      const isFaded = fades(state)
      const draw = (table: Table, fitted: RowFit) => [
        rowOf(`a-${c.id}`, state, [
          isFaded
            ? <Button key={`ao-${c.id}`} plain dimColor label={fitted.label} onPress={act({ do: 'open', id: c.id })} />
            : <Button key={`ao-${c.id}`} plain label={fitted.label} onPress={act({ do: 'open', id: c.id })} />,
          isTerminal && fitted.why && !isOpen ? <Text dimColor wrap="truncate-end">{fitted.why}</Text> : null,
        ], table, fitted, { family: familyWord(row.family ?? '', hue(c.model, look), isFaded), tok: row.tok, time: row.time }, null, groupOf('agent', c.id)),
        ...(!isTerminal && fitted.why && !isOpen
          ? [<Box key={`aw-${c.id}`} flexDirection="row" paddingLeft={GUTTER + cells(row.lead)} {...shade(groupOf('agent', c.id))}><Text color={look.state.failed} dimColor wrap="truncate-end">{fitted.why}</Text></Box>]
          : []),
        ...(isOpen ? unfolded(c, GUTTER + cells(row.lead), kids) : []),
      ]
      return [{ row, draw }]
    }

    // Depth-first: an agent, then the agents it spawned, each a step further in.
    const treeLines = (c: Card, indent: string, depth: number, kids: Map<string, Card[]>): Line[] => {
      const lead = depth === 0 ? indent : `${indent}${'  '.repeat(depth - 1)}└ `
      return [...agentLines(c, lead, kids), ...(kids.get(c.id) ?? []).flatMap(k => treeLines(k, indent, depth + 1, kids))]
    }

    // A failure comes first, at every level: whatever holds one, then the rest in the chosen sort.
    const holdsFailed = (list: Card[]) => list.some(c => c.status === 'failed')
    const failedFirst = <T,>(list: T[], holds: (item: T) => boolean): T[] => [...list.filter(holds), ...list.filter(item => !holds(item))]
    // A workflow's agents in the order its opened tree draws them.
    const inRun = (mine: Card[]) => {
      const { roots, kids } = forest(mine)
      return { kids, roots: failedFirst(roots, c => holdsFailed(subtree(c, kids))) }
    }

    // Whether a workflow's count is said in words. Off the terminal it is, where the pane has the
    // room for it on every workflow row: the rows are laid out so, and once more with the short
    // count if they don't all fit.
    let isPlain = !isTerminal

    // A workflow run: one row that folds its agents. Its mark is the run's own state. Its count
    // stays at every width, and so does its one control: its stop while it is at work, and once
    // it has ended a clear of its own. The name is what gives way. A run can be at work with none
    // of its known agents running, and its question then names no agents. In the terminal the
    // control is a real button, in its brackets, on a line of its own under the opened row, where
    // its question follows it; the folded row is its mark, name, count and figures.
    const runLines = (r: Run, whole: Card[], mine: Card[], tree: ReturnType<typeof inRun>): Line[] => {
      const isOpen = opened.has(r.id)
      const isLive = runLive(r, whole)
      // Its time stops at the word of its end, or at its halt, which can come after its last
      // known agent's.
      const end = isLive ? shownAt : runEnd(r, whole)
      const progress = runProgress(whole, isPlain)
      // A stop the engine took shows at once: its row offers nothing until its agents have ended.
      const isHalting = isStopping(r, whole)
      const state = isHalting ? 'stopping' : runState(r, whole)
      const isFaded = fades(state)
      const row: RowSpec = {
        // Off the terminal the control has a column of its own.
        lead: `${isOpen ? '▾' : '▸'} ⟁ `, name: oneLine(r.name), after: 1 + cells(progress),
        tok: fmtTok(whole.reduce((s, c) => s + tokens(c), 0)), time: fmtAge(end - r.startedAt),
      }
      // In the terminal it stands under the opened row. Elsewhere it ends the row.
      const control = isHalting || (isTerminal && !isOpen)
        ? null
        : isTerminal
          ? isLive
            ? <Button key={`rs-${r.id}`} label={STOP_ALL} onPress={act({ do: 'ask-stop-all', id: r.id })} />
            : <Button key={`rx-${r.id}`} label={CLEAR} onPress={act({ do: 'clear-run', id: r.id })} />
          : isLive
            ? <Button key={`rs-${r.id}`} plain label={STOP_ALL} onPress={act({ do: 'ask-stop-all', id: r.id })} />
            : <Button key={`rx-${r.id}`} plain dimColor label={CLEAR} onPress={act({ do: 'clear-run', id: r.id })} />
      const said = saidOn(`run:${r.id}`)
      const draw = (table: Table, fitted: RowFit) => [
        rowOf(`r-${r.id}`, state, [
          isFaded
            ? <Button key={`ro-${r.id}`} plain dimColor label={fitted.label} onPress={act({ do: 'open', id: r.id })} />
            : <Button key={`ro-${r.id}`} plain label={fitted.label} onPress={act({ do: 'open', id: r.id })} />,
          isFaded ? <Text color={runColor(r, whole, look)} dimColor>{progress}</Text> : <Text color={runColor(r, whole, look)}>{progress}</Text>,
        ], table, fitted, { tok: row.tok, time: row.time }, isTerminal ? null : control, groupOf('workflow', r.id)),
        ...(isTerminal && control ? [<Box key={`re-${r.id}`} flexDirection="row" paddingLeft={GUTTER + 2}>{control}</Box>] : []),
        ...(said ? [noteLine(`rw-${r.id}`, said, GUTTER + 2)] : []),
        ...(isLive && !isHalting && asking === `run:${r.id}` ? [confirmRow('r', r.id, { do: 'confirm-stop-all', id: r.id }, GUTTER + 2, r.name, liveEnd(whole))] : []),
      ]
      const lines: Line[] = [{ row, draw }]
      const { roots, kids } = tree
      if (isOpen) return [...lines, ...roots.flatMap(c => treeLines(c, '  ', 0, kids))]
      // Folded, it still shows its failed agents, as rows of their own beneath it. They are drawn
      // here or in the open tree, never both: two elements can't share a key. A few stand for
      // many, unless the filter asked for failures.
      const failed = mine.filter(c => c.status === 'failed')
      const some = wantState === 'failed' ? failed : failed.slice(0, FAILED_SHOWN)
      for (const c of some) lines.push(...agentLines(c, '  ', kids))
      if (failed.length > some.length) {
        lines.push({
          plain: [
            <Box key={`rf-${r.id}`} flexDirection="row" columnGap={1}>
              <Text color={look.state.failed}>{STATE_MARK.failed}</Text>
              <Button key={`rm-${r.id}`} plain label={`  ${failed.length - some.length} more`} onPress={act({ do: 'filter', field: 'state', value: 'failed' })} />
            </Box>,
          ],
        })
      }
      return lines
    }

    // Agents outside workflows, as trees. Only a tree whose every agent is done or stopped folds
    // into the finished group. A filter asked for what it shows, so nothing folds while one is on.
    const { roots, kids } = forest(all.filter(c => !c.runId))
    const trees = roots.map(root => ({ root, members: subtree(root, kids) }))
    const folded = isFiltering ? [] : trees.filter(t => t.members.every(c => c.status === 'done' || c.status === 'stopped'))
    const standing = trees.filter(t => !folded.includes(t))

    // Under `live` a workflow at work keeps its row though none of its agents is listed: it can
    // work on with every known one ended, and the band still names it. A model's filter keeps
    // it only where one of them is of that model.
    const worksOn = (r: Run, whole: Card[]) =>
      wantState === 'live' && runLive(r, whole) && whole.some(c => modelPick === 'all' || family(c.model) === modelPick)
    const runGroups = runList
      .map(r => ({ r, whole: everyone.filter(c => c.runId === r.id), mine: all.filter(c => c.runId === r.id) }))
      .filter(g => g.mine.length > 0 || worksOn(g.r, g.whole))
      .map(g => {
        const tree = inRun(g.mine)
        return { isFailed: holdsFailed(g.whole), agents: tree.roots.flatMap(c => subtree(c, tree.kids)), lines: () => runLines(g.r, g.whole, g.mine, tree) }
      })
    const treeGroups = standing.map(t => ({ isFailed: holdsFailed(t.members), agents: t.members, lines: () => treeLines(t.root, '', 0, kids) }))
    // The terminal lists workflows and agents as one list, failures first. Elsewhere each kind is
    // a section of its own, failures first within it.
    const groups = isTerminal
      ? failedFirst([...runGroups, ...treeGroups], g => g.isFailed)
      : [...failedFirst(runGroups, g => g.isFailed), ...failedFirst(treeGroups, g => g.isFailed)]
    const finished = folded.flatMap(t => t.members)

    // Background shells and monitors: not agents, so a section of their own, and on the terminal
    // a table of their own.
    const shownTasks = modelPick === 'all' ? taskList.filter(t => (wantState === 'live' ? t.status === 'running' : wantState === 'finished' ? t.status !== 'running' : wantState === 'failed' ? t.status === 'failed' : true)) : []
    // Ended tasks fold as finished agents do: a running task and a failed one stand as rows, and
    // every other ended one goes behind one line, `▸ finished (n)`. A filter folds nothing. Open,
    // the folded ones follow that line in the order they started.
    const tasksFolded = isFiltering ? [] : shownTasks.filter(t => t.status !== 'running' && t.status !== 'failed')
    const isTasksOpen = opened.has(TASKS_DONE)
    const tasksStanding = shownTasks.filter(t => !tasksFolded.includes(t))
    const drawnTasks = [...tasksStanding, ...(isTasksOpen ? tasksFolded : [])]
    const taskRows: RowSpec[] = drawnTasks.map(t => ({ lead: '', name: oneLine(t.label), family: t.kind, time: fmtAge((t.endedAt || shownAt) - t.startedAt) }))

    // Off the terminal, where two or more of them show, each section has a small heading and a
    // line of space above it: workflows, agents, the finished group's fold, background tasks.
    const isSectioned = !isTerminal && [runGroups, treeGroups, finished, shownTasks].filter(list => list.length > 0).length > 1
    const heading = (key: string, words: string, isFirst: boolean) => (
      <Box key={key} flexDirection="row" marginTop={isFirst ? 0 : 1}><Text dimColor size="footnote">{words}</Text></Box>
    )
    const spaced = isSectioned ? { marginTop: 1 } : {}

    // The clear of finished agents and finished workflows. It is drawn once, wherever it is in
    // reach: beside the finished group; with nothing folded, alone in that place; and under a
    // filter, which folds nothing, on the line that says what is showing.
    const clear = (label: string) => <Button key="done-clear" plain dimColor label={label} onPress={act({ do: 'clear' })} />

    // While the last clear can be undone, one line says how much it forgot, with the undo: where
    // the finished group stood when it forgot agents outside a workflow, else at the list's top.
    // A clear that forgot ended tasks and no agent: where the tasks' fold stood. One that forgot
    // agents and left none to list: where the pane would say so, in that line's place.
    const { isUndo, kept: lastClear } = await undoShown($)
    const isUndoAtTasks = isUndo && seen(lastClear.cards).length === 0 && Object.keys(lastClear.tasks).length > 0
    const isUndoAtEmpty = isUndo && !isUndoAtTasks && everyone.length === 0 && !hasHologram
    const isUndoAtGroup = isUndo && !isUndoAtEmpty && seen(lastClear.cards).some(c => !c.runId)
    // In the terminal the undo is a real button, in its brackets.
    const undoLine = (spacing: { marginTop?: number }) => (
      <Box key="undo-line" flexDirection="row" columnGap={1} paddingLeft={isUndoAtEmpty ? 0 : GUTTER} {...spacing}>
        <Text dimColor>{`cleared ${undoCount(lastClear)}`}</Text>
        <Text dimColor>·</Text>
        {isTerminal
          ? <Button key="undo-clear" label={UNDO} onPress={act({ do: 'undo-clear' })} />
          : <Button key="undo-clear" plain label={UNDO} onPress={act({ do: 'undo-clear' })} />}
      </Box>
    )

    const listed = (): Line[] => {
      const out: Line[] = []
      if (isUndo && !isUndoAtEmpty && !isUndoAtGroup && !isUndoAtTasks) out.push({ plain: [undoLine({})] })
      groups.forEach((g, i) => {
        if (isSectioned && i === 0 && runGroups.includes(g)) out.push({ plain: [heading('h-workflows', 'workflows', true)] })
        if (isSectioned && g === groups[runGroups.length] && treeGroups.includes(g)) out.push({ plain: [heading('h-agents', 'agents', runGroups.length === 0)] })
        out.push(...g.lines())
      })
      if (isUndoAtGroup) out.push({ plain: [undoLine(groups.length ? spaced : {})] })
      if (finished.length > 0) {
        const isOpen = opened.has(DONE_GROUP)
        // Set in by the gutter, so its caret stands under the rows' carets.
        out.push({
          plain: [
            <Box key="done-group" flexDirection="row" columnGap={2} paddingLeft={GUTTER} {...(groups.length && !isUndoAtGroup ? spaced : {})}>
              <Button key="done-toggle" plain label={`${isOpen ? '▾' : '▸'} finished (${finished.length})`} onPress={act({ do: 'open', id: DONE_GROUP })} />
              {clear(CLEAR)}
            </Box>,
          ],
        })
        if (isOpen) for (const t of folded) out.push(...treeLines(t.root, '  ', 0, kids))
      } else if (!isFiltering && standing.some(t => t.members.some(c => c.status !== 'running'))) {
        // An agent that ended and could not fold still stands as a row: a failed one, or one whose
        // tree is still at work. With no group beside it, the clear says what it clears.
        out.push({ plain: [<Box key="done-group" flexDirection="row" paddingLeft={GUTTER}>{clear(`${CLEAR} finished`)}</Box>] })
      }
      return out
    }

    // The tables. On the terminal each column is as wide as its widest figure, and both tables
    // share one width for the time, so it is the same column on every row of the pane. Elsewhere
    // the columns are of fixed width, and agents, workflows and tasks share one table.
    const hasControl = runGroups.length > 0 || shownTasks.some(t => t.status === 'running')
    const tablesOf = (rows: RowSpec[]): [Table, Table] => {
      if (!isTerminal) {
        const both = tableFor([...rows, ...taskRows], cols, { hasFamily: cols >= FAMILY_FROM, fixed: DESK_COLUMNS, trail: hasControl ? 1 + DESK_COLUMNS.control : 0 })
        return [{ ...both, rows: both.rows.slice(0, rows.length) }, { ...both, rows: both.rows.slice(rows.length) }]
      }
      const timeWidth = Math.max(TIME_MIN, ...[...rows, ...taskRows].map(r => cells(r.time)))
      // A task's stop ends its row, so room for it is kept clear on every task row.
      return [
        tableFor(rows, cols, { hasFamily: cols >= FAMILY_FROM, time: timeWidth }),
        tableFor(taskRows, cols, { hasFamily: true, time: timeWidth, trail: shownTasks.some(t => t.status === 'running') ? 1 + cells(STOP) : 0 }),
      ]
    }
    const rowsOf = (list: Line[]) => list.flatMap(line => ('row' in line ? [line.row] : []))
    let lines = listed()
    let [table, taskTable] = tablesOf(rowsOf(lines))
    if (isPlain && !roomForWords(rowsOf(lines), table)) {
      isPlain = false
      lines = listed()
      ;[table, taskTable] = tablesOf(rowsOf(lines))
    }

    const body: JSX.Element[] = []

    // The hologram where an Svg is drawn, a token skyline in the terminal and wherever the picture
    // is off. What the legend says of them goes by what is drawn: the dashed lines while the picture
    // draws one, the line's `max` while the line ends with it.
    let drawsLevels = false
    let drawsTop = false
    if (hasHologram && 'Svg' in els) {
      const { Svg } = els
      const tall = hologramHeight(e.props.bodyColumns)
      // LAYERS-BEGIN: each Svg here takes no key of its own (the drawn tree keeps none, so no test
      // could see one change); each is the only child of a keyed Box, which keeps its place.
      if (e.surface === 'desktop') {
        // Three Svgs of one size, one over another: the floor, a frame whose source changes only
        // when work starts or stops, so its motion runs on through every other draw; the picture, an
        // image, which swaps with no blank when what it shows changes; and the clear hover layer, a
        // frame that changes only when an agent comes, goes or changes state, so a readout under a
        // resting pointer holds through a step.
        const layers = hologramLayers(everyone, runList, taskList, now, quietMs, isDemo, look, shownAt, set, hasRun)
        drawsLevels = layers.picture.includes(LEVELS_MARK)
        body.push(
          <Box key="holo-layers" position="relative" width="100%">
            <Box key="holo-box-floor" width="100%">
              <Svg alt={FLOOR_ALT} source={layers.floor} width={FILL_WIDTH} height={tall} isInteractive />
            </Box>
            <Box key="holo-box-picture" position="absolute" top={0} left={0} width="100%">
              <Svg alt={HOLOGRAM_ALT} source={layers.picture} width={FILL_WIDTH} height={tall} />
            </Box>
            <Box key="holo-box-hover" position="absolute" top={0} left={0} width="100%">
              <Svg alt={HOVER_ALT} source={layers.hover} width={FILL_WIDTH} height={tall} isInteractive />
            </Box>
          </Box>,
        )
      } else {
        // The phone and the editor: the three joined into one Svg with its tips, and the floor
        // still, since this one source changes at each step and a motion in it would start over.
        const joined = hologram(everyone, runList, taskList, now, quietMs, isDemo, look, shownAt, { ...set, motion: false }, hasRun)
        drawsLevels = joined.includes(LEVELS_MARK)
        body.push(
          <Box key="holo-box-joined" width="100%">
            <Svg alt={HOLOGRAM_ALT} source={joined} width={FILL_WIDTH} height={tall} isInteractive />
          </Box>,
        )
      }
      // LAYERS-END
      // Under each pillar, a press that opens or folds that agent's row.
      if (everyone.length > 0) {
        const spots = hologramRail(everyone, now, quietMs, e.props.bodyColumns, set)
        body.push(rail(els, 'holo-rail', 'h', spots, c => pillarColor(c, shown(c, now, quietMs), look), id => act({ do: 'open', id, via: 'picture' }), look))
      }
    } else {
      const bars = '▁▂▃▄▅▆▇█'
      // The bars and the tallest's figure count as the pictures' row says: all tokens, or without
      // cache reads. The rows always count all.
      const counted = (c: Card) => pictureTokens(c, set.count)
      const peak = Math.max(1, ...everyone.map(counted))
      const head = isDemo ? '◈ skyggn DEMO  ' : '◈ skyggn  '
      // One bar per row, in the order the rows unfold. A live agent's is in its model's color, or in
      // the accent where its model is of no family with a hue of its own, and a quiet one's in the
      // quiet color; a finished one's is dim, and a failed one's is red: a failure never fades.
      const inOrder = [...groups.flatMap(g => g.agents), ...finished]
      // Where the row cannot hold a bar for each, it ends with a count of the ones left out, and
      // the ones to watch keep their bars, by the rule the hologram's floor goes by.
      const room = Math.max(0, cols - cells(head))
      const countOf = (bars: number) => (bars < inOrder.length ? ` +${fmtTok(inOrder.length - bars)}` : '')
      const listed = new Set(inOrder.map(c => c.id))
      const stayOf = (bars: number) => mostWatched(everyone.filter(c => listed.has(c.id)), bars, now, quietMs)
      let drawn = Math.min(inOrder.length, room)
      while (drawn > 0 && drawn + cells(countOf(drawn)) > room) drawn--
      const stay = stayOf(drawn)
      // With the token scale on, the line ends with `max` and the tallest drawn bar's figure, as the rows say
      // a figure, but only where it fits beside every bar the line draws without it, in the columns
      // the pane has: else the line is its bars alone, and no bar gives way to the figure.
      const across = Math.min(cols, Number.isFinite(e.props.bodyColumns) ? e.props.bodyColumns : cols)
      const topSaid = set.scale && stay.size > 0 ? `  max ${fmtTok(Math.max(...inOrder.filter(c => stay.has(c.id)).map(counted)))}` : ''
      const top = cells(head) + drawn + cells(countOf(drawn)) + cells(topSaid) <= across ? topSaid : ''
      drawsTop = top !== ''
      body.push(
        <Box key="skyline" flexDirection="row">
          <Text color={look.cool} bold>{head}</Text>
          {[
            ...inOrder.filter(c => stay.has(c.id)).map(c => {
              const bar = bars[Math.min(7, Math.round(7 * Math.sqrt(Math.max(0, counted(c)) / peak)))]
              if (c.status === 'failed') return <Text color={look.state.failed}>{bar}</Text>
              if (c.status !== 'running') return <Text dimColor>{bar}</Text>
              if (shown(c, now, quietMs) === 'quiet') return <Text color={look.state.quiet}>{bar}</Text>
              return <Text color={isKnownModel(c.model) ? hue(c.model, look) : look.cool}>{bar}</Text>
            }),
            ...(countOf(drawn) ? [<Text key="skyline-more" dimColor>{countOf(drawn)}</Text>] : []),
            ...(top ? [<Text key="skyline-top" dimColor>{top}</Text>] : []),
          ]}
        </Box>,
      )
    }

    // The list is everything from here to the foot.
    const listAt = body.length

    // The hologram says when it has no agent to show. Where there is none, the pane says it: `yet`
    // only while nothing has run, and while the last clear can be undone, the undo's line instead.
    if (isUndoAtEmpty) body.push(undoLine({}))
    else if (everyone.length === 0 && !hasHologram) body.push(<Text dimColor>{hasRun || isDemo ? 'No agents.' : 'No agents yet.'}</Text>)
    // Two ways in from an empty pane, and the demo is the main one: it shows what the tour tells.
    // Once anything has run, the foot's demo menu and tour are the ways in.
    if (isEmpty && !hasRun && !isGuided) {
      body.push(
        <Box key="empty" flexDirection="row" flexWrap="wrap" columnGap={2}>
          <Button key="empty-demo" variant="primary" label="see a demo" onPress={act({ do: 'see-demo' })} />
          <Button key="empty-tour" plain label="take the tour" onPress={tour} />
        </Box>,
      )
    }

    // A menu that could change nothing is not drawn. `show` needs two kinds among what it
    // narrows, agents and tasks, of the three it tells apart: running, failed, and ended some
    // other way. `model` needs two families, and is drawn only from the width at which a row
    // names its family. `sort` needs two agents. A filter in force is something to change, so
    // its menu stays and says what is narrowing the pane.
    const kinds = new Set([...everyone, ...taskList].map(item => (item.status === 'running' || item.status === 'failed' ? item.status : 'ended')))
    const menus = Select && hasRows
      ? [
          kinds.size > 1 || wantState !== 'all'
            ? <Select key="f-state" label="show" value={wantState} options={STATE_OPTIONS} onSelect={value => perform($, { do: 'filter', field: 'state', value })} />
            : null,
          cols >= FAMILY_FROM && (families.length > 1 || modelPick !== 'all')
            ? <Select key="f-model" label="model" value={modelPick} options={[{ value: 'all' }, ...families.map(value => ({ value }))]} onSelect={value => perform($, { do: 'filter', field: 'model', value })} />
            : null,
          everyone.length > 1
            ? <Select key="f-sort" label="sort" value={order} options={SORT_OPTIONS} onSelect={value => perform($, { do: 'filter', field: 'sort', value })} />
            : null,
        ].filter(menu => menu !== null)
      : []
    // Both rows wrap where the pane is too narrow for them, so no menu and no button is cut.
    if (menus.length > 0) body.push(<Box key="tools" flexDirection="row" flexWrap="wrap" columnGap={2}>{menus}</Box>)
    // Whatever set a filter, and whether or not its menu is drawn, this line is the way back.
    // Its clear forgets what the filter hides too, with no finished group beside it, so it says
    // what it clears. The count stands bare, so the dock holds all three on one row.
    if (isFiltering && hasRows) {
      body.push(
        <Box key="filtered" flexDirection="row" flexWrap="wrap" columnGap={2}>
          {everyone.length > 0 ? <Text dimColor>{all.length ? `${all.length} of ${everyone.length}` : 'No agents match.'}</Text> : null}
          <Button key="f-reset" plain label="show all" onPress={act({ do: 'show-all' })} />
          {clearable(everyone, v.runs).length > 0 ? clear(`${CLEAR} finished`) : null}
        </Box>,
      )
    }

    let seatAt = 0
    for (const line of lines) {
      if ('plain' in line) body.push(...line.plain)
      else {
        const fitted = table.rows[seatAt++]
        if (fitted) body.push(...line.draw(table, fitted))
      }
    }

    if (shownTasks.length > 0) {
      const ended = taskList.some(t => t.status !== 'running')
      // The tasks' clear stands beside their fold, as the agents' stands beside theirs. With
      // nothing folded (none ended but failed ones, or a filter on), it stands beside the
      // heading as it always did, so it is never a second `clear finished` beside the agents'.
      // The heading counts every task shown, folded or not.
      const tasksClear = <Button key="tasks-clear" plain dimColor label={CLEAR} onPress={act({ do: 'clear-tasks' })} />
      // Off the terminal, in the size of the other sections' headings.
      body.push(
        <Box key="tasks-head" flexDirection="row" columnGap={2} {...spaced}>
          {isTerminal ? <Text dimColor>{`background tasks (${shownTasks.length})`}</Text> : <Text dimColor size="footnote">{`background tasks (${shownTasks.length})`}</Text>}
          {ended && tasksFolded.length === 0 ? tasksClear : null}
        </Box>,
      )
      const taskLines = (t: Task, i: number) => {
        const fitted = taskTable.rows[i]
        if (!fitted) return
        const isRunning = t.status === 'running'
        body.push(
          rowOf(`t-${t.id}`, t.status, [fades(t.status) ? <Text dimColor wrap="truncate-end">{fitted.label}</Text> : <Text wrap="truncate-end">{fitted.label}</Text>], taskTable, fitted,
            { family: isTerminal ? <Text dimColor>{t.kind}</Text> : familyWord(t.kind, undefined, true), time: taskRows[i]?.time ?? '' },
            isRunning ? <Button key={`ts-${t.id}`} plain label={STOP} onPress={act({ do: 'ask-stop-task', id: t.id })} /> : null),
        )
        const said = saidOn(`task:${t.id}`)
        if (said) body.push(noteLine(`tw-${t.id}`, said, GUTTER))
        if (isRunning && asking === `task:${t.id}`) body.push(confirmRow('t', t.id, { do: 'confirm-stop-task', id: t.id }, GUTTER, t.label))
      }
      tasksStanding.forEach(taskLines)
      // After a clear of tasks alone, its undo line stands where their fold stood.
      if (isUndoAtTasks) body.push(undoLine({}))
      if (tasksFolded.length > 0) {
        // Set in by the gutter, as the agents' group is.
        body.push(
          <Box key="tasks-done-group" flexDirection="row" columnGap={2} paddingLeft={GUTTER}>
            <Button key="tasks-done-toggle" plain label={`${isTasksOpen ? '▾' : '▸'} finished (${tasksFolded.length})`} onPress={act({ do: 'open', id: TASKS_DONE })} />
            {tasksClear}
          </Box>,
        )
        if (isTasksOpen) tasksFolded.forEach((t, i) => taskLines(t, tasksStanding.length + i))
      }
    } else if (isUndoAtTasks) {
      // No task left on show: the line stands where their section stood.
      body.push(undoLine(groups.length || finished.length ? spaced : {}))
    }

    // The session's own figures, above the foot: a line for the context and one for each usage
    // window told, none for one that is not, nothing before the first figure. With `usage` on,
    // and never under a demo, which draws the same every time.
    if (limits.usage && !isDemo) {
      for (const line of shownLines(await read($, usageShown), shownAt, look)) {
        body.push(
          <Box key={line.key} flexDirection="row" columnGap={1}>
            <Text dimColor>{line.label}</Text>
            <Text color={line.color}>{line.bar}</Text>
            <Text color={line.color}>{line.percent}</Text>
            {line.after ? <Text dimColor>{line.after}</Text> : null}
          </Box>,
        )
      }
    }

    // The look fold, just above the foot, shut until pressed: `▸ look`. Open, its rows in three
    // groups by where they draw, each a press kept for the thread. The backdrop (`look-group-backdrop`),
    // on Desktop: its menu (`look-backdrop`), then, only while it shows an idea, its colors
    // (`look-tint`, with the dim `look-tint-note` naming the pane's hues while it is as pane and the
    // pane is custom) with a row of hue dots for its context and one for its week while they are
    // custom (`look-hue-context`, `look-hue-week`), where its labels stand (`look-scene`), its extra
    // labels (`look-extras`, every word with its box, with the dim `look-extras-note` under it while a
    // word is not drawn where the labels stand) and how many text copies it draws (`look-copies`). Above the prompt (`look-group-prompt`): the open button
    // (`look-open-button`), kept with the default and not the thread's own, then the prompt's picture
    // (`look-band`) and its colors (`look-band-colors`, with the dim `look-band-colors-note` naming
    // the pane's hues while it is as pane and the pane is custom), with their two rows of dots while custom
    // (`look-hue-bandAccent`, `look-hue-bandWorkflow`). The pane (`look-group-pane`): its picture
    // (`look-pane`) and its colors (`look-colors`), with their three rows of dots while custom
    // (`look-hue-paneAccent`, `look-hue-paneUsage`, `look-hue-paneWorkflow`). Then make
    // default (`look-default-make`) and forget default (`look-default-forget`), each only when it
    // has something to do, and `look-config` last. On a build whose engine has no theme, one dim
    // line stands in place of the backdrop's menu from the first set tried. On the phone one dim line
    // says the backdrop is drawn in the Desktop app; in the terminal, which draws no picture, one dim
    // line says where they are drawn, and the picture switches, which would do nothing there, are
    // left out. Each row is a Box of its own key. Not drawn under the tour or the eye checks, which
    // speak for themselves, but for an eye check on Desktop whose step asks for it (`lookFold`): a
    // press there is the person's own, as anywhere.
    const isLookOpen = opened.has(LOOK_FOLD)
    const hasFold = !isGuided || (w.mode === 'eyes' && e.surface === 'desktop' && eyeChecks('desktop')[w.index]?.lookFold === true)
    const fold: JSX.Element[] = []
    if (hasFold) {
      fold.push(
        <Box key="look-head" flexDirection="row">
          <Button key="look-fold" plain dimColor label={`${isLookOpen ? '▾' : '▸'} look`} onPress={act({ do: 'open', id: LOOK_FOLD })} />
        </Box>,
      )
    }
    if (hasFold && isLookOpen) {
      const W = LOOK_WORDS
      // A group's rows stand under its head, set in once more.
      const under = 2 * GUTTER
      // A dim line of words: a group's head, a line in place of rows this surface does not draw, the last line.
      const said = (key: string, words: string, indent = GUTTER) => (
        <Box key={key} flexDirection="row" paddingLeft={indent}><Text dimColor wrap="wrap">{words}</Text></Box>
      )
      // A menu's row, then its note if it has one. Every row wraps, so a note or a long value goes
      // under it in a narrow pane.
      const menu = (key: string, select: JSX.Element, note: JSX.Element | null = null) => (
        <Box key={key} flexDirection="row" flexWrap="wrap" columnGap={2} paddingLeft={under}>
          {select}
          {note ? <Box key={`${key}-note`}>{note}</Box> : null}
        </Box>
      )
      // The hues a row of colors takes from the pane, each its dot in the color it is drawn in there
      // and its name, dim but the dots: `● teal and ● violet, from the pane`.
      const fromPane = (hues: [Hue, string][]) => (
        <Text wrap="wrap">
          {hues.flatMap(([hue, color], i) => [...(i > 0 ? [<Text dimColor> and </Text>] : []), <Text color={color}>●</Text>, <Text dimColor>{` ${hue}`}</Text>])}
          <Text dimColor>{`, ${W.fromPane}`}</Text>
        </Text>
      )
      // A row of hue dots: its name, then a Button for each of the eight hues holding one dot in that
      // hue as its surface draws it, named by the hue, the hue in force the primary Button, then its
      // note if it has one. A press is the dot's row taking that hue (a row of the same surface that
      // held it swaps). In the terminal, where each dot is a Button of five cells, the name and its
      // note stand on a line of their own and the eight dots on the lines under it, set in once more,
      // so no dot stands beside the name.
      const dots = (key: HueKey, colorOf: (hue: Hue) => string) => {
        const buttons = HUE_NAMES.map(hue =>
          picks[key] === hue
            ? <Button key={`look-hue-${key}-${hue}`} label={hue} variant="primary" onPress={act({ do: 'hue', key, value: hue })}><Text color={colorOf(hue)}>●</Text></Button>
            : <Button key={`look-hue-${key}-${hue}`} label={hue} onPress={act({ do: 'hue', key, value: hue })}><Text color={colorOf(hue)}>●</Text></Button>,
        )
        const name = <Box width={LOOK_NAME} flexShrink={0}><Text>{HUE_WORDS[key].name}</Text></Box>
        const note = HUE_WORDS[key].note ? <Box key={`look-hue-${key}-note`} paddingLeft={1}><Text dimColor wrap="wrap">{HUE_WORDS[key].note}</Text></Box> : null
        return isTerminal
          ? (
            <Box key={`look-hue-${key}`} flexDirection="column" paddingLeft={under}>
              <Box flexDirection="row" flexWrap="wrap" columnGap={1}>{name}{note}</Box>
              <Box key={`look-hue-${key}-dots`} flexDirection="row" flexWrap="wrap" columnGap={1} paddingLeft={GUTTER}>{buttons}</Box>
            </Box>
          )
          : (
            <Box key={`look-hue-${key}`} flexDirection="row" flexWrap="wrap" columnGap={1} paddingLeft={under}>
              {name}
              {buttons}
              {note}
            </Box>
          )
      }
      // A switch: its name, then `on · off`, the one in force bright and the other dim, then its note
      // if it has one. Both are always drawn under the same keys, so a press never leaves the focus
      // on nothing.
      const toggle = (key: string, name: string, isOn: boolean, press: (isOn: boolean) => Act, note = '') => (
        <Box key={key} flexDirection="row" flexWrap="wrap" columnGap={1} paddingLeft={under}>
          <Box width={LOOK_NAME} flexShrink={0}><Text>{name}</Text></Box>
          {isOn
            ? <Button key={`${key}-on`} plain label="on" onPress={act(press(true))} />
            : <Button key={`${key}-on`} plain dimColor label="on" onPress={act(press(true))} />}
          <Text dimColor>·</Text>
          {isOn
            ? <Button key={`${key}-off`} plain dimColor label="off" onPress={act(press(false))} />
            : <Button key={`${key}-off`} plain label="off" onPress={act(press(false))} />}
          {note ? <Box key={`${key}-note`} paddingLeft={1}><Text dimColor wrap="wrap">{note}</Text></Box> : null}
        </Box>
      )
      // The backdrop's extra labels: every word of `EXTRAS`, in its order, each with its box, `☑` (with
      // U+FE0E, its text form) while ticked and `☐` while not, joined by dim dots. A word drawn where the
      // labels stand with what the session tells (`extrasOffered`) is a Button, bright while ticked and
      // dim while not, one press turning it, never italic; any other is dim italic Text, which no press
      // reaches, its box still showing its tick, so a tick kept from another place shows here and draws
      // again where the word does. While a word is not drawn here, a dim line under the row names it with
      // why (`extrasNote`); while a demo is on show or usage is off, no word is drawn and the line says so.
      const extraWords = (offered: readonly Extra[], ticked: readonly Extra[], note: string) => [
        <Box key="look-extras" flexDirection="row" flexWrap="wrap" columnGap={1} paddingLeft={under}>
          <Box width={LOOK_NAME} flexShrink={0}><Text>{W.extras}</Text></Box>
          {EXTRAS.flatMap((word, i) => [
            ...(i > 0 ? [<Text key={`look-extra-${word}-dot`} dimColor>·</Text>] : []),
            !offered.includes(word)
              ? <Text key={`look-extra-${word}`} dimColor italic>{extraDrawn(word, ticked.includes(word))}</Text>
              : ticked.includes(word)
                ? <Button key={`look-extra-${word}`} plain label={extraDrawn(word, true)} onPress={act({ do: 'extra', word })} />
                : <Button key={`look-extra-${word}`} plain dimColor label={extraDrawn(word, false)} onPress={act({ do: 'extra', word })} />,
          ])}
        </Box>,
        ...(note ? [said('look-extras-note', note, under)] : []),
      ]
      // make default, forget default and turn off here: the button, then a dim note of what it does.
      const ending = (key: string, name: string, note: string, press: Act) => (
        <Box key={key} flexDirection="row" flexWrap="wrap" columnGap={2} paddingLeft={GUTTER}>
          <Button key={`${key}-press`} plain label={name} onPress={act(press)} />
          <Box key={`${key}-note`}><Text dimColor wrap="wrap">{note}</Text></Box>
        </Box>
      )
      const hasTheme = canBackdrop()
      const shownIdea = ideaShown(picks.backdrop)
      // The backdrop: on Desktop alone. The phone and the terminal say where it is drawn instead.
      if (e.surface === 'desktop' && Select) {
        fold.push(said('look-group-backdrop', W.backdropGroup))
        fold.push(hasTheme
          ? menu('look-backdrop', <Select key="look-idea" label={W.backdrop} value={shownIdea} options={IDEA_OPTIONS} onSelect={value => perform($, { do: 'backdrop', scene: value })} />)
          : <Box key="look-backdrop" flexDirection="row" paddingLeft={under}><Box key="look-backdrop-note"><Text dimColor wrap="wrap">{W.noBackdrop}</Text></Box></Box>)
        if (hasTheme && isIdea(shownIdea)) {
          const idea = shownIdea
          // As the pane while it is custom, the note names the pane's accent and usage hues, which
          // the context and the week then take, each dot as the backdrop draws that reading.
          const tintFromPane = picks.colors === 'palette' && picks.palette === 'custom'
            ? fromPane([[picks.paneAccent, ownDot(idea, 'context', picks.paneAccent)], [picks.paneUsage, ownDot(idea, 'week', picks.paneUsage)]])
            : null
          fold.push(menu('look-tint', <Select key="look-tint-pick" label={W.colors} value={picks.colors} options={COLORS_OPTIONS} onSelect={value => perform($, { do: 'colors', value })} />, tintFromPane))
          if (picks.colors === 'custom') fold.push(...HUE_ROWS.backdrop.map(key => dots(key, hue => ownDot(idea, key, hue))))
          fold.push(menu('look-scene', <Select key="look-labels" label={W.labels} value={picks.labels} options={LABEL_OPTIONS} onSelect={value => perform($, { do: 'labels', place: value })} />))
          // The words this place draws for this idea with what the session tells and the words ticked, as
          // the backdrop draws it: with a demo on show or usage off, it reads no figure and writes no label,
          // so none (`quiet`); else each only with the figures it writes told (`whyNotDrawn`); and why each
          // of the others is not drawn here.
          const told = toldOf(limits.usage && !isDemo ? await read($, usageShown) : NO_SHOWN, shownAt, isDemo ? 'demo' : limits.usage ? undefined : 'usage')
          const { offered, apart } = extrasOffered(idea, picks.labels, told, picks.extras)
          fold.push(...extraWords(offered, picks.extras, extrasNote(apart, told.quiet)))
          fold.push(menu('look-copies', <Select key="look-copies-pick" label={W.copies} value={String(picks.copies)} options={COPIES_OPTIONS} onSelect={value => perform($, { do: 'copies', value })} />))
        }
      }
      if (e.surface === 'mobile') fold.push(said('look-phone', W.phone))
      if (isTerminal) fold.push(said('look-desktop', W.terminal))
      // Above the prompt: the open button on every surface; the picture where one can be drawn.
      fold.push(said('look-group-prompt', W.promptGroup), toggle('look-open-button', W.openButton, picks.openButton, to => ({ do: 'open-button', on: to }), W.openButtonNote))
      if (!isTerminal) fold.push(toggle('look-band', W.band, picks.band, to => ({ do: 'switch', what: 'band', on: to })))
      // The prompt's colors: as the pane's, a palette, or picked hues. As the pane while it is custom,
      // the note names the pane's accent and workflow hues, which the band then takes.
      const bandFromPane = picks.bandColors === 'pane' && picks.palette === 'custom'
        ? fromPane([[picks.paneAccent, dotOf('paneAccent', picks.paneAccent)], [picks.paneWorkflow, dotOf('paneWorkflow', picks.paneWorkflow)]])
        : null
      if (Select) fold.push(menu('look-band-colors', <Select key="look-band-palette" label={W.bandColors} value={picks.bandColors} options={BAND_COLORS_OPTIONS} onSelect={value => perform($, { do: 'band-colors', value })} />, bandFromPane))
      if (Select && picks.bandColors === 'custom') fold.push(...HUE_ROWS.band.map(key => dots(key, hue => dotOf(key, hue))))
      // The pane: its picture where one can be drawn, and its colors.
      fold.push(said('look-group-pane', W.paneGroup))
      if (!isTerminal) fold.push(toggle('look-pane', W.pane, picks.pane, to => ({ do: 'switch', what: 'pane', on: to })))
      if (Select) fold.push(menu('look-colors', <Select key="look-palette" label={W.palette} value={picks.palette} options={PALETTE_OPTIONS} onSelect={value => perform($, { do: 'palette', value })} />))
      if (Select && picks.palette === 'custom') fold.push(...HUE_ROWS.pane.map(key => dots(key, hue => dotOf(key, hue))))
      // The pane's picture rows, each note saying what its surface draws: the picture, or the bar line
      // (the terminal, and wherever the picture is off). The token scale and the count act on both;
      // the floor's motion only on Desktop's picture, the one place its floor moves. The count is a
      // switch whose two sides are named: all tokens (off), or without cache reads (on).
      fold.push(toggle('look-scale', W.scale, picks.scale, to => ({ do: 'switch', what: 'scale', on: to }), hasHologram ? W.scaleNote : W.scaleBarsNote))
      // Its two values stand together in a Box of their own, never split across lines. In the
      // terminal, where they do not fit beside the name, they stand on a line of their own under it,
      // set in once more, as a row of dots does; the note then follows on its own line.
      const countTo = (isOn: boolean) => act({ do: 'switch', what: 'fresh', on: isOn })
      const countValues = (
        <Box key="look-fresh-values" flexDirection="row" columnGap={1} flexShrink={0}>
          {picks.fresh
            ? <Button key="look-fresh-off" plain dimColor label={W.countAll} onPress={countTo(false)} />
            : <Button key="look-fresh-off" plain label={W.countAll} onPress={countTo(false)} />}
          <Text dimColor>·</Text>
          {picks.fresh
            ? <Button key="look-fresh-on" plain label={W.countFresh} onPress={countTo(true)} />
            : <Button key="look-fresh-on" plain dimColor label={W.countFresh} onPress={countTo(true)} />}
        </Box>
      )
      const countName = <Box width={LOOK_NAME} flexShrink={0}><Text>{W.count}</Text></Box>
      const countNote = <Box key="look-fresh-note" paddingLeft={1}><Text dimColor wrap="wrap">{hasHologram ? W.countNote : W.countBarsNote}</Text></Box>
      const countFits = under + LOOK_NAME + 1 + cells(`${W.countAll} · ${W.countFresh}`) <= cols
      fold.push(isTerminal && !countFits
        ? (
          <Box key="look-fresh" flexDirection="column" paddingLeft={under}>
            {countName}
            <Box flexDirection="row" paddingLeft={GUTTER}>{countValues}</Box>
            {countNote}
          </Box>
        )
        : (
          <Box key="look-fresh" flexDirection="row" flexWrap="wrap" columnGap={1} paddingLeft={under}>
            {countName}
            {countValues}
            {countNote}
          </Box>
        ))
      if (hasHologram && e.surface === 'desktop') fold.push(toggle('look-motion', W.motion, picks.motion, to => ({ do: 'switch', what: 'motion', on: to }), W.motionNote))
      // make default while a row the fold shows differs from what a new thread starts with; forget
      // default while a default made here stands. Both can stand, each on its own line.
      const fresh = freshLook()
      const keys = shownKeys({ surface: e.surface, hasTheme: hasTheme && Select !== undefined, menu: shownIdea }, picks)
      if (keys.some(key => !isSame(picks[key], fresh[key]))) fold.push(ending('look-default-make', W.makeDefault, W.makeDefaultNote, { do: 'make-default', keys }))
      if (defaultStands()) fold.push(ending('look-default-forget', W.forgetDefault, W.forgetDefaultNote, { do: 'forget-default' }))
      // Below the default rows, so make default's note still says only what stands above it: skyggn off
      // in this thread. The fold draws only while skyggn is on, so it is one press, never a switch.
      fold.push(ending('look-turn-off', W.turnOffHere, W.turnOffHereNote, { do: 'turn-off' }))
      fold.push(said('look-config', W.last))
    }

    // The foot: the legend's toggle, the running version, the tour and the demo's menu. Too
    // narrow for all of it, it wraps. With no agent and no task there is no mark to explain, and
    // no toggle. The empty pane has a door to the tour of its own, so the foot's stands aside.
    // Under a tour the demo's menu does too. DEMO stays.
    const picker = isGuided ? [] : await demoPicker($, els, cols, isTerminal)
    const showLegend = hasRows && opened.has(LEGEND)
    // What the marks mean, folded away until it's wanted: each state, then what a name can
    // start with, then the picture this surface draws.
    const legend: JSX.Element[] = []
    if (showLegend) {
      for (const row of LEGEND_MARKS) {
        const said = row.map(([state, words]) => <Text key={`leg-${state}`} color={look.state[state]}>{`${STATE_MARK[state]} ${words}`}</Text>)
        // Marks that share a row wrap as the foot does, where a pane is too narrow for them.
        legend.push(...(said.length > 1 ? [<Box key={`leg-${row.map(([state]) => state).join('-')}`} flexDirection="row" flexWrap="wrap" columnGap={2}>{said}</Box>] : said))
      }
      for (const line of [...LEGEND_SIGNS, ...LEGEND_FIGURES]) legend.push(<Text>{line}</Text>)
      // The floor moves on Desktop alone, and there only with the `floor motion` row on.
      if (hasHologram) for (const line of hologramLegend({ moves: e.surface === 'desktop' && set.motion, levels: drawsLevels, count: set.count })) legend.push(<Text dimColor>{line}</Text>)
      else {
        // The bars' key: each word after a sample of the color a bar takes for it, `model` after two
        // in two models' colors; two pieces, each kept whole, that wrap apart where the pane is narrow.
        const sample: Record<string, JSX.Element> = {
          model: <Box flexDirection="row"><Text color={look.family.opus}>▄</Text><Text color={look.family.sonnet}>▄</Text></Box>,
          quiet: <Text color={look.state.quiet}>▄</Text>,
          failed: <Text color={look.state.failed}>▄</Text>,
          ended: <Text dimColor>▄</Text>,
        }
        const key = (
          <Box key="leg-key" flexDirection="row" flexWrap="wrap" columnGap={1}>
            {LEGEND_KEY.map((piece, i) => (
              <Box key={`leg-key-${i}`} flexDirection="row" columnGap={1} flexShrink={0}>
                {i === 0 ? <Text>{LEGEND_BARS}</Text> : null}
                {piece.flatMap(([kind, word]) => [sample[kind], <Text>{word}</Text>])}
              </Box>
            ))}
          </Box>
        )
        // Beside it while the line ends with `max`, what that figure is.
        legend.push(drawsTop ? <Box key="leg-bars" flexDirection="row" flexWrap="wrap" columnGap={2}>{key}<Text>{LEGEND_TOP[set.count]}</Text></Box> : key)
      }
    }
    // The pane opens on the picture. Only a demo's banner stands above it, and above that the
    // walkthrough, which reads the drawing below it, so its own words can't pass a check.
    // While an agent's transcript is in view, the prompt's next Enter goes to it: said first, with
    // the way back.
    const viewedName = viewing ? oneLine(own(await read($, cards), viewing)?.label ?? 'an agent') : ''
    const inView = viewing
      ? [
          <Box key="viewing" flexDirection="row" flexWrap="wrap" columnGap={2}>
            <Text color={look.cool} wrap="truncate-end">{`viewing ${fit(viewedName, Math.max(NAME_MIN, cols - 16))}`}</Text>
            <Button key="view-back" label="back" onPress={act({ do: 'back' })} />
          </Box>,
        ]
      : []
    const banner = isDemo ? await demoBanner($, els) : []
    const top = [...inView, ...banner]
    // The terminal shows as many rows of the pane as it has room for: a third of its own where
    // the pane is seated above the prompt. It draws no mark that there are more, and does not
    // move to follow a press. A legend with no room left under the foot would open below the
    // last row showing, so there it takes the list's place: the picture, the legend, the foot.
    // Each line drawn is a row at least, and the foot can wrap to a second. The banner counts
    // whole: that is how it is drawn while the legend stands under the foot.
    // The look fold is counted apart: shut, its line is the first thing in the box to give way.
    const room = e.props.scroll?.bodyRows ?? Infinity
    const rowsNeeded = top.length + body.length + 2 + legend.length
    const isLegendAlone = showLegend && isTerminal && rowsNeeded > room
    // The look fold opened with no room left for it takes the list's place the same way, above the
    // foot. Shut, in a terminal with no row to spare for it, its line is left out, so the foot stays
    // in the box, and it gives way to a legend standing alone.
    const isTight = isTerminal && rowsNeeded + fold.length > room
    const isFoldAlone = isLookOpen && fold.length > 0 && isTight
    if (isLegendAlone || isFoldAlone) body.splice(listAt, body.length, ...(isLegendAlone ? legend : []), ...(isFoldAlone ? fold : []))
    else if (isLookOpen || !isTight) body.push(...fold)
    // Alone, the legend must end with its toggle inside those rows, so a demo's banner keeps to
    // its first row. What it hides and what was pressed are said again once the legend is hidden.
    // Under a walkthrough's card the legend alone is longer than the box whatever gives way, and
    // the card never does: there the banner stays whole.
    const above = (isLegendAlone || isFoldAlone) && !w.active ? [...inView, ...banner.slice(0, 1)] : top
    const toggleLabel = showLegend ? 'hide legend' : 'what do these mean?'
    const hasTour = !((isEmpty && !hasRun) || isGuided)
    // How sending skyggn's own records goes, beside the version, once a POST has been answered.
    // In the terminal's box it gives way first: drawn only where the row it ends still fits.
    const sent = limits.otlp ? await read($, exported) : NOT_EXPORTED
    const sentMark = sent.at > 0 ? (sent.ok ? 'sending ✓' : 'sending ✕') : ''
    // In the terminal every press of the foot is a real button, in its brackets, and only the
    // version and how sending goes are dim, so dim there is only ever said. Elsewhere they are plain.
    const pressed = (label: string) => (isTerminal ? `[ ${label} ]` : label)
    const markRow = [hasRows ? pressed(toggleLabel) : '', `skyggn ${VERSION}`, sentMark, hasTour ? pressed('tour') : ''].filter(Boolean).join('  ')
    const showMark = sentMark !== '' && (!isTerminal || cells(markRow) <= cols)
    body.push(
      <Box key="foot" flexDirection="row" flexWrap="wrap" columnGap={2}>
        {!hasRows
          ? null
          : isTerminal
            ? <Button key="legend-toggle" label={toggleLabel} onPress={act({ do: 'open', id: LEGEND })} />
            : <Button key="legend-toggle" plain dimColor label={toggleLabel} onPress={act({ do: 'open', id: LEGEND })} />}
        <Text dimColor>{`skyggn ${VERSION}`}</Text>
        {showMark ? <Box key="foot-export">{sent.ok ? <Text dimColor>{sentMark}</Text> : <Text color={look.state.failed}>{sentMark}</Text>}</Box> : null}
        {!hasTour ? null : isTerminal ? <Button key="foot-tour" label="tour" onPress={tour} /> : <Button key="foot-tour" plain dimColor label="tour" onPress={tour} />}
        {picker}
      </Box>,
    )
    if (!isLegendAlone) body.push(...legend)

    const drawing = <Box flexDirection="column">{[...above, ...body]}</Box>
    if (!w.active) return drawing
    // Only read here, to be judged: at a width that holds every cell a step looks for.
    const band = await bandRow($, els, 100, e.surface)
    const card = w.mode === 'tour'
      ? tourCard($, els, w, e.surface)
      : w.mode === 'eyes'
        ? eyesCard($, els, w, e.surface)
        : walkCard($, els, w, e.surface as Surface, readTree(drawing), band ? readTree(band) : null)
    return <Box flexDirection="column">{card}{drawing}</Box>
  })
}
