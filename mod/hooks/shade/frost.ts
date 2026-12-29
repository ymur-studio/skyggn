// The layer of frost: a shader the app plays over the drawing (../look/frost.ts), in which the fire burns and cold light
// wanders through the rime while there is work, and a pointer is warmth.
//
// The Svg under this file is the whole truth: both crests, the rime, the labels. Over the fire the layer lays soft licks,
// a rolling glow and a few embers; off the ice drifts a mist, and its rime gleams in slow waves; where a pointer has been
// it covers the rime with the ice's own bare color until the rime is let through again. While Claude waits for the
// person, the flames stand tall and still and the whole rime is lit. With no work, no wait and no pointer it draws
// nothing and the picture rests, and it draws nothing over the words or in a label's place.
//
// Claude Code 2.1.318 has no types for this module: so each import stands on one line under a ts-ignore, and every
// parameter is typed.
// @ts-ignore
import { abs, buffer, clamp, composer, dot, dt, exp, first, floor, fract, int, length, max, min, mix, mod, picture, pointers, px, scene, shader, shapes, sin, size, smoothstep, sqrt, step, unsigned, values, vec2, vec3, vec4 } from 'claude-code/shader'
// @ts-ignore
import type { Buffer, Pixel, Spot } from 'claude-code/shader'

// The Backdrop hook sends these (`valuesOf` in ./index.ts). context and week are the shares the drawing draws (`levels`
// in ../look/frost.ts), ctxOn and weekOn are 0 while a level is not told; busy is how much is going on in the session;
// ask is 1 while Claude waits for the person; labels is where the labels stand (1 the foot, which is the drawing's own
// place too, 2 the top, 3 the context at the top and the week at the foot, and 4 more with three copies of each, which
// this layer has no use for); life is the dial for what moves by itself: 0 none of it, 1 its plain measure, 2 the most.
const told = values({ context: [0, 1], week: [0, 1], ctxOn: [0, 1], weekOn: [0, 1], busy: [0, 1], ask: [0, 1], labels: [0, 8], life: [0, 2] })

// From 0 to 1 in a straight line: a smoothstep at a third of its price.
const line = (from: number, to: number, x: number): number => clamp((x - from) * (1 / (to - from)), 0, 1)

// ---- NUMBERS COPIED FROM THE DRAWING, since a shader takes nothing from another file. Each names what it copies in
// ../look/frost.ts or ../look/place.ts; scripts/specs/shade.spec.mjs holds this block against those files. In shares of
// the window, x from the left, y from the foot up. ----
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
// frost.ts, groups: an upright line and two times four of them, a step apart, through the ice with no spire on them; and
// a line through the fire, left of the labels at the right
const CLEAR_ICE = 0.13
const CLEAR_NEAR = 0.096
const CLEAR_FAR = 0.22
const CLEAR_STEP = 0.006
const CLEAR_FIRE = 0.85
// place.ts, LEFT, PAST_BLOCK, LEFT_GAP and RIGHT: between which places across the layer is let go toward the labels. It is
// gone at a FULL and whole again at a GONE. At the foot the left corner, and all that lies right of the copy past the
// middle; at the top the left corner with the copy beside it, and the right corner.
const LEFT_FULL = 0.095
const LEFT_GONE = 0.115
const MIDDLE_GONE = 0.6
const MIDDLE_FULL = 0.615
const TOP_LEFT_FULL = 0.215
const TOP_LEFT_GONE = 0.29
const TOP_RIGHT_GONE = 0.77
const TOP_RIGHT_FULL = 0.885
// place.ts, GAP_MIDDLE and GAP_HALF, in CSS pixels above the window's foot, and BAND_TOP, ABOVE and UNIT: how far the
// labels at the foot rise from there; each with a little more.
const FOOT_GAP = 96
const FOOT_RISE = 0.058
// place.ts, a copy at the top with every line it can carry: over FULL it can stand, under GONE it cannot.
const TOP_FULL = 0.775
const TOP_GONE = 0.735
// ---- END OF THE COPIED NUMBERS. ----

const iceBase = (x: number): number => iceAt(x, told.context, told.weekOn)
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

const lumaAt = (uv: vec2): number => dot(scene.sample(uv).rgb, vec3(0.3, 0.6, 0.1))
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

// ---- The labels. ----

// How far a place across lies in the labels' room, 0 to 1: at the foot, and at the top.
// At the foot the copy past the middle stands in CSS pixels, which this file is not told, so the whole stretch it can fall
// on is kept, and the right corner lies inside that. At the top the left corner and the copy beside it are one place, so
// no upright strip of the layer stands between the two.
const sideways = (x: number): vec2 =>
  vec2(max(line(LEFT_GONE, LEFT_FULL, x), line(MIDDLE_GONE, MIDDLE_FULL, x)), max(line(TOP_RIGHT_GONE, TOP_RIGHT_FULL, x), line(TOP_LEFT_GONE, TOP_LEFT_FULL, x)))
// 1 where the layer may draw, 0 in the places a label can stand, with a soft rim.
const spared = (zone: vec2, y: number): number => {
  const place = told.labels - 4 * step(3.5, told.labels)
  const atTop = step(1.5, place)
  const atFoot = 1 - atTop * step(place, 2.5)
  const foot = FOOT_GAP / size.y + FOOT_RISE

  return 1 - max(atFoot * zone.x * line(foot + 0.03, foot, y), atTop * zone.y * line(TOP_GONE, TOP_FULL, y))
}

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
// How far the drawn shelf stands from where `context` puts it, in points: the offset at which the picture steps from
// ground to ice at eight places clear of spires and labels. 0 while the two agree, as they do on the shares the hook sends.
const nudge = buffer({ size: [1, 1], float: 16, filter: 'nearest' }, () => {
  const ground = groundAt()
  let best = vec2(0, 0.02)

  for (let i = 0; i < 31; i++) {
    let jump = 0

    for (let k = 0; k < 8; k++) {
      const x = k > 3 ? CLEAR_FAR + CLEAR_STEP * (k - 4) : CLEAR_NEAR + CLEAR_STEP * k
      const y = iceBase(x) + liftAt(x) + (i - 4) / size.y
      jump += length(vec3(scene.sample(vec2(x, y - 1.5 / size.y)).rgb - ground)) - length(vec3(scene.sample(vec2(x, y + 3 / size.y)).rgb - ground))
    }
    if (jump > best.y) best = vec2(i - 4, jump)
  }

  return vec4(best.x, 0, 0, 1)
})

// ---- What runs and what lasts. ----

// How much moves at a level: a quarter of it on the first percent, half at 15, plainly alive from a third on, all of it at 90.
const byLevel = (share: number, isOn: number): number => isOn * step(0.001, share) * mix(0.35, 1, smoothstep(0, 0.34, share)) * (0.75 + 0.3 * share)
// How alive the scene is asked to be: nothing at rest and in a wait, a third at busy 0.1, half at 0.25, all at 1. With
// both levels at nothing there is nothing to show, so nothing runs.
const asked = (): number => sqrt(told.busy) * (1 - told.ask) * step(0.001, max(byLevel(told.context, told.ctxOn), byLevel(told.week, told.weekOn)))
// A value on its way to another, there at once when it is all but there, so that a picture comes to rest.
const nearing = (was: number, to: number, seconds: number): number => {
  const next = was + (to - was) * (1 - exp(-dt / seconds))

  return abs(next - to) < 0.004 ? to : next
}
// Cell 0: the seconds the fire and the mist have run, and the embers'. Cell 1: how alive the scene is, how far it stands
// held in a wait, and a share that goes from 0.82 to 1 in the first seconds of work, so a start is no brighter than what
// follows it. Every clock runs by the work or by a hand, never by time alone. A start stands at once in all but the full
// light the scene has at these values, at a place of the noise that the levels choose, so two figures never start alike.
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

  return vec4(was.x + dt * max(alive, 0.7 * touched), was.y + dt * alive, 0, 1)
})
// How strongly a side moves by itself, 0 to about 2: by the work, by its level, and by the dial, which scales this alone.
const stirOf = (share: number, isOn: number): number => clock.at(vec2(1, 0)).x * clock.at(vec2(1, 0)).z * byLevel(share, isOn) * told.life
// How strongly a side stands held in a wait, 0 to 1: at any level, whatever the dial says.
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
    if (told.ctxOn < 0.5 || (side > 0.5 && told.weekOn > 0.5)) return { hide: true }
    const in_ = (iceWide(1 - side) * floor(vertex / 2)) / STEPS
    const x = side > 0.5 ? 1 - in_ : in_
    const base = iceBase(x) + nudge.at(vec2(0, 0)).x / size.y
    // Gone where the strip ends (`iceWide`): at 0.3 of the width, or at 500 points where that is less.
    const keep = min(beside(x), min(line(0.3, 0.24, in_), line(500 / size.x, 400 / size.x, in_)))

    return {
      at: vec2(vec2(x, base + mix(-RIME_DEEP, 110 / size.y, mod(vertex, 2))) * 2 - 1),
      a: vec4(base, keep, sideways(x)),
      b: vec4(stirOf(told.context, told.ctxOn) ** 0.7, heldOf(told.context, told.ctxOn), evened.at(vec2(0, 0)).zw),
    }
  },
  (p: Spot) => {
    const cell = inks.at(vec2(1, 0))
    const ink = cell.rgb
    const day = cell.w
    const over = (p.uv.y - p.a.x - liftAt(p.uv.x)) * size.y
    const keep = p.a.y * spared(p.a.zw, p.uv.y)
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
    // Read a point inside the window's edge, where an odd width may leave a column without the drawing.
    const drawn = line(0.03, 0.3, length(vec3(scene.sample(clamp(p.uv, 1 / size, 1 - 1 / size)).rgb - clean)))
    const gleam = (p.b.x * line(0.36, 0.7, cold.g) + p.b.y * 0.9) * drawn * line(14, 0, over) * 0.6
    const light = min(gleam + mist, 0.7) * keep
    const cover = melted * keep

    return vec4(clean * cover * (1 - light) + ink * light, cover * (1 - light) + light)
  },
)

// ---- The fire: licks over the crest and a glow rolling under it, on a strip in the right margin. ----

const UNDER = 56 // points of the strip under the level line
const OVER = 144 // and over it
const fire = shapes(
  { count: 2 * STEPS + 2, cover: 0.09, draw: 'strip', blend: 'over' },
  (vertex: number) => {
    if (told.weekOn < 0.5) return { hide: true }
    const from = 1 - fireWide()
    const x = mix(from, 1, floor(vertex / 2) / STEPS)
    const base = fireBase(x)
    const hand = warmth.sample(vec2(x, base + 20 / size.y))
    // Where the crest itself stands in a label's place, a low week over labels at the foot, no tongue could have a root.
    const keep = min(beside(x), line(from, from + 0.06, x)) * spared(sideways(x), base + 8 / size.y)

    return { at: vec2(vec2(x, base + mix(-UNDER, OVER, mod(vertex, 2)) / size.y) * 2 - 1), a: vec4(base, stirOf(told.week, told.weekOn), hand.y, hand.z), b: vec4(sideways(x), heldOf(told.week, told.weekOn), keep) }
  },
  (p: Spot) => {
    const t = clock.at(vec2(0, 0)).x
    const x = p.point.x
    const over = (p.uv.y - p.a.x) * size.y
    const ink = inks.at(vec2(2, 0)).rgb
    const day = inks.at(vec2(0, 0)).w
    const stir = p.a.y
    const held = p.b.z
    const hand = p.a.w
    // Tongues of noise that rise and thin out, swaying more toward the tip, parted by a hand.
    const curl = noise.sample(vec2(x / 900, p.point.y / 1100 - t * 0.018)).g - 0.5
    const aside = curl * (0.75 - 0.4 * held) * over + p.a.z * -0.6 * max(over, 0)
    const even = evened.at(vec2(0, 0)).xy
    const body = tonguesAt(x + aside, p.point.y, t) + even.x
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
    const keep = p.b.w * spared(p.b.xy, p.uv.y) * line(OVER, OVER - 34, over)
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
    const show = clamp(8 * stirOf(told.week, told.weekOn) - ember, 0, 1)
    if (show < 0.01) return { hide: true }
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
    const alpha = show * line(0, 0.2, gone) * line(1, 0.35, gone) * beside(x) * spared(sideways(x), at.y / size.y)

    return { at: vec2(((at + push) / size) * 2 - 1), size: clamp(mix(18, 32, chance(ember + 6.6)) / px, 1, 64), a: vec4(alpha, 0, 0, 0) }
  },
  (spot: Spot) => {
    const off = line(0.5, 0, length(spot.coord - 0.5))
    const alpha = off * off * spot.a.x * 0.36

    return vec4(inks.at(vec2(2, 0)).rgb * alpha, alpha)
  },
)

// ---- A press: one small soft ring, in the light of the side it falls on. ----

const ring = shapes(
  { count: 4, instances: 4, cover: 0.023, draw: 'strip', blend: 'over' },
  (vertex: number, which: number) => {
    let at = vec2(0, 0)
    let age = 2
    let strong = 1
    let i = 0

    for (const hand of pointers) {
      if (i === which && hand.down > 0.5) {
        at = hand.at
        age = hand.age
        strong = mix(1, 0.5, hand.over)
      }
      i += 1
    }
    // Where no level is told the drawing has neither ice nor fire there, and a press nothing to light.
    if (age > 0.8 || max(told.ctxOn, step(0.5, at.x / size.x) * told.weekOn) < 0.5) return { hide: true }
    const corner = vec2(mod(vertex, 2) * 2 - 1, floor(vertex / 2) * 2 - 1)
    const spot = vec2((at + corner * 42) / size)

    return { at: vec2(spot * 2 - 1), a: vec4(corner, age, strong * beside(at.x / size.x)) }
  },
  (p: Spot) => {
    const off = length(p.a.xy) * 42 - 8 - 26 * sqrt(p.a.z)
    const alpha = 0.11 * exp(-(off * off) / 60) * (1 - p.a.z / 0.8) * p.a.w * spared(sideways(p.uv.x), p.uv.y)

    return vec4(inks.at(vec2(p.uv.x < 0.5 ? 1 : 2, 0)).rgb * alpha, alpha)
  },
)

export default shader({ fps: 30, passes: [tops, noise, cores, inks, bare, nudge, clock, evened, warmth, view, ice, fire, embers, ring] })
