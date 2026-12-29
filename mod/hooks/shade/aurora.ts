// The layer of aurora: a shader the app plays over the drawing (../look/aurora.ts), in which the folds and the rays of
// the two curtains move while there is work.
//
// The Svg under this file is the whole truth: the context's hem and the week's crest are its own, and nothing here draws
// an edge. The light starts well inside each curtain and has a soft foot, so that it reads as cloth and never as a second
// level: folds and rays that drift while Claude works; one even light that stands along both edges while Claude waits for
// the person; and cloth that opens and is gathered round a pointer. With no work, no wait and no pointer it draws nothing
// and the picture rests. Labels are left as they are at every place.
//
// Claude Code 2.1.318 has no types for this module: so each import stands on one line under a ts-ignore, and every
// parameter is typed.
// @ts-ignore
import { PI, abs, buffer, clamp, composer, cos, dot, dt, exp, first, floor, fract, int, length, max, min, mix, picture, pointers, scene, shader, sin, size, smoothstep, step, unsigned, values, vec2, vec3, vec4 } from 'claude-code/shader'
// @ts-ignore
import type { Buffer, Pixel } from 'claude-code/shader'

// The Backdrop hook sends these (`valuesOf` in ./index.ts). context and week are the shares the drawing draws (`levels`
// in ../look/aurora.ts), ctxOn and weekOn are 0 while a level is not told; busy is how much is going on in the session;
// ask is 1 while Claude waits for the person; labels is where the labels stand (0 in the picture, 1 the foot, 2 the top,
// 3 the context at the top and the week at the foot, and 4 more with three copies of each, which this layer has no use
// for); life is the dial for what moves by itself: 0 none of it, 1 its plain measure, 2 the most.
const told = values({ context: [0, 1], week: [0, 1], ctxOn: [0, 1], weekOn: [0, 1], busy: [0, 1], ask: [0, 1], labels: [0, 8], life: [0, 2] })

// ---- NUMBERS COPIED FROM THE DRAWING, since a shader takes nothing from another file. Each names what it copies in
// ../look/aurora.ts or ../look/place.ts; scripts/specs/shade.spec.mjs holds this block against those files. The drawing's
// units: thousandths of the window, x from the left, y from the top. ----
// aurora.ts, TAU
const TAU = 2 * PI
// aurora.ts, ctxBase and weekBase in draw: how far down each edge hangs or stands, by the share it tells.
const hemBaseOf = (context: number): number => 50 + 410 * context
const crestBaseOf = (week: number): number => 950 - 395 * week
// aurora.ts, hemOf and crestOf, at a fold of 1
const hemAt = (x: number, base: number): number => base + 28 * sin((TAU * x) / 640 + 0.7) + 10 * sin((TAU * x) / 230 + 2.1)
const crestAt = (x: number, base: number): number => base + 11 * sin((TAU * x) / 120 + 1.3) + 10 * sin((TAU * x) / 330 + 0.4)
// aurora.ts, the tau that draw hands to curtain, for the context and for the week
const hemFade = (base: number): number => 45 + 0.1 * base
const crestFade = (base: number): number => 40 + 0.1 * (1000 - base)
// place.ts, LEFT and RIGHT: where the shared labels stand across, in shares of the window.
const LEFT_FROM = 0.012
const LEFT_TO = 0.09
const RIGHT_FROM = 0.895
const RIGHT_TO = 0.985
// place.ts, PAST_BLOCK: how far right of the middle the copy beside the words starts, in CSS pixels, its width, a share,
// and the width of the window it is left out below.
const PAST_DX = 401
const PAST_WIDTH = 0.058
const PAST_BELOW = 1520
// place.ts, LEFT_GAP: the copy in the left gap, and the width of the window it is left out below.
const GAP_FROM = 0.155
const GAP_TO = 0.21
const GAP_BELOW = 2200
// place.ts, TOP_EDGE
const TOP_EDGE = 0.06
// place.ts, GAP_MIDDLE and GAP_HALF, in CSS pixels above the window's foot
const GAP_MIDDLE = 90.4
const GAP_HALF = 5.5
// place.ts, UNIT: a label unit as a share of the height
const UNIT = 0.00084
// place.ts, a copy at the top with every line it can carry, and the context's own at split: how deep each is, in label
// units, and a little more.
const DEEP_TOP = 186
const DEEP_SPLIT = 140
// place.ts, ABOVE and BAND_TOP: the part of a copy at the foot that stands over the gap, and 2 more.
const OVER_GAP = 66
// place.ts, HEIGHT less BAND_FOOT: the part that hangs under it, and 1.4 more.
const UNDER_GAP = 27
// aurora.ts, draw: the marks of the picture's own labels, each a ray of light between its curtain's edge and the label.
// Four of them can end inside a curtain: at the right edge the context's and the week's, then the week's at the left edge
// and in the left gap, by the numbers 0 to 3.
const markOf = (mark: number, a: number, b: number, c: number, d: number): number => mix(mix(mix(a, b, step(0.5, mark)), c, step(1.5, mark)), d, step(2.5, mark))
// Where a label's box starts across, in the drawing's units.
const boxAt = (mark: number): number => markOf(mark, 985, 985, 17, 153)
// Where a label stands down the window, in the drawing's units, by the middle of its edge: so far from it, and a week's
// no lower than the last two numbers.
const labelAt = (mark: number, base: number): number => min(base + markOf(mark, 27.09, -31.56, -12.17, -29.49), markOf(mark, 1000, 830, 830, 770))
// 1 for a week under 9.5 percent, by its edge's base: the drawing writes it with one digit. 0 from there on: 912.8 lies
// between the bases of 9.4 and 9.5, as the app rounds a value too. A week under 1 percent is written `<1%`, as wide as two
// digits: its mark is taken a letter off, and the light begins past it all the same.
const oneDigit = (base: number): number => step(912.8, base)
// Where a mark stands across, in the drawing's units, by the window's sides in points: so far beside its box's start, in
// label units (thousandths of the window's shorter side), with a figure of two digits. With one digit the week's mark at
// the right edge stands a letter, 8.7 units, nearer that edge; the marks at the left do not move.
const markAt = (mark: number, base: number, wide: number, tall: number): number => boxAt(mark) + (markOf(mark, -79.31, -98.38 + 8.7 * oneDigit(base), 20.25, 20.25) * min(wide, tall)) / wide
// How deep inside its curtain a mark ends, in points; under 0 it ends outside. The four numbers are where the edge lies,
// from its middle, at the place the mark's length is measured at: the crest there is 3.16 lower for a week of one digit.
// The 3 at the end is how far the drawing runs a mark past its edge (`into`).
const markDeep = (mark: number, base: number, wide: number, tall: number): number => {
  const isWeek = step(0.5, mark)
  const x = markAt(mark, base, wide, tall)
  const label = labelAt(mark, base)
  const edge = mix(hemAt(x, base), crestAt(x, base), isWeek)

  return ((1 - 2 * isWeek) * ((edge - label) * tall + (label - base - markOf(mark, -10.14, -7.35 + 3.16 * oneDigit(base), 11.8, -9.06)) * min(wide, tall)) + 3 * min(wide, tall)) / 1000
}
// ---- END OF THE COPIED NUMBERS. ----

const hemBase = (): number => hemBaseOf(told.context)
const crestBase = (): number => crestBaseOf(told.week)

// How light the picture under the shader is at a place (uv from 0 to 1, y up): 0 black, 1 white.
const lumaAt = (uv: vec2): number => dot(scene.sample(uv).rgb, vec3(0.3, 0.6, 0.1))

// 0 in a dark window, 1 in a light one, read once from three places of the picture, of which two decide.
const mode = buffer({ size: [1, 1], once: true }, () => {
  const votes = step(0.25, lumaAt(vec2(0.5, 0.52))) + step(0.25, lumaAt(vec2(0.3, 0.5))) + step(0.25, lumaAt(vec2(0.7, 0.5)))

  return vec4(step(1.5, votes), 0, 0, 1)
})
const lightWindow = (): number => mode.at(vec2(0, 0)).r

// How far a place across the window lies beside the words' column, in points: 0 inside it. The prompt box's left and
// right are the column's. Until the app has measured the box its width is 0: then the middle half is taken.
const asideOf = (x: number): number => {
  const known = step(0.001, composer.z - composer.x)
  const left = mix(0.25, composer.x, known) * size.x
  const right = mix(0.75, composer.z, known) * size.x

  return max(max(left - x, x - right), 0)
}

// ---- The labels. ----

// 0 inside the boxes the shared labels stand in, 1 well away from them, by a place in points from the top left.
// A window over 1512 by 945 is shown to a shader smaller than it is and does not say by how much: there the boxes at the
// foot, laid in CSS pixels, hold every size up to 2.6, and a middle copy's box always stands. In a smaller window a point
// is a CSS pixel, and the box stands only where the copy is drawn.
// Up and down the light comes back more slowly than across, so that a ray fades toward a label and is not cut there.
const outOf = (p: vec2, x0: number, x1: number, y0: number, y1: number): number =>
  length(vec2(max(max(x0 - p.x, p.x - x1), 0), max(max(y0 - p.y, p.y - y1), 0) * 0.4))
const clearOfLabels = (p: vec2): number => {
  const w = size.x
  const h = size.y
  const place = told.labels - 4 * step(3.5, told.labels)
  const isTop = step(1.5, place)
  const isSplit = step(2.5, place)
  const isFoot = step(0.5, place) * (1 - isTop) + isSplit
  // The most the app gives a layer, in points of area.
  const isShrunk = step(1428000, w * h)
  const t0 = TOP_EDGE * h
  const t1 = (TOP_EDGE + UNIT * mix(DEEP_TOP, DEEP_SPLIT, isSplit)) * h
  const gap = outOf(p, GAP_FROM * w, GAP_TO * w, t0, t1) + 4000 * (1 - max(isShrunk, step(GAP_BELOW - 0.02, w)))
  const top = min(min(outOf(p, LEFT_FROM * w, LEFT_TO * w, t0, t1), gap), outOf(p, RIGHT_FROM * w, RIGHT_TO * w, t0, t1))
  const shrunk = mix(1, 2.6, isShrunk)
  const y0 = h - (GAP_MIDDLE + GAP_HALF + 1) - UNIT * OVER_GAP * h
  const y1 = h - (GAP_MIDDLE - GAP_HALF - 1) / shrunk + UNIT * UNDER_GAP * h
  const past = outOf(p, 0.5 * w + PAST_DX / shrunk - 3, (0.5 + PAST_WIDTH) * w + PAST_DX + 3, y0, y1) + 4000 * (1 - max(isShrunk, step(PAST_BELOW - 0.02, w)))
  const foot = min(min(outOf(p, LEFT_FROM * w, LEFT_TO * w, y0, y1), past), outOf(p, RIGHT_FROM * w, RIGHT_TO * w, y0, y1))

  return mix(1, smoothstep(3, 95, top), isTop) * mix(1, smoothstep(3, 95, foot), isFoot)
}

// The labels in the picture stand outside the curtains, and only their marks reach in, the deeper the nearer the window
// is to a square. Over such a mark the light starts deeper, so that a ray fades toward it and is not cut there: this is
// by how many points, for each of the four marks. It is 0 with the labels at a shared place, and where the picture has no
// label. `labels` tells three copies when they are picked, and not one from two or from `auto`, so a label is looked for
// along the row its words stand in (4.9 label units over their foot): the light of the picture goes up and down there with
// the letters, by 0.5 and more in all, down to a third of the window's sharpness, and by next to nothing without them. 0.2
// lies between the two.
// The light is 0 for the first 4 points past its start. With 1.3 and 3 it begins past the mark's end, by a point and three
// tenths of the mark's depth.
const liftOver = (mark: number): number => {
  const isWeek = step(0.5, mark)
  const base = mix(hemBase(), crestBase(), isWeek)
  const unit = min(size.x, size.y) / 1000
  const y = 1 - labelAt(mark, base) / 1000 + (4.9 * unit) / size.y
  const inward = 2 * step(1.5, mark) - 1
  let ink = 0
  let last = 0
  for (let i = 0; i < 16; i++) {
    const luma = lumaAt(vec2(boxAt(mark) / 1000 + (inward * (5 + 4 * i) * unit) / size.x, y))
    ink = ink + (i > 0 ? abs(luma - last) : 0)
    last = luma
  }

  return step(0.2, ink) * (1 - step(0.5, told.labels - 4 * step(3.5, told.labels))) * max(1.3 * markDeep(mark, base, size.x, size.y) - 3, 0)
}

// Smooth noise on a tile that repeats, made once: four grains, one a lane. Across is along a curtain, up is change.
const chance = (x: number, y: number, seed: number): number => {
  let h = int(int(x) * 374761393 + int(y) * 668265263 + int(seed) * 1274126177)
  h = int((h ^ (h >>> 13)) * 1103515245)
  h = int(h ^ (h >>> 16))

  return unsigned(int(h & 65535)) / 65535
}
// Each column has its own beat: with one for all, the whole curtain would brighten and pale together.
const column = (x: number, y: number, up: number, seed: number): number => {
  const own = y + chance(x, 977, seed)
  const row = floor(own)

  return mix(chance(x, row % up, seed), chance(x, (row + 1) % up, seed), smoothstep(0, 1, fract(own)))
}
const grain = (uv: vec2, across: number, up: number, seed: number): number => {
  const x = uv.x * across
  const x0 = floor(x)

  return mix(column(x0, uv.y * up, up, seed), column((x0 + 1) % across, uv.y * up, up, seed), smoothstep(0, 1, fract(x)))
}
const noise = buffer({ size: [256, 128], once: true, wrap: 'repeat' }, (p: Pixel) =>
  vec4(grain(p.uv, 40, 32, 1), grain(p.uv, 20, 32, 2), grain(p.uv, 10, 16, 3), grain(p.uv, 6, 16, 4)),
)

// ---- What goes on, and rest. ----

// The layer's own state, in one texel: r how far the rays have drifted (seconds times the pace of each moment, so a
// change of pace bends the drift and never jumps it), g how much of the work's light is up, b how far the curtains are
// drawn still for a waiting Claude, a how long it has waited. All of it comes from busy, ask and a hand:
// with none of them g and b sink to 0 itself, r stands, and the picture stops changing. In a wait b comes to 1 itself,
// not only near it, so that the picture stands then too.
// A start stands at once in the light it would have after a long run (a new figure starts the layer anew, and the whole
// picture fades in over the old one), a fifth under it at first so that it never comes as a flash, and at a
// place of its own in the pattern, told by the two levels.
const work = (): number => told.busy
const state: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  const last = state.at(vec2(0, 0))
  const waits = step(0.5, told.ask)
  let hand = 0
  for (const each of pointers) hand = max(hand, smoothstep(0, 0.4, each.age) * (1 - smoothstep(0, 0.8, each.gone)))
  const pace = max((1.4 * work()) / (work() + 0.12), 0.35 * hand) * (1 - told.ask)
  // Two fifths of the full light at a tenth of the full work, seven at a quarter: a usual hour lies in the upper part.
  const wanted = ((1.18 * work()) / (work() + 0.18)) * (1 - told.ask)
  const seed = 40 + 900 * fract(told.context * 17.3 + told.week * 29.7)
  if (first) return vec4(seed, 0.78 * wanted, waits, 30 * waits)
  const light = last.g + (wanted - last.g) * (1 - exp(-dt / 0.9)) - 0.0006 * step(wanted, 0.0005)
  const calm = last.b + (waits - last.b) * (1 - exp(-dt / 1.1)) + 0.0006 * (2 * step(0.5, waits) - 1)

  return vec4(last.r + dt * pace, max(light, 0), clamp(calm, 0, 1), min((last.a + dt) * waits, 30))
})

// ---- The dial, for what moves by itself. ----

// How strong it is (0, 1 and 1.4 at life 0, 1 and 2), and how much of it there is and how far it reaches (-1, 0 and 1).
// The answer to a hand and the sign of a wait are not scaled by it, so where a hand is the second is never under 0.
const lifeGain = (): number => told.life * (1.3 - 0.3 * told.life)
const lifeMore = (stirred: number): number => max(told.life, min(stirred * 1.5, 1)) - 1

// The light's colors, read from the picture so that a person's own hues arrive by themselves: the context's edge, the
// week's edge, and the empty sky between them (twice). The fourth lane is no color: it is how far the light keeps from
// the mark of the cell's number (`liftOver`).
const tints: Buffer = buffer({ size: [4, 1], float: 16, filter: 'nearest' }, (p: Pixel) => {
  const sky = scene.sample(vec2(0.5, 1 - (hemBase() + crestBase()) / 2000)).rgb
  // When the copies are picked from `auto` to 3, or back, the picture is the same, so the layer goes on, and for about half
  // a second `labels` eases past the numbers of the shared places. Till it stands on a whole number the lift stays. Then an
  // old one goes by 60 points a second: after a new size of the window it can be too large.
  const stands = step(abs(fract(told.labels + 0.5) - 0.5), 0.02)
  const lift = max(liftOver(p.cell.x), first ? 0 : tints.at(p.cell).a - 60 * stands * dt)
  if (p.cell.x > 1.5) return vec4(sky, lift)
  const isWeek = step(0.5, p.cell.x)
  let seen = vec3(0)
  for (const x of [0.06, 0.24, 0.8, 0.93]) {
    const y = mix(hemAt(x * 1000, hemBase()) - 5, crestAt(x * 1000, crestBase()) + 5, isWeek)
    seen = vec3(seen + scene.sample(vec2(x, 1 - y / 1000)).rgb / 4)
  }
  // By night: the hue alone, at full strength. By day: the wash's own ink, deepened.
  const lit = vec3(max(seen - sky, vec3(0)))
  const glow = vec3(lit / max(max(lit.r, max(lit.g, lit.b)), 0.02))
  const ratio = vec3(clamp(seen / max(sky, vec3(0.2)), vec3(0.05), vec3(1)))
  const ink = vec3(sky * ratio * ratio)

  return vec4(mix(glow, ink, lightWindow()), lift)
})

// How far the folds fall aslant: a little by night, much by day, as cloth is drawn on paper (an upright fold there would
// read as the side of a stain).
const LEAN_NIGHT = 0.08
const LEAN_DAY = 0.62

// The cloth under the hand: r how far the rays are pushed aside (points), g how far the curtain is parted (0 to 1),
// b how stirred its light is. It gives in about a third of a second, closes over a second or two, and comes to nothing.
// And a, which no hand moves: how much deeper the light starts, over a label's mark (points); 0 from 62 points beside it.
const cloth: Buffer = buffer({ scale: 0.125, float: 16 }, (p: Pixel) => {
  const last = first ? vec4(0, 0, 0, 0) : cloth.sample(p.uv)
  // The gap leans as the folds around it do: one way in the upper curtain, the other in the lower.
  const isUpper = step(1 - (hemBase() + crestBase()) / 2000, p.uv.y)
  const lean = mix(LEAN_NIGHT, LEAN_DAY, lightWindow()) * (2 * isUpper - 1)
  let push = 0
  let part = 0
  let stir = 0
  for (const hand of pointers) {
    const way = vec2(hand.at - hand.was)
    const along = clamp(dot(vec2(p.point - hand.was), way) / max(dot(way, way), 0.01), 0, 1)
    const off = vec2(p.point - hand.was - way * along)
    const aside = off.x + off.y * lean
    // a curtain is brushed over a tall stretch and a narrow one: the cloth hangs
    const far = length(vec2(aside, off.y * 0.36)) / mix(62, 80, hand.down)
    const bell = exp(-far * far)
    const live = smoothstep(0, 0.3, hand.age) * (1 - smoothstep(0, 0.6, hand.gone)) * mix(1, 0.5, hand.over)
    push = push + aside * bell * live
    part = max(part, bell * live)
    stir = max(stir, 1.3 * exp(-far * far * 0.32) * live)
  }
  const give = 1 - exp(-dt * mix(1.1, 6, step(last.g, part)))

  // The stirred light rises to its mark and stays there under a moving hand, so it cannot pile up or blink.
  const glow = last.b + (stir - last.b) * (1 - exp(-dt * mix(0.7, 7, step(last.b, stir))))
  // By day the push comes in more slowly: the dark folds jump to the other side as it turns, and flash under a fast hand.
  const pushed = mix(last.r, clamp(push, -60, 60), give * mix(1, 0.4, lightWindow() * step(last.g, part)))

  // The first mark hangs from the upper curtain's edge, the others stand on the lower one's. The light of a mark spreads by
  // up to 25 points to each side: the lift is whole for 26, and gone at 62, so that a ray's foot rises to it on a slope.
  let lift = 0
  for (let i = 0; i < 4; i++) {
    const aside = abs(p.point.x - (markAt(i, mix(hemBase(), crestBase(), step(0.5, i)), size.x, size.y) * size.x) / 1000)
    lift = max(lift, tints.at(vec2(i, 0)).a * (1 - smoothstep(26, 62, aside)) * abs(isUpper - step(0.5, i)))
  }

  return vec4(pushed * step(0.05, max(pushed, -pushed)), max(mix(last.g, part, give) - 0.0008, 0), max(glow - 0.0015, 0), lift)
})

// One curtain's light at a place, as a change of the drawing's own: over 0 a ray (night) or a fold's ink (day), under 0
// the dark, or the bare paper, between two. `deep` is how far inside its edge the place lies (points), `long` how far
// its light reaches, `run` its clock, `lane` which curtain, `full` how much its level gives it, `up` the work's light,
// `calm` how far Claude's waiting has stilled it, `wave` the one swell that runs outward as the waiting begins.
const curtain = (x: number, deep: number, long: number, run: number, lane: number, full: number, hand: vec4, day: number, up: number, calm: number, wave: number): number => {
  const d = max(deep, 0)
  const more = lifeMore(hand.b)
  // The folds: the cloth is gathered and spread along the edge, and hangs in long bends, no two alike and none straight.
  const a = x / 190 + run * 0.045 + lane
  const b = x / 83 - run * 0.07 + lane * 2
  const lean = (mix(0.18, 0.24, day) * sin(x / 330 - run * 0.03 + lane * 3) + mix(LEAN_NIGHT, LEAN_DAY, day)) * d
  const bend = 13 * sin(d / 130 + x / 240 + run * 0.05 + lane * 2) + 4 * sin(d / 57 - x / 170 + run * 0.04)
  const u = x - hand.r + lean + bend + 34 * sin(a) + 11 * sin(b)
  const gathered = 1 + (34 / 190) * cos(a) + (11 / 83) * cos(b)
  const change = run * 0.005 + lane * 0.37 + d * 0.00008
  const front = noise.sample(vec2(u / mix(1000, 1300, day) + run * 0.0022, change))
  const behind = noise.sample(vec2((u - lean * mix(0.4, 0.45, day)) / 1400 - run * 0.0031 + 0.4, change + 0.31))
  // The threads of the cloth, 40 to 110 points apart and never evenly: they part a broad ray into slender ones, and are
  // what a hand gathers.
  const thread = smoothstep(0.1, 0.95, 0.5 + 0.5 * sin((TAU * u) / 62 + 4.5 * front.b + 3 * behind.g)) * (0.74 + 0.26 * sin((TAU * u) / 149 + 6 * front.a))
  // Each ray reaches its own way up. Its foot is soft: it starts inside the curtain and stands on no line.
  // Over a label's mark it starts deeper.
  const inside = deep - hand.a
  const foot = smoothstep(4, 74, inside)
  const tall = long * mix(0.6, mix(2.8, 2.6, day), front.g) * (1 + 0.3 * more)
  const fall = exp(-d / tall)
  const inner = d - long * mix(0.3, 1.5, behind.a)
  const back = smoothstep(-0.9 * long, 0.5 * long, inner) * exp(-max(inner, 0) / (long * 1.6))
  // By night: rays, bunched, over a paler, further curtain. A bunch bends toward its top first and is then parted by the
  // threads, so that it never fills up to one broad beam.
  const strand = smoothstep(0.2 - 0.1 * more, 0.95 - 0.1 * more, front.r * 0.75 + front.g * 0.25)
  const bunch = strand * (0.35 + smoothstep(0.12, 0.8, front.g)) * gathered
  const night = (4.6 * bunch * (0.22 + thread) * fall) / (1 + 0.5 * bunch)
  const further = back * (smoothstep(0.2, 0.95, behind.r * 0.7 + behind.g * 0.3) * (0.5 + 0.6 * thread) * 0.95 - 0.16) - 0.42 * fall
  // By day a fold is a stroke of thin ink that leans, and a paler one crosses behind it. They come in bunches with bare
  // paper between, some broad and some thin, so that they never stand in a row like hatching.
  const crowd = smoothstep(0.2, 0.8, front.b)
  const stroke = smoothstep(mix(0.48, 0.36, crowd) - 0.02 * more, mix(0.7, 0.8, crowd) - 0.02 * more, front.r * 0.6 + front.g * 0.4) * mix(0.55, 1.1, crowd) * (0.42 + 0.9 * thread)
  const under = smoothstep(0.42, 0.75, behind.r * 0.6 + behind.g * 0.4)
  const ink = stroke * gathered * 3.1 * fall
  const paler = under * back * (0.95 + 0.7 * sin((TAU * (u - 0.3 * lean)) / 104 + 3 * behind.b)) - 0.4 * fall
  // Where a hand has brushed, the cloth opens in the middle and is gathered into a few slender folds along both sides.
  const open = clamp(hand.g, 0, 1)
  const sides = clamp(hand.b * 1.1 - open * 1.4, 0, 1) * exp(-d / (long * mix(2.2, 1.8, day))) * thread * mix(1.9, 1.9 + 0.7 * crowd, day)
  const stirred = clamp(max(up, hand.b * 0.4 * (1 - calm)), 0, 1.5)
  // Claude waits: the folds draw together into one even light along both edges, and stand. It is a state of the scene and
  // no reading, so it shows at a low level too, where the curtain is shallow and the light starts nearer to its edge.
  const even = smoothstep(4, 44, inside) * exp(-d / (long * 1.15)) * (mix(0.85, 1.4, day) + 0.75 * wave) * calm * mix(0.9, 1, full)

  return even * (1 - open) + foot * ((mix(night, ink, day) * stirred + mix(further, paler, day) * up) * full * (1 - open) + (sides * 1.3 - mix(0.9, 0.7, day) * open * exp(-d / (long * mix(2.5, 1.6, day)))) * full)
}

// How many bright folds lie in the bare margins just now is chance, and the whole curtain would swell and pale with it (by
// half, over ten seconds). So the folds are counted at 48 places of each curtain's edge (r the upper, g the lower), and
// the light is given a little more when they are few: it wanders about and stays as much. It hangs on the drift alone.
const steadyAt = (run: number, lane: number, day: number): number => {
  let sum = 0
  let all = 0.001
  for (let i = 0; i < 48; i++) {
    const x = ((i + 0.5) / 48) * size.x
    const bare = mix(0.06, 1, clamp(asideOf(x) / 160, 0, 1))
    const u = x + mix(LEAN_NIGHT, LEAN_DAY, day) * 60 + 34 * sin(x / 190 + run * 0.045 + lane) + 11 * sin(x / 83 - run * 0.07 + lane * 2)
    const fold = noise.sample(vec2(u / mix(1000, 1300, day) + run * 0.0022, run * 0.005 + lane * 0.37 + 0.005))
    const crowd = smoothstep(0.2, 0.8, fold.b)
    const ray = smoothstep(0.2, 0.95, fold.r * 0.75 + fold.g * 0.25) * (0.35 + smoothstep(0.12, 0.8, fold.g))
    const stroke = 1.6 * smoothstep(mix(0.48, 0.36, crowd), mix(0.7, 0.8, crowd), fold.r * 0.6 + fold.g * 0.4) * mix(0.55, 1.1, crowd)
    sum = sum + mix(ray, stroke, day) * (0.5 + fold.g) * bare
    all = all + bare
  }

  return clamp(0.42 / max(sum / all, 0.05), 0.6, 1.6)
}
const steady = buffer({ size: [1, 1], float: 16, filter: 'nearest' }, () => {
  const run = state.at(vec2(0, 0)).r

  return vec4(steadyAt(run, 0, lightWindow()), steadyAt(run + 200, 1.7, lightWindow()), 0, 1)
})

// Both curtains in color, worked out at half a pixel a point, premultiplied.
const light = buffer({ scale: 0.5, float: 16 }, (p: Pixel) => {
  const x = (p.point.x / size.x) * 1000
  const y = size.y - p.point.y
  const unit = size.y / 1000
  const day = lightWindow()
  const now = state.at(vec2(0, 0))
  const hand = cloth.sample(p.uv)
  const hem = hemBase()
  const crest = crestBase()
  const aside = asideOf(p.point.x)
  const front = (aside + 120 - now.a * 210) / 190
  // A clock of 0 has no wave: it stands at 0 at once as a wait ends, while the even light still fades.
  const wave = exp(-front * front) * step(0.001, now.a)
  const up = vec2(steady.at(vec2(0, 0)).rg * (now.g * lifeGain()))
  // A low level is quieter, and never quiet: the life in a curtain is near its whole from a third on.
  const full = vec2(mix(0.3, 1, smoothstep(0, 0.45, told.context)), mix(0.3, 1, smoothstep(0, 0.45, told.week)))
  const upper = curtain(p.point.x, hemAt(x, hem) * unit - y, hemFade(hem) * unit, now.r, 0, full.x, hand, day, up.x, now.b, wave)
  const lower = curtain(p.point.x, y - crestAt(x, crest) * unit, crestFade(crest) * unit, now.r + 200, 1.7, full.y, hand, day, up.y, now.b, wave)
  const show = mix(0.06, 1, clamp(aside / 160, 0, 1)) * clearOfLabels(vec2(p.point.x, y))
  const both = vec2(upper * told.ctxOn * show, lower * told.weekOn * show)
  const ray = vec2(max(both.x, 0), max(both.y, 0))
  const dark = max(-both.x, 0) + max(-both.y, 0)
  const cool = tints.at(vec2(0, 0)).rgb
  const warm = tints.at(vec2(1, 0)).rgb
  const sky = tints.at(vec2(2, 0)).rgb
  // Bright rays bunch up at times: the light bends toward its top, so that a bunch glows and does not glare.
  const lit = mix(0.36, 0.46, day) * (1 - exp(-(ray.x + ray.y) * mix(0.8, 0.95, day)))
  const hue = vec3((cool * ray.x + warm * ray.y) / max(ray.x + ray.y, 0.001))
  const shade = clamp(dark * 0.55, 0, mix(0.5, 0.6, day))

  return vec4(hue * lit + sky * shade * (1 - lit), lit + shade * (1 - lit))
})

// One read a pixel: all the light is worked out small, and it is soft enough to be read back as it is.
const view = picture((p: Pixel) => light.sample(p.uv))

export default shader({ fps: 30, passes: [mode, noise, state, tints, cloth, steady, light, view] })
