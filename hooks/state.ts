// What is on show and the writes to it: the cards one write at a time, a demo's copy or the real
// atoms, the clock a drawing runs by, and the look this thread draws with.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { Chosen, View } from '../types'
import { NO_DEMO } from './defaults'
import { bandLookOf, inForce, look, paneLookOf, setLook, tidyChosen } from './palette'
import type { InForce, Look } from './palette'
import type { PictureSet } from './picture'
import { limits, shownTime } from './options'
import { heldDefault } from './picks'

const cards = atom({ plugin: 'skyggn', key: 'cards' } as const, {}, { shape: 'cards-3' })
const runs = atom({ plugin: 'skyggn', key: 'runs' } as const, {}, { shape: 'runs-1' })
const tasks = atom({ plugin: 'skyggn', key: 'tasks' } as const, {})
const open = atom({ plugin: 'skyggn', key: 'open' } as const, [])
const deep = atom({ plugin: 'skyggn', key: 'deep' } as const, [])
const stateFilter = atom({ plugin: 'skyggn', key: 'stateFilter' } as const, 'all')
const modelFilter = atom({ plugin: 'skyggn', key: 'modelFilter' } as const, 'all')
const sortBy = atom({ plugin: 'skyggn', key: 'sortBy' } as const, 'started')
const confirming = atom({ plugin: 'skyggn', key: 'confirming' } as const, '')
const composing = atom({ plugin: 'skyggn', key: 'composing' } as const, '')
const seenAt = atom({ plugin: 'skyggn', key: 'seenAt' } as const, 0)
// Agents' final reports, by agent id: a report is long, and the cards are rewritten at every event.
const reports = atom({ plugin: 'skyggn', key: 'reports' } as const, {})
// Why a press did nothing, by what it was pressed on, and a message that was not delivered.
const notes = atom({ plugin: 'skyggn', key: 'notes' } as const, {})
const draft = atom({ plugin: 'skyggn', key: 'draft' } as const, '')
const demo = atom({ plugin: 'skyggn', key: 'demo' } as const, NO_DEMO, { shape: 'demo-1' })
// What the look fold's presses chose for this thread: each picture on or off, the palette, and the
// backdrop's idea, labels and copies. Kept for the thread in the store too (`hooks/picks.ts`), so a
// reload and a resume start from it. Unset, a default made in the look fold decides, else the option.
// Untagged: nothing was stored under this name before.
const chosen = atom({ plugin: 'skyggn', key: 'chosen' } as const, {} as Chosen)

// One write to the cards at a time, so the mod's own hooks never retry against each other.
let cardsQueue: Promise<unknown> = Promise.resolve()
function writeCards($: EngineInterface, fn: (value: View['cards']) => View['cards']): Promise<View['cards']> {
  const run = cardsQueue.then(() => update($, cards, fn))
  cardsQueue = run.catch(() => {})
  return run
}

// ---------- what is on show: a demo's copy or the real atoms ----------

async function demoOn($: EngineInterface): Promise<boolean> {
  return (await read($, demo)).scenario !== ''
}

// What the drawing and the buttons work on right now.
async function currentView($: EngineInterface): Promise<View> {
  const d = await read($, demo)
  if (d.scenario) return d.view
  return {
    cards: await read($, cards), runs: await read($, runs), tasks: await read($, tasks), open: await read($, open), deep: await read($, deep),
    stateFilter: await read($, stateFilter), modelFilter: await read($, modelFilter), sortBy: await read($, sortBy),
    confirming: await read($, confirming), composing: await read($, composing), seenAt: await read($, seenAt),
  }
}

// What only the pane draws, read apart so the band, drawn far more often, never waits on it:
// agents' reports, what presses came to, and an unsent message.
async function currentWords($: EngineInterface): Promise<Required<Pick<View, 'reports' | 'notes' | 'draft'>>> {
  const d = await read($, demo)
  if (d.scenario) return { reports: d.view.reports ?? {}, notes: d.view.notes ?? {}, draft: d.view.draft ?? '' }
  return { reports: await read($, reports), notes: await read($, notes), draft: await read($, draft) }
}

// A write to what is on show: the demo's copy while one is on, else the real atom.
async function change<K extends keyof View>($: EngineInterface, key: K, fn: (value: View[K]) => View[K]): Promise<void> {
  if (await demoOn($)) {
    await update($, demo, d => ({ ...d, view: { ...d.view, [key]: fn(d.view[key]) } }))
    return
  }
  switch (key) {
    case 'cards': await update($, cards, typed<View['cards']>(fn)); break
    case 'runs': await update($, runs, typed<View['runs']>(fn)); break
    case 'tasks': await update($, tasks, typed<View['tasks']>(fn)); break
    case 'open': await update($, open, typed<string[]>(fn)); break
    case 'deep': await update($, deep, typed<string[]>(fn)); break
    case 'stateFilter': await update($, stateFilter, typed<string>(fn)); break
    case 'modelFilter': await update($, modelFilter, typed<string>(fn)); break
    case 'sortBy': await update($, sortBy, typed<string>(fn)); break
    case 'confirming': await update($, confirming, typed<string>(fn)); break
    case 'composing': await update($, composing, typed<string>(fn)); break
    case 'seenAt': await update($, seenAt, typed<number>(fn)); break
    case 'reports': await update($, reports, typed<Record<string, string>>(fn)); break
    case 'notes': await update($, notes, typed<Record<string, string>>(fn)); break
    case 'draft': await update($, draft, typed<string>(fn)); break
    default: {
      // A View key with no arm above would be written nowhere on real state, while the demo's
      // copy took it. Assigning it to `never` makes that a type error.
      const unhandled: never = key
      return unhandled
    }
  }
}

// The clock and limits a drawing runs by: a demo's stand still. `now` is the true clock, which
// decides what each thing is (quiet, hidden); `shownAt` is the one times are told by.
async function viewClock($: EngineInterface): Promise<{ now: number; shownAt: number; quietMs: number; hideMs: number }> {
  const d = await read($, demo)
  if (d.scenario) return { now: d.frozenAt, shownAt: d.frozenAt, quietMs: d.quietMs, hideMs: d.hideMs }
  const now = await $.clock.now()
  return { now, shownAt: shownTime(now), quietMs: limits.quietMs, hideMs: limits.hideMs }
}

// ---------- the look fold's choices ----------

// What this thread draws: each picture, the pane's and the prompt's colors, the backdrop's idea,
// labels, copies and colors, every picked hue, the pane's picture rows, and the open button, each by
// `inForce`: the thread's press, else the default made in the look fold, else the option. With them,
// the look the pane draws in and the one the band draws in, and what the pane's picture draws
// (`pictureSet`: its token scale, what a pillar counts and the floor's motion), which the band never
// reads. Sets the pane's look, which the pane's own drawing reads; the band is handed its own and
// never reads that one.
async function drawnLook($: EngineInterface): Promise<InForce & { paneLook: Look; bandLook: Look; pictureSet: PictureSet }> {
  const drawn = inForce(await read($, chosen), heldDefault(), limits)
  const paneLook = paneLookOf(drawn)
  if (look !== paneLook) setLook(paneLook)
  return { ...drawn, paneLook, bandLook: bandLookOf(drawn), pictureSet: { scale: drawn.scale, count: drawn.fresh ? 'fresh' : 'all', motion: drawn.motion } }
}

// Whether skyggn is off in this thread (whatever turned it off: `/skyggn off`, the look fold's turn off
// here): then its row above the prompt and its backdrop are not drawn, and an open pane draws only the way
// back.
async function isOff($: EngineInterface): Promise<boolean> {
  return tidyChosen(await read($, chosen)).off === true
}

// What a new thread starts with: the default made in the look fold, else the options.
function freshLook(): InForce {
  return inForce({}, heldDefault(), limits)
}

// Whether a default made in the look fold stands: it holds a row, not only the open button's state.
function defaultStands(): boolean {
  return Object.keys(heldDefault()).some(key => key !== 'openButton')
}

// Whether the open button stands above the prompt while nothing is at work: the default made in the
// look fold, else the option.
function openButtonInForce(): boolean {
  return freshLook().openButton
}

// `change`'s cast of an update to the type its key holds.
const typed = <T,>(fn: unknown) => fn as (value: T) => T

export { change, currentView, currentWords, defaultStands, demoOn, drawnLook, freshLook, isOff, openButtonInForce, viewClock, writeCards }
