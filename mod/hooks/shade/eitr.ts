// The layer of eitr: a shader the app plays over the drawing (../look/eitr.ts), in which the eitr comes down the drips while
// there is work.
//
// The Svg under this file is the whole truth: twenty drips for the week, a pool for the session, the labels. While Claude
// works slow soft swells slide down the drips into their beads, by night a faint light and on paper a paler wash drifts in
// the pool, and very seldom a bead in the margins lets one drop go: it falls, meets the pool, sends one damped ring over it,
// and sinks. A pointer draws a wake in the pool, gathers a little light at the rim under it, and the drips near it lean away.
// While Claude waits for the person all of it holds still: every bead beside the words is full, a drop hangs on each side
// where a bead is free, and a band of the rim's color stands under the pool's rim; the answer lets the drops fall. With no
// work, no wait and no pointer it draws nothing and the picture rests. What it draws is laid over the Svg with its cover
// multiplied in: at a cover of 0 the Svg shows as it is.
//
// Claude Code 2.1.318 has no types for this module: so each import stands on one line under a ts-ignore, and every
// parameter is typed.
// @ts-ignore
import { abs, buffer, clamp, composer, cos, dot, dt, exp, first, floor, fract, length, max, min, mix, mod, picture, pointer, pointerCount, pointers, scene, shader, shapes, sin, size, smoothstep, sqrt, step, table, values, vec2, vec3, vec4 } from 'claude-code/shader'
// @ts-ignore
import type { Buffer, Pixel, Spot } from 'claude-code/shader'

// The Backdrop hook sends these (`valuesOf` in ./index.ts). context and week are the shares the drawing draws (`levels`
// in ../look/eitr.ts), ctxOn and weekOn are 0 while a level is not told; busy is how much is going on in the session; ask
// is 1 while Claude waits for the person; labels is where the labels stand (0 in the picture, 1 the foot, 2 the top, 3 the
// context at the top and the week at the foot, and 4 more with three copies of each, which this layer has no use for);
// life is the dial for what moves by itself: 0 none of it, 1 its plain measure, 2 the most.
const told = values({ context: [0, 1], week: [0, 1], ctxOn: [0, 1], weekOn: [0, 1], busy: [0, 1], ask: [0, 1], labels: [0, 8], life: [0, 2] })

// ---- NUMBERS COPIED FROM THE DRAWING, since a shader takes nothing from another file. Each names what it copies in
// ../look/eitr.ts or ../look/place.ts; scripts/specs/shade.spec.mjs holds this block against those files. ----
// eitr.ts, DRIPS: place across the window, length against the reading, thickness; the beaded ones first, then the threads.
// The fourth number is this file's own: 1 for a bead that may let a drop fall (the ones toward the words, but for those a
// week's label hangs from), 0 for the other beads, under 0 for a thread.
const DRIPS = table([
  [0.023, 0.8, 0.9, 0], [0.046, 1, 1.05, 0], [0.063, 0.62, 0.8, 0], [0.1, 0.87, 1, 1], [0.128, 0.7, 0.85, 1],
  [0.176, 1, 1, 0], [0.758, 0.86, 0.95, 1], [0.794, 0.64, 0.8, 1], [0.828, 1, 1.05, 1], [0.874, 0.78, 0.9, 1],
  [0.906, 0.94, 1, 0], [0.94, 0.61, 0.8, 0], [0.969, 0.84, 0.95, 0],
  [0.23, 0.96, 1, -1], [0.274, 0.68, 0.8, -1], [0.385, 0.52, 0.7, -1], [0.505, 0.8, 0.8, -1], [0.605, 0.6, 0.7, -1],
  [0.664, 1, 1, -1], [0.706, 0.72, 0.85, -1],
])
const BEADS = 13
const ALL_DRIPS = 20
// eitr.ts, WEEK_AT (as many as AUTO draws): the drips a week's label hangs from, place and length.
const TAGGED = [[0.046, 1], [0.176, 1], [0.906, 0.94]] as const
// eitr.ts, BASE, MEET and reach: how far a share reaches, of the window's height.
const BASE = 0.06
const MEET = 0.5
const reach = (share: number): number => BASE + (MEET - BASE) * clamp(share, 0, 1)
// eitr.ts, draw: the height of a drip's box (0 0 100 1000, meet), and the pool's box, across and up (0 0 2000 1000, slice).
const DRIP_BOX = 1000
const POOL_BOX = [2000, 1000] as const
// eitr.ts, r0 in draw: a bead's radius, in the units of a drip's box.
const beadOf = (week: number, thick: number): number => (9 + 9 * week) * thick
// eitr.ts, pts in draw, of its first layer: the drawn waves about the pool's mean surface, down, by a place across, both in
// the units of the pool's box.
const waveAt = (across: number): number => 9 * sin(across / 151 + 0.7) + 5.4 * sin(across / 67 + 2.1)
// eitr.ts, notches in draw: the two marks at the window's sides, so many thousandths of its width in, and so many of its
// height to each side of the middle.
const NOTCH = [13, 9] as const
// place.ts, TOP_EDGE and a copy with every line it can carry: no label at the top reaches further down than this share.
const TOP_FOOT = 0.212
// place.ts, LEFT, RIGHT and LEFT_GAP: where those labels stand across, in shares: further from the middle than TOP_SIDES,
// or no further from TOP_GAP's first number than its second.
const TOP_SIDES = 0.39
const TOP_GAP = [0.18, 0.03] as const
// eitr.ts, DRIPS, WEEK_AT and CONTEXT_AT: where the picture's own inks are read, clear of every label: a bead (the drip at
// this row of DRIPS), the pool (at this share across, so far under its rim and under its mean surface, in the units of its
// box), and the bare ground (shares from the left and from the foot).
const BEAD_ROW = 3
const CLEAR_AT = 0.14
const RIM_UNDER = 11
const DEEP_UNDER = 120
const GROUND_AT = [0.34, 0.52] as const
// eitr.ts, CONTEXT_AT and draw: where the context's figure stands near the left and the right side, in shares, and how far
// its middle lies under the pool's mean surface, in the units of the pool's box.
const FIGURE_AT = [0.06, 0.94, 40] as const
// ---- END OF THE COPIED NUMBERS. ----

// One unit of a drip's box and of the pool's, in points.
const dripUnit = (): number => size.y / DRIP_BOX
const poolUnit = (): number => max(size.x / POOL_BOX[0], size.y / POOL_BOX[1])
// How far down the longest drip hangs, a bead's radius, the pool's mean surface and its drawn rim, in points; the last two
// above the window's foot.
const longest = (): number => reach(told.week) * size.y
const beadRadius = (thick: number): number => beadOf(told.week, thick) * dripUnit()
const level = (): number => POOL_BOX[1] * reach(told.context) * poolUnit()
const rimAt = (x: number): number => level() - poolUnit() * waveAt(POOL_BOX[0] / 2 + (x - size.x * 0.5) / poolUnit())

const luma = (c: vec3): number => dot(c, vec3(0.3, 0.6, 0.1))
const lumaAt = (uv: vec2): number => luma(scene.sample(uv).rgb)
const chance = (n: number): number => fract(sin(n * 12.9898 + 4.1) * 43758.5453)

// 0 in a dark window, 1 in a light one, read once from three places of the picture, of which two decide.
const mode = buffer({ size: [1, 1], once: true }, () => {
  const votes = step(0.25, lumaAt(vec2(0.5, 0.52))) + step(0.25, lumaAt(vec2(0.3, 0.5))) + step(0.25, lumaAt(vec2(0.7, 0.5)))

  return vec4(step(1.5, votes), 0, 0, 1)
})
const lightWindow = (): number => mode.at(vec2(0, 0)).r

// The picture once more, small and soft, taken at the start: what the inks are read of, since every pass that reads the
// scene itself is charged for the whole of it.
const copy = buffer({ scale: 0.4, once: true, filter: 'linear' }, (p: Pixel) => vec4(scene.sample(p.uv).rgb, 1))

// How far a place across the window lies past the words' column, in points: under 0 over it. The prompt box's left and
// right are the column's. Until the app has measured the box its width is 0: then the middle half is taken.
const pastWords = (x: number): number => {
  const known = step(0.001, composer.z - composer.x)
  const left = mix(0.25, composer.x, known) * size.x
  const right = mix(0.75, composer.z, known) * size.x

  return max(left - x, x - right)
}
// 0 over the words, 1 from 160 points beside them: for what moves.
const beside = (x: number): number => clamp(pastWords(x) / 160, 0, 1)
// The same for what stands still, which may come closer where the margin is narrow, as there is nothing further out;
// in a wide one it fades in over a longer way, with no end to see.
const closeBy = (x: number): number => {
  const known = step(0.001, composer.z - composer.x)
  const margin = (x < size.x * mix(0.5, (composer.x + composer.z) * 0.5, known) ? mix(0.25, composer.x, known) : 1 - mix(0.75, composer.z, known)) * size.x

  return smoothstep(-10, clamp(0.4 * margin, 60, 210), pastWords(x))
}

// ---- How much goes on. ----

// How much work shows: 0 at rest, about 0.4 at a busy of 0.1, 0.7 at 0.25, 1 at 1. The dial scales it, and never how fast
// the swells and the currents run.
const work = (): number => (1.18 * max(told.busy - 0.01, 0)) / (max(told.busy - 0.01, 0) + 0.18)
// What shows of it comes and goes over about a second (the last number of `beat`'s fourth texel), so that the swells
// never stand at once when a turn starts.
const drive = (): number => beat.at(vec2(3, 0)).w * told.life
// Quieter at a low level, near its whole from a third on; nothing where a level is not told.
const weekPull = (): number => mix(0.25, 1, smoothstep(0, 0.45, told.week)) * step(0.5, told.weekOn)
const contextPull = (): number => mix(0.25, 1, smoothstep(0, 0.45, told.context)) * step(0.5, told.ctxOn)

// ---- The labels. ----

// Where the labels are is read from the picture itself, once at a start: their ink is far brighter by night, and far
// darker by day, than anything else the drawing holds (the two marks at the window's sides come next, and are kept as
// well). So a label is kept wherever it stands, at any place, in any window, with any number of copies and lines, and
// beside the marks nothing is kept clear where the drawing shows none. The two numbers lie between the brightness of a
// label's ink and of all else in the drawing, and are no number of its file. A label's thin words are paler than that, the
// more so in a picture drawn coarser than a pixel a point. So there is a second, weaker bound for ink (the green lane),
// which counts only close to ink of the first: `clearing` holds it to that. A single thin letter may still be missed, so
// `swells` keeps out from over the labels at the top by itself.
const INK_BY_NIGHT = 0.35
const INK_BY_DAY = 0.54
const PALE_BY_NIGHT = 0.3
const PALE_BY_DAY = 0.64
// In a picture of half a pixel a point a thin letter is mixed with its ground until it is no darker by day, and no brighter
// by night, than a drip. It still stands out from the ground straight over it and straight under it, a few points away. A
// drip goes on up and down, and the pool lies to one side of its edge, so they hardly do. What stands out by OUT is pale
// ink too, and what stands out by FAR_OUT is ink of the first bound, which nothing but a label and the two marks reaches. In
// a finer picture the thin head of a drip can reach OUT by day, which counts only close to a label.
const OUT_BY_NIGHT = 0.09
const OUT_BY_DAY = 0.13
const FAR_OUT_BY_NIGHT = 0.12
const FAR_OUT_BY_DAY = 0.19
const ink = buffer({ scale: 0.5, once: true, filter: 'linear' }, (p: Pixel) => {
  const day = lightWindow()
  // By night all of it is turned over, so that ink is the least of its place in both modes.
  const turn = day > 0.5 ? 1 : -1
  let least = 9
  let most = 0
  let pale = 0
  for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const) {
    const v = lumaAt(vec2(p.uv + vec2(x, y) / size))
    least = min(least, v * turn)
    most = max(most, day > 0.5 ? step(v, INK_BY_DAY) : step(INK_BY_NIGHT, v))
    pale = max(pale, day > 0.5 ? step(v, PALE_BY_DAY) : step(PALE_BY_NIGHT, v))
  }
  let over = -9
  let under = -9
  for (const off of [3, 6, 9] as const) {
    over = max(over, luma(copy.sample(vec2(p.uv + vec2(0, off) / size)).rgb) * turn)
    under = max(under, luma(copy.sample(vec2(p.uv - vec2(0, off) / size)).rgb) * turn)
  }
  const out = min(over, under) - least
  most = max(most, step(day > 0.5 ? FAR_OUT_BY_DAY : FAR_OUT_BY_NIGHT, out))
  pale = max(pale, step(day > 0.5 ? OUT_BY_DAY : OUT_BY_NIGHT, out))

  // The outermost pixels of a picture may be half drawn.
  return vec4(vec2(most, pale) * step(3, min(min(p.point.x, size.x - p.point.x), min(p.point.y, size.y - p.point.y))), 0, 1)
})
// The way from each place to the nearest ink, first along the row, then over the rows, 50 points at the most. A step
// aside counts for less than half of one up or down, so that a short line's ends are kept as far out as a long one's.
const FAR = 50
const ASIDE = 0.4
// The second number says where the nearest pale ink of the row lies, in texels aside from here, -31 to 31, laid out over 0
// to 1 with here at a half; 0 where the row holds none.
const along = buffer({ scale: 0.25, once: true, filter: 'nearest' }, (p: Pixel) => {
  let near = 1
  let pale = 99
  for (let i = -31; i <= 31; i += 1) {
    const found = ink.sample(vec2(p.uv.x + (i * 4) / size.x, p.uv.y))
    near = min(near, found.r > 0.04 ? (abs(i) * 4 * ASIDE) / FAR : 1)
    if (found.g > 0.04 && abs(i) < abs(pale)) pale = i
  }

  return vec4(near, pale < 32 ? (pale + 32) / 64 : 0, 0, 1)
})
// Pale ink is a label's where ink of the first bound lies no further aside than BESIDE points, in its own row or in one of
// the ROWS over it, which are 4 points high: a label's figure stands at the head of its line, and a thin line under it.
const BESIDE = 72
const ROWS = 4
const clearing = buffer({ scale: 0.25, once: true, filter: 'linear' }, (p: Pixel) => {
  let near = 1
  for (let i = -12; i <= 12; i += 1) {
    const row = clamp(p.cell.y + i, 0, 0.25 * size.y)
    const found = along.at(vec2(p.cell.x, row))
    let off = found.r
    if (found.g > 0) {
      const aside = floor(found.g * 64 + 0.5) - 32
      let strong = 1
      for (let j = 0; j <= ROWS; j += 1) strong = min(strong, along.at(vec2(p.cell.x + aside, min(row + j, 0.25 * size.y))).r)
      if (strong * FAR <= BESIDE * ASIDE) off = min(off, (abs(aside) * 4 * ASIDE) / FAR)
    }
    near = min(near, sqrt(off * off + (i * i * 16) / (FAR * FAR)))
  }

  return vec4(near, 0, 0, 1)
})
// How far a place is from a label's ink, in points, 0 to 50.
const awayAt = (uv: vec2): number => clearing.sample(uv).r * FAR
// The soft ground a label at the foot stands on keeps its size where its lowest row is not told, or is too thin to be found:
// it then reaches some 30 points below the letters. So what stirs the water keeps this much further out under a label.
const GROUND_BELOW = 18
// How far down from the top the drips stand still: past the labels at the top and at split, so that a drip bends as one.
const placeOf = (): number => told.labels - 4 * step(3.5, told.labels)
const stillTop = (): number => (placeOf() > 1.5 ? (TOP_FOOT + 0.013) * size.y : 0)

// The picture's own inks, read from it, so every palette and both modes are followed: a bead, the pool's rim, the
// ground, the pool's own deep. Four texels a frame.
const inks = buffer({ size: [4, 1], filter: 'nearest' }, (p: Pixel) => {
  const drip = DRIPS.at(BEAD_ROW)
  const bead = vec2(drip.x, 1 - (longest() * drip.y - beadRadius(drip.z)) / size.y)
  const rim = vec2(CLEAR_AT, (rimAt(CLEAR_AT * size.x) - RIM_UNDER * poolUnit()) / size.y)
  const deep = vec2(CLEAR_AT, max(level() - DEEP_UNDER * poolUnit(), 0.012 * size.y) / size.y)
  const at = p.cell.x < 0.5 ? bead : p.cell.x < 1.5 ? rim : p.cell.x < 2.5 ? vec2(GROUND_AT[0], GROUND_AT[1]) : deep

  return vec4(copy.sample(at).rgb, 1)
})

// ---- The clock: when a bead lets go. ----

// Texel 0: the beat so far, the drops let go so far, seconds until a pointer may shake another loose, how far the held
// drops have gathered. Texel 1: a drop let go this frame (1), from which bead, how old it starts (a held drop as old as
// it had gathered, so that it goes on from its size), a chance. Texel 2: how far the swells and currents have run, how
// still it all is, the beads that hold a drop, left and right of the words (under 0: none). Texel 3: the start's own
// seed, from the levels, so that a start at other levels looks another way; a second drop let go this frame, from which
// bead; and how much of the work shows, which follows the work over about a second.
const GATHER = 2.2
const beat: Buffer = buffer({ size: [4, 1], float: 32, filter: 'nearest' }, (p: Pixel): vec4 => {
  const was = beat.at(vec2(0, 0))
  const run = beat.at(vec2(2, 0))
  const seed = first ? chance(floor(told.context * 1000) * 0.37 + floor(told.week * 1000) * 0.13) : beat.at(vec2(3, 0)).x
  const asked = step(0.5, told.ask)
  const count = first ? 0 : was.y
  // A drop falls of itself only while work goes on and the week is well spent: at the most one in about 39 seconds
  // on the mean and never two within 25 (29 and 19 with the dial at its end). At half a week they come nine tenths as
  // often as at a full one, at a third about four tenths as often, and under a tenth not at all. Never in time.
  const often = told.life * 0.35 + 0.65 * min(told.life, 1)
  const pace = 0.026 * work() * often * smoothstep(0.1, 0.6, told.week) * weekPull() * mix(0.6, 1.5, chance(count + seed * 9)) * (1 - asked)
  const old = first ? 0.6 * seed : was.x
  const phase = old + dt * pace
  const tick = first ? 0 : floor(phase) - floor(old)
  const wait = first ? 1.5 : max(was.z - dt, 0)
  // At a start that finds Claude waiting the drops hang already.
  const held = first ? asked * step(0.5, told.weekOn) : was.w
  // The answer came: the held drops fall. One that has gathered for less than six tenths goes back into its bead.
  const letGo = (1 - asked) * step(0.6, held)

  // Which bead: one of the free ones, beside the words' column, with no label under it on a drop's way.
  let best = 0.02
  let pick = -1
  let nearest = 1000
  let shaken = -1
  let closeLeft = 5
  let closeRight = 5
  let left = -1
  let right = -1
  const middle = composer.z - composer.x > 0.001 ? (composer.x + composer.z) * 0.5 : 0.5
  for (let i = 0; i < BEADS; i++) {
    const drip = DRIPS.at(i)
    const x = drip.x * size.x
    const under = 1 - (longest() * drip.y + 45 * dripUnit()) / size.y
    const room = min(awayAt(vec2(drip.x, under)), awayAt(vec2(drip.x, under - 0.05)))
    const free = drip.w * step(13, room) * step(0.3, beside(x))
    const luck = free * (0.05 + chance(i * 3.3 + count * 7.31 + seed * 5))
    if (luck > best) {
      best = luck
      pick = i
    }
    const off = abs(drip.x - middle) + (1 - free) * 9
    if (drip.x < middle && off < closeLeft) {
      closeLeft = off
      left = i
    }
    if (drip.x >= middle && off < closeRight) {
      closeRight = off
      right = i
    }
    const tip = vec2(x, size.y - longest() * drip.y + beadRadius(drip.z))
    for (const hand of pointers) {
      const live = step(0.2, hand.age) + hand.down
      const far = length(vec2(hand.at - tip)) + (1 - free) * 999 + (live > 0.5 && hand.gone <= 0 ? 0 : 999)
      if (far < nearest) {
        nearest = far
        shaken = i
      }
    }
  }
  const shake = step(nearest, 46) * step(wait, 0) * (1 - asked) * step(0.25, told.week) * step(0.5, told.weekOn)
  const chosen = letGo > 0.5 ? max(run.z, run.w) : shake > 0.5 ? shaken : tick > 0.5 ? pick : -1
  const second = letGo > 0.5 ? min(run.z, run.w) : -1
  const falls = step(-0.5, chosen)
  const fallsToo = step(-0.5, second)

  const calm = first ? asked : run.y + (asked - run.y) * (1 - exp(-dt * 1.6))
  // The way run so far, and never seconds times a pace, so that nothing jumps when the pace changes.
  const flow = (first ? seed * 40 : run.x) + dt * step(0.001, work()) * mix(0.6, 1, told.busy) * (1 - calm)
  const filling = held + dt / GATHER
  const nextHeld = max(left, right) < -0.5 || letGo > 0.5 ? 0 : asked > 0.5 && told.weekOn > 0.5 ? min(filling, 1) : max(held - dt, 0)
  const isHeld = held > 0.01 && !first

  return p.cell.x < 0.5
    ? vec4(phase, count + falls + fallsToo, shake > 0.5 ? 14 : wait, nextHeld)
    : p.cell.x < 1.5
      ? vec4(falls, chosen, letGo > 0.5 ? GATHER * held : 0, chance(count + 0.9))
      : p.cell.x < 2.5
        ? vec4(flow, calm, isHeld ? run.z : left, isHeld ? run.w : right)
        : vec4(seed, fallsToo, second, first ? work() : beat.at(vec2(3, 0)).w + (work() - beat.at(vec2(3, 0)).w) * (1 - exp(-dt * 3)))
})

// ---- The drops. ----

// A drop is a little over half as wide as the bead it leaves; one that is held is larger.
const HELD = 1.4
const dropRadius = (thick: number): number => 0.55 * beadRadius(thick) + 1.2

// One column a drop. Row 0: seconds since it began to gather (under 0: none), its bead, how far under the surface it
// lands, how large it is. Row 1: its height, its speed down, seconds since it landed (under 0: it has not), its place across.
const SLOTS = 4
const drops: Buffer = buffer({ size: [SLOTS, 2], float: 32, filter: 'nearest' }, (p: Pixel): vec4 => {
  const i = p.cell.x
  const mine = drops.at(vec2(i, 0))
  const body = drops.at(vec2(i, 1))
  const said = beat.at(vec2(1, 0))
  const also = beat.at(vec2(3, 0))
  const slot = mod(beat.at(vec2(0, 0)).y - 1, SLOTS)
  const isSecond = also.y > 0.5 && abs(mod(slot + SLOTS - 1, SLOTS) - i) < 0.5
  const isNew = isSecond || (said.x > 0.5 && abs(slot - i) < 0.5)
  const bead = isSecond ? also.z : said.y
  const drip = DRIPS.at(bead)
  const live = !first && mine.x >= 0

  const age = isNew ? said.z : live ? mine.x + dt : -1
  const deep = isNew ? mix(0.1, 0.36, said.w) * min(level(), 300) + 12 * poolUnit() : mine.z
  const wide = isNew ? (said.z > 0 ? HELD : 1) * dropRadius(drip.z) : mine.w

  const x = isNew ? drip.x * size.x : body.w
  const start = size.y - longest() * drip.y
  const isLoose = age >= GATHER
  // Eitr is thick: it gathers speed slowly and then falls at an even pace, about 200 points a second.
  const speed = isNew ? 0 : isLoose ? body.y + (300 - 1.5 * body.y) * dt : 0
  const height = isNew ? start : body.x - speed * dt
  const floorAt = told.ctxOn > 0.5 ? rimAt(x) - deep : -60
  const landed = isNew || !live ? -1 : body.z >= 0 ? body.z + dt : isLoose && height <= floorAt ? 0 : -1
  const over = landed > 0.6 || (told.ctxOn < 0.5 && height < -50)

  return p.cell.y < 0.5 ? vec4(over && !isNew ? -1 : age, isNew ? bead : mine.y, deep, wide) : vec4(landed >= 0 && !isNew ? floorAt : height, speed, landed, x)
})

// ---- The pool's skin. ----

// Where each pointer's finger is in the thick water: it comes after the pointer, by about a tenth of a second, so its
// path has no corners. Now, and a frame ago. A pointer that has just come, or that took another's place, starts anew.
// The fifth texel keeps the water calmer under a hurried hand: how fast the quickest hand has gone of late, in points a
// second; seconds since the last press; how much of a ring that press was let make, which is little when the one before it
// is hardly gone, and by day, where a ring is ink on paper, for a little longer; and whether that press came long after the
// one before it: from 1.1 seconds on a little, from 2 on for certain.
const HURRY = 4
const fingers: Buffer = buffer({ size: [5, 1], float: 32, filter: 'nearest' }, (p: Pixel): vec4 => {
  if (p.cell.x > HURRY - 0.5) {
    const was = fingers.at(p.cell)
    let fast = 0
    let pressed = 0
    for (const hand of pointers) {
      fast = max(fast, length(vec2(hand.at - hand.was)) / max(dt, 0.004))
      pressed = max(pressed, hand.down * step(hand.age, 0))
    }
    const speed = first ? 0 : was.x + (min(fast, 4000) - was.x) * (1 - exp(-dt * (fast > was.x ? 12 : 3)))
    const since = first ? 9 : min(was.y + dt, 9)

    const room = smoothstep(mix(0.25, 0.42, lightWindow()), mix(0.9, 1.1, lightWindow()), since)

    return vec4(speed, pressed > 0.5 ? 0 : since, pressed > 0.5 ? room : first ? 0 : was.z, pressed > 0.5 ? smoothstep(1.1, 2, since) : first ? 0 : was.w)
  }
  if (p.cell.x >= pointerCount) return vec4(-999, -999, -999, -999)
  const hand = pointer(p.cell.x)
  const last = fingers.at(p.cell).xy
  const isNew = first || hand.age <= 0 || last.x < -900 || length(vec2(hand.at - last)) > 420
  const now = vec2(last + (hand.at - last) * (1 - exp(-dt * 9)))

  return isNew ? vec4(hand.at, hand.at) : vec4(now, last)
})

// How each pointer has gone of late, by itself, so that one that rubs a place is known whatever the others do. The first
// row: the way it has gone, eased, and its speed, eased alike: where the speed is far more than the way, it rubs one place.
// The second: where it is, and how long ago it lifted. A press comes as a new pointer, and the hand that goes on after it as
// another, so each takes over from the one that was nearest to it a frame ago, if there was one within 200 points; one that
// lifted earlier counts as farther off, 10 points for a tenth of a second. A hand that leaves the window and is soon back
// comes as a new one too: the way from where it left counts as gone, so a round half outside is a round. One that goes on
// keeps its own last place.
const rubs: Buffer = buffer({ size: [4, 2], float: 32, filter: 'nearest' }, (p: Pixel): vec4 => {
  if (p.cell.x >= pointerCount) return vec4(-999, -999, 0, 0)
  const hand = pointer(p.cell.x)
  if (p.cell.y > 0.5) return vec4(hand.at, hand.gone, 0)
  let near = first ? 0 : 200
  let from = vec2(hand.was)
  let was = vec4(0, 0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const place = rubs.at(vec2(i, 1))
    const far = length(vec2(place.xy - hand.was)) + place.z * 100
    if (far < near) {
      near = far
      from = vec2(far < 0.01 ? hand.was : place.xy)
      was = rubs.at(vec2(i, 0))
    }
  }
  const went = vec2((hand.at - from) / max(dt, 0.004))
  const ease = 1 - exp(-dt * 3)

  return vec4(was.xy + (went - was.xy) * ease, was.z + (length(went) - was.z) * ease, 0)
})

// The pool is seen low over the water, so a ring lies flat: flattest at the far rim, rounder at the near foot.
const flat = (depth: number): number => mix(0.2, 0.42, clamp(depth / (0.5 * size.y), 0, 1))
// The field runs from a little over the rim (v 1) down to the window's foot (v 0): never less than 90 points, so in a
// shallow pool it goes on under the foot, and never more than 0.42 of the window, so a full pool's last rows are left as
// drawn.
const OVER = 18
const fieldTop = (): number => level() + OVER * poolUnit()
const fieldHigh = (): number => clamp(fieldTop(), 90, 0.42 * size.y)
const CELLS = [320, 112] as const
// The seconds the water goes on in a pass, two of them in a frame, however long the frame is: in steps now short and now long
// its shortest waves would build one another up. So in slow frames its waves run slower. What fades goes by the frame's
// own length.
const EVEN = 1 / 60

// A wave field: height, speed, how sharply the water curves there and a little of its slope (what is drawn, a little late,
// so that a spot rubbed back and forth does not flicker), and the eitr still sinking in it.
const pool: Buffer = buffer({ size: CELLS, float: 16, filter: 'linear', repeat: 2 }, (p: Pixel): vec4 => {
  const c = p.cell
  const me = pool.at(c)
  const wide = size.x / CELLS[0]
  const high = fieldHigh() / CELLS[1]
  const at = vec2(p.uv.x * size.x, fieldTop() - (1 - p.uv.y) * fieldHigh())
  const depth = level() - at.y
  const tilt = flat(depth)
  const east = pool.at(vec2(c.x + 1, c.y))
  const west = pool.at(vec2(c.x - 1, c.y))
  const north = pool.at(vec2(c.x, c.y + 1))
  const south = pool.at(vec2(c.x, c.y - 1))
  const curve = (east.r + west.r - 2 * me.r) / (wide * wide) + ((north.r + south.r - 2 * me.r) / (high * high)) * tilt * tilt
  const slope = ((north.r - south.r) / (2 * high)) * tilt

  const t = min(dt, 0.05) * 0.5
  const calm = beat.at(vec2(2, 0)).y
  // The rim, the foot and the two sides soak a wave up.
  const beach = 1 - smoothstep(0, 0.05, min(p.uv.x, 1 - p.uv.x)) * smoothstep(0, 0.06, min(p.uv.y, 1 - p.uv.y))
  // A little of the neighbors' speed: the shortest waves, which the cells cannot draw, die first.
  const smooth = me.g * 0.84 + (east.g + west.g + north.g + south.g) * 0.04
  // How strongly a curve pulls the water back, and so how fast a wave runs. Where the cells are small, as in a small window,
  // it pulls no more than they bear in one step: the waves run slower there, and never build up.
  const pull = min(11500 * EVEN, 0.7 / (EVEN * (1 / (wide * wide) + (tilt * tilt) / (high * high))))
  let speed = (smooth + curve * pull) * exp(-t * (2.5 + 9 * calm + 14 * beach))
  let next = me.r * exp(-t * 0.6) + speed * EVEN
  let ink = 0

  // A drop lands: the water is pressed down in one place and lifted round it, so no bowl stays.
  for (let i = 0; i < SLOTS; i++) {
    const body = drops.at(vec2(i, 1))
    const fresh = body.z >= 0 && body.z < 0.13 ? 1 : 0
    const q = vec2((at - vec2(body.w, body.x)) / vec2(1, tilt))
    const near = dot(q, q) / 260
    speed -= fresh * 190 * t * (1 - near) * exp(-near) * 1.6
    ink = max(ink, (body.z >= 0 && body.z < 0.5 ? body.z / 0.5 : 0) * exp(-dot(q, q) / 680))
  }

  // A pointer: the water under it is held to a height, not pushed again and again, so nothing piles up. Moving, it
  // draws a wake along the stretch it went; pressed, it makes one ring; at rest it does nothing.
  const hurry = fingers.at(vec2(HURRY, 0))
  // Four that are no press within a second are more than one mouse makes on one place: by day they draw no wake, since one
  // wake after another over a place would turn it again and again.
  let many = 0
  for (const hand of pointers) many += 1 - hand.down
  const alone = mix(1, step(many, 3.5), lightWindow())
  for (let i = 0; i < pointerCount; i++) {
    // Where a hand turns sharply its way so far falls behind its speed: the wake thins out round the corner, so that two
    // arms do not meet in a point. By day it thins out sooner: a crest is ink on paper there, and under a small quick to
    // and fro it would come and go at one spot. So it would where a ring and a wake cross: by day a press on a place that a
    // hand rubs makes less of a ring, unless it comes long after the last press, and the wake comes up again over the half
    // second after a press.
    const rub = rubs.at(vec2(i, 0))
    const turning = smoothstep(mix(0.2, 0.35, lightWindow()), mix(0.8, 0.95, lightWindow()), (length(rub.xy) + 1) / (rub.z + 1))
    const unhurried = smoothstep(1300, 450, hurry.x) * smoothstep(320, 120, rub.z - length(rub.xy)) * turning
    const hand = pointer(i)
    const finger = fingers.at(vec2(i, 0))
    const from = vec2((at - finger.zw) / vec2(1, tilt))
    const way = vec2((finger.xy - finger.zw) / vec2(1, tilt))
    const long = length(way)
    const aim = vec2(way / max(long, 0.01))
    const along = dot(from, aim)
    const aside = dot(from, vec2(-aim.y, aim.x))
    // The stretch of this frame, with soft ends that fill the ends of the last one: one even furrow, no beads in it.
    const reached = smoothstep(-30, 30, along) - smoothstep(-30, 30, along - long)
    const waited = mix(1, smoothstep(0.1, 0.6, hurry.y), lightWindow())
    const awake = 0.38 * reached * exp((-aside * aside) / 560) * (1 - hand.down) * unhurried * waited * alone
    const press = 0.4 * hurry.z * mix(1, max(turning, hurry.w), lightWindow()) * exp(-dot(from, from) / 260) * hand.down * (1 - smoothstep(0.08, 0.16, hand.age))
    const heard = mix(1, 0.4, hand.over) * step(hand.gone, 0.25)
    next += ((-2 - next) * awake + (-2.1 - next) * press) * heard
  }
  next = clamp(next, -3, 3)

  // The eitr that fell in: it spreads, sinks a little, curls, and is gone in about five seconds.
  const curl = vec2(sin(at.y / 17 + at.x / 41) * 4, 5 + cos(at.x / 23) * 3)
  const from = vec2(p.uv + (vec2(curl) * t) / vec2(size.x, fieldHigh()))
  const kept = pool.sample(from).a * 0.984 + (east.a + west.a + north.a + south.a) * 0.004
  const seen = me.b + (curve * 190 + slope * 6 - me.b) * (1 - exp(-t * 14))

  return first ? vec4(0, 0, 0, 0) : vec4(next, speed, seen, max(max(kept * exp(-t * 0.4) - 0.07 * t, 0), ink))
})

// What a pointer does along the window's width. How far the drips are pushed aside at each place, in points, and how
// fast: a soft spring. And, for a pointer in the air over the pool, how much of the rim's light has gathered under it.
const lean: Buffer = buffer({ size: [192, 1], float: 16, filter: 'linear' }, (p: Pixel): vec4 => {
  const me = lean.at(p.cell)
  const x = p.uv.x * size.x
  let want = 0
  let near = 0
  for (const hand of pointers) {
    const off = (x - hand.at.x) / 84
    const live = smoothstep(0, 0.3, hand.age) * (1 - smoothstep(0, 0.9, hand.gone)) * mix(1, 0.5, hand.over)
    const down = size.y - hand.at.y
    // Eitr is thick: a hand that rushes by does not move it. It also keeps the drips that lean at once to a few.
    const rush = length(vec2(hand.at - hand.was)) / max(dt, 0.004)
    want += off * exp(-0.5 * off * off) * 19 * live * smoothstep(1600, 500, rush) * (1 - smoothstep(longest() + 10, longest() + 0.4 * size.y, down))
    // Most just over the surface, seven tenths of it from high up; in the water the wake answers instead.
    const high = hand.at.y - level()
    const aside = (x - hand.at.x) / 95
    near = max(near, live * exp(-aside * aside) * smoothstep(-50, 20, high) * mix(1, 0.7, smoothstep(40, 0.45 * size.y, high)))
  }
  const t = min(dt, 0.05)
  // By day the push comes in and turns more slowly (the fourth number): a thin dark drip that follows a rubbing hand to
  // both sides bares the paper twice in each to and fro, and flashes.
  const push = me.a + (clamp(want, -12, 12) * beside(x) - me.a) * mix(1, 1 - exp(-t * 3.5), lightWindow())
  const speed = (me.g + (push - me.r) * 34 * t) * exp(-t * 8)

  return first ? vec4(0, 0, 0, 0) : vec4(me.r + speed * t, speed, me.b + (near - me.b) * (1 - exp(-t * 3.5)), push)
})

// How far, as a share of the window, the drips are moved aside at each place, and how much of the moved picture is laid
// on (the third number): 0 where nothing moves. The second and the last are what a label leaves of the layer: of the
// currents, which thin out long before it, so that no hole is seen round a figure; and of all else, 1 away from a label
// and 0.05 in its box. A soft field, so a texel every eight points holds it.
const LEAN_FADE = 44
const shift = buffer({ scale: 0.125, float: 16, filter: 'linear' }, (p: Pixel) => {
  const x = p.point.x
  const down = size.y - p.point.y
  const root = stillTop()
  const room = longest() - root
  const share = clamp((down - root) / max(room, 1), 0, 1)
  let aside = lean.sample(vec2(p.uv.x, 0.5)).r * share * share * (1 - smoothstep(longest() + 4, longest() + LEAN_FADE - 10, down)) * step(0.5, told.weekOn)
  // With labels at the top only the drips' ends lean, and not at all while they are short.
  aside *= root > 1 ? smoothstep(0.05 * size.y, 0.18 * size.y, room) : 1
  // At the drawing's own place a drip with a figure bends in its middle, while its bead and the figure under it stay.
  if (placeOf() < 0.5) {
    for (const [place, long] of TAGGED) {
      const across = 1 - smoothstep(30 * dripUnit(), 60 * dripUnit(), abs(x - place * size.x))
      aside *= 1 - across * smoothstep(longest() * long * 0.4, longest() * long - 30 * dripUnit(), down)
    }
  }
  // Nothing is read out of a label's box into the ground beside it: the push ends as far from it as it could reach. The
  // two marks at the window's sides, at mid-height, stand still too.
  const away = awayAt(p.uv)
  aside *= smoothstep(9, 24, away)
  aside *= 1 - (1 - smoothstep(17, 35, min(x, size.x - x) - (NOTCH[0] / 1000) * size.x)) * (1 - smoothstep(5, 19, abs(down - 0.5 * size.y) - NOTCH[1] * dripUnit()))

  return vec4(aside / size.x, smoothstep(10, 49, away), smoothstep(0.5, 1.4, abs(aside)), 0.05 + 0.95 * smoothstep(11, 26, away))
})

// The skin's color, at the field's own size: currents, rings, sinking eitr, the light a pointer gathers at the rim and the
// band of a wait, with the labels left clear. Its cover is multiplied in, so the picture only lays it on.
const skin = buffer({ size: CELLS, filter: 'linear' }, (p: Pixel) => {
  const day = lightWindow()
  const water = pool.at(p.cell)
  const at = vec2(p.uv.x * size.x, fieldTop() - (1 - p.uv.y) * fieldHigh())
  const u = poolUnit()
  const under = (rimAt(at.x) - at.y) / u
  const rim = inks.at(vec2(1, 0)).rgb
  const bead = inks.at(vec2(0, 0)).rgb
  const ground = inks.at(vec2(2, 0)).rgb
  const side = beside(at.x)
  const run = beat.at(vec2(2, 0))

  const wet = smoothstep(2, 16, under) * smoothstep(0, 0.06, p.uv.y)
  // The faint end is lifted, so a wake is seen while it lasts; the strong end is held, so a landing does not glare. The
  // very faintest is nothing, so that the water comes to rest.
  const wave = water.b * smoothstep(0.012, 0.03, abs(water.b))
  const crest = clamp((3.2 * wave) / (1 + 0.9 * abs(wave)), -1, 1)
  // A crest takes the rim's own color, a trough the ground's: by night a gleam and a shade, on paper ink and paper.
  const lit = vec3(mix(rim * 1.25, rim * 0.93, day))
  // 0 on the ground under a label's letters, 1 away from it.
  const open = smoothstep(11, 26, awayAt(vec2(at.x / size.x, (at.y + GROUND_BELOW) / size.y)))
  const up = max(crest, 0) * mix(1, 0.58, day) * mix(0.3, 1, side) * open
  const down = max(-crest, 0) * mix(0.55, 0.3, day) * mix(0.25, 1, side) * open
  // The currents: broad soft patches well under the rim, which is the reading and stays clean, that wander as long as
  // work goes on. By night a light in the pool's own color; on paper the pool's own color, paler.
  const left = shift.sample(vec2(at / size))
  const pale = vec3(mix(inks.at(vec2(3, 0)).rgb, vec3(1), 0.55))
  const awake = clamp(left.g * drive() * contextPull() * (1 - run.y) * mix(0.12, 1, side), 0, 1.6)
  const sway = 14 + 14 * sin(at.x / 190 + run.x * 0.2)
  const veil = smoothstep(62, 150, under + sway) * (1 - smoothstep(150, 330, under + sway))
  const drift = 0.5 + 0.5 * sin(at.x / 230 - run.x * 0.5) * sin(at.x / 149 + run.x * 0.33 + 1.3 + under / 90)
  const gathered = lean.sample(vec2(p.uv.x, 0.5)).b
  const band = smoothstep(4, 18, under) * (1 - smoothstep(18, 62 + 46 * gathered, under))
  const current = clamp(veil * drift * drift * awake * mix(0.42, 0.45, day), 0, 0.9)
  const sheen = left.g * band * smoothstep(0.01, 1, gathered) * mix(0.6, 0.45, day) * mix(0.35, 1, side)
  // While Claude waits the pool holds still, and a band of the rim's color stands under the rim beside the words.
  // At the drawing's own place a figure stands in the band near the window's side: the band ends before it, so that it
  // does not come back beyond the figure and leave a hole round it. On a side where the drawing shows no figure (its ink
  // is looked for where it would stand, under the rim) the band runs on to the window's edge.
  const bare = smoothstep(25, 45, awayAt(vec2(p.uv.x < 0.5 ? FIGURE_AT[0] : FIGURE_AT[1], (level() - FIGURE_AT[2] * u) / size.y)))
  const ends = placeOf() < 0.5 ? max(bare, smoothstep(0.05, 0.2, min(p.uv.x, 1 - p.uv.x))) : 1
  const held = left.g * run.y * closeBy(at.x) * ends * smoothstep(8, 34, under) * (1 - smoothstep(34, 105, under)) * mix(0.55, 0.5, day)
  const sunk = clamp(water.a, 0, 1)
  const stain = (1 - exp(-3.2 * sunk)) * mix(0.7, 0.62, day) * side * open

  // The rim turns gray when the context is nearly full, so by night the currents take the water's color, brighter.
  let color = vec3(mix(inks.at(vec2(3, 0)).rgb * 2, pale, day) * current)
  let alpha = current
  const more = max(sheen, held)
  color = vec3(mix(color, lit, more))
  alpha = mix(alpha, 1, more)
  color = vec3(mix(color, mix(bead, pale, day), stain))
  alpha = mix(alpha, 1, stain)
  color = vec3(mix(color, ground, down))
  alpha = mix(alpha, 1, down)
  color = vec3(mix(color, lit, up))
  alpha = mix(alpha, 1, up)
  const show = wet * told.ctxOn * left.a

  return vec4(color * show, alpha * show)
})

// ---- What is drawn. ----

const corner = (v: number): vec2 => {
  const right = v === 1 || v === 2 || v === 4 ? 1 : 0
  const top = v === 2 || v === 4 || v === 5 ? 1 : 0

  return vec2(right, top)
}
const placed = (spot: vec2): vec2 => vec2((spot / size) * 2 - 1)

// All that is soft, gathered over the whole window in one coarse picture, a texel every four points: the water where the
// field lies (its edges are clear, so past them there is nothing), and the swells drawn into it below. The window itself
// is then filled once.
const soft = buffer({ scale: 0.25, filter: 'linear' }, (p: Pixel) => skin.sample(vec2(p.uv.x, clamp(1 - (fieldTop() - p.point.y) / fieldHigh(), 0, 1))))
const view = picture((p: Pixel) => soft.sample(p.uv))

// The drips near a pointer, drawn from the Svg a few points aside: nothing at the film they hang from, most at the
// longest tips. Only the strips that lean are drawn. A figure and the bead it hangs from stay where they are.
const STRIPS = 48
const bent = shapes(
  { count: 6, instances: STRIPS, cover: 0.2 },
  (v: number, i: number) => {
    const at = vec2(corner(v))
    const push = max(max(abs(lean.sample(vec2(i / STRIPS, 0.5)).r), abs(lean.sample(vec2((i + 1) / STRIPS, 0.5)).r)), abs(lean.sample(vec2((i + 0.5) / STRIPS, 0.5)).r))
    // From where a drip first gives way, near its root, to a little under the longest tip.
    const foot = size.y - longest() - LEAN_FADE + 10
    const head = size.y - max(0.15 * longest(), stillTop())

    return { at: placed(vec2(((i + at.x) / STRIPS) * size.x, mix(head, foot, at.y))), hide: push < 0.6 || told.weekOn < 0.5 || head <= foot }
  },
  // The first clamp tells the engine how near by this reads, which is what it charges for; the second keeps the place
  // read inside the picture.
  (p: Spot) => {
    const move = shift.sample(p.uv)
    const still = scene.sample(p.uv).rgb
    const moved = vec3(mix(still, scene.sample(clamp(vec2(p.uv - vec2(clamp(move.r, -0.008, 0.008), 0)), 0.001, 0.999)).rgb, move.b))
    // Only the difference is laid on, at the least cover that makes it: over the Svg it was read from it gives the
    // moved picture exactly, and over a changed Svg, while the last frame stands, it is a trace.
    const need = vec3(max((still - moved) / max(still, vec3(0.004)), (moved - still) / max(1 - still, vec3(0.004))))
    const cover = clamp(max(need.r, max(need.g, need.b)), 0, 1)

    return vec4(clamp(moved - still * (1 - cover), vec3(0), vec3(cover)), cover)
  },
)

// The swells: what work looks like. The eitr comes down the drips in long soft swells of the bead's own ink, each a
// little wider than the drip, and sinks into the bead, whose tip is the reading and stays where it is. PITCH is the way
// from one swell to the next, in the drips' units; a swell reaches over seven tenths of that way. No two drips keep the
// same pace, and how strong each swell is falls by chance, so none comes back at its time. The dial and the work make them
// fuller and let more of them come. While Claude waits they stand gathered in the beads instead. None is drawn over the
// words.
const PITCH = 250
// Never less than seven tenths of the longest drip, so that a well spent week shows a long swell in a drip, not a string.
const pitch = (): number => max(PITCH, 700 * reach(told.week))
const swells = shapes(
  { count: 6, instances: ALL_DRIPS, cover: 0.3, into: soft },
  (v: number, i: number) => {
    const drip = DRIPS.at(i)
    const isThread = drip.w < -0.5
    const u = dripUnit()
    const long = longest() * drip.y
    const r = isThread ? 7 * drip.z * u : beadRadius(drip.z)
    // Half as wide as it may ever be, held narrower in a tall window, where the drips stand close.
    const half = isThread ? min(1.7 * r, 0.012 * size.x) : min(1.8 * r + 6 * u, 0.018 * size.x)
    const x = drip.x * size.x
    const side = beside(x)
    const calm = beat.at(vec2(2, 0)).y
    const moving = drive() * weekPull() * side * (1 - calm) * (isThread ? 0.6 : 1)
    const still = isThread ? 0 : calm * closeBy(x)
    const run = beat.at(vec2(2, 0)).x * 0.09 * mix(0.8, 1.25, chance(i * 1.7 + 0.3)) + chance(i * 2.9 + 1.1) + i * 37
    const at = vec2(corner(v))
    // It goes with its drip when a pointer pushes that aside.
    const root = stillTop()
    const push = lean.sample(vec2(drip.x, 0.5)).r * (at.y > 0.5 || root > 1 ? 0 : 1) * drip.y * drip.y
    const down = (1 - at.y) * long
    // Under a label at the top a swell comes out below it: in the left gap too, where only a wide window shows one.
    const isUnderTop = abs(drip.x - 0.5) > TOP_SIDES || abs(drip.x - TOP_GAP[0]) < TOP_GAP[1]

    return {
      at: placed(vec2(x + (at.x * 2 - 1) * half + push, size.y - down)),
      a: vec4((at.x * 2 - 1) * half, long - down, down / (pitch() * u) - (run * PITCH) / pitch(), isThread ? -r : r),
      b: vec4(moving, still, down - (isUnderTop ? root : 0), half),
      hide: told.weekOn < 0.5 || max(moving, still) < 0.004,
    }
  },
  (p: Spot) => {
    const isThread = p.a.w < 0
    const r = abs(p.a.w)
    const toTip = p.a.y
    // The swell that is here: by chance a little early or late, and strong or faint. The weakest of them come only when
    // much goes on.
    const mine = chance(floor(p.a.z))
    const late = chance(floor(p.a.z) * 1.31 + 5.2) - 0.5
    const f = clamp((2 * fract(p.a.z) - 1 - 0.6 * late) / 0.7, -1, 1)
    const bump = (1 - f * f) * (1 - f * f)
    // From a week of 70 percent on the faintest stay away, four of ten from 90 on, so that a long drip is no string of
    // beads. `mine` holds for the whole of a swell's way, so none comes or goes on it.
    const strong = max(p.b.x * 2.625 - 0.63 * mine, 0) * mix(1, 0.45, mine) * bump * smoothstep(0, 60, p.b.z) * step(mine, mix(1, 0.6, smoothstep(0.7, 0.9, told.week)))
    const full = p.b.y * exp(-((toTip - 1.1 * r) * (toTip - 1.1 * r)) / (5 * r * r))
    const swell = 1 - exp(-strong)
    const much = max(swell, 0.92 * full)
    // Soft across, wider where it is fuller; round at the bead, and closed a little over the tip.
    const over = 1 - clamp((toTip - 0.3 * r) / (1.1 * r), 0, 1)
    const round = isThread ? smoothstep(0, 60, toTip) : sqrt(max(1 - over * over, 0))
    const wide = p.b.w * mix(0.55, mix(0.7, 1, clamp(p.b.x / 1.5 + p.b.y * 0.4, 0, 1)), much) * mix(0.4, 1, round)
    const q = clamp(1 - (p.a.x * p.a.x) / (wide * wide), 0, 1)
    const day = lightWindow()
    const alpha = much * q * q * round * mix(0.85, 0.8, day) * shift.sample(p.uv).a
    const tone = vec3(inks.at(vec2(0, 0)).rgb * mix(1 + 0.35 * much * q, 1, day))

    return vec4(clamp(tone, 0, 1) * alpha, alpha)
  },
)

// The drops: one that gathers under its bead, one that falls, one that is held. The last two are the held ones, left and
// right of the words. Each is a long soft bead, as the drips' own beads are drawn, with no outline. NECK is how far
// under its bead a full one hangs, in its own radius.
const NECK = 1.9
const falling = shapes(
  { count: 6, instances: SLOTS + 2, cover: 0.03 },
  (v: number, i: number) => {
    const isHeld = i > SLOTS - 0.5
    const mine = drops.at(vec2(i, 0))
    const body = drops.at(vec2(i, 1))
    const spots = beat.at(vec2(2, 0))
    const holder = i > SLOTS + 0.5 ? spots.w : spots.z
    const hold = beat.at(vec2(0, 0)).w * step(-0.5, holder)
    const drip = DRIPS.at(isHeld ? holder : mine.y)
    const wide = isHeld ? HELD * dropRadius(drip.z) : mine.w
    const grown = isHeld ? hold : clamp(mine.x / GATHER, 0, 1)
    const full = smoothstep(0, 1, grown)
    const r = wide * mix(0.4, 1, full)
    // It swells out from under the bead, then draws a neck.
    const tip = size.y - longest() * drip.y
    const hang = tip - r * mix(-0.9, NECK, full * full)
    const isLoose = !isHeld && mine.x >= GATHER
    const middle = isLoose ? body.x - wide * NECK * (1 - smoothstep(0, 0.5, mine.x - GATHER)) : hang
    const tail = r * (isLoose ? mix(2.1, 2.5, clamp(body.y / 190, 0, 1)) : mix(1.6, 2.4, full))
    const landed = isHeld ? -1 : body.z
    const show = smoothstep(0, 0.3, grown) * (landed >= 0 ? 1 - smoothstep(0, 0.2, landed) : 1)
    const at = vec2(corner(v))
    const q = vec2((at.x * 2 - 1) * (1.4 * r + 1), mix(-(1.4 * r + 1), 1.4 * tail + 1, at.y))
    // While it hangs it goes with its bead when a pointer pushes that aside; loose, it comes back to its own line.
    const sway = lean.sample(vec2(drip.x, 0.5)).r * drip.y * drip.y * (stillTop() > 1 ? 0 : 1) * (isHeld ? 1 : 1 - smoothstep(0, 0.6, mine.x - GATHER))
    const x = drip.x * size.x + sway

    return { at: placed(vec2(x + q.x, middle + q.y)), a: vec4(q, r, tail), b: vec4(inks.at(vec2(0, 0)).rgb, show), hide: show < 0.01 || (isHeld ? hold < 0.02 : mine.x < 0) }
  },
  (p: Spot) => {
    const q = p.a.xy
    const r = p.a.z
    const up = clamp(q.y / p.a.w, 0, 1)
    const far = length(vec2(q.x / r, q.y < 0 ? q.y / r : q.y / p.a.w))
    const day = lightWindow()
    const body = smoothstep(1.35, 0.2, far)
    // By night the drop is a shade brighter than the bead it left, with its light low in it; on paper it is the bead's
    // own ink and never darker, and the paper shows through it.
    const low = vec2(q - vec2(0, -0.2 * r))
    const glow = exp(-dot(low, low) / (r * r * 0.6))
    const tone = vec3(p.b.rgb * mix(1.1 + 0.28 * glow, 1, day))
    const alpha = body * p.b.w * mix(1, 0.3, up) * mix(0.95, 0.8, day) * shift.sample(p.uv).a

    return vec4(tone * alpha, alpha)
  },
)

export default shader({ fps: 30, passes: [mode, copy, ink, along, clearing, inks, beat, drops, fingers, rubs, pool, lean, shift, skin, soft, swells, view, bent, falling] })
