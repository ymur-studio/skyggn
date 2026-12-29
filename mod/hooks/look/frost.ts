// frost: Ginnungagap, rime and ember. A glacier shelf stands on the left for the session's context and a bank of flame
// burns on the right for the week, each a lit crest at its own height with a glow falling away under it, and bare
// ground between them: the gap. Ice is angular and fire is round, so equal levels never join into one skyline. Each
// crest is clear at the window's edge and loses its lines toward the gap, where the words most often lie.
//
// The figures are not this picture's to place: `meta.ownPlace` hands them to the shared layer (./place), at the foot,
// also when a person asks for the idea's own place. Under each spot there the picture yields softly.
//
// The rime under the ice's edge is part of this picture, so it is there with no shader and stands with its own figure.
// A shader over it (../shade/frost.ts) repeats some numbers of this file, each named there for what it copies: the two of
// `heightOf` (LOW, RISE), TILT and END, the two levels across (iceAt, fireAt), `spread`, the corners of the shelf's top
// (FIRST_CORNER, liftOf, stretchOf, CORNERS), how deep the rime reaches (RIME_DEEP), and uprights with no spire on them
// (CLEAR_ICE, CLEAR_FIRE, CLEAR_NEAR, CLEAR_FAR, CLEAR_STEP).
import { heat, heated, clamp, n, op, isLight, compactAt, knobsOf } from './kit'
import type { Data, Marks, Options, SceneMeta } from './kit'

const partsOf = (system: string, tools: string, memory: string, skills: string, mcp: string, agents: string, cool: string) => ({ system, tools, memory, skills, mcp, agents, messages: cool, context: cool })

export const meta: SceneMeta<'frost'> = {
  key: 'frost',
  name: 'Ginnungagap · rime and ember',
  details: ['reset', 'five'],
  ownPlace: 'foot',
  palette: {
    dark: {
      ground: '#060a10', deep: '#101c27', ink: '#e4f3fb', cool: '#4cc4ff', warm: '#ff9a3c', near: '#ff6a2c', alarm: '#ff3a5c', workflow: '#b9a2ff',
      states: { running: '#8fdcff', quiet: '#ffab5e', failed: '#ff4f6d', done: '#8ff0c4', ended: '#8fa0b0' },
      families: { opus: '#b9a2ff', sonnet: '#8fdcff', haiku: '#8ff0c4', fable: '#8aa6ff', other: '#8fa0b0' },
      parts: partsOf('#8aa6ff', '#5fc8e0', '#b9a2ff', '#8ff0c4', '#8fa0b0', '#9aa4d8', '#96e2ff'),
    },
    light: {
      ground: '#f4f0e6', deep: '#e3dccd', ink: '#1a232b', cool: '#1e5f86', warm: '#b8571a', near: '#b23d16', alarm: '#a8173c', workflow: '#6a46b8',
      states: { running: '#1e5f86', quiet: '#a3501c', failed: '#a8173c', done: '#2f7556', ended: '#66707a' },
      families: { opus: '#6a46b8', sonnet: '#1e5f86', haiku: '#2f7556', fable: '#3b55c9', other: '#66707a' },
      parts: partsOf('#3b55c9', '#16808f', '#6a46b8', '#2f7556', '#66707a', '#5f6aa8', '#1e5f86'),
    },
  },
}

// Color by luminance: a dark half scales a color down to a luminance, a light half mixes it into the paper.
type Rgb = [number, number, number]
const rgb = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
const each = (c: Rgb, f: (v: number, lane: 0 | 1 | 2) => number): Rgb => [f(c[0], 0), f(c[1], 1), f(c[2], 2)]
const hexOf = (c: Rgb) => `#${c.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`
const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
const lum = (c: Rgb) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
const mix = (a: Rgb, b: Rgb, t: number): Rgb => each(a, (v, i) => v + (b[i] - v) * t)
function toLum(color: string, ground: string, target: number, light: boolean): string {
  const c = rgb(color)
  const g = rgb(ground)
  const sat = (q: Rgb, k: number) => { const m = (q[0] + q[1] + q[2]) / 3; return each(q, v => Math.max(0, m + (v - m) * k)) }
  const at = (t: number) => (light ? sat(mix(g, c, t), 1 + 0.6 * t) : sat(each(c, v => v * t), 1.25))
  let low = 0
  let high = 1
  for (let i = 0; i < 22; i++) {
    const m = (low + high) / 2
    const l = lum(at(m))
    if (light ? l > target : l < target) low = m
    else high = m
  }

  return hexOf(at(low))
}
// A few fixed, uneven numbers (no random: the picture is pure), read round and round.
const spread = (count: number, seed: number) => (i: number) => (((i % count) + 1) * 0.618034 + seed) % 1

// The two marks, about (0, 0) in the shared layer's 20-unit square: a rime star of six barbed arms, and a flame with a
// second, lower lick split off by a notch, so it is never taken for a drop.
function rime(r: number): string {
  let d = ''
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 2 + (k * Math.PI) / 3
    const [ux, uy] = [Math.cos(a), -Math.sin(a)]
    d += `M0 0L${n(ux * r)} ${n(uy * r)}`
    for (const s of [-1, 1]) {
      const b = a + s * 0.85
      d += `M${n(ux * r * 0.58)} ${n(uy * r * 0.58)}L${n(ux * r * 0.58 + Math.cos(b) * r * 0.36)} ${n(uy * r * 0.58 - Math.sin(b) * r * 0.36)}`
    }
  }

  return d
}
export const marks: Marks = {
  context: { d: rime(9), stroke: 1.8 },
  week: [
    { d: 'M1.1 -9.1C2.8 -5.2 6.6 -2.5 6.6 2.5C6.6 6.6 3.6 9.1 0 9.1C-3.6 9.1 -6.6 6.6 -6.6 3C-6.6 0.3 -5.5 -1.9 -4.4 -4.7C-3.6 -1.9 -2.8 -0.3 -1.4 0.8C-1.7 -3 -0.8 -6.3 1.1 -9.1Z', stroke: 1.5 },
    'M0.3 0.8C1.7 2.8 3 4.1 2.8 6.1C2.5 7.4 1.4 8 0.3 8C-0.9 8 -1.9 7.4 -2.2 6.1C-2.5 4.4 -1.1 2.8 0.3 0.8Z',
  ],
}

/**
 * The shares, 0 to 1, this picture draws its two levels at, each by the whole percent the labels write: how high the ice
 * stands, against the line where the conversation compacts, and how high the fire, against the whole week. A level not
 * told is left out. `draw` reads them here and works out none of its own.
 */
export function levels(data: Data): { context?: number; week?: number } {
  const week = data.windows.find(w => w.kind === 'seven_day' && Number.isFinite(w.used))

  return {
    ...(typeof data.context === 'number' && Number.isFinite(data.context) ? { context: clamp(Math.round(clamp(data.context)) / compactAt(data), 0, 1) } : {}),
    ...(week ? { week: Math.round(clamp(week.used)) / 100 } : {}),
  }
}

// Both realms, in a box 1000 by 1000 stretched to the window: how far each reaches from its edge, over how much of
// that it fades out, and how much its crest leans from the window's edge down to the gap.
const END = 470
const FADE = 150
const TILT = 45
// A crest is drawn in up to three softnesses: crisp, blended, lost. Words can lie almost anywhere, as panels are opened and
// dragged, so only the outermost strip of the ice is crisp, out where no arrangement brings them: whole to CRISP from the
// window's edge and gone at CRISP_END, and less in a window narrower than SLIM CSS pixels, where an open pane pushes the
// words further out (a width rule of the picture). The fire has no crisp strip. What is blended has no step a letter
// could catch on; it goes over into the lost one between BLENDED and BLENDED_END.
const CRISP = 100
const CRISP_END = 165
const SLIM = 2200
const SLIM_CRISP = 40
const SLIM_CRISP_END = 75
const BLENDED = 215
const BLENDED_END = 330
// How far in from its own edge of the window the rime hangs.
const RIME_TO = 212
// The height of a level: a stub at nothing, just under the title strip at the limit.
const heightOf = (share: number) => 935 - 835 * share

const line = (d: string, color: string, width: number, strength = 1, more = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(width)}"${strength < 1 ? ` stroke-opacity="${op(strength)}"` : ''}${more}/>`

export function draw(data: Data, options: Options): string {
  const { place, copies } = knobsOf(options)
  const p = options.palette
  const light = isLight(p)
  const paper = lum(rgb(p.ground))
  // A luminance asked for: by night the first number, capped under what words can stand; by day the second.
  const T = (dark: number, day: number) => (light ? Math.min(day, paper) : Math.min(0.066, dark))
  const week = data.windows.find(w => w.kind === 'seven_day' && Number.isFinite(w.used))
  const context = typeof data.context === 'number' && Number.isFinite(data.context) ? Math.round(clamp(data.context)) : undefined
  const shares = levels(data)
  const isAlone = week === undefined
  let defs = ''
  let body = ''

  const stops = (list: [at: number, color: string, strength: number][]) => list.map(([at, color, strength]) => `<stop offset="${n(at)}%" stop-color="${color}" stop-opacity="${op(strength)}"/>`).join('')
  // A mask across the width: [place, strength] pairs, and other pairs for a slim window.
  const across = (id: string, list: [number, number][], slim?: [number, number][]) => {
    const fade = (name: string, pairs: [number, number][]) => `<linearGradient id="${name}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1000" y2="0">${stops(pairs.map(([at, s]) => [at / 10, '#fff', s]))}</linearGradient>`
    // A little past the foot, for the last row of a window of an odd height.
    const sheet = (name: string, rule = '') => `<rect${rule} width="1000" height="1010" fill="url(#${name})"/>`
    defs += fade(`${id}-g`, list) + (slim ? fade(`${id}-s`, slim) : '') +
      `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1010">${slim ? sheet(`${id}-g`, ' class="sk-frost-wide"') + sheet(`${id}-s`, ' class="sk-frost-slim"') : sheet(`${id}-g`)}</mask>`
  }
  // In the picture's own color space: a blur's default one has too few steps in the dark, and a wash comes out in bands.
  const blur = (id: string, wide: number, tall: number, top: number) => {
    defs += `<filter id="${id}" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse" x="-60" y="${n(top)}" width="1120" height="${n(1060 - top)}"><feGaussianBlur stdDeviation="${wide} ${tall}"/></filter>`
  }
  // One realm: its glow, and its shape in each softness, let through by a mask of its own. The shape is written once and
  // drawn from there. `fine` is the ice's rime; only a realm that has it has a crisp strip.
  const realm = (side: 'l' | 'r', yb: number, glow: string, shape: string, fine: string, reach: number) => {
    const top = Math.max(-60, yb - 330)
    // From one softness to the next. Where both are drawn they lie one over the other, so the softer one is stronger there
    // than the sharper one's rest: for a wash of 0.7 the two then come to the same wash, with no seam. Alone, the ice
    // stands at both edges of the window.
    const MEET = [0, 0.25, 0.5, 0.75, 1]
    const sharper = (from: number, to: number) => MEET.map((k): [number, number] => [from + (to - from) * k, 1 - k])
    const softer = (from: number, to: number) => MEET.map((k): [number, number] => [from + (to - from) * k, k / (0.3 + 0.7 * k)])
    const isBoth = reach >= 1000
    const laid = (list: [number, number][]): [number, number][] => {
      const isOpen = list[list.length - 1]?.[1] !== 0
      const half: [number, number][] = isOpen && !isBoth ? [...list, [reach - FADE, 1], [reach, 0]] : list
      const far = half.map(([at, s]): [number, number] => [1000 - at, s]).reverse()

      return isBoth ? [...half, ...far] : side === 'l' ? half : far
    }
    const layer = (name: string, wide: number, tall: number, inside: string) => {
      blur(`sk-${side}-${name}-b`, wide, tall, top)

      return `<g filter="url(#sk-${side}-${name}-b)">${inside}</g>`
    }
    defs += `<g id="sk-${side}-shape">${shape}</g>` + (fine ? `<g id="sk-${side}-fine">${fine}</g>` : '')
    const drawn = `<use href="#sk-${side}-shape"/>`
    const rime = `<use href="#sk-${side}-fine"/>`
    // The blended one stands between the crisp strip and the lost one, or from the window's edge on.
    const blended = (list: [number, number][]) => laid([...list, ...sharper(BLENDED, BLENDED_END)])
    across(`sk-${side}-reach`, laid([[0, 1]]))
    across(`sk-${side}-lost`, laid(softer(BLENDED, BLENDED_END)))
    if (fine) across(`sk-${side}-mid`, blended(softer(CRISP, CRISP_END)), blended(softer(SLIM_CRISP, SLIM_CRISP_END)))
    else across(`sk-${side}-mid`, blended([]))
    body +=
      `<g mask="url(#sk-${side}-reach)">${layer('halo', light ? 5 : 8, light ? 10 : 16, glow)}</g>` +
      `<g mask="url(#sk-${side}-lost)">${layer('far', 7, 14, drawn)}</g>` +
      `<g mask="url(#sk-${side}-mid)">${layer('soft', fine ? 3.6 : 2.1, fine ? 7 : 4.6, drawn)}${fine ? layer('hoar', 1.7, 3.4, rime) : ''}</g>`
    if (!fine) return
    across(`sk-${side}-clear`, laid(sharper(CRISP, CRISP_END)), laid(sharper(SLIM_CRISP, SLIM_CRISP_END)))
    body += `<g mask="url(#sk-${side}-clear)">${layer('near', light ? 1 : 0.9, light ? 2 : 1.8, drawn)}${layer('fine', 0.25, 0.5, rime)}</g>`
  }
  // A slant about a place across, for a gradient that leans as its crest does.
  const leaned = (lean: number, middle: number) => `matrix(1 ${Math.round(lean * 1000) / 1000} 0 1 0 ${n(-lean * middle)})`
  // The glow under a crest: deepest at the crest, falling away under it, thin at the window's foot. Leaned as the
  // crest is, so nothing in it runs level with a line of text.
  // `lit` is its color at the crest itself, for some 25 units down.
  const fall = (id: string, yb: number, lean: number, middle: number, lit: string, color: string, low: string) => {
    const y1 = yb - 40
    const at = (y: number) => clamp((y - y1) / (1000 - y1), 0, 1) * 100
    defs += `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${n(y1)}" x2="0" y2="1000" gradientTransform="${leaned(lean, middle)}">` +
      stops([[at(yb - 4), lit, light ? 0.9 : 0.95], [at(yb + 25), color, light ? 0.8 : 0.88], [at(yb + 60), color, light ? 0.62 : 0.72], [at(yb + 190), low, light ? 0.3 : 0.42], [100, low, light ? 0.1 : 0.18]]) + '</linearGradient>'
  }

  // ---- the ice: the session's context ----
  if (context !== undefined) {
    const s = shares.context ?? 0
    const h = heat(context, compactAt(data))
    const yb = heightOf(s)
    const reach = isAlone ? 1000 : END
    const base = (x: number) => yb - TILT * (clamp(1 - x / reach, 0, 1) - 0.5)
    // The ice keeps its hue; only its lit edge whitens toward compaction, with a thin alarm thread at the very end.
    const lit = light ? p.cool : hexOf(mix(rgb(p.cool), rgb('#ffffff'), 0.4 * h))
    // Quiet on a low shelf, at its strongest on a high one.
    const edgeColor = toLum(lit, p.ground, T(0.022 + 0.05 * s, 0.56 - 0.2 * s), light)
    const face = toLum(p.cool, p.ground, T(0.032, 0.52), light)
    const wash = toLum(p.cool, p.ground, T(0.017, 0.62), light)
    fall('sk-l-fall', yb, TILT / reach, reach / 2, toLum(p.cool, p.ground, T(0.034 + 0.016 * s, 0.5 - 0.05 * s), light), face, wash)

    // The shelf's top: long facets, each its own slope, that meet in low broken corners. It has no sheer step.
    const [lengths, lifts] = [spread(40, 0.21), spread(40, 0.67)]
    const corners: [x: number, y: number][] = []
    for (let x = -12, i = 0; x < reach + 60; i++) {
      corners.push([x, base(x) - 3 - 13 * lifts(i) ** 1.3])
      x += i % 3 === 1 ? 14 + 16 * lengths(i) : 38 + 56 * lengths(i)
    }
    const topAt = (x: number) => {
      const next = Math.max(1, corners.findIndex(one => one[0] >= x))
      const [[ax, ay], [bx, by]] = [corners[next - 1] ?? [0, 0], corners[next] ?? [1, 0]]

      return ay + ((by - ay) * (x - ax)) / (bx - ax)
    }
    const edge = `M${corners.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}`
    const end = corners[corners.length - 1]?.[0] ?? reach

    // The rime: ferns that hang from the edge in the margins, close enough to grow into one another, longer on a high
    // shelf. They are reckoned in the points of a wide window, two of them to a unit across for each one down. They are
    // crisp only where the crisp drawing is, at the window's edge; nearer the words they lie in the blurred layers.
    // None hangs where a label stands at that height: crisp barbs and small letters do not go together.
    const isUnderLabel = (x: number, out: number) =>
      ((place === 'top' || place === 'split') && yb < 265 && (out < 108 || (x > 142 && x < 222))) || ((place === 'foot' || place === 'split') && yb > 815 && out < 108)
    const [r1, r2, r3, r4] =[spread(97, 0.37), spread(89, 0.11), spread(83, 0.73), spread(79, 0.29)]
    const hanging = (from: number, to: number, out: (x: number) => number) => {
      let d = ''
      for (let k = 0, x = from; x < to; k++, x += 4.6 + 2.2 * r4(k)) {
        const lean = 0.6 * Math.sin(x * 0.07) + (r2(k) - 0.5) * 0.5
        const tall = (15 + 16 * r1(k) + 60 * r3(k) ** 3) * (0.42 + 0.68 * s) * clamp((RIME_TO - out(x)) / 55, 0, 1)
        if (tall < 7 || isUnderLabel(x, out(x))) continue
        const [ux, uy] = [Math.sin(lean) / 1.7, Math.cos(lean) / 0.84]
        const [vx, vy] = [Math.cos(lean) / 1.7, -Math.sin(lean) / 0.84]
        // From just under the lit edge, so a hand can take the rime away and leave the edge.
        const y = topAt(x) + 4
        d += `M${n(x)} ${n(y)}l${n(ux * tall)} ${n(uy * tall)}`
        // A pair of barbs every few points down the stem, each pointing on toward the tip, shorter as the stem thins.
        for (let u = 4 + 3 * r4(k + 7), j = k; u < tall - 4; u += 5.4, j++) {
          const long = Math.min(8.5, 0.26 * (tall - u) + 1.2) * (0.6 + 0.4 * r2(j))
          const [lx, ly] = [ux * (u + long * 0.64), uy * (u + long * 0.64)]
          const [sx, sy] = [vx * long * 0.77, vy * long * 0.77]
          d += `M${n(x + lx - sx)} ${n(y + ly - sy)}L${n(x + ux * u)} ${n(y + uy * u)}L${n(x + lx + sx)} ${n(y + ly + sy)}`
        }
      }

      return d
    }
    const ferns = hanging(2, RIME_TO, x => x) + (isAlone ? hanging(1000 - RIME_TO, 998, x => 1000 - x) : '')
    const hoar = toLum(light ? p.cool : hexOf(mix(rgb(p.cool), rgb('#ffffff'), 0.18)), p.ground, light ? 0.3 - 0.08 * s : 0.1 + 0.13 * s, light)
    defs += `<linearGradient id="sk-l-rime" gradientUnits="userSpaceOnUse" x1="0" y1="${n(yb - 16)}" x2="0" y2="${n(yb + 118)}" gradientTransform="${leaned(TILT / reach, reach / 2)}">${stops([[0, hoar, light ? 0.8 : 0.85], [45, hoar, light ? 0.6 : 0.5], [100, hoar, 0.12]])}</linearGradient>`

    // Spires stand out of the shelf, slim and pointed, alone or in twos and threes. The tallest group stands at 18%,
    // which shows in every arrangement of a wide window. Each is lit on the side that faces the gap.
    const groups: [number, number[]][] = isAlone
      ? [[66, [48, 84]], [180, [66, 104, 146, 72]], [300, [58, 92]], [470, [74]], [640, [60, 100, 44]], [818, [70, 138, 98, 52]], [934, [82, 50]]]
      : [[66, [48, 84]], [180, [66, 104, 146, 72]], [296, [58, 92]], [392, [50]]]
    const [us, vs] = [spread(24, 0.53), spread(24, 0.11)]
    let prisms = ''
    let edges = ''
    let ridges = ''
    let k = 0
    for (const [middle, talls] of groups) {
      let from = middle - (talls.length - 1) * 10
      for (const asked of talls) {
        const [u, v] = [us(k), vs(k)]
        k++
        const w = 10 + 8 * u
        const bx = from + w / 2
        from += w * 0.9
        const by = topAt(bx) + 6
        // Shorter on a low shelf, and never into the title strip.
        const tall = Math.min(asked * (0.42 + 0.58 * Math.min(1, (1000 - yb) / 420)), by - 74)
        const lean = (v - 0.5) * 16
        const [tx, ty] = [bx + lean, by - tall]
        const [lx, ly] = [bx - w / 2 + lean * 0.7, ty + tall * (0.2 + 0.08 * u)]
        const [rx, ry] = [bx + w / 2 + lean * 0.7, ty + tall * (0.24 - 0.08 * v)]
        prisms += `M${n(bx - w / 2)} ${n(by)}L${n(lx)} ${n(ly)}L${n(tx)} ${n(ty)}L${n(rx)} ${n(ry)}L${n(bx + w / 2)} ${n(by)}Z`
        const isRightLit = !isAlone || middle < 500
        const left = `M${n(bx - w / 2)} ${n(by - tall * 0.3)}L${n(lx)} ${n(ly)}L${n(tx)} ${n(ty)}`
        const right = `M${n(tx)} ${n(ty)}L${n(rx)} ${n(ry)}L${n(bx + w / 2)} ${n(by - tall * 0.3)}`
        edges += isRightLit ? right : left
        ridges += `M${n(tx)} ${n(ty)}L${n(bx + lean * 0.2)} ${n(by - tall * 0.12)}${isRightLit ? left : right}`
      }
    }
    // Two slanting fissures of light in the body of the ice: long, faint, angular.
    const cracks = [[96, 34, 60, 150], [236, 40, -44, 170]].map(([x = 0, y = 0, dx = 0, dy = 0]) => `M${n(x)} ${n(base(x) + y)}L${n(x + dx * 0.4)} ${n(base(x) + y + dy * 0.36)}L${n(x + dx * 0.3)} ${n(base(x) + y + dy * 0.52)}L${n(x + dx)} ${n(base(x) + y + dy)}`).join('')
    const alarm = clamp((s - 0.95) / 0.04, 0, 1)
    defs += `<linearGradient id="sk-l-prism" x1="0" y1="0" x2="1" y2="0">${stops([[0, face, light ? 0.35 : 0.3], [100, face, light ? 0.8 : 0.9]])}</linearGradient>`
    const mass = `<path d="M-60 1060L-60 ${n(topAt(0))}L${edge.slice(1)}L${n(end)} 1060Z" fill="url(#sk-l-fall)"/><path d="${prisms}" fill="url(#sk-l-prism)"/>`
    const outline = line(edge + edges, edgeColor, (light ? 2.4 : 2.2) + 0.9 * s, 1, ' stroke-linejoin="miter"') +
      (alarm > 0 ? line(edge, toLum(p.alarm, p.ground, light ? 0.3 : 0.06, light), 1.2, alarm) : '')
    realm(
      'l',
      yb,
      line(edge + edges, toLum(p.cool, p.ground, T(0.03, 0.62), light), light ? 7 : 15, light ? 0.35 : 0.75),
      mass + line(ridges, edgeColor, light ? 1.5 : 1.1, light ? 0.5 : 0.4) + line(cracks, edgeColor, light ? 1.6 : 1.4, light ? 0.22 : 0.2) + outline,
      ferns ? `<path d="${ferns}" fill="none" stroke="url(#sk-l-rime)" stroke-width="0.7" stroke-linejoin="bevel"/>` : '<path d="M0 0"/>',
      reach,
    )
  }

  // ---- the fire: the week ----
  if (week) {
    const s = shares.week ?? 0
    const used = 100 * s
    const h = heat(used, 100)
    const yb = heightOf(s)
    const base = (x: number) => yb - TILT * (clamp((x - (1000 - END)) / END, 0, 1) - 0.5)
    // It warms from the moment the pane does, but slowly: orange at 90, red only in the last few points. The glow
    // under the crest warms half as far.
    const far = used < 95 ? 0.5 + 0.25 * h : 0.75 + 0.25 * clamp((used - 95) / 5, 0, 1)
    const hue = heated(p, p.warm, h > 0 ? 0.5 + (far - 0.5) * 0.5 : 0)
    const hot = heated(p, p.warm, h > 0 ? far : 0)
    const core = toLum(light ? hot : hexOf(mix(rgb(hot), rgb('#ffffff'), 0.12 * h)), p.ground, T(0.028 + 0.04 * s, 0.5 - 0.1 * s), light)
    const face = toLum(hue, p.ground, T(0.032, 0.58), light)
    const wash = toLum(hue, p.ground, T(0.015, 0.7), light)
    const lean = -TILT / END
    const middle = 1000 - END / 2
    fall('sk-r-fall', yb, lean, middle, face, face, wash)
    // The licks grow with the level: a low ember line at 10%, a bank at 90.
    const grow = 0.4 + 0.6 * s
    // Under the title strip there is less room, so the licks thin out lower there and none ends in a cut tip.
    const up = Math.min(108 * grow, yb - 45)
    const upward = (id: string, high: number, low: number, color: string, list: [number, number][]) => {
      defs += `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${n(yb - high)}" x2="0" y2="${n(yb + low)}" gradientTransform="${leaned(lean, middle)}">${stops(list.map(([at, strength]) => [at, color, strength]))}</linearGradient>`
    }
    upward('sk-r-tongue', up, 80, face, [[0, 0], [(up * 45) / (up + 80), 0.5], [(up * 100) / (up + 80), 1], [100, 1]])
    const near = up * 0.72
    upward('sk-r-core', near, 85, core, [[0, 0], [(near * 50) / (near + 85), 0.4], [(near * 98) / (near + 85), 0.95], [((near + 22) * 100) / (near + 85), 0.5], [100, 0.4]])
    // Under the crest the licks fade out together, by one mask: many faint feet one over another each round up in eight
    // bits, and end in a gray step.
    upward('sk-r-low-g', 0, 88, '#fff', [[0, 1], [12, 0.86], [30, 0.5], [55, 0.17], [78, 0.04], [100, 0]])
    defs += '<mask id="sk-r-low" maskUnits="userSpaceOnUse" x="-60" y="-60" width="1120" height="1120"><rect x="-60" y="-60" width="1120" height="1120" fill="url(#sk-r-low-g)"/></mask>'
    const from = 1000 - END - 50
    // Licks: a round belly low down that draws in to a round tip, bent a little to one side.
    const row = (seed: number, wide: number, tall: number, sink: number, fill: string, strength: number) => {
      const [ws, hs, ls, os] = [spread(50, 0.43 + seed), spread(50, 0.09 + seed), spread(50, 0.77 + seed), spread(50, 0.5 + seed)]
      let d = ''
      for (let x = from + seed * 40, i = 0; x < 1030; i++) {
        const w = wide * (17 + 17 * ws(i))
        const cx = x + w / 2
        x += w * 0.7
        const foot = base(cx) + 12 + sink + 10 * os(i + 7)
        const high = Math.min(tall * grow * (40 + 90 * hs(i) ** 1.7), foot - 70)
        const tip = cx + (ls(i) - 0.5) * w * 1.1
        // Its foot spreads as it goes down, so under the crest the feet run into one glow.
        d += `<path d="M${n(cx - w * 1.3)} ${n(foot + 90)}L${n(cx - w / 2)} ${n(foot + 16)}C${n(cx - w * 0.75)} ${n(foot - high * 0.45)} ${n(tip - w * 0.36)} ${n(foot - high)} ${n(tip)} ${n(foot - high)}` +
          `S${n(cx + w * 0.75)} ${n(foot - high * 0.45)} ${n(cx + w / 2)} ${n(foot + 16)}L${n(cx + w * 1.3)} ${n(foot + 90)}Z" fill-opacity="${op(strength * (0.55 + 0.45 * os(i)))}"/>`
      }

      return `<g fill="${fill}">${d}</g>`
    }
    const bank = `<g mask="url(#sk-r-low)">${row(0.6, 1.2, 1.2, 4, 'url(#sk-r-tongue)', light ? 0.5 : 0.55)}${row(0, 1, 1, 0, 'url(#sk-r-tongue)', light ? 0.7 : 0.75)}${row(0.31, 0.8, 0.62 + 0.2 * h, 6, 'url(#sk-r-core)', light ? 0.8 : 0.9)}</g>`
    // The crest: rounded humps riding the leaned level, each its own length and height.
    const [cs, cb] = [spread(60, 0.17), spread(60, 0.71)]
    let crest = `M${n(from)} ${n(base(from))}`
    let end = from
    for (let j = 0; end < 1040; j++) {
      const length = 32 + 40 * cs(j)
      const bump = 6 + 9 * cb(j)
      const top = end + length * (0.35 + 0.3 * cb(j + 3))
      crest += `Q${n(top)} ${n(base(top) - bump * 2)} ${n(end + length)} ${n(base(end + length))}`
      end += length
    }
    const alarm = clamp((s - 0.95) / 0.04, 0, 1)
    const mass = `<path d="${crest}L${n(end)} 1060L${n(from)} 1060Z" fill="url(#sk-r-fall)"/>`
    const outline = line(crest, core, (light ? 2.2 : 2) + 0.8 * s, light ? 0.75 : 0.85) +
      (alarm > 0 ? line(crest, toLum(p.alarm, p.ground, light ? 0.3 : 0.05, light), 5, (light ? 0.5 : 0.4) * alarm) : '')
    realm(
      'r',
      yb,
      line(crest, toLum(hue, p.ground, T(0.03, 0.64), light), light ? 8 : 18, light ? 0.35 : 0.75),
      mass + bank + outline,
      '',
      END,
    )
  }

  // ---- where the shared labels stand, the picture yields: a soft dimming with no edge under each copy. With one copy
  // asked it does not under the third spot of a place, where none is drawn in any window: the left one at the foot, the
  // right one at the top. ----
  const holes: [number, number, number, number][] = []
  const isOne = copies === 1
  if (place === 'top' || place === 'split') for (const [x0, x1] of ([[-40, 130], [125, 235], [865, 1040]] as const).slice(0, isOne ? 2 : 3)) holes.push([x0, 15, x1, 250])
  if (place === 'foot' || place === 'split') for (const [x0, x1] of ([[-45, 135], [645, 775], [860, 1045]] as const).slice(isOne ? 1 : 0)) holes.push([x0, 815, x1, 1015])
  if (holes.length > 0) {
    const dim = light ? 0.5 : 0.55
    defs += `<radialGradient id="sk-yield-g">${stops([[0, '#000', dim], [50, '#000', dim * 0.9], [100, '#000', 0]])}</radialGradient><mask id="sk-yield" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1010"><rect width="1000" height="1010" fill="#fff"/>` +
      `${holes.map(([x0, y0, x1, y1]) => `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="url(#sk-yield-g)"/>`).join('')}</mask>`
    body = `<g mask="url(#sk-yield)">${body}</g>`
  }

  // A window can be a part of a pixel wide, so the first rule reaches to just under the second.
  const rule = `<style>@media (max-width: ${SLIM - 0.02}px){.sk-frost-wide{display:none}}@media (min-width: ${SLIM}px){.sk-frost-slim{display:none}}</style>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">${rule}<rect width="101%" height="101%" fill="${p.ground}"/><svg width="100%" height="101%" viewBox="0 0 1000 1010" preserveAspectRatio="none"><defs>${defs}</defs>${body}</svg></svg>`
}
