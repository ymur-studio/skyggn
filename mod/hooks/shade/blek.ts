// The layer of blek: a shader the app plays over the drawing (../look/blek.ts), in which the ink is carried about by the
// water while there is work.
//
// The Svg under this file is the whole truth: both inks, how far down each stands, the labels. The shader draws no line
// and brings no color of its own: it keeps, for each place in the window, how far the water there has been carried
// (`water`), and shows the drawing's own ink from where it came. So the lines drift while Claude works and fold under a
// hand, and nothing is brighter than the drawing but the sign of a wait, by night. Over each ink's lower edge, its front,
// the water is held nearly still, since the front is the reading; under it, in clear water, and behind the words nothing
// is carried at all. While Claude waits for the person the water stands, and a broad soft band of each ink settles over
// its front. With no work, no wait and no pointer the water comes home, the layer draws nothing and the picture rests. A
// label is never touched.
//
// Claude Code 2.1.318 has no types for this module: so each import stands on one line under a ts-ignore, and every
// parameter is typed.
// @ts-ignore
import { PI, abs, buffer, clamp, composer, cos, dot, dt, exp, first, fract, fresh, length, log, max, min, mix, mod, picture, pointers, scene, shader, sin, size, smoothstep, sqrt, step, values, vec2, vec3, vec4 } from 'claude-code/shader'
// @ts-ignore
import type { Buffer, Pixel } from 'claude-code/shader'

// The Backdrop hook sends these (`valuesOf` in ./index.ts). context and week are the shares the drawing draws (`levels`
// in ../look/blek.ts), ctxOn and weekOn are 0 while a level is not told; busy is how much is going on in the session;
// ask is 1 while Claude waits for the person; labels is where the labels stand, which this layer has no use for, since it
// finds them in the drawing itself (`words`); life is the dial for what moves by itself: 0 none of it, 2 the most.
const told = values({ context: [0, 1], week: [0, 1], ctxOn: [0, 1], weekOn: [0, 1], busy: [0, 1], ask: [0, 1], labels: [0, 8], life: [0, 2] })

// ---- NUMBERS COPIED FROM THE DRAWING, since a shader takes nothing from another file. Each names what it copies in
// ../look/blek.ts; scripts/specs/shade.spec.mjs holds this block against that file. ----
// blek.ts, DEEP: how far down an ink stands, as a share of the window's height.
const deepOf = (share: number): number => 0.04 + 0.79 * share
// ---- END OF THE COPIED NUMBERS. ----

// The last row or column of a drawing can be half a pixel of nothing, which would pass for a word and for a dark ink:
// everything here reads the drawing from five points inside its border.
const inside = (uv: vec2): vec2 => clamp(uv, vec2(5 / size), vec2(1 - 5 / size))
const lumaAt = (uv: vec2): number => dot(scene.sample(uv).rgb, vec3(0.3, 0.6, 0.1))

// ---- The labels, found once for each start. ----

// What is sharp is a word. The ink is soft everywhere, so a place where the picture steps by much within a point or so
// is a label's, wherever the labels stand and whatever they say. A thin pale letter steps by no more than the ink's own
// lines do: such a fainter step is a word's only close to a sure one. r is the sure step here, g the fainter one. One
// cell for some 10 points.
const GRID = 170
const ROWS = 84
const sharp = buffer({ size: [GRID, ROWS], once: true }, (p: Pixel) => {
  let most = 0

  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 5; i++) {
      const at = inside(vec2((p.cell + (vec2(i, j) + 0.5) / 5) / vec2(GRID, ROWS)))
      const here = lumaAt(at)

      most = max(most, max(abs(lumaAt(vec2(at + vec2(1.4, 0) / size)) - here), abs(lumaAt(vec2(at + vec2(0, 1.4) / size)) - here)))
    }
  }

  return vec4(smoothstep(0.08, 0.1, most), smoothstep(0.03, 0.05, most), 0, 1)
})
// The letters: every sure step, and each fainter one close to a sure one. Close is eight cells across and two up or down,
// since words lie in lines.
const letters = buffer({ size: [GRID, ROWS], once: true }, (p: Pixel) => {
  let sure = 0
  for (let j = -2; j <= 2; j++) {
    for (let i = -8; i <= 8; i++) sure = max(sure, sharp.at(vec2(p.cell + vec2(i, j))).r)
  }
  const here = sharp.at(p.cell)

  return vec4(max(here.r, here.g * sure), 0, 0, 1)
})
// The labels' room: what was found, spread with a soft fall over about 60 points, across and then up.
const REACH = 6
const across = buffer({ size: [GRID, ROWS], once: true }, (p: Pixel) => {
  let most = 0
  for (let i = -REACH; i <= REACH; i++) most = max(most, letters.at(vec2(p.cell + vec2(i, 0))).r - abs(i) / (REACH + 1))

  return vec4(most, 0, 0, 1)
})
const words = buffer({ size: [GRID, ROWS], once: true }, (p: Pixel) => {
  let most = 0
  for (let i = -REACH; i <= REACH; i++) most = max(most, across.at(vec2(p.cell + vec2(0, i))).r - abs(i) / (REACH + 1))

  return vec4(most, 0, 0, 1)
})

// ---- The colors, read once. ----

// 1 in a light window, 0 in a dark one: the picture is read low in the clear water at three places, of which two decide.
const mode = buffer({ size: [1, 1], once: true }, () => {
  const votes = step(0.25, lumaAt(vec2(0.5, 0.06))) + step(0.25, lumaAt(vec2(0.3, 0.06))) + step(0.25, lumaAt(vec2(0.7, 0.06)))

  return vec4(step(1.5, votes), 0, 0, 1)
})
// The ink's own color for each place across, read from the very top of the drawing, where it always stands.
const ink = buffer({ size: [64, 1], once: true }, (p: Pixel) => vec4(scene.sample(inside(vec2(p.uv.x, 1))).rgb, 1))

// ---- What goes on. ----

// The water's pace: none with nothing at work or while Claude waits, and about half again as much for several agents as
// for one Claude at work.
const paceNow = (): number => ((2.36 * told.busy) / (told.busy + 0.18)) * (1 - told.ask)
// The water's own clock, in seconds at that pace, so a change of pace never jumps it. A start stands at a moment of its
// own, told by the two levels, so that two figures in a row do not open on the same picture. Every turning below goes
// round in a whole number of turns in this many seconds, so the clock can go back to 0 unseen.
const ROUND = 200 * PI
const clock: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  const now = first ? ROUND * fract(sin(told.context * 61.7 + told.week * 23.1 + 0.5) * 43758.5453) : clock.at(vec2(0, 0)).r

  return vec4(mod(now + dt * paceNow(), ROUND), 0, 0, 1)
})
// How far the sign of a wait has come out: it takes two seconds to come and to go, and arrives at 0 and at 1 themselves.
// A start stands at once where a long run stands, since a new figure starts the layer anew while Claude still waits.
const state: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  const wanted = step(0.5, told.ask)
  const was = first ? wanted : state.at(vec2(0, 0)).r

  return vec4(was + clamp(wanted - was, -0.5 * dt, 0.5 * dt), 0, 0, 1)
})

// ---- The water. ----

// Its slow turning, in points a second. Three broad swirls laid over one another; each only turns the water about, so none
// gathers or thins it.
const swirl = (at: vec2, wave: vec2, phase: number, speed: number): vec2 => {
  const s = speed * cos(dot(at, wave) + phase)

  return vec2(vec2(wave.y, -wave.x) * (s / length(wave)))
}
// The dial sets how wide it swings, and neither its pace nor what a hand does.
const width = (): number => told.life * (0.7 - 0.1 * told.life)
const drift = (at: vec2, now: number): vec2 =>
  vec2(
    (swirl(at, vec2(0.0135, 0.0062), 0.31 * now, 7) +
      swirl(at, vec2(-0.0078, 0.0171), 1.9 - 0.27 * now, 6) +
      swirl(at, vec2(0.0226, -0.0148), 4.1 + 0.37 * now, 5)) *
      (paceNow() * width()),
  )

// What was carried comes home in about two seconds.
const HOME = 1.9
// Where a long run at this pace has the water: what the turning of the last seconds has added up to, each moment weighed by
// how much of it is still to come home. Six moments, each of a sixth of the weight.
const settled = (at: vec2, now: number): vec2 => {
  let sum = vec2(0, 0)
  for (let i = 0; i < 6; i++) sum = vec2(sum + drift(at, now + HOME * log(1 - (i + 0.5) / 6) * paceNow()))
  const moved = vec2(sum * (-HOME / 6))
  const far = length(moved)

  return vec2(moved * (max(far - HOME, 0) / max(far, 0.001)))
}

// x and y: how far away the ink seen here came from, in points; z and w: how fast a pointer has it moving.
const water: Buffer = buffer({ scale: 0.1, float: 16 }, (p: Pixel) => {
  const isNew = first || fresh
  const now = clock.at(vec2(0, 0)).r
  const here = isNew ? vec4(settled(p.point, now), 0, 0) : water.sample(p.uv)
  const go = vec2(drift(p.point, now) + here.zw)
  const from = isNew ? here : water.sample(vec2(p.uv - (go * dt) / size))
  let moved = vec2((from.xy - go * dt) * exp(-dt / HOME))
  let speed = vec2(from.zw * exp(-dt / 0.4))

  for (const hand of pointers) {
    const way = vec2(hand.at - hand.was)
    const along = clamp(dot(vec2(p.point - hand.was), way) / max(dot(way, way), 0.01), 0, 1)
    const r = vec2(p.point - hand.was - way * along)
    const near = dot(r, r) / (58 * 58)
    const bell = exp(-near)
    const live = smoothstep(0, 0.3, hand.age) * mix(1, 0.45, hand.over) * (hand.gone > 0 ? 0 : 1)
    // A hand drags the water before it, and the water runs back beside it: a pair of curls, as behind a brush. The water
    // is drawn toward 1.15 times the hand's pace, and of that pace no more than 300 points a second count, or 90 by day.
    // By day a line is dark on a light ground, and a rub that carries it over one spot and back makes the spot flicker:
    // the lower limit carries the line less far, so such a rub flickers less. It does not end every flicker.
    let pace = vec2(way / max(dt, 0.01))
    pace = vec2(pace * min(1, mix(300, 90, mode.at(vec2(0, 0)).r) / max(length(pace), 1)) * 1.15)
    const curl = vec2(pace * (1 - 1.1 * near) + r * (1.1 * dot(pace, r) / (58 * 58)))
    // It draws the water toward its own pace and never adds to it, so rubbing piles nothing up; and it takes near half a
    // second to, so a hand that scrubs back and forth undoes itself in place of shaking the ink.
    const grip = live * (1 - exp(-dt * 2.2))
    speed = vec2(speed * (1 - bell * grip) + curl * bell * grip)
    // A press lets one drop of clear water in: the ink gives way all round, once, and closes.
    const drop = hand.down * smoothstep(0.32, 0.12, hand.age) * mix(1, 0.5, hand.over)
    speed = vec2(speed + r * (drop * bell * 13 * dt))
  }
  const far = length(moved)
  // The last of it comes home at a steady pace, a point a second, so that the water ends still and the app can sleep.
  moved = vec2(moved * (max(min(far, 95) - dt, 0) / max(far, 0.001)))

  return vec4(moved, speed)
})

// ---- What is seen of it. ----

// 0 behind the words, and 1 from 160 points beside them, or from two thirds of the way to the window's edge where that is
// nearer. The prompt box's left and right are the words' own; until the app has measured it, the middle half is taken.
const beside = (x: number): number => {
  const known = step(0.001, composer.z - composer.x)
  const left = mix(0.25, composer.x, known) * size.x
  const right = size.x - mix(0.75, composer.z, known) * size.x
  const before = (left - x) / clamp(left * 0.67, 1, 160)
  const after = (x - size.x + right) / clamp(right * 0.67, 1, 160)

  return smoothstep(0, 1, max(before, after))
}

// The ink a place lies in: the context's on the left, the week's on the right. x how far down it stands and y how far the
// place lies above its front, both in points; z its level; w 0 for one that is not told, of which nothing shows.
const inkAt = (p: Pixel): vec4 => {
  const isLeft = smoothstep(0.58, 0.42, p.uv.x)
  const share = mix(told.week, told.context, isLeft)
  const deep = deepOf(share) * size.y

  return vec4(deep, deep - size.y + p.point.y, share, mix(told.weekOn, told.ctxOn, isLeft))
}
// 0 in the clear water under a front and 1 in the ink over it.
const wet = (over: number): number => smoothstep(-0.03 * size.y, 0.01 * size.y, over)

// What `view` shows is worked out here and in `carried`, on the water's coarse grid, so that a pixel of the picture pays
// for three reads and little else.
//
// The sign of a wait, as it is laid over the picture: a broad band over each front, its middle 70 points above it, or half
// way up a shallower ink. Its color is the ink's own: by day laid twice, by night lighter.
const sign = buffer({ scale: 0.1, float: 16 }, (p: Pixel) => {
  const at = inkAt(p)
  const middle = min(70, 0.5 * at.x)
  const off = (at.y - middle) / (0.8 * middle)
  const free = 1 - smoothstep(0.02, 0.46, words.sample(p.uv).r)
  const day = mode.at(vec2(0, 0)).r
  const laid = exp(-off * off) * wet(at.y) * free * beside(p.point.x) * at.w * smoothstep(0, 1, state.at(vec2(0, 0)).r) * 0.5
  const own = ink.sample(vec2(p.uv.x, 0.5)).rgb

  return vec4(vec3(mix(vec3(own * 1.9), vec3(own * own), day)) * laid, laid)
})

// x and y: how far off the ink seen at a place lies, as a share of the picture; z: how much of the drawing it covers.
const carried = buffer({ scale: 0.1, float: 16 }, (p: Pixel) => {
  // Toward a label the carrying dies away first and only then the answer itself. The other way about, the moved ink and
  // the drawing's own would show through one another as a double line.
  const near = words.sample(p.uv).r
  const free = 1 - smoothstep(0.02, 0.46, near)
  const shown = 1 - smoothstep(0.4, 0.62, near)
  const own = water.sample(p.uv).xy
  // Eased to a sixteenth of the window's shorter side at most, so the picture's read stays near (see `view`).
  const most = 0.0595 * min(size.x, size.y)
  // The band over the front that is held still: 100 points high, or less in shallow ink, and less again at a low level,
  // so that a thin ink still moves. The front itself sways by a point or two, along and up or down. Under it nothing moves.
  const at = inkAt(p)
  const band = mix(max(0.25 * at.x, 30), min(0.45 * at.x, 100), smoothstep(0.35, 0.45, at.z))
  const loose = smoothstep(0.7 * band, 1.3 * band, at.y)
  const held = vec2(mix(0.08, 1, loose), mix(0.04, 1, loose))
  const eased = vec2((own / sqrt(1 + dot(own, own) / (most * most))) * held * (free * beside(p.point.x) * at.w * wet(at.y)))
  // Nothing where the ink is where the drawing has it, whole from a little over a point on. A line is some seven points
  // wide and soft, so within that the moved ink and the drawing's own never show as two.
  const cover = smoothstep(0.2, 1.2, length(eased)) * shown

  // Never from the picture's border, whose last half pixel can be nothing. The outermost cell's middle lies five points
  // inside, and what is held to ten there is held to five at the border itself.
  return vec4((clamp(vec2(p.point + eased), vec2(10), vec2(size - 10)) - p.point) / size, cover, 1)
})

const view = picture((p: Pixel) => {
  const now = carried.sample(p.uv)
  const over = sign.sample(p.uv)
  // The clamp changes nothing (`carried` keeps under it): it tells the engine's cost count that the read stays near,
  // which is what keeps the picture at its sharpest.
  const seen = scene.sample(vec2(p.uv + clamp(now.xy, -0.06, 0.06))).rgb
  const cover = now.z * (1 - over.w)

  return vec4(seen * cover + over.rgb, cover + over.w)
})

export default shader({ fps: 30, passes: [sharp, letters, across, words, mode, ink, clock, state, water, sign, carried, view] })
