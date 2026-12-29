// The layer that brings the two levels' figures to a resting pointer, over a drawing that shows no labels.
//
// The drawing stands still. Where a hand rests on bare ground beside the words, a calm pocket opens beside it, and both
// percents come up there, each with its mark, the week's over the context's. Round the pocket the drawing gives way where
// its shapes may bend, and only fades out under it where they may not. The figures go when the hand goes on, and by
// themselves some seconds after its last movement: the app takes the pointer away from a hand that rests and from a window
// that lost its focus alike, so nothing here can tell whether anybody still looks. Work shows nothing. While Claude waits
// for the person, in a dark window, a soft light stands on the bare ground at both sides of the prompt box. The two squares
// the drawing holds the figures' colors in lie covered all the time. In a window too narrow for the figures the drawing
// shows labels of its own, and this layer does nothing.
//
// Claude Code 2.1.318 has no types for this module: so each import stands on one line under a ts-ignore, and every
// parameter is typed.
// @ts-ignore
import { abs, buffer, clamp, composer, dot, dt, exp, first, floor, fresh, length, max, min, mix, mod, picture, pointers, pow, scene, shader, shapes, size, smoothstep, sqrt, step, table, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
// @ts-ignore
import type { Buffer, Pixel, Spot } from 'claude-code/shader'

// The Backdrop hook sends these (`valuesOf` in ./index.ts). ctxSaid and weekSaid are the percents to write, 0.5 for one
// under 1; ctxOn and weekOn are 0 while a level is not told; ask is 1 while Claude waits for the person; dwell is how many
// seconds a hand rests before the figures come; gives is how high up the drawing gives way round them, as a share of the
// window's height from its foot: 1 everywhere, 0 nowhere (`givesAt`); fills is what the pocket they stand in is filled
// with: 0 the drawing's emptiest color, 1 the ground it lies on, calmed (`calmed`).
const told = values({ ctxSaid: [0, 100], weekSaid: [0, 100], ctxOn: [0, 1], weekOn: [0, 1], ask: [0, 1], dwell: [0, 3], gives: [0, 1], fills: [0, 1] })

// ---- NUMBERS COPIED FROM THE DRAWING, since a shader takes nothing from another file: what the drawing without labels
// and this layer must agree on. Each names what it copies in ../look/place.ts; scripts/specs/shade.spec.mjs holds them. ----
// place.ts, FIGURES_FROM: the narrowest window, in points, where the figures come. The drawing shows its labels under it.
const WIDE_FROM = 980
// place.ts, SWATCH_WIDE and SWATCH_TALL: the two squares at the top left corner that hold the figures' colors, the
// context's first, in shares of the window.
const SWATCH_ACROSS = 0.00612
const SWATCH_DOWN = 0.0075
// eitr.ts, the box of the pool in draw: this many times as wide as high, and laid to cover the window from its foot, so in
// a wider window its line stands higher than its share of the height.
const POOL_WIDE = 2
// ---- END OF THE COPIED NUMBERS. ----

const isContextTold = (): number => step(0.5, told.ctxOn)
const isWeekTold = (): number => step(0.5, told.weekOn)

// 0 in a window under WIDE_FROM, else 1. A window over 1,428,840 square points is told at that area, so of one that is told
// at nearly so much the width is not known: it is taken for a wide one.
const isWide = (): number => 1 - step(size.x * size.y, 1428000) * (1 - step(WIDE_FROM, size.x))
// --- shared: unit ---
// The points to one of the lengths below: they shrink with a small window, as the labels of a drawing do. LEAST is the
// smallest there is.
const LEAST = 0.75
const unitIn = (across: number, down: number): number => clamp(min(down / 840, across / 1300), LEAST, 1.1)
// --- end shared ---
// The window's own, which the light of a wait goes by. The figures go by `seatUnit`.
const windowUnit = (): number => unitIn(size.x, size.y)

const lumaOf = (color: vec3): number => dot(color, vec3(0.3, 0.6, 0.1))
const lumaAt = (uv: vec2): number => lumaOf(scene.sample(uv).rgb)

// 0 in a dark window, 1 in a light one, read once from three places of the picture, of which two decide.
const mode = buffer({ size: [1, 1], once: true }, () => {
  const votes = step(0.25, lumaAt(vec2(0.5, 0.52))) + step(0.25, lumaAt(vec2(0.3, 0.5))) + step(0.25, lumaAt(vec2(0.7, 0.5)))

  return vec4(step(1.5, votes), 0, 0, 1)
})
const lightWindow = (): number => mode.at(vec2(0, 0)).r

// --- shared: words ---
// The left and right of the words' column in points, and whether they are known. While the app tells no box the last good
// one is kept.
const words: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  if (composer.z - composer.x > 0.001) return vec4(composer.x * size.x, composer.z * size.x, 1, 1)
  return first || fresh ? vec4(0) : words.at(vec2(0, 0))
})
// --- end shared ---

// ---------- while Claude waits ----------

const WAIT_COMES = 1 // seconds the light takes to come, and to go
// How far the light has come, 0 to 1: a clock of its own, so that it stands wholly still once it is there.
const waiting: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  const was = first || fresh ? 0 : waiting.at(vec2(0, 0)).x

  return vec4(clamp(was + (step(0.5, told.ask) * 2 - 1) * (dt / WAIT_COMES), 0, 1), 0, 0, 1)
})
// The light of a wait: a soft cool air at both sides of the prompt box, in a dark window alone: on a light one a light is
// not seen, and a color would be a stain. None in the words' column, none at the window's edge, and none in a narrow
// window, whose labels stand right there. It has no fine part, so it is worked out small and read by both passes that lay
// it down. Its lowest row holds none, so that what they read ends before the window's foot.
const air = buffer({ scale: 0.1, float: 16, filter: 'linear' }, (p: Pixel) => {
  const point = p.point
  const col = words.at(vec2(0, 0))
  const beside = max(col.x - point.x, point.x - col.y)
  // Round, about the box's middle, so that no side of it stands out as an edge.
  const up = (point.y - ((composer.y + composer.w) / 2) * size.y) / (((composer.w - composer.y) / 2) * size.y + 34 * windowUnit())
  const across = beside / (150 * windowUnit())
  const edge = smoothstep(0, 40, min(point.x, size.x - point.x)) * step(1, floor(p.cell.y))
  const strength = smoothstep(0, 1, waiting.at(vec2(0, 0)).x) * smoothstep(10, 90, beside) * exp(-across * across - up * up) * edge * col.z * isWide() * 0.18 * (1 - lightWindow())

  return vec4(vec3(0.62, 0.8, 1) * strength, strength)
})

// ---------- the figures that come to the pointer: what one might turn ----------

// --- shared: times ---
const COMES = 1 // seconds the figures take to come
const GOES = 0.6 // and to go
const PAUSES = 0.6 // seconds they stand, wholly out or wholly gone, before they turn round
const STAYS = 2 // seconds they stay once the hand has gone on
const LONGEST = 8.5 // seconds without a pointer after which they go by themselves; the app takes one away half a second after it stops
const UNSEEN = 0.14 // how far the clock may run before a hand that leaves its rest no longer calls the figures off: so far next to nothing shows
const THIN = 0.85 // how strongly they show at the end of the longest stay
const AT_ONCE = 0.2 // seconds a hand rests at the least: that still tells a rest from a pass
const NEW_FOR = 20 // seconds after a start in which that is wait enough, whatever was picked
const JITTER = 6 // points a hand may tremble and still rest
const LEASH = 30 // points it may move and still keep the figures that are out
const RESEAT = 40 // points it moves before another side of it is asked for
const OFF_EDGE = 8 // points kept between the pocket and the window's edge
// The lengths from here on are times the unit.
const POCKET_WIDE = 60
const POCKET = vec2(POCKET_WIDE, 49) // the calm pocket's half width and half height
// --- end shared ---
const BENDS = 2.3 // how far round the pocket the drawing gives way where it does, in pockets
const REACH = 2.7 // and how far the patch that shows it reaches
// --- shared: room ---
const HALF_WIDE = 41
const HALF = vec2(HALF_WIDE, 29) // the half width and half height kept for the figures themselves; at 100 percent they reach 4 to 5 past it
const AWAY = 80 // from the hand to the pocket's middle, sideways
const ABOVE = 68 // and upward or downward
const KEEP = 26 // bare ground kept between HALF and the words' column, about 21 at 100 percent
const ROOM = POCKET_WIDE + KEEP + HALF_WIDE // the ground they ask for at a side of the words, but for OFF_EDGE

// Whether a side of the words with so many points of bare ground has room for the figures at their smallest.
const hasRoom = (free: number): boolean => free >= ROOM * LEAST + OFF_EDGE
// The unit of the figures and their pocket in a window with so many points of bare ground at a side of the words: the
// window's own, and where the ground is too narrow for that, as small as it asks, down to LEAST.
const unitBeside = (across: number, down: number, free: number): number => max(min(unitIn(across, down), (free - OFF_EDGE) / ROOM), LEAST)
// --- end shared ---

// ---------- read once from the drawing ----------

// --- shared: emptiest ---
// How full a color is, the empty ground being the least: the lighter by night, the darker by day.
const fullOf = (color: vec3): number => lumaOf(color) * (1 - 2 * lightWindow())
// The drawing's emptiest color: the darkest by night, the palest by day. The pocket is filled with it or moved toward
// it. A place counts by the fullest of five spots 40 points about it, so a pale stream on paper is not taken for the
// paper.
const emptiest = buffer({ size: [1, 1], once: true, float: 16, filter: 'nearest' }, () => {
  let best = vec4(0, 0, 0, 9)

  for (let i = 0; i < 24; i++) {
    for (let j = 0; j < 16; j++) {
      const uv = vec2(0.06 + (0.88 * i) / 23, 0.08 + (0.84 * j) / 15)
      let here = vec4(0, 0, 0, -9)

      for (let k = 0; k < 5; k++) {
        const c = scene.sample(vec2(uv + (vec2(k === 1 ? 40 : k === 2 ? -40 : 0, k === 3 ? 40 : k === 4 ? -40 : 0)) / size)).rgb
        const full = fullOf(c)

        if (full > here.w) here = vec4(c, full)
      }
      if (here.w < best.w) best = vec4(here)
    }
  }
  return best
})
// The figures' colors, the context's and the week's, read in the middle of the drawing's two squares.
const dyes = buffer({ size: [2, 1], once: true, float: 16, filter: 'nearest' }, (p: Pixel) => vec4(scene.sample(vec2((p.cell.x + 0.5) * SWATCH_ACROSS, 1 - 0.5 * SWATCH_DOWN)).rgb, 1))
// --- end shared ---

// ---------- the hand ----------

// --- shared: cursor ---
// Cell 0: where it stands (x, y), the seconds it has rested there, and whether it is there at all. Cell 1: the seconds
// since the app told of a pointer.
// The app takes a pointer away that has rested for half a second, and one that leaves the window too. The two are told
// apart by what went before: one that had stood still is taken to rest on, and is counted on, up to the longest stay; one
// that was still on its way is taken to have gone out of the window. After the longest stay only a new pointer starts
// another rest.
const cursor: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const was = first || fresh ? vec4(0) : cursor.at(vec2(0, 0))
  const alone = first || fresh ? 0 : cursor.at(vec2(1, 0)).x
  let at = vec2(0)
  let isThere = false
  let isOver = false
  let isPress = false
  let young = 100000

  for (const q of pointers) {
    if (q.gone < 0.0001 && q.age < young) {
      young = q.age
      at = q.at
      isThere = true
      isOver = q.over > 0.5
      isPress = q.down > 0.5
    }
  }
  if (p.cell.x > 0.5) return vec4(isThere ? 0 : min(alone + dt, 99), 0, 0, 1)
  // Nobody there: it rests on, or it left.
  if (!isThere) return was.w > 0.5 && was.z > 0.35 && alone + dt < LONGEST ? vec4(was.xy, min(was.z + dt, 99), 1) : vec4(was.xy, 0, 0)
  // On a part of the app it asks for nothing.
  if (isOver) return vec4(at, 0, 0)
  const isStill = was.w > 0.5 && length(vec2(at - was.xy)) < JITTER
  // A press waits for nothing.
  if (isPress) return vec4(isStill ? was.xy : at, 99, 1)

  return isStill ? vec4(was.xy, min(was.z + dt, 99), 1) : vec4(at, 0, 1)
})
// How long a rest is long enough. A changed drawing starts this file anew and takes the figures away: for a while after
// that one stir brings them back at once.
const waitFor = (): number => (time < NEW_FOR ? AT_ONCE : max(told.dwell, AT_ONCE))
// --- end shared ---

// ---------- where the figures stand ----------

// --- shared: place ---
// The bare ground at a side of the words, in points. The words stand in the middle of what the panels leave, so it is as
// wide on both sides: the narrower side's width, wherever one panel is open. With a panel on both sides this is too much,
// and nothing tells.
const freeNow = (): number => {
  const col = words.at(vec2(0, 0))

  return min(col.x, size.x - col.y)
}
// The unit for figures that would come now.
const unitNow = (): number => unitBeside(size.x, size.y, freeNow())
/**
 * The pocket's middle for a hand at a place, and whether there is room (z), at one of three sides of the hand: 0 beside it
 * toward the words, 1 over it, 2 under it.
 */
const placeFor = (at: vec2, side: number): vec3 => {
  const u = unitNow()
  const col = words.at(vec2(0, 0))
  const onLeft = at.x < col.x
  const free = freeNow()
  // The whole pocket keeps off the outer edge, and the figures alone off the words. Where the ground is as narrow as the
  // unit allows, one place across is left, and rounding must not turn its two ends round.
  const outer = POCKET.x * u + OFF_EDGE
  const inner = (KEEP + HALF.x) * u
  const low = onLeft ? col.x - free + outer : col.y + inner
  const high = max(onLeft ? col.x - inner : col.y + free - outer, low)
  const foot = HALF.y * u + 20
  const top = size.y - HALF.y * u - 44
  const inward = (onLeft ? AWAY : -AWAY) * u
  const beside = at.x + inward

  if (col.z < 0.5 || (at.x >= col.x && at.x <= col.y) || !hasRoom(free)) return vec3(0)
  // Toward the words: that is the one side whose end is known, and no panel can lie on it.
  if (side < 0.5) return vec3(beside, clamp(at.y, foot, top), step(low, beside) * step(beside, high))
  // Over the hand or under it, a little toward the words and never outward, since a panel may begin at any point.
  const y = at.y + (side < 1.5 ? ABOVE : -ABOVE) * u

  return vec3(clamp(at.x + inward * 0.34, low, high), y, step(foot, y) * step(y, top))
}
// How much of the drawing stands where the pocket would, over the empty ground: the mean of nine places: its middle, four on
// its rim and four at the corners outside it, so a small solid shape that would be pressed together there counts too.
const crowdAt = (middle: vec2): number => {
  const u = unitNow()
  let sum = 0

  for (let i = 0; i < 9; i++) {
    const uv = vec2((middle + vec2(mod(i, 3) - 1, floor(i / 3) - 1) * POCKET * u) / size)

    sum += max(fullOf(scene.sample(uv).rgb) - emptiest.at(vec2(0, 0)).w, 0) / 9
  }
  return sum
}
// The side for a hand at a place: toward the words, unless another side with room is a fifth emptier.
const sideFor = (at: vec2): number => {
  let best = 0
  let least = 99

  for (let i = 0; i < 3; i++) {
    const spot = placeFor(at, i)

    if (spot.z > 0.5) {
      const crowd = crowdAt(spot.xy) * (i === 0 ? 0.8 : 1)

      if (crowd < least - 0.004) {
        least = crowd
        best = i
      }
    }
  }
  return best
}
// --- end shared ---
/**
 * Whether the drawing gives way round a pocket with its middle at a place (1), or only fades out in it (0): it does up to
 * the height told and one pocket over it, so a pocket on the line of eitr's pool still makes it dip. The app's rounding of
 * what is told can turn neither into the other. Beside the window's left or right edge it does not: there is nowhere past
 * the edge to bend to, and a stream that comes in there would be cut in two.
 */
const givesAt = (at: vec2): number =>
  step(0.002, told.gives) * step(at.y, told.gives * max(size.y, size.x / POOL_WIDE) + POCKET.y * unitNow()) * smoothstep(1.5, 1.8, min(at.x, size.x - at.x) / (POCKET.x * unitNow()))
// --- shared: seat ---
// Cell 0: the pocket's middle, whether it has room, and its side of the hand. Cell 1: the hand's place it was laid from
// (x, y), and the one its side was chosen for (z, w). Cell 2: whether the drawing gives way round it, and the unit.
// While anything of the figures shows, all of it stands: figures never slide about or change their size, they go and come
// again. And a side stays while it has room and the hand is near where it was chosen, so a hand that stirs does not make
// them change sides.
const seat: Buffer = buffer({ size: [3, 1], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const isNew = first || fresh

  if (!isNew && show.at(vec2(0, 0)).x > 0) return seat.at(p.cell)
  const hand = cursor.at(vec2(0, 0)).xy
  const was = seat.at(vec2(0, 0))
  const chosen = seat.at(vec2(1, 0)).zw
  const isKept = !isNew && was.z > 0.5 && length(vec2(hand - chosen)) < RESEAT && placeFor(hand, was.w).z > 0.5
  const side = isKept ? was.w : sideFor(hand)

  const spot = placeFor(hand, side)

  if (p.cell.x > 1.5) return vec4(givesAt(spot.xy), unitNow(), 0, 1)
  return p.cell.x < 0.5 ? vec4(spot, side) : vec4(hand, isKept ? chosen : hand)
})
// The unit of the figures that stand there, taken with their place.
const seatUnit = (): number => seat.at(vec2(2, 0)).y
// --- end shared ---

// ---------- how far they are out ----------

// --- shared: show ---
// How far the color a level is written in stands off the drawing's emptiest color, the context's (0) or the week's (1).
const inkOff = (side: number): number => length(vec3(dyes.at(vec2(side, 0)).rgb - emptiest.at(vec2(0, 0)).rgb))
// 1 where the drawing holds a color to write a told level in, else 0. A narrow window's drawing has left its two squares
// out, and one that is tall as well is taken for a wide one: the picture itself is read there, which lies nearer to its
// emptiest color than any color a level is written in, and nothing opens.
const hasInk = (): number => step(0.5, max(isContextTold() * inkOff(0), isWeekTold() * inkOff(1)))
// x: 0 to 1, a plain clock that `opened` and `inked` read. y: the seconds they still stay once the hand has gone on. z: how
// thin they have worn, 0 to 1. w: the seconds until they may turn round.
// Whichever way they go they go wholly, and then stand for a moment before they turn round. Without that the drawing's
// lines would go to and fro as fast as the hand does. Only a hand that leaves its rest in the clock's first moment turns
// them round at once, and nothing stands after it: of a hand that went on so early nothing is left behind.
const show: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  const u = seatUnit()
  const was = first || fresh ? vec4(0) : show.at(vec2(0, 0))
  const hand = cursor.at(vec2(0, 0))
  const alone = cursor.at(vec2(1, 0)).x
  const spot = seat.at(vec2(0, 0))
  const col = words.at(vec2(0, 0))
  const off = vec2(hand.xy - seat.at(vec2(1, 0)).xy)
  const within = vec2(abs(vec2(hand.xy - spot.xy)) - HALF * u)
  const isNear = hand.w > 0.5 && length(off) < LEASH
  const isRested = hand.w > 0.5 && hand.z >= waitFor()
  // A panel that opens moves the words: figures the column would reach go at once.
  const isClear = spot.z > 0.5 && (spot.x + HALF.x * u + 8 < col.x || spot.x - HALF.x * u - 8 > col.y) && isWide() * hasInk() > 0.5
  const isOut = was.x > 0.001
  const isGoing = isOut && was.y <= 0
  // The seat was laid from the place the hand rests at, and `cursor` keeps that place as long as the hand only trembles.
  const hasLeft = hand.w < 0.5 || length(off) >= JITTER
  const isCalledOff = isOut && !isGoing && was.x < UNSEEN && hasLeft
  // Going since it was called off: a going of another kind has set the time they stand before it began.
  const isUnseen = isCalledOff || (isGoing && was.w <= 0)
  const isWanted = isClear && isNear && !isGoing && !isCalledOff && (isOut || (isRested && was.w <= 0))
  // Moved into the figures, or come to rest elsewhere: they do not stay. Nor once the longest stay is over.
  const isSent = !isClear || (was.w <= 0 && (alone >= LONGEST || (hand.w > 0.5 && !isNear && (isRested || max(within.x, within.y) < 0))))
  const stay = isSent || isCalledOff ? 0 : isWanted ? STAYS : max(was.y - dt, 0)
  // They wear thin evenly while no pointer is told of, and are whole again soon after a stir. A picture that changes a
  // little all the time also keeps the app from letting this sleep, and asleep it would count the seconds far too slowly.
  const worn = was.x <= 0 ? 0 : max(alone / LONGEST, was.z - dt / 0.5)

  const left = max(was.w - dt, 0)

  if (isWanted || (isOut && stay > 0)) return vec4(min(was.x + dt / COMES, 1), stay, worn, was.x < 1 ? PAUSES : left)
  return vec4(max(was.x - dt / GOES, 0), 0, max(worn, was.z), isUnseen ? 0 : isOut ? PAUSES : left)
})
/** How far the drawing has given way, 0 to 1. */
const opened = (): number => smoothstep(0, 0.85, show.at(vec2(0, 0)).x)
/** How strongly the figures show: not at all until the pocket stands open, so none is read across what has yet to give way. */
const inked = (): number => {
  const now = show.at(vec2(0, 0))

  return smoothstep(0.45, 1, now.x) * mix(1, THIN, min(now.z, 1))
}
// --- end shared ---

// ---------- what they say ----------

// The percent told of a side, 0 the context's and 1 the week's.
const saidOf = (side: number): number => (side < 0.5 ? told.ctxSaid : told.weekSaid)
// --- shared: said ---
// A told percent as the figure writes it: whole, and 0.5 for one above nothing and under 1. A told number comes rounded to
// a 1,024th of its range, so 1 comes as a little less, and a half too.
const writtenOf = (percent: number): number => (percent > 0.25 && percent < 0.75 ? 0.5 : floor(percent + 0.5))
// How many signs a written percent has before its percent sign.
const signsOf = (written: number): number => (written > 99.5 ? 3 : written > 9.5 || abs(written - 0.5) < 0.1 ? 2 : 1)
// The sign of a written percent at a place, counted from its end: a digit, or 13 for the sign before the 1 of a half.
const signAt = (written: number, place: number): number =>
  abs(written - 0.5) < 0.1 ? (place > 0.5 ? 13 : 1) : mod(floor(written / (place > 1.5 ? 100 : place > 0.5 ? 10 : 1)), 10)

// The number each figure shows (x) and how clearly (y). A level on its way to a new value keeps its old figure until it
// has stood for a fifth of a second; then the old one goes and the new one comes, once, with nothing rolling by.
const said: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const level = saidOf(p.cell.x)
  const next = writtenOf(level)

  if (first || fresh || show.at(vec2(0, 0)).x <= 0) return vec4(next, 1, level, 0)
  const was = said.at(p.cell)
  const calm = abs(level - was.z) < 0.02 ? was.w + dt : 0

  if (abs(next - was.x) < 0.25) return vec4(was.x, min(was.y + dt / 0.4, 1), level, min(calm, 9))
  if (calm < 0.2) return vec4(was.x, was.y, level, calm)
  return was.y > 0 ? vec4(was.x, max(was.y - dt / 0.25, 0), level, calm) : vec4(next, 0, level, calm)
})
// --- end shared ---

// ---------- the ground the pocket is filled with ----------

// The ground at a place in points: the drawing.
const groundAt = (at: vec2): vec3 => vec3(scene.sample(vec2(at / size)).rgb)
// --- shared: calmed ---
// Where the drawing's ground is no one color, the pocket is filled with the ground it lies on, calmed: at each height the
// mean of the ground across the pocket, moved toward the emptiest color by no more than both numbers need to be read. It
// changes with the height alone, so it is worked out at the corners of the patch that shows the pocket, on ROWS rows of
// them, and is even in between. A read for each pixel would cost far more. The row is found by a loop, so that no place
// that is read hangs on the corner's number: Claude Code's estimate charges such a read as the whole picture once more.
const PATCH = 1.25 // how far the calm reaches, in pockets: a little past its soft rim
const ROWS = 11
const NEEDS = 4.75 // how plainly a whole stroke has to stand against the pocket: 4.5 to 1 as drawn, and a little to spare
// The relative luminance of a color, as a contrast is reckoned with it.
const lightOf = (color: vec3): number => {
  const parts = vec3(mix(color / 12.92, pow(vec3((color + 0.055) / 1.055), 2.4), step(0.04045, color)))

  return dot(parts, vec3(0.2126, 0.7152, 0.0722))
}
// How far over or under the pocket's middle a row lies, in pockets.
const heightOf = (row: number): number => PATCH * ((2 * row) / (ROWS - 1) - 1)
const calmed = (row: number): vec3 => {
  const u = seatUnit()
  const middle = seat.at(vec2(0, 0)).xy
  const bare = vec3(emptiest.at(vec2(0, 0)).rgb)
  let ground = vec3(0, 0, 0)

  for (let j = 0; j < ROWS; j++) {
    if (abs(j - row) < 0.5) {
      for (let i = -4; i < 5; i++) {
        const at = vec2(middle + vec2((i / 4) * 0.9, heightOf(j)) * POCKET * u)

        ground = vec3(ground + groundAt(vec2(clamp(at, vec2(2, 2), vec2(size - 2)))) / 9)
      }
    }
  }

  // The light the pocket may have at the most by night, and has to have by day.
  const day = lightWindow()
  const one = lightOf(vec3(dyes.at(vec2(0, 0)).rgb)) + 0.05
  const two = lightOf(vec3(dyes.at(vec2(1, 0)).rgb)) + 0.05
  const bound = mix(min(one, two) / NEEDS, max(one, two) * NEEDS, day) - 0.05
  const isOver = (color: vec3): boolean => (lightOf(color) - bound) * (1 - 2 * day) > 0
  let near = 0
  let far = 1

  for (let i = 0; i < 7; i++) {
    const half = (near + far) / 2

    if (isOver(vec3(mix(ground, bare, half)))) near = half
    else far = half
  }
  // Ground that is emptier than the emptiest color, as the white of a crest by day, is no more than that.
  return vec3(mix(ground, bare, isOver(ground) ? far : step(0, (lightOf(bare) - lightOf(ground)) * (1 - 2 * day))))
}
// --- end shared ---

// ---------- the way aside ----------

// Round the pocket a pixel shows what lies nearer its middle, as water goes round a stone: at a distance r it reads the
// drawing at r - o o / r. So what stood beside is nudged on and pressed together, at the pocket's rim to about a third of
// its size. That suits a band of light or a pool; where the drawing may not bend (`givesAt`) every pixel reads itself, as
// it does with o at 0. What stood in the middle is not laid round the rim: it fades out, on its way or where it stands.
const aside = shapes(
  // The patch is 324 by 265 units, at the largest 0.073 of the 1512 by 945 a cover is counted in. A draw that fills more
  // than its cover is dropped. Its rows of corners are those of the calm, and one at each end.
  { count: 2 * ROWS + 4, cover: 0.076, draw: 'strip', blend: 'over' },
  (corner: number) => {
    const row = floor(corner / 2) - 1
    const high = row < 0 ? -REACH : row > ROWS - 0.5 ? REACH : heightOf(row)
    const turn = vec2(vec2((mod(corner, 2) * 2 - 1) * REACH, high) * POCKET * seatUnit())
    const fill = told.fills > 0.5 ? calmed(clamp(row, 0, ROWS - 1)) : vec3(emptiest.at(vec2(0, 0)).rgb)

    return { at: vec2((vec2(seat.at(vec2(0, 0)).xy + turn) / size) * 2 - 1), a: vec4(turn, opened(), seat.at(vec2(2, 0)).x), b: vec4(seatUnit(), fill), hide: show.at(vec2(0, 0)).x <= 0 }
  },
  (spot: Spot) => {
    const d = spot.a.xy
    const o = spot.a.z
    const r = max(length(vec2(d / (POCKET * spot.b.x))), 0.001)
    const col = words.at(vec2(0, 0))
    // Nothing gives way over the words, nor along the window's edge, at whose top the two squares are: it fades out over
    // the last points before them.
    const beside = max(col.x - spot.point.x, spot.point.x - col.y)
    const rim = min(min(spot.point.x, size.x - spot.point.x), min(spot.point.y, size.y - spot.point.y - 2)) - 4
    const quiet = smoothstep(0, 24, min(beside, rim))
    const from = max(r - spot.a.w * ((o * o) / max(r, 0.02)) * smoothstep(BENDS, 1, r), 0)
    // The pocket is bare wherever a pixel would read from farther off than this. Held to it, the read costs far less by
    // Claude Code's estimate, which charges one of no known length as the whole picture once more.
    const shift = vec2(clamp(vec2(d * ((from / r - 1) * quiet)), vec2(-58, -48), vec2(58, 48)))
    // Never from the picture's outermost 1.5 points, whose pixels may be half clear and would come out dark.
    const drawn = scene.sample(vec2(clamp(vec2(spot.uv + shift / size), 1.5 / size, 1 - 1.5 / size))).rgb
    const calm = smoothstep(1.16 * o + 0.02, 0.74 * o, r)
    const faded = smoothstep(0.6, 0.25, from)
    const bare = max(calm, faded) * smoothstep(0.02, 0.5, o) * quiet
    const light = air.sample(spot.uv)
    const seen = mix(drawn, spot.b.yzw, bare) * (1 - light.w) + light.rgb
    // Past the bend this is the drawing itself, so it may fade out there unseen. It is seen when the drawing changes while
    // the figures are out: the app holds the last frame over the new drawing for a second, and its rim must be soft then.
    // Over the last points before the window's edge, where it moves nothing, the patch is not laid at all: what the picture
    // holds in its outermost pixels may be half clear, and laid down it would come out as a dark line.
    const alpha = smoothstep(REACH, BENDS, r) * step(0, rim)

    return vec4(seen * alpha, alpha)
  },
)

// ---------- the drawing's two squares, covered ----------

// The two squares are there to be read and not to be seen. Over their place, and 3 points more for their soft rim, lies the
// ground the drawing has beside them, at every moment, whether a figure shows or not. A narrow window's drawing has left
// them out.
const covered = (): vec2 => vec2(vec2(2 * SWATCH_ACROSS, SWATCH_DOWN) * size + 3)
// The drawing's color at a place in points from the top left corner. The picture's outermost row and column may be half
// clear: a color there is brought back to its full strength.
const colorAt = (at: vec2): vec3 => {
  const here = scene.sample(vec2(at.x, size.y - at.y) / size)

  return vec3(here.rgb / max(here.a, 0.01))
}
const UNDER = 2 // points under the covered place at which its ground is read
// The emptiest (x) and the fullest (y) of the columns from the covered place to 15 percent across, in points, at that
// height. eitr hangs a drip nearly everywhere there, but none within 2 percent of the last.
const columns = buffer({ size: [1, 1], once: true, float: 32, filter: 'nearest' }, () => {
  const from = covered().x + 3
  let [bare, full] = [vec2(from, 9), vec2(from, -9)]

  for (let i = 0; i < 24; i++) {
    const x = mix(from, 0.15 * size.x, i / 23)
    const here = fullOf(colorAt(vec2(x, covered().y + UNDER)))

    if (here < bare.y) bare = vec2(x, here)
    if (here > full.y) full = vec2(x, here)
  }
  return vec4(bare.x, full.x, 0, 1)
})
// The ground of the covered place, read once, from the drawing under it and beside it. eitr's top edge has a film that
// fades downward, and its drips hang over that film and get narrower, so the ground there is no plain color. Row 0 is the
// drawing right under the place, along it, and how much of it is drip: 0 the emptiest column's color, 1 the fullest's.
// Rows 1 and 2 are those two columns down the height beside it. Row 3 is how much more of row 0 is drip for each point down.
const DRIP_READS = 8
const ground = buffer({ size: [32, 4], once: true, float: 16, filter: 'linear' }, (p: Pixel) => {
  const down = covered().y + UNDER
  const at = columns.at(vec2(0, 0))
  const row = floor(p.cell.y)

  if (row > 0.5 && row < 2.5) return vec4(colorAt(vec2(row < 1.5 ? at.x : at.y, p.uv.x * down)), 1)
  const x = p.uv.x * covered().x
  let [mean, slope, spread] = [0, 0, 0]

  for (let i = 0; i < DRIP_READS; i++) {
    const t = i / (DRIP_READS - 1) - 0.5
    const y = down + (t + 0.5) * covered().y
    const bare = colorAt(vec2(at.x, y))
    const over = vec3(colorAt(vec2(at.y, y)) - bare)
    // Where the two columns are nearly one color there is no drip, and nothing to tell apart.
    const share = clamp(dot(vec3(colorAt(vec2(x, y)) - bare), over) / max(dot(over, over), 0.001), 0, 1)

    mean += share / DRIP_READS
    slope += t * share
    spread += t * t
  }
  const each = slope / spread
  return row < 0.5 ? vec4(colorAt(vec2(x, down)), clamp(mean - 0.5 * each, 0, 1)) : vec4(each / covered().y, 0, 0, 1)
})
const cover = shapes(
  { count: 4, cover: 0.0005, draw: 'strip', blend: 'over' },
  (corner: number) => {
    const to = vec2(mod(corner, 2), floor(corner / 2))
    const at = vec2(to * covered())

    return { at: vec2((vec2(at.x, size.y - at.y) / size) * 2 - 1), a: vec4(to, 0, 0), hide: isWide() < 0.5 }
  },
  (spot: Spot) => {
    const down = covered().y + UNDER
    const y = spot.a.y * covered().y
    const under = ground.sample(vec2(spot.a.x, 0.125))
    const drip = clamp(under.a - ground.sample(vec2(spot.a.x, 0.875)).x * (down - y), 0, 1)
    // The row under the place, and what changes from there up to this height.
    const here = mix(ground.sample(vec2(y / down, 0.375)).rgb, ground.sample(vec2(y / down, 0.625)).rgb, drip)
    const there = mix(ground.sample(vec2(1, 0.375)).rgb, ground.sample(vec2(1, 0.625)).rgb, under.a)

    return vec4(under.rgb + here - there, 1)
  },
)

// ---------- the figures ----------

// --- shared: signs ---
// Signs written as a pen goes, on a field 10 wide and 16 high, 16 points a sign. 32 added to x lifts the pen before that
// point; 99 is no point. 0 to 9, then 10 percent, 11 the context's mark (lines of talk), 12 the week's (a clock), 13 less
// than.
const NONE = [99, 0] as const
const pen = table([
  [37, 16], [7.5, 15.25], [9.25, 13], [10, 9.5], [10, 6.5], [9.25, 3], [7.5, 0.75], [5, 0], [2.5, 0.75], [0.75, 3], [0, 6.5], [0, 9.5], [0.75, 13], [2.5, 15.25], [5, 16], NONE,
  [34, 13], [6, 16], [6, 0], NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
  [32.5, 12.5], [2, 15], [5, 16], [8.5, 15], [9.5, 12], [8.5, 9], [0, 0], [10, 0], NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
  [32.5, 14], [3, 16], [6.5, 16], [9, 14.5], [9, 10.5], [7, 9], [4, 8.5], [7.5, 8], [10, 5.5], [9.5, 2], [6.5, 0], [3, 0], [0, 2], NONE, NONE, NONE,
  [39, 0], [7, 16], [0, 5], [10, 5], NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
  [41, 16], [1.5, 16], [1, 9], [3, 10], [5.5, 10], [8, 9], [9.5, 7], [10, 5], [9.5, 3], [8, 1], [5.5, 0], [3, 0], [0, 2], NONE, NONE, NONE,
  [39.5, 16], [3, 11.5], [0.75, 7.5], [0, 4.75], [0.75, 2.25], [2.5, 0.5], [5, 0], [7.5, 0.5], [9.25, 2.25], [10, 4.75], [9.25, 7.25], [7.5, 9], [5, 9.5], [2.5, 9], [0.75, 7.25], NONE,
  [32, 16], [10, 16], [4, 0], NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
  [37, 8.5], [1.5, 10], [1, 13], [3, 15.5], [7, 15.5], [9, 13], [8.5, 10], [5, 8.5], [1, 7], [0, 4], [2, 1], [5, 0], [8, 1], [10, 4], [9, 7], [5, 8.5],
  [32.5, 0], [7, 4.5], [9.25, 8.5], [10, 11.25], [9.25, 13.75], [7.5, 15.5], [5, 16], [2.5, 15.5], [0.75, 13.75], [0, 11.25], [0.75, 8.75], [2.5, 7], [5, 6.5], [7.5, 7], [9.25, 8.75], NONE,
  [34.5, 13], [0, 10], [2.5, 7], [5, 10], [2.5, 13], [40.5, 6], [6, 3], [8.5, 0], [11, 3], [8.5, 6], [42, 13], [1, 0], NONE, NONE, NONE, NONE,
  [32, 13], [10, 13], [32, 8], [10, 8], [32, 3], [6, 3], NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
  [37, 14], [9, 12], [11, 8], [9, 4], [5, 2], [1, 4], [-1, 8], [1, 12], [5, 14], [37, 11.5], [5, 8], [8, 7], NONE, NONE, NONE, NONE,
  [41, 13], [1, 8], [9, 3], NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
])
const SCALE = 1.35 // units to one of the field: a figure is 21.6 high
const STEP = 17.5 // units from one digit to the next
const PEN = 1.3 // half the stroke's width in units

const figures = shapes(
  // For each level its mark, three places for digits, each 21.5 by 29.6 units, and a percent sign.
  { count: 4, instances: 10, cover: 0.007, draw: 'strip', blend: 'over' },
  (corner: number, sign: number) => {
    const side = floor(sign / 5)
    const slot = mod(sign, 5)
    const mine = said.at(vec2(side, 0))
    const other = said.at(vec2(1 - side, 0)).x
    const on = side < 0.5 ? isContextTold() : isWeekTold()
    const both = isContextTold() * isWeekTold()
    const digits = signsOf(mine.x)
    const widest = max(max(digits, signsOf(other) * both), 2)
    const left = -(22 + widest * STEP + 10) / 2
    const isDigit = slot > 0.5 && slot < 3.5
    const nth = digits - slot
    const glyph = isDigit ? signAt(mine.x, nth) : slot < 0.5 ? 11 + side : 10
    const scale = SCALE * (isDigit ? 1 : slot < 0.5 ? 0.86 : 0.8)
    const x = left + (slot < 0.5 ? 1 : 22 + (isDigit ? slot - 1 : digits) * STEP)
    // The week stands over the context, as in the labels. A lone figure stands in the pocket's middle.
    const y = (side < 0.5 ? -17 : 17) * both - 8 * SCALE + (slot < 0.5 ? 1.5 : 0)
    const turn = vec2(vec2(mod(corner, 2), floor(corner / 2)) * (vec2(10, 16) * scale + 8) - 4)

    return {
      at: vec2((vec2(seat.at(vec2(0, 0)).xy + (vec2(x, y) + turn) * seatUnit()) / size) * 2 - 1),
      a: vec4(turn / scale, glyph, side),
      b: vec4(scale * seatUnit(), inked() * (isDigit ? mine.y : 0.92), seatUnit(), 0),
      hide: on < 0.5 || show.at(vec2(0, 0)).x <= 0 || (isDigit && nth < -0.5),
    }
  },
  (spot: Spot) => {
    const base = 16 * floor(spot.a.z + 0.5)
    let from = vec2(0)
    let near = 1000

    for (let i = 0; i < 16; i++) {
      const to = pen.at(base + i)

      if (to.x < 20) {
        const way = vec2(to - from)
        const off = vec2(spot.a.xy - from)
        const past = vec2(off - way * clamp(dot(off, way) / max(dot(way, way), 0.01), 0, 1))

        near = min(near, dot(past, past))
        from = to
      } else from = vec2(to - vec2(32, 0))
    }
    // The percent sign and the marks are small, so their strokes are thinner, or their rings fill up.
    const wide = PEN * spot.b.z * (spot.a.z < 9.5 || spot.a.z > 12.5 ? 1 : spot.a.z < 10.5 ? 0.62 : 0.8)
    // A panel that opens moves the words at once: from that frame on nothing of a figure lies over them while it goes.
    const col = words.at(vec2(0, 0))
    const clear = smoothstep(0, 12, max(col.x - spot.point.x, spot.point.x - col.y))
    const alpha = smoothstep(wide + 0.75, wide - 0.75, sqrt(near) * spot.b.x) * spot.b.y * clear

    return vec4(dyes.at(vec2(floor(spot.a.w + 0.5), 0)).rgb * alpha, alpha)
  },
)
// --- end shared ---

// The whole picture is the light of a wait, and nothing else.
const view = picture((p: Pixel) => air.sample(p.uv))

export default shader({ fps: 30, passes: [mode, words, waiting, air, emptiest, dyes, columns, ground, cursor, seat, show, said, view, aside, cover, figures] })
