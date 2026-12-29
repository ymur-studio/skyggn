// blek: two inks in still water. Blek is an old word for ink. The context's ink is let in along the top left, the
// week's along the top right, and both sink on one scale: how far down the water is inked is the level, and the clear
// water under it is what is left. In the ink lie soft lines, one for each tenth, curled by eddies as in marbled paper.
// An eddy turns the water and takes none away, so the share that is inked stays the level whatever the curls do.
//
// Nothing with an edge stands behind the words. The washes have none, and run across the window. The lines and the
// stroke along the ink's lower edge, its front, are drawn beside the words alone: how far in the words reach depends on
// the window's width, so they are drawn once for each class of width, and a width rule shows the one that fits. The
// front's soft glow, which says the level where the lines have ended, thins out before the words in the same classes. A
// window under 1600 has no room for lines, and so no glow either: there the washes' soft lower edge says the level
// roughly and the label says it exactly.
//
// It writes no labels of its own: they stand at the foot, under the inks but at the very highest levels.
import { heat, heated, clamp, n, op, isLight, compactAt } from './kit'
import type { Data, Detail, Mark, Marks, Options, Palette, SceneMeta } from './kit'

const tokens = {
  states: { running: '#86aee8', quiet: '#dd8b5c', failed: '#e2625c', done: '#8fb39a', ended: '#8a8d98' },
  families: { opus: '#a596d2', sonnet: '#86aee8', haiku: '#8fb39a', fable: '#8fa0e0', other: '#8a8d98' },
  parts: { system: '#6f8fc8', tools: '#86aee8', memory: '#a596d2', skills: '#8fb39a', mcp: '#8a8d98', agents: '#a9adc4', messages: '#86aee8', context: '#86aee8' },
}
const tokensLight = {
  states: { running: '#2f4f8f', quiet: '#a4512b', failed: '#ac3030', done: '#3d6a4a', ended: '#686a72' },
  families: { opus: '#5d4f8a', sonnet: '#2f4f8f', haiku: '#3d6a4a', fable: '#3b4a9c', other: '#686a72' },
  parts: { system: '#3f5f9c', tools: '#2f4f8f', memory: '#5d4f8a', skills: '#3d6a4a', mcp: '#686a72', agents: '#5a6080', messages: '#2f4f8f', context: '#2f4f8f' },
}

// What the foot has room for.
const DETAILS: readonly Detail[] = ['reset', 'five']

export const meta: SceneMeta<'blek'> = {
  key: 'blek',
  name: 'Blek · two inks in still water',
  details: DETAILS,
  ownPlace: 'foot',
  palette: {
    dark: { ground: '#0a0d14', deep: '#151b28', ink: '#e6e8ee', cool: '#86aee8', warm: '#dd8b5c', near: '#e8795a', alarm: '#e2625c', workflow: '#a596d2', ...tokens },
    light: { ground: '#f4f0e7', deep: '#e6dfd1', ink: '#191a20', cool: '#2c4a7c', warm: '#98502a', near: '#a6402a', alarm: '#ac3030', workflow: '#5d4f8a', ...tokensLight },
  },
}

// The marks, about (0, 0) in label units: a drop's rings seen from above for the context, a sinking plume for the week.
const CONTEXT_MARK: Mark = [{ d: 'M-7.8 0A7.8 7.8 0 1 0 7.8 0A7.8 7.8 0 1 0 -7.8 0Z', stroke: 1.9 }, 'M-3 0A3 3 0 1 0 3 0A3 3 0 1 0 -3 0Z']
const WEEK_MARK: Mark = { d: 'M0 -8.5V2M-6.6 -1.2C-7.6 4.2 -2.4 5.6 0 2C2.4 5.6 7.6 4.2 6.6 -1.2', stroke: 2.1 }
export const marks: Marks = { context: CONTEXT_MARK, week: WEEK_MARK }

/**
 * The shares, 0 to 1, this picture draws its two levels at: how far down the context's ink has sunk, against the line
 * where the conversation compacts, and how far the week's has, against the whole week. A level not told is left out.
 * `draw` reads them here and works out none of its own.
 */
export function levels(data: Data): { context?: number; week?: number } {
  const context = typeof data.context === 'number' && Number.isFinite(data.context) ? clamp(data.context / compactAt(data), 0, 1) : undefined
  const week = data.windows.find(one => one.kind === 'seven_day' && Number.isFinite(one.used))

  return { ...(context === undefined ? {} : { context }), ...(week ? { week: clamp(week.used) / 100 } : {}) }
}

// Color by luminance, in linear light: the room under the words is a luminance.
type Rgb = [number, number, number]
const each = (rgb: Rgb, f: (value: number) => number): Rgb => [f(rgb[0]), f(rgb[1]), f(rgb[2])]
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const gam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
const channel = (hex: string, i: number) => lin(parseInt(hex.slice(i, i + 2), 16) / 255)
const rgbOf = (hex: string): Rgb => [channel(hex, 1), channel(hex, 3), channel(hex, 5)]
const hexOf = (rgb: Rgb) => '#' + rgb.map(c => Math.round(clamp(gam(clamp(c, 0, 1)) * 255, 0, 255)).toString(16).padStart(2, '0')).join('')
const lumOf = (rgb: Rgb) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
const mixLin = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
/** A hue at the luminance wanted: its own proportions, eased toward the ground when it is asked to be paler than it is. */
function tone(ground: string, hue: string, want: number): string {
  const g = rgbOf(ground), h = rgbOf(hue)
  const lg = lumOf(g), lh = lumOf(h)
  if (Math.abs(lh - lg) < 1e-4) return hue
  const t = clamp((want - lg) / (lh - lg), 0, 1)

  return hexOf(mixLin(each(h, c => Math.min(1, (c * want) / lh)), mixLin(g, h, t), lg > 0.3 ? 0.7 : 0.4))
}

// The sheet of water: 1600 by 800, stretched to the window.
const W = 1600
const H = 800
/** How far down the ink stands, as a share of the height: a stain at nothing, and at the whole the labels' figures still fit under it. */
const DEEP = (share: number) => 0.04 + 0.79 * clamp(share, 0, 1)
const smooth = (t: number) => { const at = clamp(t, 0, 1); return at * at * (3 - 2 * at) }

// The eddies: where, how wide, and how far the water at the middle is turned (radians). They keep their places in every
// drawing, so a level that moves by one moves the ink by a hair and never makes a new picture. The right half is no
// mirror of the left, so the two margins fold differently.
type Eddy = readonly [x: number, y: number, wide: number, turn: number]
const EDDIES: readonly Eddy[] = [
  [150, 95, 62, 1.9], [335, 60, 70, -1.7], [505, 130, 72, 1.3], [1085, 138, 72, -1.6], [1262, 98, 70, 1.5], [1448, 73, 64, -1.7],
  [55, 215, 64, -2.1], [235, 225, 74, 2.3], [415, 255, 76, -1.9], [600, 280, 74, 1.2], [1010, 254, 74, -1.4], [1190, 276, 76, 2.3], [1370, 203, 74, -2.0], [1545, 261, 64, 1.8],
  [140, 350, 72, -2.4], [325, 375, 76, 2.1], [510, 410, 74, -1.4], [1095, 423, 74, 1.2], [1280, 342, 76, -1.9], [1465, 383, 72, 2.6],
  [50, 480, 64, 2.0], [225, 500, 76, -2.3], [410, 525, 74, 1.9], [600, 540, 72, -1.2], [1005, 512, 72, 1.4], [1185, 556, 74, -2.2], [1375, 527, 76, 2.0], [1550, 447, 64, -2.3],
  [135, 625, 72, 2.2], [320, 650, 74, -2.0], [505, 670, 70, 1.4], [1095, 641, 70, -1.6], [1280, 683, 74, 1.8], [1470, 588, 72, -2.4],
  [55, 745, 60, -1.7], [230, 755, 66, 1.8], [1370, 718, 66, -1.5], [1545, 768, 60, 1.9],
]
/** An eddy as it turns over a front: its middle, 0.86 of its width squared, and the angle at its middle. */
type Turn = readonly [x: number, y: number, wide: number, angle: number]
/**
 * The eddies that turn the ink over a front, each by how far its own middle lies above it: none within 90 units, in full
 * from 200 on. So the front stays nearly level and reads as a height. The angle hangs on the eddy and never on the point
 * that is turned, so every turn keeps areas as they are and no two lines cross. The water is calmer near the top, so a
 * low level is a quiet stain, and again at the foot.
 */
function turnsOver(front: number): Turn[] {
  const turns: Turn[] = []
  for (const [x, y, wide, turn] of EDDIES) {
    const angle = smooth((front - y - 90) / 110) * (0.45 + 1.05 * clamp((y - 60) / 280, 0, 1) - 0.75 * clamp((y - 560) / 160, 0, 1)) * turn
    if (angle !== 0) turns.push([x, y, 0.86 * wide * wide, angle])
  }

  return turns
}
type Spot = [number, number]
// The water's way: two slow leans and then each eddy in turn. Every step keeps areas as they are.
function carried(x0: number, y0: number, turns: readonly Turn[]): Spot {
  let y = y0 + 15 * Math.sin(x0 / 118 + 0.6) + 9 * Math.sin(x0 / 57 + 2.1)
  let x = x0 + 16 * Math.sin(y / 83 + 1.2)
  for (const [ex, ey, wide, most] of turns) {
    const dx = x - ex, dy = y - ey
    const near = (dx * dx + dy * dy) / wide
    if (near > 7) continue
    const angle = most * Math.exp(-near)
    const c = Math.cos(angle), s = Math.sin(angle)
    x = ex + dx * c - dy * s
    y = ey + dx * s + dy * c
  }

  return [x, y]
}
/** A spot of a line, with how far across the still water it was before the water carried it. */
type Step = readonly [at: number, spot: Spot]
/** A level line of the ink at a depth, carried by the water, from one place across to another: spots close where it curls, far where it runs straight. */
function lineAt(depth: number, from: number, to: number, turns: readonly Turn[], apart = 34): Step[] {
  const out: Step[] = []
  const add = (a: number, pa: Spot, b: number, pb: Spot, deep: number) => {
    if (deep < 6 && Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) > apart) {
      const middle = (a + b) / 2
      const pm = carried(middle, depth, turns)
      add(a, pa, middle, pm, deep + 1)
      add(middle, pm, b, pb, deep + 1)
      return
    }
    out.push([b, pb])
  }
  const way = to > from ? 1 : -1
  let last = from
  let spot = carried(from, depth, turns)
  out.push([from, spot])
  for (let gone = apart; gone <= Math.abs(to - from) + 1; gone += apart) {
    const x = from + way * gone
    const next = carried(x, depth, turns)
    add(last, spot, x, next, 0)
    last = x
    spot = next
  }

  return out
}
const whole = (value: number) => String(Math.round(value) + 0)
// A smooth path through a line's spots: a curve from middle to middle, each spot the pull between.
function pathOf(steps: readonly Step[]): string {
  const [first] = steps
  if (!first) return ''
  // Written as steps from the point before, in whole units, which halves the length; what a step rounds off is made
  // good by the next.
  let [x, y] = [Math.round(first[1][0]), Math.round(first[1][1])]
  let d = `M${x} ${y}q`
  for (let i = 1; i < steps.length - 1; i++) {
    const a = steps[i]?.[1], b = steps[i + 1]?.[1]
    if (!a || !b) continue
    const mx = Math.round((a[0] + b[0]) / 2), my = Math.round((a[1] + b[1]) / 2)
    d += [a[0] - x, a[1] - y, mx - x, my - y].map((step, k) => { const word = whole(step); return (k === 0 && i === 1) || word.startsWith('-') ? word : ` ${word}` }).join('')
    x = mx
    y = my
  }

  return d
}

type Side = 'left' | 'right'
// The classes of a window's width, in CSS pixels: `wide` from 2200 and `mid` from 1600. The lines are gone by the nearest
// the words come to each side in a window of a class, with a panel open or none, and the glow is all but gone there. The
// drawing cannot know whether a panel is open. Under 1600 there would be room for one short dash at each side, which
// reads as a stray mark and not as ink, so nothing of these is shown there. A window can be a part of a pixel wide,
// so each rule that hides a class under a width reaches to just under it.
const RULES =
  '@media (max-width: 2199.98px){.sk-blek-wide{display:none}}' +
  '@media (max-width: 1599.98px){.sk-blek-mid{display:none}}@media (min-width: 2200px){.sk-blek-mid{display:none}}'
/** A paint that ends beside the words: the class it shows in, and the shares of the width from its ink's side it is full to and gone by. */
type Fade = readonly [name: string, full: number, gone: number]
const LINES: readonly Fade[] = [['wide', 0.1, 0.2], ['mid', 0.04, 0.095]]
const GLOWS: Record<Side, readonly Fade[]> = {
  left: [['wide', 0.13, 0.22], ['mid', 0.04, 0.102]],
  right: [['wide', 0.16, 0.26], ['mid', 0.08, 0.16]],
}
// The share of the paint left at each quarter of its way from full to gone, so that it starts and ends softly.
const EASE = [1, 0.84, 0.5, 0.16, 0] as const
// How the washes thin across the window, to nothing well past its middle.
const WASHED: readonly (readonly [number, number])[] = [[0, 1], [0.2, 1], [0.3, 0.7], [0.38, 0.4], [0.5, 0.2], [0.62, 0.06], [0.72, 0]]
const thousandth = (value: number) => String(Math.round(value * 1000) / 1000)

export function draw(data: Data, options: Options): string {
  const p: Palette = options.palette
  const light = isLight(p)
  const shares = levels(data)
  let defs = ''
  let body = ''

  const inked = (side: Side, share: number, hue: string, hot: string) => {
    const id = `sk-blek-${side}`
    const front = DEEP(share) * H
    const turns = turnsOver(front)
    // A place so many units in from the ink's own side; each line starts a little outside the window.
    const inward = (units: number) => (side === 'left' ? units : W - units)
    const wash = light ? tone(p.ground, hue, 0.6) : tone(p.ground, hue, 0.034)
    const line = light ? tone(p.ground, hue, 0.23) : tone(p.ground, hue, 0.15)
    const rim = light ? tone(p.ground, hot, 0.13) : tone(p.ground, hot, 0.22)
    const paint = (name: string, color: string, stops: readonly (readonly [number, number])[], lean = 0) => {
      defs += `<linearGradient id="${id}-${name}" gradientUnits="userSpaceOnUse" x1="${inward(0)}" y1="0" x2="${inward(W)}" y2="${lean}">` +
        stops.map(([at, strength]) => `<stop offset="${thousandth(at)}" stop-color="${color}" stop-opacity="${op(strength)}"/>`).join('') + '</linearGradient>'
    }
    const ended = ([, full, gone]: Fade) => EASE.map((strength, i) => [full + ((gone - full) * i) / (EASE.length - 1), strength] as const)
    // A line's path to where a paint is gone and a little past it.
    const upTo = (steps: readonly Step[], gone: number) => {
      const end = gone * W + 40
      return pathOf(steps.filter(([at]) => (side === 'left' ? at : W - at) <= end))
    }

    // The wash: the same ink laid four times, each a little less far down, so it ends with no edge. Each runs from its
    // own side to nearly three quarters of the way across, where next to nothing of it is left, and thins along a line
    // of its own lean, so the steps of so slow a fade never fall on one another and show as bars.
    let washes = ''
    for (const [index, [up, strength, lean]] of ([[0, 0.26, 150], [24, 0.3, -190], [58, 0.3, 420], [120, 0.3, -430]] as const).entries()) {
      const depth = front - up
      if (depth <= 0) continue
      paint(`wash-${index}`, wash, WASHED, lean)
      washes += `<path d="${pathOf(lineAt(depth, inward(-60), inward(1160), turns, 48))}L${inward(1160)} -60L${inward(-60)} -60Z" fill="url(#${id}-wash-${index})" fill-opacity="${op(strength)}"/>`
    }

    // The front, which is the reading: a broad glow, laid with the washes and as soft as they are, and a thin core.
    const edge = lineAt(front - 5, inward(-60), inward(470), turns)
    for (const [index, fade] of GLOWS[side].entries()) {
      paint(`glow-${index}`, line, ended(fade))
      washes += `<path class="sk-blek-glow sk-blek-${fade[0]}" d="${upTo(edge, fade[2])}" fill="none" stroke="url(#${id}-glow-${index})" stroke-width="26" stroke-opacity="${op((light ? 0.24 : 0.3) * (0.5 + 0.5 * share))}"/>`
    }
    body += `<g filter="url(#sk-blek-wash)">${washes}</g>`

    // The lines: one for each tenth passed, the older the fainter and the thinner.
    const older: { steps: Step[]; width: number; strength: number }[] = []
    const tenths = Math.floor(share * 10 - 0.25)
    for (let k = 1; k <= tenths; k++) {
      const age = (share * 10 - k) / 10
      older.push({ steps: lineAt(DEEP(k / 10) * H, inward(-60), inward(470), turns), width: 7 - 3.9 * age, strength: 0.62 * Math.exp(-1.7 * age) })
    }
    for (const [index, fade] of LINES.entries()) {
      if (older.length) paint(`line-${index}`, line, ended(fade))
      paint(`rim-${index}`, rim, ended(fade))
      const drawn = older.map(({ steps, width, strength }) => `<path d="${upTo(steps, fade[2])}" stroke="url(#${id}-line-${index})" stroke-width="${n(width)}" stroke-opacity="${op(strength)}"/>`).join('')
      const core = `<path id="${id}-front-${index}" d="${upTo(edge, fade[2])}" stroke="url(#${id}-rim-${index})" stroke-width="8" stroke-opacity="${op(0.38 + 0.36 * share)}"/>`
      body += `<g class="sk-blek-lines sk-blek-${fade[0]}" filter="url(#sk-blek-line)" fill="none" stroke-linejoin="round">${drawn}${core}</g>`
    }
  }

  // The context's ink keeps its own hue at every level, so it is never taken for the week's: how near it is to its
  // limit is told by its depth and, in a window 1600 pixels wide or more, by how strong its front stands. There the
  // week's front takes the heat of its limit. In a narrower window no front is drawn, and the label's color alone tells
  // that heat.
  if (shares.context !== undefined) inked('left', shares.context, p.cool, p.cool)
  if (shares.week !== undefined) inked('right', shares.week, p.warm, heated(p, p.warm, heat(shares.week * 100)))

  const soft = (name: string, by: number) => `<filter id="sk-blek-${name}" filterUnits="userSpaceOnUse" x="-60" y="-60" width="${W + 120}" height="${H + 120}" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${by}"/></filter>`
  defs += soft('wash', 11) + soft('line', 3.2)

  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><style>${RULES}</style><defs>${defs}</defs>` +
    `<rect width="100%" height="100%" fill="${p.ground}"/>` +
    `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${body}</svg></svg>`
}
