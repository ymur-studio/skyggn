// The layer of fimbul: a shader the app plays over the drawing (../look/fimbul.ts), in which the winter blows while there
// is work.
//
// The Svg under this file draws both levels and every label. The shader adds what moves: wide soft bands of blowing
// snow low over the crest and flakes of three sizes that fall, for the context; warmth that rises inside the pillars,
// for the week. A pointer presses a furrow into the lying snow, which closes from its rim, and stirs the air over it.
// While Claude waits for the person all of that stops, and one still, even light lies along the far ridge, or over the
// crest where no week is told. With no work, no wait and no pointer it adds nothing and the picture rests. A part whose
// level is not told has no layer: no context, no snow that moves; no week, no fire; neither, nothing. It moves no crest
// and no head of a pillar, and it stays clear of every letter, which it finds in the picture itself.
//
// Claude Code 2.1.318 has no types for this module: so each import stands on one line under a ts-ignore, and every
// parameter is typed.
// @ts-ignore
import { PI, abs, buffer, clamp, composer, dot, dt, exp, first, floor, fract, fresh, length, max, min, mix, mod, normalize, picture, pointers, px, scene, shader, shapes, sin, size, smoothstep, sqrt, step, table, values, vec2, vec3, vec4 } from 'claude-code/shader'
// @ts-ignore
import type { Buffer, Pixel, Spot } from 'claude-code/shader'

// The Backdrop hook sends these (`valuesOf` in ./index.ts). context and week are the shares the drawing draws (`levels`
// in ../look/fimbul.ts), ctxOn and weekOn are 0 while a level is not told; busy is how much is going on in the session;
// ask is 1 while Claude waits for the person; life is how lively the layer is by itself, the dial (`dial`). labels says
// where the labels stand: it is declared since every layer is told it, and not used here, where they are found by their
// ink (`awayAt`).
const told = values({ context: [0, 1], week: [0, 1], ctxOn: [0, 1], weekOn: [0, 1], busy: [0, 1], ask: [0, 1], labels: [0, 8], life: [0, 2] })

// What is told of the two levels, whether each is told and its share, and where a letter stands (`roomAt`, `awayAt`) are
// asked through functions, since the layer beside this one (./gather.ts) holds the marked blocks below as the same text and
// answers these in its own way.
const isContextTold = (): number => told.ctxOn
const isWeekTold = (): number => told.weekOn
const contextShare = (): number => told.context
const weekShare = (): number => told.week

// ---- NUMBERS COPIED FROM THE DRAWING, since a shader takes nothing from another file. Each names what it copies in
// ../look/fimbul.ts; scripts/specs/shade.spec.mjs holds this block against that file. Heights are thousandths of the
// window's height, counted up from its foot. ----
// --- shared: winter-numbers ---
// BASE, SPAN and reach: the one scale of both readings.
const BASE = 50
const SPAN = 320
const reach = (share: number): number => BASE + SPAN * clamp(share, 0, 1)
// RIDGE: the line the fires stand on.
const RIDGE = 465
// drift: how far the crest of the front drift stands over or under the level, at a place in a picture 2000 wide.
const drift = (x: number): number => 17 * sin(x / 330 + 1.1) + 11 * sin(x / 170 + 0.6) + 5 * sin(x / 83 + 2.2)
// PILLARS: place (here a share of the width), height against the reading, width, strength.
const PILLARS = table([
  [0.026, 0.62, 0.8, 0.8], [0.07, 1, 1.15, 1], [0.116, 0.74, 0.9, 0.86], [0.18, 1, 1.05, 0.95], [0.246, 0.66, 0.85, 0.6], [0.3, 0.94, 0.9, 0.25],
  [0.695, 0.98, 0.9, 0.25], [0.755, 0.64, 0.85, 0.66], [0.82, 0.86, 1, 0.92], [0.876, 0.6, 0.85, 0.84], [0.926, 1, 1.15, 1], [0.976, 0.7, 0.8, 0.8],
])
// draw, `w` and the head's `glow`: half the width of a pillar's beam at a week, in the same units as its height.
const halfOf = (week: number, wide: number): number => 28 * (0.8 + 0.5 * week) * wide
// draw, `land`: the snow and the ridge lie in a box of 2000 by 1000 stretched to the window. How many points a unit of
// height is, and where a place across the window lies in the box.
const unitOf = (tall: number): number => tall / 1000
const acrossOf = (x: number, wide: number): number => (2000 * x) / wide
// --- end shared ---
// ---- END OF THE COPIED NUMBERS. ----

// --- shared: winter-ground ---
const TURN = 2 * PI
const FIRES = 12
const unit = (): number => unitOf(size.y)
const across = (x: number): number => acrossOf(x, size.x)
// How high a place stands over the crest of the snow, in units; far over it with no context told.
const overCrest = (x: number, y: number): number => y / unit() - mix(-900, reach(contextShare()) + drift(across(x)), isContextTold())
const chance = (n: number): number => fract(sin(n * 12.9898) * 43758.5453)

// 0 over the words' column, 1 from 160 points outside it, by a place across the window in points. Until the app has
// measured the prompt box, the middle half of the window stands in for the column.
const column = (): vec2 => vec2(mix(vec2(0.25, 0.75), composer.xz, step(0.001, composer.z - composer.x)) * size.x)
const beside = (x: number): number => {
  const words = column()

  return clamp(max(words.x - x, x - words.y) / 160, 0, 1)
}
// The same, but softer and over a longer way: 1 from 200 points outside the column, or at the window's edge if that is nearer.
const thinned = (x: number): number => {
  const words = column()

  return smoothstep(0, clamp(max(words.x, size.x - words.y), 80, 200), max(words.x - x, x - words.y))
}
// 1 in a window that has little room on either side of that column, 0 from 240 points on.
const tight = (): number => {
  const words = column()

  return 1 - smoothstep(120, 240, max(words.x, size.x - words.y))
}

// ---- How plainly it shows. ----

// By the level a part belongs to: two fifths of it at the lowest, plainly there from a third of the level on and still rising
// from there, whole near a limit.
const strengthOf = (level: number): number => 0.42 + 0.36 * smoothstep(0, 0.34, level) + 0.22 * smoothstep(0.3, 0.88, level)
// By how much is going on, so that a quiet session and many agents differ in a still picture too.
const force = (): number => 0.3 + 0.7 * sqrt(max(told.busy, 0))
// The dial: what moves by itself, scaled. 0 is none of it, 1 its plain measure, 2 the liveliest. It is no pace.
const dial = (): number => told.life * (1.12 - 0.12 * told.life)
// --- end shared ---

// ---- What is read once, at the start and at a new size. ----

// --- shared: winter-mode ---
const lumaAt = (uv: vec2): number => dot(scene.sample(uv).rgb, vec3(0.3, 0.6, 0.1))
// 0 in a dark window, 1 in a light one: three places in the air between the two gatherings of pillars, of which two decide.
const mode = buffer({ size: [1, 1], once: true }, () => {
  const votes = step(0.25, lumaAt(vec2(0.36, 0.62))) + step(0.25, lumaAt(vec2(0.5, 0.62))) + step(0.25, lumaAt(vec2(0.63, 0.62)))

  return vec4(step(1.5, votes), 0, 0, 1)
})
const isDay = (): number => mode.at(vec2(0, 0)).r
// --- end shared ---

// Where the letters stand is read from the picture itself, at any place, in any window, with any number of copies and
// lines, and nothing is kept clear where the drawing shows none. By night whatever is brighter than INK_BY_NIGHT is ink,
// by day whatever is darker than INK_BY_DAY, and nothing else in the drawing goes past them. Two things are not seen that
// way. In a coarse picture, such as one of half a pixel a point, a thin letter is mixed with its ground: by night it is
// dimmer than its ink, by day paler, and it does not reach these bounds. It still stands out from the ground straight over
// it and straight under it, 3, 6 or 9 points away, so whatever does that by OUT_BY_NIGHT or OUT_BY_DAY is ink too. The
// fires go on up and down, and the snow and the ridge lie to one side of their edge, so they hardly stand out. The dash at
// either side of the window, which says how deep full is, comes nearest: its end at the window's edge is left out with
// the outermost six points, and the rest of it stays under both. And the soft ground under a
// label is no ink: `roomAt` keeps a stretch under the letters clear for it.
const INK_BY_NIGHT = 0.35
const INK_BY_DAY = 0.62
const OUT_BY_NIGHT = 0.14
const OUT_BY_DAY = 0.12
const ink = buffer({ scale: 0.5, once: true, filter: 'linear' }, (p: Pixel) => {
  const day = isDay()
  // By night all of it is turned over, so that ink is the least of its place in both modes.
  const turn = mix(-1, 1, day)
  let most = 0
  let least = 9
  let over = -9
  let under = -9

  for (let i = 0; i < 4; i++) {
    const v = lumaAt(vec2(p.uv + vec2(mod(i, 2) - 0.5, floor(i / 2) - 0.5) / size))
    most = max(most, mix(step(INK_BY_NIGHT, v), step(v, INK_BY_DAY), day))
    least = min(least, v * turn)
  }
  for (let i = 1; i < 4; i++) {
    over = max(over, lumaAt(vec2(p.uv.x, p.uv.y + (3 * i) / size.y)) * turn)
    under = max(under, lumaAt(vec2(p.uv.x, p.uv.y - (3 * i) / size.y)) * turn)
  }
  most = max(most, step(mix(OUT_BY_NIGHT, OUT_BY_DAY, day), min(over, under) - least))

  // The outermost pixels of a picture may be half drawn, and the dash at the window's side ends there: nothing within
  // six points of an edge is ink.
  return vec4(most * step(6, min(min(p.point.x, size.x - p.point.x), min(p.point.y, size.y - p.point.y))), 0, 0, 1)
})
// The way from each place to the nearest ink, first along the row, then over the rows, 50 points at the most. A step
// aside counts for less than half of one up or down, so that a short line's ends are kept as far out as a long one's.
const SEEN = 50
const ASIDE = 0.4
const along = buffer({ scale: 0.25, once: true, filter: 'nearest' }, (p: Pixel) => {
  let near = 1

  for (let i = -31; i <= 31; i += 1) near = min(near, ink.sample(vec2(p.uv.x + (i * 4) / size.x, p.uv.y)).r > 0.04 ? (abs(i) * 4 * ASIDE) / SEEN : 1)

  return vec4(near, 0, 0, 1)
})
const clearing = buffer({ scale: 0.25, once: true, filter: 'linear' }, (p: Pixel) => {
  let near = 1

  for (let i = -12; i <= 12; i += 1) {
    const off = along.at(vec2(p.cell.x, clamp(p.cell.y + i, 0, 0.25 * size.y))).r
    near = min(near, sqrt(off * off + (i * i * 16) / (SEEN * SEEN)))
  }

  return vec4(near, 0, 0, 1)
})
// How far a place is from a letter's ink, in points, 0 to 50; and the room it has: 0 on a letter and close to it, 1 clear.
// A label's ground reaches further down than its letters where its last row is not told, so a place asks for the letters
// 18 points higher up as well.
const awayAt = (uv: vec2): number => clearing.sample(uv, 0).r * SEEN
const roomAt = (uv: vec2): number => smoothstep(20, 46, min(awayAt(uv), awayAt(vec2(uv.x, uv.y + 18 / size.y))))

// --- shared: winter-inks ---
// More of a wash's pigment: what it takes from the air behind it, taken three times over. In a gray palette it is only
// deeper, so a trace of a hue that nobody sees in the drawing is not brought out.
const pigmentOf = (wash: vec3, air: vec3): vec3 => {
  const kept = vec3(min(wash / max(air, 0.05), 1))
  const most = max(max(wash.r, wash.g), wash.b)
  const hue = 1 - min(min(wash.r, wash.g), wash.b) / max(most, 0.01)

  return vec3(mix(wash * 0.88, air * kept * kept * kept, smoothstep(0.05, 0.1, hue)))
}
// What the layer draws with, made from the drawing's own colors, so any palette a person picks is followed.
// 0: firelight, read inside the pillar in the left corner a third of the way up; by night brighter, by day more of its
// pigment. 1: snow in the light, from the crest. 2: the floor of a furrow, from the snow deep under the crest. 3: the
// shade of what flies in the pale air: by night snow in the light, by day the pigment of deep snow. The fourth
// number is how thick that shade is laid on, in 3 for a wait and in 2 for the ring of a press. By day both follow how far
// the shade is from what it lies on, the air and the white of the snow, so that a wait stands out as far, and a ring as
// little, in every palette and at every reading: a ring never changes the luminance of a place by a tenth.
// The air is read high over the ridge, above every tag, beside the gap a docked sidebar leaves.
const inks: Buffer = buffer({ size: [4, 1], float: 16, filter: 'nearest' }, (p: Pixel) => {
  if (!first && !fresh) return inks.at(vec2(p.cell.x, 0))
  const day = isDay()
  const level = reach(contextShare())
  const air = vec3(scene.sample(vec2(0.27, 0.965)).rgb)
  const lit = vec3(mix(air, scene.sample(vec2(PILLARS.at(1).x, (RIDGE + 0.33 * reach(weekShare())) / 1000)).rgb, isWeekTold()))
  // Of two places across, the one further from a letter, since the labels of a shared place may lie on either.
  const left = vec2(0.12, (level + min(drift(240) - 16, 8)) / 1000)
  const right = vec2(0.3, (level + min(drift(600) - 16, 8)) / 1000)
  const down = min(120, 0.65 * level) / 1000
  const crest = vec3(mix(air, mix(scene.sample(left).rgb, scene.sample(right).rgb, step(awayAt(left), awayAt(right) - 1)), isContextTold()))
  const under = [vec2(left.x, left.y - down), vec2(right.x, right.y - down)] as const
  const deep = vec3(mix(air, mix(scene.sample(under[0]).rgb, scene.sample(under[1]).rgb, step(awayAt(under[0]), awayAt(under[1]) - 1)), isContextTold()))
  const fire = vec3(mix(lit * 1.9 + 0.06, pigmentOf(lit, air), day))
  const snow = vec3(mix(crest * 1.9 + 0.1, min(crest * 1.03 + 0.01, 1), day))
  const floor_ = vec3(deep * mix(0.42, 0.84, day))
  const cool = vec3(mix(snow, pigmentOf(deep, air), day))
  const off = vec3(abs(air - cool))
  const dusk = mix(0.32, clamp(0.17 / max(max(max(off.r, off.g), off.b), 0.01), 0.2, 0.75), day)
  const tap = mix(0.1, clamp(0.024 / max(dot(vec3(abs(snow - cool)), vec3(0.21, 0.72, 0.07)), 0.05), 0, 0.5), day)

  return vec4(p.cell.x < 0.5 ? fire : p.cell.x < 1.5 ? snow : p.cell.x < 2.5 ? floor_ : cool, p.cell.x < 2.5 ? tap : dusk)
})
const inkOf = (which: number): vec3 => vec3(inks.at(vec2(which, 0)).rgb)
// --- end shared ---

// --- shared: winter-beam ---
// One row across the window: how much of a pillar's light stands at a place (r), and how high that pillar stands there
// over the ridge (g, as a share of 500 units).
const beam = buffer({ size: [512, 1], filter: 'linear' }, (p: Pixel) => {
  let light = 0
  let head = 0

  for (let i = 0; i < FIRES; i++) {
    const fire = PILLARS.at(i)
    const off = ((p.uv.x - fire.x) * size.x) / (unit() * halfOf(weekShare(), fire.z))
    const here = exp(-2.4 * off * off) * fire.w

    head = mix(head, reach(weekShare()) * fire.y, step(light, here))
    light = max(light, here)
  }

  return vec4(light * isWeekTold(), head / 500, 0, 1)
})
// --- end shared ---

// ---- The clock. ----

// --- shared: winter-clock ---
// One step from a number toward another, never past it, so that it arrives and stands still.
const toward = (was: number, goal: number, down: number, up: number): number => was + clamp(goal - was, -down, up)
// Cell 0: how far the snow has fallen (r) and drifted (g), in seconds at the pace and the wind of the moment, that pace
// (b) and that wind (a). They are added to, so a change of pace bends the way and never jumps it, they come round at LAP
// (every use of them counts in whole turns of it), and they begin at a place the levels choose, so that two figures in a
// row do not open on the same flakes.
// Cell 1: how awake the weather is (r), and how far the light of a wait has come up (g). A start stands at once where a
// long run at the same values stands. Later the weather rises over a second and a half and falls to exactly nothing in
// two, and the light comes up in two and a half. A pointer wakes neither. Its third number (b) is the haste of the fastest
// hand: 1 for one that goes 220 points a second or faster, and from there it falls to nothing over half a second, so a
// hand that stops for a click between two jumps still counts as a fast one.
const LAP = 4096
const clock: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const asked = step(0.5, told.ask)
  const goal = step(0.004, told.busy) * (1 - asked)
  const pace = 0.75 + 0.55 * told.busy
  const wind = 0.16 + 0.26 * told.busy
  const seed = chance(floor(contextShare() * 1000) * 0.37 + floor(weekShare() * 1000) * 0.13 + 0.5)
  const was = first ? vec4(seed * LAP, fract(seed * 7.3) * LAP, pace, wind) : clock.at(vec2(0, 0))
  const state = first ? vec4(goal, asked, 0, 0) : clock.at(vec2(1, 0))
  const awake = toward(state.r, goal, dt / 2, dt / 1.5)
  const wait = toward(state.g, asked, dt / 2, dt / 2.5)
  const ease = 1 - exp(-dt / 1.1)
  const now = mix(was.b, pace, ease)
  const blow = mix(was.a, wind, ease)
  // The wind breathes a little by itself, on the weather's own clock.
  const gust = 1 + 0.1 * sin(TURN * fract((was.r * 203) / LAP)) * sin(TURN * fract((was.r * 113) / LAP) + 1)
  // It stands still when it is wholly asleep.
  const beat = dt * step(0.0001, awake)

  let haste = 0
  for (const q of pointers) haste = max(haste, smoothstep(100, 220, length(vec2(q.at - q.was)) / max(dt, 0.001)))

  return p.cell.x < 0.5 ? vec4(mod(was.r + beat * now, LAP), mod(was.g + beat * blow * gust, LAP), now, blow) : vec4(awake, wait, max(haste, state.b - dt / 0.5), 0)
})
const awakeNow = (): number => smoothstep(0, 1, clock.at(vec2(1, 0)).r)
// --- end shared ---

// ---- What a pointer leaves, a texel to eight points. ----
// --- shared: winter-field ---
// The furrow's depth in the lying snow (r), the powder just stirred (g), and the air a hand has moved (b, a: how far what
// blows stands aside there, across and up, 1 at the most). The air gives way to a hand in about a second and closes
// behind it as slowly, so nothing jumps when a pointer crosses it and nothing flickers when one shakes there. Each of them
// ends at nothing.
const field: Buffer = buffer({ scale: 0.125, float: 16 }, (p: Pixel) => {
  const cell = vec2(1 / field.size.x, 1 / field.size.y)
  const old = field.sample(p.uv)
  const around =
    (field.sample(vec2(p.uv.x + cell.x, p.uv.y)).r + field.sample(vec2(p.uv.x - cell.x, p.uv.y)).r + field.sample(vec2(p.uv.x, p.uv.y + cell.y)).r + field.sample(vec2(p.uv.x, p.uv.y - cell.y)).r) / 4
  // A place fills only where the snow beside it is higher, so a furrow closes from its rim; a slow even fall ends it.
  let depth = max(0, min(old.r, mix(old.r, around, min(1, dt * 1.7))) - dt * 0.11)
  // The powder rises a little, drifts with the wind and is gone in a little over two seconds.
  const blown = vec2(p.uv.x - (dt * (6 + 60 * clock.at(vec2(0, 0)).a)) / size.x, p.uv.y - (dt * 26) / size.y)
  let powder = max(field.sample(blown).g * exp(-dt * 1.5) - dt * 0.05, 0)
  let aside = vec2(0, 0)

  for (const q of pointers) {
    const path = vec2(q.at - q.was)
    const share = clamp(dot(p.point - q.was, path) / max(dot(path, path), 0.01), 0, 1)
    const away = vec2(p.point - q.was - path * share)
    const far = length(away)
    const there = step(q.gone, 0.001) * mix(1, 0.5, q.over)
    const live = max(smoothstep(0, 0.3, q.age), q.down) * there

    depth = max(depth, live * mix(0.72, 1, q.down) * (1 - smoothstep(8, mix(38, 46, q.down), far)))
    powder = max(powder, live * (1 - smoothstep(6, 44, far)) * clamp(length(path) / 9, 0, 1))
    // aside, and a little round to the side it is on, as air goes round a hand
    aside = vec2(aside + ((away + vec2(away.y * 0.3, -away.x * 0.3)) / max(far, mix(18, 30, isDay()))) * (1 - smoothstep(10, 150, far)) * there)
  }
  const meant = min(1, length(aside))
  // By day the white bands lie on air and fires that are darker, so a band that jumps to and fro with a hand flashes: the
  // air follows a fast hand three times more slowly there, and for half a second after it slows (the clock's cell 1), so
  // one that stops for a click on its way to and fro is held as well. One at rest or drawn slowly moves it as by night.
  // Right under a hand the air turns over as it goes by, so by day it stands aside less there: all the way from 30 points off
  // on, where it is 18 by night.
  const pace = mix(1, 0.3, clock.at(vec2(1, 0)).b * isDay()) / mix(0.8, 0.5, smoothstep(0.02, 0.3, meant))
  const air = vec2(mix(old.ba, aside / max(length(aside), 1), 1 - exp(-dt * pace)))
  const left = length(air)

  return vec4(depth, powder, vec2((air * max(left - dt * 0.04 * (1 - meant), 0)) / max(left, 0.0001)))
})
// --- end shared ---

// ---- The blowing snow. ----
// --- shared: winter-veil ---
// Three wide soft bands that drift low over the crest, thinner the higher they lie, at a texel to four points. Each has a
// length, a pace and a sway of its own with no small ratio between them, so no band comes round on a beat. It is read at a
// place a hand has pushed aside, so it parts round one: by 80 points at the most, and by less in a low window, where the
// bands are thinner too. It meets the crest softly, and over the lying snow there is none.
const bandAt = (s: number, high: number, ran: number, long: number, turns: number, middle: number, thick: number): number => {
  const gather = 0.5 + 0.5 * sin(TURN * (s / long - fract((ran * turns) / LAP)))
  const sway = sin(TURN * (s / (long * 0.83) - fract((ran * floor(turns * 0.71)) / LAP)) + middle)
  const off = (high - middle - 9 * sway) / (thick * (0.6 + 0.5 * gather))

  return gather * gather * (3 - 2 * gather) * exp(-off * off)
}
const veil = buffer({ scale: 0.25, filter: 'linear' }, (p: Pixel) => {
  const moved = vec2(p.point - field.sample(p.uv).ba * min(80, 96 * unit()))
  const high = overCrest(moved.x, moved.y)
  const ran = clock.at(vec2(0, 0)).g
  const sum = bandAt(moved.x, high, ran, 410, 1499, 36, 17) + 0.85 * bandAt(moved.x, high, ran, 570, 1019, 72, 21) + 0.7 * bandAt(moved.x, high, ran, 830, 683, 116, 29)

  return vec4((1 - exp(-1.3 * sum)) * smoothstep(-10, 30, high) * isContextTold(), 0, 0, 1)
})
// --- end shared ---

// ---- The light of a wait. ----
// --- shared: winter-wait ---
// Claude waits for the person: one still, even light along the whole ridge, firelight lying on the snow of the far hill,
// the same at any level, dial and work. Where the words leave little room beside them it comes further down from the
// ridge and lies faintly behind them too, since the ridge hardly shows there. With no week told there is no ridge and no
// fire: a dusk stands over the whole crest instead, thinning upward and toward the words, by night in the light of the
// snow, by day in its shade, since white blows there at work. It has all but ended where the labels under the crest
// begin. With neither level told there is no line for it to lie on. How strong it is at a place across the window, so high
// over the crest and over the ridge, where the words leave it so much quiet.
const waitAt = (x: number, high: number, over: number, quiet: number): number => {
  const close = tight()
  const from = mix(high - 40, over + 8, isWeekTold())
  const wide = mix(mix(40, mix(140, 170, close), step(0, from)), mix(mix(88, 220, close), 62, step(0, from)), isWeekTold())
  const stands = smoothstep(0, 1, clock.at(vec2(1, 0)).g) * max(isWeekTold(), isContextTold()) * mix(inks.at(vec2(3, 0)).a, 0.32, isWeekTold())
  const side = mix(thinned(x), mix(quiet, smoothstep(0, 0.6, quiet), close), isWeekTold())

  return stands * mix(mix(0.1, 0.42, close), 1, side) * exp(-(from * from) / (wide * wide))
}
// --- end shared ---

// ---- Everything soft, at half a texel to a point: nothing in it is finer than that. ----
const soft = buffer({ scale: 0.5 }, (p: Pixel) => {
  const day = isDay()
  const high = overCrest(p.point.x, p.point.y)
  const over = p.point.y / unit() - RIDGE
  const quiet = beside(p.point.x)
  const weather = clock.at(vec2(0, 0))
  const snow = inkOf(1)
  const moves = force() * dial() * awakeNow()
  let color = vec3(0, 0, 0)
  let cover = 0

  // The furrow, in the lying snow alone: a shaded floor, a rim that takes the light from the upper left.
  const lying = smoothstep(2, -16, high) * mix(0.3, 1, quiet)
  const e = vec2(7 / size.x, 7 / size.y)
  const mark = field.sample(p.uv)
  const slope = vec2(
    field.sample(vec2(p.uv.x + e.x, p.uv.y)).r - field.sample(vec2(p.uv.x - e.x, p.uv.y)).r,
    field.sample(vec2(p.uv.x, p.uv.y + e.y)).r - field.sample(vec2(p.uv.x, p.uv.y - e.y)).r,
  )
  const lit = slope.y * 0.8 - slope.x * 0.6
  const floor_ = clamp(mark.r * mix(0.5, 0.42, day) - lit * 0.25, 0, 0.6) * lying
  color = vec3(inkOf(2) * floor_)
  cover = floor_
  const rim = clamp(lit * mix(0.34, 0.8, day), 0, 0.6) * lying
  color = vec3(mix(color, snow, rim))
  cover = mix(cover, 1, rim)

  // Powder that a stroke stirs up over the crest, and a softer breath of it high in the air, so that a hand is answered at
  // any level. By day it is snow in the light over the lying snow, and the cool shade where the air behind it is pale.
  // With no context told there is no snow to stir, and no powder.
  const airy = smoothstep(8, 70, high)
  const dust = clamp(mark.g * smoothstep(-46, 0, high) * mix(0.3, mix(0.5, 0.22, airy), day) * (1 - 0.35 * airy), 0, 0.6) * quiet * isContextTold()
  color = vec3(mix(color, mix(snow, inkOf(3), airy), dust))
  cover = mix(cover, 1, dust)

  // The blowing snow, by day whiter than the air it blows through.
  const thick = veil.sample(p.uv).r * strengthOf(contextShare()) * moves * mix(0.3, 1.1, day)
  const blown = (1 - exp(-thick)) * mix(0.1, 1, quiet)
  color = vec3(mix(color, snow, blown))
  cover = mix(cover, 1, blown)

  // The ice crystals turning in the firelight: a slow rise of warmth inside a pillar, never at its head.
  const fire = beam.sample(vec2(p.uv.x, 0.5))
  const inside = fire.r * smoothstep(0, 14, over) * (1 - smoothstep(0.45, 0.85, over / max(fire.g * 500, 1)))
  const rise = 0.5 + 0.5 * sin(over * 0.03 - TURN * fract((weather.r * 489) / LAP) + across(p.point.x) * 0.013)
  const glow = inside * rise * isWeekTold() * strengthOf(weekShare()) * moves * mix(0.17, 0.18, day) * mix(0.1, 1, quiet)
  color = vec3(mix(color, inkOf(0), glow))
  cover = mix(cover, 1, glow)

  // The light of a wait, in the fire's color on the ridge, and over the crest in the shade of what flies.
  const light = waitAt(p.point.x, high, over, quiet)
  color = vec3(mix(color, mix(inkOf(3), inkOf(0), isWeekTold()), light))
  cover = mix(cover, 1, light)

  // A press: one ring in a tone near the ground, which comes in over a tenth of a second and is gone within one. By night
  // it is a little lighter than the ground, by day a little darker, and so little that no pace of clicks can flash: where
  // rings meet, the strongest alone counts. It shows anywhere while the context is told. While the week alone is, it shows
  // at the fires: in a pillar's light, from the ridge to a little over the pillar's head. With neither told it lies on
  // nothing.
  let ring = 0
  for (const q of pointers) {
    const off = (length(p.point - q.at) - 24 - 76 * (1 - exp(-3 * q.age))) / 10

    ring = max(ring, q.down * exp(-off * off) * smoothstep(0, 0.12, q.age) * (1 - smoothstep(0.15, 0.85, q.age)) * mix(1, 0.5, q.over))
  }
  const atFire = smoothstep(0.004, 0.04, fire.r) * smoothstep(-30, 0, over) * (1 - smoothstep(0, 40, over - fire.g * 500))
  ring = ring * max(isContextTold(), atFire) * inks.at(vec2(2, 0)).a * mix(0.4, 1, quiet)
  color = vec3(mix(color, inkOf(3), ring))
  cover = mix(cover, 1, ring)

  return vec4(vec4(color, cover) * roomAt(p.uv))
})

const view = picture((p: Pixel) => soft.sample(p.uv))

// ---- A few flakes. ----

// --- shared: winter-flakes ---
// How far something goes in a second of the clock, as a share of the window, brought to whole turns of LAP.
const wholeTurns = (share: number): number => floor(share * LAP + 0.5) / LAP
const FALL = [0.018, 0.031] as const
const BLOW = [0.008, 0.0145] as const
const flakes = shapes(
  // 360 flakes, 8 to 18 points wide by day and drawn out by a quarter in the strongest wind, fill at the most 45
  // thousandths of a window.
  { count: 1, instances: 360, cover: 0.05, draw: 'points', blend: 'over' },
  (_vertex: number, flake: number) => {
    const weather = clock.at(vec2(0, 0))
    const day = isDay()
    // Three depths: about 54 in 100 far, 33 middle, 13 near.
    const kind = chance(flake + 7.3)
    const depth = (step(0.54, kind) + step(0.87, kind)) / 2
    const own = mix(0.86, 1.14, chance(flake + 3.1))
    const sway = (6 + 5 * depth) * sin(TURN * fract((weather.r * floor(mix(110, 200, chance(flake + 4.4)))) / LAP) + flake * 2.4)
    const at = vec2(
      (fract(chance(flake + 1.7) + weather.g * wholeTurns(mix(BLOW[0], BLOW[1], depth) * own)) * 1.04 - 0.02) * size.x + sway,
      (1.02 - 1.04 * fract(chance(flake + 5.9) + weather.r * wholeTurns(mix(FALL[0], FALL[1], depth) * own))) * size.y,
    )
    // A flake steps out of a hand's way with the air there, a near one further than a far one.
    const spot = vec2(at + field.sample(vec2(at / size), 0).ba * mix(24, 38, depth))
    const quiet = beside(spot.x)
    const high = overCrest(spot.x, spot.y)
    // The far fall behind the drifts, the middle ones onto the crest, the near ones a little in front of it.
    const landed = smoothstep(0, 24, high - mix(24, -90, depth))
    // More of them with more at work and by the dial, fewer in a small window; the count changes flake by flake and each
    // comes in softly.
    const amount = min((0.3 + 0.27 * told.busy) * dial(), 1) * clamp((size.x * size.y) / 1400000, 0.3, 1)
    const counted = smoothstep(0, 0.05, amount - chance(flake + 8.8) * 0.95)
    // Only the far ones cross the words, at an eighth of their strength; the near keep well out.
    const show = mix(mix(0.125, 1, quiet), quiet * quiet, step(0.25, depth)) * landed * counted * awakeNow() * isContextTold() * strengthOf(contextShare()) * force() * roomAt(vec2(spot / size))
    const fire = beam.sample(vec2(spot.x / size.x, 0.5), 0)
    const over = spot.y / unit() - RIDGE
    const warm = fire.r * step(0, over) * (1 - smoothstep(0.7, 1.04, over / max(fire.g * 500, 1)))
    // A wind draws a flake out along its way: the point grows by as much as the flake is drawn thin inside it.
    const drawn = 1 + 0.8 * clamp(weather.a - 0.12, 0, 0.3)
    const wide = mix(mix(5, 8, day), 13, depth) * mix(1, 1.35, chance(flake + 9.2)) * drawn
    const way = normalize(vec2(weather.a * mix(BLOW[0], BLOW[1], depth) * size.x, -weather.b * mix(FALL[0], FALL[1], depth) * size.y))

    return { at: vec2((spot / size) * 2 - 1), size: clamp(wide / px, 1, 64), hide: show < 0.01, a: vec4(depth, show, warm, smoothstep(4, -12, high)), b: vec4(way, drawn, 0) }
  },
  (spot: Spot) => {
    const day = isDay()
    const depth = spot.a.x
    const from = vec2(spot.coord - 0.5)
    const line = vec2(dot(from, spot.b.xy), (from.x * spot.b.y - from.y * spot.b.x) * spot.b.z)
    const round = smoothstep(0.5, mix(0.12, 0, depth), length(line))
    // By night a pale flake. By day a white one with its shade side in the cool shade of the air, so it stands out from the
    // pale air as a small round thing; over the lying snow it is white, and in the firelight a thinner white, so that none
    // of them flickers there when a hand shakes the air.
    const alpha = round * spot.a.y
    const shaded = clamp(0.6 + (spot.coord.x - spot.coord.y) * 1.2, 0, 1) * (1 - spot.a.w) * (1 - spot.a.z)
    const night = alpha * mix(0.4, 0.44, depth)
    const white = alpha * mix(0.8, 0.5, shaded) * mix(1, 0.7, min(1, spot.a.z * 1.2))
    const shade = alpha * 0.26 * shaded * (1 - white)
    const pale = vec3(mix(inkOf(1), inkOf(0), min(1, spot.a.z * 1.2) * (1 - day)))

    return vec4(vec3(pale * mix(night, white, day) + inkOf(3) * shade * day), mix(night, white + shade, day))
  },
)
// --- end shared ---

export default shader({ fps: 30, passes: [mode, ink, along, clearing, inks, beam, clock, field, veil, soft, view, flakes] })
