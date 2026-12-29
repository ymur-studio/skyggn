// Aurora: two curtains of northern light across the whole sky, one for each reading.
// The context hangs from the top of the sky and lets its hem down as it fills; the week stands up from the horizon
// and lifts its crest as it is spent. The two never meet: a band of dark sky always lies between them, and the small
// labels stand in it.
import { heat, heated, clamp, n, op, isLight, compactAt, percentWord, esc, knobsOf, FIXED_KNOBS } from './kit'
import type { Data, Detail, Marks, Options, Palette, SceneMeta } from './kit'

const STATES: Palette['states'] = { running: '#4dffb4', quiet: '#ffb36b', failed: '#ff5a6e', done: '#8affc8', ended: '#7d8ba6' }
const STATES_L: Palette['states'] = { running: '#0f7a5c', quiet: '#a2560f', failed: '#b8233a', done: '#2b8a4e', ended: '#6a7480' }
const FAM: Palette['families'] = { opus: '#c79bff', sonnet: '#4dffb4', haiku: '#8affc8', fable: '#7aa8ff', other: '#8b95a8' }
const FAM_L: Palette['families'] = { opus: '#6c3fb4', sonnet: '#0f7a5c', haiku: '#2b8a4e', fable: '#3554b8', other: '#6a7480' }
const parts = (c: string, w: string, v: string, b: string, m: string): Palette['parts'] => ({ system: b, tools: c, memory: v, skills: w, mcp: m, agents: b, messages: c, context: c })

export const meta: SceneMeta<'aurora'> = {
  key: 'aurora',
  name: 'Aurora · two curtains of northern light',
  // What the idea's own labels can say beyond the base: the reset alone (the others would crowd the edge copies).
  details: ['reset'],
  palette: {
    dark: { ground: '#04070e', deep: '#0b2230', ink: '#e2fff3', cool: '#4dffb4', warm: '#ff4f8e', near: '#ff5a4a', alarm: '#ff2b2b', workflow: '#c79bff', states: STATES, families: FAM, parts: parts('#4dffb4', '#ff4f8e', '#c79bff', '#7aa8ff', '#8b95a8') },
    light: { ground: '#f6f2e9', deep: '#dfe8e1', ink: '#17262b', cool: '#0f7a5c', warm: '#b8406a', near: '#b5591a', alarm: '#c21f2c', workflow: '#6c3fb4', states: STATES_L, families: FAM_L, parts: parts('#0f7a5c', '#b8406a', '#6c3fb4', '#3554b8', '#6a7480') },
  },
}

// The two marks in the shared labels' form (./place: a 20-unit square about the origin, y down, in the reading's
// one color), the same shapes the scene draws by its own figures. The context: the speech bubble, a pale fill under
// a full outline. The week: the strip of seven day cells, as the scene draws it when no reset is told (all alike;
// here solid, since at the shared labels' small size a half-lit cell beside a half-dark gap reads as hatching, and
// solid cells with gaps half their width can be counted): the shared labels write the reset in words.
const BUBBLE = 'M-5.4 -9.2H5.4Q9 -9.2 9 -5.6V0.5Q9 4.1 5.4 4.1H-1.4L-6.1 9.2L-5.4 4.1Q-9 4.1 -9 0.5V-5.6Q-9 -9.2 -5.4 -9.2Z'
const DAYS = Array.from({ length: 7 }, (_, i) => `M${(-9.8 + i * 2.95).toFixed(2)} -5h1.9v10h-1.9Z`).join('')
export const marks: Marks = {
  context: [{ d: BUBBLE, opacity: 0.22 }, { d: BUBBLE, stroke: 2 }],
  week: DAYS,
}
// The scene's own day cells, as shares of the label's size: a cell and the gap after it (the gap wide enough to count
// the cells by, the strip no longer than the left copy has room for in a narrow window).
const CELL = 0.22
const CELL_GAP = 0.14

const TAU = Math.PI * 2
const rgb = (hex: string): number[] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const hexOf = (a: number[]) => '#' + a.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')
const mix = (a: string, b: string, t: number) => {
  const A = rgb(a)
  const B = rgb(b)
  return hexOf(A.map((v, i) => v + ((B[i] ?? 0) - v) * clamp(t, 0, 1)))
}
const lin = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
const lum = (hex: string) => {
  const [r = 0, g = 0, b = 0] = rgb(hex)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}
// The most alpha `color` may have over `ground` before the mix passes `limit` (dark: brighter than, light: darker than).
function alphaFor(color: string, ground: string, limit: number, light: boolean): number {
  let lo = 0
  let hi = 1
  for (let i = 0; i < 18; i++) {
    const m = (lo + hi) / 2
    const L = lum(mix(ground, color, m))
    if (light ? L < limit : L > limit) hi = m
    else lo = m
  }
  return lo
}
const hash = (i: number, seed: number) => {
  const s = Math.sin(i * 91.7 + seed * 37.3) * 43758.5453
  return s - Math.floor(s)
}
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** A line across the window: its height at each place across, in scene units. */
type Edge = (x: number) => number

// The two folds: the context's hem drapes in long slow folds, the week's crest ripples short and quick.
// Each has a second, fainter fold behind it (further from the gap) that crosses it, as real curtains overlap.
// `s` (from the size knob) scales both the height and the length of the folds.
const hemOf = (base: number, s: number): Edge => x => base + s * (28 * Math.sin((TAU * x) / (640 * s) + 0.7) + 10 * Math.sin((TAU * x) / (230 * s) + 2.1))
const hemBackOf = (base: number, s: number): Edge => x => base - 30 * s + s * (26 * Math.sin((TAU * x) / (520 * s) + 3.4) + 9 * Math.sin((TAU * x) / (190 * s) + 0.3))
const crestOf = (base: number, s: number): Edge => x => base + s * (11 * Math.sin((TAU * x) / (120 * s) + 1.3) + 10 * Math.sin((TAU * x) / (330 * s) + 0.4))
const crestBackOf = (base: number, s: number): Edge => x => base + 22 * s + s * (9 * Math.sin((TAU * x) / (97 * s) + 4.1) + 9 * Math.sin((TAU * x) / (270 * s) + 2.2))
const pathOf = (f: Edge) => {
  let d = ''
  for (let x = -60; x <= 1060; x += 16) d += `${d ? 'L' : 'M'}${n(x)},${n(f(x))}`
  return d
}

/** What one curtain is drawn from: its edge and back fold, which way it hangs, and its light. */
type Curtain = {
  id: string
  f: Edge
  back: Edge
  dir: number
  len: number
  tau: number
  bodyColor: string
  farColor: string
  edgeColor: string
  bodyShare: number
  edgeShare: number
  seed: number
  rayDepth: number
  count: number
  blurY: number
  midCap?: number
}

type Side = 'left' | 'right'
/** Where one copy of the figures stands: its anchor across in percent, its side, and the span it takes. */
type Spot = { x: number; at: Side; isGap: boolean; span: [number, number] }
/** One figure of one copy, as it is laid and then drawn. */
type Figure = Spot & { edge: Edge; y: number; kind: 'ctx' | 'week'; text: string; color: string; reset?: string }

/**
 * The shares, 0 to 1, this picture draws its two levels at: how far the context's hem hangs down, against the line where
 * the conversation compacts, and how high the week's crest stands, against the whole week. A level not told is left out.
 * `draw` reads them here and works out none of its own. Windows absent, no list, or holding what is no window tell no
 * week, so it can be asked with data as it came.
 */
export function levels(data: Data): { context?: number; week?: number } {
  const limitAt = compactAt(data)
  const windows: readonly (Data['windows'][number] | null | undefined)[] = Array.isArray(data.windows) ? data.windows : []
  const week = windows.find(w => w?.kind === 'seven_day' && Number.isFinite(w.used))

  return {
    ...(data.context !== undefined && Number.isFinite(data.context) ? { context: clamp(data.context, 0, limitAt) / limitAt } : {}),
    ...(week ? { week: clamp(week.used) / 100 } : {}),
  }
}

export function draw(data: Data, options: Options): string {
  const { place: asked, copies, labels, details } = knobsOf(options)
  const p = options.palette
  const light = isLight(p)
  const I = clamp(FIXED_KNOBS.intensity, 0.4, 1.6)
  // The width knob's middle (1): the curtains live in the outer thirds and the column stays mostly bare.
  // Below it the middle empties further; above it the light runs through, so both ends of the knob show.
  const Wk = clamp(FIXED_KNOBS.width, 0.5, 1.5)
  const W = Wk < 1 ? 0.45 + (Wk - 0.5) * 0.5 : 0.7 + (Wk - 1) * 1.6
  const S = clamp(FIXED_KNOBS.size, 0.6, 1.6)
  // The week is the seven-day window alone, and only with a level told; a five-hour window or a spend limit is never
  // read as the week. With no week, no week part is drawn.
  const week = data.windows.find(w => w.kind === 'seven_day' && Number.isFinite(w.used))
  // A context not told (absent, or not a finite number) draws no curtain, notch or figure for it: the empty night.
  const ctx = data.context !== undefined && Number.isFinite(data.context) ? data.context : undefined
  const limitAt = compactAt(data)
  const shares = levels(data)
  // The details shown, of those this idea declares in meta.details: the reset, told at the two edge copies by a quiet
  // line over the week's figure. Unshown, no line is written.
  const isShown = (name: Detail) => (meta.details ?? []).includes(name) && details.includes(name)

  // How far in from the window's edges the light reaches (the width knob): full at the edges, down to `floor` in the middle.
  const floor = clamp(W - 0.5, 0, 0.5) * 1.7 + clamp(W - 1, 0, 0.5) * 0.3
  const reach = 0.14 + 0.2 * W
  const widthOf = (lo: number, r: number) => (x: number) => {
    const d = Math.min(x, 1 - x)
    return lo + (1 - lo) * (1 - smooth(r - 0.1, r + 0.08, d))
  }
  const widthAt = widthOf(floor, reach)
  // the outer parts only, whatever the knob: where a nearly spent week keeps its body, so only its rim crosses the column
  const outerAt = widthOf(0, Math.min(reach, 0.26))

  // Brightness budget: in the dark the light may not lift the ground past `top`, on paper the wash not past `bottom`.
  const top = 0.145
  const bottom = 0.33
  const groundL = lum(p.ground)
  // Up to 1.15 the intensity knob raises the light's peak; past it the peak is capped (the words must read), and the
  // knob spreads the light instead: further from the edge, and with fuller rays.
  const peakOf = (share: number) => (clamp(share, 0, 1) * Math.min(I, 0.95)) / 0.95
  const strength = (share: number, crisp = false) => (light ? groundL - (groundL - (crisp ? 0.5 : bottom)) * peakOf(share) : top * peakOf(share))
  const fuller = clamp((I - 0.95) / 0.65, 0, 1)

  let defs = ''
  let body = ''
  // Under the shared labels (./place: foot, top, split) the brightest of the light yields where a copy stands: a
  // low context's hem runs through the copies under the title strip, and a low week's crest through those at the foot.
  // The rooms the copies are laid in are fixed shares of the width (the copies are sized by the height, so within its
  // room a copy's width depends on the window, which a scene is not told); their rows are fixed shares of the height.
  // Each room gets a soft dark spot in the masks of the edge and the light just behind it (not the far body), so the
  // edge dims there by about half and comes back past the copy. With the labels at the idea's own places, nothing.
  const place = asked === 'own' ? undefined : asked
  const labelScale = 1 + 0.5 * (S - 1)
  const LABEL_UNIT = 0.84 * labelScale
  const TOP_ROOMS: [number, number][] = [[12, 90], [155, 206], [895, 985]]
  const FOOT_ROOMS: [number, number][] = [[12, 90], [678, 744], [895, 985]]
  // in scene units (a tenth of a percent of the height): the top copies from 6% down; the foot copies about 91.6%
  const topRows = (context: boolean): [number, number] => [60, 60 + LABEL_UNIT * (context ? 52 : 98)]
  const footRows: [number, number] = [916 - LABEL_UNIT * 61, 916 + LABEL_UNIT * 37]
  const spotsAt = (rooms: [number, number][], [y0, y1]: [number, number]) =>
    rooms.map(([x0, x1]) => `<ellipse cx="${n((x0 + x1) / 2)}" cy="${n((y0 + y1) / 2)}" rx="${n((x1 - x0) * 0.7)}" ry="${n((y1 - y0) * 0.75)}" fill="url(#sk-yield)"/>`).join('')
  const spots = place === undefined ? '' : (place === 'foot' ? '' : spotsAt(TOP_ROOMS, topRows(place === 'split'))) + (place === 'top' ? '' : spotsAt(FOOT_ROOMS, footRows))
  if (spots) defs += `<radialGradient id="sk-yield"><stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="0.55" stop-color="#000" stop-opacity="0.45"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`
  // Rays: a mask of a few broad soft shafts of light at uneven places and widths (three to five across the window at
  // the default size), sampled smoothly, with the width knob folded in. Light, not stripes. `region` is the mask's
  // own box: the band of the group it rakes; `yielding` lays the spots above over it.
  const rays = (id: string, seed: number, depth: number, count: number, shape: Edge, across: Edge, region: string, yielding = false) => {
    const k = Math.max(2, Math.round(count))
    const shafts = Array.from({ length: k }, (_, j) => ({
      c: ((j + 0.5 + 0.7 * (hash(j, seed) - 0.5)) / k) * 1000,
      w: (1000 / k) * (0.2 + 0.16 * hash(j, seed + 1)),
      a: 0.5 + 0.5 * hash(j, seed + 2),
    }))
    const bump = (x: number) => Math.max(...shafts.map(s => s.a * Math.exp(-(((x - s.c) / s.w) ** 2))))
    let stops = ''
    for (let x = 0; x <= 1000; x += 20) {
      const v = across(x / 1000) * shape(x) * (1 - depth + depth * bump(x))
      stops += `<stop offset="${n(x / 10)}%" stop-color="#fff" stop-opacity="${op(v)}"/>`
    }
    defs += `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1000" y2="0">${stops}</linearGradient>`
    defs += `<mask id="${id}-m" ${region}><rect x="-100" y="-100" width="1200" height="1200" fill="url(#${id})"/>${yielding ? spots : ''}</mask>`
    return `url(#${id}-m)`
  }

  // One curtain: a stack of ribbons along its edge (bright near the edge, fading away from it), raked into rays by a
  // mask, blurred; then the edge itself, brighter and narrower.
  const curtain = ({ id, f, back, dir, len, tau, bodyColor, farColor, edgeColor, bodyShare, edgeShare, seed, rayDepth, count, blurY, midCap = 0 }: Curtain): void => {
    // `midCap` (0 to 1) draws the body back to the outer parts, leaving only the rim to cross the middle
    const across = (x: number) => widthAt(x) * (1 - midCap) + outerAt(x) * midCap
    defs += `<path id="sk-${id}-edge" d="${pathOf(f)}" fill="none"/><path id="sk-${id}-back" d="${pathOf(back)}" fill="none"/>`
    // A stack of ribbons from the edge out to the window's edge, their opacities chosen so the light falls away from
    // the edge as exp(-d / tau) to a faint tail: the curtain hangs from the sky (or stands on the horizon), it does not float.
    const N = 8
    const peak = alphaFor(bodyColor, p.ground, strength(bodyShare), light)
    const Ls = Array.from({ length: N }, (_, i) => len * ((i + 1) / N) ** 1.7)
    // Each filter and mask covers only the band its light lies in, with room for the blur's reach (four times its
    // spread) and the brush's wander: a blur over the whole window cost most of the drawing's time, mostly spent on
    // empty sky. The light itself is the same: nothing it reaches lies outside its band. Toward the window's edge the
    // band reaches 80 past the edge, where the ribbons run off the window.
    const spanOf = (g: Edge): [number, number] => {
      let lo = Infinity
      let hi = -Infinity
      for (let x = -60; x <= 1060; x += 4) {
        const y = g(x)
        lo = Math.min(lo, y)
        hi = Math.max(hi, y)
      }
      return [lo, hi]
    }
    const [edgeLo, edgeHi] = spanOf(f)
    const [backLo, backHi] = spanOf(back)
    const softY = blurY * 4
    const fineY = (light ? 2 : 2.4) * 4
    const wander = light ? 8 : 0
    // the band from the edge (and its back fold) out to the window's edge, on the curtain's own side
    const bodyBand: [number, number] = dir > 0 ? [-80, Math.max(edgeHi, backHi) + softY] : [Math.min(edgeLo, backLo) - softY, 1080]
    const edgeBand: [number, number] = [edgeLo - 6 - fineY - wander, edgeHi + 6 + fineY + wander]
    const regionOf = ([a, b]: [number, number], units: string) => `${units}="userSpaceOnUse" x="-30" y="${n(Math.max(-80, a))}" width="1060" height="${n(Math.min(1080, b) - Math.max(-80, a))}"`
    defs += `<filter id="sk-${id}-soft" ${regionOf(bodyBand, 'filterUnits')}><feGaussianBlur stdDeviation="${n(light ? 2 : 2.6)} ${n(blurY)}"/></filter>`
    defs += `<filter id="sk-${id}-fine" ${regionOf(edgeBand, 'filterUnits')}><feGaussianBlur stdDeviation="${n(light ? 1.4 : 1.3)} ${n(light ? 2 : 2.4)}"/></filter>`
    const bodyMask = regionOf(bodyBand, 'maskUnits')
    const edgeMask = regionOf(edgeBand, 'maskUnits')
    const g = (d: number) => peak * (0.14 + 0.1 * fuller + (0.86 - 0.1 * fuller) * Math.exp(-d / (tau * (1 + 0.7 * fuller))))
    const G = Ls.map((_, i) => g(i ? (Ls[i - 1] ?? 0) : 0)).concat(0)
    const a = G.slice(0, N).map((v, i) => 1 - (1 - v) / (1 - (G[i + 1] ?? 0)))
    const ribbon = (edge: string, i: number, alpha: number) =>
      `<use href="#sk-${id}-${edge}" transform="translate(0 ${n((-dir * (Ls[i] ?? 0)) / 2)})" stroke="${mix(bodyColor, farColor, i / (N - 1))}" stroke-width="${n(Ls[i] ?? 0)}" stroke-opacity="${op(alpha)}"/>`
    // Pleats: where the fold runs steepest the curtain is seen edge-on, and there it is brightest.
    const slope = (x: number) => Math.abs(f(x + 2) - f(x - 2)) / 4
    let steepest = 1e-6
    for (let x = 0; x <= 1000; x += 5) steepest = Math.max(steepest, slope(x))
    const pleat = (lo: number) => (x: number) => lo + (1 - lo) * (slope(x) / steepest) ** 1.6
    // near the edge every ray is lit and the pleats show; further out only some rays reach, long and uneven
    let near = ''
    let far = ''
    for (let i = 0; i < N; i++) {
      if (i < 3) near += ribbon('edge', i, a[i] ?? 0)
      else far += ribbon('edge', i, a[i] ?? 0)
    }
    for (let i = 0; i < 3; i++) near += ribbon('back', i, (a[i] ?? 0) * 0.55)
    const depth = rayDepth * (1 - 0.35 * fuller)
    const ea = alphaFor(edgeColor, p.ground, strength(edgeShare, true), light)
    if (!light) {
      // near and far share their shafts (one seed), so a ray runs the curtain's whole depth, as a real one does
      body += `<g mask="${rays(`sk-${id}-near`, seed, depth * 0.55, count, pleat(0.3), across, bodyMask, true)}"><g filter="url(#sk-${id}-soft)">${near}</g></g>`
      body += `<g mask="${rays(`sk-${id}-far`, seed, Math.min(0.85, depth * 1.1), count, pleat(0.6), across, bodyMask)}"><g filter="url(#sk-${id}-soft)">${far}</g></g>`
      body += `<g mask="${rays(`sk-${id}-glint`, seed + 11, rayDepth * 0.4, count * 1.3, pleat(0.4), widthAt, edgeMask, true)}"><g filter="url(#sk-${id}-fine)"><use href="#sk-${id}-edge" transform="translate(0 ${n(-dir * 2)})" stroke="${edgeColor}" stroke-width="5" stroke-opacity="${op(ea)}"/></g></g>`
      return
    }
    // On paper: a watercolor. A flat graded wash laid along the edge (a few broad, faint blooms, no streaks), and the
    // pigment pooled at the edge as a darker wet rim, which alone wanders as a brush does.
    defs += `<filter id="sk-${id}-brush" ${regionOf(edgeBand, 'filterUnits')}><feTurbulence type="fractalNoise" baseFrequency="0.008 0.03" numOctaves="2" seed="${seed}" result="sk-n"/><feDisplacementMap in="SourceGraphic" in2="sk-n" scale="14" xChannelSelector="R" yChannelSelector="G"/></filter>`
    body += `<g mask="${rays(`sk-${id}-near`, seed, 0.3, count * 0.8, pleat(0.55), across, bodyMask, true)}"><g filter="url(#sk-${id}-soft)">${near}</g></g>`
    body += `<g mask="${rays(`sk-${id}-far`, seed, 0, count, () => 1, across, bodyMask)}"><g filter="url(#sk-${id}-soft)">${far}</g></g>`
    body += `<g filter="url(#sk-${id}-brush)"><g mask="${rays(`sk-${id}-glint`, seed + 11, 0.4, count * 1.3, () => 1, widthAt, edgeMask, true)}"><g filter="url(#sk-${id}-fine)"><use href="#sk-${id}-edge" transform="translate(0 ${n(-dir * 2)})" stroke="${edgeColor}" stroke-width="4.5" stroke-opacity="${op(ea)}"/></g></g></g>`
  }

  const fold = 0.55 + 0.45 * S
  const figures: Figure[] = []
  const fs = 14.5 * (0.5 + 0.5 * S)
  // The spacing and strength of the copies, held at their defaults.
  const spacing = clamp(FIXED_KNOBS.spacing, 0.5, 1.5)
  const faded = clamp(FIXED_KNOBS.opacity, 0.2, 1)
  // The figures belong to the curtains: each copy is let down from the context's hem on a short ray of its light, or
  // stands on a ray rising from the week's crest, and they repeat along the edges as the rays do. Two copies are
  // fixed: the left edge's (starting at 2% of the width, just past the notches) and the right edge's (ending at 98%).
  // One copy is the left edge's (clear with no panel, with the pane, in the laptop and narrow windows: the pane is
  // open in every window measured); two are both edges (the right one clear with the sidebar docked). The
  // copies past two stand between the edge copy and the column on each side, the left side first: the first is the
  // gap a docked sidebar leaves (from 15.6%: with both panels open the only copy clear), the next its mirror on the
  // right (ending at 84.4%), then one more on each side. On each side they stand evenly from the edge copy to the
  // limit (15.6% on the left, 84.4% on the right), and spacing multiplies how far each stands from its edge: below 1
  // they pack toward the edge, above 1 they spread toward the column, and none goes past the limit, beyond which lies
  // the column. Where they would crowd, the outermost keeps its place and the next is set just inside it; one that
  // would then lie on the edge copy is left out. So the edge copies never move or go, the copy farthest in on a side
  // is never the one lost, and asking for more copies never gives fewer than asking for less.
  const LIMIT = 13.6
  // A copy's width as a share of the window's (a label is sized by the window's shorter side, so its share of the
  // width is its width in units times that side over the width: about a half in the wide windows the inner copies
  // are drawn in), for keeping copies off each other. The widest of the two readings' (the week's, its mark longer).
  const WIDE_SIDE = 0.5
  const weekMarkWidth = fs * (7 * CELL + 6 * CELL_GAP)
  const shareOf = (chars: number) => ((weekMarkWidth + fs * 0.45 + chars * fs * 0.6) * WIDE_SIDE) / 10
  const count = copies === 'auto' ? 3 : copies
  const edgeWide = shareOf(labels === 'words' ? 9 : 4)
  const shortWide = shareOf(4)
  const where: Spot[] = [{ x: 2, at: 'left', isGap: false, span: [2, 2 + edgeWide] }]
  if (count >= 2) where.push({ x: 98, at: 'right', isGap: false, span: [98 - edgeWide, 98] })
  const between = Math.max(0, count - 2)
  const sides: [Side, number][] = [['left', Math.ceil(between / 2)], ['right', Math.floor(between / 2)]]
  for (const [at, many] of sides) {
    // offsets from the window's edge, where a copy's near side stands: from the outermost inward
    let beyond = LIMIT
    for (let k = many; k >= 1; k--) {
      const nearest = edgeWide + 0.6
      if (beyond < nearest) break
      // the gap copy (the left side's outermost) keeps its place whatever the spacing: with both panels open it is
      // the only copy seen, and nearer the edge it would lie under the sidebar
      const u = at === 'left' && k === many ? beyond : clamp((k * LIMIT * spacing) / many, nearest, beyond)
      const x = at === 'left' ? 2 + u : 98 - u
      where.push({ x, at, isGap: true, span: at === 'left' ? [x, x + shortWide] : [x - shortWide, x] })
      beyond = u - shortWide - 0.6
    }
  }
  where.sort((a, b) => a.x - b.x)
  // A copy between the ends is short (the mark and the figure, nothing more) and left out under 2200 CSS pixels by
  // a width rule: in any narrower window the column, or the pane's column, comes to where it would stand (the gap
  // copy ends by 20.6% at size 1.6, before the words with the pane open in the wide windows, which start at 21%).
  // The class is in the shared layer's namespace (sk-place-), the namespace whose rules a drawing keeps.
  const GAP_CLASS = 'sk-place-auroragap'
  const GAP_FROM = 2200
  // the notches at the window's outer edges: a quarter, a half and three quarters of each reading's travel
  const notch = (g: (q: number) => Edge, color: string, strong: number) =>
    [0.25, 0.5, 0.75]
      .map(q => {
        const len = q === 0.5 ? 15 : 9
        const y = (l: number) => n(g(q)(l))
        return `<path d="M0,${y(5)}H${len}M${1000 - len},${y(995)}H1000" stroke="${color}" stroke-width="${q === 0.5 ? 2.6 : 2}" stroke-opacity="${op(strong)}" fill="none"/>`
      })
      .join('')
  let notches = ''
  const tickOpacity = light ? 0.42 : 0.5
  const ctxBase = (share: number) => 50 + 410 * share
  const weekBase = (u: number) => 950 - 395 * u
  // A copy's width in its own units (the mark, a space, the figure's line).
  const totalOf = (kind: Figure['kind'], text: string) => (kind === 'ctx' ? fs * 0.95 : weekMarkWidth) + fs * 0.45 + text.length * fs * 0.6
  // How far each figure (its baseline) stands from its edge: as near as it can, so the ray that lets it down is short
  // and the figure reads as hung from the hem or standing on the crest, not as a tag on a stick; but with CLEAR units
  // of dark sky between its ink and the edge wherever the edge runs across the copy. The copy is taken as wide as it
  // is drawn in the narrow window (a unit of the label to a unit across, twice its share in the wide windows), so the
  // edge's folds keep off its last letters there too. The context's ink reaches 0.75 of the figure's size above its
  // baseline (the bubble's top, the capitals), the week's 0.15 below (the strip's foot).
  const CLEAR = 9
  const clearOf = (edge: Edge, x: number, at: Side, total: number, pick: (a: number, b: number) => number) => {
    const [a, b] = at === 'left' ? [x * 10, x * 10 + total] : [x * 10 - total, x * 10]
    let v = edge(b)
    for (let u = a; u < b; u += 4) v = pick(v, edge(u))
    return v
  }

  if (ctx !== undefined) {
    const share = shares.context ?? 0
    const base = ctxBase(share)
    const f = hemOf(base, fold)
    const h = heat(ctx, limitAt)
    const edge = light ? mix(p.cool, p.ink, 0.15 + 0.35 * h) : mix(p.cool, p.ink, 0.2 + 0.55 * h)
    curtain({ id: 'ctx', f, back: hemBackOf(base, fold), dir: 1, len: base + 70, tau: 45 + 0.1 * base, bodyColor: p.cool, farColor: mix(p.cool, p.deep, light ? 0.55 : 0.6), edgeColor: edge, bodyShare: 0.72 + 0.28 * share, edgeShare: 0.85 + 0.15 * share, seed: 1, rayDepth: light ? 0.75 : 0.8, count: 4.5 / S, blurY: light ? 5 : 9 })
    const close = clamp((ctx - (limitAt - 6)) / 6, 0, 1)
    if (close > 0) body += `<g filter="url(#sk-ctx-fine)"><use href="#sk-ctx-edge" stroke="${p.alarm}" stroke-width="2" stroke-opacity="${op((light ? 0.45 : 0.35) * close)}"/></g>`
    notches += notch(q => hemOf(ctxBase(q), fold), light ? p.cool : mix(p.cool, p.ink, 0.2), tickOpacity)
    // the figure takes the edge's own color, whitening as the hem does
    for (const w of where) {
      const text = labels === 'words' && !w.isGap ? `ctx ${percentWord(ctx)}` : percentWord(ctx)
      figures.push({ ...w, edge: f, y: clearOf(f, w.x, w.at, totalOf('ctx', text), Math.max) + fs * 0.75 + CLEAR, kind: 'ctx', text, color: edge })
    }
  }
  if (week) {
    const used = clamp(week.used)
    const share = shares.week ?? 0
    const base = weekBase(share)
    const f = crestOf(base, fold)
    const h = heat(used, 100)
    const crest = heated(p, p.warm, h)
    // past 70% the week's body draws back to the outer parts, and only its rim crosses the column: a nearly spent
    // week, which lasts days, is a red line across the newest reply, not a red fog under it
    const midCap = 0.9 * smooth(65, 85, used)
    curtain({ id: 'week', f, back: crestBackOf(base, fold), dir: -1, len: 1070 - base, tau: 40 + 0.1 * (1000 - base), bodyColor: light ? p.warm : mix(p.warm, crest, 0.4), farColor: mix(p.warm, p.deep, light ? 0.5 : 0.65), edgeColor: light ? crest : mix(crest, p.ink, 0.15), bodyShare: 0.68 + 0.32 * share, edgeShare: 0.82 + 0.18 * share, seed: 5, rayDepth: light ? 0.7 : 0.75, count: 5 / S, blurY: light ? 4 : 7, midCap })
    notches += notch(q => crestOf(weekBase(q), fold), light ? p.warm : mix(p.warm, p.ink, 0.15), tickOpacity)
    const hasReset = isShown('reset')
    // the reset as the word handed in, written as it stands, never worked out from the minutes left: no word, no line
    const reset = hasReset ? (week.resetsWord ?? '') : ''
        for (const w of where) {
      const text = labels === 'words' && !w.isGap ? `week ${percentWord(used)}` : percentWord(used)
      // the reset in words, on its own quiet line over the figure at the edge copies: on the figure's line it would
      // run onto the words in a narrow window, over it it is shorter than the figure's line and fits wherever that does
      figures.push({ ...w, edge: f, y: clearOf(f, w.x, w.at, totalOf('week', text), Math.min) - fs * 0.15 - CLEAR, kind: 'week', text, reset: reset && !w.isGap ? reset : '', color: crest })
    }
  }
  // Keep each pair apart (at their furthest the two edges are close; the week's reset line over its figure needs a
  // line more), under the title bar, and out of the composer's band: the gap copy would meet the block's left end in
  // a wide window with the pane open, so it stays above 77%; the edge copies are beside the composer in the wide
  // windows, but in the narrow one the block starts at 12% of the width and 84% of the height, where a left week copy
  // ends, so they stay above 83% (a low week's ray then runs further down to its crest, which it is there to do).
  for (const w of where) {
    const c = figures.find(l => l.kind === 'ctx' && l.x === w.x)
    const k = figures.find(l => l.kind === 'week' && l.x === w.x)
    const apart = fs * (k?.reset ? 2.75 : 1.7)
    const lowest = w.at === 'left' && w.span[1] > 17 ? 770 : 830
    if (k) k.y = Math.min(k.y, lowest)
    if (c) c.y = Math.max(c.y, 62)
    if (c && k && k.y - c.y < apart) {
      const mid = clamp((c.y + k.y) / 2, 62 + apart / 2, lowest - apart / 2)
      c.y = mid - apart / 2
      k.y = mid + apart / 2
    }
  }

  // The marks: a speech bubble for this conversation; for the week a strip of seven day cells, all alike. The reset
  // reaches a scene as a fixed word, not as a time left, so the cells tell no days gone or left: each is drawn as the
  // cells were drawn when no reset was told, a solid cell at half strength, and the word on the edge copies tells it.
  const markOf = (kind: Figure['kind'], x: number, y: number, s: number, color: string) => {
    if (kind === 'ctx') {
      const w = s
      const h = s * 0.74
      const r = s * 0.2
      return `<path d="M${n(x + r)},${n(y - h / 2)}H${n(x + w - r)}Q${n(x + w)},${n(y - h / 2)} ${n(x + w)},${n(y - h / 2 + r)}V${n(y + h / 2 - r)}Q${n(x + w)},${n(y + h / 2)} ${n(x + w - r)},${n(y + h / 2)}H${n(x + s * 0.42)}L${n(x + s * 0.16)},${n(y + h / 2 + s * 0.28)}L${n(x + s * 0.2)},${n(y + h / 2)}H${n(x + r)}Q${n(x)},${n(y + h / 2)} ${n(x)},${n(y + h / 2 - r)}V${n(y - h / 2 + r)}Q${n(x)},${n(y - h / 2)} ${n(x + r)},${n(y - h / 2)}Z" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="${n(s * 0.11)}" stroke-linejoin="round"/>`
    }
    // seven cells with gaps wide enough to count them
    const cw = s * CELL
    const gap = s * CELL_GAP
    const ch = s * 0.86
    let cells = ''
    for (let i = 0; i < 7; i++) {
      const cx = x + i * (cw + gap)
      cells += `M${n(cx)},${n(y - ch / 2)}h${n(cw)}v${n(ch)}h${n(-cw)}Z`
    }
    return `<path d="${cells}" fill="${color}" fill-opacity="0.5"/>`
  }
  // Each copy is a box of its own that holds all it draws (the app draws nothing outside a nested svg's box): its
  // anchor (the figure's baseline, where the copy starts on the left or ends on the right) lies at the copy's place,
  // and the box reaches as far each way as the copy draws, its ray included. A unit is a thousandth of the window's
  // shorter side, as the scene's own figures have always been: the box is as many tenths of a percent of the width
  // wide as it is units, and as many of the height high, so `meet` scales it by the shorter side.
  let drawn = ''
  let hasGap = false
  if (labels !== 'off') {
    figures.forEach((l, i) => {
      // the edge's color (the context's has whitened toward the ink already), a little lifted in the dark to read
      const color = light ? l.color : mix(l.color, p.ink, l.kind === 'ctx' ? 0.1 : 0.25)
      const markW = l.kind === 'ctx' ? fs * 0.95 : weekMarkWidth
      const total = totalOf(l.kind, l.text)
      const x0 = l.at === 'left' ? 0 : -total
      const tx = x0 + markW + fs * 0.45
      // the reset's line over the figure, smaller and quieter, starting where the figure starts (or ending where it ends)
      const resetLine = l.reset ? `<text x="${n(l.at === 'left' ? tx : 0)}" y="${n(-fs * 1.02)}"${l.at === 'left' ? '' : ' text-anchor="end"'} font-family="monospace" font-size="${n(fs * 0.8)}" fill="${color}" fill-opacity="0.8">${esc(l.reset)}</text>` : ''
      // The ray: one more ray of the curtain, let down from the edge to the figure, lit as the curtain's own rays are.
      // Where it leaves the edge the edge brightens a little (a soft glow in the figure's color, on the edge); the ray
      // is brightest there and fades toward the mark, a broad soft shaft (a taper with a bell of color across it, so
      // its sides are soft without a filter, faded along its length by a mask) round a thin core that still reaches the
      // mark. A long one (a pushed pair, the gap copy held over the composer at a low week) is broader at the edge and
      // fades over most of its length, a shaft of light rather than a stem. Measured at the mark's place across (in the
      // wide windows; in a narrow one it stops a little short of the edge, where the shaft is faintest anyway).
      // Stronger on paper, where a faint wash of color on cream is barely seen.
      let ray = ''
      let reach = 0
      let spread = 0
      const markX = x0 + markW / 2
      const toward = l.kind === 'week' ? 1 : -1
      const from = l.kind === 'week' ? fs * 0.14 : -fs * 0.76
      const at = l.edge(l.x * 10 + markX * WIDE_SIDE) - l.y
      const length = (at - from) * toward
      if (length > 2) {
        const id = `sk-ray-${i}`
        const into = 3
        const end = at + toward * into
        const isLong = clamp((length - fs * 2) / (fs * 5), 0, 1)
        // never more than 3 units before the copy's own start, where a docked sidebar's edge comes to the gap copy
        const room = markX - x0 + 3
        const foot = Math.min(fs * (0.45 + 0.75 * isLong), room)
        const halo = Math.min(foot * 1.5, room)
        const tip = fs * 0.1
        const [shaft, core, glow] = light ? [0.8, 0.85, 0.42] : [0.95, 0.8, 0.45]
        const e = into / (length + into)
        const stop = (offset: number, strength: number, hue = color) => `<stop offset="${n(offset * 100)}%" stop-color="${hue}" stop-opacity="${op(strength)}"/>`
        // the shaft: a taper from the edge to the mark, its sides soft (a bell of color across it) and its length
        // fading by a mask of one gradient
        const [top, bottom] = [Math.min(end, from), Math.max(end, from)]
        ray =
          `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${n(end)}" x2="0" y2="${n(from)}">${stop(0, 0.5, '#fff')}${stop(e, 1, '#fff')}${stop(e + (1 - e) * (0.45 - 0.25 * isLong), 0.3, '#fff')}${stop(1, 0.06, '#fff')}</linearGradient>` +
          `<mask id="${id}-m" maskUnits="userSpaceOnUse" x="${n(markX - foot - 1)}" y="${n(top - 1)}" width="${n(2 * foot + 2)}" height="${n(bottom - top + 2)}"><rect x="${n(markX - foot - 1)}" y="${n(top - 1)}" width="${n(2 * foot + 2)}" height="${n(bottom - top + 2)}" fill="url(#${id})"/></mask>` +
          `<linearGradient id="${id}-x">${stop(0, 0)}${stop(0.3, 0.3)}${stop(0.5, 1)}${stop(0.7, 0.3)}${stop(1, 0)}</linearGradient>` +
          `<linearGradient id="${id}-c" gradientUnits="userSpaceOnUse" x1="0" y1="${n(end)}" x2="0" y2="${n(from)}">${stop(0, core * 0.3)}${stop(e, core)}${stop(e + (1 - e) * 0.5, core * (0.6 - 0.3 * isLong))}${stop(1, core * (0.35 - 0.2 * isLong))}</linearGradient>` +
          `<radialGradient id="${id}-g">${stop(0, glow)}${stop(0.45, glow * 0.35)}${stop(1, 0)}</radialGradient>` +
          `<ellipse cx="${n(markX)}" cy="${n(at)}" rx="${n(halo)}" ry="${n(fs * 0.5)}" fill="url(#${id}-g)"/>` +
          `<path d="M${n(markX - foot)},${n(end)}L${n(markX + foot)},${n(end)}L${n(markX + tip)},${n(from)}L${n(markX - tip)},${n(from)}Z" fill="url(#${id}-x)" fill-opacity="${op(shaft)}" mask="url(#${id}-m)"/>` +
          `<path d="M${n(markX)},${n(end)}V${n(from)}" stroke="url(#${id}-c)" stroke-width="${n(fs * 0.08)}"/>`
        reach = Math.max(Math.abs(end), Math.abs(at) + fs * 0.5) + 1
        spread = halo + 1
      }
      const inner =
        ray +
        markOf(l.kind, x0, -fs * 0.34, fs * (l.kind === 'ctx' ? 0.95 : 1), color) +
        `<text x="${n(tx)}" y="0" font-family="monospace" font-size="${n(fs)}" fill="${color}">${esc(l.text)}</text>` +
        resetLine
      // as far up as the reset's line (or the mark's top) and down as the descenders and the bubble's tail, with the
      // ray; the same each way, so the anchor is the box's middle and `meet` keeps it there in a narrow window
      const half = Math.max(l.reset ? fs * 1.75 : fs * 0.85, fs * 0.45, reach) + 3
      // across, the copy and the edge's glow where the ray leaves it (wider than the bubble, about the mark's middle)
      const left = Math.min(l.at === 'left' ? -3 : -total - 3, markX - spread)
      const wide = Math.max(l.at === 'left' ? total + 4 : 5, markX + spread) - left
      // An edge copy's box ends before the narrow window's column (it runs from 15% to 86% of the width there), so at
      // the larger sizes `meet` draws the copy a little smaller in that window rather than over the first letters.
      const room = l.isGap ? wide / 10 : Math.min(wide / 10, l.at === 'left' ? 12.6 : 11.6)
      const box = `x="${n(l.at === 'left' ? l.x + left / 10 : l.x + (left + wide) / 10 - room)}%" y="${n((l.y - half) / 10)}%" width="${n(room)}%" height="${n((2 * half) / 10)}%" viewBox="${n(left)} ${n(-half)} ${n(wide)} ${n(2 * half)}" preserveAspectRatio="${l.at === 'left' ? 'xMin' : 'xMax'}YMid meet" opacity="${op(light ? 0.95 : 0.9)}"`
      // a copy between the ends carries the class the width rule leaves out
      if (l.isGap) hasGap = true
      drawn += `<g class="sk-label"${faded < 1 ? ` opacity="${op(faded)}"` : ''}><svg${l.isGap ? ` class="${GAP_CLASS}"` : ''} ${box}>${inner}</svg></g>`
    })
  }
  // a window can be a part of a pixel wide, so the rule reaches to just under the width the copy shows from
  const gapRule = hasGap ? `<style>@media (max-width: ${GAP_FROM - 0.02}px){.${GAP_CLASS}{display:none}}</style>` : ''

  const sky = light
    ? `<linearGradient id="sk-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.deep}" stop-opacity="0.5"/><stop offset="0.5" stop-color="${p.ground}" stop-opacity="0"/><stop offset="1" stop-color="${p.deep}" stop-opacity="0.35"/></linearGradient>`
    : `<linearGradient id="sk-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.deep}" stop-opacity="0.35"/><stop offset="0.5" stop-color="${p.ground}" stop-opacity="0"/><stop offset="1" stop-color="${p.deep}" stop-opacity="0.3"/></linearGradient>`
  defs += sky
  // The curtains drift sideways together, slowly and a short way, from their resting place and back. Where the system
  // asks for less motion they stand still at rest: the last rule stops every element marked as moving.
  const style = `<style>.sk-drift{animation:sk-drift 23s ease-in-out infinite alternate}@keyframes sk-drift{from{transform:translateX(0)}to{transform:translateX(9px)}}@media (prefers-reduced-motion: reduce){.sk-move{animation:none}}</style>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">${style}<svg width="100%" height="100%" viewBox="0 0 1000 1000" preserveAspectRatio="none"><defs>${defs}</defs><rect x="-10" y="-10" width="1020" height="1020" fill="${p.ground}"/><rect x="-10" y="-10" width="1020" height="1020" fill="url(#sk-sky)"/><g class="sk-drift sk-move">${body}</g>${notches}</svg>${gapRule}${drawn}</svg>`
}
