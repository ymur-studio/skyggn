// The layer of frost at the pointer: the fire burns and a mist drifts over the ice while there is work, as in the layer
// of frost itself (./frost.ts), and both percents come up beside a hand that rests, as the plain figures do
// (./figures.ts).
//
// The Svg under this file is frost's drawing without labels, at rest. Over the fire the layer lays soft licks, a rolling
// glow and a few embers; off the ice drifts a mist, and its rime gleams in slow waves; where a hand has been the rime is
// melted and the flames are drawn up. Where a hand rests on bare ground beside the words, a calm pocket opens beside it in
// the picture's empty color, over all that moves, and the two percents stand in it. They go when the hand goes on, and by
// themselves some seconds after its last movement. The pocket leaves no warmth behind, so it is gone with them. While
// Claude waits for the person, the flames stand tall and still and the whole rime is lit, by day too. With no work, no
// wait and no pointer nothing moves and the picture rests. The two squares the drawing holds the figures' colors in lie
// covered all the time. In a window too narrow for the figures the drawing shows labels of its own, and this layer does
// nothing.
//
// What this file and one of the two others hold alike stands between marks, as one text in both.
//
// Claude Code 2.1.318 has no types for this module: so each import stands on one line under a ts-ignore, and every
// parameter is typed.
// @ts-ignore
import { abs, buffer, clamp, composer, dot, dt, exp, first, floor, fract, fresh, int, length, max, min, mix, mod, picture, pointers, px, scene, shader, shapes, sin, size, smoothstep, sqrt, step, table, time, unsigned, values, vec2, vec3, vec4 } from 'claude-code/shader'
// @ts-ignore
import type { Buffer, Pixel, Spot } from 'claude-code/shader'

// The Backdrop hook sends these (`valuesOf` in ./index.ts). busy is how much is going on in the session; context and week
// are the shares the drawing draws (`levels` in ../look/frost.ts, at the stepped levels the drawing without labels stands
// at), 0 for one not told; ctxTold and weekTold are the percents to write, 0.5 for one under 1, and -100 for one not told;
// ask is 1 while Claude waits for the person; dwell is how many seconds a hand rests before the figures come.
const told = values({ busy: [0, 1], context: [0, 1], week: [0, 1], ctxTold: [-100, 100], weekTold: [-100, 100], ask: [0, 1], dwell: [0, 3] })
const isContextTold = (): number => step(-0.5, told.ctxTold)
const isWeekTold = (): number => step(-0.5, told.weekTold)
// The percent told of a side, 0 the context's and 1 the week's.
const saidOf = (side: number): number => (side < 0.5 ? told.ctxTold : told.weekTold)

// From 0 to 1 in a straight line: a smoothstep at a third of its price.
const line = (from: number, to: number, x: number): number => clamp((x - from) * (1 / (to - from)), 0, 1)

// --- shared: unit ---
// The points to one of the lengths below: they shrink with a small window, as the labels of a drawing do. LEAST is the
// smallest there is.
const LEAST = 0.75
const unitIn = (across: number, down: number): number => clamp(min(down / 840, across / 1300), LEAST, 1.1)
// --- end shared ---

// ---- NUMBERS COPIED FROM THE DRAWING, since a shader takes nothing from another file; and at the end those of the plain
// figures. Each names what it copies in ../look/frost.ts, ../look/place.ts or beside this file;
// scripts/specs/shade.spec.mjs holds this block against those files. In shares of the window, x from the left, y from the
// foot up. ----
// frost.ts, heightOf: where a level of 0 stands, and how far a full one rises over it
const LOW = 0.065
const RISE = 0.835
// frost.ts, TILT: how much a crest leans from the window's side down to the gap
const TILT = 0.045
// frost.ts, END: how far in each realm reaches
const END = 0.47
// frost.ts, base in the ice: the shelf's level at a place across. It reaches over the whole width while no week is told.
const iceAt = (x: number, context: number, weekOn: number): number => LOW + RISE * context + TILT * (clamp(1 - x / mix(1, END, weekOn), 0, 1) - 0.5)
// frost.ts, base in the fire
const fireAt = (x: number, week: number): number => LOW + RISE * week + TILT * (clamp((x - 1 + END) / END, 0, 1) - 0.5)
// frost.ts, spread: the i-th of a list of so many uneven numbers
const spread = (i: number, count: number, seed: number): number => fract((mod(i, count) + 1) * 0.618034 + seed)
// frost.ts, corners: where the first corner of the shelf's top stands, how far each stands over the level, and how far on
// the next one is
const FIRST_CORNER = -0.012
const liftOf = (i: number): number => 0.003 + 0.013 * spread(i, 40, 0.67) ** 1.3
const stretchOf = (i: number): number => (mod(i, 3) === 1 ? 0.014 + 0.016 * spread(i, 40, 0.21) : 0.038 + 0.056 * spread(i, 40, 0.21))
// frost.ts, corners: enough of them to pass the window's right side
const CORNERS = 26
// frost.ts, tall in hanging: how far under the level the longest rime reaches, and a little more
const RIME_DEEP = 0.125
// frost.ts, groups: an upright line through the ice with no spire on it, and one through the fire
const CLEAR_ICE = 0.13
const CLEAR_FIRE = 0.85
// place.ts, FIGURES_FROM: the narrowest window, in points, where the figures come. The drawing shows its labels under it.
const WIDE_FROM = 980
// place.ts, SWATCH_WIDE and SWATCH_TALL: the two squares at the top left corner that hold the figures' colors, the
// context's first, in shares of the window.
const SWATCH_ACROSS = 0.00612
const SWATCH_DOWN = 0.0075
// index.ts, the start of frost's own layer: how much this one moves by itself. No dial turns it.
const LIFE = 2
// figures.ts, from here on: when the figures come and go, how large they and their pocket are, and the room they ask for.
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
// ---- END OF THE COPIED NUMBERS. ----

const iceBase = (x: number): number => iceAt(x, told.context, isWeekTold())
const fireBase = (x: number): number => fireAt(x, told.week)

// --- shared: shelf ---
// How far the shelf's top stands over its level at every 1/250 across, worked out once.
const tops = buffer({ size: [251, 1], float: 16, once: true }, (p: Pixel) => {
  const x = p.cell.x / 250
  let from = FIRST_CORNER
  let found = 0

  for (let i = 0; i < CORNERS; i++) {
    const long = stretchOf(i)
    if (x >= from && x < from + long) found = mix(liftOf(i), liftOf(i + 1), (x - from) / long)
    from += long
  }

  return vec4(found, 0, 0, 1)
})
const liftAt = (x: number): number => tops.sample(vec2((x * 250 + 0.5) / 251, 0.5)).x
// --- end shared ---

// ---- The window. ----

// A window over LARGEST square points is told at that area, so of one that is told at nearly so much the width is not known.
const LARGEST = 1428840
// 0 in a window under WIDE_FROM, else 1. One whose width is not known is taken for a wide one.
const isWide = (): number => 1 - step(size.x * size.y, 1428000) * (1 - step(WIDE_FROM, size.x))
// Whether anything moves here by itself or under a hand. The flames and the mist would run over the labels a narrow
// window's drawing shows, so of the windows whose width is not known those stand still that are as narrow for their height
// as one of WIDE_FROM points and the largest area.
const isLively = (): number => isWide() * max(step(size.x * size.y, 1428000), step((WIDE_FROM * WIDE_FROM) / LARGEST, size.x / size.y))
const lumaOf = (color: vec3): number => dot(color, vec3(0.3, 0.6, 0.1))
const lumaAt = (uv: vec2): number => lumaOf(scene.sample(uv).rgb)
// --- shared: column ---
// The words' column, its left and right as shares of the width: the prompt box's, or nearly the whole of a small window's
// until it is measured.
const column = (): vec2 => vec2(mix(vec2(0.17, 0.83), composer.xz, step(0.001, composer.z - composer.x)))
// 0 over the words' column, 1 from 160 points outside it, by a share of the width.
const beside = (x: number): number => {
  const words = column()

  return clamp((max(words.x - x, x - words.y) * size.x) / 160, 0, 1)
}
// --- end shared ---

// --- shared: noise ---
// ---- Chance and noise. ----

const chance = (n: number): number => fract(sin(n * 12.9898) * 43758.5453)
const mixed = (x: number, y: number, k: number): number => {
  let h = int(int(x) * 0x2f6e2b1 + int(y) * 0x5bd1e995 + int(k) * 0x1b873593)
  h = int(h ^ (h >>> 13))
  h = int(h * 0x4c957f2d)
  h = int(h ^ (h >>> 16))

  return unsigned(h & 65535) / 65536
}
// Smooth noise that repeats every `cells` across and up.
const rolling = (uv: vec2, cells: number, k: number): number => {
  const at = vec2(uv * cells)
  const low = vec2(floor(at))
  const high = vec2(mod(low + 1, cells))
  const ease = vec2(smoothstep(0, 1, vec2(at - low)))

  return mix(mix(mixed(low.x, low.y, k), mixed(high.x, low.y, k), ease.x), mix(mixed(low.x, high.y, k), mixed(high.x, high.y, k), ease.x), ease.y)
}
const noise = buffer({ size: [128, 128], once: true, wrap: 'repeat' }, (p: Pixel) => vec4(rolling(p.uv, 8, 3) * 0.7 + rolling(p.uv, 16, 5) * 0.3, rolling(p.uv, 8, 11) * 0.65 + rolling(p.uv, 16, 13) * 0.35, 0, 1))
// --- end shared ---

// --- shared: colors ---
// ---- The picture's own colors, read once. ----

const groundAt = (): vec3 => scene.sample(vec2(0.5, 0.97)).rgb
const isDay = (): number => step(1.5, step(0.25, lumaAt(vec2(0.5, 0.97))) + step(0.25, lumaAt(vec2(0.3, 0.5))) + step(0.25, lumaAt(vec2(0.7, 0.5))))
// Two upright lines through the picture, one through the ice and one through the fire, clear of spires and labels:
// for each stretch of a line the color that stands furthest from the ground, and how far that is.
const STRETCHES = 90
const cores = buffer({ size: [2, STRETCHES], float: 16, once: true, filter: 'nearest' }, (p: Pixel) => {
  const ground = groundAt()
  const x = p.cell.x > 0.5 ? CLEAR_FIRE : CLEAR_ICE
  let found = vec4(ground, 0)

  for (let i = 0; i < 10; i++) {
    const tried = scene.sample(vec2(x, 0.03 + (0.92 * (p.cell.y + i / 10)) / STRETCHES)).rgb
    const away = length(vec3(tried - ground))
    if (away > found.w) found = vec4(tried, away)
  }

  return found
})
// The light a color gives on a screen, 0 to 1, as flashes are counted.
const brightness = (color: vec3): number => dot(vec3(color ** 2.2), vec3(0.2126, 0.7152, 0.0722))
// Cell 0: the ground, and in alpha the mode (0 a dark window, 1 a light one). Cell 1: the ice's light, and the mode again.
// Cell 2: the fire's light, and in alpha how fast the flames follow a hand. By night a hue at full light, by day ink.
const inks = buffer({ size: [3, 1], float: 16, once: true, filter: 'nearest' }, (p: Pixel) => {
  const day = isDay()
  if (p.cell.x < 0.5) return vec4(groundAt(), day)
  const isFire = p.cell.x > 1.5
  let core = vec4(0)

  for (let i = 0; i < 45; i++) {
    const low = cores.at(vec2(isFire ? 1 : 0, i))
    const high = cores.at(vec2(isFire ? 1 : 0, i + 45))
    if (low.w > core.w) core = low
    if (high.w > core.w) core = high
  }
  const lit = vec3(mix(core.rgb / max(max(core.r, max(core.g, core.b)), 0.02), 1, isFire ? 0.06 : 0.25))
  // The ink by day is the crest's own, carried a little further from the paper, so it grows deeper and keeps its hue.
  const paper = groundAt()
  const inked = clamp(paper + (core.rgb - paper) * (isFire ? 1.6 : 1.45), 0, 1)
  const laid = vec3(mix(lit, inked, day))
  if (!isFire) return vec4(laid, day)
  // The rate at which the flames follow a hand. The further a fire stands from its ground in brightness, the more light
  // one swing of it turns, so by night the rate goes down from an orange fire to a white one. By day every ink stands
  // about as far from the paper, 0.48 to 0.66, and one low rate serves. The flames take a moment to follow, so
  // under a hand that rubs to and fro, or clicks at two places by turns, they rise and fall the less the faster it goes.
  const apart = brightness(laid) - brightness(paper)

  return vec4(laid, mix(mix(2.9, 1.2, line(0.44, 0.65, apart)), 0.9, day))
})
// The ice with its rime taken off: about each place the color nearest the ground's own light, dark by night and pale by
// day, which between the ferns is the bare ice. In cells of about 7 points.
const bare = buffer({ scale: 0.15, once: true }, (p: Pixel) => {
  const day = isDay()
  let found = vec4(0, 0, 0, 9)

  for (let i = 0; i < 9; i++) {
    for (let k = 0; k < 2; k++) {
      // Further aside is a little further down, so no reading passes over the shelf's own slope.
      const aside = i * 3.5 - 14
      const tried = scene.sample(clamp(p.uv + vec2(aside, k * -4 - 0.25 * max(aside, -aside)) / size, 0.002, 0.998)).rgb
      const light = dot(tried, vec3(0.3, 0.6, 0.1)) * (1 - 2 * day)
      if (light < found.w) found = vec4(tried, light)
    }
  }

  return vec4(found.rgb, 1)
})
// --- end shared ---
// The picture itself, a texel a point, read once. Never from its outermost 1.5 points, whose pixels may be half clear.
const still = buffer({ scale: 1, once: true }, (p: Pixel) => vec4(scene.sample(vec2(clamp(p.uv, 1.5 / size, 1 - 1.5 / size))).rgb, 1))
// How many points inside the window's edge that kept picture is read at the least, where a pixel is so many points wide.
// On a coarse screen, where that is over 1, the outermost pixel reaches further in than the 1.5 points above: so it is the
// middle of the second pixel there, and half a point more for the texel's own width. On any other screen it is nothing,
// and the rime keeps its shape up to the edge.
const insetFor = (wide: number): number => (wide > 1 ? 1.5 * wide + 0.5 : 0)

// 0 in a dark window, 1 in a light one.
const lightWindow = (): number => inks.at(vec2(0, 0)).w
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

// ---- The hand, and the figures that come to it. ----

// --- shared: words ---
// The left and right of the words' column in points, and whether they are known. While the app tells no box the last good
// one is kept.
const words: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  if (composer.z - composer.x > 0.001) return vec4(composer.x * size.x, composer.z * size.x, 1, 1)
  return first || fresh ? vec4(0) : words.at(vec2(0, 0))
})
// --- end shared ---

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
// How far the drawing gives way round a pocket at a place: never. Frost's spires and the needles of its rime would be
// wound round it, so the picture only fades out there.
const givesAt = (_at: vec2): number => 0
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

// ---- What runs and what lasts. ----

// How much moves at a level: a quarter of it on the first percent, half at 15, plainly alive from a third on, all of it at 90.
const byLevel = (share: number, isOn: number): number => isOn * step(0.001, share) * mix(0.35, 1, smoothstep(0, 0.34, share)) * (0.75 + 0.3 * share)
// How alive the scene is asked to be: nothing at rest and in a wait, a third at busy 0.1, half at 0.25, all at 1. With
// both levels at nothing there is nothing to show, so nothing runs; nor where the picture stands still.
const asked = (): number => isLively() * sqrt(told.busy) * (1 - told.ask) * step(0.001, max(byLevel(told.context, isContextTold()), byLevel(told.week, isWeekTold())))
// A value on its way to another, there at once when it is all but there, so that a picture comes to rest.
const nearing = (was: number, to: number, seconds: number): number => {
  const next = was + (to - was) * (1 - exp(-dt / seconds))

  return abs(next - to) < 0.004 ? to : next
}
// Cell 0: the seconds the fire and the mist have run, and the embers'. Cell 1: how alive the scene is, how far it stands
// held in a wait, and a share that goes from 0.82 to 1 in the first seconds of work, so a start is no brighter than what
// follows it. Every clock runs by the work or by a hand, never by time alone. A start stands at once in all but the full
// light the scene has at these values, at a place of the noise that the levels choose, so two pictures never start alike.
const seed = (a: number, b: number): number => fract(told.week * a + told.context * b) * 60
const clock: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const was = clock.at(p.cell)
  // 1 or 0 and nothing between, though the number told is eased from one to the other.
  const waits = step(0.5, told.ask)
  if (p.cell.x > 0.5) return first ? vec4(asked(), waits, 0.82, 1) : vec4(nearing(was.x, asked(), 0.9), nearing(was.y, waits, 0.9), nearing(was.z, mix(was.z, 1, step(0.001, was.x)), 8), 1)
  if (first) return vec4(seed(37.7, 21.3), seed(53.3, 17.9), 0, 1)
  let touched = 0

  for (const hand of pointers) touched = max(touched, line(0.9, 0, hand.gone))
  const alive = clock.at(vec2(1, 0)).x

  return vec4(was.x + dt * max(alive, 0.7 * touched * isLively()), was.y + dt * alive, 0, 1)
})
// How strongly a side moves by itself, 0 to about 2: by the work and by its level.
const stirOf = (share: number, isOn: number): number => clock.at(vec2(1, 0)).x * clock.at(vec2(1, 0)).z * byLevel(share, isOn) * LIFE
// How strongly a side stands held in a wait, 0 to 1, at any level.
const heldOf = (share: number, isOn: number): number => clock.at(vec2(1, 0)).y * isOn * (0.7 + 0.3 * smoothstep(0.1, 0.6, share))

// --- shared: shapes ---
// ---- Where the fire's and the mist's shapes are read in the noise, by a place in points and the seconds run. ----

// The tongues rise, and drift aside too, so none comes back where it stood. The swell goes along the crest.
const tonguesAt = (x: number, y: number, t: number): number => noise.sample(vec2(x / 340 + t * 0.0031, y / 1250 - t * 0.026)).r * 0.7 + noise.sample(vec2(x / 390 - t * 0.0043, y / 1250 - t * 0.0193)).g * 0.65 - 0.175
const swellAt = (x: number, t: number): number => noise.sample(vec2(x / 1300 - t * 0.012, 0.3 + t * 0.0023)).g
const coldAt = (x: number, y: number, t: number): vec4 => noise.sample(vec2(x / 640 - t * 0.021, y / 330 + t * 0.007))
// How far in from its own edge of the window each side's strip reaches, as a share of the width: at most 500 and 600
// points, so that a very wide window stays within the covers named below.
const iceWide = (isLeft: number): number => min(mix(1 - column().y, column().x, isLeft), min(0.3, 500 / size.x))
const fireWide = (): number => min(1 - column().y, min(0.36, 600 / size.x))
// How much of each shape happens to stand in the window just now, as what is missing to its middle amount: added to the
// noise, there is always as much fire and as much mist as the work asks for, and a start is neither a dim moment nor a
// bright one. Lanes: the tongues, the swell, the mist, the gleam.
const evened = buffer({ size: [1, 1], float: 16, filter: 'nearest' }, () => {
  const t = clock.at(vec2(0, 0)).x
  let sum = vec4(0)

  for (let i = 0; i < 20; i++) {
    const x = 1 - (fireWide() * (i + 0.5)) / 20
    const y = fireBase(x) * size.y + 26
    const in_ = (iceWide(1) * (i + 0.5)) / 20
    const cold = coldAt(in_ * size.x, iceBase(in_) * size.y + 14, t)
    sum = vec4(sum + vec4(tonguesAt(x * size.x, y, t), swellAt(x * size.x, t), cold.r, cold.g))
  }

  return vec4(0.5 - sum / 20)
})
// --- end shared ---

// --- shared: warmth ---
// How far a point is from the stretch the pointer moved in this frame, in points, with heights counted at `tall`.
const strokeAway = (at: vec2, from: vec2, to: vec2, tall: number): number => {
  const flat = vec2(1, tall)
  const way = vec2((to - from) * flat)
  const off = vec2((at - from) * flat)

  return length(vec2(off - way * clamp(dot(off, way) / max(dot(way, way), 0.01), 0, 1)))
}
// A hand's warmth, in cells of about 7 points: how far the rime is melted (it may pass 1, so the middle stays bare
// while the rim heals), how far flames lean aside, and how far the hand draws them up.
const warmth: Buffer = buffer({ scale: 0.15, float: 16 }, (p: Pixel) => {
  const was = first ? vec4(0) : warmth.sample(p.uv)
  let heat = 0
  let aside = 0
  let near = 0

  for (const hand of pointers) {
    const there = line(0.4, 0, hand.gone) * mix(1, 0.5, hand.over)
    const away = strokeAway(p.point, hand.was, hand.at, 1)
    heat = max(heat, exp(-(away * away) / 3800) * there * mix(1.12, 1.25, hand.down))
    const wide = strokeAway(p.point, hand.was, hand.at, 0.5)
    const bell = exp(-(wide * wide) / 6400) * there
    near = max(near, bell)
    aside += bell * clamp((p.point.x - hand.at.x) / 110, -1, 1)
  }
  const melted = max(0, was.x - dt * 0.15)
  // The flames follow a hand at the rate their own colors allow (`inks`, cell 2), and fall back at one rate in all.
  const pull = 1 - exp(-dt * mix(1.8, inks.at(vec2(2, 0)).w, step(0.03, near)))
  const next = vec2(was.y + (aside - was.y) * pull, was.z + (near - was.z) * pull)

  return vec4(melted + max(0, heat - melted) * (1 - exp(-dt * 6)), next.x, next.y < 0.004 ? 0 : next.y, 1)
})
// --- end shared ---

// The picture itself is clear: everything is on the strips.
const view = picture(() => vec4(0, 0, 0, 0))

// ---- The ice: bare patches where a hand has been, a mist off the crest, and the light in the rime. ----

const STEPS = 24
const ice = shapes(
  { count: 2 * STEPS + 2, instances: 2, cover: 0.16, draw: 'strip', blend: 'over' },
  (vertex: number, side: number) => {
    // The right margin holds ice only while no week is told.
    if (isLively() < 0.5 || isContextTold() < 0.5 || (side > 0.5 && isWeekTold() > 0.5)) return { hide: true }
    const in_ = (iceWide(1 - side) * floor(vertex / 2)) / STEPS
    const x = side > 0.5 ? 1 - in_ : in_
    const base = iceBase(x)
    // Gone where the strip ends (`iceWide`): at 0.3 of the width, or at 500 points where that is less.
    const keep = min(beside(x), min(line(0.3, 0.24, in_), line(500 / size.x, 400 / size.x, in_)))
    // Worked out here, at the strip's corners, since a sum at each of its pixels costs more.
    const inset = vec2(insetFor(px) / size)

    return {
      at: vec2(vec2(x, base + mix(-RIME_DEEP, 110 / size.y, mod(vertex, 2))) * 2 - 1),
      a: vec4(base, keep, inset),
      b: vec4(stirOf(told.context, isContextTold()) ** 0.7, heldOf(told.context, isContextTold()), evened.at(vec2(0, 0)).zw),
    }
  },
  (p: Spot) => {
    const cell = inks.at(vec2(1, 0))
    const ink = cell.rgb
    const day = cell.w
    const over = (p.uv.y - p.a.x - liftAt(p.uv.x)) * size.y
    const keep = p.a.y
    // Bare ice from just under the lit edge, which is the reading and stays. The rime comes back from its root down.
    const heat = warmth.sample(p.uv).x
    const clean = bare.sample(p.uv).rgb
    const melted = line(0.1, 0.55, heat * (1 - 0.35 * line(0, -60, over))) * line(-1.8, -6, over) * line(-RIME_DEEP * size.y, -RIME_DEEP * size.y + 22, over)
    const t = clock.at(vec2(0, 0)).x
    // Two slow drifts of noise: one carries the mist toward the gap, one lets the rime gleam in broad waves.
    const cold = vec2(coldAt(p.point.x, p.point.y, t).xy + p.b.zw)
    const thin = line(110, 0, over)
    const mist = (min(p.b.x, 1) * line(0.32, 0.78, cold.r) + p.b.y * 0.6) * line(-24, 8, over) * thin * thin * mix(0.44, 0.5, day)
    // The gleam lies on what is drawn there, the rime and the lit lines, and leaves the ice between them.
    const kept = still.sample(vec2(clamp(p.uv, p.a.zw, 1 - p.a.zw))).rgb
    const drawn = line(0.03, 0.3, length(vec3(kept - clean)))
    const gleam = (p.b.x * line(0.36, 0.7, cold.g) + p.b.y * 0.9) * drawn * line(14, 0, over) * 0.6
    const light = min(gleam + mist, 0.7) * keep
    const covers = melted * keep

    return vec4(clean * covers * (1 - light) + ink * light, covers * (1 - light) + light)
  },
)

// ---- The fire: licks over the crest and a glow rolling under it, on a strip in the right margin. ----

const UNDER = 56 // points of the strip under the level line
const OVER = 144 // and over it
const fire = shapes(
  { count: 2 * STEPS + 2, cover: 0.09, draw: 'strip', blend: 'over' },
  (vertex: number) => {
    if (isLively() < 0.5 || isWeekTold() < 0.5) return { hide: true }
    const from = 1 - fireWide()
    const x = mix(from, 1, floor(vertex / 2) / STEPS)
    const base = fireBase(x)
    const hand = warmth.sample(vec2(x, base + 20 / size.y))
    const keep = min(beside(x), line(from, from + 0.06, x))

    return { at: vec2(vec2(x, base + mix(-UNDER, OVER, mod(vertex, 2)) / size.y) * 2 - 1), a: vec4(base, stirOf(told.week, isWeekTold()), hand.y, hand.z), b: vec4(heldOf(told.week, isWeekTold()), keep, 0, 0) }
  },
  (p: Spot) => {
    const t = clock.at(vec2(0, 0)).x
    const x = p.point.x
    const over = (p.uv.y - p.a.x) * size.y
    const ink = inks.at(vec2(2, 0)).rgb
    const day = inks.at(vec2(0, 0)).w
    const stir = p.a.y
    const held = p.b.x
    const hand = p.a.w
    // Tongues of noise that rise and thin out, swaying more toward the tip, parted by a hand.
    const curl = noise.sample(vec2(x / 900, p.point.y / 1100 - t * 0.018)).g - 0.5
    const lean = curl * (0.75 - 0.4 * held) * over + p.a.z * -0.6 * max(over, 0)
    const even = evened.at(vec2(0, 0)).xy
    const body = tonguesAt(x + lean, p.point.y, t) + even.x
    // The crest breathes: a slow swell goes along it, and the licks stand taller where it is.
    const swell = line(0.32, 0.72, swellAt(x, t) + even.y)
    const tall = min((62 + 36 * stir) * (0.65 + 0.5 * swell) + 50 * held + 50 * hand, 100)
    // Round at the tip, as what a tongue loses grows with the square of the height, and softer the higher it stands.
    const high = max(over, 0) / tall
    const lick = clamp((body * 1.7 - 0.42 - 0.75 * high * high) / (0.55 + 0.45 * high + 0.4 * hand * day), 0, 1) * line(-34, 6, over + curl * 30)
    // The glow under the crest: wide and slow, with no edge of its own.
    const roll = (0.3 + 0.9 * swell + 0.4 * (held + hand)) * line(-UNDER, 0, over) * line(56, 0, over)
    // By day much work makes the flames taller and never denser, so no flat field of ink stands in the margin.
    const heat = min(max(stir, max(0.95 * held, 0.8 * hand)) ** 0.7, mix(2, 0.9, day))
    const keep = p.b.y * line(OVER, OVER - 34, over)
    // Ink on paper shows less than light in the dark, so by day a hand is answered more strongly.
    const alpha = min((lick * mix(0.44, 0.7, day) + roll * 0.26) * heat * (1 + hand * mix(0.2, 0.6, day)), 0.75) * keep
    // The drawing's own licks stand still. Where none of these moving ones is, they fade into the ground as the fire
    // wakes, from a little over the crest up, so that the flames a person sees are the ones that move.
    const clear = (1 - lick) * line(8, 34, over) * line(124, 70, over) * min(1.3 * heat, 0.8) * keep * (1 - alpha)

    return vec4(ink * alpha + inks.at(vec2(0, 0)).rgb * clear, alpha + clear)
  },
)

// ---- The embers: a few soft lights that lift off the crest while there is work. ----

const embers = shapes(
  { count: 1, instances: 12, cover: 0.008, draw: 'points', blend: 'over' },
  (_vertex: number, ember: number) => {
    const strong = clamp(8 * stirOf(told.week, isWeekTold()) - ember, 0, 1)
    if (isLively() < 0.5 || strong < 0.01) return { hide: true }
    const run = chance(ember + 2.7) + clock.at(vec2(0, 0)).y / mix(12, 20, chance(ember + 8.1))
    const gone = fract(run)
    const turn = ember + floor(run) * 53
    const far = chance(turn + 1.3)
    const x = 1 - 0.36 * far * sqrt(far)
    const y = fireBase(x) * size.y + 6 + (60 + 130 * chance(turn + 4.9)) * gone
    const at = vec2(x * size.x + 13 * sin(gone * 4 + ember * 2.4) * gone - 16 * gone, y)
    // A hand's warmth carries an ember aside and up, as slowly as it leans the flames, so none leaps under a quick hand.
    const warm = warmth.sample(at / size)
    const push = vec2(warm.y * 50, warm.z * 26)
    const alpha = strong * line(0, 0.2, gone) * line(1, 0.35, gone) * beside(x)

    return { at: vec2(((at + push) / size) * 2 - 1), size: clamp(mix(18, 32, chance(ember + 6.6)) / px, 1, 64), a: vec4(alpha, 0, 0, 0) }
  },
  (spot: Spot) => {
    const off = line(0.5, 0, length(spot.coord - 0.5))
    const alpha = off * off * spot.a.x * 0.36

    return vec4(inks.at(vec2(2, 0)).rgb * alpha, alpha)
  },
)

// ---- The pocket: the picture's empty color, laid over the drawing and over all that moves, where the figures stand. ----

const PATCH = 1.25 // how far the patch that shows it reaches, in pockets: a little past its soft rim
const aside = shapes(
  // The patch is 150 by 122.5 units, at the largest 0.0156 of the 1512 by 945 a cover is counted in. A draw that fills more
  // than its cover is dropped.
  { count: 4, cover: 0.0165, draw: 'strip', blend: 'over' },
  (corner: number) => {
    const turn = vec2((vec2(mod(corner, 2), floor(corner / 2)) * 2 - 1) * PATCH * POCKET * seatUnit())

    return { at: vec2((vec2(seat.at(vec2(0, 0)).xy + turn) / size) * 2 - 1), a: vec4(turn, opened(), seatUnit()), hide: show.at(vec2(0, 0)).x <= 0 }
  },
  (spot: Spot) => {
    const o = spot.a.z
    const r = max(length(vec2(spot.a.xy / (POCKET * spot.a.w))), 0.001)
    const col = words.at(vec2(0, 0))
    // Nothing is laid over the words, nor along the window's edge, at whose top the two squares are: it fades out over the
    // last points before them.
    const past = max(col.x - spot.point.x, spot.point.x - col.y)
    const rim = min(min(spot.point.x, size.x - spot.point.x), min(spot.point.y, size.y - spot.point.y - 2)) - 4
    const quiet = smoothstep(0, 24, min(past, rim))
    const calm = smoothstep(1.16 * o + 0.02, 0.74 * o, r)
    const faded = smoothstep(0.6, 0.25, r)
    const alpha = max(calm, faded) * smoothstep(0.02, 0.5, o) * quiet

    return vec4(emptiest.at(vec2(0, 0)).rgb * alpha, alpha)
  },
)

// ---- The drawing's two squares, covered. ----

// The two squares are there to be read and not to be seen. Over their place, and 3 points more for their soft rim, lies the
// ground, at every moment, whether a figure shows or not. Frost's ground is one flat color up there: no crest rises so
// high. The mist over a nearly full shelf does, so the ground lies under all that moves. A narrow window's drawing has
// left the squares out.
const cover = shapes(
  { count: 4, cover: 0.0005, draw: 'strip', blend: 'over' },
  (corner: number) => {
    const at = vec2(vec2(mod(corner, 2), floor(corner / 2)) * (vec2(2 * SWATCH_ACROSS, SWATCH_DOWN) * size + 3))

    return { at: vec2((vec2(at.x, size.y - at.y) / size) * 2 - 1), hide: isWide() < 0.5 }
  },
  () => vec4(inks.at(vec2(0, 0)).rgb, 1),
)

// ---- The figures. ----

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

// The squares' cover lies under all that moves, the pocket over it, and the figures over the pocket.
export default shader({ fps: 30, passes: [tops, noise, cores, inks, bare, still, emptiest, dyes, words, cursor, seat, show, said, clock, evened, warmth, view, cover, ice, fire, embers, aside, figures] })
