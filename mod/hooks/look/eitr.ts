// eitr: "where they touched, something pooled". The week drips from above, the session pools below.
// The week's allowance hangs from the top edge as drips of eitr: the more of the week is drawn, the further the drips
// reach down. The session's context lies along the foot of the window as a pool: it rises as the session fills, and
// its rim whitens as compaction comes (what it cannot hold is set aside, kept in a shorter shape). Both run on one
// scale: a spent week's drips and a full pool's brim meet at the window's middle, where small notches at the two outer
// edges mark the line. The figures are in the picture: the week's hangs from the bead of a drip, as the next drop,
// and the context's lies in the pool under its lit rim.
import { heat, clamp, n, op, isLight, compactAt, percentWord, esc, knobsOf, FIXED_KNOBS } from './kit'
import type { Copies, Data, Detail, Mark, Marks, Options, SceneMeta } from './kit'

const tokens = {
  states: { running: '#6aaccc', quiet: '#d9a441', failed: '#cc6252', done: '#8aaa90', ended: '#8c847a' },
  families: { opus: '#857aa0', sonnet: '#6aaccc', haiku: '#8aaa90', fable: '#7fa6c0', other: '#8c847a' },
  parts: { system: '#5a97b8', tools: '#6aaccc', memory: '#857aa0', skills: '#93b04a', mcp: '#7a7570', agents: '#a39bac', messages: '#8aaa90', context: '#8aaa90' },
}
const tokensLight = {
  states: { running: '#3a7898', quiet: '#8b6d2a', failed: '#b0503f', done: '#3d5e42', ended: '#67615a' },
  families: { opus: '#665f70', sonnet: '#3a7898', haiku: '#3d5e42', fable: '#285a74', other: '#67615a' },
  parts: { system: '#285a74', tools: '#3a7898', memory: '#665f70', skills: '#7f9a3e', mcp: '#5f5952', agents: '#4a4452', messages: '#3d5e42', context: '#3d5e42' },
}

// What the own figures can say beyond themselves: when the week turns, and the five-hour reading, both in the week's
// tag under its bead. Nothing hangs under the context: its tag lies in the pool, which at a low context is the
// window's last few rows, so a line under it would run off the window's foot (or under the block at the foot).
const DETAILS: readonly Detail[] = ['reset', 'five']

export const meta: SceneMeta<'eitr'> = {
  key: 'eitr',
  name: 'Eitr · the week drips, the session pools',
  details: DETAILS,
  // The 5h reading writes its own reset under it, beside the week's under the week.
  fiveResets: true,
  palette: {
    dark: { ground: '#0e0d10', deep: '#1e1c21', ink: '#e8e3dc', cool: '#8aaa90', warm: '#d9a441', near: '#c67f56', alarm: '#cc6252', workflow: '#857aa0', ...tokens },
    light: { ground: '#f4efe6', deep: '#e0d8cc', ink: '#1c1914', cool: '#3d5e42', warm: '#8b6d2a', near: '#a9653f', alarm: '#b0503f', workflow: '#665f70', ...tokensLight },
  },
}

// A color in linear light, red, green and blue.
type Rgb = [number, number, number]
const each = (rgb: Rgb, f: (value: number) => number): Rgb => [f(rgb[0]), f(rgb[1]), f(rgb[2])]

// Color by luminance, in linear light: the room under the text is a luminance (dark: at most about 0.07; light: at
// least about 0.38), so every color is asked for by the luminance it may have.
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const gam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
const channel = (hex: string, i: number) => lin(parseInt(hex.slice(i, i + 2), 16) / 255)
const rgbOf = (hex: string): Rgb => [channel(hex, 1), channel(hex, 3), channel(hex, 5)]
const hexOf = (rgb: Rgb) => '#' + rgb.map(c => Math.round(clamp(gam(clamp(c, 0, 1)) * 255, 0, 255)).toString(16).padStart(2, '0')).join('')
const lumOf = (rgb: Rgb) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
const mixLin = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
// The hue laid over the ground to the luminance wanted (a mix in linear light, so the hue keeps its identity).
function tone(ground: string, hue: string, want: number): string {
  const g = rgbOf(ground), h = rgbOf(hue)
  const lg = lumOf(g), lh = lumOf(h)
  if (Math.abs(lh - lg) < 1e-4) return hue
  const t = (want - lg) / (lh - lg)
  const scaled = each(h, c => Math.min(1, c * (want / lh)))
  if (lg > 0.3 && want > lh) {
    // on paper a plain mix with the ground goes to khaki: keep part of the hue's own saturation (a dyed wash, not a tint)
    return hexOf(mixLin(scaled, mixLin(g, h, clamp(t, 0, 1)), 0.68))
  }
  if (t <= 1) return hexOf(mixLin(g, h, clamp(t, 0, 1)))
  return hexOf(scaled)
}
const mixHex = (a: string, b: string, t: number) => hexOf(mixLin(rgbOf(a), rgbOf(b), clamp(t, 0, 1)))
// The palette's muted hues pushed a little further from gray before they are laid deep: a deep color reads as its
// hue only if it keeps some saturation (the tokens themselves stay as they are).
const richBy = (hex: string, k: number) => { const c = rgbOf(hex); const y = lumOf(c); return hexOf(each(c, v => Math.max(0, y + (v - y) * k))) }

// One scale for both readings, as a share of the window's height: at nothing a stub (6%), at the top the window's
// middle. A spent week's longest drips and a full context's brim meet there, and equal readings reach equally far.
const BASE = 0.06
const MEET = 0.5
const reach = (share: number) => BASE + (MEET - BASE) * clamp(share, 0, 1)

/**
 * The shares, 0 to 1, this picture draws its two levels at, each on the one scale of `reach`: how high the pool stands,
 * against the line where the conversation compacts, and how far the drips hang down, against the whole week. A level not
 * told is left out. `draw` sets the pool, the drips and the figures on them by these and works out none of its own.
 */
export function levels(data: Data): { context?: number; week?: number } {
  const week = (data.windows ?? []).find(w => w.kind === 'seven_day' && Number.isFinite(w.used))
  const limit = compactAt(data)

  return {
    // The outer clamp is for a limit of nothing or less, where the pool stands at its stub.
    ...(typeof data.context === 'number' && Number.isFinite(data.context) ? { context: clamp(clamp(data.context, 0, limit) / limit, 0, 1) } : {}),
    ...(week ? { week: clamp(week.used) / 100 } : {}),
  }
}

// Where the drips hang (center, as a share of the window's width), how long each is against the reading (the longest
// of each group is the reading itself), how thick, and whether it carries a bead. They gather in two uneven clusters
// at the edges; the middle band, where text most often lies, holds only a few beadless threads. The beads stand
// outside 20 to 75%, so in the four arrangements of a wide window none lies behind the words, and each of the
// strips both panels leave open (15 to 29%, 63 to 77%) still holds a full-length drip.
type Drip = readonly [x: number, length: number, thickness: number, beaded: 0 | 1]
const DRIPS: readonly Drip[] = [
  [2.3, 0.8, 0.9, 1], [4.6, 1, 1.05, 1], [6.3, 0.62, 0.8, 1], [10, 0.87, 1, 1], [12.8, 0.7, 0.85, 1], [17.6, 1, 1, 1],
  [23, 0.96, 1, 0], [27.4, 0.68, 0.8, 0], [38.5, 0.52, 0.7, 0], [50.5, 0.8, 0.8, 0], [60.5, 0.6, 0.7, 0], [66.4, 1, 1, 0], [70.6, 0.72, 0.85, 0],
  [75.8, 0.86, 0.95, 1], [79.4, 0.64, 0.8, 1], [82.8, 1, 1.05, 1], [87.4, 0.78, 0.9, 1], [90.6, 0.94, 1, 1], [94, 0.61, 0.8, 1], [96.9, 0.84, 0.95, 1],
]

// The two marks, drawn about (0, 0) in label units (a figure is 20 tall), in the form ./place documents, so the
// shared places carry them too: a drop for the week (the shape of the beads), filled; a bowl for the context, a shallow
// arc with a level line lying inside it, stroked.
const WEEK_MARK = 'M0 -8.6C1.8 -4.2 5.6 -0.8 5.6 2.6A5.6 5.6 0 0 1 -5.6 2.6C-5.6 -0.8 -1.8 -4.2 0 -8.6Z'
const CONTEXT_MARK: Mark = { d: 'M-9 -5Q0 13 9 -5M-4.4 -0.6L4.4 -0.6', stroke: 2.4 }
export const marks: Marks = { week: WEEK_MARK, context: CONTEXT_MARK }
// The five-hour reading is not this picture's to draw, so its mark is the shared layer's plain clock face: a person
// meets the same clock in every idea.
const clockMark: Mark = [{ d: 'M-7.6 0A7.6 7.6 0 1 0 7.6 0A7.6 7.6 0 1 0 -7.6 0Z', stroke: 2 }, { d: 'M0 -4.6V0L3.4 2.4', stroke: 2 }]
// A mark in that form, drawn at (x, y) at `scale`, in one color.
const marked = (mark: Mark, ink: string, x: number, y: number, scale: number) => (Array.isArray(mark) ? mark : [mark]).map(part => {
  const shape: { d: string; stroke?: number } = typeof part === 'string' ? { d: part } : part
  return `<path transform="translate(${n(x)} ${n(y)})${scale === 1 ? '' : ` scale(${Math.round(scale * 1000) / 1000})`}" d="${shape.d}"` +
    (shape.stroke ? ` fill="none" stroke="${ink}" stroke-width="${shape.stroke}" stroke-linecap="round" stroke-linejoin="round"/>` : ` fill="${ink}"/>`)
}).join('')

// Where the copies stand, as shares of the window's width, in the order a person who asks for fewer keeps them; the
// first three are what `auto` draws. The week's hang from drips (each a beaded drip in DRIPS, longer than its
// neighbors, so its tag hangs below theirs): 4.6% first, clear wherever no sidebar is docked, in every window
// measured, those with the pane open among them; then 17.6%, the one drip clear of the words and the panels in all
// four arrangements of a wide window (with the sidebar docked it is the one that shows); then 90.6% (no panels, the
// sidebar, a laptop, a narrow window, a mid-width one with the sidebar). The context's lie in the pool. Its first copy
// rests beside the block (BESIDE_BLOCK; its share here is only where it stands in a wide window, used for spacing);
// then 94% (no panels, the sidebar, a laptop, a narrow window, a mid-width one with the sidebar); then 6% (no panels,
// the pane, a laptop, a narrow window, a mid-width one with the pane).
const BESIDE_SHARE = 68
const WEEK_AT = [4.6, 17.6, 90.6, 75.8, 10, 82.8]
const CONTEXT_AT = [BESIDE_SHARE, 94, 6, 86, 13.5, 79]
const AUTO = 3
// The context's first copy is not set by a share of the width but in the app's own pixels, where the block at the
// foot (skyggn's panel over the prompt box) stands in every window: 400 CSS pixels right of the window's middle (as
// the shared foot's spot past the block), and level with the lower half of skyggn's panel (its middle 130 CSS pixels
// above the window's foot; the panel spans about 94 to 195, so the tallest tag, about 52 pixels at size 1.6 in a tall
// window, keeps clear of the gap under the panel). That low, it lies just under the lit rim at a low context and in
// the water above it. With no panels, the pane, both, a laptop and a narrow window, it is just right of the block,
// clear. With the sidebar docked the block moves right by half the sidebar and covers it whole, so it is simply not
// seen, where a copy riding the surface lay on the words.
const BESIDE_BLOCK = { dx: 400, dy: -130 }
// Copies left out of some windows by a width rule, each where it would lie on the words or only crowd the others:
// the week at 17.6% under 2200 CSS pixels (the column then reaches in past it whenever a pane is open); the context
// beside the block under 1400 (it is clear there too, but in a laptop or a narrow window it stands within a few
// letters of the copy at 94%, the two tags crowding each other at a low context); the context at 6% from 2000 up
// (there the copy beside the block and 94% are clear in every arrangement). If the app does not honor them, each of
// those copies shows in every window, the week's at 17.6% on the first words in a narrower window with the pane open,
// and the context's beside the block crowding 94% in a laptop (clear of the words, only close). A window can be a part of
// a pixel wide, so a rule that hides a copy under a width reaches to just under it.
type RuleClass = 'sk-eitr-gap' | 'sk-place-mid' | 'sk-eitr-left'
const CLASS_OF: Record<'week' | 'context', readonly (RuleClass | '')[]> = { week: ['', 'sk-eitr-gap', ''], context: ['sk-place-mid', '', 'sk-eitr-left'] }
const RULES: Record<RuleClass, string> = {
  'sk-eitr-gap': '<style>@media (max-width: 2199.98px){.sk-eitr-gap{display:none}}</style>',
  'sk-place-mid': '<style>@media (max-width: 1399.98px){.sk-place-mid{display:none}}</style>',
  'sk-eitr-left': '<style>@media (min-width: 2000px){.sk-eitr-left{display:none}}</style>',
}

// How the copies repeat: how many are kept, how far apart they stand against their anchor, and how strong they are.
type Repeat = { copies: Copies; spacing: number; opacity: number }
// One copy kept: where it stands, its place in the order, its side of the window, and whether it is the full tag.
type Kept = { x: number; index: number; isRight: boolean }

// The copies kept: at most `copies` of the order. Each side of the window (left and right of the middle) is a group
// with an anchor that never moves: the copy holding ground no other can (ANCHORS), or the group's first kept copy if
// that one is not kept. Spacing multiplies each other copy's distance from its anchor (the pitch along the drips, or
// along the pool), and `spot` keeps it to the ground it belongs to; a copy that lands where one already stands is left
// out. At spacing 1 every copy stands where the order puts it. The first copy kept on each side is the full one (the
// word and the details); the rest carry only the mark and the figure, so the repeat reads as a motif, not a card
// stamped again.
function keptOf(order: readonly number[], rep: Repeat, spot: (target: number, isRight: boolean) => number, anchors: readonly number[]): (Kept & { isFull: boolean })[] {
  const kept: Kept[] = order.slice(0, rep.copies === 'auto' ? AUTO : rep.copies).map((x, index) => ({ x, index, isRight: x > 50 }))
  if (rep.spacing !== 1) {
    for (const isRight of [false, true]) {
      const group = kept.filter(copy => copy.isRight === isRight)
      const anchor = group.find(copy => anchors.includes(copy.x)) ?? group[0]
      if (!anchor) continue
      for (const copy of group) if (copy !== anchor) copy.x = spot(anchor.x + (copy.x - anchor.x) * rep.spacing, isRight)
    }
  }
  const placed: Kept[] = []
  for (const copy of kept) if (!placed.some(other => Math.abs(other.x - copy.x) < 3.5)) placed.push(copy)
  return placed.map(copy => ({ ...copy, isFull: copy === placed.find(other => other.isRight === copy.isRight) }))
}
// The anchors. The week: 17.6% on the left (with the sidebar docked the only left drip that shows; moving it would
// hide it under the sidebar) and 90.6% on the right. The context: the copy beside the block on the right (it is set in
// pixels and cannot move) and 6% on the left.
const WEEK_ANCHORS = [17.6, 90.6]
const CONTEXT_ANCHORS = [BESIDE_SHARE, 6]
// A week's copy keeps to its own cluster of beaded drips (the beads stand outside 20 to 75%, never among the words),
// between 4.6% and 17.6% on the left and 75.8% and 94% on the right, so the widest full tag, centered on its drip, stays
// on the window in a narrow one; moved past the end it stops on the end drip, and it always hangs from a drip, the
// nearest.
const BEADED = DRIPS.filter(drip => drip[3]).map(drip => drip[0])
function weekSpot(target: number, isRight: boolean): number {
  const cluster = BEADED.filter(x => (isRight ? x >= 75.8 && x <= 94 : x >= 4.6 && x <= 17.6))
  const at = clamp(target, Math.min(...cluster), Math.max(...cluster))
  return cluster.reduce((best, x) => (Math.abs(x - at) < Math.abs(best - at) ? x : best))
}
// A context's copy moved by spacing keeps to its own side of the pool, short of the column: 4 to 13.5% on the left (a
// laptop's words start at 19%, a narrow window's at 15%), and on the right 90 to 96%, which is clear of the words
// wherever 94% is (a mid-width window with the sidebar docked has its words out to 83%, a narrow one to 86%) and keeps
// the widest tag on the window.
const poolSpot = (target: number, isRight: boolean) => (isRight ? clamp(target, 90, 96) : clamp(target, 4, 13.5))

// One line of a tag: a mark (or none) and one run of text, in its size and ink.
type Line = { mark?: Mark; size: number; text: string; ink: string; isBold?: boolean }

export function draw(data: Data, options: Options): string {
  const { place, copies, labels, details } = knobsOf(options)
  const p = options.palette
  const light = isLight(p)
  const I = clamp(FIXED_KNOBS.intensity, 0.4, 1.6)
  const S = clamp(FIXED_KNOBS.size, 0.6, 1.6)
  const W = clamp(FIXED_KNOBS.width, 0.5, 1.5)
  // A reading not told draws nothing of its own: the week is only a window of the kind `seven_day` with a level, and
  // the context only a level that is a number. Untold, the ground and the notches stay, and no figure or word for it.
  const week = data.windows.find(w => w.kind === 'seven_day' && Number.isFinite(w.used))
  const ctx = typeof data.context === 'number' && Number.isFinite(data.context) ? data.context : undefined
  const shares = levels(data)
  const gl = lumOf(rgbOf(p.ground))
  // size: the drips' weight swings wide, from fine threads to honey-thick drips with big beads
  const T = S ** 1.7
  const B = S ** 1.4

  // How strong anything may be. Dark: the brightest a bead or the pool's rim may glow. Light: the darkest the ink may
  // go. Both capped so the text reads 7:1 at intensity 1.6 too.
  const peak = light ? Math.max(0.41, gl - 0.42 * I) : Math.min(0.06, 0.054 * I)
  const at = (f: number) => (light ? gl - (gl - peak) * f : gl + (peak - gl) * f)

  let defs = ''
  let body = ''
  let pool = ''
  let notches = ''

  // ---- the pool: the session's context ----
  let limit: number | undefined
  let poolTint: string | undefined
  if (ctx !== undefined) {
    limit = compactAt(data)
    const y0 = 1000 * (1 - reach(shares.context ?? 0))
    // the rim whitens in the stretch before compaction, plainly from about 80: a full context is routine, so only the
    // rim changes, never the body
    const whiten = clamp((ctx - 75) / (limit - 75), 0, 1)
    const coolR = richBy(p.cool, light ? 1.12 : 2.1)
    const rimHue = mixHex(coolR, p.ink, (light ? 0.5 : 0.8) * whiten)
    const rim = light ? tone(p.ground, rimHue, at(0.9 + 0.1 * whiten)) : tone(p.ground, rimHue, Math.min(0.064, at(0.86 + 0.3 * whiten)))
    // on paper the body is a thinner, grayer wash than the rim, where the pigment gathers
    const bodyHue = light ? mixHex(richBy(p.cool, 0.8), p.ink, 0.12) : coolR
    const bodyC = tone(p.ground, bodyHue, at(light ? 0.26 : 0.34))
    const low = tone(p.ground, bodyHue, at(light ? 0.2 : 0.15))
    poolTint = low
    const amp = 9
    const top = y0 - 24
    const rimH = 16 + 18 * whiten
    const off = (y: number) => op(clamp((y - top) / (1000 - top), 0, 1))
    defs += `<linearGradient id="sk-pool-g" gradientUnits="userSpaceOnUse" x1="0" y1="${n(top)}" x2="0" y2="1000">` +
      `<stop offset="0" stop-color="${rim}"/><stop offset="${off(y0 + 12 + rimH * 0.5)}" stop-color="${rim}"/>` +
      `<stop offset="${off(y0 + 12 + rimH * 2)}" stop-color="${bodyC}"/><stop offset="1" stop-color="${low}"/></linearGradient>`
    // no blur filter: the surface is softened by ten thin layers laid one under the next, each a tenth of the step
    const LAYERS = 10
    const gap = light ? 2.6 : 2.9
    let inner = ''
    for (let k = 0; k < LAYERS; k++) {
      const pts: string[] = []
      for (let x = -60; x <= 2060; x += 40) pts.push(`${x} ${n(y0 + k * gap - (LAYERS / 2) * gap + amp * Math.sin(x / 151 + 0.7 + k * 0.05) + amp * 0.6 * Math.sin(x / 67 + 2.1 - k * 0.04))}`)
      inner += `<path d="M-60 1060L${pts.join('L')}L2060 1060Z" fill="url(#sk-pool-g)" fill-opacity="${op(1 / (LAYERS - k))}"/>`
    }
    if (!light) {
      // the faint glow the rim throws up into the dark
      defs += `<linearGradient id="sk-pool-glow" gradientUnits="userSpaceOnUse" x1="0" y1="${n(y0 - 110)}" x2="0" y2="${n(y0 + 10)}"><stop offset="0" stop-color="${p.ground}" stop-opacity="0"/><stop offset="1" stop-color="${tone(p.ground, rimHue, at(0.4))}" stop-opacity="0.8"/></linearGradient>`
      inner = `<rect class="sk-breathe sk-move" x="-60" y="${n(y0 - 110)}" width="2120" height="120" fill="url(#sk-pool-glow)"/>` + inner
    }
    // a viewBox twice as wide as tall, sliced: the height governs in every window but the very widest (in a wide
    // window the pool stands 1% taller than the scale; a wider viewBox made the offline renderer cut the window short)
    pool = `<svg width="100%" height="100%" viewBox="0 0 2000 1000" preserveAspectRatio="xMidYMax slice">${inner}</svg>`
  }

  // ---- the drips: the week ----
  let drips = ''
  let wk: { used: number; own: string } | undefined
  // the week deepens toward burnt ocher as it is spent (half way to the palette's near, never on to alarm), so a
  // nearly spent week stays amber: told plainly, not alarmed
  // On paper the deepening is in the ink's weight, not its hue: pushed saturation and the near hue both drift an
  // ocher toward salmon over a cool paper, so there it stays gold-ocher and only grows darker.
  const weekHue = (used: number) => {
    const hot = heat(used, 100)
    return light ? richBy(mixHex(p.warm, p.near, 0.2 * hot), 1.35) : richBy(mixHex(p.warm, p.near, 0.5 * hot), 1.6 + 0.35 * hot)
  }
  if (week) {
    const used = clamp(week.used)
    const s = shares.week ?? 0
    const hot = heat(used, 100)
    const own = weekHue(used)
    const bead = tone(p.ground, own, at(light ? 1 : 0.87))
    const neck = tone(p.ground, own, at(light ? 0.7 + 0.12 * hot : 0.52))
    const rimC = tone(p.ground, own, at(light ? 0.56 : 0.36))
    const thread = tone(p.ground, own, at(light ? 0.62 + 0.1 * hot : 0.46))
    defs += `<linearGradient id="sk-drip-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${rimC}"/><stop offset="0.55" stop-color="${neck}"/><stop offset="0.86" stop-color="${bead}"/><stop offset="1" stop-color="${bead}"/></linearGradient>` +
      `<linearGradient id="sk-thread-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${rimC}"/><stop offset="0.5" stop-color="${thread}"/><stop offset="1" stop-color="${thread}" stop-opacity="0.45"/></linearGradient>` +
      `<linearGradient id="sk-rim-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${rimC}"/><stop offset="1" stop-color="${rimC}" stop-opacity="0"/></linearGradient>`
    if (!light) defs += `<radialGradient id="sk-halo-g"><stop offset="0" stop-color="${tone(p.ground, own, at(0.3))}"/><stop offset="1" stop-color="${p.ground}" stop-opacity="0"/></radialGradient>`
    // the film along the top edge the drips hang from
    body += `<rect x="-10" y="-10" width="1020" height="${n(24 + 26 * s)}" fill="url(#sk-rim-g)"/>`
    const c = 50
    // the beaded drips' soft edge: SOFT outlines, each `soft` wider than the next, centered on the drawn shape, so the
    // edge is a ramp about as wide as a blur's would be (on paper the ink is darker, so the ramp is longer)
    const SOFT = 8
    const soft = (light ? 3.2 : 2.6) * Math.max(0.8, S)
    for (const [x, f, g, beaded] of DRIPS) {
      const L = 1000 * reach(s) * f
      const k1 = (length: number) => Math.min(length * 0.12, 40)
      let inner = ''
      if (beaded) {
        const r0 = (9 + 9 * s) * g * B
        const wn0 = (3.6 + 3.6 * s) * g * T
        const wt0 = 20 * T ** 0.7
        const a = Math.max(L - 2.3 * r0, 0.42 * L + 6)
        const k2 = Math.min(a - 4, 0.5 * a)
        // the drip grown by `e` all round: the soft edge is made of such outlines laid one inside the next
        const shape = (e: number) => {
          const r = Math.max(1.5, r0 + e), wn = Math.max(0.6, wn0 + e), wt = Math.max(2, wt0 + e), tip = L + e
          return `M${n(c - wt)} -30C${n(c - wt * 0.7)} ${n(k1(a))} ${n(c - wn)} ${n(k2)} ${n(c - wn)} ${n(a)}` +
            `C${n(c - wn)} ${n(tip - 1.6 * r)} ${n(c - r)} ${n(tip - 1.5 * r)} ${n(c - r)} ${n(tip - r)}A${n(r)} ${n(r)} 0 0 0 ${n(c + r)} ${n(tip - r)}` +
            `C${n(c + r)} ${n(tip - 1.5 * r)} ${n(c + wn)} ${n(tip - 1.6 * r)} ${n(c + wn)} ${n(a)}C${n(c + wn)} ${n(k2)} ${n(c + wt * 0.7)} ${n(k1(a))} ${n(c + wt)} -30Z`
        }
        if (!light) inner += `<ellipse cx="${c}" cy="${n(L - r0)}" rx="${n(r0 * 2.6)}" ry="${n(r0 * 2.8)}" fill="url(#sk-halo-g)"/>`
        // no filter: the offline renderer fails on a blurred drip in some windows, and layers cost the app less
        for (let k = 0; k < SOFT; k++) inner += `<path d="${shape((SOFT - 1 - k - (SOFT - 1) / 2) * soft)}" fill="url(#sk-drip-g)" fill-opacity="${op(1 / (SOFT - k))}"/>`
      } else {
        // a thread: no bead, tapering to a point; the brightest points never sit among the lines of text
        const a = 0.45 * L
        const k2 = 0.5 * a
        const shape = (e: number) => {
          const wn = Math.max(0.4, (1.4 + 1.4 * s) * g * T + e), wt = Math.max(2, 9 * T ** 0.7 + e), tip = L + e
          return `M${n(c - wt)} -30C${n(c - wt * 0.6)} ${n(k1(a))} ${n(c - wn)} ${n(k2)} ${n(c - wn)} ${n(a)}` +
            `C${n(c - wn)} ${n(a + (tip - a) * 0.7)} ${n(c - wn * 0.4)} ${n(tip - 4)} ${c} ${n(tip)}C${n(c + wn * 0.4)} ${n(tip - 4)} ${n(c + wn)} ${n(a + (tip - a) * 0.7)} ${n(c + wn)} ${n(a)}` +
            `C${n(c + wn)} ${n(k2)} ${n(c + wt * 0.6)} ${n(k1(a))} ${n(c + wt)} -30Z`
        }
        for (let k = 0; k < 5; k++) inner += `<path d="${shape((2 - k) * soft * 0.9)}" fill="url(#sk-thread-g)" fill-opacity="${op(1 / (5 - k))}"/>`
      }
      // A box the window's own size, moved so that its middle is the drip's, and met: it is always wider than a tenth
      // of its height, so the height sets the drip's scale and the reach is true in every window. The app cuts what a
      // nested box holds at the box's edges, so the box is far wider than the drip, its halo and its soft edge: none of
      // them comes near a side (a slim box would let them spill out by overflow, which the app does not honor).
      drips += `<svg x="${n(x - 50)}%" y="0" width="100%" height="100%" viewBox="0 0 100 1000" preserveAspectRatio="xMidYMin meet">${inner}</svg>`
    }
    wk = { used, own }
  }

  // ---- the notches: where the two reaches meet, the top of the one scale, at the two outer edges only ----
  {
    const ink = (hue: string) => tone(p.ground, mixHex(hue, p.ink, 0.3), light ? 0.2 : 0.12)
    const up = wk ? ink(wk.own) : ink(p.ink)
    const down = ink(p.cool)
    const half = (x0: number, x1: number) => `<path d="M${x0} 491L${x1} 500L${x0} 500Z" fill="${up}"/><path d="M${x0} 500L${x1} 500L${x0} 509Z" fill="${down}"/>`
    notches += half(0, 13) + half(1000, 987)
  }

  // ---- labels: in the picture ----
  // The figures are carried by what the picture already has: the week's falls from the bead of a drip as the next
  // drop, its figure centered under it on the drip's own line, and the context's lies in the pool, under its lit rim or,
  // for the copy beside the block, at the height of skyggn's panel. The week's ride with what they read (a figure may
  // move with its level here, since it is part of what moves), and so do the context's at the edges; each repeats as
  // the picture repeats: the week on a few of the longest drips, the context at a few places along the one pool. Only
  // the first copy on each side says the word and the details; the others are the mark and the figure. A drip's figure
  // is drawn in that drip's own box and units, and the pool's in a box laid out as the pool's own is, so a figure stays
  // on its bead or its surface in every window. Every box is the window's own size, moved sideways, so nothing comes
  // near a side the app would cut it at. Which copies, in the order a person who asks for fewer keeps them, is in
  // WEEK_AT and CONTEXT_AT.
  let tags = ''
  let rules = ''
  const checked = details
  const shows = (name: Detail) => DETAILS.includes(name) && checked.includes(name)
  const five = shows('five') ? data.windows.find(w => w.kind === 'five_hour' && Number.isFinite(w.used)) : undefined
  if (labels !== 'off' && (wk || ctx !== undefined || five)) {
    const words = labels === 'words'
    const labelInk = (hue: string) => (light ? tone(p.ground, hue, Math.min(0.1, lumOf(rgbOf(hue)))) : tone(p.ground, mixHex(hue, p.ink, 0.25), 0.36))
    const dimInk = (hue: string) => (light ? tone(p.ground, mixHex(hue, p.ink, 0.5), 0.11) : tone(p.ground, mixHex(hue, p.ink, 0.45), 0.3))
    const rep: Repeat = { copies, spacing: clamp(FIXED_KNOBS.spacing, 0.5, 1.5), opacity: clamp(FIXED_KNOBS.opacity, 0.2, 1) }
    // Sizes in the picture's own units (a thousandth of the window's height): about the app's own text in a wide
    // window, growing with size at half rate. The five-hour reading is the third and smallest.
    const LS = 1 + 0.5 * (S - 1)
    const K = 0.84 * LS
    const FIG = 20 * K
    // the words and details under a figure are smaller and quieter than it, so the figure leads
    const WORD = 13.5 * K
    const FIVE_FIG = 15 * K
    const SMALL = 12 * K
    // A tag: lines stacked under one another, each a mark (or none) and one run of text, the text of every line
    // starting at one indent, so the figures and words line up under the figure. Laid out from (left, top) in the
    // carrier's units; its width is reckoned at a monospace advance of 0.6 (a little wide for most faces: no text is
    // laid to a glyph's exact width).
    const INDENT = 1.3 * FIG
    const measureOf = (lines: Line[]) => {
      let y = 0
      const at = lines.map((line, i) => (y += i === 0 ? 0.76 * line.size : 1.12 * line.size))
      return { at, width: INDENT + Math.max(...lines.map(line => line.text.length * 0.6 * line.size)), height: y + 0.26 * (lines[lines.length - 1]?.size ?? 0) }
    }
    const text = (line: Line, x: number, y: number, anchor = '') => `<text x="${n(x)}" y="${n(y)}"${anchor} font-family="monospace" font-size="${n(line.size)}"${line.isBold ? ' font-weight="bold"' : ''} fill="${line.ink}">${esc(line.text)}</text>`
    // On paper, under each tag the picture yields: a soft pool with no edge, so a darker rim or neck behind dark ink
    // does not fight it. On the ground it is the ground; in the pool it is the pool's own palest wash, so it reads as
    // the water clearing under the figure, not as a pale patch laid on the green. By night the light ink stands over
    // the dim picture and nothing yields.
    const hushed = (cx: number, cy: number, width: number, height: number, id: string) => (light ? `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(width / 2 + 0.9 * FIG)}" ry="${n(height / 2 + 0.7 * FIG)}" fill="url(#${id})"/>` : '')
    // The context's tag, laid from (left, top): the bowl beside the figure, the word under it at the figure's indent.
    const tagged = (lines: Line[], left: number, top: number) => {
      const { at, width, height } = measureOf(lines)
      let out = ''
      for (const [i, line] of lines.entries()) {
        const y = top + (at[i] ?? 0)
        if (line.mark) out += marked(line.mark, line.ink, left + 0.55 * FIG, y - 0.36 * line.size, line.size / 20)
        out += text(line, left + INDENT, y)
      }
      return hushed(left + width / 2, top + height / 2, width, height, 'sk-label-hush-pool') + out
    }
    // The week's tag, hung from (axis, top) on the drip's own line: the drop mark first, as the drop about to fall from
    // the bead, then the figure centered under it, then the smaller lines centered under that. A line with a mark of its
    // own (the five-hour reading's clock) has it just left of its text, the pair centered.
    // The head mark's reach above its center and its whole height, in mark units: the drop, or the clock when only the
    // five-hour reading is told.
    const headOf = (mark: Mark | undefined): [number, number] => (mark === clockMark ? [7.6, 15.2] : [8.6, 16.8])
    const hung = (lines: Line[], axis: number, top: number) => {
      const head = lines[0]
      if (!head?.mark) return ''
      const scale = head.size / 20
      const [above, tall] = headOf(head.mark)
      let out = marked(head.mark, head.ink, axis, top + above * scale, scale)
      let base = top + tall * scale + 0.16 * FIG + 0.74 * head.size
      let width = tall * scale
      for (const [i, line] of lines.entries()) {
        if (i > 0) base += (line.mark ? 1.3 : 1.18) * line.size
        const across = line.text.length * 0.6 * line.size
        if (line.mark && i > 0) {
          const markWidth = 15.2 * (line.size / 20)
          const pair = markWidth + 0.3 * line.size + across
          out += marked(line.mark, line.ink, axis - pair / 2 + markWidth / 2, base - 0.36 * line.size, line.size / 20) + text(line, axis - pair / 2 + markWidth + 0.3 * line.size, base)
          width = Math.max(width, pair)
        } else {
          out += text(line, axis, base, ' text-anchor="middle"')
          width = Math.max(width, across)
        }
      }
      const height = base + 0.26 * (lines[lines.length - 1]?.size ?? 0) - top
      return hushed(axis, top + height / 2, width, height, 'sk-label-hush') + out
    }
    if (light) {
      const hush = (id: string, hue: string, k: number) => `<radialGradient id="${id}"><stop offset="0" stop-color="${hue}" stop-opacity="${op(0.55 * k)}"/><stop offset="0.55" stop-color="${hue}" stop-opacity="${op(0.35 * k)}"/><stop offset="1" stop-color="${hue}" stop-opacity="0"/></radialGradient>`
      // in the pool a little weaker: the dark green ink already stands clear of the wash, only the rim needs easing
      defs += hush('sk-label-hush', p.ground, 1) + (poolTint ? hush('sk-label-hush-pool', poolTint, 0.8) : '')
    }
    const faded = rep.opacity < 1 ? ` opacity="${op(rep.opacity)}"` : ''
    // The class a copy carries for a width rule of this picture's (see CLASS_OF), and the rules used. With one copy
    // asked, the one copy kept of each figure carries no width rule: the context's beside the block would otherwise be
    // left out under 1400 CSS pixels with no other copy to stand in for it, and one copy is one copy in every window.
    const used = new Set<RuleClass>()
    const classed = (reading: 'week' | 'context', index: number) => { const name = rep.copies === 1 ? '' : CLASS_OF[reading][index] ?? ''; if (name) used.add(name); return name ? ` class="${name}"` : '' }

    // The week's tag, and the five-hour reading's under it (it is the week's shorter cousin, in the week's own warm).
    // The full tag is all of it; a bare one is its first line, the mark and the figure.
    const weekLines: Line[] = []
    if (wk || five) {
      if (wk && week) {
        const ink = labelInk(wk.own)
        weekLines.push({ mark: WEEK_MARK, size: FIG, text: percentWord(wk.used), ink, isBold: true })
        if (words) weekLines.push({ size: WORD, text: 'week', ink: dimInk(wk.own) })
        // when the week turns, the word handed in, written as it stands
        const left = shows('reset') ? week.resetsWord ?? '' : ''
        if (left) weekLines.push({ size: WORD, text: left, ink: dimInk(wk.own) })
      }
      if (five) {
        const hue = weekHue(clamp(five.used))
        weekLines.push({ mark: clockMark, size: FIVE_FIG, text: percentWord(five.used), ink: labelInk(hue), isBold: true })
        const left = shows('reset') ? five.resetsWord ?? '' : ''
        const said = [words ? '5h' : '', left].filter(Boolean).join(' · ')
        if (said) weekLines.push({ size: SMALL, text: said, ink: dimInk(hue) })
      }
      const s = shares.week ?? 0
      for (const { x, index, isFull } of keptOf(WEEK_AT, rep, weekSpot, WEEK_ANCHORS)) {
        const drip = DRIPS.find(one => one[0] === x)
        if (!drip) continue
        const tip = 1000 * reach(s) * drip[1]
        // The drop mark hangs just under the bead, on the drip's own line, as the drop about to fall, and the figure
        // and its lines are centered under it.
        tags += `<g class="sk-label"${faded}><svg${classed('week', index)} x="${n(x - 50)}%" y="0" width="100%" height="100%" viewBox="0 0 100 1000" preserveAspectRatio="xMidYMin meet">${hung(isFull ? weekLines : weekLines.slice(0, 1), 50, tip + 4)}</svg></g>`
      }
    }
    // The context's tag, in the pool. The full one is the bowl, the figure and the word; a bare one the bowl and the
    // figure.
    if (limit !== undefined && ctx !== undefined) {
      const ctxLines: Line[] = [{ mark: CONTEXT_MARK, size: FIG, text: percentWord(ctx), ink: labelInk(p.cool), isBold: true }]
      if (words) ctxLines.push({ size: WORD, text: 'ctx', ink: dimInk(p.cool) })
      const y0 = 1000 * (1 - reach(shares.context ?? 0))
      for (const { x, index, isFull } of keptOf(CONTEXT_AT, rep, poolSpot, CONTEXT_ANCHORS)) {
        const lines = isFull ? ctxLines : ctxLines.slice(0, 1)
        const tag = measureOf(lines)
        if (index === 0) {
          // Beside the block (BESIDE_BLOCK): a box as wide as the window and 40% as tall, whose units are a thousandth
          // of the window's height (as the pool's), with 0 across at the window's middle and 0 down at its foot; the
          // label's own group moves it by the pixels, so the box moves with what it holds. The tag is centered on 0 down.
          tags += `<g class="sk-label"${faded} transform="translate(${BESIDE_BLOCK.dx} ${BESIDE_BLOCK.dy})"><svg${classed('context', index)} y="70%" width="100%" height="40%" viewBox="-50 -300 100 400" preserveAspectRatio="xMidYMax meet">${tagged(lines, 0, -tag.height / 2)}</svg></g>`
          continue
        }
        // At the edges, laid out in a box as the pool's own is (twice as wide as high, sliced, kept to the foot), so
        // the surface it rides on is where the pool draws it in every window: just under the lit rim (below the
        // deepest trough of the waves), held off the window's foot.
        const top = Math.min(y0 + 26, 1000 - tag.height - 6)
        tags += `<g class="sk-label"${faded}><svg${classed('context', index)} x="${n(x - 50)}%" y="0" width="100%" height="100%" viewBox="0 0 2000 1000" preserveAspectRatio="xMidYMax slice">${tagged(lines, 1000 - tag.width / 2, top)}</svg></g>`
      }
    }
    rules = [...used].map(name => RULES[name]).join('')
  }

  // ---- where the shared labels stand at the top, the drips yield ----
  // At `top` and `split` the shared layer (./place) lays the context (and at `top` the week) just under the title
  // strip, at the left corner (1.2 to 9% across), in the left gap (15.5 to 20.6%) and at the right corner (89.5 to
  // 98.5%), from 6% of the height down. Both drip clusters hang there: their lit necks ran through the small detail
  // lines, and at a low week the beads hang right at the figures. So under each spot the drips (and the film above
  // them) are laid at about half strength, fading out softly; the drips beside the spots still carry the reading.
  // The scene is drawn with its labels off whether or not the shared labels follow, so this is keyed to the place.
  let yieldRule = ''
  function yieldTop(): string {
    if (place !== 'top' && place !== 'split') return ''
    const lines = (checked.includes('breakdown') ? 3 : 0) + (checked.includes('tokens') ? 1 : 0) + (checked.includes('compact') ? 1 : 0)
    // the copy's foot in label units below its top edge (the row kept for the five-hour reading included), then in percent
    const reachDown = (place === 'top' ? 24 + 73.6 : 24 + 28) + 17 * lines + 6
    const LS = 1 + 0.5 * (S - 1)
    const top = 4.5
    const bottom = 6 + reachDown * 0.084 * LS
    defs += `<radialGradient id="sk-yield-g"><stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="0.6" stop-color="#000" stop-opacity="0.45"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`
    // the left gap's copy is left out under 2200 CSS pixels (by the shared layer's rule), and so is its yield, by a
    // rule of this picture's own: the drips there are not dimmed for nothing
    yieldRule = '<style>@media (max-width: 2199.98px){.sk-eitr-gap{display:none}}</style>'
    const spots: [cx: number, rx: number, name: string][] = [[5.1, 5.6, ''], [18, 4, ' class="sk-eitr-gap"'], [94, 6, '']]
    return spots.map(([cx, rx, name]) => `<ellipse${name} cx="${cx}%" cy="${n((top + bottom) / 2)}%" rx="${rx}%" ry="${n((bottom - top) / 2 + 3)}%" fill="url(#sk-yield-g)"/>`).join('')
  }

  // ---- width: how far the picture reaches in from the edges ----
  // full strength out to a, then down to m by a + 0.16, and m across the middle
  const a = 0.15 + 0.2 * (W - 0.5)
  const m = clamp((W - 0.5) * 0.8, 0, 1)
  const yielded = yieldTop()
  const stops: [offset: number, strength: number][] = [[0, 1], [a, 1], [Math.min(0.49, a + 0.16), m], [0.5, m], [Math.max(0.51, 1 - a - 0.16), m], [1 - a, 1], [1, 1]]
  defs += `<linearGradient id="sk-reach-g" x1="0" y1="0" x2="1" y2="0">` +
    stops.map(([o, v]) => `<stop offset="${op(o)}" stop-color="#fff" stop-opacity="${op(v)}"/>`).join('') +
    `</linearGradient><mask id="sk-reach" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%"><rect width="100%" height="100%" fill="url(#sk-reach-g)"/>${yielded}</mask>`

  // The one motion: the glow over the pool breathes slowly, by night only. A person who asks for reduced motion sees it
  // still, at its resting strength, which is the whole picture.
  const style = `<style>.sk-breathe{animation:sk-breathe 12s ease-in-out infinite}@keyframes sk-breathe{0%,100%{opacity:1}50%{opacity:0.85}}` +
    `@media (prefers-reduced-motion: reduce){.sk-move{animation:none}}</style>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">${style}${rules}${yieldRule}<defs>${defs}</defs>` +
    `<rect width="100%" height="100%" fill="${p.ground}"/>` +
    `<g mask="url(#sk-reach)"><svg width="100%" height="100%" viewBox="0 0 1000 1000" preserveAspectRatio="none">${body}</svg>${pool}${drips}</g>` +
    `<svg width="100%" height="100%" viewBox="0 0 1000 1000" preserveAspectRatio="none">${notches}</svg>` +
    tags + '</svg>'
}
