// What has gathered in a thread, for a layer that shows it: for how long the thread has been open and how many turns of
// the main loop have ended in it, counted in this module's memory. The poller (register.tsx) brings the clock and keeps
// the count in the atom `gathered`; the Backdrop hook tells the larger of the two. A /clear empties the atom and leaves
// this memory, and a reload leaves the atom and starts this memory anew, so each brings the other back. Pure but for the
// count itself: no clock and no call to the engine.
import type { Gathered } from '../types'

// A step of the hours is a quarter of an hour, a step of the turns three turns, and each has 31 steps at the most.
const MINUTES_A_STEP = 15
const TURNS_A_STEP = 3
const MOST_STEPS = 31
const MINUTE_MS = 60 * 1000

let openMs = 0
let turns = 0
let lastAt: number | undefined

/** The clock at a tick: the time since the last one counts, but for a gap over a minute, in which the machine slept. */
function tick(now: number): void {
  const gap = lastAt === undefined ? 0 : now - lastAt
  if (gap > 0 && gap <= MINUTE_MS) openMs += gap
  lastAt = now
}

/** A turn of the main loop has ended. */
function turnEnded(): void {
  turns += 1
}

/** The count so far, in whole minutes. */
const counted = (): Gathered => ({ minutes: Math.floor(openMs / MINUTE_MS), turns })

/** Goes on from what an earlier load kept, wherever that is more than what was counted here. */
function startFrom(kept: Gathered): void {
  openMs = Math.max(openMs, kept.minutes * MINUTE_MS)
  turns = Math.max(turns, kept.turns)
}

/** The larger of two counts, part by part: the minutes of the one may go with the turns of the other. */
const larger = (a: Gathered, b: Gathered): Gathered => ({ minutes: Math.max(a.minutes, b.minutes), turns: Math.max(a.turns, b.turns) })

const quarters = ({ minutes }: Gathered): number => Math.floor(minutes / MINUTES_A_STEP)

/** Whether a count has gone on from the one that is kept by enough to be written: a turn, or a quarter of an hour. */
const isFurther = (kept: Gathered, now: Gathered): boolean => now.turns > kept.turns || quarters(now) > quarters(kept)

/** A count as a layer is told it, one whole number from 0 to 1023: 32 times the steps of the hours, and the steps of the turns. */
const packedOf = (count: Gathered): number => 32 * Math.min(MOST_STEPS, quarters(count)) + Math.min(MOST_STEPS, Math.floor(count.turns / TURNS_A_STEP))

export { counted, isFurther, larger, packedOf, startFrom, tick, turnEnded }
