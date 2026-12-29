// skyggn: a layered view of the agents and workflows a session runs.
//
//   Layer 0, the band above the prompt: what is live, what it costs, what needs you.
//   Layer 1, the pane (/skyggn or the band's button): a hologram of every agent,
//            then one row per workflow run and per agent: its state, its name, tokens and time.
//   Layer 2, a row opened: type, steps and state, its buttons, its last call, context and cache.
//   Layer 3, "last" unfolded: the calls before it, the token breakdown and the tool mix.
//
// /skyggn-demo draws the same layers from fake agents held in atoms of their own, and
// /skyggn-walkthrough tours them in the pane, or steps through hooks/scenarios.ts (both in
// hooks/walk.ts). Neither makes a model call.
//
// This file is the registration and the names the tests import; each area's code is in a file
// beside it.

import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { AgentState, Card, Gathered, Run, Task, View } from '../types'
import { endpointOf, givenAs, grafanaOf, grafanaSays, projectOf, reportsOn } from './export'
import { taskEndings, VERSION } from './scenarios'
import { TRACE_LEN } from './constants'
import { NO_PULSE, NO_UNDO, NOT_EXPORTED, NOTHING_GATHERED, UNDO_MS } from './defaults'
import { counted, isFurther, larger, startFrom, tick, turnEnded } from './gathered'
import { colorsOf, layerOf, lookOf, paletteOf, setLook } from './palette'
import { limits, minutes, refreshEvery, setLimits, shownTime } from './options'
import { atCall, bare, blank, busyOf, KEEP, kept, keptBlock, own, REPORTS_KEPT, revive, seen, toolDetail, whyEnded, without, workflowNameOf } from './view'
import { currentView, demoOn, isOff, writeCards } from './state'
import { keepUsage } from './usage'
import { clearAgents, clearTasks, cutShort, dropUndo, ENDED, endRuns, haltRuns, inTurn, liftFor, listedAs, noLoops, noteRun, noteTask, setUndoKeptAt, swept, takeOver, tidyKept, toldApart, undoKeptAt } from './changes'
import type { Cut } from './changes'
import { askId, askRoot, outboxTo, refused, sendRecords } from './records'
import { holdTurns, perform, pickedUp, picksRead, turnSkyggn, within } from './acts'
import { walkHooks } from './walk'
import { bandHooks } from './band'
import { clockSays } from './clock'
import { paneHooks } from './pane'
import { backdropHooks, isLayerDrawn, restore } from './backdrop'
import { givenUp, inTime, keepAtMove, loadPicks, noteLoad, owePicks } from './picks'
import { copiesOfWord, noSuchWord, placeOfWord } from './legend'
import { isIdea } from './look'

// The names the tests import from this file. Each lives in a file beside it; none of those files
// imports this one.
export { DESK_COLUMNS } from './constants'
export { chosenOf, colorsOf, inForce, LOOK_KEYS, lookOf, PALETTE_NAMES, paletteOf, shownKeys, tidyChosen, tidyDefault } from './palette'
export type { DefaultLook, Given, InForce, Look, PaletteName } from './palette'
export { cells, wrapped } from './text'
export { needsYou } from './view'
export { dropShared, FLOOR_ALT, groupOf, HOLOGRAM_ALT, hologramHeight, hologramLayers, hologramRail, HOVER_ALT, joinLayers, levelsOf, levelWord, measureOf, PICTURE_BUILT_IN, pictureTokens, RAIL_FIT, railLine, stripHeight, stripRail } from './picture'
export type { HologramLayers, PictureSet, Spot } from './picture'
export { resetsWord, shownCell, shownLines, tidyUsage, usageBar, usageCell, usageFrom, usageLines, usageShownOf } from './usage'
export type { UsageLine } from './usage'
export { clearable, undoCount, undoOpen } from './changes'
export { bandCells, clearsInBand } from './band'
export type { Band } from './band'
export { packed, roomForWords, tableFor } from './rows'
export type { Fixed, RowFit, RowSpec, Table } from './rows'
export { clockSays } from './clock'
export { refreshEvery, shownTime } from './options'
export { dataOfShown } from './backdrop'
export { heldDefault, tidyPicks } from './picks'
export { copiesOfWord, placeOfWord } from './legend'

const cards = atom({ plugin: 'skyggn', key: 'cards' } as const, {}, { shape: 'cards-3' })
const runs = atom({ plugin: 'skyggn', key: 'runs' } as const, {}, { shape: 'runs-1' })
const tasks = atom({ plugin: 'skyggn', key: 'tasks' } as const, {})
const workflowNames = atom({ plugin: 'skyggn', key: 'workflowNames' } as const, {})
const sortBy = atom({ plugin: 'skyggn', key: 'sortBy' } as const, 'started')
const reports = atom({ plugin: 'skyggn', key: 'reports' } as const, {})
// When the module at work was loaded. A reload starts a module afresh, while the earlier one's
// timers run on for as long as any of its hooks is at work: its poller stops once it reads a
// later load's time here.
const loadedAt = atom({ plugin: 'skyggn', key: 'loadedAt' } as const, 0)
const undo = atom({ plugin: 'skyggn', key: 'undo' } as const, NO_UNDO)
const exported = atom({ plugin: 'skyggn', key: 'exported' } as const, NOT_EXPORTED)
const pulse = atom({ plugin: 'skyggn', key: 'pulse' } as const, NO_PULSE)
const gathered = atom({ plugin: 'skyggn', key: 'gathered' } as const, NOTHING_GATHERED)

// What /skyggn help says: one line a command, and the running version last.
const HELP = [
  '/skyggn  open the pane',
  '/skyggn off · on  hide skyggn in this thread, and bring it back',
  '/skyggn-clear  forget finished agents, workflows and ended tasks, with no undo',
  '/skyggn-demo [name|help|off]  fake agents in the pane; no model calls',
  '/skyggn-walkthrough [eyes|all|off]  the tour, the eye checks, or every step',
  '/skyggn-grafana  where this session\'s records go, and whether they arrive',
  `skyggn ${VERSION}`,
].join('\n')

// What /skyggn off and on say, one line each, after the `skyggn: ` the engine writes before a reply. The off
// reply names the backdrop only where this off cleared an idea of skyggn's, and, where records are
// sent and no redirect has stopped them, says they still are.
const offSaid = (isBackdrop: boolean, isSending: boolean) =>
  `off in this thread${isBackdrop ? ', its backdrop too' : ''}.${isSending ? ' Its records are still sent.' : ''} /skyggn on brings it back.`
const ALREADY_OFF = 'already off in this thread. /skyggn on brings it back.'
const ON_AGAIN = 'on again in this thread.'
const ALREADY_ON = 'already on in this thread.'

// What /skyggn-clear cleared, counted: `3 finished agents, 1 workflow and 1 ended task`, a kind with none
// left out, or nothing.
function clearedWords(agents: number, workflows: number, tasks: number, isDemo: boolean): string {
  const said = (n: number, one: string) => (n === 0 ? [] : [`${n} ${one}${n === 1 ? '' : 's'}`])
  const parts = [...said(agents, isDemo ? 'finished DEMO agent' : 'finished agent'), ...said(workflows, 'workflow'), ...said(tasks, 'ended task')]
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
}

// ---------- the registration ----------

export const register: Register = (on, options) => {
  setLimits({
    quietMs: minutes(options.quietMinutes, limits.quietMs),
    staleMs: minutes(options.staleMinutes, limits.staleMs),
    hideMs: minutes(options.hideAfterMinutes, limits.hideMs),
    openButton: options.openButton !== false,
    picture: options.bandPicture === true,
    panePicture: options.panePicture !== false,
    palette: paletteOf(options.palette),
    refreshMs: refreshEvery(options.refreshSeconds),
    otlp: endpointOf(options.otlpEndpoint),
    otlpGiven: givenAs(options.otlpEndpoint),
    grafana: grafanaOf(options.grafanaUrl),
    grafanaGiven: givenAs(options.grafanaUrl),
    backdrop: isIdea(options.backdrop) ? options.backdrop : 'off',
    labels: placeOfWord(options.backdropLabels),
    copies: copiesOfWord(options.backdropCopies),
    colors: colorsOf(options.backdropColors),
    layer: layerOf(options.backdropLayer),
    usage: options.usage !== false,
    proxied: false,
    reports: reportsOn(options.otlpReports, endpointOf(options.otlpEndpoint)),
  })
  // The palette the pane's and the band's pictures and text are drawn in.
  setLook(lookOf(limits.palette))
  // What this load knows of loops no spawn named.
  const loops = noLoops()
  // What this load knows of the main turn, for the backdrop's layer: whether it is at work, from its first request to
  // its end, and the questions it waits for an answer to, one object a call, so the late answer of a turn that has
  // ended takes away no question of the next one.
  let isMainAtWork = false
  const questions = new Set<object>()
  const forgetTurn = () => {
    isMainAtWork = false
    questions.clear()
  }
  // What this load sends of skyggn's own records, when anything at all.
  const outbox = limits.otlp ? outboxTo(limits.otlp) : undefined
  // The session is at work: a prompt, a step, a turn's end, a tool call, a spawn. Counted in the
  // module's memory alone, so a hook pays nothing for it: nothing written, nothing asked.
  const stir = () => {
    if (outbox) outbox.stirs++
  }

  on('session.start', async ($, e, next) => {
    if (outbox) {
      // The session's own folder, which a `cd` in a Bash call does not move, else the shell's.
      const root = await askRoot($, outbox)
      outbox.rooted = root !== ''
      outbox.project = root || projectOf(e.cwd)
      outbox.surface = typeof e.surface === 'string' ? e.surface : ''
    }
    // Once a second: take agent status from the session's own list, and redraw where the clock
    // alone has changed what is drawn. It starts before the rest of this hook, after only the
    // session's folder, asked above where records are sent: whatever goes wrong further down, the
    // mod is not left without it.
    let isSweeping = false
    // An address that does not count, or a web proxy that stops the sending: `isRefusing` while a tick's turn at it is
    // under way, `isRefusalKept` once this load has kept it.
    let isRefusing = false
    let isRefusalKept = false
    // This load's time, once it is known. Until then, and should the clock not answer, the
    // poller never stops: two of them at once are better than none.
    let mine = 0
    // The true clock and the shown one at the last tick, whatever is on show.
    let last: { now: number; shownAt: number } | undefined
    // What the atom `gathered` holds, as this poller last read or wrote it: unknown until its first tick, and again after
    // a reset of the state.
    let keptCount: Gathered | undefined
    const ticks = $.clock.every(1000, () => {
      // A sweep slower than a second is left to finish: the ticks that fall inside it do nothing.
      if (isSweeping) return
      isSweeping = true
      // Turns wait while a reset's picks are loaded again, and go once that is done.
      let turnsDone = () => {}
      void (async () => {
        if (mine > 0) {
          const at = await read($, loadedAt)
          if (at > mine) {
            ticks.cancel()
            return
          }
          // Below this load's own time: the state was reset under this load, with no start, and this timer
          // runs on (a /clear and a /branch do so, and a resume in the same process may). The turns are held
          // and the picks owed (and lent to the state) first, so a turn typed while this load's time is written
          // again waits for the picks loaded again below. What was at work before it is over.
          if (at < mine) {
            forgetTurn()
            keptCount = undefined
            turnsDone = holdTurns($)
            await owePicks($)
            await update($, loadedAt, () => mine)
          }
        }
        // While the thread is off, its entry follows the session's id to where a /clear moves it, and after a
        // reset its picks are loaded again and its backdrop put back (acts.ts); while it is on and nothing was
        // reset this asks nothing. Never awaited, so a store that does not answer holds no sweep (picks.ts), and begun
        // before the sweep reads the cards, so an agent list refused below fails the rest of the sweep, not this.
        void keepAtMove($)
          .then(picks => (picks ? pickedUp($, picks) : undefined))
          .catch(() => {})
          .finally(turnsDone)
        const all = await read($, cards)
        const list = Object.values(all)
        const now = await $.clock.now()
        const before = last
        last = { now, shownAt: shownTime(now) }
        // How much is at work and whether a question is open, for the backdrop's layer: written only while one is
        // drawn and only when it changed, and before the agent list is asked, so a list refused below does not hold it.
        if (isLayerDrawn()) {
          const busy = busyOf(all, { isMain: isMainAtWork, now, quietMs: limits.quietMs })
          const isAsking = questions.size > 0
          const was = await read($, pulse)
          if (was.busy !== busy || was.isAsking !== isAsking) await update($, pulse, () => ({ busy, isAsking }))
        }
        // How long the thread has been open and its turns, whether or not a layer shows them, so one picked late shows them
        // whole. What is kept is read before the first write, since a tick may come before the rest of a start: a count of
        // nothing then writes nothing over the hours of an earlier load. After a reset the count goes back in the same way.
        tick(now)
        if (!keptCount) {
          keptCount = await read($, gathered)
          startFrom(keptCount)
        }
        const count = counted()
        if (isFurther(keptCount, count)) {
          await update($, gathered, was => larger(was, count))
          keptCount = count
        }
        // Set once anything this tick does draws the band and the pane again by itself.
        let isDrawn = false
        // An undo is open for UNDO_MS, then forgotten, and the band and the pane drawn without it.
        const keptAt = undoKeptAt
        if (keptAt > 0 && now - keptAt >= UNDO_MS) {
          setUndoKeptAt(0)
          await update($, undo, u => (u.at === keptAt ? NO_UNDO : u))
          $.ui.invalidate('ui.render')
          isDrawn = true
        }
        const held = await read($, tasks)
        const taskList = Object.values(held)
        // A task an agent started ends with that agent, so the list is asked about its owner too.
        const isOwned = (t: Task) => t.status === 'running' && t.ownerId !== undefined
        // The list is asked about a live agent, a task an agent owns, and an agent no spawn named:
        // the list may vouch for it, or it is forgotten once it has long been silent. One given up at its bound is
        // skipped for this tick, and the sweep goes on; one refused fails the rest of the sweep, tried again in a second.
        const listed = list.some(c => c.status === 'running' || !c.spawned) || taskList.some(isOwned) ? await inTime($, $.agent.list()).catch(givenUp) : undefined
        if (listed) {
          if (swept(all, listed, now) !== all) {
            await writeCards($, prev => swept(prev, listed, now))
            isDrawn = true
          }
          // An agent the list calls ended took its running shells and monitors with it. Word of how
          // each went reached that agent alone, and a held agent that is stopped ends no turn, so
          // the list is the only word: they are over, and no more is known.
          const over = new Set(listed.filter(a => Object.hasOwn(ENDED, a.status)).map(a => a.id))
          const isOrphan = (t: Task) => isOwned(t) && over.has(t.ownerId ?? '')
          if (taskList.some(isOrphan)) {
            await update($, tasks, prev => Object.fromEntries(Object.entries(prev).map(([id, t]) => [id, isOrphan(t) ? { ...t, status: 'ended' as const, endedAt: now } : t])))
            isDrawn = true
          }
        }
        // skyggn's own records, whatever is on show and whatever is drawn. Never awaited, so
        // nothing they wait on holds the sweep, and one turn at a time. A failure is tried again
        // in a second; no hook stands above it to take its rejection, so it is taken here.
        if (outbox && !outbox.sending) {
          const out = outbox
          // While the thread is off the sending goes on, and says nothing of how it goes.
          const isQuiet = await isOff($)
          out.sending = true
          void sendRecords($, out, now, isQuiet)
            .catch(() => {})
            .finally(() => {
              out.sending = false
            })
        }
        // An address that is given and does not count has no outbox, and where a web proxy could carry the records none
        // go (`limits.proxied`, set by the sending): said when the sending stops so, and kept (records.ts), once
        // the thread's picks are read, so one kept off says nothing, and with no demo on show. Every tick looks: a
        // /clear loses what was kept, and it is then kept again with nothing said. Never awaited, as the sending is not.
        if ((outbox ? limits.proxied : limits.otlpGiven) && !isRefusing) {
          isRefusing = true
          void (async () => {
            await picksRead()
            if (await demoOn($)) return
            await refused($, now, await isOff($), isRefusalKept)
            isRefusalKept = true
          })()
            .catch(() => {})
            .finally(() => {
              isRefusing = false
            })
        }
        // A demo's clock stands still, so the clock alone changes nothing in it.
        if (isDrawn || !before || (await demoOn($))) return
        const v = { cards: all, tasks: held, runs: await read($, runs), sortBy: await read($, sortBy) }
        const at = { quietMs: limits.quietMs, hideMs: limits.hideMs, isDemo: false, isUndo: undoKeptAt > 0 }
        if (clockSays(v, { ...at, ...before }) !== clockSays(v, { ...at, ...last })) $.ui.invalidate('ui.render')
      })()
        // A sweep that fails is tried again in a second. No hook stands above a timer to take
        // its rejection, so it is taken here.
        .catch(() => {})
        .finally(() => {
          isSweeping = false
        })
    })

    // Every /skyggn off and on, and whatever else turns skyggn off or on, waits until this start has read
    // the thread's picks, whatever comes of it, or until the wait's bound on the clock (acts.ts).
    const picksDone = holdTurns($)
    let picked: Promise<void> = Promise.resolve()
    try {
      // What an earlier version kept is cleaned before anything draws it. A write refused there
      // must not cost the mod its commands, so they are registered whatever comes of it: the
      // failure is still this hook's own, for the engine to report. Each register is waited for at most its bound
      // (`within`), so one that never answers holds the start no longer; one refused fails the start.
      try {
        await tidyKept($)
        // An undo is of a clear made under the module that drew it: a new start keeps none.
        await dropUndo($)
      } finally {
        await within($, $.command.register({ name: 'skyggn', description: 'Open skyggn\'s pane, or turn it off in this thread', argumentHint: '[off|on|help]', immediate: true }))
        await within($, $.command.register({ name: 'skyggn-clear', description: 'Forget finished agents, workflows and ended tasks', immediate: true }))
        await within($, $.command.register({ name: 'skyggn-demo', description: 'Fill the pane with fake agents, or turn them off. No model calls', argumentHint: '[name|help|off]', immediate: true }))
        await within($, $.command.register({ name: 'skyggn-walkthrough', description: 'One-minute tour on fake agents. No model calls', argumentHint: '[eyes|all|off]', immediate: true }))
        await within($, $.command.register({ name: 'skyggn-grafana', description: 'Where this session\'s records go, and whether they arrive', immediate: true }))
        // Then this load takes the polling over from any earlier one.
        const at = await $.clock.now()
        await update($, loadedAt, () => at)
        mine = at
        noteLoad(at)
        if (outbox && !outbox.startedAt) outbox.startedAt = at
      }
      // The look fold's presses this thread kept, where it holds none of its own, before the usage is
      // asked, so a thread kept off draws nothing meanwhile: wherever a session starts, a print run and
      // the SDK too.
      picked = loadPicks($).catch(() => {
        // A store or an id that fails leaves the thread at the options.
      })
    } finally {
      void picked.finally(picksDone)
    }
    // The session's own figures, asked once the commands are in and that read is done, or once the wait's
    // bound let the commands go, and only with `usage` on.
    await picksRead()
    if (limits.usage) await keepUsage($, false)
    // Then the thread's backdrop put back, with those figures, once the read itself is done.
    await picked
    await restore($)

    return next(e)
  })

  // The engine measured the session and a figure moved: after a main-thread turn, or when a usage
  // window moved a whole point. Asked again only for what the mod keeps (the context and the
  // usage windows; the cost alone asks nothing), and only with `usage` on. A move of the context
  // is a turn's end, which adds the context to the history.
  on('session.measure', async ($, e, next) => {
    const measured = await next(e)
    const moved = Array.isArray(e.changed) ? e.changed : []
    if (limits.usage && (moved.includes('context') || moved.includes('rateLimits'))) await keepUsage($, moved.includes('context'))
    return measured
  })

  // skyggn watches, and never refuses. The engine skips a hook that fails and lets the call go
  // ahead, which is what a watcher wants. So the hooks that could refuse (tool.call,
  // prompt.submit, classic.Stop, agent.spawn) carry no `.catch`, on purpose: a handler could
  // only hide a broken watcher from the engine's own report of the failure.

  // A Workflow call: remember its name, so its agents group under it.
  on('tool.call', async ($, e, next) => {
    stir()
    if (e.tool === 'Workflow' && e.agentId === undefined && e.tool_use_id) {
      const id = e.tool_use_id
      const name = workflowNameOf(e as { name?: string; script?: string; scriptPath?: string })
      await update($, workflowNames, prev => ({ ...prev, [id]: name }))
    }

    const agentId = e.agentId
    if (agentId !== undefined) {
      const line = toolDetail(e.tool, e as unknown as Record<string, unknown>)
      const now = await $.clock.now()
      const callId = e.tool_use_id || `${line}@${now}`
      await writeCards($, prev => {
        const c = own(prev, agentId) ?? blank(agentId, now)
        const trace = [...c.trace, line].slice(-TRACE_LEN)
        const toolCounts = { ...c.toolCounts, [e.tool]: (own(c.toolCounts, e.tool) ?? 0) + 1 }
        // What it is at is the oldest call still open: one stuck for long is what to see.
        const calls = [...(c.busy > 0 ? (c.calls ?? []) : []), { id: callId, text: line, since: now }]
        const at = atCall(calls) ?? { kind: 'tool', text: line, since: now }
        return { ...prev, [agentId]: { ...c, tools: c.tools + 1, toolCounts, busy: c.busy + 1, lastSeenAt: now, lastTool: line, trace, now: at, calls } }
      })
      // A long command is work, not silence: the agent counts as busy until the tool returns.
      try {
        const answer = await next(e)
        await noteRun($, e, answer)
        await noteTask($, e, answer)
        return answer
      } finally {
        const after = await $.clock.now()
        await writeCards($, prev => {
          const c = own(prev, agentId)
          if (!c) return prev
          // The call that returned is no longer what it is at: the oldest still open is.
          const calls = (c.calls ?? []).filter(k => k.id !== callId)
          const left = { ...without(c, 'calls'), busy: Math.max(0, c.busy - 1), lastSeenAt: after }
          const at = atCall(calls)
          return { ...prev, [agentId]: calls.length ? { ...left, calls, ...(at ? { now: at } : {}) } : left }
        })
      }
    }

    // Claude waits for the person while a question that is no agent's is open: until its call answers, whatever comes of it.
    const question = {}
    if (e.tool === 'AskUserQuestion') questions.add(question)
    let answer
    try {
      answer = await next(e)
    } finally {
      questions.delete(question)
    }
    await noteRun($, e, answer)
    await noteTask($, e, answer)
    return answer
  })

  // A task's notification says how it ended, and arrives as a prompt. Nothing is written for
  // one that ends no task kept here and no live run: a report on a task still running (a
  // monitor's event), or the end of an agent. One that changes how a task ended dates that end
  // now: a failure dated back to before the person last looked would count as seen. A workflow's
  // own notification is the word that its run is over, and how.
  on('prompt.submit', async ($, e, next) => {
    stir()
    const endings = e.origin.kind === 'task-notification' ? taskEndings(e.text) : []
    // An id is its sender's own word, so it is looked up among the kept tasks' own ids only.
    const mine = (held: View['tasks']) => endings.filter(({ id }) => Object.hasOwn(held, id))
    if (endings.length > 0 && mine(await read($, tasks)).length > 0) {
      const now = await $.clock.now()
      await update($, tasks, prev => {
        const out = { ...prev }
        for (const { id, status } of mine(prev)) {
          const t = out[id]
          if (t) out[id] = { ...t, status, endedAt: t.status === status ? t.endedAt || now : now }
        }
        return out
      })
    }
    if (endings.length > 0) {
      const wordOf = (r: Run) => endings.find(({ id }) => id === r.taskId)?.status
      await endRuns($, r => wordOf(r) !== undefined, wordOf)
    }
    return next(e)
  })

  // The catch-all: at each turn's end the session lists what is still running. A task gone from
  // that list has ended, though the list can't say how. A notification can still correct it.
  // A live run gone from it is over too.
  on('classic.Stop', async ($, e, next) => {
    stir()
    const list = e.background_tasks
    if (list) {
      const now = await $.clock.now()
      const running = new Set(list.map(t => t.id))
      await update($, tasks, prev => {
        const gone = Object.values(prev).filter(t => t.status === 'running' && !running.has(t.id))
        return gone.length ? { ...prev, ...Object.fromEntries(gone.map(t => [t.id, { ...t, status: 'ended' as const, endedAt: now }])) } : prev
      })
      await endRuns($, r => !running.has(r.taskId ?? ''))
    }
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    stir()
    // Under way from here until its card is written: a loop no spawn named that asks meanwhile
    // can be this agent, and is told apart once it has landed.
    const spawn = ++loops.spawns
    loops.spawning.add(spawn)
    try {
      const result = await next(e)
      if (result.deny !== undefined || !result.agentId) return result

      const id = result.agentId
      const now = await $.clock.now()
      const runId = e.workflow?.runId ?? ''

      if (runId) {
        const names = await read($, workflowNames)
        const name = kept(own(names, e.tool_use_id), KEEP.run) || 'workflow'
        // The call that launched it is kept with it: it is what its name was remembered by.
        const fresh: Run = { id: runId, name, startedAt: now, ...(e.tool_use_id ? { callId: e.tool_use_id } : {}) }
        await update($, runs, prev => {
          const run = own(prev, runId)
          if (!run) return { ...prev, [runId]: fresh }
          // A new agent is the run's own word that it goes on: a halt is lifted.
          return run.live === true && run.haltedAt !== undefined ? { ...prev, [runId]: { ...bare(run), live: true } } : prev
        })
      }

      await writeCards($, prev => {
        const was = own(prev, id) ?? blank(id, now)
        const isResume = e.resume !== undefined
        // A quick agent can end before its spawn resolves; only a resume restarts an ended one.
        const c = isResume ? revive(was, now) : was
        // A resume comes from the loop that woke the agent, not the one that started it, and says
        // little of the agent itself: the engine describes one it has no description for as
        // `(resumed)`. So an agent seen before stays as its first spawn left it: under its name,
        // in its run, and where it stood. Two agents that woke each other would otherwise each be
        // the other's parent.
        const isKnown = isResume && was.spawned
        // What it was asked. A resume's prompt is what woke it, not its task.
        const task = isKnown ? c.task : kept(e.prompt, KEEP.asked) || c.task
        const card: Card = {
            ...c,
            ...(task ? { task } : {}),
            spawned: true,
            lastSeenAt: now,
            label: isKnown ? was.label : kept(e.description, KEEP.label) || kept(e.name, KEEP.label) || kept(e.subagentType, KEEP.label) || (runId ? `agent ${e.workflow?.agentIndex ?? ''}`.trim() : 'agent'),
            type: kept(e.subagentType, KEEP.type) || c.type,
            model: c.model || kept(result.model, KEEP.model),
            runId: isKnown ? was.runId : runId,
            parentId: isKnown ? was.parentId : e.parentAgentId ?? '',
            background: e.background,
        }
        return { ...prev, [id]: card }
      })

      return result
    } finally {
      loops.spawning.delete(spawn)
      await toldApart($, loops)
    }
  })

  on('turn.step', async function* ($, e, next) {
    stir()
    const agentId = e.agentId
    if (agentId === undefined) isMainAtWork = true
    if (agentId !== undefined) {
      // A request goes out only once every tool of the last batch has answered, so no tool is
      // running here, and nowhere else is that sure: the engine starts a response's tools while
      // the response still streams, so by its end a long one is already under way. An agent
      // that had ended runs again from here.
      const before = await $.clock.now()
      let taken: Cut | undefined
      await writeCards($, prev => {
        const was = own(prev, agentId)
        // The first request of a loop no spawn named. With no spawn under way it is a second try
        // at once; otherwise it is told apart once those spawns have landed. It is decided here,
        // in step with the cards: a spawn whose card is yet to be written is still under way.
        if (!was && !loops.tries.has(agentId) && !loops.waiting.has(agentId)) {
          if (loops.spawning.size) loops.waiting.set(agentId, { at: before, on: [...loops.spawning] })
          else taken = takeOver(loops, prev, agentId, before)
        }
        const c = revive(was ?? blank(agentId, before), before)
        // A request out is work again: a stop taken earlier did not end it.
        return { ...prev, [agentId]: { ...without(c, 'lastStop', 'stopping', 'calls'), busy: 0, lastSeenAt: before, now: { kind: 'asking', since: before } } }
      })
      const cut = taken
      if (cut) await inTurn(() => liftFor($, cut))
    }
    const result = yield* next(e)
    if (agentId !== undefined) {
      const now = await $.clock.now()
      const u = result.usage
      // The API's own word, or none when no response arrived. It is kept as any other string
      // from outside is: a hook beneath may have made the response up.
      const lastStop = kept(result.stopReason, KEEP.type)
      // The latest words it wrote. A response with none, all tools, leaves the last ones standing.
      const said = kept(result.answer, KEEP.said)
      await writeCards($, prev => {
        const was = own(prev, agentId) ?? blank(agentId, now)
        // A response that outlasts the stale limit leaves its agent presumed gone by now. One
        // that arrived brings it back; one cut short, as by a stop, says nothing.
        const c = lastStop ? revive(was, now) : was
        const card: Card = {
            ...c,
            // A model's id is the API's word, or a hook's beneath: kept clean and cut, as any other.
            model: kept(u?.model, KEEP.model) || kept(e.model, KEEP.model) || c.model,
            steps: c.steps + 1,
            lastSeenAt: now,
            input: c.input + (u?.input_tokens ?? 0),
            output: c.output + (u?.output_tokens ?? 0),
            cacheRead: c.cacheRead + (u?.cache_read_input_tokens ?? 0),
            cacheWrite: c.cacheWrite + (u?.cache_creation_input_tokens ?? 0),
            context: u ? u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens : c.context,
            ...(said ? { said } : {}),
        }
        return { ...prev, [agentId]: lastStop ? { ...card, lastStop } : card }
      })
    }
    return result
  })

  // A subagent's turn ended: its run is over (a resumed agent steps back to running). The main turn's end, whatever its
  // reason, ends its work and every question it left open.
  on('turn.complete', async ($, e, next) => {
    stir()
    const agentId = e.agentId
    if (agentId === undefined) {
      // Counted once, whatever its reason, and only a turn that made a request.
      if (isMainAtWork) turnEnded()
      forgetTurn()
    }
    if (agentId !== undefined) {
      const now = await $.clock.now()
      const status: AgentState = e.reason === 'answer' ? 'done' : e.reason === 'aborted' ? 'stopped' : 'failed'
      // Unless the engine holds it: an agent that answered while work of its own still runs is
      // woken when that work ends, and only then reports. The session's list already calls it
      // waiting at this moment, and the poller follows what the list says of it from here on.
      const isHeld = e.reason === 'answer' && (await listedAs($, agentId)) === 'waiting'
      // A refusal's category is the API's text, so it is cleaned and cut as a model's is.
      const category = e.reason === 'refusal' ? kept(e.refusal?.category, KEEP.type) : ''
      let cut: Cut | undefined
      await writeCards($, prev => {
        // Kept as the cards are read, in step with the first requests decided there. A loop not
        // yet told apart is cut short, or ends, as whatever it turns out to be.
        const w = loops.waiting.get(agentId)
        if (w) {
          if (e.reason === 'aborted') w.cutAt = now
          else w.isOver = true
        } else if (e.reason === 'aborted') {
          cut ??= cutShort(loops, prev, agentId, now)
        } else {
          loops.tries.delete(agentId)
        }
        const c = own(prev, agentId)
        if (!c) return prev
        if (isHeld) return { ...prev, [agentId]: { ...without(revive(c, now), 'stopping'), lastSeenAt: now, waiting: true, now: { kind: 'waiting', since: now } } }
        const why = whyEnded(e.reason, category, c.lastStop)
        // Its own turn's end is word of an end: nothing is presumed any more.
        const ended: Card = { ...without(c, 'waiting', 'why', 'presumed', 'now', 'stopping', 'calls'), status, endedAt: now }
        return { ...prev, [agentId]: why ? { ...ended, why } : ended }
      })
      // What it handed back, whole, is its report. It is kept apart, and only for an agent that
      // has a card. A held agent reports again once its work ends, and that one stands.
      const report = e.reason === 'answer' ? keptBlock(e.answer, KEEP.report) : ''
      if (report && own(await read($, cards), agentId)) {
        await update($, reports, prev => {
          const rest = Object.entries(prev).filter(([id]) => id !== agentId)
          return Object.fromEntries([...rest.slice(-(REPORTS_KEPT - 1)), [agentId, report]])
        })
      }
      // A shell the engine ends along with this agent is over by now, with no word of how: no
      // notification follows, and one that finished or failed on its own before then told
      // the agent alone, where no hook here hears it.
      const endsNow = (t: Task) => t.status === 'running' && t.endsWithOwner === true && t.ownerId === agentId
      if (Object.values(await read($, tasks)).some(endsNow)) {
        await update($, tasks, prev => Object.fromEntries(Object.entries(prev).map(([id, t]) => [id, endsNow(t) ? { ...t, status: 'ended' as const, endedAt: now } : t])))
      }
      const short = cut
      if (short) await inTurn(() => haltRuns($, loops, short))
    }
    return next(e)
  })

  // Every command reads its word trimmed, its case not minded; a word it does not take is answered by
  // `noSuchWord` alone. /skyggn alone opens the pane, and turns skyggn on again first where it is off.
  // The help and a word it does not take read nothing kept and answer at once; nothing else is read
  // before the start's read of the thread's picks, which a read made earlier would miss.
  on('command.run', { command: 'skyggn' }, async ($, e) => {
    const word = e.args.trim()
    const arg = word.toLowerCase()
    if (arg === 'help') return { text: HELP }
    if (arg !== '' && arg !== 'off' && arg !== 'on') return { text: noSuchWord('skyggn', word, '/skyggn, off, on or help') }
    // A belt: turning skyggn off or on waits for the start's read as well, and nothing here reads a pick
    // before that; kept so a read added above it later still waits.
    await picksRead()
    if (arg === 'off') {
      const turned = await turnSkyggn($, false)
      return { text: turned ? offSaid(turned === 'cleared', outbox !== undefined && !outbox.redirected && !limits.proxied) : ALREADY_OFF }
    }
    if (arg === 'on') return { text: (await turnSkyggn($, true)) ? ON_AGAIN : ALREADY_ON }
    const wasOff = await turnSkyggn($, true)
    await perform($, { do: 'reveal' })
    return wasOff ? { text: ON_AGAIN } : {}
  })

  // What it cleared, counted from what is on show before and after: the agents a person saw, the
  // workflows and the ended tasks.
  on('command.run', { command: 'skyggn-clear' }, async ($, e) => {
    const word = e.args.trim()
    if (word !== '') return { text: noSuchWord('skyggn-clear', word, '/skyggn-clear') }
    const isDemo = await demoOn($)
    const before = await currentView($)
    // A final forget: the last press's undo goes too, and this one keeps none.
    await dropUndo($)
    await clearAgents($)
    await clearTasks($)
    const after = await currentView($)
    const agents = seen(before.cards).filter(c => !Object.hasOwn(after.cards, c.id)).length
    const workflows = Object.keys(before.runs).filter(id => !Object.hasOwn(after.runs, id)).length
    const ended = Object.keys(before.tasks).filter(id => !Object.hasOwn(after.tasks, id)).length
    if (agents + workflows + ended === 0) return { text: 'Nothing finished to clear.' }
    const cleared = clearedWords(agents, workflows, ended, isDemo)
    return { text: `Cleared ${cleared}.${isDemo ? ' Real agents were not touched.' : ''} It has no undo; the band's clear has one.` }
  })

  walkHooks(on)

  // Where the records go and how sending goes, in text, drawing nothing. It fetches nothing, and
  // asks the session's id only where records go, for the link, and only with Grafana's address
  // set, given up at its bound (`inTime`). What it says is the real state's: a demo sends nothing and has no say here.
  on('command.run', { command: 'skyggn-grafana' }, async ($, e) => {
    const word = e.args.trim()
    if (word !== '') return { text: noSuchWord('skyggn-grafana', word, '/skyggn-grafana') }
    // An address that does not count is told apart from none at all, which says where to set one.
    if (!outbox && limits.otlpGiven) return { text: grafanaSays({ endpoint: '', given: limits.otlpGiven, reports: false, grafana: '', sent: NOT_EXPORTED, sessionId: '' }) }
    const out = outbox
    if (!out) return { text: `${grafanaSays({ endpoint: '', reports: false, grafana: '', sent: NOT_EXPORTED, sessionId: '' })}. Set it in /config, or run node scripts/grafana.mjs start from a clone of skyggn, then /reload-plugins here.` }
    const sent = await read($, exported)
    let sessionId = ''
    if (limits.grafana) {
      try {
        sessionId = (await inTime($, askId($))) || out.sessionId
      } catch {
        sessionId = out.sessionId
      }
    }
    return { text: grafanaSays({ endpoint: out.url, reports: limits.reports, grafana: limits.grafana, grafanaGiven: limits.grafanaGiven, sent, sessionId, waiting: out.waiting.recs.length, dropped: out.waiting.dropped, redirected: out.redirected, proxied: limits.proxied }) }
  })

  // ---------- layer 0: the band ----------

  bandHooks(on)

  // ---------- layers 1 to 3: the pane ----------

  paneHooks(on)

  // ---------- the backdrop ----------

  backdropHooks(on)
}
