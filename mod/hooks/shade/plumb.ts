// The layer of plumb: a shader the app plays over the drawing (../look/open.ts), in which the bobs swing on their threads
// and the flames lean while there is work.
//
// The Svg under this file is the whole truth: how far down a bob hangs and how high a torch stands are the readings, and
// they never move. The layer is empty until something moves. Then a narrow strip round each line that moves lays down the
// difference between the drawing and the drawing with that line pushed aside, and no more: where the two agree nothing is
// drawn. So the soft bobs swing and the flames lick while Claude works; all of them lean to the words' side and stand
// there in a wider, steady light while Claude waits for the person; and a bob, a thread or a flame gives way to a pointer.
// With no work, no wait and no pointer it draws nothing and the picture rests. The crisp marks, which stand beside a
// figure, hang still; no label is touched, and nothing is drawn over the words' column.
//
// Claude Code 2.1.318 has no types for this module: so each import stands on one line under a ts-ignore, and every
// parameter is typed.
// @ts-ignore
import { abs, buffer, clamp, composer, cos, dot, dt, exp, first, floor, fresh, length, max, min, mix, picture, pointers, scene, shader, shapes, sin, size, smoothstep, sqrt, step, table, tanh, time, values, vec2, vec3, vec4 } from 'claude-code/shader'
// @ts-ignore
import type { Buffer, Pixel, Spot } from 'claude-code/shader'

// The Backdrop hook sends these (`valuesOf` in ./index.ts). context and week are the shares the drawing draws (`levels`
// in ../look/open.ts), ctxOn and weekOn are 0 while a level is not told; busy is how much is going on in the session; ask
// is 1 while Claude waits for the person; labels is where the labels stand (0 in the picture, 1 the foot, 2 the top, 3 the
// context at the top and the week at the foot, and 4 more with three copies of each); life is the dial for what moves by
// itself: 0 none of it, 1 its plain measure, 2 the most.
const told = values({ context: [0, 1], week: [0, 1], ctxOn: [0, 1], weekOn: [0, 1], busy: [0, 1], ask: [0, 1], labels: [0, 8], life: [0, 2] })

// ---- NUMBERS COPIED FROM THE DRAWING, since a shader takes nothing from another file. Each names what it copies in
// ../look/open.ts or ../look/place.ts; scripts/specs/shade.spec.mjs holds this block against those files. Places are in
// percent of the window, x from the left, y from the top. ----
// open.ts, count in draw: a side's lines. Lines 0 to 5 are the threads, 6 to 11 the poles.
const LINES = 6
// A row a line: x; how far its end stands below the level; and a pace of the layer's own.
const MARKS = table([
  // open.ts, CORNER_LEFT.line
  [2, 0, 1],
  // open.ts, spread over LEFT, with JIT 0 and 1
  [7.5, 2.2, 0.83],
  [12.5, -1.6, 1.13],
  // open.ts, LEFT_GAP.line
  [15.8, 0, 0.91],
  // open.ts, spread over LEFT, with JIT 2 and 3
  [22.5, 1.1, 1.21],
  [27.5, -2.4, 0.77],
  // open.ts, CORNER_RIGHT.line
  [98, 0, 1],
  // open.ts, spread over RIGHT, with JIT 3 to 6
  [91.5, -2.4, 1.19],
  [85.833, 1.8, 0.87],
  [80.167, -0.8, 1.09],
  [74.5, 2.6, 0.93],
  // open.ts, PAST_BOX.line
  [68, 0, 1.27],
])
// open.ts, DOWN and UP: where a level of 0 lies, and how far a level of 100 is from it.
const DOWN_FROM = 4
const UP_FROM = 96
const SPAN = 87
// open.ts, the two clamps in draw: how near the top and the foot the end of an unlabeled thread and pole may come.
const THREAD_LEAST = 3
const THREAD_MOST = 95
const POLE_LEAST = 5
const POLE_MOST = 97
// open.ts, betweenOf: the rows that carry the third copy.
const THIRD_THREAD = 2
const THIRD_POLE = 8
// open.ts, CORNER_LEFT.line and CORNER_RIGHT.line, as shares: where the cool and the warm are read from the picture.
const FIRST_THREAD_AT = 0.02
const FIRST_POLE_AT = 0.98
// open.ts, box: a mark's unit is a thousandth of the window's shorter side.
const unit = (): number => min(size.x, size.y) / 1000
// open.ts, half the width of a bob in units, between the crisp one's (BOB.body) and the soft one's (rx in draw).
const BOB_HALF = 8.8
// open.ts, how high a flame's tip stands over its pole in units, between the crisp one's (TORCH.flame) and the soft one's.
const FLAME_TIP = 36
// place.ts, TOP_EDGE, UNIT and ABOVE: how far down a copy at the top reaches with every line it can carry.
const TOP_END = 21.2
// place.ts, GAP_MIDDLE and GAP_HALF, in CSS pixels above the window's foot, and BAND_TOP, ABOVE and UNIT: how far a copy at
// the foot rises from there.
const FOOT_GAP = 95.9
const FOOT_TALL = 5.4
// open.ts, FOOT_Y: the middle of the drawing's own label at the foot, in CSS pixels above it.
const FOOT_Y = 60
// open.ts, ride in draw: from this context on every line a figure can carry stands over it, and not under it.
const HANGS_OVER = 0.929
// A line's end, down from the top. `off` is how far it stands below its level.
const endAt = (line: number, context: number, week: number, off: number): number =>
  line < LINES ? clamp(DOWN_FROM + SPAN * context + off, THREAD_LEAST, THREAD_MOST) : clamp(UP_FROM - SPAN * week + off, POLE_LEAST, POLE_MOST)
// How far a line's strip may reach to one side (1 the right, -1 the left), as a share of the width. The line at 22.5 stops
// short of the figure in the left gap (open.ts, LEFT_GAP.to), and the two threads that stand nearest never meet.
const reachOf = (line: number, side: number): number => (line > 3.5 && line < 4.5 && side < 0 ? 0.0132 : abs(line - 2.5) < 1 && side * (2.5 - line) > 0 ? 0.016 : 0.024)
// place.ts, LEFT, LEFT_GAP and RIGHT: the lines that run through a room of the shared labels at the top.
const crossesTop = (line: number): number => (line < 1.5 || abs(line - 3) < 0.5 || abs(line - 6.5) < 1 ? 1 : 0)
// place.ts, LEFT, PAST_BLOCK and RIGHT: the same at the foot, with every pole, since the copy beside the prompt box stands
// at another share in every window.
const crossesFoot = (line: number): number => (line < 1.5 || line > LINES - 0.5 ? 1 : 0)
// open.ts, CORNER_LEFT, LEFT_GAP and CORNER_RIGHT: the lines whose end is a crisp mark.
const carriesMark = (line: number): number => (abs(line) < 0.5 || abs(line - 3) < 0.5 || abs(line - LINES) < 0.5 ? 1 : 0)
// ---- END OF THE COPIED NUMBERS. ----

// ---- The labels. ----
// 1 while three copies are asked, and the place without that.
const isThree = (): number => step(3.5, told.labels)
const placeNow = (): number => floor(told.labels - 4 * isThree() + 0.5)
const isAtOwn = (): number => (placeNow() < 0.5 ? 1 : 0)
const isLine = (line: number, which: number): number => (abs(line - which) < 0.5 ? 1 : 0)
// How far down the labels at the top reach, and how far up those at the foot, in points from the foot with a little more;
// and which lines run through them, while they stand there.
const topBand = (): number => (1 - (TOP_END + 1.8) / 100) * size.y
const footBand = (): number => FOOT_GAP + 4.1 + ((FOOT_TALL + 0.6) / 100) * size.y
const isAtTop = (line: number): number => (placeNow() > 1.5 ? crossesTop(line) : 0)
const isAtFoot = (line: number): number => (abs(placeNow() - 2) > 0.5 && placeNow() > 0.5 ? crossesFoot(line) : 0)
// The lines that carry a third copy stand at the level itself, and hang still with the pole their figure lies across.
const carriesThird = (line: number): number => isAtOwn() * isThree() * max(isLine(line, THIRD_THREAD), isLine(line, THIRD_POLE))
// The ends that hang still, whatever moves: the crisp marks, each the mark of a figure, and at the drawing's own place the
// thread that runs through the room of the corner's figure (1) and the lines of a third copy.
const isStill = (line: number): number =>
  max(carriesMark(line), max(isAtOwn() * isLine(line, 1), max(carriesThird(line), carriesThird(line - 1) * isLine(line, THIRD_POLE + 1))))
// 1 where a crisp mark, or a figure of the drawing's own, stands at a line's end: what glows there keeps faint.
const isByFigure = (line: number): number => max(isStill(line), isAtOwn() * isLine(line, 7))
// The most a line's own glow may be: a mark and a figure keep their looks. The glow of a bob beside the gap's figure and
// lines (4) or between two marks (2) reaches them with its rim.
const mostOf = (line: number): number => (isByFigure(line) > 0.5 ? 0.05 : abs(line - 3) < 1.5 ? 0.11 : 1)

// A line's end in points up from the foot, a thread at its bob's eye, a pole under its torch's cup.
const endOf = (line: number, jit: number): number => (1 - endAt(line, told.context, told.week, jit * (1 - carriesThird(line))) / 100) * size.y
// How wide a strip may be to one side of its line, in points: room for a swing.
const half = (line: number, side: number): number => min(40 * unit(), reachOf(line, side) * size.x)
// The farthest a bob may hang aside on the side it is pushed to, and a push brought to it softly.
const limitOf = (line: number, push: number): number => max(2 * unit(), half(line, push < 0 ? -1 : 1) - (BOB_HALF + 3) * unit())
const softly = (x: number, limit: number): number => limit * tanh(x / limit)

// ---- Rest. ----
// How strongly busy shows: nothing at 0, and 0.1, 0.25 and 1 stand apart.
const livelyOf = (busy: number): number => (1.4 * busy) / (busy + 0.4)
// Moves `was` toward `goal`, and lands on it, so that the picture comes to a stop and the app can let the GPU sleep.
const landed = (was: number, goal: number, seconds: number): number => {
  const now = mix(was, goal, 1 - exp(-min(dt, 0.05) / seconds))

  return abs(goal - now) < 0.004 ? goal : now
}
// Texel 0: the seconds run by the flames and by the threads; how alive the scene is; how far it holds its breath. A start
// stands at once where a long run would stand. The clocks start at a place the levels give, so that two starts are not
// alike, and they stand while nothing goes on.
const clock: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  const was = clock.at(vec2(0, 0))
  const isNew = first || fresh
  const seed = told.context * 61 + told.week * 97
  const wait = step(0.5, told.ask)
  const goal = livelyOf(told.busy) * (1 - told.ask)
  const lively = isNew ? goal : landed(was.b, goal, 0.9)
  const held = isNew ? wait : landed(was.a, wait, 0.8)
  const beat = min(dt, 0.05) * min(1, lively * 3) * (1 + 0.3 * told.busy) * step(0.001, told.life)

  return isNew ? vec4(seed, seed * 1.7, lively, held) : vec4(was.r + beat, was.g + beat, lively, held)
})

// ---- Life. ----
// How strongly a side answers its own level: a third of it at the lowest, plainly from a third on, all of it near 90. The
// height of the bobs and flames tells the level; this only keeps a low side alive.
const gainOf = (line: number): number => {
  const level = line < LINES ? told.context : told.week

  return 0.35 + 0.48 * smoothstep(0, 0.34, level) + 0.17 * smoothstep(0.5, 0.9, level)
}
// What moves by itself, and it alone, is multiplied by the dial (1 at 1, and 2.4 at 2, as a wide swing is held softly);
// the sign of a wait is not, and shows at any level.
const stirOf = (line: number): number => told.life * (0.8 + 0.2 * told.life) * clock.at(vec2(0, 0)).b * gainOf(line)
const waitOf = (line: number): number => clock.at(vec2(0, 0)).a * (0.6 + 0.4 * gainOf(line))

// 0 over the words' column, 1 from 120 points beside it. Before the prompt box is measured the middle half stands in.
const beside = (x: number): number => {
  const known = step(0.001, composer.z - composer.x)
  const left = mix(0.25, composer.x, known) * size.x
  const right = mix(0.75, composer.z, known) * size.x

  return clamp(max(left - x, x - right) / 120, 0, 1)
}
// Where a thread hangs from: the window's top, or the foot of the labels that stand across it.
const pivotOf = (line: number): number => mix(size.y, topBand(), isAtTop(line))
// How far a line may answer at all: 0 for a level not told, over the words, where its end lies among shared labels, and
// for a pole's end beside the drawing's own label at the foot of the pole past the box.
const freeOf = (line: number, x: number, end: number): number => {
  const u = unit()
  const isPole = line > LINES - 0.5
  const isOn = isPole ? told.weekOn : told.ctxOn
  const under = isPole ? 1 - smoothstep(topBand() - 130 * u, topBand() - 90 * u, end) : 1 - smoothstep(topBand() - 110 * u, topBand() - 30 * u, end)
  const over = isPole ? smoothstep(footBand() + 4 * u, footBand() + 40 * u, end) : smoothstep(footBand() + 50 * u, footBand() + 130 * u, end)
  const ownFoot = line > 9.5 ? smoothstep(FOOT_Y + 48, FOOT_Y + 70, end) : 1

  return step(0.5, isOn) * beside(x) * mix(1, under, isAtTop(line)) * mix(1, over, isAtFoot(line)) * mix(1, ownFoot, isAtOwn())
}
// A thread whose end hangs still may bow above it only, from past the lines a figure can carry there: how high that is.
const bowsFrom = (line: number, end: number): number => end + 130 * unit() * isStill(line)
// From which height over its pole a flame gives way: its rim, and at line 7 the top of the corner's figure, beside which it
// stands.
const rootOf = (line: number): number => 10 + 8 * isAtOwn() * isLine(line, 7)

const luma = (c: vec3): number => dot(c, vec3(0.3, 0.6, 0.1))
const svgAt = (x: number, y: number): vec3 => scene.sample(vec2(x, y)).rgb

// What the picture itself tells, read once at the start. Texel 0: 0 in a dark window, 1 in a light one, by two of
// three places. Texels 1 and 2: the cool and the warm of this person's palette, from the lit end of the first thread
// and of the first pole against the ground beside them.
const seen = buffer({ size: [3, 1], once: true, filter: 'nearest' }, (p: Pixel) => {
  const votes = step(0.25, luma(svgAt(0.5, 0.52))) + step(0.25, luma(svgAt(0.3, 0.5))) + step(0.25, luma(svgAt(0.7, 0.5)))
  const day = step(1.5, votes)
  const isCool = p.cell.x < 1.5
  const ground = isCool ? svgAt(FIRST_THREAD_AT + 0.025, 0.985) : svgAt(FIRST_POLE_AT - 0.025, 0.02)
  const apart = vec3((isCool ? svgAt(FIRST_THREAD_AT, 0.985) : svgAt(FIRST_POLE_AT, 0.02)) - ground)
  const most = max(0.02, max(abs(apart.r), max(abs(apart.g), abs(apart.b))))

  return p.cell.x < 0.5 ? vec4(day, 0, 0, 1) : vec4(clamp(ground + (apart / most) * 0.8, 0, 1), 1)
})

// A hand comes in over a quarter of a second, and fades over about one once it has gone.
const fadeOf = (gone: number): number => 1 - smoothstep(0, 0.9, gone)
// How much of a hand a pointer is, half of it over the app's own parts. A click ends the pointer that follows the hand and
// starts another, and one mouse is one hand: so one that comes while the last still fades (`stays`, how much of it is left)
// takes over what is there. An ended pointer counts for nothing while another is there (`isHere`), and with none there the
// one that ended last (`last`, how long ago) fades alone.
const handOf = (age: number, gone: number, over: number, isHere: number, stays: number, last: number): number =>
  (gone > 0 ? (isHere > 0.5 || gone > last + 0.001 ? 0 : fadeOf(gone)) : max(smoothstep(0, 0.25, age), stays)) * mix(1, 0.5, over)

// What lasts between frames, a column a line. Row 0 of a thread: how far its bob is aside, how fast, how far the thread
// is plucked, how fast; row 1: where it is plucked, in points up, how tired it is of being plucked, how often of late a
// hand has crossed its bob or tapped beside it, and how often one has crossed the thread itself. Row 0 of a pole: how far
// its flame leans, how fast, how much it flares; row 1, in the last place: how often of late a hand has crossed the flame.
// Every start seeds it at rest, which is the drawing, and a swing that has died lands on rest again.
const held: Buffer = buffer({ size: [2 * LINES, 2], float: 32, filter: 'nearest' }, (p: Pixel) => {
  const line = p.cell.x
  const u = unit()
  const beat = min(dt, 0.05)
  const mark = MARKS.at(line)
  const x = (mark.x / 100) * size.x
  const end = endOf(line, mark.y)
  // A hand is answered less at a low level, and not while a new start is still fading in.
  const free = freeOf(line, x, end) * mix(0.45, 1, gainOf(line)) * smoothstep(0.6, 1.6, time)
  // What stands beside a figure is the reading and hangs still: under a hand its thread bows, and it stays.
  const swings = 1 - isStill(line)
  const now = held.at(vec2(line, 0))
  const spot = held.at(vec2(line, 1)).x
  const tired = held.at(vec2(line, 1)).y
  let out = vec4(0, 0, 0, 0)

  if (!first && !fresh && free > 0.001) {
    let aim = 0
    let near = 0
    let isHere = 0
    let stays = 0
    let last = 9

    for (const q of pointers) {
      if (q.gone > 0) {
        stays = max(stays, fadeOf(q.gone))
        last = min(last, q.gone)
      } else isHere = 1
    }
    // Where a pointer was in the frame before: in its first one after a click, where the one before it ended, and of two
    // that ended together the nearer.
    const cameFrom = (at: vec2, age: number, wasX: number): number => {
      let nearest = 1000000
      let from = wasX

      for (const q of pointers) {
        const off = length(vec2(q.at - at))
        if (age < 0.001 && last < 0.06 && q.gone > 0 && q.gone < last + 0.001 && off < nearest) {
          nearest = off
          from = q.at.x
        }
      }

      return from
    }

    // How often of late a hand has crossed the flame, or the thread above its bob, and how far it gives way for that. By
    // day it is dark on a light ground, and a spot it sweeps over and back in each to and fro of a hand would flash. So it
    // gives way whole at the first crossing, and under a rub so little that it stays on the spots it lies on.
    const passes = held.at(vec2(line, 1)).w
    const gives = 1 / (1 + 6 * seen.at(vec2(0, 0)).r * max(0, passes - 1))

    if (line > LINES - 0.5) {
      const at = vec2(x, end + 20 * u)
      let passed = 0

      for (const q of pointers) {
        const away = vec2(at - q.at)
        const wasX = cameFrom(q.at, q.age, q.was.x)
        const close = (1 - smoothstep(15, 150, length(away))) * handOf(q.age, q.gone, q.over, isHere, stays, last)
        // It leans away from the hand, and a little after a hand that passes.
        const passing = clamp(((q.at.x - wasX) / max(dt, 0.001)) * 0.02, -7, 7)

        aim += close * ((20 * away.x) / (abs(away.x) + 14) + passing)
        near = max(near, close)
        // A hand's crossing counts for a little under 1 here, as it does at a thread.
        passed += close * 0.6 * abs(away.x / (abs(away.x) + 10) - (x - wasX) / (abs(x - wasX) + 10))
      }
      const push = 42 * (clamp(aim, -18, 18) * gives * swings * u * free - now.x) - 9 * now.y
      const speed = now.y + push * beat
      const flare = mix(now.z, near * free, 1 - exp(-beat * (near > now.z ? 4 : 1.3)))

      out = vec4(now.x + speed * beat, speed, flare, 0)
      if (near < 0.001 && abs(out.x) < 0.1 && abs(speed) < 0.2 && flare < 0.012) out = vec4(0, 0, 0, 0)
      // The crossings are forgotten as a thread's are: after two seconds of rest it leans whole again from a hand that comes.
      if (p.cell.y > 0.5) out = vec4(0, 0, 0, clamp(passes + passed - passes * 0.7 * beat - 0.002, 0, 3))
    } else {
      const at = vec2(x, end - 16 * u)
      const top = pivotOf(line)
      // By day the line is dark, and a spot it sweeps over twice in each to and fro of a hand would flash. So a bob swings
      // whole at a hand's first crossing, and hardly follows one that crosses it again and again.
      const crossings = held.at(vec2(line, 1)).z
      const heeds = 1 / (1 + 10 * seen.at(vec2(0, 0)).r * max(0, crossings - 1))
      let crossed = 0
      let passed = 0
      let kick = 0
      let pull = 0
      let touched = 0
      let heights = 0

      for (const q of pointers) {
        const away = vec2(at - q.at)
        const far = length(away)
        const side = away.x / (abs(away.x) + 10)
        const wasX = cameFrom(q.at, q.age, q.was.x)
        const live = handOf(q.age, q.gone, q.over, isHere, stays, last)
        const close = (1 - smoothstep(20, 150, far)) * live

        aim += close * side * 40 * swings
        near = max(near, close)
        // 1 in all for a hand that goes from far on one side of the line to far on the other.
        const crosses = 0.5 * abs(side - (x - wasX) / (abs(x - wasX) + 10))
        // A bob swings nearly as far for a hand that goes a few points past its line as for a wide one, so here a small
        // crossing counts for nearly as much. And it counts whole up to 320 points from the bob, above or below it: a hand
        // that goes round the bob in a tall oval swings it from beside and crosses its line that far off.
        crossed += (1 - smoothstep(320, 600, far)) * live * 0.5 * abs(away.x / (abs(away.x) + 1.5) - (x - wasX) / (abs(x - wasX) + 1.5))
        // A hand that sweeps by drags the bob along; a press is one tap that every bob near it feels. A bob under a hand
        // tires of its taps as it does of its crossings, each tap one crossing more: or taps from either side by turns would
        // swing it to and fro. The first tap it feels whole.
        kick += clamp(q.at.x - wasX, -30, 30) * close * 0.12 * heeds
        if (q.down > 0.5 && q.age < 0.001) {
          kick += side * (1 - smoothstep(40, 420, far)) * 30 * mix(1, 0.5, q.over) * heeds
          crossed += close
        }
        // Above the bob the thread itself gives way, held at its top and at its bob.
        const ends = clamp(min(q.at.y - bowsFrom(line, end), top - q.at.y) / 90, 0, 1)
        const touch = (1 - smoothstep(6, 90, abs(away.x))) * live * ends

        pull += touch * side * 14
        touched += touch
        heights += touch * q.at.y
        // A hand's crossing counts for a little under 1 here. One that turns back to a thread it has just crossed counts from
        // there on, before it is over it again: its way back is a part of the rub, and a hand that goes on has none.
        const comesBack = clamp(2.5 * passes - 1, 0, 1) * max(0, abs(x - wasX) - abs(away.x))
        passed += touch * (1.2 * crosses + comesBack / 12)
      }
      // The place where a thread is plucked goes after the hand that is there, between them where there are two, at 150
      // points a second at the most. It keeps up with one that is drawn slowly along the thread, and hardly stirs under one
      // that is rubbed up and down it: a bend that went to and fro with the hand would lay the line over one spot twice each
      // time, and by day that flashes.
      const hand = heights / max(touched, 0.001)
      const where = touched < 0.02 ? spot : abs(now.z) < 0.5 ? hand : spot + clamp((hand - spot) * (1 - exp(-beat * 4)), -150 * beat, 150 * beat)
      // A long thread swings slowly, a short one quicker, as a plumb line does; either is still again in some six seconds.
      const pace = min(3.2, 1.5 / max(0.05, max(0, 1 - end / size.y) ** 0.5))
      const limit = limitOf(line, now.x + now.y * beat)
      const swing = (pace * pace + 9 * near) * (clamp(aim, -40, 40) * heeds * u * free - now.x) - (1.6 + 4.5 * near + 3 * told.ask) * now.y
      const speed = now.y + swing * beat + kick * swings * u * free
      // A hand that crosses at the bob plucks the thread just above it too, and turns the same spots: so the thread gives way
      // to it no more than the bob does. A hand over 600 points from the bob is no crossing of the bob's, and holds nothing back.
      // Its speed eases to the one at which its pull and its brake are even, by as much as this frame is long: a strong brake
      // stops it in a slow frame, and never throws it back.
      const brake = 8 + 50 * tired
      const even = (48 * (clamp(pull, -14, 14) * min(gives, heeds) * u * free - now.z)) / brake
      const quick = now.w + (even - now.w) * (1 - exp(-brake * beat))
      const moved = vec4(softly(now.x + speed * beat, limit), speed, now.z + quick * beat, quick)
      const hasSettled = near < 0.001 && abs(pull) < 0.01 && abs(moved.x) < 0.12 && abs(moved.y) < 0.25 && abs(moved.z) < 0.1 && abs(moved.w) < 0.3
      // A thread plucked again and again tires: it follows a hand that scrubs more and more slowly, so that it never
      // flickers across a spot. It has rested in two seconds. By day a small tug tires it up to three times as much as by
      // night, until it is half tired: a hand that rubs beside it and never crosses it tugs it by a point or two, and the
      // edge of a thin dark line would come and go at one spot.
      const small = 2 * seen.at(vec2(0, 0)).r * min(abs(now.w), 8) * max(0, 1 - 2 * tired)
      const rests = max(0, tired + ((abs(now.w) + small) / 20) * beat - tired * 0.7 * beat - 0.002)
      // The crossings are forgotten at the same pace, and no more than two are kept, or three of the thread's own: so after
      // two seconds of rest it gives way whole again on the side a hand comes to, and after four on the far side as well.
      // With no hand near, a bob forgets twice as fast, and after two seconds it swings whole to both sides.
      const recent = clamp(crossings + crossed - crossings * (near > 0.001 ? 0.7 : 1.4) * beat - 0.002, 0, 2)
      const recentPasses = clamp(passes + passed - passes * 0.7 * beat - 0.002, 0, 3)

      out = p.cell.y > 0.5 ? vec4(where, rests, recent, recentPasses) : hasSettled ? vec4(0, 0, 0, 0) : moved
    }
  }

  return out
})

// ---- What moves. ----
// Work going on is a slow draught: the soft bobs swing wide on straight threads, one after another and never quite the
// same way twice, and the flames lick. A wait is a held breath: the draught stops, and every soft bob and flame leans to
// the words' side and stays there, in a wider, steady light.
const isMoving = (line: number): number => 1 - isStill(line)
// How far a bob hangs aside, in points.
const swingOf = (line: number, pace: number): number => {
  const turn = clock.at(vec2(0, 0)).g * 0.6 * pace + line * 1.9
  const sway = 18 * stirOf(line) * (0.84 * sin(turn) + 0.26 * sin(turn * 1.62 + line))

  const push = held.at(vec2(line, 0)).x + isMoving(line) * (sway + 14 * waitOf(line)) * unit()

  return softly(push, limitOf(line, push))
}

// A flame's strip is TALL units high. `h` is the height over the pole's end in the drawing's own flame, in units: nothing
// leans at the root, all of it at the tip, and the air at the strip's top stands again.
const TALL = 80
const flameAt = (line: number, pace: number, h: number): number => {
  const c = clock.at(vec2(0, 0))
  const rise = clamp((h - rootOf(line)) / (FLAME_TIP - rootOf(line)), 0, 1)
  const gust = 5 * sin(c.r * 0.55 * pace - line * 0.9) + 2 * sin(c.r * 1.5 * pace + line * 2 - h * 0.1)
  const draught = isMoving(line) * (softly(gust * stirOf(line), 9) - 9 * waitOf(line))

  return (held.at(vec2(line, 0)).x + draught * unit()) * rise * (1.5 - 0.5 * rise) * (1 - smoothstep(40, TALL, h))
}
// How much taller a flame stands than the drawing's: it licks while work goes on, and stands high through a wait.
const tallOf = (line: number, pace: number): number =>
  isMoving(line) * (0.25 * held.at(vec2(line, 0)).z + softly(0.2 * stirOf(line) * sin(clock.at(vec2(0, 0)).r * 0.9 * pace + line), 0.35) + 0.35 * waitOf(line))

// ---- The picture. ----

const view = picture(() => vec4(0, 0, 0, 0))

// A corner of a strip: across from -1 to 1, and which rung it is on.
const across = (vertex: number): number => (vertex % 2) * 2 - 1
const rungOf = (vertex: number): number => (vertex - (vertex % 2)) / 2

// All the strips in one draw. A strip is only as wide as its line is pushed aside, and one whose line hangs still is not
// drawn at all.
const RUNGS = 34
const strips = shapes(
  { count: 2 * RUNGS, instances: 2 * LINES, cover: 0.12, draw: 'strip' },
  (vertex: number, line: number) => {
    const u = unit()
    const rung = rungOf(vertex)
    const mark = MARKS.at(line)
    const isPole = line > LINES - 0.5
    const x = (mark.x / 100) * size.x
    const end = endOf(line, mark.y)
    const now = held.at(vec2(line, 0))
    const free = freeOf(line, x, end)
    let y = 0
    let looks = 0
    let aside = 0
    let core = BOB_HALF * u
    let bare = 0
    let much = 0

    if (isPole) {
      // A flame of another height looks into the drawing's one: the cup and the rim stand, the flame is drawn longer or
      // shorter, and the air above it closer or wider, up to the strip's top.
      y = end + mix(-2, TALL, rung / (RUNGS - 1)) * u
      const root = rootOf(line)
      const h = (y - end) / u
      const more = tallOf(line, mark.z) * free
      const tip = root + (FLAME_TIP - root) * (1 + more)
      const into = h < root ? h : h < tip ? root + (h - root) / (1 + more) : FLAME_TIP + ((h - tip) * (TALL - FLAME_TIP)) / (TALL - tip)
      const lean = flameAt(line, mark.z, FLAME_TIP - 1) * free

      looks = end + into * u
      aside = flameAt(line, mark.z, into) * free
      bare = (BOB_HALF + 2) * u + 1.8 * abs(lean)
      much = abs(lean) + abs(more) * 10
    } else {
      const top = pivotOf(line)
      const foot = bowsFrom(line, end)
      const spot = clamp(held.at(vec2(line, 1)).x, foot + 1, max(foot + 2, top - 1))
      const swing = swingOf(line, mark.z) * free
      const low = max(end - 125 * u, 0)

      if (rung < 21.5) y = mix(top, end + 8 * u, rung / 21)
      else y = mix(end - 40 * u, low, (rung - 22) / (RUNGS - 23))
      // It swings straight from its top and carries its bob, and the faint line below follows it loosely; plucked, it is
      // pulled aside at one height and held at its top and its bob.
      const hung = ((top - max(y, end)) / max(top - end, 1)) * smoothstep(low, end - 40 * u, y)
      const plucked = now.z * smoothstep(foot, spot, y) * smoothstep(top, spot, y)
      const isBob = smoothstep(end + 30 * u, end + 8 * u, y)

      const all = swing * hung + plucked
      aside = softly(all, 1.1 * limitOf(line, all))
      looks = y
      core = mix(4.5, BOB_HALF, isBob) * u
      bare = mix(6.5, BOB_HALF + 1, isBob) * u + 1.8 * abs(aside)
      much = abs(swing) + abs(now.z)
    }
    const right = min(half(line, 1), bare)
    const left = min(half(line, -1), bare)
    const at = across(vertex) > 0 ? right : -left

    if (free < 0.004 || much < 0.04) return { hide: true }
    return {
      at: vec2((vec2(x + at, y) / size) * 2 - 1),
      a: vec4(at, aside, core, 0),
      b: vec4(x, looks, right, left),
    }
  },
  (spot: Spot) => {
    const q = spot.a.x
    const s = spot.a.y
    const core = spot.a.z
    const e = q - s
    // The middle of a strip moves as one piece, unbent; what lies between it and the strip's sides is drawn wider or
    // closer, so the sides stay put and nothing shows twice.
    let from = e

    if (e > core) from = core + ((e - core) * (spot.b.z - core)) / max(spot.b.z - s - core, 0.5)
    else if (e < -core) from = -core + ((e + core) * (spot.b.w - core)) / max(spot.b.w + s - core, 0.5)
    if (q > spot.b.z || q < -spot.b.w) from = q
    // What is moved is read from inside the window alone, so nothing dark comes in over its edges.
    const moved = scene.sample(vec2(clamp((spot.b.x + from) / size.x, 0.001, 0.999), clamp(spot.b.y / size.y, 0.004, 0.996))).rgb
    const stands = scene.sample(spot.uv).rgb
    // The least cover that turns the one into the other, so what does not move is not covered.
    const up = vec3((moved - stands) / max(1 - stands, 0.004))
    const down = vec3((stands - moved) / max(stands, 0.004))
    const cover = clamp(max(max(up.r, max(up.g, up.b)), max(down.r, max(down.g, down.b))), 0, 1)

    return vec4(vec3(max(moved - stands * (1 - cover), 0)), cover)
  },
)

// A little more of the drawing's own glow, soft and wide, carried by the bob it belongs to: it breathes while work goes
// on, stands steady through a wait, and flares where a hand is near.
const GLOW_COVER = 0.16
const glows = shapes(
  { count: 4, instances: 2 * LINES, cover: GLOW_COVER, draw: 'strip' },
  (vertex: number, line: number) => {
    const u = unit()
    const isPole = line > LINES - 0.5
    const mark = MARKS.at(line)
    const x = (mark.x / 100) * size.x
    const end = endOf(line, mark.y)
    const free = freeOf(line, x, end)
    const now = held.at(vec2(line, 0))
    const c = clock.at(vec2(0, 0))
    // Through a wait it draws together along the lit part of its line, over a bob and under a torch. Beside a figure it
    // keeps faint, until it stands clear of the figure there.
    const along = c.a * (isPole ? -1 : 1) * mix(80, isPole || told.context < HANGS_OVER - 0.004 ? 135 : 225, isByFigure(line))
    const most = mix(mostOf(line), 1, smoothstep(0.7, 1, c.a))
    const carried = isPole ? 0 : swingOf(line, mark.z) * free * (1 - (along * u) / max(size.y - end, along * u + 1))
    const at = vec2(x + carried, end + ((isPole ? 24 : -15) + along) * u)
    const corner = vec2(across(vertex), rungOf(vertex) * 2 - 1)
    // As wide as all twelve together may be under the cover named above, in a window of any shape.
    const reach = min(80 * u, 0.98 * sqrt((GLOW_COVER * size.x * size.y) / (8 * LINES)))
    const breath = 0.5 - 0.5 * cos((isPole ? c.r * 0.75 : c.g * 0.6) * mark.z + line * 2.3)
    const own = softly(stirOf(line) * (0.03 + 0.17 * breath) + 0.24 * waitOf(line) + (isPole ? 0.09 * now.z : 0.06 * min(1, abs(now.x) / (10 * u))), 0.31)
    // Drawn long, a glow reaches 230 units past its end, so it goes out where labels stand that near.
    const room = isPole ? end - (isAtFoot(line) > 0.5 ? footBand() : line > 9.5 && isAtOwn() > 0.5 ? FOOT_Y + 12 : -400 * u) : isAtTop(line) > 0.5 ? topBand() - end : 400 * u
    const more = min(own, most) * free * mix(1, smoothstep(110 * u, 210 * u, room), c.a)

    if (more < 0.002) return { hide: true }
    return {
      at: vec2(((at + corner * vec2(mix(1, 0.6, c.a), mix(1, 1.48, c.a)) * reach) / size) * 2 - 1),
      a: vec4(corner, more, 0),
      b: seen.at(vec2(isPole ? 2 : 1, 0)),
    }
  },
  (spot: Spot) => {
    const near = max(0, 1 - length(spot.a.xy))
    const alpha = near * near * spot.a.z * mix(1, 0.85, seen.at(vec2(0, 0)).r)

    return vec4(spot.b.rgb * alpha, alpha)
  },
)

export default shader({ fps: 30, passes: [seen, clock, held, view, strips, glows] })
