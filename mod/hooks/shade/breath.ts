// The layer `breath`: a shader the app plays over the drawing of an idea its entry in ./index.ts names, in which the
// session breathes from the prompt box.
//
// The Svg under this file is the whole truth. While Claude works, wide slow swells go out from the box, and where one
// passes, the drawing's own colors stand fuller, then ebb; by day a little of their tone also lies on the pale ground close
// about them. While Claude waits for the person the swells stop, and a soft light (by day a pigment) gathers about the box
// and holds there, still. With neither it draws nothing and the picture rests. Every color is taken from the picture, no
// letter of a label is touched (they are found in the picture), and no swell goes over the words.
//
// Claude Code 2.1.318 has no types for this module: so each import stands on one line under a ts-ignore, and every
// parameter is typed.
// @ts-ignore
import { PI, abs, buffer, clamp, composer, cos, dot, dt, exp, first, floor, fract, length, max, min, mix, picture, scene, shader, sin, size, smoothstep, sqrt, step, values, vec2, vec3, vec4 } from 'claude-code/shader'
// @ts-ignore
import type { Buffer, Pixel } from 'claude-code/shader'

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

// How much of a cell is a letter's, for the ways below that keep the breath off: as the letters' room takes it, so that a
// thin line a label stands on, which a coarse picture shows only faintly, keeps it off as a letter does.
const letterAt = (found: number): number => smoothstep(0.03, 0.37, found)
// Where the breath gives way to the letters, wider and softer than `free`, too slowly to show where it ends: x for the
// light of a wait, 0 on a letter and some 14 points round it, then back over 130 points; y for a swell by day, 0 up to
// 26 points from a letter, then back over 114 points. How far the nearest letter is, in cells of 10 points, is worked
// out across first (as a square) and then up and down.
const across = buffer({ scale: 0.1, once: true, float: 16 }, (p: Pixel) => {
  let least = 400
  for (let i = -16; i <= 16; i++) least = min(least, i * i + 400 * (1 - letterAt(crisp.at(vec2(p.cell + vec2(i, 0))).r)))

  return vec4(least, 0, 0, 1)
})
const wide = buffer({ scale: 0.1, once: true, float: 16 }, (p: Pixel) => {
  let least = 400
  for (let j = -16; j <= 16; j++) least = min(least, j * j + across.at(vec2(p.cell + vec2(0, j))).r)

  return vec4(smoothstep(1.4, 14.4, sqrt(least)), smoothstep(2.6, 14, sqrt(least)), 0, 1)
})
// The lowest letter in each of 64 strips of the window, in points above its foot; 400 where none is as low as that.
const feet = buffer({ size: [64, 1], once: true, float: 16, filter: 'nearest' }, (p: Pixel) => {
  let least = 40
  for (let j = 0; j < 40; j++) {
    for (let i = -1; i <= 1; i++) least = min(least, j + 400 * (1 - letterAt(crisp.sample(vec2(p.uv.x + i / 192, ((j + 0.5) * 10) / size.y)).r)))
  }

  return vec4(least * 10, 0, 0, 1)
})
// The prompt box's middle and half its width, as shares of the window. Before the app has measured it, the middle half of
// the window stands for it, as in `beside`.
const box = (): vec2 => vec2(mix(vec2(0.5, 0.25), vec2((composer.x + composer.z) / 2, (composer.z - composer.x) / 2), step(0.001, composer.z - composer.x)))
// How high the light may lie below every label within 450 points of the box: in points, 120 at the most.
const low = buffer({ size: [1, 1], float: 16, filter: 'nearest' }, () => {
  const [middle, half] = [box().x, box().y + 450 / size.x]
  let least = 400
  for (let i = 0; i < 64; i++) least = min(least, feet.at(vec2(i, 0)).r + 4000 * step(half, abs((i + 0.5) / 64 - middle)))

  return vec4(clamp(least - 9, 1, 120), 0, 0, 1)
})
// What of the light of a wait is left at a place: alike at the place mirrored about the box's middle, so it never lies on
// one side alone; and once it has given way on its way out from the box, it does not come back behind the label, where it
// would draw a hole.
const open = buffer({ scale: 0.05, float: 16 }, (p: Pixel) => {
  const middle = box().x
  const far = abs(p.uv.x - middle)
  const near = min(far, box().y)
  let least = 1
  for (let i = 0; i <= 24; i++) {
    const off = mix(near, far, i / 24)
    least = min(least, wide.sample(vec2(middle - off, p.uv.y)).r * wide.sample(vec2(middle + off, p.uv.y)).r)
  }

  return vec4(least, 0, 0, 1)
})
// How far the sides of the box have given way to the letters: the mean of what is gone of the light beside it, out to a
// fifth of the window's shorter side and from the window's foot to the box's head, taken as 0 up to a quarter and as 1
// from three quarters on.
const gave = buffer({ size: [1, 1], float: 16, filter: 'nearest' }, () => {
  const head = mix(0.09, composer.w, step(0.001, composer.z - composer.x))
  let sum = 0
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) sum += 1 - open.sample(vec2(box().x + box().y + ((i + 0.5) * 0.06 * min(size.x, size.y)) / size.x, ((j + 0.5) / 4) * head)).r
  }

  return vec4(smoothstep(0.25, 0.75, sum / 16), 0, 0, 1)
})

// The light of a color, by the squares of its lanes; of two colors, what they share of it.
const lightOf = (a: vec3, b: vec3): number => dot(vec3(a * b), vec3(0.2126, 0.7152, 0.0722))

// A small soft copy of the drawing, one texel for 5 points, read once: finer than that and nothing is gained, coarser and
// a bank shows it in steps. Level 4 of it is the ground about a place, some 80 points wide, and level 6 the drawing's own
// wide mean, so what a place holds beyond that is a river, a glow, a surface. In alpha the light of the darkest of the
// points it is read at, so that a thin thread is not lost in the mean.
const own = buffer({ scale: 0.2, once: true, float: 16, filter: 'mipmap' }, (p: Pixel) => {
  let sum = vec3(0, 0, 0)
  let least = 1
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      // Held off the window's edge, where the drawing thins out: what is read there would be a darkness it does not hold.
      const here = scene.sample(clamp(vec2(p.uv + vec2(i - 1.5, j - 1.5) * 1.25 / size), vec2(5 / size), vec2(1 - 5 / size))).rgb
      sum = vec3(sum + here)
      least = min(least, lightOf(here, here))
    }
  }

  return vec4(vec3(sum / 16), least)
})

// How the breath stands: x how far it has gone, in swells; y the work, 0 to 1, which rises over seven seconds and falls
// over six: a swell stands whole at a quarter of it, so it comes and goes in about a second and a half, and no turn's
// start brings it in at a stroke; z the wait, which rises over three seconds and a fifth, since its light comes in the
// whole margin at once and must not outrun the swells it follows at any one place, and falls in four. Both fall to
// exactly nothing. The app eases what a layer is told and never quite ends, so the last fiftieth of the work counts as
// none. A start stands at once where a long run stands.
const state: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  const work = max(told.busy - 0.02, 0) / 0.98
  const wait = step(0.5, told.ask)
  const was = first ? vec4(beginOf(), work, wait, 0) : state.at(vec2(0, 0))
  const busy = toward(was.y, work, dt / 6, dt / 7)
  const ask = toward(was.z, wait, dt / 4, dt / 3.2)

  // One swell in some 8 seconds while Claude works alone, one in 5 with several agents.
  return vec4(fract(was.x + dt * (0.1 + 0.1 * busy) * (1 - ask) * step(0.0001, busy)), busy, ask, 0)
})

// The swell's lengths and the light's width go by the window's shorter side.
const short = (): number => min(size.x, size.y)
// By day nothing is made darker than this gray, on the screen's own scale: the darkest the ground behind words may be.
const DARKEST = 0.645
const THIN = 0.45 // how much of a place a pigment covers by day: it is laid thin and dark, so what is drawn shows through
/**
 * How far a color may go toward a deeper one by day, of so much in each lane: never lighter in any lane, and never darker
 * than DARKEST. All lanes stop at once, so the hue stays on its way. Along it the light goes as a square does, so where
 * the way crosses DARKEST is worked out: a share of the two ends' own light would end below it.
 */
const deeper = (was: vec3, by: vec3): vec3 => {
  const way = vec3(min(by, vec3(0)))
  const [a, b, c] = [lightOf(way, way), lightOf(was, way), lightOf(was, was) - DARKEST * DARKEST]
  const end = c / max(sqrt(max(b * b - a * c, 0)) - b, 0.00001)

  return vec3(way * mix(clamp(end, 0, 1), 1, step(b * b, a * c)) * step(0, c))
}

// The deepest a lane of a color goes below nothing.
const depthOf = (of: vec3): number => max(max(-of.r, -of.g), max(-of.b, 0.0001))
/**
 * The way a color deepens by day, its most lane by 1: the hue of what the drawing holds there beyond the bare page
 * (`pigment`), without the gray that its three lanes share, but for a third, so that it is a tone and no shade. Where the
 * drawing holds no hue, the way its own ground deepens.
 */
const toneOf = (pigment: vec3, ground: vec3): vec3 => {
  const hue = vec3(pigment - max(pigment.r, max(pigment.g, pigment.b)))
  const bare = vec3(ground * ground * ground - ground)

  return vec3(mix(vec3(bare / depthOf(bare)), vec3(hue * (0.7 / depthOf(hue)) - 0.3), smoothstep(0.006, 0.025, depthOf(hue))))
}

// The way the light of a wait deepens the ground by day, its most lane by 1: one tone for both sides of the box, that of
// what the drawing holds beside it, the lower the more. A drawing that is gray itself gives its own gray.
const dye = buffer({ size: [1, 1], float: 16, filter: 'nearest' }, () => {
  const page = mode.at(vec2(0, 0)).rgb
  let sum = vec3(0, 0, 0)
  for (let j = 0; j < 5; j++) {
    for (let i = -1; i <= 1; i += 2) {
      const at = vec2(clamp(box().x + i * (box().y + 90 / size.x), 0.03, 0.97), 0.05 + 0.07 * j)
      sum = vec3(sum + min(vec3(own.sample(at, 4).rgb - page), vec3(0)) / (1 + j))
    }
  }
  const deep = depthOf(sum)
  const hue = depthOf(vec3(sum - max(sum.r, max(sum.g, sum.b))))
  const tone = vec3(mix(vec3(sum / deep), toneOf(sum, page), smoothstep(0.15, 0.35, hue / deep)))
  const bare = vec3(page * page * page - page)

  return vec4(vec3(mix(vec3(bare / depthOf(bare)), tone, smoothstep(0.01, 0.05, deep))), 1)
})

const air = buffer({ scale: 0.2, float: 16 }, (p: Pixel) => {
  const now = state.at(vec2(0, 0))
  const day = mode.at(vec2(0, 0)).a
  const known = step(0.001, composer.z - composer.x)
  const left = mix(0.25, composer.x, known) * size.x
  const right = mix(0.75, composer.z, known) * size.x
  const foot = mix(0.03, composer.y, known) * size.y
  const head = mix(0.09, composer.w, known) * size.y
  // Out from the box's rim, on every side: 0 on the box itself.
  const off = vec2(max(max(left - p.point.x, p.point.x - right), 0), max(max(p.point.y - head, foot - p.point.y), 0))
  const far = length(off)
  // Nothing over the words: a drawing brought out there gains edges behind them.
  const quiet = smoothstep(0, 1, beside(p.point.x))
  // By day a swell thins out toward a label over a long way, so that the ground it deepens ends in no rim there. By
  // night, where it brings out the drawing's own lights and a label often stands on one, it ends as `free` does. It
  // never shows more at a place than `free` allows there.
  const clear = min(free.sample(p.uv).r, mix(1, wide.sample(p.uv).g, day))

  // Work: one swell behind the other, its front a little uneven, spent with the way it has gone.
  const uneven = 46 * sin(p.point.x / 190 + p.point.y / 260) + 30 * sin(p.point.y / 150 - p.point.x / 330 + 1.7)
  const wave = 0.5 + 0.5 * cos(2 * PI * ((far + uneven) / (0.62 * short()) - now.x))
  const works = smoothstep(0, 0.25, now.y) * (0.9 + 0.1 * now.y) * (1 - now.z)
  const swell = wave * wave * exp(-far / (short() * (0.75 + 0.35 * now.y) * mix(1, 1.5, day))) * works * quiet

  // By night: what the place holds beyond the ground about it, brought out where the swell stands, never under what the
  // drawing has there.
  const near = own.sample(p.uv, 0)
  const above = vec3(near.rgb - own.sample(p.uv, 6).rgb)
  const lifted = clamp(vec3(near.rgb + max(above, vec3(0)) * 4.5), 0, 1)
  // By day: what the place holds beyond the bare page, its pigment, laid on once more and a half, no lane by over 0.22, so
  // that a pale pool keeps its own green. It is laid thin and dark and read a step softer, so the drawing's fine lines
  // show through and a bank shows no steps. How far it may go is asked of the darkest thing there, not of the mean. A
  // pigment that is nearly gray takes the tone of the drawing about it, and some of that tone also lies on the pale ground
  // close about what is drawn.
  const soft = own.sample(p.uv, 1).rgb
  const page = mode.at(vec2(0, 0)).rgb
  const pigment = vec3(soft - page)
  const about = vec3(own.sample(p.uv, 4).rgb - page)
  const broad = vec3((own.sample(p.uv, 5).rgb + own.sample(p.uv, 6).rgb) / 2 - page)
  const tone = toneOf(vec3(about + broad), page)
  const deep = depthOf(pigment)
  const isOwn = smoothstep(0.3, 0.55, depthOf(vec3(pigment - max(pigment.r, max(pigment.g, pigment.b)))) / deep)
  const beyond = smoothstep(0.004, 0.05, depthOf(vec3(about - max(about.r, max(about.g, about.b))))) * (1 - smoothstep(0.05, 0.16, deep))
  const by = vec3(mix(tone, vec3(pigment / deep), isOwn) * 0.22 * deep / max(deep, 0.147) + tone * 0.12 * beyond)
  const darkest = vec3(soft * sqrt(min(near.a / max(lightOf(soft, soft), 0.001), 1)))
  const laid = max(vec3(soft + deeper(darkest, by) / THIN), vec3(0))
  const fuller = vec3(mix(lifted, laid, day))
  const holds = mix(smoothstep(0.012, 0.07, length(above)), smoothstep(0, 0.02, depthOf(by)), day)
  const a = mix(0.85, THIN, day) * swell * holds * clear

  // Waiting: a light about the box, wide at its sides and low over its head, where the last words stand. By night the hue
  // of the ground there, lifted; by day the ground there, deepened in the one tone of `dye`. It leaves the box's rim
  // level, so that the rim shows no step. Where its sides have given way to the labels, it stands fuller over the head, so
  // that a wait is still seen: nearly whole for half the way up, and a sixth of it is left 0.12 of the window's height
  // over the box.
  const raised = off.y / (0.12 * size.y)
  const halo = vec2(off.x / (0.135 * short()), mix(off.y / 36, 2.6 * raised * raised, gave.at(vec2(0, 0)).r))
  // It keeps off the labels, and what lies lower than all of them stays, on both sides of the box. The thinner that rest
  // is, the fainter, so that its upper side shows no edge.
  const top = low.at(vec2(0, 0)).r
  const under = (1 - smoothstep(0, top, p.point.y)) * min(top / 90, 1)
  const kept = 1 - (1 - open.sample(p.uv).r) * (1 - under)
  // It gathers a little slower at first, while the last swell still ebbs.
  const b = exp(1 - sqrt(1 + dot(halo, halo))) * kept * now.z * (0.7 + 0.3 * now.z) * mix(0.19, 0.75 * THIN, day)
  const ground = own.sample(p.uv, 4).rgb
  const hue = vec3(ground / max(max(ground.r, ground.g), max(ground.b, 0.02)))
  const ink = max(vec3(ground + deeper(ground, vec3(dye.at(vec2(0, 0)).rgb * 0.21)) / THIN), vec3(0))
  const light = vec3(mix(vec3(0.32 + 0.48 * hue), ink, day))

  return vec4(vec3(light * b + fuller * a * (1 - b)), a + b * (1 - a))
})

const view = picture((p: Pixel) => {
  const here = air.sample(p.uv)
  // A grain under one step of 255, so the long slopes show no bands.
  const grain = ((fract(dot(p.pixel, vec2(0.7549, 0.5698))) - 0.5) / 255) * step(0.002, here.a)

  return clamp(vec4(here + grain), 0, 1)
})

export default shader({ fps: 30, passes: [mode, own, sharp, crisp, room, free, across, wide, feet, low, open, gave, dye, state, air, view] })
