// What a press does: every act of the pane, the band and the walkthrough, and the width the
// pane was last drawn at.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { Card, Chosen } from '../types'
import { CASES, DEFAULT_SCENARIO, DONE_GROUP, isDemoId, LEGEND, LOOK_FOLD } from './scenarios'
import type { Act, StepOptions } from './scenarios'
import { FOUND, PANE, STOP, STOP_ALL, TRACE_LEN } from './constants'
import { NO_DEMO } from './defaults'
import { backdropColorsOf, bandColorsOf, chosenOf, drawnKeys, extrasOf, extrasTurned, huesMoved, paneColorsOf, tidyChosen, tidyDefault } from './palette'
import type { DefaultLook } from './palette'
import { oneLine } from './text'
import { clip, family, forest, KEEP, kept, matchesState, needsYou, own, seen, subtree } from './view'
import { change, currentView, demoOn, drawnLook, viewClock, writeCards } from './state'
import { clearAgents, clearTasks, endedAs, endRuns, note, stopSaid, stopTask, undoable, undoClear } from './changes'
import { endDemo, loadDemo, wipeDemo, wouldHave } from './demo'
import { askTurnId, carriedTurns, followed, heldDefault, isCarried, keepAtMove, keepDefault, keepPicks, noteTurn, PICKS_WAIT_MS, pressMade, resetSeen, turnTyped } from './picks'
import type { TurnId, Typed } from './picks'
import { markHidden, pickIdea, putBack, restoreAgain, setAgain, turnOff } from './backdrop'
import { isIdea } from './look'
import { LIVES } from './shade'

const cards = atom({ plugin: 'skyggn', key: 'cards' } as const, {}, { shape: 'cards-3' })
const tasks = atom({ plugin: 'skyggn', key: 'tasks' } as const, {})
const composing = atom({ plugin: 'skyggn', key: 'composing' } as const, '')
const draft = atom({ plugin: 'skyggn', key: 'draft' } as const, '')
const demo = atom({ plugin: 'skyggn', key: 'demo' } as const, NO_DEMO, { shape: 'demo-1' })
const chosen = atom({ plugin: 'skyggn', key: 'chosen' } as const, {} as Chosen)

// The width the terminal's pane was last drawn at. Its first draw at a width asks for one more of
// everything: a band drawn before the pane has docked beside it can be left showing a button that
// no press reaches, and a pane that takes longer to draw docks after the band's own second draw.
// An open starts it over.
let paneDrawnAt = 0
function setPaneDrawnAt(columns: number): void {
  paneDrawnAt = columns
}

// The default as make default wrote it, with this thread's own open button state: one another thread
// saved since this thread started reaches it at its next start, as every other saved row does.
function withOwnOpenButton(written: unknown): DefaultLook {
  const { openButton: _, ...rows } = tidyDefault(written)
  const own = heldDefault().openButton
  return own === undefined ? rows : { ...rows, openButton: own }
}

// The live agents a stop the engine took is for. Each ends by its own events: until then its row
// says it is stopping, and offers no stop or message.
async function markStopping($: EngineInterface, which: (c: Card) => boolean): Promise<void> {
  const now = await $.clock.now()
  await writeCards($, prev => {
    const hit = Object.values(prev).filter(c => c.status === 'running' && c.stopping === undefined && which(c))
    return hit.length ? { ...prev, ...Object.fromEntries(hit.map(c => [c.id, { ...c, stopping: now }])) } : prev
  })
  if (await demoOn($)) return
  // A message box open on one of them has nothing left to say.
  const writing = await read($, composing)
  const c = own(await read($, cards), writing)
  if (c?.stopping === undefined) return
  await update($, composing, () => '')
  await update($, draft, () => '')
}

async function endAsStopped($: EngineInterface, which: (c: Card) => boolean): Promise<void> {
  const { now } = await viewClock($)
  await change($, 'cards', prev =>
    Object.fromEntries(Object.entries(prev).map(([id, c]) => [id, c.status === 'running' && which(c) ? { ...c, status: 'stopped' as const, endedAt: now } : c])),
  )
}

// ---------- acts: every button in the pane and the band, and the walkthrough's Run ----------

const flip = (id: string) => (list: string[]) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id])

// Opens an agent's row where it can be seen: its workflow's row too, or the finished group its
// tree is folded into, and with the filter lifted if it hides the agent. Nothing else is folded.
// Says whether the row was already open and in sight, so nothing had to change.
async function bringOut($: EngineInterface, id: string): Promise<boolean> {
  const v = await currentView($)
  const c = own(v.cards, id)
  if (!c) return false
  const everyone = seen(v.cards)
  const model = everyone.some(k => family(k.model) === v.modelFilter) ? v.modelFilter : 'all'
  const isHidden = !matchesState(c, v.stateFilter) || (model !== 'all' && family(c.model) !== model)
  if (isHidden) await perform($, { do: 'show-all' })
  // A filter folds nothing, so only with none in force can the finished group hold it.
  const isFiltering = !isHidden && (v.stateFilter !== 'all' || model !== 'all')
  const { roots, kids } = forest(everyone.filter(k => !k.runId))
  const tree = c.runId ? [] : roots.map(root => subtree(root, kids)).find(members => members.some(k => k.id === id)) ?? []
  const isFolded = !isFiltering && tree.length > 0 && tree.every(k => k.status === 'done' || k.status === 'stopped')
  const ids = [id, ...(c.runId ? [c.runId] : []), ...(isFolded ? [DONE_GROUP] : [])]
  if (!isHidden && ids.every(x => v.open.includes(x))) return true
  await change($, 'open', list => [...list, ...ids.filter(x => !list.includes(x))])
  return false
}

// A fake id is what decides the fake path, not the mode: a demo id can never reach TaskStop or session.send.
async function perform($: EngineInterface, act: Act, options: StepOptions = {}): Promise<void> {
  const demoNow = await read($, demo)
  switch (act.do) {
    case 'demo':
      await loadDemo($, act.scenario, options)
      return
    case 'demo-off':
      await endDemo($)
      return
    case 'see-demo':
      await loadDemo($, DEFAULT_SCENARIO, options)
      return
    case 'pick-demo':
      if (act.scenario === 'off') await wipeDemo($)
      else await loadDemo($, act.scenario, options)
      return
    case 'next-demo': {
      // Only the menu's cases take a turn. From a fixture, the next one is the first.
      const at = CASES.findIndex(s => s.id === demoNow.scenario)
      await loadDemo($, CASES[(at + 1) % CASES.length]?.id ?? DEFAULT_SCENARIO, options)
      return
    }
    case 'open':
      // From under its pillar a row opens where it can be seen, and only one open in sight folds:
      // an open row hidden by its workflow, the finished group or a filter is brought out.
      if (act.via !== 'picture') await change($, 'open', flip(act.id))
      else if (await bringOut($, act.id)) await change($, 'open', list => list.filter(x => x !== act.id))
      return
    case 'reveal': {
      // From under one agent's bar: the pane opens on that agent's row. What needs the person
      // is not taken as seen, since it is not what was asked for.
      if (act.id !== undefined) {
        await bringOut($, act.id)
        await change($, 'open', list => list.filter(id => id !== LEGEND && id !== LOOK_FOLD))
        paneDrawnAt = 0
        await within($, $.ui.open({ id: PANE, title: 'skyggn', closeOnEscape: true }))
        return
      }
      // The clock is read before the view: a failure that lands while this works ended after
      // it, and so is never taken as seen without having been shown.
      const { now, quietMs } = await viewClock($)
      const v = await currentView($)
      const needs = needsYou(v, now, quietMs)
      const failed = needs.flatMap(n => (n.kind === 'failed' ? [n.card] : []))
      const first = needs[0]
      // One failure, or with none a quiet agent, opens to its details, inside its workflow when
      // it has one. Several failures open nothing: they are already the first rows.
      const one = failed.length === 1 ? failed[0] : first?.kind === 'quiet' ? first.card : undefined
      const ids = one ? [one.id, ...(one.runId ? [one.runId] : [])] : []
      if (ids.length) await change($, 'open', list => [...list, ...ids.filter(id => !list.includes(id))])
      // An open legend must not hide what was asked for: short of room, it stands in the list's place.
      if (needs.length) await change($, 'open', list => list.filter(id => id !== LEGEND && id !== LOOK_FOLD))
      // The open button alone above the prompt, on Desktop: with nothing needing the person, the
      // pane opens on its look fold.
      else if (act.look) await change($, 'open', list => (list.includes(LOOK_FOLD) ? list : [...list, LOOK_FOLD]))
      // Nor must a filter.
      const everyone = seen(v.cards)
      const model = everyone.some(c => family(c.model) === v.modelFilter) ? v.modelFilter : 'all'
      const isHidden = (c: Card) => !matchesState(c, v.stateFilter) || (model !== 'all' && family(c.model) !== model)
      const hidesTasks = needs.some(n => n.kind === 'task') && (model !== 'all' || v.stateFilter === 'live')
      if ((one ? [one] : failed).some(isHidden) || hidesTasks) await perform($, { do: 'show-all' })
      await change($, 'seenAt', () => now)
      paneDrawnAt = 0
      await within($, $.ui.open({ id: PANE, title: 'skyggn', closeOnEscape: true }))
      return
    }
    case 'trace':
      await change($, 'deep', flip(act.id))
      return
    case 'found':
      await change($, 'deep', flip(`${FOUND}${act.id}`))
      return
    case 'filter': {
      const key = act.field === 'state' ? 'stateFilter' : act.field === 'model' ? 'modelFilter' : 'sortBy'
      await change($, key, () => act.value)
      return
    }
    case 'show-all':
      await change($, 'stateFilter', () => 'all')
      await change($, 'modelFilter', () => 'all')
      return
    case 'ask-stop':
      await note($, `agent:${act.id}`, '')
      await change($, 'confirming', () => `agent:${act.id}`)
      return
    case 'ask-stop-all':
      await note($, `run:${act.id}`, '')
      await change($, 'confirming', () => `run:${act.id}`)
      return
    case 'ask-stop-all-from':
      // A workflow's agents stop together, so a press on one of them asks its run's question:
      // under that agent's row, where it was pressed.
      if (own((await currentView($)).cards, act.id)?.runId) await change($, 'confirming', () => `run-from:${act.id}`)
      return
    case 'cancel-stop':
      await change($, 'confirming', () => '')
      return
    case 'confirm-stop': {
      await change($, 'confirming', () => '')
      if (isDemoId(act.id)) {
        await wouldHave($, { verb: STOP, id: act.id }, `TaskStop with task_id ${act.id}`)
        await endAsStopped($, c => c.id === act.id)
        return
      }
      // An agent is ended by its own events, whatever the engine answers. Until they come, a
      // stop the engine took shows on its row, and one it refused says why there.
      const label = own((await currentView($)).cards, act.id)?.label ?? act.id
      const why = await stopTask($, act.id)
      $.ui.toast(stopSaid(label, why))
      if (!why) await markStopping($, c => c.id === act.id)
      await note($, `agent:${act.id}`, why && !endedAs(why) ? `could not stop: ${why}` : '')
      return
    }
    case 'confirm-stop-all-from': {
      // Asked on an agent's row, it is still the run that stops. A fake agent's run is fake, and
      // a real one's real: an id that says otherwise is not followed.
      const runId = own((await currentView($)).cards, act.id)?.runId
      if (runId && isDemoId(runId) === isDemoId(act.id)) await perform($, { do: 'confirm-stop-all', id: runId })
      else await change($, 'confirming', () => '')
      return
    }
    case 'confirm-stop-all': {
      await change($, 'confirming', () => '')
      const run = own((await currentView($)).runs, act.id)
      const target = run?.taskId ?? act.id
      if (isDemoId(act.id) || isDemoId(target)) {
        await wouldHave($, { verb: STOP_ALL, name: run?.name ?? act.id }, `TaskStop with task_id ${target}`)
        await endAsStopped($, c => c.runId === act.id)
        return
      }
      const label = run?.name ?? act.id
      const why = await stopTask($, target)
      $.ui.toast(stopSaid(label, why))
      // No notification follows a stop the engine has taken, so its word that it took this one
      // is the run's end. So is its word that the run had already ended, and how where it says:
      // one stopped from Claude Code's own screens sends no other. Its agents are ended by their
      // own events, and until then show they are stopping.
      const how = why ? endedAs(why) : 'stopped'
      if (how) await endRuns($, r => r.id === act.id, () => how)
      if (!why) await markStopping($, c => c.runId === act.id)
      await note($, `run:${act.id}`, why && !how ? `could not stop: ${why}` : '')
      return
    }
    case 'ask-stop-task':
      await note($, `task:${act.id}`, '')
      await change($, 'confirming', () => `task:${act.id}`)
      return
    case 'confirm-stop-task': {
      await change($, 'confirming', () => '')
      if (isDemoId(act.id)) {
        await wouldHave($, { verb: STOP, name: own((await currentView($)).tasks, act.id)?.label ?? act.id }, `TaskStop with task_id ${act.id}`)
        const { now } = await viewClock($)
        await change($, 'tasks', prev => {
          const t = own(prev, act.id)
          return t ? { ...prev, [act.id]: { ...t, status: 'stopped' as const, endedAt: now } } : prev
        })
        return
      }
      const label = own((await currentView($)).tasks, act.id)?.label ?? act.id
      const why = await stopTask($, act.id)
      $.ui.toast(stopSaid(label, why))
      // The engine sends no notification for a task it was asked to stop, so its word that the
      // stop was taken is that task's end. So is its word that the task was no longer running,
      // which says how it ended, or that it knows of no such task any more, which says only that
      // it ended. An agent or a workflow is ended by its own events.
      const how = why ? endedAs(why) : 'stopped'
      if (how) {
        const now = await $.clock.now()
        await update($, tasks, prev => {
          const t = own(prev, act.id)
          return t?.status === 'running' ? { ...prev, [act.id]: { ...t, status: how, endedAt: now } } : prev
        })
      }
      await note($, `task:${act.id}`, how ? '' : `could not stop: ${why}`)
      return
    }
    case 'compose': {
      // A box opened or closed starts afresh: what an earlier send left in it goes.
      await change($, 'draft', () => '')
      await note($, `agent:${act.id}`, '')
      await change($, 'composing', open => (open === act.id ? '' : act.id))
      // autoFocus only acts when the pane takes the keyboard, and a press on a button doesn't
      // hand it over. Without this, what is typed next goes to the main prompt, and the model.
      // It is refused while the prompt holds a draft: the box then says to click it, and a
      // click on the field is what takes the keys.
      if ((await currentView($)).composing) await $.ui.open({ id: PANE, title: 'skyggn', closeOnEscape: true, focus: true })
      return
    }
    case 'send': {
      const body = act.text.trim()
      if (!body) return
      if (isDemoId(act.id)) {
        await change($, 'composing', () => '')
        await wouldHave($, { verb: 'message', id: act.id }, `session.send to ${act.id}: ${body}`)
        return
      }
      // The box keeps what was typed until the engine says it was delivered: it closes then,
      // and the agent's trace says what was sent. Not delivered, it stays open with the text
      // and says why.
      const label = own((await currentView($)).cards, act.id)?.label ?? act.id
      // It is drawn again as the field's text, so it is kept as one clean line.
      await change($, 'draft', () => kept(act.text, KEEP.message))
      let why = ''
      try {
        const sent = await $.session.send({ to: { agentId: act.id }, text: body })
        why = sent.isDelivered ? '' : kept(sent.reason, KEEP.line) || 'not delivered'
      } catch (err) {
        why = kept(String(err), KEEP.line) || 'not delivered'
      }
      $.ui.toast(why ? `Not sent: ${clip(why, 120)}` : `Sent to ${clip(label, 30)}`)
      await note($, `agent:${act.id}`, why ? `not sent: ${why}` : '')
      if (why) return
      await change($, 'draft', () => '')
      await change($, 'composing', open => (open === act.id ? '' : open))
      const line = `you: ${kept(body, KEEP.line)}`
      await writeCards($, prev => {
        const c = own(prev, act.id)
        return c ? { ...prev, [act.id]: { ...c, lastTool: clip(line, KEEP.line), trace: [...c.trace, clip(line, KEEP.line)].slice(-TRACE_LEN) } } : prev
      })
      return
    }
    case 'transcript': {
      if (isDemoId(act.id)) {
        await wouldHave($, { verb: 'transcript', id: act.id }, `ui.view for ${act.id}`)
        return
      }
      const shown = await $.ui.view({ agentId: act.id })
      const why = kept(shown?.deny, KEEP.line)
      const label = own((await currentView($)).cards, act.id)?.label ?? act.id
      if (why) $.ui.toast(`No transcript for ${clip(oneLine(label), 30)}: ${clip(why, 120)}`)
      await note($, `agent:${act.id}`, why ? `no transcript: ${why}` : '')
      return
    }
    case 'back':
      await $.ui.view({})
      return
    // A press's clear can be undone for a while. /skyggn-clear's cannot.
    case 'clear':
      await undoable($, () => clearAgents($))
      return
    case 'clear-run':
      await undoable($, () => clearAgents($, act.id))
      return
    case 'clear-tasks':
      await undoable($, () => clearTasks($))
      return
    case 'clear-all':
      await undoable($, async () => {
        await clearAgents($)
        await clearTasks($)
      })
      return
    case 'undo-clear':
      await undoClear($)
      return
    // The fold's presses are kept for this thread, and change nothing an agent sees. A press while a
    // demo is on show is the thread's own too. An idea is written only after its theme was set;
    // the theme is cleared only for exactly off; any other value does nothing. A colors press, a
    // palette press while colors is as pane, and a dot that moves a hue the backdrop is drawn in set
    // the standing idea again after the pick is written.
    case 'switch': {
      const { id } = await pressed($, c => ({ ...tidyChosen(c), [act.what]: act.on }))
      await keepPicks($, id)
      return
    }
    case 'palette': {
      const { id } = await pressed($, c => ({ ...tidyChosen(c), palette: paneColorsOf(act.value) }))
      await setAgain($, 'palette')
      await keepPicks($, id)
      return
    }
    case 'backdrop': {
      const scene = act.scene
      if (scene === 'off') await turnOff($)
      else if (!isIdea(scene) || !(await pickIdea($, scene))) {
        // Nothing is written, so nothing would draw the fold again: it is asked for, so the menu shows
        // what stands, or the line where the engine has no theme.
        $.ui.invalidate('ui.render')
        return
      }
      const { id } = await pressed($, c => ({ ...tidyChosen(c), backdrop: scene }))
      await keepPicks($, id)
      return
    }
    case 'labels': {
      const { id } = await pressed($, c => tidyChosen({ ...tidyChosen(c), labels: act.place }))
      await keepPicks($, id)
      return
    }
    case 'copies': {
      const { id } = await pressed($, c => tidyChosen({ ...tidyChosen(c), copies: act.value === 'auto' ? 'auto' : Number(act.value) }))
      await keepPicks($, id)
      return
    }
    case 'layer': {
      const { id } = await pressed($, c => tidyChosen({ ...tidyChosen(c), layer: act.value }))
      await keepPicks($, id)
      return
    }
    case 'life': {
      const { id } = await pressed($, c => tidyChosen({ ...tidyChosen(c), life: LIVES.find(life => String(life) === act.value) }))
      await keepPicks($, id)
      return
    }
    case 'dwell': {
      const { id } = await pressed($, c => tidyChosen({ ...tidyChosen(c), dwell: act.value }))
      await keepPicks($, id)
      return
    }
    // An extra label: the word turned in the list this thread draws, which is then the thread's own
    // whole, so a default made later changes none of its extra labels.
    case 'extra': {
      const { extras } = await drawnLook($)
      const { id } = await pressed($, c => ({ ...tidyChosen(c), extras: extrasTurned(extrasOf(tidyChosen(c).extras) ?? extras, act.word) }))
      await keepPicks($, id)
      return
    }
    case 'colors': {
      const { id } = await pressed($, c => ({ ...tidyChosen(c), colors: backdropColorsOf(act.value) }))
      await setAgain($, 'colors')
      await keepPicks($, id)
      return
    }
    case 'band-colors': {
      const { id } = await pressed($, c => ({ ...tidyChosen(c), bandColors: bandColorsOf(act.value) }))
      await keepPicks($, id)
      return
    }
    // A dot: its row takes the hue, and a row of the same surface that held it takes this row's.
    case 'hue': {
      const moved = huesMoved(await drawnLook($), act.key, act.value)
      const { id } = await pressed($, c => ({ ...tidyChosen(c), ...moved }))
      await setAgain($, 'hue', Object.keys(moved))
      await keepPicks($, id)
      return
    }
    // The default for new threads, read again from the store at each press so what another thread
    // wrote since is kept. make default saves the rows the fold shows, as this thread draws them, and
    // keeps the rest of the record as it stands; no theme is set, since nothing drawn here changes,
    // and this thread keeps its own open button state. forget default first takes the look this
    // thread draws as its own picks, so nothing drawn here changes, then leaves only the open
    // button's state in the record. Picked hues are taken only of a surface drawn in them now
    // (`drawnKeys`), and a hue this thread picked itself stays its own; the others go on following
    // the idea and grid's own. The open button row changes that state alone, in this thread at once
    // and in another from its next start.
    case 'make-default': {
      const shown = chosenOf(await drawnLook($), act.keys)
      await keepDefault($, asRead => ({ ...asRead, ...shown }), withOwnOpenButton)
      return
    }
    case 'forget-default': {
      const look = await drawnLook($)
      const drawn = chosenOf(look, drawnKeys(look))
      const { id } = await pressed($, c => ({ ...tidyChosen(c), ...drawn }))
      await keepPicks($, id)
      await keepDefault($, asRead => (typeof asRead.openButton === 'boolean' ? { openButton: asRead.openButton } : null), tidyDefault)
      return
    }
    case 'open-button':
      await keepDefault($, asRead => ({ ...asRead, openButton: act.on }), () => ({ ...heldDefault(), openButton: act.on }))
      return
    // The look fold's turn off here: what /skyggn off does.
    case 'turn-off':
      await turnSkyggn($, false)
      return
    default: {
      // An act with no arm above would do nothing, silently: the same guard as change() has, in state.ts.
      const unhandled: never = act
      return unhandled
    }
  }
}

// A press in the look fold: a reset the module has not seen is seen first, so the press lands over the thread's lent
// picks; then its change is written into the state, and is the thread's from then on, before its keeping awaits
// anything, with the id its entry goes under asked at once (`pressMade` in picks.ts). Gives that ask, for its keeping.
async function pressed($: EngineInterface, change: (c: Chosen) => Chosen): Promise<{ id: Promise<TurnId> }> {
  await resetSeen($)
  let was: Chosen = {}
  let now: Chosen = {}
  await update($, chosen, c => {
    was = tidyChosen(c)
    now = change(c)
    return now
  })
  return { id: pressMade($, was, now) }
}

// ---------- skyggn off and on in this thread ----------

// A start's read of the thread's kept picks, which every turn off or on waits for: an off typed at a
// resume before that read answered would write `off` alone, and the read, finding a pick of the
// thread's own, would load nothing, so the thread's look would be lost. Settled once the read is done,
// whatever it threw, or PICKS_WAIT_MS on the clock after the start took it, whichever comes first, so a
// store that never answers holds no command for longer; resolved while no start is reading. A read that
// answers after that loads nothing over a pick kept meanwhile (picks.ts).
let picksAt: Promise<void> = Promise.resolve()
function holdTurns($: EngineInterface): () => void {
  let done = () => {}
  picksAt = new Promise<void>(resolve => {
    done = resolve
  })
  const bound = $.clock.every(PICKS_WAIT_MS, () => {
    bound.cancel()
    done()
  })
  return () => {
    bound.cancel()
    done()
  }
}
function picksRead(): Promise<void> {
  return picksAt
}
// The wait on `loading` with the same bound: settled once it answers, or PICKS_WAIT_MS on the clock after it began,
// whichever comes first; a refusal is thrown on as it came. A pane's open in a command's reply is waited for so too.
function within($: EngineInterface, loading: Promise<unknown>): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const bound = $.clock.every(PICKS_WAIT_MS, () => {
      bound.cancel()
      resolve()
    })
    loading.then(
      () => {
        bound.cancel()
        resolve()
      },
      error => {
        bound.cancel()
        reject(error)
      },
    )
  })
}

// skyggn off or on again in this thread alone, kept with its picks (the store's entry under its id), so
// a reload and a resume keep it and a new thread starts on. Off clears the theme only while an idea of
// skyggn's stands, and a pick's set still in flight is cleared when it answers; on puts the thread's idea
// back only where off took one, or a start kept off put none back (backdrop.tsx). Says what it did: nothing
// (''), skyggn turned off or on ('turned'), or turned off with an idea of skyggn's cleared ('cleared').
async function turnSkyggn($: EngineInterface, on: boolean): Promise<'' | 'turned' | 'cleared'> {
  // The thread's from the moment it is typed, before anything is awaited (picks.ts).
  const turn = turnTyped(on)
  await picksAt
  // A reset the poller has not seen yet: the thread's picks loaded again first, as its next tick would, under
  // the start's bound: a store that does not answer leaves the turn to go on with what the thread holds, and
  // the picks, should they answer later, are put back then with the off this turn leaves (picks.ts). A keeping at
  // a move already under way (begun before the reset) is waited for first, and the picks asked again while the
  // reset is still owed.
  if (await resetSeen($)) {
    const loading = (async () => {
      await followed()
      if (!(await resetSeen($))) return
      const picks = await keepAtMove($)
      if (picks) await pickedUp($, picks)
    })()
    await within($, loading.catch(() => {}))
  }
  noteTurn()
  // Where a lend or a reset's load took this turn's own off or on into the state before it is read here, what the
  // thread held before the turn is what it changes.
  const found = tidyChosen(await read($, chosen)).off === true
  const was = isCarried(turn) ? turn.wasOff : found
  if (was === !on) return ''
  // The id its entry goes under, asked before its write: the conversation it was typed in.
  const id = askTurnId($)
  markHidden(!on)
  let turned: 'turned' | 'cleared' = 'turned'
  if (on) {
    await update($, chosen, c => {
      const { off: _, ...rest } = tidyChosen(c)
      return rest
    })
  } else {
    await update($, chosen, c => ({ ...tidyChosen(c), off: true }))
    if ((await turnOff($)) || clearedFor(turn)) turned = 'cleared'
  }
  await keepPicks($, id)
  if (on) await putBack($)
  $.ui.invalidate('ui.render')
  return turned
}

// The turns off a reset's load had carried into the state (`isCarried`) when it last cleared an idea of skyggn's for
// their off: a turn so carried says its backdrop went too.
let offCleared = 0
function clearedFor(turn: Typed): boolean {
  return isCarried(turn) && offCleared >= turn.at
}

// After a reset of the state under this load, once the thread's picks are loaded again (`pickUp` in picks.ts):
// the module's note of off set from them; where they hold off, an idea of skyggn's that stands cleared, as
// /skyggn off clears it, and owed back to on; where they draw no idea, one that stands cleared, as a press of
// backdrop off clears it, with nothing owed; and the backdrop put back as a start puts it back, only where an
// idea of skyggn's stood before the reset or one is owed: the thread's idea set again, or, where they hold off,
// nothing until on, which then owes it. Throws nothing.
async function pickedUp($: EngineInterface, picks: Chosen): Promise<void> {
  markHidden(picks.off === true)
  const turns = carriedTurns()
  if (picks.off === true || !isIdea((await drawnLook($)).backdrop)) {
    if ((await turnOff($)) && picks.off === true) offCleared = turns
  }
  await restoreAgain($)
  $.ui.invalidate('ui.render')
}

export { holdTurns, paneDrawnAt, perform, pickedUp, picksRead, setPaneDrawnAt, turnSkyggn, within }
