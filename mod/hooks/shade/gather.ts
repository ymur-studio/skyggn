// The layer of fimbul in which snow gathers: the winter blows while there is work, as in the layer of fimbul itself
// (./fimbul.ts), and both percents come up beside a hand that rests, as the plain figures do (./figures.ts). What gathers
// stands in the picture and stays: stones come up behind the crest with the hours the thread has been open, sink a little
// and take a cap of snow, and a track goes through the lying snow, two prints for every three turns where there is room.
//
// The Svg under this file is fimbul's drawing without labels, at rest. The crest is the reading, so nothing that gathers
// lifts it: a stone stands behind it, no higher than the ridge, and a print lies under it. Where a hand rests on bare ground
// beside the words, a calm pocket opens beside it in the colors of the ground it lies on, over all of that, and the two
// percents stand in it. They go when the hand goes on, and by themselves some seconds after its last movement. While
// Claude waits for the person, the light of a wait lies along the ridge. With no work, no wait and no pointer nothing
// moves and the picture rests, with all that has gathered in it. A part whose level is not told has no layer: no context,
// no snow, no stone and no print; no week, no fire. The two squares the drawing holds the figures' colors in lie covered
// all the time. In a window too narrow for the figures the drawing shows labels of its own, and this layer does nothing.
//
// What this file and one of the two others hold alike stands between marks, as one text in both.
//
// Claude Code 2.1.318 has no types for this module: so each import stands on one line under a ts-ignore, and every
// parameter is typed.
// @ts-ignore
import { PI, abs, buffer, clamp, composer, dot, dt, exp, first, floor, fract, fresh, length, max, min, mix, mod, normalize, picture, pointers, pow, px, scene, shader, shapes, sin, size, smoothstep, sqrt, step, table, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
// @ts-ignore
import type { Buffer, Pixel, Spot } from 'claude-code/shader'

// The Backdrop hook sends these (`valuesOf` in ./index.ts). busy is how much is going on in the session; context is the
// share the drawing draws (`levels` in ../look/fimbul.ts, at the stepped level the drawing without labels stands at), 0 for
// one not told; ctxTold and weekTold are the percents to write, 0.5 for one under 1, and -100 for one not told; ask is 1
// while Claude waits for the person; life is how lively the layer is by itself, the dial (`dial`); dwell is how many seconds
// a hand rests before the figures come; gathered is what has gathered in the thread, two steps in one number (`kept`).
const told = values({ busy: [0, 1], context: [0, 1], ctxTold: [-100, 100], weekTold: [-100, 100], ask: [0, 1], life: [0, 2], dwell: [0, 3], gathered: [0, 1024] })
const isContextTold = (): number => step(-0.5, told.ctxTold)
const isWeekTold = (): number => step(-0.5, told.weekTold)
const contextShare = (): number => told.context
// The week as the drawing without labels stands at it.
const weekShare = (): number => isWeekTold() * 0.01 * steppedOf(writtenOf(told.weekTold))
// The percent told of a side, 0 the context's and 1 the week's.
const saidOf = (side: number): number => (side < 0.5 ? told.ctxTold : told.weekTold)

// --- shared: unit ---
// The points to one of the lengths below: they shrink with a small window, as the labels of a drawing do. LEAST is the
// smallest there is.
const LEAST = 0.75
const unitIn = (across: number, down: number): number => clamp(min(down / 840, across / 1300), LEAST, 1.1)
// --- end shared ---

// ---- NUMBERS COPIED FROM THE DRAWING, since a shader takes nothing from another file; and at the end those of the plain
// figures. Each names what it copies in ../look/fimbul.ts, ../look/place.ts or beside this file;
// scripts/specs/shade.spec.mjs holds this block against those files. Heights are thousandths of the window's height,
// counted up from its foot. ----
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
// place.ts, stepped: a whole percent as the drawing without labels stands at it, by five from 5 to 90.
const STEPS_FROM = 5
const STEPS_TO = 90
const steppedOf = (percent: number): number => (percent < STEPS_FROM || percent > STEPS_TO ? percent : floor(percent / 5 + 0.5) * 5)
// place.ts, FIGURES_FROM: the narrowest window, in points, where the figures come. The drawing shows its labels under it.
const WIDE_FROM = 980
// place.ts, SWATCH_WIDE and SWATCH_TALL: the two squares at the top left corner that hold the figures' colors, the
// context's first, in shares of the window.
const SWATCH_ACROSS = 0.00612
const SWATCH_DOWN = 0.0075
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

// ---- The window. ----

// A window over LARGEST square points is told at that area, so of one that is told at nearly so much the width is not known.
const LARGEST = 1428840
// 0 in a window under WIDE_FROM, else 1. One whose width is not known is taken for a wide one here, also where it is just
// under WIDE_FROM wide, as at 979 by 1,459: so what needs the drawing's two squares looks whether they are there.
const isWide = (): number => 1 - step(size.x * size.y, 1428000) * (1 - step(WIDE_FROM, size.x))
// Whether the winter blows here and anything gathers. It would run over the labels a narrow window's drawing shows, so of
// the windows whose width is not known those get none of it that are as narrow for their height as one of WIDE_FROM points
// and the largest area.
const isLively = (): number => isWide() * max(step(size.x * size.y, 1428000), step((WIDE_FROM * WIDE_FROM) / LARGEST, size.x / size.y))
// The drawing under this file has no letters where anything here is drawn: every place is as far from one as any is told to
// be, and has its room.
const SEEN = 50
const awayAt = (_uv: vec2): number => SEEN
const roomAt = (_uv: vec2): number => isLively()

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
// 0 in a dark window, 1 in a light one.
const lightWindow = (): number => isDay()
const lumaOf = (color: vec3): number => dot(color, vec3(0.3, 0.6, 0.1))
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
// How far the drawing gives way round a pocket at a place: never. A pillar that ends beside it would be pulled to a thorn,
// so the picture only fades out there.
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

// ---- What has gathered. ----

// Two steps in one number, put together by `packedOf` in ../gathered.ts: 32 times those of the hours, a quarter of an hour
// each, and those of the turns, three turns each, 0 to 31. While the app moves that number to its goal it runs through
// pairs nobody told, so another one is taken only once it lies on a whole number and has stood there for half a second. At
// a start it stands at its goal and is taken at once. The app also empties the buffers now and then while its time runs on:
// then a number may be on its way, so the half second is waited there too, and what has gathered comes back over a second.
// Cell 0: the number taken (x), for how long the next one has stood (y), the number as last told (z), and whether one was
// ever taken (w): until then nothing is drawn. Cell 1: the hours (x) and the turns (y) as drawn, which go to the number
// taken by two steps a second and stand there, and how far all of it has come back (z).
const isStart = (): boolean => first && time < 0.5
const kept: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const was = first ? vec4(0, 0, told.gathered, 0) : kept.at(vec2(0, 0))
  const drawn = first ? vec4(0) : kept.at(vec2(1, 0))
  const whole = floor(told.gathered + 0.5)
  const isWhole = abs(told.gathered - whole) < 0.05
  const stood = isWhole && abs(told.gathered - was.z) < 0.01 ? min(was.y + dt, 9) : 0
  const isTaken = isWhole && (isStart() || stood >= 0.5)
  const number = isTaken ? whole : was.x
  const goal = vec2(floor(number / 32), mod(number, 32))

  if (p.cell.x < 0.5) return vec4(number, stood, told.gathered, isTaken ? 1 : was.w)
  if (was.w < 0.5) return vec4(goal, isStart() ? 1 : 0, 1)
  return vec4(toward(drawn.x, goal.x, 2 * dt, 2 * dt), toward(drawn.y, goal.y, 2 * dt, 2 * dt), min(drawn.z + dt, 1), 1)
})
// The hours, the turns and how far they have come back, as drawn.
const gatheredNow = (): vec3 => vec3(kept.at(vec2(1, 0)).xyz)

const PRINTS = 31 // on either side of the words, at the most
// The track under the crest. The first half of the turns lies left of the words and the second half right of them, two
// prints a step where a side has room for all 31. A print's size goes by the window's height alone, so a narrower side
// holds as many as fit, each for more turns, and one with room for fewer than four holds none. Cell 0 is the left side and
// cell 1 the right one: where its prints begin (x), the way from one to the next (y), how many it holds, and as the part
// under one how far all has come back (z), and how many are there (w).
const track: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const right = step(1, p.cell.x)
  const words = column()
  const now = gatheredNow()
  const from = mix(20, words.y + 24, right)
  const room = mix(words.x - 24, size.x - 20, right) - from
  const fit = min(floor(room / (13.7 * unit())), PRINTS)

  return vec4(from, room / max(fit, 1), fit * step(4, fit) + 0.9 * now.z, ((2 * now.y - right * PRINTS) * fit) / PRINTS)
})
// How far into its hollow a place of the lying snow is (x), and how much light the hollow's rim takes there (y). Each print
// lies 30 to 60 thousandths under the crest and never deeper than six tenths of the crest's height there. By its number it
// is up to a sixth longer or shorter, and up to a sixth of the way to the next one off its even place. The newest are the
// plainest. A place asks the three nearest to it. It is given how high it lies over the crest.
const trackAt = (at: vec2, high: number): vec2 => {
  const words = column()
  const right = step((words.x + words.y) / 2, at.x)
  const side = track.at(vec2(right, 0))
  const along = (at.x - side.x) / side.y
  // The crest and the line of the track are taken at the place itself, so a print leans with the slope it lies on.
  const lies = high + 45 + 10 * sin(across(at.x) / 90 + 1)
  const most = 0.6 * at.y / unit() + 0.4 * high
  let deep = 0
  let light = 0

  for (let i = -1; i < 2; i++) {
    const nth = floor(along) + i
    // Two numbers of a print, each from under 0 to over 0 by a sixth, with no order in them.
    const odd = vec2(vec2(fract(nth * 0.618 + 0.4 * right), fract(nth * 0.57)) / 3 - 1 / 6)
    const off = vec2(((along - nth - 0.5 - odd.x) * side.y) / ((8.5 + 8.5 * odd.y) * unit()), min(lies + (mod(nth, 2) * 10 - 5), most) / 5)
    const far = length(off)
    const age = side.w - nth
    const plain = step(0, nth) * step(nth, floor(side.z) - 1) * clamp(age, 0, 1) * mix(0.42, 0.85, exp(-max(age, 0) / 14))

    deep = max(deep, (1 - smoothstep(0.35, 1.25, far)) * plain)
    light = max(light, smoothstep(0.7, 1.1, far) * (1 - smoothstep(1.1, 1.6, far)) * clamp(0.5 + 0.24 * off.x - 0.32 * off.y, 0, 1) * plain)
  }
  return vec2((vec2(deep, light) * fract(side.z)) / 0.9)
}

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
  // The track lies under the furrow, in the lying snow beside the words.
  const print = vec2(trackAt(p.point, high) * smoothstep(2, -16, high) * quiet * isContextTold())
  color = vec3(mix(inkOf(2) * print.x * 0.5, snow, print.y * mix(0.3, 0.7, day)))
  cover = mix(print.x * 0.5, 1, print.y * mix(0.3, 0.7, day))
  color = vec3(mix(color, inkOf(2), floor_))
  cover = mix(cover, 1, floor_)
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

// ---- The stones. ----

// Seven of the gaps between neighboring fires hold one each, midway: those after the pillars 0, 2, 3, 6, 7, 8 and 10. One
// comes up over the first four steps of the hours, bare; its cap of snow grows from the hour on; and it sinks by up to half
// its height. None is as high as the ridge, and nothing of one is drawn over the crest beside it, which is the reading.
const capOf = (hours: number): number => 10 * smoothstep(4, 31, hours)
// How much of its slate a stone's body lays on by day: what the crest's step against the air over it takes from that air,
// up to a bound where the step is large. The step is read once, between two fires left of the words, for every stone. There
// a body is no plainer than the crest, and in fimbul's own colors about as plain; in ember, mono and grid it is paler,
// about half the crest's step. Right of the words the drawing's crest is fainter, and a stone can be the plainer of the two.
const slateByDay = (): number => {
  const air = lumaOf(vec3(scene.sample(vec2(0.148, (reach(contextShare()) + drift(across(0.148 * size.x)) + 26) / 1000)).rgb))
  const crest = lumaOf(inkOf(1)) / 1.03

  return clamp(min(0.95 * (crest - air), 0.072) / max(air - lumaOf(inkOf(2)), 0.02), 0.1, 0.9)
}
const standing = shapes(
  // At the most 40 by 66 units each, in the tallest window that is let in, 1,458 points high: 0.0275 of a window. A draw
  // that fills more than its cover is dropped.
  { count: 4, instances: 7, cover: 0.028, draw: 'strip', blend: 'over' },
  (corner: number, stone: number) => {
    const gap = stone < 0.5 ? 0 : stone < 2.5 ? stone + 1 : stone < 5.5 ? stone + 3 : 10
    const x = ((PILLARS.at(gap).x + PILLARS.at(gap + 1).x) / 2) * size.x
    const now = gatheredNow()
    const hours = now.x
    const tall = mix(30, 52, chance(gap + 2.7))
    const half = mix(11, 16, chance(gap + 6.1))
    const cap = capOf(hours)
    const foot = reach(contextShare()) + drift(across(x)) - 4 - (0.5 * tall * hours) / 31
    const local = vec2(mix(-half - 4, half + 4, mod(corner, 2)), mix(0, tall + cap + 4, floor(corner / 2)))
    const quiet = beside(x)
    const shown = quiet * quiet * isContextTold() * now.z * smoothstep(0, 4, hours) * isLively() * step(12, min(x, size.x - x) - (half + 4) * unit())
    const fire = beam.sample(vec2(x / size.x + (mod(corner, 2) - 0.5) * 0.03, 0.5), 0)

    return {
      at: vec2((vec2(x + local.x * unit(), (foot + local.y) * unit()) / size) * 2 - 1),
      a: vec4(local, tall, half),
      b: vec4((chance(gap + 9.4) - 0.5) * 0.25, shown, fire.r, slateByDay()),
      hide: shown < 0.01,
    }
  },
  (spot: Spot) => {
    const day = isDay()
    const tall = spot.a.z
    const lean = vec2(spot.a.x - (spot.a.y - 20) * spot.b.x, spot.a.y)
    // A rough slab, narrower at its head, which is broken off aslant.
    const wide = spot.a.w * (1.1 - 0.3 * clamp(lean.y / tall, 0, 1) + 0.05 * sin(lean.y * 0.13 + tall))
    const aslant = tall - 3 - spot.b.x * 3.5 * lean.x - (lean.x * lean.x) / (wide * 5)
    const slab = vec2(abs(lean.x) - wide + 6, lean.y - aslant + 6)
    const body = smoothstep(3, -4, length(vec2(max(slab.x, 0), max(slab.y, 0))) - 6)
    // The cap lies on the slant, thickest in its middle, and wraps the shoulders by a little.
    const cap = capOf(gatheredNow().x)
    const over = lean.x / (wide + 1.5)
    const lies = lean.y - aslant
    const white =
      smoothstep(2.5, -2.5, lies - cap * (1 - 0.75 * over * over)) * smoothstep(-cap * 0.3 - 5, 1 - cap * 0.2, lies + 1.5 * sin(lean.x * 0.4 + tall)) * smoothstep(1.12, 0.85, abs(over)) * smoothstep(0.3, 4, cap)
    const clear = smoothstep(-7, 12, overCrest(spot.point.x, spot.point.y)) * spot.b.y
    // The air's color toward the crest's deep one, a little lighter on its left, and the fire's on a side that has one near.
    const side = clamp(0.5 - lean.x / (wide * 2.4), 0, 1)
    const slate = vec3(mix(emptiest.at(vec2(0, 0)).rgb, inkOf(2), mix(0.8, 1.04, day) - mix(0.3, 0.1, day) * side))
    const warmed = vec3(mix(slate, inkOf(0), clamp(spot.b.z, 0, 1) * 0.15 * smoothstep(0, wide, abs(lean.x))))
    // By night never more than two thirds as plain as the crest it stands behind. By day, where slate on pale air is faint,
    // up to as plain as the crest and no more. Under its cap no slate is laid by day, so that the snow on it is white.
    const alpha = max(body * mix(0.75, spot.b.w * (1 - white), day), white * mix(0.75, 0.32, day)) * clear

    return vec4(vec3(mix(warmed, inkOf(1), white * mix(0.28, 1, day)) * alpha), alpha)
  },
)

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

// ---- The pocket: the ground it lies on, calmed, over the drawing and over all that moves, where the figures stand. ----

// The ground at a place in points: the drawing, and by night over the crest as much of the blowing snow as lies there on
// the mean of a long while (`veil`, laid on as `soft` does), which stands still however the bands go by. By day that snow
// is as pale as the pocket is anyway.
const groundAt = (at: vec2): vec3 => {
  const high = overCrest(at.x, at.y)
  const mean = 0.36 * smoothstep(0, 36, high) * smoothstep(180, 90, high) * isContextTold() * isLively() * (1 - isDay())
  const thick = 0.3 * mean * strengthOf(contextShare()) * force() * dial() * awakeNow()

  return vec3(mix(scene.sample(vec2(at / size)).rgb, inkOf(1), (1 - exp(-thick)) * mix(0.1, 1, beside(at.x))))
}
// --- shared: calmed ---
// Where the drawing's ground is no one color, the pocket is filled with the ground it lies on, calmed: at each height the
// mean of the ground across the pocket, moved toward the emptiest color by no more than both numbers need to be read. It
// changes with the height alone, so it is worked out at the corners of the patch that shows the pocket, on ROWS rows of
// them, and is even in between. A read for each pixel would cost far more. The row is found by a loop, so that no place
// that is read hangs on the corner's number: Claude Code's estimate charges such a read as the whole picture once more.
const PATCH = 1.25 // how far the calm reaches, in pockets: a little past its soft rim
const ROWS = 11
const NEEDS = 4.75 // how plainly a whole stroke has to stand against the pocket: 4.5 to 1 as drawn, and a little to spare
// The relative luminance of a color, as a contrast is reckoned with it.
const lightOf = (color: vec3): number => {
  const parts = vec3(mix(color / 12.92, pow(vec3((color + 0.055) / 1.055), 2.4), step(0.04045, color)))

  return dot(parts, vec3(0.2126, 0.7152, 0.0722))
}
// How far over or under the pocket's middle a row lies, in pockets.
const heightOf = (row: number): number => PATCH * ((2 * row) / (ROWS - 1) - 1)
const calmed = (row: number): vec3 => {
  const u = seatUnit()
  const middle = seat.at(vec2(0, 0)).xy
  const bare = vec3(emptiest.at(vec2(0, 0)).rgb)
  let ground = vec3(0, 0, 0)

  for (let j = 0; j < ROWS; j++) {
    if (abs(j - row) < 0.5) {
      for (let i = -4; i < 5; i++) {
        const at = vec2(middle + vec2((i / 4) * 0.9, heightOf(j)) * POCKET * u)

        ground = vec3(ground + groundAt(vec2(clamp(at, vec2(2, 2), vec2(size - 2)))) / 9)
      }
    }
  }

  // The light the pocket may have at the most by night, and has to have by day.
  const day = lightWindow()
  const one = lightOf(vec3(dyes.at(vec2(0, 0)).rgb)) + 0.05
  const two = lightOf(vec3(dyes.at(vec2(1, 0)).rgb)) + 0.05
  const bound = mix(min(one, two) / NEEDS, max(one, two) * NEEDS, day) - 0.05
  const isOver = (color: vec3): boolean => (lightOf(color) - bound) * (1 - 2 * day) > 0
  let near = 0
  let far = 1

  for (let i = 0; i < 7; i++) {
    const half = (near + far) / 2

    if (isOver(vec3(mix(ground, bare, half)))) near = half
    else far = half
  }
  // Ground that is emptier than the emptiest color, as the white of a crest by day, is no more than that.
  return vec3(mix(ground, bare, isOver(ground) ? far : step(0, (lightOf(bare) - lightOf(ground)) * (1 - 2 * day))))
}
// --- end shared ---

const aside = shapes(
  // The patch is 150 by 122.5 units, at the largest 0.0156 of the 1512 by 945 a cover is counted in. A draw that fills more
  // than its cover is dropped.
  { count: 2 * ROWS, cover: 0.0165, draw: 'strip', blend: 'over' },
  (corner: number) => {
    const row = floor(corner / 2)
    const turn = vec2(vec2((mod(corner, 2) * 2 - 1) * PATCH, heightOf(row)) * POCKET * seatUnit())

    return { at: vec2((vec2(seat.at(vec2(0, 0)).xy + turn) / size) * 2 - 1), a: vec4(turn, opened(), seatUnit()), b: vec4(calmed(row), 0), hide: show.at(vec2(0, 0)).x <= 0 }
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

    return vec4(spot.b.xyz * alpha, alpha)
  },
)

// ---- The drawing's two squares, covered. ----

// The two squares are there to be read and not to be seen. Over their place, and 3 points more for their soft rim, lies
// the ground, at every moment, whether a figure shows or not, with the powder a hand stirs up laid over it again: what
// stands and falls is drawn after it, so the place does not show as a patch. Fimbul's air is one flat color up there,
// since no fire stands so high, so it is read once, right under the middle of the place. A narrow window's drawing has
// left the squares out, and a tall one may be narrow and told as wide: where neither square stands off the air, there is
// none to cover.
const covered = (): vec2 => vec2(vec2(2 * SWATCH_ACROSS, SWATCH_DOWN) * size + 3)
const UNDER = 2 // points under the covered place at which its ground is read
const cover = shapes(
  { count: 4, cover: 0.0005, draw: 'strip', blend: 'over' },
  (corner: number) => {
    const at = vec2(vec2(mod(corner, 2), floor(corner / 2)) * covered())
    const air = scene.sample(vec2(0.5 * covered().x, size.y - covered().y - UNDER) / size)

    const offs = vec2(length(vec3(dyes.at(vec2(0, 0)).rgb - air.rgb)), length(vec3(dyes.at(vec2(1, 0)).rgb - air.rgb)))

    return { at: vec2((vec2(at.x, size.y - at.y) / size) * 2 - 1), a: vec4(air.rgb / max(air.a, 0.01), 1), hide: isWide() * step(0.06, max(offs.x, offs.y)) < 0.5 }
  },
  (spot: Spot) => {
    const over = soft.sample(spot.uv)

    return vec4(spot.a.rgb * (1 - over.a) + over.rgb, 1)
  },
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

// The pocket lies over the winter and over what has gathered, and the figures over the pocket.
export default shader({ fps: 30, passes: [mode, inks, emptiest, dyes, beam, clock, field, words, cursor, seat, show, said, kept, track, veil, soft, view, cover, standing, flakes, aside, figures] })
