// The layer `snowfall`: a shader the app plays over the drawing of an idea its entry in ./index.ts names, in which it snows
// while the session works.
//
// The Svg under this file is the whole truth. Soft flakes fall, many small and a few large, more of them and faster with
// more agents. A hand moves those near it aside a little. While Claude waits for the person the snow hangs still, its
// flakes a little larger and softer. After a turn a last few flakes start within about a second, then none does, and
// those in the air thin out where they fall; with nothing going on it draws nothing and the picture rests. By night a
// flake is nearly white; by day it is the cool shade of the ground it lies on, and paler than a ground that is deep
// itself. No label is touched (the letters are found in the picture), a flake thins as it comes near one, and only the
// smaller flakes cross the words, faintly.
//
// Claude Code 2.1.318 has no types for this module: so each import stands on one line under a ts-ignore, and every
// parameter is typed.
// @ts-ignore
import { abs, buffer, clamp, composer, dot, dt, exp, first, floor, fract, length, max, min, mix, picture, pointers, px, scene, shader, shapes, sin, size, smoothstep, step, values, vec2, vec3, vec4 } from 'claude-code/shader'
// @ts-ignore
import type { Buffer, Pixel, Spot } from 'claude-code/shader'

// The Backdrop hook sends these (`valuesOf` in ./index.ts): busy is how much is going on in the session; ask is 1 while
// Claude waits for the person.
const told = values({ busy: [0, 1], ask: [0, 1] })

// --- shared: letters ---
// The letters, found once in the picture itself, so they are found wherever a drawing sets them. A drawing is soft: where
// it steps by much within a point or so, a word or a sign stands. One texel is a square of 10 points in every window, and
// holds the most of the steps along four rows and four columns of it, close enough together that no thin line falls
// between two of them. A thin pale letter steps by no more than a drawing's own lines do: so r is the sure step, and g a
// fainter one, both in whole steps of 255.
//
// Where a pixel is wider than a point, a thin line reads far fainter: it is averaged with the ground beside it, and the
// two places of a step lie within one pixel. So a is a step half as strong as g's. No buffer is told how wide the picture's
// pixels are, but the picture shows it: between the middles of two pixels it is one straight slope. So b counts, at the
// sure steps, the clear slopes of 1.1 points that are straight, less a fifth of them all: by chance fewer are.
const lumaAt = (uv: vec2): number => dot(scene.sample(uv).rgb, vec3(0.3, 0.6, 0.1))
const whole = (lane: number): number => floor(lane * 255 + 0.5) / 255
const sharp = buffer({ scale: 0.1, once: true, float: 16, filter: 'mipmap' }, (p: Pixel) => {
  let most = 0
  let straight = 0
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 8; i++) {
      const long = (i - 3.5) * 1.25
      const wide = (j - 1.5) * 2.5
      for (const [x, y, across, up] of [[long, wide, 1, 0], [wide, long, 0, 1]] as const) {
        const from = clamp(vec2(p.uv + vec2(x, y) / size), vec2(5 / size), vec2(1 - 5 / size))
        const way = vec2(vec2(across, up) / size)
        const start = lumaAt(from)
        const slope = lumaAt(vec2(from + way * 1.1)) - start
        const bend = abs(lumaAt(vec2(from + way * 0.55)) - start - slope / 2)
        most = max(most, abs(lumaAt(vec2(from + way * 1.4)) - start))
        straight += step(0.06, abs(slope)) * (step(bend, 0.03 * abs(slope)) - 0.205)
      }
    }
  }
  const sure = whole(smoothstep(0.08, 0.1, most))

  return vec4(sure, whole(smoothstep(0.03, 0.05, most)), (sure * straight) / 64, smoothstep(0.015, 0.025, most))
})
// Every sure step is a letter's, and a fainter one is where a sure one is close: eight cells across or two up or down,
// since words lie in lines. Where a pixel is wider than a point, which the slopes of the whole window tell together, the
// faintest one is a letter's too where it carries one, as the ray does that a label stands on: straight under a sure step
// and no more than 14 cells from it, with steps in every cell between.
const crisp = buffer({ scale: 0.1, once: true }, (p: Pixel) => {
  let sure = 0
  for (let j = -2; j <= 2; j++) {
    for (let i = -8; i <= 8; i++) sure = max(sure, whole(sharp.at(vec2(p.cell + vec2(i, j))).r))
  }
  const here = sharp.at(p.cell)
  let carries = 0
  let holds = here.a
  for (let j = 1; j <= 14; j++) {
    const next = sharp.at(vec2(p.cell + vec2(0, j)))
    carries = max(carries, min(holds, next.r))
    holds = min(holds, next.a)
  }
  let straight = 0
  let stands = 0
  for (let j = 0; j < 10; j++) {
    for (let i = 0; i < 16; i++) {
      const some = sharp.sample(vec2((i + 0.5) / 16, (j + 0.5) / 10), 3)
      straight += some.b
      stands += some.r
    }
  }
  const isWide = clamp((400 * straight) / max(stands, 0.001) + 2, 0, 1)

  return vec4(max(max(whole(here.r), whole(here.g) * sure), carries * isWide), 0, 0, 1)
})
// Their room: 1 at a letter and some 30 points round its ink, so that the soft ground a label stands on and the ray one
// hangs from lie in it too, and 0 from some 63 points on.
const room = buffer({ scale: 0.1, once: true }, (p: Pixel) => {
  let most = 0
  for (let j = -6; j <= 6; j++) {
    for (let i = -6; i <= 6; i++) most = max(most, crisp.at(vec2(p.cell + vec2(i, j))).r * (1 - length(vec2(i, j)) / 6.5))
  }

  return vec4(smoothstep(0.03, 0.37, most), 0, 0, 1)
})
// --- end shared ---

// --- shared: beside ---
// 0 over the words' column, 1 from 160 points outside it, by a place across the window in points. In a thin margin 1
// comes sooner, at 0.45 of it, and never sooner than at 60 points. Before the app has measured the prompt box the
// middle half of the window stands for the column.
const beside = (x: number): number => {
  const known = step(0.001, composer.z - composer.x)
  const left = mix(0.25, composer.x, known) * size.x
  const right = mix(0.75, composer.z, known) * size.x

  return clamp(max((left - x) / clamp(left * 0.45, 60, 160), (x - right) / clamp((size.x - right) * 0.45, 60, 160)), 0, 1)
}
// --- end shared ---

// --- shared: day ---
// The page a drawing lies on, read once at three places of it: its color, and in alpha whether it is day, 0 in a dark
// window and 1 in a light one. Two of the three decide, and the color is that of the places that agree.
const mode = buffer({ size: [1, 1], once: true, float: 16 }, () => {
  let votes = 0
  let dim = vec3(0, 0, 0)
  let lit = vec3(0, 0, 0)
  for (const [x, y] of [[0.5, 0.52], [0.3, 0.5], [0.7, 0.5]] as const) {
    const isLit = step(0.25, lumaAt(vec2(x, y)))
    const here = scene.sample(vec2(x, y)).rgb
    votes = votes + isLit
    dim = vec3(dim + here * (1 - isLit))
    lit = vec3(lit + here * isLit)
  }
  const day = step(1.5, votes)

  return vec4(vec3(mix(vec3(dim / max(3 - votes, 1)), vec3(lit / max(votes, 1)), day)), day)
})
// --- end shared ---

// --- shared: arrive ---
// One step from a number toward another, never past it, so that it arrives and stands still.
const toward = (was: number, goal: number, down: number, up: number): number => was + clamp(goal - was, -down, up)
// --- end shared ---

// --- shared: begin ---
// Where what moves begins, 0 to 1, chosen by the picture's own light at 48 fixed places, 3 to 9 and 81 to 87 percent
// across the window wherever the words' column stands, close enough together that a level a few percent on changes some
// of them: another figure is another picture, so two starts do not look alike.
const beginOf = (): number => {
  let sum = 0
  for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 6; i++) sum = sum + lumaAt(vec2(0.03 + 0.032 * i + step(3, i) * 0.682, 0.07 + 0.115 * j + 0.017 * i)) * (41.3 + 7.9 * i + 5.3 * j)
  }

  return fract(sum)
}
// --- end shared ---

// The weather, two texels. The first: x how far the snow has fallen, in seconds at the plain pace; y how much snow there
// is, 0 to 1, somewhat under half of it with one agent, all of it at four, and in a wait at least nearly half; z the
// pace. The second: x where the fall stood when the last work or wait ended, y how much of the snow that began after
// that may show, z how far the flakes have taken their hanging form, 1 in a wait. The app eases what a layer is told and
// never quite ends, so the last fiftieth of the work counts as none. A start stands at once where a long run stands.
const state: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const work = max(told.busy - 0.02, 0) / 0.98
  const works = step(0.0001, work)
  const wait = step(0.5, told.ask)
  const goes = max(works, wait)
  const much = max(works * (0.22 + 0.78 * work), 0.45 * wait)
  const sky = first ? vec4(beginOf() * 900, much, (1 + work) * works * (1 - wait), 0) : state.at(vec2(0, 0))
  const last = first ? vec4(sky.x, 1, wait, 0) : state.at(vec2(1, 0))
  // With several agents it falls up to twice as fast. In a wait it slows to a stand within a second and a half. After
  // the work it keeps the pace it has: the way down is slow, since what is told of the work ebbs for a second first.
  const quick = mix(sky.z, (1 + work) * (1 - wait), goes)
  const pace = toward(sky.z, quick, dt * mix(0.125, 1.4, wait), dt * 0.9)
  const fallen = sky.x + dt * pace
  if (p.cell.x < 0.5) return vec4(fallen, toward(sky.y, much, dt / 7, dt / 2), pace, 0)

  // The mark of the last end moves on with the fall once all that began since shows again.
  const all = toward(last.y, goes, dt / 0.5, dt / 2)
  // The hanging form comes over the second and a half in which they slow down, and goes as they start to fall again. When
  // a wait ends with no work after it, they keep it while they thin out.
  const hangs = toward(last.z, mix(last.z, wait, goes), dt / 1.5, dt / 1.5)
  return vec4(mix(last.x, fallen, goes * step(0.9999, all)), all, hangs, 0)
})

// How far the hands have moved the air, one texel for some 17 points: x and y how far a flake is moved there, in points.
// It goes seven tenths of the way to what the hands ask in half a second and arrives within two, so that a hand rubbed to
// and fro holds the snow aside and does not throw it over one spot again and again. A hand that rushes through hardly
// moves it. A click ends a pointer and begins another at the same place: so the pushes of all pointers together count as
// one hand's, and a click does not double the push. Within 40 points of a hand the push falls off to nothing at its
// middle, so a flake there is not thrown from one side of the hand to the other.
const air: Buffer = buffer({ scale: 0.06, float: 16 }, (p: Pixel) => {
  let asked = vec2(0, 0)
  let held = 0
  for (const hand of pointers) {
    const away = vec2(p.point - hand.at)
    const far = length(away)
    const reach = 1 - smoothstep(0, 150, far)
    const speed = length(vec2(hand.at - hand.was)) / max(dt, 0.001) / 260
    const live = smoothstep(0, 0.3, hand.age) * (1 - smoothstep(0, 1, hand.gone))
    held = held + live
    asked = vec2(asked + (away / max(far, 40)) * ((reach * reach * 42 * live * mix(1, 0.5, hand.over)) / (1 + speed * speed)))
  }
  const was = first ? vec2(0, 0) : air.at(p.cell).xy
  const way = vec2(asked / max(held, 1) - was)
  const left = length(way)
  const share = min(max(1 - exp(-dt / 0.4), (4 * dt) / max(left, 0.0001)), 1)

  return vec4(vec2(was + way * share), 0, 1)
})

// How pale the ground is about a place, read once in cells of 10 points: 1 where it is pale, 0 where it is deep, and in
// between where the one borders on the other. A flake by day takes its form from it, so a soft band of the drawing draws
// no hard line across a flake, and a pixel under a flake has one color for as long as the flake lies on it.
const pales = buffer({ scale: 0.1, once: true }, (p: Pixel) => {
  let sum = 0
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) sum = sum + smoothstep(0.775, 0.8, lumaAt(vec2(p.uv + (vec2(i - 1.5, j - 1.5) * 2.5) / size)))
  }

  return vec4(sum / 16, 0, 0, 1)
})

const view = picture(() => vec4(0, 0, 0, 0))

const MOST = 190 // flakes in every window: a margin holds its share of them by its width, however small the window is
/** A number of its own for each flake, 0 to 1. */
const chance = (n: number): number => fract(sin(n * 12.9898) * 43758.5453)
/** One of four numbers, by the kind of a flake: far (0), middle (1), near (2) or large (3). */
const ofKind = (kind: number, far: number, middle: number, near: number, large: number): number => mix(mix(far, middle, step(0.5, kind)), mix(near, large, step(2.5, kind)), step(1.5, kind))

const flakes = shapes(
  // All of them, hanging at their largest by day, fill some five hundredths of the largest window where it is drawn at
  // half its sharpness, and fewer where it is finer.
  { count: 1, instances: MOST, cover: 0.06, draw: 'points', blend: 'over' },
  (_vertex: number, flake: number) => {
    const sky = state.at(vec2(0, 0))
    const last = state.at(vec2(1, 0))
    const day = mode.at(vec2(0, 0)).a
    // 72 of them far, 55 in the middle, 41 near and 22 large.
    const kind = step(72, flake) + step(127, flake) + step(168, flake)
    // Each has a lane of its own: the large ones share the window's width among them, the near ones do, and the far and
    // the middle ones together. It sways no farther than keeps it in its lane, and all in such a set lean alike. So
    // where the window is over some 550 points wide and no hand moves a flake into another's lane, no spot lies in
    // the way of the thick of two of one set, however many fall; in a narrower one the edges of neighbors do overlap. A
    // change by a tenth of the luminance counts as a turn: by day a near or a large flake makes one, by night a near or
    // a middle one. So with no hand, in a second hardly more than one of each kind that counts passes over a spot, and
    // none flickers. (49, 15 and 9 take the lanes out of order.)
    const many = ofKind(kind, 127, 127, 41, 22)
    const lane = fract(((flake - ofKind(kind, 0, 0, 127, 168)) * ofKind(kind, 49, 49, 15, 9)) / many)
    // The times it has crossed the window. One that has begun again since the last end stays away till it snows anew.
    const quick = ofKind(kind, 0.016, 0.031, 0.046, 0.054) * mix(0.85, 1.15, chance(flake + 3.1))
    const falls = chance(flake + 5.9) + sky.x * quick
    const isNew = step(0.5, floor(falls) - floor(chance(flake + 5.9) + last.x * quick))
    const there = mix(sky.y, min(sky.y, last.y), isNew)
    // It has a rank of its own and shows once there is so much snow: so the snow thins out, flake by flake. Lanes side by
    // side have ranks far apart, so each margin has its share of the snow at any time.
    const shown = clamp((there * 1.15 - fract(lane * many * 0.618 + 0.37 * kind)) / 0.15, 0, 1)

    if (shown <= 0) return { hide: true }
    // How wide it is, in points, soft edge and all: larger by day, and larger as it hangs.
    const wide = ofKind(kind, mix(2.2, 4.4, day), mix(4.1, 8, day), mix(6, 11.5, day), mix(16, 24, day)) * mix(0.8, 1.2, chance(flake + 9.2)) * mix(1, ofKind(kind, 1.5, 1.6, 1.5, 1.2), last.z)
    // From a little above the window to a little below it, and as far out at the sides, so none comes or goes in sight.
    const down = fract(falls)
    const sway = (clamp(0.5 - (0.36 * ofKind(kind, 6, 6, 14, 29) * many) / size.x, 0, 0.37) / many) * sin(sky.x * ofKind(kind, 0.5, 0.36, 0.22, 0.18) + flake)
    const across = fract(lane + sway + ofKind(kind, 0.068, 0.068, 0.09, 0.1) * down)
    const above = ofKind(kind, 5, 8, 11, 18)
    const from = vec2(across * (size.x + 36) - 18, (1 - down) * (size.y + 2 * above) - above)
    // A hand moves none at the very ends of its way, where it begins again.
    const ends = smoothstep(0, 0.05, min(min(down, 1 - down), min(across, 1 - across)))
    const at = vec2(from + air.sample(vec2(from / size)).xy * ends)
    const quiet = beside(at.x)
    // No part of it is at a label: its edge is asked for on four sides, and its middle.
    let near = room.sample(vec2(at / size)).r
    for (const [x, y] of [[-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]] as const) near = max(near, room.sample(vec2((at + vec2(x, y) * wide) / size)).r)
    // It thins on its way there, from some 36 points before, so none goes out at once in empty air.
    let ahead = 0
    for (const far of [12, 24, 36] as const) {
      let most = 0
      for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) most = max(most, room.sample(vec2((at + vec2(x, y) * (0.5 * wide + far)) / size)).r)
      ahead = ahead + most / 3.6
    }
    // Near and large flakes keep to the margins; the others cross the words at under a seventh of their strength.
    const show = shown * mix(mix(0.13, 1, quiet), quiet, step(1.5, kind)) * max(1 - 2 * near, 0) * (1 - ahead)
    // How thick it lies at its middle. By day the far and the middle ones are too thin to count as a turn, and by night
    // the far and the large ones.
    const much = mix(ofKind(kind, 0.2, 0.35, 0.5, 0.2), ofKind(kind, 0.15, 0.18, 0.85, 0.75), day)

    return { at: vec2((at / size) * 2 - 1), size: clamp(wide / px, 1, 64), a: vec4(show * much, max(step(2.5, kind), last.z), day, 0) }
  },
  (spot: Spot) => {
    // A large flake, and one that hangs, is softer: it thins from its very middle on.
    const alpha = smoothstep(0.5, mix(0.08, 0, spot.a.y), length(spot.coord - 0.5)) * spot.a.x
    // By day the ground right under it makes its color, so it differs from every ground by about as much: a cool shade of
    // it, as on snow, no darker than the ground behind words may be; and over a ground that is deep already, paler. Where
    // a pale ground borders on a deep one, the one form passes into the other over some ten to twenty points, and midway
    // a flake is close to its ground. A spot far deeper than the ground about it, a thin line or the window's outermost
    // pixel, takes the paler form, so nothing there is made darker than the drawing has it.
    const ground = scene.sample(spot.uv).rgb
    const plain = dot(ground, vec3(0.3, 0.6, 0.1))
    const cool = vec3(ground * vec3(0.71, 0.785, 0.88))
    const shade = vec3(cool * max(1, min(0.67, plain) / max(dot(cool, vec3(0.3, 0.6, 0.1)), 0.01)))
    const pale = vec3(mix(ground, vec3(0.99, 1, 1), 0.7))
    const byNight = vec3(mix(mode.at(vec2(0, 0)).rgb, vec3(1, 1, 1), 0.86))
    const form = pales.sample(spot.uv).r * smoothstep(0.5, 0.775, plain)
    const tone = vec3(mix(byNight, vec3(mix(pale, shade, form)), spot.a.z))

    return vec4(tone * alpha, alpha)
  },
)

export default shader({ fps: 30, passes: [mode, sharp, crisp, room, pales, state, air, view, flakes] })
