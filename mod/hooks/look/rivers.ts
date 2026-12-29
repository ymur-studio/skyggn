// rivers: Hvergelmir, the well, and the rivers that run from it through the keeping dark, seen from above. Two
// rivers part at the well on the left edge and cross the whole window. The cold river (the context) runs the whole
// way at every level and fills its banks as the session fills; near compaction it rimes white at the banks, and at
// compaction it is frozen and kept in a shorter shape. The amber river (the week) also runs the whole way at every
// level, full in its bed when the week is new, and runs dry as the week is spent: it narrows inside a dry stained
// bed and, near the end, breaks into a chain of shrinking pools; when the week turns it fills again from the well.
// The cold one fills, the amber one runs dry.
import { heat, heated, clamp, n, op, isLight, compactAt, percentWord, esc, knobsOf, FIXED_KNOBS } from './kit'
import type { Data, Marks, Options, Palette, SceneMeta, UsageWindow } from './kit'

// The most a copy is turned to follow its river, in degrees: past it a line of small text reads as falling.
const TILT = 22
// In the mid way the left copies stand nearer the well, where both rivers run steeply (about 35 degrees in a window
// of that shape), and a copy held to 22 there stands off its river at one end; a short label at 30 still reads.
const TILT_NEAR_WELL = 30

const partsOf = (system: string, tools: string, memory: string, skills: string, mcp: string, agents: string, cool: string): Palette['parts'] => ({ system, tools, memory, skills, mcp, agents, messages: cool, context: cool })

export const meta: SceneMeta<'rivers'> = {
  key: 'rivers',
  name: 'Hvergelmir · the rivers from the well',
  palette: {
    dark: {
      ground: '#0a0a0c', deep: '#193746', ink: '#e8e3dc', cool: '#6aaccc', warm: '#b9884e', near: '#c67f56', alarm: '#cc6252',
      states: { running: '#6aaccc', quiet: '#b9884e', failed: '#cc6252', done: '#8aaa90', ended: '#7a7570' },
      families: { opus: '#a39bac', sonnet: '#6aaccc', haiku: '#8aaa90', fable: '#7fa6c0', other: '#7a7570' }, workflow: '#857aa0',
      parts: partsOf('#7fa6c0', '#5a97b8', '#a39bac', '#8aaa90', '#7a7570', '#857aa0', '#6aaccc'),
    },
    light: {
      ground: '#f4efe6', deep: '#e0d8cc', ink: '#2a272e', cool: '#285a74', warm: '#b9884e', near: '#a9653f', alarm: '#cc6252',
      states: { running: '#285a74', quiet: '#b9884e', failed: '#cc6252', done: '#55705b', ended: '#5f5952' },
      families: { opus: '#665f70', sonnet: '#285a74', haiku: '#55705b', fable: '#3a7898', other: '#5f5952' }, workflow: '#665f70',
      parts: partsOf('#3a7898', '#285a74', '#665f70', '#55705b', '#5f5952', '#4a4452', '#285a74'),
    },
  },
  // What the own labels can carry beside their rivers: the reset on the week's line, and the five-hour window as a
  // small line under the week's, on the amber river's side, away from both rivers. The context's copy stands just
  // above its river with the title strip above it, so nothing more fits there. The five-hour line hangs under the
  // week's first copy, so with no week told it is not drawn.
  details: ['reset', 'five'],
  underWeek: ['five'],
}

// The marks, for the shared labels (the form of ./place: a 20-unit square centered on the origin, y down), the same
// shapes the own labels draw: two waves for the cold river, stroked; a drop for the amber one, filled; and for the
// five-hour window the drop again, outlined, a smaller allowance from the same river.
const WAVES_MARK = 'M-8 -2.4 q2 -2.8 4 0 t4 0 t4 0 t4 0 M-8 3.4 q2 -2.8 4 0 t4 0 t4 0 t4 0'
const DROP_MARK = 'M0 -8.24 C1.62 -4.46 5.54 -1.22 5.54 2.7 A5.54 5.54 0 0 1 -5.54 2.7 C-5.54 -1.22 -1.62 -4.46 0 -8.24 Z'
export const marks: Marks = {
  context: { d: WAVES_MARK, stroke: 1.7 },
  week: DROP_MARK,
  five: { d: DROP_MARK, stroke: 1.6 },
}

/** A color as its red, green and blue, 0 to 255 each. */
type Rgb = [number, number, number]
/** A river's course, or an offset from it: a share of the width (0 to 1) to a place in the 1000-unit field. */
type Course = (t: number) => number
/** A point of the field. */
type Point = [number, number]

// Color by luminance: a color laid over the ground until the mix reaches a luminance (brighter on night, darker on
// paper), so what lies behind the words is held to a ceiling whatever hue a person chooses.
const rgb = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const hex = (c: readonly number[]) => `#${c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`
const lin = (c: number) => {
  const s = c / 255

  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
const lum = (c: Rgb) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const mixHex = (a: string, b: string, t: number) => hex(mix(rgb(a), rgb(b), clamp(t, 0, 1)))
function toward(color: string, ground: string, target: number): string {
  const c = rgb(color)
  const g = rgb(ground)
  const lg = lum(g)
  const lc = lum(c)
  if ((lc - lg) * (target - lg) <= 0) return hex(g)
  let lo = 0
  let hi = 1
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2
    if (Math.abs(lum(mix(g, c, mid)) - lg) < Math.abs(target - lg)) lo = mid
    else hi = mid
  }

  return hex(mix(g, c, lo))
}

// On the night half a color is pushed a little away from its own gray before it is laid down, so that a muted hue
// held to a low luminance stays a deep color (deep frost, ember) and does not sink into a gray or olive murk.
const deepen = (color: string, k: number) => {
  const c = rgb(color)
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

  return hex(c.map(v => y + (v - y) * k))
}

const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)

  return t * t * (3 - 2 * t)
}
const TAU = Math.PI * 2
// A meander: a sine sharpened toward a triangle, so the river runs steeply between short bends and never lies
// level for long behind a paragraph.
const bend = (th: number) => Math.sin(th) - 0.12 * Math.sin(3 * th)
// The two courses, in a 1000 by 1000 field stretched to the window. Both rise at the well (the left edge, halfway).
// The cold river runs steepest, falling, at the middle of the window, its bends near a third and two thirds; the
// amber river runs steepest, rising, a little left of the middle, so the two do not lie as parallel bands.
const coldY: Course = t => {
  const y = 300 + 92 * bend(3 * Math.PI * t - 1.5 * Math.PI)

  return 500 + (y - 500) * smooth(-0.02, 0.16, t)
}
const amberY: Course = t => {
  const y = 712 + 82 * bend(2.5 * Math.PI * t - 0.125 * Math.PI)

  return 500 + (y - 500) * smooth(-0.02, 0.16, t)
}
const taper: Course = t => 0.5 + 0.5 * smooth(-0.02, 0.3, t)
// Two of the frozen rivers, rising at the same well: one to the top, one to the foot. Still, pale, no current.
const rise = (to: number, amp: number, f: number, ph: number): Course => t => {
  const y = to + amp * Math.sin(TAU * f * t + ph)

  return 500 + (y - 500) * smooth(-0.02, 0.26, t)
}
const FROZEN: [Course, number][] = [[rise(92, 34, 0.9, 2.4), 1.25], [rise(935, 28, 0.8, 0.7), 1.1]]
const span = (steps: number) => Array.from({ length: steps + 1 }, (_, i) => -0.03 + (1.06 * i) / steps)
const ts = span(84)
const fine = span(168)
const pts = (list: Point[]) => list.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')
// A river's body between two offsets from its course (offsets in field units, by t).
const band = (course: Course, half: Course, at: number[] = ts) => pts([...at.map((t): Point => [t * 1000, course(t) - half(t)]), ...[...at].reverse().map((t): Point => [t * 1000, course(t) + half(t)])])
// The window's shapes (width to height) that part the three ways the labels stand (see the labels): past SHAPE the
// wide way, between TALL and SHAPE the mid way (a window of 1.77 to 1, a laptop 1.6, a mid-width window 1.54), below
// TALL the tall way.
const SHAPE = 1.95
const TALL = 1.57
const line = (course: Course, off: Course) => pts(ts.map((t): Point => [t * 1000, course(t) + off(t)]))

/**
 * The shares, 0 to 1, this picture draws its two levels at: how full the cold river runs, against the line where the
 * conversation compacts, and how far the amber one has run dry, against the whole week. A level not told is left out.
 * `draw` reads them here and works out none of its own.
 */
export function levels(data: Data): { context?: number; week?: number } {
  const context = typeof data.context === 'number' && Number.isFinite(data.context) ? clamp(data.context / compactAt(data), 0, 1) : undefined
  const week = data.windows.find(w => w.kind === 'seven_day' && Number.isFinite(w.used))

  return { ...(context === undefined ? {} : { context }), ...(week ? { week: clamp(week.used) / 100 } : {}) }
}

/** A label's mark: its path, its width in label units, and whether it is filled (else stroked). */
type MarkSpec = [path: string, width: number, filled: boolean]
/** A line under a label's own line. */
type Under = { down: number; size: number; mark: MarkSpec; color: string; words: string }
/** A label's lines as one stack, with how far it reaches above and below its own line, and how it is drawn. */
type Stack = { w: number; top: number; bottom: number; draw: (from: number, spin?: string) => string }
type Side = 'left' | 'right'
/**
 * A turned way of standing: its name, the shape its turns and shares are worked out for, the most it turns a copy,
 * the left copy's stretch and where its middle stands, and the further copies, each [side, lo, hi, middle].
 */
type Way = { name: 'wide' | 'mid'; shape: number; tilt: number; left: [number, number]; first: number; more: [Side, number, number, number][] }
/** A copy set on its river's bank: the share it is drawn at, where it ends, and its drawing. */
type Slot = { k: number; end: number; html: string }

export function draw(data: Data, options: Options): string {
  const knobs = knobsOf(options)
  const p = options.palette
  const light = isLight(p)
  const I = clamp(FIXED_KNOBS.intensity, 0.4, 1.6)
  const W = clamp(FIXED_KNOBS.width, 0.5, 1.5)
  const S = clamp(FIXED_KNOBS.size, 0.6, 1.6)
  const g = p.ground
  const lg = lum(rgb(g))
  // How far from the ground a part may go: its share of the room, turned by intensity, held under the words' ceiling.
  const ROOM = light ? 0.43 : 0.064
  // Intensity turns every share, but its low end keeps a floor, so a whisper is still a river that can be read.
  const gain = light ? 0.6 + 0.4 * I : 0.45 + 0.55 * I
  const own = (c: string) => (light ? c : deepen(c, 1.3))
  const at = (color: string, share: number) => toward(own(color), g, lg + (ROOM - lg) * clamp(share * gain, 0, 1))

  // The week is the seven-day window alone, and only with a figure: a five-hour window or a spend limit is never it.
  const week = data.windows.find(w => w.kind === 'seven_day' && Number.isFinite(w.used))
  // The context, when told as a figure; else the cold river's bed lies dry and nothing is said of it.
  const ctx = typeof data.context === 'number' && Number.isFinite(data.context) ? data.context : undefined
  const shares = levels(data)
  const full = shares.context ?? 0
  // The rime: from 75% of the context on, plainly there by 85%.
  const rime = ctx === undefined ? 0 : smooth(72, 86, ctx)
  const used = shares.week ?? 0
  const warm = week ? heated(p, p.warm, heat(week.used)) : p.warm
  // How dry the week runs: the water narrows with what is spent, and from about 60% it pinches into pools.
  const left = 1 - used
  const pool = smooth(0.55, 1, used)
  const hot = smooth(0.45, 0.95, used)

  // The cold river: its banks fixed, its water from a thread to the banks.
  const bank = 58 * S
  const bankAt: Course = t => bank * taper(t)
  const fill = 0.1 + 0.9 * full
  const waterAt: Course = t => bankAt(t) * fill
  // The amber river: its bed fixed, its water full when the week is new and running dry as it is spent; seven pools
  // when it is nearly gone, one for each night of the week.
  const abed = 30 * S
  const abedAt: Course = t => abed * taper(t)
  const beads: Course = t => smooth(0.3, 0.9, 0.5 + 0.5 * Math.cos(TAU * 7 * t + 0.6))
  const awaterAt: Course = t => abedAt(t) * (0.1 + 0.9 * left) * (1 + 0.6 * pool) * (1 - pool * beads(t))

  const defs: string[] = []
  const body: string[] = []
  // The width: the field is whole at the window's edges and thins toward the middle.
  const edge = 0.12 + 0.3 * (W - 0.5)
  const middle = clamp((W - 0.5) / 0.75, 0, 1)
  defs.push(`<linearGradient id="sk-reach" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff"/><stop offset="${n(edge)}" stop-color="#fff"/><stop offset="0.5" stop-color="#fff" stop-opacity="${n(middle)}"/><stop offset="${n(1 - edge)}" stop-color="#fff"/><stop offset="1" stop-color="#fff"/></linearGradient><mask id="sk-mask" maskUnits="userSpaceOnUse" x="-50" y="-50" width="1100" height="1100"><rect x="-50" y="-50" width="1100" height="1100" fill="url(#sk-reach)"/></mask>`)
  // Where the shared labels stand (./place), the picture yields: a soft dip in the whole field under each copy that
  // something of the picture runs under. The frozen ribbons cross the foot copies past the block and at the right
  // corner, and at the top the upper ribbon and, by the right corner, the cold river's high bank cross the copies in
  // the left gap and at the right corner. The copies at the left corner have bare ground under them and get none. The
  // field is the window stretched, so a share of the window is a share of the field; a copy's height follows the
  // window's height in label units (0.084% each), grown at half the rate of size, as ./place lays it.
  const yields: [number, number, number, number][] = []
  if (knobs.place === 'foot' || knobs.place === 'top' || knobs.place === 'split') {
    const checked = knobs.details
    const unit = 0.84 * (1 + 0.5 * (S - 1))
    const lines = (checked.includes('breakdown') ? 3 : 0) + (checked.includes('tokens') ? 1 : 0) + (checked.includes('compact') ? 1 : 0)
    // The top copies' box starts 6% down and keeps its top; it holds 24 units for the five-hour row, then the pair
    // (73.6 units), or at split the context alone (28), with its lines under it.
    const topReach = knobs.place === 'top' ? Math.max(73.6, 70.6 + 17 * lines) : Math.max(28, 25 + 17 * lines)
    const topSpots = ([[155, 206], [895, 985]] as const).map(([a, b]): [number, number, number, number] => [a, b, 60, 60 + (24 + topReach) * unit])
    // The foot copies' frame (97.6 units, the five-hour row included) has its middle at 91.6% down.
    const footSpots = ([[678, 744], [895, 985]] as const).map(([a, b]): [number, number, number, number] => [a, b, 916 - 48.8 * unit, 916 + 48.8 * unit])
    if (knobs.place !== 'foot') yields.push(...topSpots)
    if (knobs.place !== 'top') yields.push(...footSpots)
  }
  if (yields.length) {
    // How much of the picture stays at the middle of a copy: enough that a river still runs on through it.
    const keep = light ? '#999999' : '#7a7a7a'
    defs.push(`<radialGradient id="sk-dip"><stop offset="0" stop-color="${keep}"/><stop offset="0.65" stop-color="${keep}"/><stop offset="1" stop-color="#fff"/></radialGradient><mask id="sk-yield" maskUnits="userSpaceOnUse" x="-50" y="-50" width="1100" height="1100"><rect x="-50" y="-50" width="1100" height="1100" fill="#fff"/>${yields.map(([a, b, top, foot]) => `<ellipse cx="${n((a + b) / 2)}" cy="${n((top + foot) / 2)}" rx="${n((b - a) / 2 + 30)}" ry="${n((foot - top) / 2 + 22)}" fill="url(#sk-dip)"/>`).join('')}</mask>`)
  }
  const R = 'filterUnits="userSpaceOnUse" x="-100" y="-100" width="1200" height="1200" color-interpolation-filters="sRGB"'
  defs.push(light
    ? `<filter id="sk-wash" ${R}><feGaussianBlur stdDeviation="${n(1.5 * S)} ${n(3 * S)}"/></filter><filter id="sk-pen" ${R}><feGaussianBlur stdDeviation="0.8 1.6"/></filter>`
    : `<filter id="sk-haze" ${R}><feGaussianBlur stdDeviation="${n(9 * S)} ${n(20 * S)}"/></filter>`)
  defs.push(`<filter id="sk-soft" ${R}><feGaussianBlur stdDeviation="${n(2.2 * S)} ${n(5 * S)}"/></filter>`)
  // The rime gets a wider blur of its own: white on a wash is a steep step, and its sides must stay soft.
  defs.push(`<filter id="sk-rime" ${R}><feGaussianBlur stdDeviation="${n(3.6 * S)} ${n(7.5 * S)}"/></filter>`)

  // The valleys (by night only): a faint lift of the ground where each river lies, so the beds have a floor.
  if (!light) {
    const valley = at(p.ink, 0.04)
    body.push(`<g filter="url(#sk-haze)"><polygon points="${band(coldY, t => bankAt(t) * 1.4)}" fill="${valley}"/>${week ? `<polygon points="${band(amberY, t => abedAt(t) * 1.6)}" fill="${valley}"/>` : ''}</g>`)
  }
  // The frozen rivers of the tempering: still, pale ribbons with no current in them; the same at every level. By night
  // a cold gray with a paler spine, by day white ice with a gray rim on the paper.
  const frozen = FROZEN.map(([course, end]) => {
    const ends = ts.filter(t => t <= end)
    const w = (k: number): Course => t => k * S * taper(t) * (1 - smooth(end - 0.35, end, t))

    return [band(course, w(15), ends), band(course, w(6), ends)] as const
  })
  body.push(`<g filter="url(#sk-soft)">${frozen.map(([outer, inner]) => (light
    ? `<polygon points="${outer}" fill="${at(mixHex(p.ink, p.cool, 0.3), 0.07)}"/><polygon points="${inner}" fill="${mixHex(g, '#ffffff', 0.8)}"/>`
    : `<polygon points="${outer}" fill="${at(mixHex(p.ink, p.cool, 0.35), 0.16)}"/><polygon points="${inner}" fill="${at(mixHex(p.ink, p.cool, 0.2), 0.3)}"/>`)).join('')}</g>`)
  // The well: where all rise.
  defs.push(`<radialGradient id="sk-well"><stop offset="0" stop-color="${at(p.ink, light ? 0.5 : 0.7)}"/><stop offset="1" stop-color="${g}" stop-opacity="0"/></radialGradient>`)
  body.push(`<ellipse cx="0" cy="500" rx="${n(60 * S)}" ry="${n(150 * S)}" fill="url(#sk-well)"/>`)

  // The beds: what each river may fill, a soft stain of its own hue with no line at its edge, so a dry stretch still
  // says whose it is and the eye has the measure of each river without curbs. Dimmer than any water.
  const W0 = light ? 'wash' : 'soft'
  body.push(`<g filter="url(#sk-${W0})"><polygon points="${band(coldY, bankAt)}" fill="${at(light ? p.cool : mixHex(p.ink, p.cool, 0.6), light ? 0.09 : 0.15)}"/>${week ? `<polygon points="${band(amberY, abedAt)}" fill="${at(light ? p.warm : mixHex(p.ink, p.warm, 0.55), light ? 0.12 : 0.17)}"/>` : ''}</g>`)

  // The cold water: a soft body, lit threads of current inside it (ink strokes on paper), and from 75% a rime that
  // whitens the water at its banks. With no context told there is no water: the bed lies dry, so nothing reads as a
  // level.
  // As the rime comes the water under it darkens a little (by night), so the pale banks stand out against it.
  const cBody = at(p.cool, light ? 0.6 + 0.18 * full : 0.62 + 0.18 * full - 0.32 * rime)
  const cThread = at(p.cool, 1)
  const rimeInk = light ? mixHex(g, '#ffffff', 0.85) : toward(p.ink, g, ROOM)
  const tw = n(1.2 * S)
  // On paper the water is a watercolor wash: the pigment gathers at its rim.
  const rim = (w: string) => (light ? ` stroke="${w}" stroke-width="${n(2.6 * S)}" stroke-linejoin="round"` : '')
  if (ctx !== undefined) body.push(`<g filter="url(#sk-${W0})"><polygon points="${band(coldY, waterAt)}" fill="${cBody}"${rim(at(p.cool, 0.95))}/></g>`)
  if (rime > 0) {
    // The rime: a pale band just inside each bank of the water, whose width grows as compaction comes.
    const rw = 0.2 + 0.18 * rime
    body.push(`<g filter="url(#sk-rime)" fill="${rimeInk}" fill-opacity="${n(clamp(rime * 1.3, 0, 1))}"><polygon points="${pts([...ts.map((t): Point => [t * 1000, coldY(t) - waterAt(t) * 0.97]), ...[...ts].reverse().map((t): Point => [t * 1000, coldY(t) - waterAt(t) * (0.97 - rw)])])}"/><polygon points="${pts([...ts.map((t): Point => [t * 1000, coldY(t) + waterAt(t) * (0.97 - rw)]), ...[...ts].reverse().map((t): Point => [t * 1000, coldY(t) + waterAt(t) * 0.97])])}"/></g>`)
  }
  const spread = [-0.5, 0, 0.5]
  // The outer threads go pale with the rime; the middle one keeps the river's own hue.
  const threads = spread.map(k => `<polyline points="${line(coldY, t => waterAt(t) * k)}" stroke="${k === 0 ? cThread : mixHex(cThread, rimeInk, rime * 0.8)}"/>`).join('')
  const pen = light ? ' filter="url(#sk-pen)"' : ''
  if (ctx !== undefined) body.push(`<g fill="none" stroke-width="${tw}" stroke-linejoin="round"${pen}>${threads}</g>`)

  // The amber water: the whole width, as wide in its bed as the week has left, pinching into pools near the end, and
  // deeper in color the less of it there is (by night toward ember, by day a darker pigment where it pools).
  if (week) {
    const aBody = at(warm, light ? 0.5 + 0.5 * hot : 0.5 + 0.45 * hot)
    const aCore = at(warm, light ? 0.8 + 0.2 * hot : 0.72 + 0.28 * hot)
    body.push(`<g filter="url(#sk-${W0})"><polygon points="${band(amberY, awaterAt, fine)}" fill="${aBody}"${rim(at(warm, 1))}/>${light ? '' : `<polygon points="${band(amberY, t => awaterAt(t) * 0.45, fine)}" fill="${aCore}"/>`}</g>`)
  }

  const field = `<svg width="100%" height="100%" viewBox="0 0 1000 1000" preserveAspectRatio="none"><defs>${defs.join('')}</defs><rect width="1000" height="1000" fill="${g}"/><g mask="url(#sk-mask)">${yields.length ? `<g mask="url(#sk-yield)">${body.join('')}</g>` : body.join('')}</g></svg>`

  // The labels: the figures set along each river's course, on its bank, as a map names a river, and repeated along it.
  const labels: string[] = []
  const repeat = { copies: knobs.copies, spacing: clamp(FIXED_KNOBS.spacing, 0.5, 1.5), opacity: clamp(FIXED_KNOBS.opacity, 0.2, 1) }
  if (knobs.labels !== 'off') {
    const fs = 12
    const ink = light ? 1 : 0.92
    const ctxInk = light ? p.cool : toward(p.cool, g, 0.2 + 0.12 * (I - 1))
    const weekInk = light ? warm : toward(warm, g, 0.2 + 0.12 * (I - 1))
    // The marks: two waves for the cold river, and for the amber one a drop, the shape its pools take as it runs dry.
    const WAVES: MarkSpec = ['M0 -2.5 q1.75 -2.4 3.5 0 t3.5 0 t3.5 0 t3.5 0 M0 2.5 q1.75 -2.4 3.5 0 t3.5 0 t3.5 0 t3.5 0', 14, false]
    const DROP: MarkSpec = ['M4.5 -6.6 C5.7 -3.8 8.6 -1.4 8.6 1.5 A4.1 4.1 0 0 1 0.4 1.5 C0.4 -1.4 3.3 -3.8 4.5 -6.6 Z', 9, true]
    // Where a copy stands, without being told the window. Its viewBox is laid out in units of the app's text (a line
    // of text is 20 of them, 2.55% of the window's height), so where it fits by its height it is at the app's text
    // size. The column, a docked sidebar and an open pane are fixed widths in the app, so the clear ground beside
    // the column is a fixed share of the width only in windows of a known width. A scene cannot ask the window's
    // width, only its shape, so each label is drawn in three ways of standing and one shows, by the window's shape:
    //   wide (wider than 1.95 to 1, and anything shorter or wider): `slotOf`, the copy set along its river's bank and
    //     turned with its course, in a box within shares of the width worked out for a wide window (2792 device
    //     pixels): a left copy between 15.4% and 21.4% is clear of a docked sidebar (15.1%) and, standing between the
    //     rivers, well above the foot block, of the words with a pane open (22.3%); copies right of the column keep
    //     beyond 77%, where an open pane starts, or between 68% and 76% (see `TURNED`).
    //   mid (1.57 to 1.95 to 1: a window of 2000 by 1132, and a laptop): `slotOf` again, with shares worked out for
    //     those windows: a left copy short of 15% (the column starts at 16.6% in a laptop and 18.8% in the 2000 by
    //     1132 window), and a right copy beyond 84% (the column ends at 83.4% in a laptop; in the 2000 by 1132 window
    //     it is behind the pane, which starts at 76%, so it is hidden whole).
    //   tall (narrower than 1.57 to 1: a narrow or mid-width window): `edgeOf`, a box the window's whole width, the
    //     copy kept a fixed distance from the far edge in text units, level. It fits by its height while the window
    //     is wide enough and otherwise by its width, so the copy shrinks and slides to the window's own edge, out
    //     from under the words, as it always has.
    // Each switch is a mask whose edge sweeps across the copies within a few thousandths of the shape (see `sk-rv-`
    // below), so there is never a window where two ways show.
    const K = 20 / 0.0255
    const ASPECT = 2792 / 1382
    // The tall way's distances from the far edge, as it always stood.
    const SLOT = { left: [15.6, 20.2], right: [68, 76] } as const
    const D = { left: (1 - SLOT.left[1] / 100) * ASPECT * K, right: (SLOT.right[0] / 100) * ASPECT * K }
    // The turned ways: the shape their turns and shares are worked out for, the left copy's stretch and where its
    // middle stands (it never moves: spacing is measured from it), and the further copies in the order the copies
    // knob keeps them, each [side, lo, hi, where its middle stands at spacing 1]. In the wide way the second copy is
    // the one beyond 77%: clear with no panel or with the sidebar docked, hidden whole behind an open pane, so it is
    // never drawn on the words; the one between 68% and 76% (clear with no panel, the pane, or both, on the column's
    // edge with the sidebar docked) comes third, and the one by the well, short of a docked sidebar, fourth. Nearer the
    // well than 8% (7% in the mid way, where the window is taller against its width) the two rivers have not parted far
    // enough for both copies to stand between them at size 1.6.
    const TURNED: { wide: Way; mid: Way } = {
      wide: { name: 'wide', shape: ASPECT, tilt: TILT, left: [15.4, 21.4], first: 18.4, more: [['right', 77, 99.5, 91], ['right', 68, 76, 72], ['left', 8, 15, 10]] },
      mid: { name: 'mid', shape: 2500 / 1415, tilt: TILT_NEAR_WELL, left: [7, 15], first: 11.5, more: [['right', 84, 99.5, 91.5]] },
    }
    const GAP = 5
    // A line of a label: its mark (or none, indented as if it had the label's own) and its words, `size` of the
    // line's text size and `down` units under the label's own line. A label's lines share one box, so in a narrow
    // window they shrink together and stay one stack.
    // `spin`, when given, turns the line about a point (a label group holds no group, so each part carries it).
    const lineOf = (from: number, down: number, size: number, [mark, markW, filled]: MarkSpec, color: string, words: string, spin = '') => {
      const k = S * size
      const markDraw = filled ? `fill="${color}"` : `fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round"`

      return `${mark ? `<path d="${mark}" transform="${spin ? `${spin} ` : ''}translate(${n(from)} ${n(down * S)}) scale(${n(k)})" ${markDraw} opacity="${ink}"/>` : ''}<text x="${n(from + (markW + GAP) * k)}" y="${n((down + 4.2 * size) * S)}"${spin ? ` transform="${spin}"` : ''} font-family="monospace" font-size="${n(fs * k)}" fill="${color}" opacity="${ink}">${esc(words)}</text>`
    }
    const widthOf = (markW: number, words: string, size: number) => (markW + GAP + words.length * fs * 0.61) * S * size
    // A label's stack: its own line and the lines under it, with how far it reaches above and below its own line.
    const stackOf = (mark: MarkSpec, color: string, words: string, under: Under[] = []): Stack => ({
      w: Math.max(widthOf(mark[1], words, 1), ...under.map(line => widthOf(line.mark[1], line.words, line.size))),
      top: -7.5 * S,
      bottom: (under.length ? (under[under.length - 1]?.down ?? 0) + 6 : 7.5) * S,
      draw: (from, spin = '') => lineOf(from, 0, 1, mark, color, words, spin) + under.map(line => lineOf(from, line.down, line.size, line.mark, line.color, line.words, spin)).join(''),
    })
    // A window height is K label units, and a label unit U of the window's height.
    const U = 1 / K
    const opacity = repeat.opacity < 1 ? ` opacity="${op(repeat.opacity)}"` : ''
    const group = (mask: string, inner: string) => `<g class="sk-label" mask="url(#${mask})"${opacity}>${inner}</g>`
    // The tall way (see above): a box the window's whole width, the copy a fixed distance from the far edge, level.
    // The box reaches as far above and below the label's own line as its lines do (and never less than a line each
    // way), so nothing of it lies outside the box, and stays centered on that line, so where the copy shrinks to fit
    // the window's width it shrinks about its own line.
    const edgeOf = (side: Side, yPct: number, stack: Stack) => {
      const isLeft = side === 'left'
      const Y = Math.max(20, -stack.top + 2, stack.bottom + 2)
      const V = isLeft ? stack.w + 6 + D.left : D.right + stack.w + 6

      return group(`sk-rv-tall-${side}`, `<svg x="0" y="${n(yPct - Y * U * 100)}%" width="100%" height="${n(2 * Y * U * 100)}%" viewBox="0 ${n(-Y)} ${n(V)} ${n(2 * Y)}" preserveAspectRatio="${isLeft ? 'xMax' : 'xMin'}YMid meet">${stack.draw(isLeft ? 6 : D.right)}</svg>`)
    }
    // The turned ways: the copy set on its river's bank at a share of the width, along the river's own course there.
    // `way` is the way of standing (`TURNED`: its name, and the shape its turns and shares are worked out for). `c` is
    // where the copy's middle wants to stand (a share of the width, in percent), `lo` and `hi` the stretch it must keep
    // to. `edge` is the bank's line in the field (t to y); `isAbove` says the label stands above that line (the amber
    // river's upper bank) or below it (the cold river's lower bank). The copy is turned by the river's slope there in
    // the way's shape (the field is the window stretched, so a slope in it is a slope on the screen only in a known
    // shape; within each way's range of shapes it is within about three degrees), and then set as close to the bank as
    // the gap allows along the whole of its length, so it lies along the water.
    // The box is the label's own turned extent, so `meet` keeps it where it was set whichever way it fits; it is as
    // wide as the label needs in the way's shape and never wider than its stretch. `most` caps how large it is drawn
    // (a share of its full size), so every copy in a picture can be drawn at the size of the smallest left copy.
    // `mayGo`: a copy further out is left out when its stretch holds less than six tenths of it; the left copies never
    // are, and shrink to their stretch instead.
    const slotOf = (way: Way, side: Side, c: number, lo: number, hi: number, edge: Course, isAbove: boolean, stack: Stack, course: Course, mayGo: boolean, most = 1): Slot | undefined => {
      // A share of the width per label unit, in the way's shape.
      const across = (U * 100) / way.shape
      const slope = (t: number) => (course(t + 0.002) - course(t - 0.002)) / 0.004 / (1000 * way.shape)
      // The turn is the river's where the copy ends up standing, which hangs on how wide the turned copy is: so it is
      // found twice, first where a level copy would stand, then where the turned one does.
      const shape = (where: number) => {
        const turn = clamp((Math.atan(slope(where / 100)) * 180) / Math.PI, -way.tilt, way.tilt)
        const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)]
        // A point of the label, turned about the middle of its own line.
        const corner = (x: number, y: number): Point => [(x - stack.w / 2) * cos - y * sin, (x - stack.w / 2) * sin + y * cos]
        const corners = ([[0, stack.top], [stack.w, stack.top], [0, stack.bottom], [stack.w, stack.bottom]] as Point[]).map(([x, y]) => corner(x, y))
        const [left, right] = [Math.min(...corners.map(([x]) => x)) - 2, Math.max(...corners.map(([x]) => x)) + 2]
        const [top, bottom] = [Math.min(...corners.map(([, y]) => y)) - 2, Math.max(...corners.map(([, y]) => y)) + 2]
        const wants = (right - left) * across
        const k = Math.min(most, (hi - lo) / wants)
        const half = (wants * k) / 2

        return { turn, corner, left, right, top, bottom, wants, k, half, middle: clamp(c, lo + half, hi - half) }
      }
      const flat = (stack.w / 2 + 2) * across
      const { turn, corner, left, right, top, bottom, wants, k, half, middle } = shape(shape(clamp(c, lo + flat, hi - flat)).middle)
      if (mayGo && hi - lo < wants * 0.6 * Math.min(most, 1)) return undefined
      // Where the point the label turns about stands across the window: the box's middle less that point's offset in it.
      const pivot = middle - ((left + right) / 2) * k * across
      // Along the edge of the label that faces the river, the nearest the bank allows.
      const facing = isAbove ? stack.bottom : stack.top
      const room = 3 * S
      const along = Array.from({ length: 9 }, (_, i) => corner((stack.w * i) / 8, facing))
      const ys = along.map(([x, y]) => edge((pivot + x * k * across) / 100) + (isAbove ? -room : room) - y * k * U * 1000)
      const yPct = (isAbove ? Math.min(...ys) : Math.max(...ys)) / 10

      return { k, end: middle + half, html: group(`sk-rv-${way.name}-${side}`, `<svg x="${n(middle - half)}%" y="${n(yPct + top * k * U * 100)}%" width="${n(2 * half)}%" height="${n((bottom - top) * k * U * 100)}%" viewBox="${n(stack.w / 2 + left)} ${n(top)} ${n(right - left)} ${n(bottom - top)}" preserveAspectRatio="xMidYMid meet">${stack.draw(0, turn ? `rotate(${n(turn)} ${n(stack.w / 2)} 0)` : '')}</svg>`) }
    }
    // Each label is set clear of its own river over the stretch it covers in a wide window (the tall way).
    const reach = (a: number, b: number, f: Course) => Array.from({ length: 13 }, (_, i) => f(a + ((b - a) * i) / 12))
    const word = knobs.labels === 'words'
    // The details a label shows, of those this idea declares.
    const checked = knobs.details
    const hasReset = checked.includes('reset')
    const fiveHour = checked.includes('five') ? data.windows.find(w => w.kind === 'five_hour' && Number.isFinite(w.used)) : undefined
    const fiveInkOf = (five: UsageWindow) => (light ? heated(p, p.warm, heat(five.used)) : toward(heated(p, p.warm, heat(five.used)), g, 0.17 + 0.1 * (I - 1)))
    const RING: MarkSpec = [DROP[0], DROP[1], false]
    // The reset's own line under the left copy: the week's hue, a little dimmer by night, as the five-hour line is.
    const quietInk = light ? warm : toward(warm, g, 0.17 + 0.1 * (I - 1))
    // What each copy says. Every copy of the week says its reset the same way, on a smaller line under the week's
    // words (the word the window is handed, as eitr and the shared foot write it), so the picture never holds two
    // forms of it. Under the first copy only, the five-hour window when checked and told, its drop outlined: one clear
    // copy is enough for a third, smaller reading, and the first copy is the one clear in every arrangement of a wide
    // window. The reset is the window's own word, written as it stands; with no word, no reset line.
    const reset = week && hasReset ? (week.resetsWord ?? '') : ''
    const ctxStack = (value: number) => stackOf(WAVES, ctxInk, word ? `ctx ${percentWord(value)}` : percentWord(value))
    const weekStack = (seven: UsageWindow, hasFive: boolean) => {
      const under: Under[] = []
      if (reset) under.push({ down: 15, size: 0.8, mark: ['', (DROP[1] + GAP) / 0.8 - GAP, false], color: quietInk, words: reset })
      if (hasFive && fiveHour) under.push({ down: 15 * (under.length + 1), size: 0.8, mark: RING, color: fiveInkOf(fiveHour), words: `${word ? '5h ' : ''}${percentWord(fiveHour.used)}` })

      return stackOf(DROP, weekInk, `${word ? 'week ' : ''}${percentWord(seven.used)}`, under)
    }
    const cold: Course = t => coldY(t) - bankAt(t)
    const amber: Course = t => amberY(t) + abedAt(t)
    // How many copies of each reading: auto is two, the left copy and the next in the way's order (`TURNED`). More
    // than a way holds asks for nothing more: every other stretch of the rivers lies on the column in some arrangement.
    const most = repeat.copies === 'auto' ? 2 : repeat.copies
    // The tall way, at most the left and the right copy, level and a fixed distance from the window's edges.
    const tallSpots: [Side, number, number][] = [['left', 0.15, 0.215], ['right', 0.68, 0.77]]
    for (const [side, a, b] of tallSpots.slice(0, Math.min(most, 2))) {
      const isLeft = side === 'left'
      if (ctx !== undefined) labels.push(edgeOf(side, (Math.min(...reach(a, b, cold)) - 22 * S) / 10, ctxStack(ctx)))
      if (week) labels.push(edgeOf(side, (Math.max(...reach(a, b, amber)) + 22 * S) / 10, weekStack(week, isLeft)))
    }
    // The turned ways. Each copy stands on the bank that faces the other river: the context's under the cold river,
    // the week's over the amber one. The frozen rivers rise from the well outside the two live ones and cross their
    // outer banks just where the left copies stand; between the two live rivers the ground is bare all the way across.
    // Spacing multiplies each copy's distance along the river from the left copy, which never moves, counting only the
    // river where copies may stand: for a copy beyond the column, the left copy's way to the end of its stretch and
    // this copy's way from the start of its own, since no copy stands on the river under the column. A copy then
    // keeps to its stretch: it stops at the column's side or at the window's edge.
    const s = repeat.spacing
    for (const way of [TURNED.wide, TURNED.mid]) {
      // The readings told, the context's first.
      const readings: ('ctx' | 'week')[] = []
      if (ctx !== undefined) readings.push('ctx')
      if (week) readings.push('week')
      // The bed's stain is blurred, so its outer tenth hardly shows: the label keeps to the bed as it is seen.
      const edgeOfReading = (isCtx: boolean): Course => (isCtx ? t => coldY(t) + 0.9 * bankAt(t) : t => amberY(t) - 0.9 * abedAt(t))
      // A copy of a reading at a spot; a reading that is not told has no copy.
      const spot = (isCtx: boolean, side: Side, c: number, lo: number, hi: number, isFirst: boolean, cap?: number) => {
        const stack = isCtx ? (ctx === undefined ? undefined : ctxStack(ctx)) : week ? weekStack(week, isFirst) : undefined

        return stack ? slotOf(way, side, c, lo, hi, edgeOfReading(isCtx), !isCtx, stack, isCtx ? coldY : amberY, !isFirst, cap) : undefined
      }
      // Every copy in the picture is drawn at the size of the smaller left copy, so the copy kept when a person asks
      // for one is never the smallest, and no two copies differ. A left copy is never left out.
      const cap = Math.min(1, ...readings.map(reading => spot(reading === 'ctx', 'left', way.first, ...way.left, true)?.k ?? 1))
      const gone = way.left[1] - way.first
      const kept = way.more.slice(0, Math.max(0, most - 1)).map(([side, lo, hi, c]): [Side, number, number, number] => [side, lo, hi, side === 'right' ? lo + (gone + c - lo) * s - gone : way.first + (c - way.first) * s])
      for (const reading of readings) {
        const isCtx = reading === 'ctx'
        const drawn = [spot(isCtx, 'left', way.first, ...way.left, true, cap), ...kept.map(([side, lo, hi, c]) => spot(isCtx, side, c, lo, hi, false, cap))]
        labels.push(...drawn.flatMap(copy => (copy ? [copy.html] : [])))
      }
    }
  }
  // The masks that show one way of standing for each side (see the labels). A sweep is a box fifty windows wide whose
  // right end is the window's fifty-fold, holding a rect fitted by height. While the window is narrower than the
  // sweep's shape the rect's left end lies left of the copies and covers them; past it the end moves right at about
  // twenty-five window widths per unit of shape, so it crosses a copy within a few thousandths. The tall way shows
  // under the sweep at TALL; the mid way under the sweep at SHAPE less the one at TALL; the wide way outside the sweep
  // at SHAPE. A copy is covered by the sweep at TALL only where it is covered by the one at SHAPE, so in every window
  // exactly one way shows. Each side's rects are set to cross that side's copies at their shape. Its height runs far
  // past its viewBox above and below,
  // but not past its box, which is the window's full height: where the box fits by its width, a unit is half a window
  // wide, and what lies above and below the viewBox is still inside the box (a nested svg is cut at its box, not at its
  // viewBox), so the rect covers the window's whole height either way, with no overflow. A speck of nothing (opacity
  // 0.001) runs left of the viewBox to the window's left edge, so the box always holds something in the window: the
  // offline renderer fails outright on a box whose content lies wholly off the window, as the rect does in a window
  // wider than about 2.1 to 1.
  let masks = ''
  if (labels.length) {
    const sweep = (where: number, shape: number, color: string) => `<svg x="0" y="0" width="5000%" height="100%" viewBox="0 0 ${n((50 - where) * shape)} 1" preserveAspectRatio="xMaxYMid meet"><rect x="-200" y="0.5" width="200" height="0.01" fill="${color}" fill-opacity="0.001"/><rect y="-50" width="${n((50 - where) * shape)}" height="101" fill="${color}"/></svg>`
    const all = 'maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%"'
    const sides: [Side, number][] = [['left', 0.165], ['right', 0.72]]
    for (const [side, where] of sides) {
      masks += `<mask id="sk-rv-tall-${side}" ${all}>${sweep(where, TALL, '#fff')}</mask><mask id="sk-rv-mid-${side}" ${all}>${sweep(where, SHAPE, '#fff')}${sweep(where, TALL, '#000')}</mask><mask id="sk-rv-wide-${side}" ${all}><rect width="100%" height="100%" fill="#fff"/>${sweep(where, SHAPE, '#000')}</mask>`
    }
    masks = `<defs>${masks}</defs>`
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">${field}${masks}${labels.join('')}</svg>`
}
