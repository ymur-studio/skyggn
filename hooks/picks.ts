// The look fold's presses kept for each thread past the app's end, and the default made in the fold
// for new threads, both in the store. The presses: one list under one key, by the thread's id, newest
// last, 200 threads at most; read at a start only where the thread holds no press of its own, and
// read and written at each press and whenever skyggn is turned off or on in the thread, so a press in
// one thread leaves every other thread's entry. While the thread is off, its entry is written again
// under a new id when the session's moves (a /clear), so a resume of either stays off. When the state
// is reset under this load (a /clear, a /branch or a resume in the same process), the thread's picks
// are loaded again by the poller, so the reset loses neither off nor a pick. The
// default: one record under a key of its own, read at every start and every reload that loads the mod again, and written by
// make default, forget default and the open button row, each reading the record again just before,
// so a key another thread or a later version wrote is kept. Two threads writing in the same instant
// can lose one of the two writes: the store's write that checks what it holds is not in Claude Code
// 2.1.318, so it is not used. The one file that calls the store.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { Chosen } from '../types'
import { tidyChosen, tidyDefault } from './palette'
import type { DefaultLook } from './palette'
import { askId } from './records'

const chosen = atom({ plugin: 'skyggn', key: 'chosen' } as const, {} as Chosen)
const loadedAt = atom({ plugin: 'skyggn', key: 'loadedAt' } as const, 0)

// The one key, a fixed text, and how many threads it keeps.
const PICKS = 'look-picks-1'
const PICKS_KEPT = 200
// The longest thread id kept. A thread's id is a UUID of 36 characters; this leaves room for a longer
// form a later build might give, while an id no build gives (a hand-edited store's) is dropped.
const ID_KEPT = 128
// The default's key. A later version that changes what a key of it means writes a key of its own.
const LOOK_DEFAULT = 'look-default-1'

// How many keepings this load has begun: a start's read that answers after one began loads nothing over
// what it kept. And the id this thread's entry was last read or written under in this load.
let keeps = 0
let keptUnder = ''
// The keepings' read and write of the list, one after another in the order each read the thread's picks: settled
// once the last keeping to take its place, and every keeping before it, is done with the list: its write taken, refused
// or given up at its bound, or none made.
let listed: Promise<void> = Promise.resolve()
// Whether this thread's picks, as this load last read or kept them, hold off: the follow of a moved id
// asks nothing while they do not. In the module's memory, so the poller reads no state for it.
let isOffKept = false
// The keeping at a move of the id under way, while one is: a turn waits for it before it asks for the picks
// itself (acts.ts).
let following: Promise<Chosen | undefined> | undefined
// This thread's picks as this load last read or kept them, in the module's memory, which a reset of the
// state leaves: what a /clear or a /branch gives back to the thread under its new id.
let thread: Chosen = {}
// Whether the state was reset under this load and the thread's picks wait to be loaded again: no keeping
// writes meanwhile, since what the state holds then is not the thread's. And how many turns off or on had gone
// on when it was first owed: a turn since then is one the reset's load keeps.
let isResetOwed = false
let owedTurns = 0
// The picks lent to the state at a reset, while it stays owed: the thread's own as this load last held them,
// put into the state at once, so off and the presses hold while the reset's read is out, refused or never
// answers; what differs from them when a read answers was pressed since.
let lent: Chosen | undefined
// How many turns off or on went on in this load: a reset's load that answers after one went on without it (its
// wait's bound ran out, acts.ts) leaves the off that turn left.
let turns = 0
function noteTurn(): void {
  turns += 1
}
// How many turns off or on went into the module's memory as each was typed (`turnTyped`), and how many of them the
// last lend or reset's load that took the thread's picks from that memory into the state took (none once a reset's
// load took a stored entry instead): a turn so taken finds its own off or on in the state before it reads it.
let typed = 0
let carried = 0
// A turn off or on, its place among them and whether the thread was off as this load held it just before.
type Typed = { at: number; wasOff: boolean }
// A turn off or on is the thread's from the moment it is typed: put into the module's memory before anything is
// awaited, so a reset at any point lends it (`lend`).
function turnTyped(on: boolean): Typed {
  const wasOff = thread.off === true
  if (on) {
    const { off: _, ...rest } = thread
    thread = rest
  } else thread = { ...thread, off: true }
  isOffKept = !on
  typed += 1
  return { at: typed, wasOff }
}
// Whether a lend or a reset's load took a turn's own off or on into the state since it was typed, and how many turns
// the last one took.
function isCarried(turn: Typed): boolean {
  return carried >= turn.at
}
function carriedTurns(): number {
  return carried
}
// How many resets of the state this load has seen, each counted as it is first owed; for each reset an id ask still out
// was asked just before, the thread's picks as this load held them as it was first owed, what a turn's or a press's
// keeping writes under the id it asked before that reset; and for each reset any id ask still out was asked before, the
// id its load loaded under, the ids that keeping writes nothing under (`keptAtReset`).
let resets = 0
const heldAt = new Map<number, Chosen>()
const loadedUnder = new Map<number, string>()
// How many id asks are out, by how many resets this load had seen as each was asked: one is out from its ask until its
// keeping is done, and an entry above is dropped once no ask out can still read it (`letGo`).
const asksOut = new Map<number, number>()
// The session's id for a turn's entry, asked before the turn writes its off or on, with how many resets this load had
// seen as it was asked, one owed then among them: a reset counted after it is one the id was asked before. Given up at
// its bound, '' then. Throws nothing.
type TurnId = { id: string; resets: number }
async function askTurnId($: EngineInterface): Promise<TurnId> {
  const at = resets
  asksOut.set(at, (asksOut.get(at) ?? 0) + 1)
  try {
    return { id: await inTime($, askId($)), resets: at }
  } catch {
    return { id: '', resets: at }
  }
}
// An id ask's keeping done: once no ask out was asked with as many resets seen, the picks held at the reset after them
// are dropped, and so is each id loaded under at a reset no ask still out was asked before, so they stay few in a load.
function letGo(asked: TurnId): void {
  const left = (asksOut.get(asked.resets) ?? 1) - 1
  if (left > 0) {
    asksOut.set(asked.resets, left)
    return
  }
  asksOut.delete(asked.resets)
  heldAt.delete(asked.resets + 1)
  const oldest = Math.min(...asksOut.keys())
  for (const at of [...loadedUnder.keys()]) if (at <= oldest) loadedUnder.delete(at)
}
// A press in the look fold is the thread's from the moment it is made, as a turn is: what it changed in the state goes
// into the module's memory before its keeping awaits anything, so a reset at any point lends it, and the id its entry
// goes under is asked at once (`askTurnId`), so it is kept under the conversation it was made in (`keptAtReset`).
function pressMade($: EngineInterface, was: Chosen, now: Chosen): Promise<TurnId> {
  thread = { ...thread, ...pressedSince(was, now, false) }
  return askTurnId($)
}
// This load's time, once its start has written it (register.tsx): `loadedAt` below it is a reset.
let loadTime = 0
function noteLoad(at: number): void {
  loadTime = at
}
// Whether the state was reset under this load and its picks are owed: one seen here, before the poller's
// next tick sees it, is owed from then on, and the picks lent at once.
async function resetSeen($: EngineInterface): Promise<boolean> {
  if (!isResetOwed && loadTime > 0 && (await read($, loadedAt)) < loadTime) await owePicks($)
  return isResetOwed
}

// How long each ask of the store or of the session's id is waited for, a theme's set or clear (backdrop.tsx), and a
// turn off or on waits for the picks (acts.ts).
const PICKS_WAIT_MS = 3000
// Every ask of the store or of the session's id in this file, given up at the bound on the clock: one with no
// answer by PICKS_WAIT_MS throws, as a refused one does, so no call that never answers holds a keeping, the
// follow of a moved id, a reset or a turn; after a reset, the reset stays owed and a later tick asks again. Its
// answer, should it come later, is not read here, though a write given up on may still be taken by the store. The
// theme's waits (backdrop.tsx) and /skyggn-grafana's id ask (register.tsx) go through it too. A refusal goes through as
// it came; the give-up is a `NoAnswer`, so a caller can catch it alone (`givenUp`).
function inTime<T>($: EngineInterface, asking: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const bound = $.clock.every(PICKS_WAIT_MS, () => {
      bound.cancel()
      reject(new NoAnswer('no answer in time'))
    })
    asking.then(
      value => {
        bound.cancel()
        resolve(value)
      },
      error => {
        bound.cancel()
        reject(error)
      },
    )
  })
}
// A bound's own give-up, told apart from a refusal by the engine.
class NoAnswer extends Error {}
// A catch for a bounded ask: its give-up gives nothing, and a refusal is thrown on as it came.
function givenUp(error: unknown): undefined {
  if (error instanceof NoAnswer) return undefined
  throw error
}

// The default as this load read it, or as its own last write left it: what a new thread starts with.
let held: DefaultLook = {}
function heldDefault(): DefaultLook {
  return held
}

// The default held from now on. It is no atom, so when it changes the pane and the band are asked to
// draw again: a start's read can answer after they first drew, and a press here changes what they show.
function hold($: EngineInterface, value: DefaultLook): void {
  const isChanged = JSON.stringify(value) !== JSON.stringify(held)
  held = value
  if (isChanged) $.ui.invalidate('ui.render')
}

// The list as this version reads it: an entry not of its shape goes (an id that is not text, is
// empty or is over 128 characters among them), each entry's picks are read tidy, and anything not a
// list is none. The newest 200 at most.
export function tidyPicks(held: unknown): [string, Chosen][] {
  if (!Array.isArray(held)) return []
  return held.flatMap((entry: unknown): [string, Chosen][] => (Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string' && entry[0] !== '' && entry[0].length <= ID_KEPT ? [[entry[0], tidyChosen(entry[1])]] : [])).slice(-PICKS_KEPT)
}

// Every other thread's entry as it is stored, only its shape checked, so a key a later version keeps
// is not dropped by a press here: an id of 1 to 128 characters and an object. The newest 200 at most.
function othersOf(held: unknown, id: string): unknown[] {
  if (!Array.isArray(held)) return []
  return held.filter((entry: unknown) => Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string' && entry[0] !== '' && entry[0].length <= ID_KEPT && entry[0] !== id && !!entry[1] && typeof entry[1] === 'object' && !Array.isArray(entry[1]))
}

// At every start, and every reload that loads the mod again: the default, before the backdrop is put back. A store that throws, or
// holds anything not of its shape, leaves no default.
async function loadDefault($: EngineInterface): Promise<void> {
  let value: DefaultLook = {}
  try {
    value = tidyDefault(await inTime($, $.store.get(LOOK_DEFAULT)))
  } catch {
    // The options stand.
  }
  hold($, value)
}

// At a start: the default first, then this thread's kept presses, where it holds none of its own (a
// reload keeps the ones it holds, so it reads no list). The id is asked only when the store holds a
// list. A press writes one entry for its thread, last; should the list hold two, the last is the
// newest and is read. Each ask is given up at its bound (`inTime`). A press or a turn kept while the read was
// out wins: an off typed once the start's wait ran out (acts.ts) is not undone by a read that answers after it.
async function loadPicks($: EngineInterface): Promise<void> {
  await loadDefault($)
  const own = tidyChosen(await read($, chosen))
  if (Object.keys(own).length > 0) {
    isOffKept = own.off === true
    thread = own
    return
  }
  const before = keeps
  const list = tidyPicks(await inTime($, $.store.get(PICKS)))
  if (list.length === 0) return
  const id = await inTime($, askId($))
  const kept = list.filter(([at]) => at === id).pop()?.[1]
  if (keeps !== before) return
  keptUnder = id
  if (!id || !kept || Object.keys(kept).length === 0) return
  isOffKept = kept.off === true
  thread = kept
  await update($, chosen, () => kept)
}

// At a press, at a turn off or on, and while off at a move of the id: the list read again, this thread's
// entry, under the id asked as the keeping began (a turn's or a press's, as it asked it at once, `askTurnId`), put last
// with what the thread holds then, every other entry left as it is stored. Nothing while a reset's picks are owed, nor
// where a reset landed while the id or the state was asked, nor since a turn's or a press's id was asked (`pickUp`
// keeps them, with any press made meanwhile); a turn's or a press's entry then still goes under the id it asked before
// that reset, with the thread's picks as this load held them then, unless that id is one Claude Code answered as the
// session was after a move (`keptAtReset`), never the state as read after it.
// Keepings read and write the list one after another (`listed`), each once every earlier one's write is taken, refused
// or given up, so every keeping not refused or given up writes its own id's entry over the list as the earlier ones
// left it. A write given up at its bound that the store takes later, once another was taken while it was out, may land
// over that one: the thread's entry is kept again then (`listWrite`). Each ask is given up at its bound (`inTime`), as
// a refused one is, which lets the next keeping go.
// Throws nothing.
async function keepPicks($: EngineInterface, turn?: Promise<TurnId>): Promise<void> {
  keeps += 1
  const resetsAt = resets
  try {
    if (await resetSeen($)) return await keptAtReset($, turn)
    const asked = turn ? await turn : undefined
    // A reset since its id was asked, loaded again before this began: what the state holds now is another
    // conversation's.
    if (asked && asked.resets < resets) return await keptAtReset($, turn)
    const id = asked ? asked.id : await inTime($, askId($))
    if (!id) return
    const mine = tidyChosen(await read($, chosen))
    // Its place among the keepings, taken with the picks it read, so a later place holds newer picks.
    const place = queued()
    try {
      // A reset that landed while the id or the state was asked: what the state held is not the thread's.
      if ((await resetSeen($)) || resets !== resetsAt) return await keptAtReset($, turn, place)
      isOffKept = mine.off === true
      thread = mine
      // Only once the store has taken it, so a write that failed at a moved id is tried again at the next tick.
      await listWrite($, place, id, mine, () => {
        keptUnder = id
      })
    } finally {
      place.done()
    }
  } catch {
    // The press stands for this session; only its keeping failed.
  } finally {
    if (turn) void turn.then(letGo)
  }
}

// A keeping that sees a reset owed, or one that landed while it asked: while the state holds the thread's lent picks,
// what it holds is the thread's, with each press since; and a turn's or a press's entry, where it asked its id before
// that reset was first owed, written under that id with the thread's picks as this load held them at the first reset
// after the ask, the turn's off or on or the press among them (`turnTyped`, `pressMade`). Nothing where the id is one a
// reset after the ask loaded under, or the session's id asked again now: Claude Code answered that ask as the session
// was after a move, so it is not the conversation the turn or the press was made in. Throws where an ask or the write
// does.
async function keptAtReset($: EngineInterface, turn?: Promise<TurnId>, place?: Place): Promise<void> {
  if (lent) thread = tidyChosen(await read($, chosen))
  const asked = turn ? await turn : undefined
  if (!asked || !asked.id || resets <= asked.resets) return
  const held = heldAt.get(asked.resets + 1)
  if (!held || [...loadedUnder].some(([at, under]) => at > asked.resets && under === asked.id)) return
  if ((await inTime($, askId($))) === asked.id) return
  const at = place ?? queued()
  try {
    await listWrite($, at, asked.id, held)
  } finally {
    at.done()
  }
}

// A keeping's place among the keepings (`listed`): settled once every earlier one is done with the list. `done` lets
// the next go once every earlier one is done too, so a keeping that writes nothing, as at a reset, frees no place early.
type Place = { earlier: Promise<void>; done: () => void }
function queued(): Place {
  const earlier = listed
  let done = () => {}
  const mine = new Promise<void>(resolve => {
    done = resolve
  })
  listed = earlier.then(() => mine)
  return { earlier, done }
}

// An entry under an id, once every earlier keeping is done with the list: the list read again and the entry put last,
// every other entry left as it is stored. A write given up at its bound that the store takes later, once another
// write of the list was taken while it was out, may land over that one: the thread's entry is kept again then, as a
// fresh keeping on the chain (`lateWrite`); once taken with nothing taken meanwhile, `taken` runs. Throws where an ask
// throws or is given up.
async function listWrite($: EngineInterface, place: Place, id: string, picks: Chosen, taken?: () => void): Promise<void> {
  await place.earlier
  const others = othersOf(await inTime($, $.store.get(PICKS)), id)
  outUnder.set(id, (outUnder.get(id) ?? 0) + 1)
  let isSettled = false
  const settled = () => {
    if (isSettled) return
    isSettled = true
    lapse?.cancel()
    const left = (outUnder.get(id) ?? 1) - 1
    if (left > 0) outUnder.set(id, left)
    else outUnder.delete(id)
  }
  // A write the store never answers is out no longer once its own bound has passed; the next write under its id is
  // then out until the store answers it, so while the store answers none the follow writes once more at most.
  const lapsed = () => {
    lapsedUnder.add(id)
    settled()
  }
  const answered = () => {
    lapsedUnder.delete(id)
    settled()
  }
  const lapse = lapsedUnder.has(id) ? undefined : $.clock.every(OUT_LAPSE_MS, lapsed)
  await lateWrite($, PICKS, $.store.set(PICKS, [...others, [id, picks]].slice(-PICKS_KEPT)).finally(answered), () => keepPicks($), taken)
}

// How many writes of each key the store has taken in this load, on time or late.
const takenOf = new Map<string, number>()
// The ids a write of the list is out under, asked and neither taken nor refused, each with how many: the follow of a
// moved id asks no keeping under one of them, since what the store does with that write is not known yet. A write is
// out for OUT_LAPSE_MS at most, well past a store a few seconds slow, so one the store never answers holds the follow
// under its id no longer.
const outUnder = new Map<string, number>()
const OUT_LAPSE_MS = 3 * PICKS_WAIT_MS
// The ids whose write of the list lapsed while still out: the next write under one is out until the store answers it.
const lapsedUnder = new Set<string>()
// A write of a key in the store, waited for at most its bound (`inTime`). One given up that the store takes later is
// late: where another write of the same key was taken while it was out, it may have landed over that one, and `again`
// writes the key once more as it stands. One taken in time, or late with nothing taken meanwhile, is final: `taken`
// runs then. Throws where the write is refused or given up.
async function lateWrite($: EngineInterface, key: string, writing: Promise<unknown>, again: () => Promise<void>, taken?: () => void): Promise<void> {
  const before = takenOf.get(key) ?? 0
  let isGivenUp = false
  try {
    await inTime($, writing.then(() => {
      const now = (takenOf.get(key) ?? 0) + 1
      takenOf.set(key, now)
      if (isGivenUp && now !== before + 1) return again()
      taken?.()
      return undefined
    }))
  } catch (error) {
    isGivenUp = true
    throw error
  }
}

// At a reset of the state under this load, from the poller's tick that sees it, or from a keeping or a turn that
// sees it first: the thread's picks are owed back to it, the turns counted from when it was first owed, and the
// picks lent to the state at once (`lend`), again at each reset the poller sees, since each empties the state.
async function owePicks($: EngineInterface): Promise<void> {
  if (!isResetOwed) {
    owedTurns = turns
    resets += 1
    if (asksOut.has(resets - 1)) heldAt.set(resets, thread)
  }
  isResetOwed = true
  await lend($)
}

// From the poller at each tick, and only while the thread is off or a reset's picks are owed: after a reset,
// the picks loaded again (`pickUp`), which it gives back; else the session's id asked, and where it has moved
// since the thread's entry was last read or written (a /clear goes on under a new id, with no start), the
// entry written under the new one, so a resume of the conversation the /clear began stays off. One at a
// time, and never awaited by the poller, so a store that does not answer holds no sweep. Throws nothing.
async function keepAtMove($: EngineInterface): Promise<Chosen | undefined> {
  if ((!isOffKept && !isResetOwed) || following) return undefined
  const run = followMove($)
  following = run
  try {
    return await run
  } finally {
    following = undefined
  }
}
async function followMove($: EngineInterface): Promise<Chosen | undefined> {
  try {
    if (isResetOwed) return await pickUp($)
    const id = await inTime($, askId($))
    if (id && id !== keptUnder && !outUnder.has(id)) await keepPicks($)
  } catch {
    // Tried again at the next tick.
  }
  return undefined
}

// The keeping at a move under way, settled once it is done; settled at once while none is.
function followed(): Promise<void> {
  return following ? following.then(() => undefined) : Promise.resolve()
}

// After a reset of the state (every value unwritten, and no start: at a /clear and a /branch, seen on 2.1.318 and
// 2.1.335; at a resume in the same process, by Claude Code's docs): the session's id asked, then the list; an id the list holds an entry
// for (a resume) loads that conversation's own, and any other (the new id a /clear or a /branch gives) takes
// this thread's picks as this load last held them, written under it where they hold any. A press made since
// the reset, and the off or on of a turn made since, stand over them. Gives what the thread holds now. The
// thread's picks were lent to the state where the reset was first seen (`owePicks`), before this asks anything. An
// ask that throws, or has no answer by its bound (`inTime`), leaves the reset owed and the lent picks in the
// state, for a later tick to ask again. Written under the id unless they are what the store holds there.
async function pickUp($: EngineInterface): Promise<Chosen> {
  const id = await inTime($, askId($))
  const own = tidyPicks(await inTime($, $.store.get(PICKS))).filter(([at]) => at === id).pop()?.[1]
  // This load's time written again, so the reset is seen once.
  await update($, loadedAt, () => loadTime)
  if ([...asksOut.keys()].some(at => at < resets)) loadedUnder.set(resets, id)
  isResetOwed = false
  // The turns gone on as the state is asked: one made while the read is out, or before the write, is told from them.
  const turnsAsked = turns
  const now = tidyChosen(await read($, chosen))
  // A turn since the reset is judged after that read, so one that went on while it was out counts.
  const isTurned = turns !== owedTurns
  const since = lent ? pressedSince(lent, now, isTurned) : now
  lent = undefined
  const loaded = { ...(own ?? thread), ...since }
  // The turns the thread's picks carry into the state, where they are what it loads.
  const typedAt = own ? 0 : typed
  if (isTurned && since.off !== true) delete loaded.off
  // Merged into the state as it stands when it is written: a press made since the read was asked stands over the
  // loaded picks, and a turn made since leaves its off or on.
  let picks: Chosen = loaded
  await update($, chosen, held => {
    const atWrite = tidyChosen(held)
    picks = { ...loaded, ...pressedSince(now, atWrite, false) }
    if (turns !== turnsAsked && atWrite.off === true) picks.off = true
    else if (turns !== turnsAsked) delete picks.off
    return picks
  })
  carried = typedAt
  thread = picks
  isOffKept = picks.off === true
  if (own && Object.keys(since).length === 0 && !isTurned && JSON.stringify(picks) === JSON.stringify(loaded)) keptUnder = id
  else if (own || Object.keys(picks).length > 0) await keepPicks($)
  return picks
}

// At a reset: this thread's picks, as this load last held them, put into the state at once, with what it holds
// since the reset over them. The thread's picks as this load held them before a reset's first lend are what a
// later answer reads presses against.
// Throws nothing.
async function lend($: EngineInterface): Promise<void> {
  try {
    const since = tidyChosen(await read($, chosen))
    const picks = { ...thread, ...since }
    const typedAt = typed
    if (JSON.stringify(picks) !== JSON.stringify(since)) await update($, chosen, () => picks)
    carried = typedAt
    if (!lent) lent = thread
    thread = picks
    isOffKept = picks.off === true
  } catch {
    // Nothing lent: the reset's load takes what the state holds then as pressed since.
  }
}

// What the state holds that differs from the picks lent to it, and its off where a turn went on since.
function pressedSince(lent: Chosen, now: Chosen, isTurned: boolean): Chosen {
  const since = Object.fromEntries(Object.entries(now).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify((lent as Record<string, unknown>)[key]))) as Chosen
  if (isTurned && now.off === true) since.off = true
  return since
}

// How many writes of the default this load has asked, and the newest asked of those the store has taken, with its
// record: the default as it stands, which a late write of an older one is followed by (`lateWrite`).
let defaults = 0
let standing: { at: number; record: Record<string, unknown> | null } | undefined

// A write of the default: the record read again as it stands (an object that is not a list, else
// none), `change` gives the record to write or null, and once the store has taken it, `after` gives
// what this load holds as the default from then on. A get or a set that throws, or has no answer by its bound
// (`inTime`), changes nothing, and the row stays as it was; one the store takes later, after a newer one, is followed
// by the default as it stands. Throws nothing.
async function keepDefault($: EngineInterface, change: (asRead: Record<string, unknown>) => Record<string, unknown> | null, after: (written: Record<string, unknown> | null) => DefaultLook): Promise<void> {
  let written: Record<string, unknown> | null
  try {
    const asRead: unknown = await inTime($, $.store.get(LOOK_DEFAULT))
    written = change(asRead && typeof asRead === 'object' && !Array.isArray(asRead) ? (asRead as Record<string, unknown>) : {})
    defaults += 1
    const at = defaults
    const record = written
    await lateWrite($, LOOK_DEFAULT, $.store.set(LOOK_DEFAULT, record).then(() => (standing = !standing || standing.at < at ? { at, record } : standing)), () => keepDefault($, () => standing?.record ?? null, heldDefault))
  } catch {
    return
  }
  hold($, after(written))
}

export { askTurnId, carriedTurns, followed, givenUp, heldDefault, inTime, isCarried, keepAtMove, keepDefault, keepPicks, loadPicks, noteLoad, noteTurn, owePicks, PICKS_WAIT_MS, pressMade, resetSeen, turnTyped }
export type { TurnId, Typed }
