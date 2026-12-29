// The layer of rivers: a shader the app plays over the drawing (../look/rivers.ts), in which the water runs while there
// is work.
//
// The Svg under this file is the whole truth: both rivers, their widths, the labels. The shader lays a narrow strip
// along each river's water and draws only inside it: broad soft swells, paler and deeper water by turns, and long soft
// strokes, that travel from the well outward while Claude works; a wide still band of light (by day of pigment) that
// stands in each river while Claude waits for the person; and the wake of a pointer held in the stream. With no work,
// no wait and no pointer it draws nothing and the picture rests. No bank is moved, no label is touched, and outside the
// water nothing is drawn at all.
//
// Claude Code 2.1.318 has no types for this module: so each import stands on one line under a ts-ignore, and every
// parameter is typed.
// @ts-ignore
import { PI, abs, buffer, clamp, composer, cos, dot, dt, exp, first, floor, fract, fresh, fwidth, length, max, min, mix, mod, picture, pointer, pointerCount, pointers, px, scene, shader, shapes, sign, sin, size, smoothstep, sqrt, step, values, vec2, vec3, vec4 } from 'claude-code/shader'
// @ts-ignore
import type { Buffer, Pixel, Spot } from 'claude-code/shader'

// The Backdrop hook sends these (`valuesOf` in ./index.ts). context and week are the shares the drawing draws (`levels`
// in ../look/rivers.ts), ctxOn and weekOn are 0 while a level is not told; busy is how much is going on in the session;
// ask is 1 while Claude waits for the person; labels is where the labels stand (0 the picture's own spots, 1 the foot, 2
// the top, 3 the context at the top and the week at the foot, and 4 more with three copies of each, which this layer has
// no use for); life is how lively the layer is by itself, the dial (`dial`).
const told = values({ context: [0, 1], week: [0, 1], ctxOn: [0, 1], weekOn: [0, 1], busy: [0, 1], ask: [0, 1], labels: [0, 8], life: [0, 2] })

// ---- NUMBERS COPIED FROM THE DRAWING, since a shader takes nothing from another file. Each names what it copies in
// ../look/rivers.ts or ../look/place.ts; scripts/specs/shade.spec.mjs holds this block against those files. A field of
// 1000 by 1000 stretched to the window, y down. ----
// rivers.ts, bend
const bend = (th: number): number => sin(th) - 0.12 * sin(3 * th)
// rivers.ts, taper
const taper = (t: number): number => 0.5 + 0.5 * smoothstep(-0.02, 0.3, t)
// A river's middle line at a share of the width: river 0 is the cold one (the context), 1 the amber one (the week).
const courseOf = (t: number, river: number): number => {
  // rivers.ts, coldY
  const cold = 300 + 92 * bend(3 * PI * t - 1.5 * PI)
  // rivers.ts, amberY
  const amber = 712 + 82 * bend(2.5 * PI * t - 0.125 * PI)

  // rivers.ts, coldY and amberY: both rise at the well
  return 500 + (mix(cold, amber, river) - 500) * smoothstep(-0.02, 0.16, t)
}
// rivers.ts, pool: how far the week has run dry, from 55% spent its water pinches into seven pools.
const poolOf = (week: number): number => smoothstep(0.55, 1, week)
// rivers.ts, beads: which of the seven pools a place across lies in, 0 at the well.
const poolAt = (t: number): number => floor(7 * t + 0.6 / (2 * PI))
// rivers.ts, beads: the middle of the second pool, a fifth of the way across; the rivers' colors are read there.
const POOL = (1.5 - 0.6 / (2 * PI)) / 7
// Half the width of a river's water, in the field's units.
const waterOf = (t: number, river: number, context: number, week: number): number => {
  // rivers.ts, bank and fill
  const cold = 58 * (0.1 + 0.9 * context)
  const pool = poolOf(week)
  // rivers.ts, beads
  const beads = smoothstep(0.3, 0.9, 0.5 + 0.5 * cos(2 * PI * 7 * t + 0.6))
  // rivers.ts, abed and awaterAt
  const amber = 30 * (0.1 + 0.9 * (1 - week)) * (1 + 0.6 * pool) * (1 - pool * beads)

  return taper(t) * mix(cold, amber, river)
}
// rivers.ts, spread: the drawn threads of the cold water, as shares of its half width; the strokes' lanes lie on them.
const LANE = 0.5
// place.ts, LEFT_GAP and RIGHT: where the labels at the top stand across, in thousandths.
const GAP_FROM = 155
const GAP_TO = 210
const RIGHT_FROM = 895
// place.ts, LEFT_GAP (hide.below, less a 50th of a point, as its rule has it): the widest window, in points, whose left
// gap holds no copy.
const GAP_BARE = 2199.98
// place.ts, TOP_EDGE, UNIT, ABOVE and LINE, as rivers.ts adds them up (topReach): how far down the labels at the top
// reach with every line, the pair and (at split) the context alone.
const TOP_REACH = 210.9
const SPLIT_REACH = 172.6
// place.ts, GAP_MIDDLE and GAP_HALF, in points above the window's foot, and BAND_TOP, ABOVE and UNIT: how far the
// labels at the foot rise from there, in thousandths of the height.
const FOOT_GAP = 95.9
const FOOT_RISE = 53.8
// rivers.ts, SHAPE: past it, width to height, the labels stand the wide way, under it the mid way.
const SHAPE = 1.95
// rivers.ts, TALL, and the labels of the tall way: in a window narrower than this the right labels stand level on the
// water itself, from this place across, on these two rows (the context's own line and the week's).
const TALL = 1.57
const TALL_FROM = 875
const TALL_CONTEXT = 260
const TALL_WEEK = 726
// rivers.ts, edgeOf: half the height of such a row's box (25.5), with the shader's own room beside it (7.5).
const TALL_HALF = 33
// rivers.ts, TURNED (the mid way) and slotOf: where the left end of the week's five-hour line comes nearest to the amber
// water, the left side of that copy's box and 0.57 of the way down it.
const FIVE_ACROSS = 83
const FIVE_DOWN = 626
// ---- END OF THE COPIED NUMBERS. ----

const widthOf = (t: number, river: number): number => waterOf(t, river, told.context, told.week)
const isTold = (river: number): number => mix(told.ctxOn, told.weekOn, river)
const pow2 = (x: number): number => x * x

// --- shared: labels ---
// 1 where the layer may play, 0 over the labels, softly between. It is worked out in a buffer as coarse as the wake's
// (`past`), cell by cell, so each box is a cell wider than what it holds. A box stands only where the drawing shows a label:
// the copy in the left gap is left out of the windows it is hidden in (GAP_BARE), which can be told here only of a window
// smaller than the largest the shader is told (a larger one is told at that area, so there the box stands).
const placeOf = (): number => told.labels - 4 * step(3.5, told.labels)
const clearOfLabels = (uv: vec2): number => {
  const place = placeOf()
  const atTop = step(1.5, place)
  const atSplit = step(2.5, place)
  const atFoot = step(0.5, place) * (1 - atTop) + atSplit
  const x = uv.x * 1000
  const down = (1 - uv.y) * 1000
  const under = down - 5 - mix(TOP_REACH, SPLIT_REACH, atSplit)
  const right = max((RIGHT_FROM - 7 - x) / 4, under / 3)
  const noGap = step(size.x * size.y, 1420000) * step(size.x, GAP_BARE) * 1000
  const gap = max(max(GAP_FROM - 5 - x, x - GAP_TO - 5), under) + noGap
  const high = smoothstep(0, 26, min(right, gap))
  const low = smoothstep(0, 26, 1000 - 6 - FOOT_RISE - (FOOT_GAP * 1000) / size.y - down)
  // At the picture's own spots in a tall window: the right copies lie level on the water, each with a line under it.
  const isTall = step(size.x, size.y * (TALL + 0.006))
  const atTall = isTall * (1 - step(0.5, place))
  const level = smoothstep(0, 26, max(TALL_FROM - 8 - x, min(abs(down - TALL_CONTEXT), abs(down - TALL_WEEK)) - TALL_HALF))
  // In the mid way the five-hour line, when a person asks for it, ends a few points from the amber water: calm there, a
  // round soft place and not a box.
  const atMid = step(size.x, size.y * SHAPE) * (1 - isTall) * (1 - step(0.5, place))
  const five = smoothstep(14, 52, length(vec2(((x - FIVE_ACROSS) * size.x) / 1000, ((down - FIVE_DOWN) * size.y) / 1000)))

  return mix(1, high, atTop) * mix(1, low, atFoot) * mix(1, level, atTall) * mix(1, 0.12 + 0.88 * five, atMid)
}
// At the picture's own spots each label stands on the bank that faces the other river (rivers.ts, the turned ways): the
// layer is gone from that bank's side of the water before it is reached. `s` is the place across the water, -1 to 1, down.
// In a window narrower than SHAPE the left labels stand on the steep reach by the well, close to the water: there it is
// gone sooner.
const clearOfBank = (s: number, river: number): number => {
  const sooner = step(size.x, size.y * SHAPE)

  return 1 - smoothstep(0.4 - 0.25 * sooner, 0.86 - 0.24 * sooner, s * (1 - 2 * river))
}
// --- end shared ---

// --- shared: life ---
// How plainly a river's layer shows, by the level it tells: a third of it at the lowest, plainly there from a third of
// the level on, whole near a limit. The width of the water tells the level; this only keeps low water alive.
const strengthOf = (river: number): number => {
  const level = mix(told.context, told.week, river)

  return 0.35 + 0.48 * smoothstep(0, 0.34, level) + 0.17 * smoothstep(0.5, 0.88, level)
}
const work = (): number => max(told.busy, 0)
// How plainly it shows by how much is going on, so that a quiet session and many agents differ in a still picture too.
const force = (): number => 0.3 + 0.7 * sqrt(work())
// The dial: what moves by itself, scaled. 0 is none of it, 1 its plain measure, 2 the liveliest. It is no pace and no
// clock.
const dial = (): number => told.life * (1.12 - 0.12 * told.life)
// How many of the strokes run, as a share: more with more at work, and more by the dial.
const running = (): number => (0.3 + 0.25 * work()) * (0.55 + 0.45 * told.life)
// --- end shared ---

// ---- What is read once, at the start and at a new size. ----

const lumaAt = (uv: vec2): number => dot(scene.sample(uv).rgb, vec3(0.3, 0.6, 0.1))
const mode = buffer({ size: [1, 1], once: true }, () => {
  const votes = step(0.25, lumaAt(vec2(0.5, 0.52))) + step(0.25, lumaAt(vec2(0.3, 0.5))) + step(0.25, lumaAt(vec2(0.7, 0.5)))

  return vec4(step(1.5, votes), 0, 0, 1)
})

// How much light a color sends, near enough to what a screen shows of it.
const lightOf = (c: vec3): number => dot(vec3(c * c * (0.7 + 0.3 * c)), vec3(0.21, 0.72, 0.07))
// What each river draws with, made from the drawing's own color at its middle a fifth of the way across (the middle of a
// pool when there are pools), so any palette a person picks is followed. The lower row is a crest: by night a paler,
// clearer water of that hue, by day more of its pigment (what one wash takes from the paper, taken three times over); its
// alpha says whether it is day. The upper row is a trough: by night the same hue gone deep, by day thinned with paper;
// its alpha says how much slower the water follows a hand, 0 to 1. By day the fine threads are laid in the pigment, and
// the further it stands from the paper in light, the more a spot turns as one of them moves over it: under a hand shaken
// in place that would flicker. The idea's own pigment stands 0.703 off at the most, and is not slowed. Nor is the amber
// water, where no spot turns so often, nor any water by night, where the ink is paler than its ground.
const inks = buffer({ size: [2, 2], once: true }, (p: Pixel) => {
  const hue = scene.sample(vec2(POOL, 1 - courseOf(POOL, p.cell.x) / 1000)).rgb
  const paper = scene.sample(vec2(POOL, 0.5)).rgb
  const wash = vec3(min(hue / max(paper, 0.05), 1))
  const pigment = vec3(paper * wash * wash * wash)
  const day = mode.at(vec2(0, 0)).r
  const crest = vec3(mix(vec3(hue * 1.9 + 0.1), pigment, day))
  const trough = vec3(mix(vec3(hue * 0.3), vec3(mix(hue, paper, 0.62)), day))
  const slower = clamp((lightOf(paper) - lightOf(crest) - 0.703) / 0.01, 0, 1) * (1 - p.cell.x)

  return vec4(mix(crest, trough, p.cell.y), mix(day, slower, p.cell.y))
})

// How far the rime stands at the cold river's banks, read from the drawing itself at the start: a bank that is paler than
// the water beside it. The drawing sets it by the raw percent, which this file is not told.
const rime: Buffer = buffer({ size: [1, 1], float: 16, filter: 'nearest' }, () => {
  if (!first && !fresh) return rime.at(vec2(0, 0))
  let paler = 0

  for (const t of [0.12, 0.2, 0.86, 0.93]) {
    const half = widthOf(t, 0)
    const y = courseOf(t, 0)

    paler += lumaAt(vec2(t, 1 - (y - half * 0.8) / 1000)) - lumaAt(vec2(t, 1 - (y - half * 0.26) / 1000))
  }

  return vec4(smoothstep(0, mix(0.1, 0.24, mode.at(vec2(0, 0)).r), paler), 0, 0, 1)
})

// Along each river, for each place of the strip: how far the water has come from the well, in points (cold, amber),
// and how level the river lies there (the cosine of its slope on the screen; cold, amber).
const SEGMENTS = 168
const slopeOf = (t: number, river: number): number => ((courseOf(t + 0.002, river) - courseOf(t - 0.002, river)) / 4) * (size.y / size.x)
const reach = buffer({ size: [169, 1], float: 32, filter: 'nearest', once: true }, (p: Pixel) => {
  const t = p.cell.x / SEGMENTS
  let cold = 0
  let amber = 0

  for (let i = 0; i < 48; i++) {
    const s = (t * (i + 0.5)) / 48
    const a = slopeOf(s, 0)
    const b = slopeOf(s, 1)

    cold += sqrt(1 + a * a)
    amber += sqrt(1 + b * b)
  }
  const a = slopeOf(t, 0)
  const b = slopeOf(t, 1)

  return vec4((cold * t * size.x) / 48, (amber * t * size.x) / 48, 1 / sqrt(1 + a * a), 1 / sqrt(1 + b * b))
})

const chance = (n: number): number => fract(sin(n * 12.9898) * 43758.5453)

// --- shared: rest ---
// One step from a number toward another, never past it, so that it arrives and stands still.
const toward = (was: number, goal: number, down: number, up: number): number => was + clamp(goal - was, -down, up)
// The layer's state, kept from frame to frame. A start stands at once where a long run at the same values stands: the
// light is there on the first frame. Later what moves rises over a second and a half and falls back to exactly nothing in
// two.
// Cell 0: r and g how far the cold and the amber water have run, in points (added to, so a change of pace never jumps
// them; begun at a place the levels choose, so two figures in a row do not open on the same strokes); b how far the
// running has risen; a how far the standing band has come out while Claude waits.
// Cell 1: r the pools' breath, in turns; g how lately a pointer was there: 1 now, 0 after seven seconds; b how far the
// layer has settled: a start stands a tenth under its full light and comes to it over eight seconds, so that a new
// figure is never met by a picture brighter than the one before it; a the clock of `past`, 0 to 1 in SPAN seconds, which
// stands while no pointer was there of late.
const SPAN = 0.7
const RUN = 480
const FAR = RUN * 512
const BREATHS = 610
// The body of the water moves: broad soft swells, paler water and deeper water by turns, 540 and 380 points long, under a
// slow rise and fall 1500 long. Each runs at a pace of its own (455, 736 and 143 turns in FAR points), and each of the two
// hastens and lags a little by itself over a minute or two (61 and 38 turns), so the pattern does not come back. `come` is
// the way from the well and `ran` how far the water has run, as a share of FAR; `bow` is 0 in the middle of the water and 1
// at its sides, since a front is bowed as a stream's is, its middle ahead of its sides. Below 0 is a trough.
const swellAt = (come: number, ran: number, river: number, bow: number): number =>
  (sin(2 * PI * (come / 540 - fract(ran * 455)) + river * 2 + 1.1 * bow + 1.5 * sin(2 * PI * fract(ran * 61))) +
    0.75 * sin(2 * PI * (come / 380 - fract(ran * 736)) + 1 + 1.4 * bow + 1.8 * sin(2 * PI * fract(ran * 38) + 2))) *
  (0.8 + 0.2 * sin(2 * PI * (come / 1500 - fract(ran * 143)) + river * 3))
// How far a river's water runs in a second, in points, with work going on.
const paceOf = (river: number): number => mix(34 + 26 * told.context, 40 - 24 * told.week, river) * (0.44 + 0.46 * work())
// How much light the swells of a river lay on the two margins when it has run so far, by eight places: shares of the
// left margin from the well, and of the right one from the far edge. A crest shows more than a trough.
const lightAt = (ran: number, river: number): number => {
  const known = step(0.001, composer.z - composer.x)
  let light = 0

  for (let i = 0; i < 8; i++) {
    const share = i < 4 ? (0.1 + i * 0.2) * mix(0.25, composer.x, known) : 1 - (i * 0.2 - 0.75) * (1 - mix(0.75, composer.z, known))
    const way = reach.at(vec2(floor(share * SEGMENTS), 0))
    const swell = swellAt(mix(way.x, way.y, river), ran / FAR, river, 0)

    light += abs(swell) + 0.25 * swell
  }

  return light
}
// Where a river's water begins: of eight places the two levels choose, the one whose light is nearest to what it comes to
// some 10 to 20 seconds on, so that a start is neither a dark moment nor the brightest one.
const beginOf = (river: number): number => {
  let best = 9
  let pick = 0

  for (let i = 0; i < 8; i++) {
    const at = chance(told.context * 61.7 + told.week * 23.1 + 0.5 + i * 0.731 + river * 0.37) * FAR
    let later = 0

    for (let k = 0; k < 4; k++) later += lightAt(at + paceOf(river) * (11 + 2.7 * k), river) / 4
    const off = abs(lightAt(at, river) / max(later, 0.01) - 1)
    if (off < best) {
      best = off
      pick = at
    }
  }

  return pick
}
const state: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const goal = clamp((work() - 0.004) / 0.06, 0, 1) * (1 - told.ask)
  const wait = step(0.5, told.ask)
  const was = first ? vec4(beginOf(0), beginOf(1), goal, wait) : state.at(vec2(0, 0))
  const other = first ? vec4(chance(told.week * 23.1 + told.context * 7.3) * BREATHS, 0, 0, 0) : state.at(vec2(1, 0))
  const quick = 0.5 * dt
  const risen = toward(was.b, goal, quick, dt / 1.5)
  const stood = toward(was.a, wait, quick, dt / 2.5)
  const cold = was.r + dt * risen * paceOf(0)
  const amber = was.g + dt * risen * paceOf(1)
  const breath = other.r + dt * risen * (0.07 + 0.04 * work())
  let hand = max(other.g - dt / 7, 0)

  for (const finger of pointers) hand = max(hand, 1 - clamp(finger.gone, 0, 1) / 7)
  const run = vec4(mod(cold, FAR), mod(amber, FAR), risen, stood)
  const rest = vec4(mod(breath, BREATHS), hand, first ? 0 : min(other.b + dt / 8, 1), fract(other.a + (hand > 0 ? dt / SPAN : 0)))

  return p.cell.x < 0.5 ? run : rest
})
// --- end shared ---

// What the water pass reads of each river, the same all along it: r how far it has run; g how plainly its strokes show;
// b how plainly its standing band shows; a how far out from the well that band has come, in points.
const flow = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const now = state.at(vec2(0, 0))
  const river = p.cell.x
  const day = mode.at(vec2(0, 0)).r
  const strength = strengthOf(river)
  const pool = poolOf(told.week) * river
  // The dial lifts the strokes less than the swells: at its top there is more water moving, and not a harder line.
  const strokes = strength * force() * told.life * (1.3 - 0.3 * told.life) * smoothstep(0, 1, now.b) * (1 - pool) * mix(0.5, 0.52, day) * (0.9 + 0.1 * state.at(vec2(1, 0)).b)
  // The sign of a wait is a state, not a level: it keeps most of its strength in a river that is nearly empty.
  // The still band of a wait, plainer where the bare margin is a narrow one, as the swells are.
  const thin = 1 - smoothstep(270, 420, mix(0.25, composer.x, step(0.001, composer.z - composer.x)) * size.x)
  const stands = mix(0.62, 1, strength) * (1 - 0.35 * pool) * mix(0.5, 0.72, day) * (1 + 0.7 * thin)

  return vec4(mix(now.r, now.g, river), strokes, stands, smoothstep(0, 1, now.a) * (size.x * 1.5 + 400))
})

// 0 over the words' column, 1 from 160 points outside it, by a place across the window in points. Where a margin is
// thin, as in a small window, 1 comes sooner, at 0.45 of the margin, so the water there is not left still. The
// dial's upper half brings the life a little nearer to the words, its lower half keeps it farther off.
const beside = (x: number): number => {
  const known = step(0.001, composer.z - composer.x)
  const left = mix(0.25, composer.x, known) * size.x
  const right = mix(0.75, composer.z, known) * size.x
  const most = 190 - 30 * told.life
  const before = (left - x) / clamp(left * 0.45, 60, most)
  const after = (x - right) / clamp((size.x - right) * 0.45, 60, most)

  return clamp(max(before, after), 0, 1)
}

// ---- The wake. ----

// A hand that goes one way has as much way as speed. Where its speed is far more than its way it rubs: it goes to and fro
// over one place. By day, when the fine threads are dark on a light ground, a thread that followed it whole would lie on
// one spot twice in each to and fro, and the spot would flash. So by day the threads heed three tenths of such a hand,
// and a press it makes in passing rings with a tenth of its ring. By night, when they are pale and turn a spot less, they
// heed half of it, and its press rings with a quarter. One stroke, and a hand held still or with the small tremble
// a hand has, they heed whole, and its presses ring whole. This is the share of a rub they do not heed.
const ignored = (): number => mix(0.5, 0.7, mode.at(vec2(0, 0)).r)
// Three texels a pointer, one over the other.
// Row 0: r and g the way its hand has gone of late, in points a second across and up, eased over a third of a second; b
// its speed, eased alike; a how much it rubs, 0 to 1, which wears off over a second and a half, so that the first stroke
// of the next rub is met as this one was.
// Row 1: r and g where the pointer is; b its age, below 0 where there is none; a how long its hand has been there.
// Row 2: r and g where its hand was a frame ago; b how much it is there, 0 to 1; a how much of a ring its press makes.
//
// One mouse is one hand. A press ends the pointer that hovered and starts a new one, and so does its end: the new one
// takes over all its hand had, and the one that ended lets the threads go, since the hand has left that place. A pointer
// whose hand is gone lets them go over half a second. The place a pointer has in the list changes, so its own texels of
// the frame before are found by its age and by where it was.
const HANDOVER = 0.1
const hands: Buffer = buffer({ size: [4, 3], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const nth = p.cell.x
  if (nth >= pointerCount) return vec4(0, 0, -9, 0)
  const hand = pointer(nth)
  let from = nth
  let near = 1000000
  let isLeft = 0

  for (let i = 0; i < pointerCount; i++) {
    const other = pointer(i)
    const off = length(vec2(other.at - hand.at))
    // The pointer that ended as this one came: the nearest, and of two at one place the later.
    if (hand.age <= 0 && i < nth && other.gone > 0 && other.gone < HANDOVER && off <= near) {
      near = off
      from = i
    }
    if (hand.gone > 0 && i > nth && abs(other.age - hand.gone) < HANDOVER) isLeft = 1
  }
  const isNew = hand.age <= 0 && from === nth
  const old = pointer(from)
  let best = 1000000
  let slot = 0

  for (let i = 0; i < 4; i++) {
    const place = hands.at(vec2(i, 1))
    const off = abs(place.b + dt - old.age) + length(vec2(place.rg - old.was)) / 1000
    if (off < best) {
      best = off
      slot = i
    }
  }
  const start = vec2(from === nth ? hand.was : old.at)
  const since = isNew ? 0 : hands.at(vec2(slot, 1)).a + dt
  const went = vec2((hand.at - start) / max(dt, 0.001))
  const was = isNew ? vec3(0, 0, 0) : vec3(hands.at(vec2(slot, 0)).rgb)
  const now = vec3(was + (vec3(went, length(went)) - was) * (1 - exp(-dt * 3)))
  const rubbed = isNew ? 0 : hands.at(vec2(slot, 0)).a - 0.7 * dt
  const rubs = max(smoothstep(0.2, 0.45, (now.z - length(now.xy)) / (now.z + 40)), rubbed)
  // A hand that rushes through hardly parts the water, so a scrub back and forth does not make it flicker. One that rubs
  // is taken at its eased speed, so that the threads do not leap to it each time it rests at a turn.
  const calm = 1 / (1 + pow2(mix(length(went), max(length(went), now.z), rubs) / 260))
  const live = smoothstep(0, 0.3, since) * (1 - smoothstep(0, 0.5, hand.gone)) * (1 - isLeft) * mix(1, 0.5, hand.over) * calm

  if (p.cell.y < 0.5) return vec4(now, rubs)
  if (p.cell.y < 1.5) return vec4(hand.at, hand.age, since)

  return vec4(start, live, hand.age <= 0 ? pow2(1 - ignored() * rubs) : hands.at(vec2(slot, 2)).a)
})

// What the way the threads went past a place in a frame counts for. A thread that swings to and fro over a spot turns it
// twice each time it goes over, light and then dark, as one that goes on over it does, and it needs only its own width for
// that, some 3 points. So by night the first TURN points the threads go after they turned back count for more: for
// themselves, and TURN_COST times that beside it. One way over the spot after a turn back then counts for about 6 points,
// half of MOST_BY_NIGHT. The rest of their way counts once. By day they heed less of a hand that goes to and fro
// (`ignored`), and all of their way counts once.
// r: how far they have gone since they turned, in points, up above 0 and down below it, never past TURN / 2. g: what the way
// counts for, in points.
const TURN = 2
const TURN_COST = 1.5
const counted: Buffer = buffer({ scale: 0.22, float: 16, filter: 'nearest' }, (p: Pixel) => {
  const way = wake.at(p.cell).a
  const was = counted.at(p.cell).r
  const since = clamp(was + way, -TURN / 2, TURN / 2)

  return vec4(since, abs(way) + TURN_COST * abs(since - was) * (1 - mode.at(vec2(0, 0)).r), 0, 0)
})
// How far the threads have gone past each place of late, in points as `counted` has them, up and down alike, whoever moved
// them. It is kept by the place and not by the hand, so it holds through a rest, a press and a new pointer.
// r: in the running span of SPAN seconds; g and b: in the span before it and in the one before that. a: how clear of
// labels it is there.
const past: Buffer = buffer({ scale: 0.22, float: 16, filter: 'linear' }, (p: Pixel) => {
  const was = past.at(p.cell)
  const way = counted.at(p.cell).g
  const isNext = state.at(vec2(1, 0)).a < dt / SPAN
  const spans = isNext ? vec3(way, was.r, was.g) : vec3(was.r + way, was.g, was.b)

  return vec4(spans, clearOfLabels(p.uv))
})
// The farthest the threads may go past one place within about two spans, 1.4 seconds, in distances from one fine thread to
// the next. A spot turns dark and light once for each thread that goes past it, so this holds how often it turns: two
// threads that go on over it are four turns. A slow first crossing takes nearly all of it. A way back soon after it gets
// what is left, and has all of it again once the first has passed out of the two spans. The nearer to the end of it, the
// slower the threads go, and where it is spent they stand, their drift and their way to rest with them.
const MOST = 2
// And by night never farther than this, in points as `counted` has them. A thread is as wide in every window and at every
// level, but in a full river the threads stand far apart, the farthest in a tall window, and two distances there would
// leave one thread room to swing over a spot many times. One way over the spot after a turn back is two turns for about 6
// points, so this is room for two such ways, and not for the three that seven turns within a second would take. A thread
// that swings on one side of the spot turns it once for each way, and seven such ways have under a point each, too little
// for a turn.
const MOST_BY_NIGHT = 12
// How many fine threads stand in each half of a river: six in the cold water, four in the narrower amber.
const strandsOf = (river: number): number => mix(6, 4, river)

// What a pointer does to the water, carried downstream and gone in a few seconds. The hand itself sets the water going
// here, so a wake drifts in a resting picture too; while Claude waits it drifts slower.
// r: how far the threads are pushed aside there, in points, across the river (up is positive).
// g: how plainly the stream's fine threads show there, 0 to 1. b: a press's one ring. a: how far the threads went past
// this place in this frame, in points, as far as it shows (up is positive; `counted` and `past` add it up).
const wake: Buffer = buffer({ scale: 0.22, float: 16, filter: 'linear' }, (p: Pixel) => {
  const t = p.uv.x
  const down = (1 - p.uv.y) * 1000
  const river = step(520, down)
  const slope = slopeOf(t, river)
  const level = 1 / sqrt(1 + slope * slope)
  // Downstream on the screen, y up; and across, to its left (up).
  const along = vec2(level, -slope * level)
  const over = vec2(slope * level, level)
  const half = max(widthOf(t, river), 1)
  const s = clamp((down - courseOf(t, river)) / half, -1, 1)
  const pace = mix(34 + 26 * told.context, 40 - 24 * told.week, river) * (0.8 + 0.2 * work()) * mix(1, 0.4, told.ask) * (1 - 0.6 * s * s)
  const was = wake.sample(vec2(p.uv - (along * pace * dt) / size))
  // Each dies away and then ends: a small steady loss brings it to nothing, so the picture comes to rest.
  let push = sign(was.r) * max(abs(was.r) * exp(-dt / 2.2) - 0.15 * dt, 0)
  let lined = max(was.g * exp(-dt / 1.8) - 0.01 * dt, 0)
  let ring = 0
  // The finger is as wide as the stream allows.
  const wide = clamp((half * level * size.y) / 2200, 5, 15)
  // What it stirs is broader than what it parts, so that a narrow stream answers a hand that passes close by.
  const broad = max(wide, 13)
  // How fast the threads follow a hand: at the rate the river's colors allow (`inks`, the upper row).
  const follow = 1 - exp(-dt * mix(3.6, 2.8, inks.at(vec2(river, 1)).a))
  const deaf = ignored()
  // A push shows less toward the banks (`within` in the picture), so it counts for less there. What is left of the way
  // the threads may go is taken over a fifth of a second; the oldest span is let go little by little.
  const inside = 1 - s * s
  const shows = max(inside * smoothstep(0, 0.6, inside), 0.1)
  const spans = past.at(p.cell)
  const spent = spans.r + spans.g + spans.b * (1 - state.at(vec2(1, 0)).a)
  const most = min((MOST * half * level * size.y) / 1000 / strandsOf(river), mix(MOST_BY_NIGHT, 1000, mode.at(vec2(0, 0)).r))
  const unspent = max(most - spent, 0)
  const room = (unspent * (1 - exp(-dt * 5))) / shows
  const here = wake.at(p.cell).r

  let nth = 0
  for (const finger of pointers) {
    const hand = hands.at(vec2(nth, 2))
    const live = hand.b
    const start = vec2(hand.rg)
    const stretch = vec2(finger.at - start)
    const share = clamp(dot(vec2(p.point - start), stretch) / max(dot(stretch, stretch), 0.01), 0, 1)
    const off = vec2(p.point - start - stretch * share)
    const far = length(off)
    const across = dot(off, over)
    const ahead = dot(off, along)
    // Around a round thing a stream's threads part by this much (never so much that they fold), and by a slow sway
    // behind it.
    const girth = wide * wide * 2.6
    const parted = (across * girth) / (far * far + girth)
    const sway = 4 * sin(hands.at(vec2(nth, 1)).a * 4.4) * exp(-far / (wide * 1.5)) * smoothstep(0, wide * 1.5, ahead)
    const near = exp(-(far * far) / (wide * wide * 9))
    const hold = near * live * follow * (1 - deaf * hands.at(vec2(nth, 0)).a)

    nth += 1
    push += (parted + sway - push) * hold
    // Around it the fine threads of the stream come out, and drift off with the water. Held to a height: no pile.
    lined = max(lined, exp(-(far * far) / (broad * broad * 22)) * live)
    // One ring a press, carried with the water, gone in under a second.
    const from = vec2(p.point - finger.at - along * pace * finger.age)
    const left = clamp(1 - finger.age / 0.95, 0, 1)
    ring = max(ring, finger.down * hand.a * left * left * mix(1, 0.5, finger.over) * exp(-pow2((length(from) - 8 - 62 * finger.age) / 5)))
  }

  const way = clamp(push - here, -room, room)

  return vec4(here + way, lined, ring, way * shows)
})

// ---- The picture. ----

const view = picture(() => vec4(0, 0, 0, 0))

const water = shapes(
  // The two rivers at their fullest fill 0.164 of a window; a strip is as wide as the water that is there, and with
  // nothing going on there is no strip at all.
  { count: (SEGMENTS + 1) * 2, instances: 2, cover: 0.175, draw: 'strip', blend: 'over' },
  (corner: number, river: number) => {
    const column = floor(corner / 2)
    const side = mod(corner, 2) * 2 - 1
    const t = column / SEGMENTS
    const half = widthOf(t, river)
    const y = 1 - (courseOf(t, river) + half * side) / 1000
    const far = reach.at(vec2(column, 0))
    const quiet = beside(t * size.x)
    const come = mix(far.x, far.y, river)
    const level = mix(far.z, far.w, river)
    const now = state.at(vec2(0, 0))
    const later = state.at(vec2(1, 0))
    const going = max(max(now.b * told.life, now.a), later.g)
    const day = mode.at(vec2(0, 0)).r

    // Half the water's width here, in points, square across the stream.
    const deep = (half * size.y * level) / 1000
    // Close to the well the threads run together: nothing is drawn on them there. And behind the words no stroke, no
    // band and no fine thread is drawn; what crosses there is the soft swell alone.
    // Where the bare margin is a narrow one, as in a small window, the little water there is runs more plainly.
    const thin = 1 - smoothstep(270, 420, mix(0.25, composer.x, step(0.001, composer.z - composer.x)) * size.x)
    const line = smoothstep(0.08, 0.92, quiet) * smoothstep(0.015, mix(0.11, 0.07, thin), t) * smoothstep(1, 4, deep)

    // The swells, told here at the middle of the water and at its sides.
    const ran = mix(now.r, now.g, river) / FAR
    const body = strengthOf(river) * force() * smoothstep(0, 1, now.b) * mix(0.46, 0.55, day) * (0.9 + 0.1 * later.b) * smoothstep(1, 5, deep)
    // Behind the words it is a haze of a tenth of that by night and next to nothing by day, and the dial never lifts it.
    const plain = mix(min(told.life, 1) * mix(0.1, 0.02, day), dial() * (1 + 0.8 * thin), quiet)
    const pool = poolOf(told.week) * river
    const middle = swellAt(come, ran, river, 0) * body * plain * (1 - pool)
    const sides = swellAt(come, ran, river, 1) * body * plain * (1 - pool)
    // Where the week has run down to pools the current all but stops, and each pool breathes by itself, slowly, in two
    // breaths of no common measure. The breath stays out from behind the words: a pool's rim is steep in the drawing.
    const slow = 1.7 * sin(2 * PI * fract((later.r / BREATHS) * 47 + poolAt(t) * 0.31))
    const turn = 2 * PI * fract(later.r + poolAt(t) * 0.382) + slow
    const other = 2 * PI * fract((later.r / BREATHS) * 377 + poolAt(t) * 0.23) - slow
    const breath = pool * (sin(turn) + 0.7 * sin(other)) * body * 1.25 * dial() * quiet

    if (isTold(river) < 0.01 || going < 0.001) return { hide: true }

    // The amber river's way from the well is told below zero, so that one number says both how far and which river.
    return { at: vec2(t * 2 - 1, y * 2 - 1), a: vec4(side, deep, (come + 1) * (1 - 2 * river), level), b: vec4(line, middle + breath, sides, rime.at(vec2(0, 0)).r * (1 - river)) }
  },
  (spot: Spot) => {
    const river = step(spot.a.z, 0)
    const far = abs(spot.a.z) - 1
    const line = spot.b.x
    const ink = inks.at(vec2(river, 0))
    const deep = inks.at(vec2(river, 1)).rgb
    const own = flow.at(vec2(river, 0))
    const s = spot.a.x
    const half = max(spot.a.y, 0.5)
    const inside = 1 - s * s
    const stir = wake.sample(spot.uv)
    const free = past.sample(spot.uv).a * clearOfBank(s, river)
    // What a hand does dies well before the banks, so no bank moves and the labels that stand on them are not reached.
    const within = inside * smoothstep(0, 0.6, inside) * free
    const push = stir.r * within * mix(0.4, 1, line)
    const from = s + push / half
    // The drawn threads are bent by drawing the water again from where it came, never from past the window's edge.
    const bent = smoothstep(0.15, 0.8, abs(push))
    const there = spot.uv.y - push / max(spot.a.w, 0.3) / size.y
    const under = scene.sample(vec2(spot.uv.x, clamp(there, 0.004, 0.996)))

    // Before rime can stand at the cold river's banks all that runs draws in to the middle of the water.
    const open = mix(inside, max(1 - s * s * 3.2, 0), spot.b.w) * free

    // Three lanes, the drawn threads: the middle of the water and half way to each bank.
    const lane = floor(from / LANE + 0.5)
    const wide = clamp(half * 0.15, 1.8, 4.5)
    const body = pow2(max(1 - pow2(((from - lane * LANE) * half) / wide), 0)) * step(abs(lane), 1.5)
    // The middle of a stream is quicker than its sides. The three lanes are set a third of a stroke apart, so their
    // strokes do not gather in one place.
    const place = (far - own.r * (1 - abs(lane) / 8)) / RUN + lane * 0.34 + river * 0.45
    const draw = chance(mod(floor(place), 64) * 7.1 + lane * 3.3 + river * 40)
    // A stroke comes on slowly at its head, downstream, and trails off behind, over the whole of its stretch.
    const u = fract(place)
    const stroke = smoothstep(0, 0.6, u) * smoothstep(1, 0.7, u)
    const lit = smoothstep(-0.09, 0.09, draw - 1 + running())
    const strokes = body * stroke * lit * line * own.g

    // While Claude waits the water stands: one still band, wide and soft, in the middle of each river, drawn out from
    // the well.
    const band = pow2(max(1 - pow2((from * half) / clamp(half * 0.62, 4, 13)), 0))
    const stands = band * smoothstep(0, 400, own.a - far) * line * own.b

    // The stream's fine threads, seen only where a finger stirs it.
    const strands = strandsOf(river)
    const fine = (abs(fract(from * strands + 0.5) - 0.5) * half) / strands
    // Right at the finger the water is drawn wide: no thread shows there.
    const drawnOut = clamp((fwidth(from) * half) / px * 1.6 - 0.5, 0, 1)
    const threads = pow2(max(1 - pow2(fine / 1.5), 0)) * smoothstep(1.5, 3, half / strands) * stir.g * drawnOut
    // By day a soft wash of pigment lies under them, as wide as what the finger stirs.
    const touch = within * (threads * line * mix(0.8, 0.72, ink.a) + stir.g * line * 0.4 * ink.a + stir.b * 0.36 * mix(0.15, 1, line))

    const swell = mix(spot.b.y, spot.b.z, s * s) * open
    // What adds up is bent over, never cut off: a crest under a stroke has no flat top and never hides the water.
    const lift = max((strokes + stands) * open + max(swell, 0) + touch, 0)
    const crest = min(lift / (1 + 0.9 * lift), 0.62)
    const trough = max(-swell, 0) / (1 + 1.1 * max(-swell, 0))
    const alpha = crest + trough * (1 - crest)

    // Where the drawing itself has no pixel (a cut column at the window's side) the redrawn water has none either.
    return vec4(vec3(under.rgb * bent * (1 - alpha) + ink.rgb * crest + deep * trough * (1 - crest)), under.a * bent * (1 - alpha) + alpha)
  },
)

export default shader({ fps: 30, passes: [mode, inks, rime, reach, state, flow, hands, counted, past, wake, view, water] })
