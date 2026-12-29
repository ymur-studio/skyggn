// fimbul: the great winter. The session's context is snow that has settled along the foot of the window: the fuller the
// session, the deeper it lies. The week is firelight on a far ridge behind it: on a night of ice crystals a fire throws a
// tall soft pillar of light straight up, and the more of the week is spent, the taller the pillars stand. The ridge never
// moves and the deepest snow stays under it, so each level is read by itself. Both run on one scale: at equal readings a
// pillar is as tall as the snow is deep. The figures are in the picture: the week's over the head of a pillar, the
// context's in the snow under its crest.
// No snow is drawn in the air: a level is snow that has settled, and falling snow says nothing at rest.
import { heat, clamp, n, op, isLight, compactAt, percentWord, esc, knobsOf } from './kit'
import type { Data, Detail, Mark, Marks, Options, SceneMeta } from './kit'

const tokens = {
  states: { running: '#6aaccc', quiet: '#d9a441', failed: '#cc6252', done: '#8aaa90', ended: '#8c847a' },
  families: { opus: '#857aa0', sonnet: '#6aaccc', haiku: '#8aaa90', fable: '#7fa6c0', other: '#8c847a' },
  parts: { system: '#5a97b8', tools: '#6aaccc', memory: '#857aa0', skills: '#93b04a', mcp: '#7a7570', agents: '#a39bac', messages: '#8fb0d4', context: '#8fb0d4' },
}
const tokensLight = {
  states: { running: '#3a7898', quiet: '#8b6d2a', failed: '#b0503f', done: '#3d5e42', ended: '#67615a' },
  families: { opus: '#665f70', sonnet: '#3a7898', haiku: '#3d5e42', fable: '#285a74', other: '#67615a' },
  parts: { system: '#285a74', tools: '#3a7898', memory: '#665f70', skills: '#7f9a3e', mcp: '#5f5952', agents: '#4a4452', messages: '#35587a', context: '#35587a' },
}

const DETAILS: readonly Detail[] = ['reset', 'five']

export const meta: SceneMeta<'fimbul'> = {
  key: 'fimbul',
  name: 'Fimbul · the snow lies deep, the fires stand tall',
  details: DETAILS,
  // The 5h reading writes its own reset under it, beside the week's under the week.
  fiveResets: true,
  palette: {
    dark: { ground: '#0b0e14', deep: '#151d29', ink: '#e6ebf1', cool: '#8fb0d4', warm: '#dd9a45', near: '#c9703f', alarm: '#cc6252', workflow: '#857aa0', ...tokens },
    light: { ground: '#f0f1f0', deep: '#dbe3ea', ink: '#171b20', cool: '#3f5a80', warm: '#92701c', near: '#a4602a', alarm: '#b0503f', workflow: '#665f70', ...tokensLight },
  },
}

// Color by luminance, in linear light: the room under the text is a luminance (dark: at most about 0.07; light: at least
// about 0.38), so every color is asked for by the luminance it may have.
type Rgb = [number, number, number]
const each = (rgb: Rgb, f: (value: number) => number): Rgb => [f(rgb[0]), f(rgb[1]), f(rgb[2])]
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const gam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
const channel = (hex: string, i: number) => lin(parseInt(hex.slice(i, i + 2), 16) / 255)
const rgbOf = (hex: string): Rgb => [channel(hex, 1), channel(hex, 3), channel(hex, 5)]
const hexOf = (rgb: Rgb) => '#' + rgb.map(c => Math.round(clamp(gam(clamp(c, 0, 1)) * 255, 0, 255)).toString(16).padStart(2, '0')).join('')
const lumOf = (rgb: Rgb) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
const mixLin = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const mixHex = (a: string, b: string, t: number) => hexOf(mixLin(rgbOf(a), rgbOf(b), clamp(t, 0, 1)))
// A color between two as a gradient between them shows it: by the numbers as they are written, not in linear light.
const between = (a: string, b: string, t: number) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')
// A hue pushed away from gray (k over 1) or toward it, at its own luminance.
const richBy = (hex: string, k: number) => { const c = rgbOf(hex); const y = lumOf(c); return hexOf(each(c, v => Math.max(0, y + (v - y) * k))) }
// The hue laid over the ground to the luminance wanted; on paper part of the hue's own saturation is kept, so a wash
// looks dyed and not dusty (`keep`: 1 is the plain mix, 0 the hue alone).
function tone(ground: string, hue: string, want: number, keep = 0.72): string {
  const g = rgbOf(ground), h = rgbOf(hue)
  const lg = lumOf(g), lh = lumOf(h)
  if (Math.abs(lh - lg) < 1e-4) return hue
  const t = clamp((want - lg) / (lh - lg), 0, 1)
  const scaled = each(h, c => Math.min(1, c * (want / lh)))
  if (lg > 0.3 && want > lh) return hexOf(mixLin(scaled, mixLin(g, h, t), keep))
  return t < 1 ? hexOf(mixLin(g, h, t)) : hexOf(scaled)
}

// ---- The shape, in thousandths of the window's height, counted up from its foot. ../shade/fimbul.ts holds a copy of
// these numbers. ----
// One scale for both readings: a stub at nothing, so a new session still has its dusting of snow and its small fires.
const BASE = 50
const SPAN = 320
export const reach = (share: number) => BASE + SPAN * clamp(share, 0, 1)
// The line the fires stand on. The topmost soft layer of the deepest snow stays a few units under it, and the tag over a
// spent week's pillar stays clear of the window's top.
const RIDGE = 465
// How far the crest of the front drift stands over or under the level, at a place in a picture 2000 wide.
export const drift = (x: number) => 17 * Math.sin(x / 330 + 1.1) + 11 * Math.sin(x / 170 + 0.6) + 5 * Math.sin(x / 83 + 2.2)
// The two drifts behind it, over the level.
const second = (x: number) => 20 + 20 * Math.sin(x / 270 + 3.4) + 7 * Math.sin(x / 118 + 0.9)
const third = (x: number) => 40 + 24 * Math.sin(x / 410 + 5.2) + 8 * Math.sin(x / 151 + 1.7)
// The far ridge about its own line: low waves, since a hill this far off is nearly level.
const far = (x: number) => 4 * Math.sin(x / 390 + 0.7) + 2 * Math.sin(x / 163 + 2.4)

// The pillars: where each stands (share of the width, in percent), how tall against the reading (the tallest of each
// group is the reading itself), how wide, and how strong. Two uneven gatherings at the sides. None stands in the middle,
// where the words lie, and the two nearest to it are faint, since in a small window the words reach them. Each strip a
// docked sidebar or an open pane leaves in view holds one that stands at full height.
type Pillar = readonly [x: number, tall: number, wide: number, strong: number]
const PILLARS: readonly Pillar[] = [
  [2.6, 0.62, 0.8, 0.8], [7, 1, 1.15, 1], [11.6, 0.74, 0.9, 0.86], [18, 1, 1.05, 0.95], [24.6, 0.66, 0.85, 0.6], [30, 0.94, 0.9, 0.25],
  [69.5, 0.98, 0.9, 0.25], [75.5, 0.64, 0.85, 0.66], [82, 0.86, 1, 0.92], [87.6, 0.6, 0.85, 0.84], [92.6, 1, 1.15, 1], [97.6, 0.7, 0.8, 0.8],
]

/**
 * The shares, 0 to 1, this picture draws its two levels at, each on the one scale of `reach`: how deep the snow lies,
 * against the line where the conversation compacts, and how tall the pillars stand, against the whole week. A level not
 * told is left out. `draw` sets the snow, the pillars and the figures by these and works out none of its own.
 */
export function levels(data: Data): { context?: number; week?: number } {
  const week = (data.windows ?? []).find(w => w.kind === 'seven_day' && Number.isFinite(w.used))
  const limit = compactAt(data)

  return {
    // The outer clamp is for a limit of nothing or less, or one that is no number, where the snow lies at its stub.
    ...(typeof data.context === 'number' && Number.isFinite(data.context) ? { context: clamp(clamp(data.context, 0, limit) / limit, 0, 1) } : {}),
    ...(week ? { week: clamp(week.used) / 100 } : {}),
  }
}

// The marks, about (0, 0) in label units (a figure is 20 tall): a flame, and a snow star of three strokes.
const WEEK_MARK = 'M0.6 -9.4C1.4 -5 6.2 -2.6 6.2 2.8A6.2 6 0 0 1 -6.2 2.8C-6.2 -0.4 -4.4 -1.8 -3.4 -4.4C-1.8 -3.4 0.2 -5.4 0.6 -9.4Z'
const CONTEXT_MARK: Mark = { d: 'M0 -8.4V8.4M-7.3 -4.2L7.3 4.2M-7.3 4.2L7.3 -4.2', stroke: 2.1 }
export const marks: Marks = { week: WEEK_MARK, context: CONTEXT_MARK }
const CLOCK: Mark = [{ d: 'M-7.6 0A7.6 7.6 0 1 0 7.6 0A7.6 7.6 0 1 0 -7.6 0Z', stroke: 2 }, { d: 'M0 -4.6V0L3.4 2.4', stroke: 2 }]
const marked = (mark: Mark, ink: string, x: number, y: number, scale: number) => (Array.isArray(mark) ? mark : [mark]).map(part => {
  const shape: { d: string; stroke?: number } = typeof part === 'string' ? { d: part } : part
  return `<path transform="translate(${n(x)} ${n(y)}) scale(${Math.round(scale * 100) / 100})" d="${shape.d}"` +
    (shape.stroke ? ` fill="none" stroke="${ink}" stroke-width="${shape.stroke}" stroke-linecap="round" stroke-linejoin="round"/>` : ` fill="${ink}"/>`)
}).join('')

// Where the copies stand, in the order a person who asks for fewer keeps them (`auto` keeps three). The week's ride on
// the heads of three full pillars: the left corner, the gap a docked sidebar leaves (wide windows only: in a narrower
// one the words reach it), the right corner. The context's lie in the snow under the crest: the right corner, the same
// gap (wide windows only), the left corner (narrower windows only, where the gap's is out).
type Spot = { x: number; rule?: 'gap' | 'left' }
const WEEK_AT: readonly Spot[] = [{ x: 7 }, { x: 18, rule: 'gap' }, { x: 92.6 }]
const CONTEXT_AT: readonly Spot[] = [{ x: 94 }, { x: 18, rule: 'gap' }, { x: 6, rule: 'left' }]
// A window can be a part of a pixel wide, so the first rule reaches to just under the second.
const RULES = {
  gap: '<style>@media (max-width: 2199.98px){.sk-fimbul-gap{display:none}}</style>',
  left: '<style>@media (min-width: 2200px){.sk-fimbul-left{display:none}}</style>',
}
// How far under its level the context's figure starts: under the crest wherever that dips, and every copy at one height.
const UNDER = 40

type Line = { mark?: Mark; size: number; text: string; ink: string; isBold?: boolean }

export function draw(data: Data, options: Options): string {
  const { copies, labels, details } = knobsOf(options)
  const p = options.palette
  const light = isLight(p)
  // A reading not told draws nothing of its own.
  const { context, week } = levels(data)
  const spent = data.windows.find(w => w.kind === 'seven_day' && Number.isFinite(w.used))
  const gl = lumOf(rgbOf(p.ground))
  let defs = ''

  // The snow and the ridge are drawn in a box stretched to the window, so that a unit is a thousandth of the height and
  // a place across is the same share of the width in every window.
  const land = (inner: string) => `<svg width="100%" height="100%" viewBox="0 0 2000 1000" preserveAspectRatio="none">${inner}</svg>`
  // One drift: a line with everything under it, its crest softened by thin layers a few units apart.
  const heap = (line: (x: number) => number, layers: number, gap: number, step: number, fill: string) => {
    let out = ''
    for (let k = 0; k < layers; k++) {
      const pts: string[] = []
      for (let x = 0; x <= 2000; x += step) pts.push(`${x} ${Math.round(1000 - line(x) + (k - layers / 2) * gap)}`)
      out += `<path d="M-50 1060L-50 ${pts[0]?.split(' ')[1]}L${pts.join('L')}L2050 ${pts[pts.length - 1]?.split(' ')[1]}L2050 1060Z" fill="${fill}" fill-opacity="${op(1 / (layers - k))}"/>`
    }
    return out
  }

  // ---- the air: a little lighter by night, a little deeper by day, toward the snow ----
  const horizon = light ? tone(p.ground, p.cool, gl - 0.15, 0.95) : tone(p.ground, richBy(p.cool, 1.3), 0.0125)
  const CLEAR = 350
  const airAt = (down: number) => between(p.ground, horizon, clamp((down - CLEAR) / (1000 - CLEAR), 0, 1))
  defs += `<linearGradient id="sk-air-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.ground}"/><stop offset="${op(CLEAR / 1000)}" stop-color="${p.ground}"/><stop offset="1" stop-color="${horizon}"/></linearGradient>`

  // ---- the snow: the session's context ----
  let behind = ''
  let front = ''
  let snowInk = p.ground
  if (context !== undefined) {
    const level = reach(context)
    // the crest whitens (by day its shadow deepens) in the stretch before the conversation compacts
    const near = heat(data.context, compactAt(data))
    const cool = richBy(p.cool, light ? 1.15 : 1.5)
    const y0 = 1000 - level
    // from 40 over the level to 460 under it, past the window's foot at a low one, so that no stop is cut there
    const stops = (id: string, list: [down: number, color: string][]) =>
      `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${n(y0 - 40)}" x2="0" y2="${n(y0 + 460)}">` +
      list.map(([down, color]) => `<stop offset="${op((down + 40) / 500)}" stop-color="${color}"/>`).join('') + '</linearGradient>'
    // the shade under the crest is as deep as there is snow for it, and at the window's foot it is always one color
    const deep = clamp((level - 60) / 190, 0, 1)
    const shaded = (at: number, full: number) => at + (full - at) * deep
    const last = Math.max(level, 170)
    if (light) {
      // Snow by day is a white crest over a blue shade: the air behind it is a little deeper than the crest, so the
      // white reads, and the blue under it is what says how deep it lies. The one goes over into the other slowly.
      const white = mixHex(p.ground, '#ffffff', 0.6)
      const shade = (want: number) => tone(p.ground, cool, want, 0.87)
      const core = 0.63 - 0.09 * near
      snowInk = shade(core + 0.06)
      defs += stops('sk-snow-g', [[-22, white], [6, white], [44, shade(shaded(0.8, core + 0.16))], [126, shade(shaded(0.76, core))], [last, shade(0.76)]])
      defs += stops('sk-snow-b', [[-50, shade(0.86)], [0, shade(0.74)], [60, shade(0.76)]])
      defs += stops('sk-snow-c', [[-70, shade(0.82)], [0, shade(0.77)]])
    } else {
      const lit = mixHex(cool, p.ink, 0.25 + 0.55 * near)
      const tint = (want: number, hue = cool) => tone(p.ground, hue, want)
      const crest = 0.05 + 0.012 * near
      snowInk = tint(0.022)
      defs += stops('sk-snow-g', [[-22, tint(crest, lit)], [10, tint(crest, lit)], [44, tint(shaded(0.02, 0.031))], [120, tint(shaded(0.014, 0.021))], [last, tint(0.012)]])
      defs += stops('sk-snow-b', [[-50, tint(0.021)], [30, tint(0.0165)]])
      defs += stops('sk-snow-c', [[-70, tint(0.0155)], [20, tint(0.013)]])
    }
    const over = (line: (x: number) => number) => (x: number) => level + line(x)
    behind = land(heap(over(third), 5, 6, 50, 'url(#sk-snow-c)') + heap(over(second), 6, 4.6, 50, 'url(#sk-snow-b)'))
    front = land(heap(over(drift), 10, light ? 2.6 : 2.8, 50, 'url(#sk-snow-g)'))
  }

  // ---- the pillars of firelight on the far ridge: the week ----
  const weekHue = (used: number) => {
    const hot = heat(used, 100)
    return light ? richBy(mixHex(p.warm, p.near, 0.3 * hot), 1.35) : richBy(mixHex(p.warm, p.near, 0.55 * hot), 1.35 + 0.3 * hot)
  }
  const foot = 1000 - RIDGE
  let pillars = ''
  let ridge = ''
  let glows = ''
  if (week !== undefined) {
    const hot = heat(week * 100, 100)
    const own = weekHue(week * 100)
    // One light, thinning with height. A pillar is four tall glows of it, one over the other and well into each other, so
    // together they are a beam with a blunt soft head and no line that can be called an edge. One glow alone, stretched
    // from the fire to the reading, comes to a point and looks like a tree.
    const fire = tone(p.ground, own, light ? 0.6 - 0.05 * hot : 0.069, light ? 0.4 : 0.75)
    const stops = (list: [at: number, strength: number][]) => list.map(([at, strength]) => `<stop offset="${op(at)}" stop-color="${fire}" stop-opacity="${op(strength)}"/>`).join('')
    defs += `<radialGradient id="sk-fire-glow">${stops([[0, 1], [0.2, 0.92], [0.4, 0.71], [0.6, 0.41], [0.75, 0.19], [0.88, 0.05], [1, 0]])}</radialGradient>` +
      `<radialGradient id="sk-fire-ridge">${stops([[0, light ? 0.36 : 0.5], [0.35, light ? 0.18 : 0.26], [0.7, 0.06], [1, 0]])}</radialGradient>`
    const box = (x: number, what: string) => `<svg x="${n(x - 50)}%" width="100%" height="100%" viewBox="0 0 100 1000" preserveAspectRatio="xMidYMax meet">${what}</svg>`
    for (const [x, tall, wide, strong] of PILLARS) {
      const L = reach(week) * tall
      const w = (0.8 + 0.5 * week) * wide
      // a glow about a height over the ridge, that high and low of it, both as shares of the pillar
      const glow = (at: number, high: number, half: number, share: number) =>
        `<ellipse cx="50" cy="${n(foot - at * L)}" rx="${n(half * w)}" ry="${n(high * L)}" fill="url(#sk-fire-glow)" fill-opacity="${op(share * strong)}"/>`
      // a wide faint haze, and the beam itself, the last glow its head: that one ends a little past the reading
      pillars += box(x, glow(0.26, 0.8, 74, 0.26) + glow(0.06, 0.52, 27, 0.44) + glow(0.4, 0.5, 27, 0.4) + glow(0.68, 0.38, 28, 0.44))
      // the firelight lying on the ridge at the pillar's foot
      glows += box(x, `<ellipse cx="50" cy="${n(foot + 3)}" rx="${n(62 + 40 * week)}" ry="${n(19 + 9 * week)}" fill="url(#sk-fire-ridge)" fill-opacity="${op(strong)}"/>`)
    }
    // The ridge: a little darker than the air by night, a little deeper by day, and the air again a short way down. It
    // covers the feet of the glows, and it is drawn for them alone: with no week it would be a line that says nothing.
    const hill = (down: number, share: number) => between(airAt(down), light ? tone(p.ground, richBy(p.cool, 1.15), gl - 0.06, 0.92) : between(p.ground, '#000000', 0.13), share)
    const top = foot - 30
    defs += `<linearGradient id="sk-ridge-g" gradientUnits="userSpaceOnUse" x1="0" y1="${top}" x2="0" y2="1000">` +
      ([[0, 1], [40, 1], [90, 0.45], [180, 0]] as const).map(([down, share]) => `<stop offset="${op(down / (1000 - top))}" stop-color="${hill(top + down, share)}"/>`).join('') + `<stop offset="1" stop-color="${horizon}"/></linearGradient>`
    ridge = land(heap(x => RIDGE + far(x), 10, 3, 100, 'url(#sk-ridge-g)'))
  }

  // ---- how deep full is: a small soft dash at the two outer edges, at the height of a full session's snow ----
  let notches = ''
  if (context !== undefined) {
    const ink = tone(p.ground, p.cool, light ? gl - 0.2 : 0.045)
    const y = 1000 - reach(1)
    defs += `<radialGradient id="sk-full"><stop offset="0" stop-color="${ink}" stop-opacity="0.9"/><stop offset="0.5" stop-color="${ink}" stop-opacity="0.4"/><stop offset="1" stop-color="${ink}" stop-opacity="0"/></radialGradient>`
    notches = `<svg width="100%" height="100%" viewBox="0 0 1000 1000" preserveAspectRatio="none"><ellipse cx="0" cy="${y}" rx="22" ry="6" fill="url(#sk-full)"/><ellipse cx="1000" cy="${y}" rx="22" ry="6" fill="url(#sk-full)"/></svg>`
  }

  // ---- the labels ----
  let tags = ''
  let rules = ''
  const five = details.includes('five') ? data.windows.find(w => w.kind === 'five_hour' && Number.isFinite(w.used)) : undefined
  if (labels !== 'off' && (week !== undefined || context !== undefined || five)) {
    const labelInk = (hue: string) => (light ? tone(p.ground, hue, Math.min(0.1, lumOf(rgbOf(hue)))) : tone(p.ground, mixHex(hue, p.ink, 0.25), 0.36))
    const dimInk = (hue: string) => (light ? tone(p.ground, mixHex(hue, p.ink, 0.5), 0.11) : tone(p.ground, mixHex(hue, p.ink, 0.45), 0.3))
    const FIG = 17
    const WORD = 11.5
    const INDENT = 1.3 * FIG
    const measureOf = (lines: Line[]) => {
      let y = 0
      const at = lines.map((line, i) => (y += i === 0 ? 0.76 * line.size : 1.16 * line.size))
      return { at, width: INDENT + Math.max(...lines.map(line => line.text.length * 0.6 * line.size)), height: y + 0.26 * (lines[lines.length - 1]?.size ?? 0) }
    }
    const tagged = (lines: Line[], left: number, top: number, hush: string) => {
      const { at, width, height } = measureOf(lines)
      // by day the picture yields under a tag, softly; by night the light ink stands over the dim picture as it is
      let out = light ? `<ellipse cx="${n(left + width / 2)}" cy="${n(top + height / 2)}" rx="${n(width / 2 + 16)}" ry="${n(height / 2 + 12)}" fill="url(#${hush})"/>` : ''
      for (const [i, line] of lines.entries()) {
        const y = top + (at[i] ?? 0)
        if (line.mark) out += marked(line.mark, line.ink, left + 0.55 * FIG, y - 0.36 * line.size, line.size / 20)
        out += `<text x="${n(left + INDENT)}" y="${n(y)}" font-family="monospace" font-size="${n(line.size)}"${line.isBold ? ' font-weight="bold"' : ''} fill="${line.ink}">${esc(line.text)}</text>`
      }
      return out
    }
    if (light) {
      const hush = (id: string, hue: string) => `<radialGradient id="${id}"><stop offset="0" stop-color="${hue}" stop-opacity="0.6"/><stop offset="0.55" stop-color="${hue}" stop-opacity="0.35"/><stop offset="1" stop-color="${hue}" stop-opacity="0"/></radialGradient>`
      defs += hush('sk-hush-air', p.ground) + hush('sk-hush-snow', mixHex(snowInk, '#ffffff', 0.45))
    }
    const kept = <T,>(list: readonly T[]) => list.slice(0, copies === 'auto' ? 3 : copies)
    const used = new Set<keyof typeof RULES>()
    // with one copy asked, that copy stands in every window
    const classed = (rule: Spot['rule']) => { if (!rule || copies === 1) return ''; used.add(rule); return ` class="sk-fimbul-${rule}"` }
    const tag = (spot: Spot, lines: Line[], topOf: (height: number) => number, hush: string) => {
      const { width, height } = measureOf(lines)
      return `<g class="sk-label"><svg${classed(spot.rule)} x="${n(spot.x - 50)}%" width="100%" height="100%" viewBox="0 0 100 1000" preserveAspectRatio="xMidYMax meet">${tagged(lines, 50 - width / 2, topOf(height), hush)}</svg></g>`
    }

    const weekLines: Line[] = []
    if (spent && week !== undefined) {
      const own = weekHue(week * 100)
      weekLines.push({ mark: WEEK_MARK, size: FIG, text: percentWord(clamp(spent.used)), ink: labelInk(own), isBold: true }, { size: WORD, text: 'week', ink: dimInk(own) })
      if (details.includes('reset') && spent.resetsWord) weekLines.push({ size: WORD, text: spent.resetsWord, ink: dimInk(own) })
    }
    if (five) {
      const hue = weekHue(clamp(five.used))
      weekLines.push({ mark: CLOCK, size: 12.5, text: `${percentWord(five.used)} 5h`, ink: labelInk(hue) })
      if (details.includes('reset') && five.resetsWord) weekLines.push({ size: 10, text: five.resetsWord, ink: dimInk(hue) })
    }
    if (weekLines.length > 0) {
      const head = foot - reach(week ?? 0)
      // the first copy on each side is the whole tag, the one between them the mark and the figure
      for (const [i, spot] of kept(WEEK_AT).entries()) tags += tag(spot, i === 1 ? weekLines.slice(0, 1) : weekLines, height => head - height - 14, 'sk-hush-air')
    }
    if (context !== undefined && data.context !== undefined) {
      const lines: Line[] = [{ mark: CONTEXT_MARK, size: FIG, text: percentWord(data.context), ink: labelInk(p.cool), isBold: true }, { size: WORD, text: 'ctx', ink: dimInk(p.cool) }]
      for (const spot of kept(CONTEXT_AT)) tags += tag(spot, lines, height => Math.min(1000 - reach(context) + UNDER, 1000 - height - 6), 'sk-hush-snow')
    }
    rules = [...used].map(rule => RULES[rule]).join('')
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">${rules}<defs>${defs}</defs>` +
    `<rect width="100%" height="100%" fill="${p.ground}"/><rect width="100%" height="100%" fill="url(#sk-air-g)"/>` +
    pillars + ridge + glows + behind + front + notches + tags + '</svg>'
}
