// The layer `ring`: a shader the app plays over the drawing of an idea its entry in ./index.ts names, in which a press is
// answered. A faint ring of light leaves the place of the press, the drawing's own shapes bend as it passes, and all lies
// still again within a second. A press soon after another and close to it gets its light alone.
//
// The Svg under this file is the whole truth. Where a ring bends, it shows the drawing itself from a few points further
// in or out, and its light takes the hue of the ground it passes. It is told nothing, so it says nothing of what is at
// work, and with no press it draws nothing and the picture rests. No label is bent, and the light is at its faintest
// where it passes one: the letters are found in the picture. The drawing is read again only in the band a bend stands
// in, and the light is worked out in a small soft copy of the window, which is what keeps both cheap.
//
// Claude Code 2.1.318 has no types for this module: so each import stands on one line under a ts-ignore, and every
// parameter is typed.
// @ts-ignore
import { PI, abs, buffer, clamp, composer, cos, dot, dt, first, floor, length, max, min, mix, picture, pointers, scene, shader, shapes, sin, size, smoothstep, step, vec2, vec3, vec4 } from 'claude-code/shader'
// @ts-ignore
import type { Buffer, Pixel, Spot } from 'claude-code/shader'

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

// --- shared: free ---
// Where a layer may show itself: 0 in the letters' room, 1 some 45 points beyond it. The room's own side is steeper, and
// what ends there shows it: a light a hole, an edge that bends a kink.
const free = buffer({ scale: 0.1, once: true }, (p: Pixel) => {
  let most = 0
  for (let j = -4; j <= 4; j++) {
    for (let i = -4; i <= 4; i++) most = max(most, room.at(vec2(p.cell + vec2(i, j))).r * (1 - length(vec2(i, j)) / 5))
  }

  return vec4(1 - smoothstep(0, 0.95, most), 0, 0, 1)
})
// --- end shared ---

const LASTS = 0.95 // seconds a ring takes
const SIDES = 40
// How far a ring runs out, in points: a sixth of the window's shorter side. How soft it is, and how far it moves a shape
// at the most, are shares of that.
const reach = (): number => clamp(min(size.x, size.y) / 6, 100, 140)
const BAND = 0.186
const BENDS = 0.093

// The bends, a texel each: where one began (points), its age, which stops once it holds no press back any more, so that
// the picture rests, and how strong it is: half over the app's own parts. They are kept here and not read from the app's
// pointers, which forget a press once others follow. A press starts a bend in the frame it falls in or never, and in the
// place of one that is forgotten, so none is cut short.
//
// One bend takes a thin line away and back twice, which is four turns from light to dark or back. So a press is given a
// bend only where no spot is passed by two within about a second. A ring comes late to a far spot and at once to a near
// one, so the wait grows with the way between the two presses: 1.1 seconds from the earlier press in the same place, and
// 0.75 more for a ring's whole reach, up to 1.65. Then a line that stands by itself turns five times in any second at
// the most, two and a half flashes; where two dark lines stand close together, one ring alone can turn a spot between
// them six times. Two presses too far apart for their rings to meet need no wait. Never more than two bend at once,
// which is what the layer's cost is counted for.
const PLACES = 4
const WAITS = 1.65
const presses: Buffer = buffer({ size: [PLACES, 1], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const which = p.cell.x
  const was = first ? vec4(0, 0, WAITS, 0) : presses.at(vec2(which, 0))
  const age = min(was.z + dt, WAITS)
  // Of the free places the first is taken.
  let isFree = step(WAITS, age)
  let running = 0
  for (let i = 0; i < PLACES; i++) {
    const other = first ? WAITS : presses.at(vec2(i, 0)).z + dt
    if (i < which) isFree *= 1 - step(WAITS, other)
    running += 1 - step(LASTS, other)
  }
  let now = vec4(was.x, was.y, age, was.w)
  for (const finger of pointers) {
    let isClear = step(running, 1.5)
    for (let i = 0; i < PLACES; i++) {
      const other = first ? vec4(0, 0, WAITS, 0) : presses.at(vec2(i, 0))
      const way = length(vec2(finger.at - other.xy)) / reach()
      isClear *= max(step(min(1.1 + 0.75 * way, WAITS), other.z + dt), step(2 * (1 + 2 * BAND), way))
    }
    if (isFree * isClear > 0.5 && finger.down > 0.5 && finger.age < dt * 0.9) now = vec4(finger.at, 0, mix(1, 0.5, finger.over))
  }

  return now
})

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

// The light. A press is answered by a faint ring of it at once, also one that is given no bend: it runs out with a bend's
// own pace and is gone with it. Of two fingers that press in the very same frame one alone is answered. The light moves
// the luminance of a spot by less than what counts as a turn of a flash, and rings of light never add up, so no number
// of presses makes it flash.
//
// How far the nearest letter is from a place, as a share of FAR points, read once: first along each row, then across them.
const FAR = 220
const row = buffer({ scale: 0.1, once: true }, (p: Pixel) => {
  let least = 1
  for (let i = -22; i <= 22; i++) least = min(least, crisp.at(vec2(p.cell + vec2(i, 0))).r > 0.5 ? abs(i) / 22 : 1)

  return vec4(least, 0, 0, 1)
})
const gap = buffer({ scale: 0.1, once: true }, (p: Pixel) => {
  let least = 1
  for (let j = -22; j <= 22; j++) least = min(least, length(vec2(row.at(vec2(p.cell + vec2(0, j))).r, j / 22)))

  return vec4(least, 0, 0, 1)
})
// What the light lays over the drawing at its strongest, by the ground's own hue about each place: some 10 of 255. By
// night it adds them. By day it takes them from the ground, and most from the lanes the ground has least of, so that the
// ground grows deeper and not gray. It covers so little of what lies under it that a dark line pales by no more.
const tint = buffer({ scale: 0.1, once: true, float: 16 }, (p: Pixel) => {
  let sum = vec3(0, 0, 0)
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) sum = vec3(sum + scene.sample(clamp(vec2(p.uv + vec2(i - 1.5, j - 1.5) * 8 / size), vec2(5 / size), vec2(1 - 5 / size))).rgb)
  }
  const ground = vec3(sum / 16)
  const top = max(max(ground.r, ground.g), max(ground.b, 0.02))
  const low = min(ground.r, min(ground.g, ground.b))
  const deep = vec3(0.35 + (0.65 * (top - ground)) / max(top - low, 0.03))
  const day = mode.at(vec2(0, 0)).a

  return mix(vec4(vec3((0.5 + (0.5 * ground) / top) * (10 / 255)), 0), vec4(vec3(max(vec3(ground * 0.055 - deep * (9.5 / 255)), vec3(0, 0, 0))), 0.055), day)
})
// The rings of light, kept as the bends are, each until it has run out. Eight at once: a hand that presses faster than
// that gets none for a press that finds no free place.
const LIGHTS = 8
const lights: Buffer = buffer({ size: [LIGHTS, 1], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const which = p.cell.x
  const was = first ? vec4(0, 0, LASTS, 0) : lights.at(vec2(which, 0))
  const age = min(was.z + dt, LASTS)
  let isFree = step(LASTS, age)
  for (let i = 0; i < LIGHTS; i++) if (i < which) isFree *= first ? 0 : 1 - step(LASTS, lights.at(vec2(i, 0)).z + dt)
  let now = vec4(was.x, was.y, age, was.w)
  for (const finger of pointers) if (isFree > 0.5 && finger.down > 0.5 && finger.age < dt * 0.9) now = vec4(finger.at, 0, mix(1, 0.5, finger.over))

  return now
})
// Each of them in this frame: its middle, how far out its crest is, and how strong it is all round. Where the crest comes
// near a letter the whole ring grows three tenths fainter, over 60 points, and stays so from 10 points before it on: so
// it is a whole circle everywhere, a press beside a letter has its light too, and what the light lays on a label stays
// at 10 of 255 or less.
const crests = buffer({ size: [LIGHTS, 1], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const one = lights.at(p.cell)
  const t = clamp(one.z / LASTS, 0, 1)
  const crest = reach() * (1 - (1 - t) * (1 - t))
  const left = gap.sample(vec2(one.xy / size)).r * FAR - crest

  return vec4(one.xy, crest, smoothstep(0, 0.12, t) * (1 - smoothstep(0.45, 1, t)) * mix(0.7, 1, smoothstep(10, 70, left)) * one.w)
})
// The light at a place, as it is laid over the drawing: the strongest of the rings there and never their sum. By night a
// soft band as wide as the bend's; by day a thin one, with a clear outer edge and nothing left behind it. Over the words
// a fifth of it. It is soft enough for one texel in 4 points.
const glow = buffer({ scale: 0.25, float: 16 }, (p: Pixel) => {
  // From its crest a ring is gone so many points further in and further out: by day 16 and 6. The two are kept as shares.
  const wide = 0.5 / (reach() * BAND)
  const sides = mix(vec2(-wide, wide), vec2(-1 / 16, 1 / 6), mode.at(vec2(0, 0)).a)
  let most = 0
  for (let i = 0; i < LIGHTS; i++) {
    const one = crests.at(vec2(i, 0))
    const across = vec2((length(vec2(p.point - one.xy)) - one.z) * sides)
    const far = max(across.x, across.y)
    const soft = max(1 - far * far, 0)
    most = max(most, one.w * soft * soft)
  }

  return vec4(tint.sample(p.uv) * most * mix(0.2, 1, beside(p.point.x)))
})

const view = picture((p: Pixel) => glow.sample(p.uv))

const rings = shapes(
  // Two rings at their widest, 2 * PI * 140 * 104 points each, fill 0.128 of a window of 1512 by 945 points, which is
  // what a cover is counted in; the other places are hidden.
  { count: 2 * (SIDES + 1), instances: PLACES, cover: 0.13, draw: 'strip', blend: 'over' },
  (corner: number, which: number) => {
    const ring = presses.at(vec2(which, 0))
    const t = clamp(ring.z / LASTS, 0, 1)
    // It starts quick and slows, as a ring on water that loses its push.
    const crest = reach() * (1 - (1 - t) * (1 - t))
    const push = reach() * BENDS * smoothstep(0, 0.16, t) * (1 - smoothstep(0.45, 1, t)) * ring.w
    const outer = corner - 2 * floor(corner / 2)
    const turn = (floor(corner / 2) / SIDES) * 2 * PI
    const wide = 2 * reach() * BAND
    // The inner side never passes the middle: a young ring is a disc, still at its middle.
    const far = max(crest + mix(-wide, wide, outer), 0)
    const way = vec2(cos(turn), sin(turn))
    const at = vec2(ring.xy + way * far)
    // Over the words a fifth of it.
    const hush = mix(0.2, 1, beside(at.x)) * smoothstep(0, wide, crest)

    // Worked out at the corners, so that a pixel pays for three reads and little else: which way and how far a shape is
    // moved, as a share of the window, and how far across the band it stands (-1 to 1).
    return { at: vec2((at / size) * 2 - 1), a: vec4(way * push * hush / size, (far - crest) / wide, 0), hide: ring.w < 0.01 || t >= 1 }
  },
  (spot: Spot) => {
    const across = 1 - spot.a.z * spot.a.z
    const much = across * across * free.sample(spot.uv).r
    // Where nothing is moved the Svg shows through; the picture read there would be the same.
    const shown = clamp(much * 12, 0, 1)
    // Never from past the window's edge, where the drawing has no pixel. The way is held to a small share of the window,
    // which it never passes: a read known to lie close by costs less than half of one that may lie anywhere.
    const seen = scene.sample(clamp(vec2(spot.uv - clamp(vec2(spot.a.xy * much), -0.03, 0.03)), 0.004, 0.996))
    // The light lies over the bent drawing as it does over the drawing beside it.
    const light = glow.sample(spot.uv)

    return vec4(vec3((seen.rgb * (1 - light.a) + light.rgb) * shown), seen.a * shown)
  },
)

export default shader({ fps: 30, passes: [sharp, crisp, room, free, presses, mode, row, gap, tint, lights, crests, glow, view, rings] })
