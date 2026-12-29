// plumb, labels in the picture: plumb and torch. Plumb bobs hang on long threads from the top of the window's left
// side and sink as the context loads; torches stand on poles from the foot of the right side and climb as the week
// burns. Every thread and pole runs the whole height as a faint track, lit only for its used part, so on both sides
// more of the line lit means more used. The figures are carried by the picture: the context's beside the crisp bob on
// each labeled thread, riding down with it; the week's beside the crisp torch on the right corner's pole, riding up
// with it, and at the foot of the pole past the box, which stands on its figure in the prompt box's rows. More copies
// ride more of the lines the picture already has, the pole past the box ends in a soft glow and its small foot torch
// is its mark, and a faded copy leaves the crisp marks a floor.
import { heat, heated, clamp, n, op, isLight, compactAt, isBufferTold, percentWord, partColor, esc, knobsOf, tokensWord, FIXED_KNOBS } from './kit'
import type { Copies, Data, Detail, Marks, Options, Palette, Place, SceneMeta } from './kit'

// ---- color arithmetic --------------------------------------------------------------------------------------------
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const hex = (a: number[]) => `#${a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`
const mix = (a: string, b: string, t: number) => {
  const x = rgb(a), y = rgb(b)
  return hex(x.map((v, i) => v + ((y[i] ?? 0) - v) * clamp(t, 0, 1)))
}
const lin = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
const lum = (h: string) => { const [r = 0, g = 0, b = 0] = rgb(h); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) }
// The opacity at which `color` over `ground` lands near luminance `target`: so a wash is as strong in either palette,
// and never brighter than the words can bear.
const alphaTo = (ground: string, color: string, target: number) => {
  const g = lum(ground), c = lum(color)
  return Math.abs(c - g) < 1e-4 ? 0 : clamp((target - g) / (c - g), 0, 0.85)
}

// ---- the palette pair ---------------------------------------------------------------------------------------------
type Colors = { ground: string; deep: string; ink: string; cool: string; warm: string; near: string; alarm: string; violet: string; green: string; blue: string; teal: string; gray: string }
function pal(c: Colors): Palette {
  return {
    ground: c.ground, deep: c.deep, ink: c.ink, cool: c.cool, warm: c.warm, near: c.near, alarm: c.alarm,
    workflow: c.violet,
    states: { running: c.cool, quiet: c.warm, failed: c.alarm, done: c.green, ended: c.gray },
    families: { opus: c.violet, sonnet: c.cool, haiku: c.green, fable: c.blue, other: c.gray },
    parts: { system: c.blue, tools: c.teal, memory: c.violet, skills: c.green, mcp: c.gray, agents: c.gray, messages: c.cool, context: c.cool },
  }
}

export const meta: SceneMeta<'plumb'> = {
  key: 'plumb',
  name: 'Plumb and torch · bobs sink with the context, torches climb with the week',
  // What the own labels can say beyond the base: the reset folds into the week's line; what fills the context, its
  // tokens and where it compacts hang under each of the context's figures, as the threads hang. The five-hour window is
  // left out: the right side has one rank of torches, and a second reading there would be a second kind of torch.
  details: ['reset', 'breakdown', 'tokens', 'compact'],
  // Restrained: a slate night with steel-blue bobs and amber torches; by day iron-gall ink and sienna on rag paper.
  palette: {
    dark: pal({ ground: '#0b1015', deep: '#172531', ink: '#e4ecf1', cool: '#72cdf4', warm: '#f6ae4b', near: '#ff7d3e', alarm: '#ff4a66', violet: '#b49cf0', green: '#86d9a0', blue: '#86a6f0', teal: '#5cc6c8', gray: '#8c99a3' }),
    light: pal({ ground: '#f4f1e9', deep: '#e3ded1', ink: '#1c2329', cool: '#1d6a99', warm: '#b06318', near: '#c44a1a', alarm: '#ae1f3b', violet: '#6a4aa8', green: '#2f7d4a', blue: '#3a5ea8', teal: '#22797a', gray: '#6b7276' }),
  },
}

// A place across the width where a labeled line stands (`line`) and the room its figure reads into (`from` to `to`,
// reading right when `dir` is 1, left when -1), in percent of the width.
type Room = { line: number; from: number; to: number; dir: number }
// A mask set from one edge of the window (see the gates below).
type Gate = { from: 'left' | 'right'; keep: 'left' | 'right'; at: number; fade: number }
// The shared labels' rooms across and the band down the height they take.
type Shared = { rooms: [number, number][]; band: [number, number] }

// Where things stand, in percent of the window. A level of 0 to 100 maps to 4% to 91% of the height, down from the top
// (the context) or up from the foot (the week).
const DOWN = (v: number) => 4 + 0.87 * clamp(v)
const UP = (v: number) => 96 - 0.87 * clamp(v)

/**
 * The shares, 0 to 1, this picture draws its two levels at: how far the bobs have sunk and how far the torches have
 * climbed. Both run on a plain scale of 100: the line where the conversation compacts turns the bobs' color and moves
 * nothing. A level not told is left out. `draw` reads them here and works out none of its own.
 */
export function levels(data: Data): { context?: number; week?: number } {
  const context = data.context
  const week = (data.windows ?? []).find(w => w.kind === 'seven_day' && Number.isFinite(w.used))

  return {
    ...(context !== undefined && Number.isFinite(context) ? { context: clamp(context) / 100 } : {}),
    ...(week !== undefined ? { week: clamp(week.used) / 100 } : {}),
  }
}
// The percent back from its share, to twelve decimals: 100 * (55 / 100) comes out a hair over 55, and a place or a
// figure that lies on a rounding step would turn on that hair.
const percentOf = (share: number | undefined) => Math.round(1e14 * (share ?? 0)) / 1e12
// The labeled lines, in percent of the width: each carries a crisp mark at the level, and its reading's figure beside
// the mark, reading away from the line into the room given (the room is where the figure may reach; it shrinks to fit
// only where the window is too narrow for its height-given size).
//   the left corner (2%, reading right to 9.5%): clear with no panels, with the pane, in a laptop, a narrow window and
//     a mid-width one with the pane; under the sidebar wherever it is open. Its figure rides down to the foot, so it
//     stops short of a mid-width window's prompt box with the pane open (9.75%), and what hangs under a low bob never
//     shows by the model line.
//   the left gap (15.8%, reading right to 21%): right of a docked sidebar (15.1%), left of the column with both panels
//     (28.7%), with the pane alone (21.2%), with none and in the wide window. Where the column comes onto it (a
//     laptop, a narrow window, any narrower window with the pane open) it is left out by a mask: see GAP_GATE below.
//   past the box (68%): the pole whose foot carries the week's figure in the prompt box's rows (FOOT_Y), where eitr
//     stands its own. Right of the block with no panels, with the pane, with both and in the wide window; wholly under
//     the block wherever the block comes over it. Its torch at the level is a plain soft end like the unlabeled poles'
//     (the small torch at its foot is this copy's mark): a crisp torch there lay on the column whenever the sidebar was
//     docked, and a figure riding it would too.
//   the right corner (98%, reading left back to 88.4%, past a narrow window's prompt box at 87.9%): clear with no
//     panels, with the sidebar, in a laptop, a narrow window and a mid-width one with the sidebar; behind the opaque
//     pane wherever it is open.
const CORNER_LEFT: Room = { line: 2, from: 2, to: 9.5, dir: 1 }
const LEFT_GAP: Room = { line: 15.8, from: 15.8, to: 21, dir: 1 }
const PAST_BOX: Room = { line: 68, from: 68, to: 76, dir: 1 }
const CORNER_RIGHT: Room = { line: 98, from: 88.4, to: 98, dir: -1 }
// The foot of the pole past the box: the middle of a row 60 pixels up, inside the opaque prompt box's rows (from about
// 34 to 86 pixels up; it only grows upward as lines are typed), in the app's pixels. So the figure is either beside the
// box on bare ground or wholly under it, unseen; never half out, never on the model line below.
const FOOT_Y = 60
// Where the shared labels stand when a shared place is asked (./place: its rooms across, and the band down the height
// a copy and its details take at sizes up to 1.6). Every pinned line runs through one of those rooms, so there a
// line's crisp mark yields to a soft end while its level lies in the band, and no bright mark lies under a figure.
// Nothing else of the picture changes, and with the idea's own labels nothing yields to them.
const SHARED_TOP: Shared = { rooms: [[1.2, 9], [15.5, 20.6], [89.5, 98.5]], band: [5, 22] }
const SHARED_FOOT: Shared = { rooms: [[1.2, 9], [67.8, 74.4], [89.5, 98.5]], band: [84, 97] }
const SHARED_AT: Partial<Record<Place, Shared[]>> = { top: [SHARED_TOP], foot: [SHARED_FOOT], split: [SHARED_TOP, SHARED_FOOT] }
// Some things are left out of windows too narrow for them, and some stand in for those only there, by masks set in the
// app's pixels from one edge of the window: no window size is told, and the app honors a mask. A mask tests where a
// thing stands, so it acts as a test of the window's width only from the far edge: a mask from the right edge for a
// thing on the left side (its distance from the right edge grows with the window), from the left edge for a thing on
// the right. Each is { from: 'left' | 'right', keep: 'left' | 'right', at, fade }: it keeps what lies on its `keep`
// side of a line `at` pixels from its edge, fading over `fade` pixels beyond the line (toward the side kept is whole,
// away is gone). Its opposite (`keep` turned round, the same line) shows exactly what it leaves out.
//   the left gap (GAP_GATE): its bob and figure, which keep to 21% of the width, show whole from a window about 2220
//     pixels wide (a wide window is about 2230 in the app's pixels) and are gone by about 2010 (a mid-width window, a
//     laptop, a narrow one), where with the pane open the column starts left of where the figure ends. The bob alone
//     shows from about 2080. Narrower, its line ends in the soft end.
//   a line between the inner copy and the corner that carries a copy (copies 3): its mark and figure under a gate of
//     their own, worked out from where its room ends (gateBetween, below).
//   the left corner standing in for the gap (CORNER_LEFT_GATE, for copies 1): its figure, from 2% to 9.5%, whole in
//     windows up to about 2040 pixels wide and gone by about 2230, so it is gone in a wide window, where the gap's
//     figure shows, and whole wherever the gap's is gone.
//   the right corner standing in for the foot of the pole past the box (CORNER_RIGHT_GATE, for copies 1): its figure,
//     back from 98% to 88.4%, whole up to about 1950 pixels and gone by about 2200, from where with no panels the foot's
//     figure stands clear of the block. (The foot's figure itself needs no mask: wherever the block comes over it, it is
//     wholly under the block.)
const GAP_GATE: Gate = { from: 'right', keep: 'left', at: 1702, fade: 50 }
const CORNER_LEFT_GATE: Gate = { from: 'right', keep: 'right', at: 1988, fade: 30 }
const CORNER_RIGHT_GATE: Gate = { from: 'left', keep: 'left', at: 1915, fade: 30 }
const opposite = (gate: Gate): Gate => ({ ...gate, keep: gate.keep === 'left' ? 'right' : 'left' })
// The lines between the inner copy and the corner that may carry a copy (copies 3). They are lines the picture already
// has (the unlabeled threads and poles), so a copy never adds a line. On the left every thread between the corner and
// the gap: each lies under a docked sidebar, and is gated out of windows where the column with the pane open would
// reach its figure. On the right only poles from 82%: one nearer 68% would put its figure on the column whenever the
// sidebar is docked (the column then reaches 74.8% of a wide window), which no mask can tell. Lines closer than 3% to
// the last one taken are passed over, so a figure keeps a room it can be read in.
const RIGHT_SAFE = 82
const SLOT_GAP = 3
// The room a figure on such a line reads into (left: to the right, short of the next labeled line; right: to the
// left), in percent of the width.
const BETWEEN_ROOM = { left: 7.5, right: 6 }
// The column's near edge, in the app's pixels, in the arrangement that brings it nearest each side's lines: with the
// pane open its left edge is half the window less 644 (half the pane, 259, and half the column, 385); with the sidebar
// docked its right edge is half the window plus 553.5 (half the sidebar, 168.5, and half the column).
const PANE_LEFT = 644
const SIDEBAR_RIGHT = 553.5
const BETWEEN_FADE = 30
// A between line's gate: whole from the window in which its room clears the column's near edge, from the far edge of
// the window (above). Its stand-in at the corner (where the corner carries no copy of its own) is whole up to the
// width where the between copy is gone, and gone about a tenth wider.
function gateBetween(room: Room, isLeft: boolean): { gate: Gate; standIn: Gate } {
  const edge = (isLeft ? room.to : room.from) / 100
  const whole = isLeft ? PANE_LEFT / (0.5 - edge) : SIDEBAR_RIGHT / (edge - 0.5)
  const at = Math.round(whole * (isLeft ? 1 - edge : edge)) - BETWEEN_FADE
  const gone = isLeft ? at / (1 - room.line / 100) : at / (room.line / 100)
  return {
    gate: isLeft ? { from: 'right', keep: 'left', at, fade: BETWEEN_FADE } : { from: 'left', keep: 'right', at, fade: BETWEEN_FADE },
    standIn: isLeft
      ? { from: 'right', keep: 'right', at: Math.round(gone * (1 - CORNER_LEFT.from / 100)), fade: BETWEEN_FADE }
      : { from: 'left', keep: 'left', at: Math.round(gone * (CORNER_RIGHT.to / 100)), fade: BETWEEN_FADE },
  }
}
// Opacity fades a copy's figure, words and lines, but its crisp mark (a bob or a torch, which is also the picture's
// mark at the level) no lower than this, so a faint reading is still found where its mark stands above the unlabeled
// lines' soft ends.
const MARK_FLOOR = 0.6
// The most a thread's color may differ from the paper in one channel (of 255) before it is drawn fainter (see litOf).
const REACH = 215
// How far the rest of the threads reach at width 1 (the right is wider: a pane is wider than a sidebar).
const LEFT = 30, RIGHT = 34
// Small fixed offsets for the unlabeled ends only, so they never stand in one level row; the labeled ones stand
// exactly at the level.
const JIT = [2.2, -1.6, 1.1, -2.4, 1.8, -0.8, 2.6, -1.9, 0.6, -1.2]

// How the copies repeat: how many, at what spacing (the fixed spacing, 1) and how strong (the fixed opacity, 1).
type Repeat = { copies: Copies; spacing: number; opacity?: number }

// The copies kept, as places in a side's list of carrying lines (0 the inner copy, `last` the corner). At spacing 1 the
// copies asked for spread evenly from the inner copy to the corner; spacing multiplies that pitch, from the inner copy,
// which never moves. Each copy stands at least one line past the one before; one that would pass the corner stops
// there, and the rest are left out. So copies 2 at spacing 1 is the inner copy and the corner, as auto. A half-way
// pitch goes to the nearer line. More copies than the side has lines count as one on every line.
function keptOf(rep: Repeat, last: number): number[] {
  const count = Math.min(rep.copies === 'auto' ? 2 : rep.copies, last + 1)
  if (count < 2 || last < 1) return [0]
  const pitch = (rep.spacing * last) / (count - 1)
  const kept = [0]
  for (let k = 1; k < count; k++) {
    const before = kept.at(-1) ?? 0
    const at = Math.min(last, Math.max(before + 1, Math.round(k * pitch - 1e-9)))
    if (at === before) break
    kept.push(at)
  }
  return kept
}

// One labeled line: where it stands and its room, the gate its crisp mark shows under (`crisp`) and the gate its
// figure shows under (`tag`; absent: every window), whether it has a figure (`hasTag`), whether it has no crisp mark
// at all (`isPlain`: the line ends in the soft end), and whether it lies between the inner copy and the corner.
type Pin = { at: Room; crisp?: Gate; isPlain?: boolean; hasTag: boolean; tag?: Gate; isBetween?: boolean }
// A side of the picture: `inner` (the copy kept first: the left gap; past the box, whose figure stands at the pole's
// foot, not at its torch), `corner`, their gates, `standIn` (the corner's gate when it stands in for the inner copy),
// whether the inner copy has a figure beside its mark and whether its mark is crisp, and `between`: the lines between
// that may carry a copy, ordered outward from the inner one.
type Side = { inner: Room; corner: Room; innerGate?: Gate; standIn: Gate; isInnerPlain?: boolean; hasInnerTag: boolean; between: number[] }

// The labeled lines of one side for the copies asked. The soft end of a gated crisp mark shows under the opposite gate.
// Where the corner carries no copy, its figure stands in for the outermost copy kept, under the opposite of that copy's
// gate, so n copies are at most n in any window and one copy is one copy in every window. Its crisp mark stays.
function pinsOf(side: Side, rep: Repeat, hasLabels: boolean): Pin[] {
  const { inner, corner, between } = side
  const isLeft = corner.dir > 0
  const slots = [inner.line, ...between, corner.line]
  const kept = keptOf(rep, slots.length - 1)
  const lines = kept.map(i => slots[i] ?? 0)
  // the next labeled line inward of a line (on the left the smallest to its right, on the right the largest to its left)
  const inward = (x: number) => (isLeft ? Math.min(...lines.filter(q => q > x)) : Math.max(...lines.filter(q => q < x)))
  const pins: Pin[] = []
  let standIn = side.standIn
  for (const i of kept) {
    const x = slots[i] ?? 0
    if (i === 0) pins.push({ at: inner, crisp: side.innerGate, isPlain: side.isInnerPlain, hasTag: hasLabels && side.hasInnerTag, tag: side.innerGate })
    else if (i === slots.length - 1) pins.push({ at: isLeft ? { ...corner, to: Math.min(corner.to, inward(x) - 0.8) } : corner, crisp: undefined, hasTag: hasLabels, tag: undefined })
    else {
      // a figure keeps short of the next labeled line's mark (half a mark and a gap, 0.8% of the width)
      const room: Room = isLeft
        ? { line: x, from: x, to: Math.min(x + BETWEEN_ROOM.left, inward(x) - 0.8), dir: 1 }
        : { line: x, from: Math.max(x - BETWEEN_ROOM.right, inward(x) + 0.8), to: x, dir: -1 }
      const gated = gateBetween(room, isLeft)
      pins.push({ at: room, crisp: gated.gate, hasTag: hasLabels, tag: gated.gate, isBetween: true })
      standIn = gated.standIn
    }
  }
  if (!kept.includes(slots.length - 1)) pins.push({ at: isLeft ? { ...corner, to: Math.min(corner.to, inward(corner.line) - 0.8) } : corner, crisp: undefined, hasTag: hasLabels, tag: standIn })
  return pins
}

// The lines between a side's inner copy and its corner that may carry a copy: unlabeled lines of the picture (their
// distances from the window's edge given), within the side's safe stretch, ordered outward and at least SLOT_GAP apart.
function betweenOf(inner: Room, corner: Room, xs: number[]): number[] {
  const isLeft = corner.dir > 0
  const inside = xs.filter(x => (isLeft ? x > corner.line && x < inner.line : x >= RIGHT_SAFE && x < corner.line)).sort((a, b) => (isLeft ? b - a : a - b))
  const taken: number[] = []
  for (const x of inside) if (Math.abs(x - (taken.at(-1) ?? inner.line)) >= SLOT_GAP && Math.abs(corner.line - x) >= SLOT_GAP) taken.push(x)
  return taken
}

// The unlabeled threads, spread over the zone (distances from the window's edge), skipping any too near a pinned one.
function spread(count: number, zone: number, pins: number[]): number[] {
  const out: number[] = []
  for (let i = 0; i < count; i++) {
    const x = (zone * (i + 0.5)) / count
    if (!pins.some(q => Math.abs(q - x) < 2.4)) out.push(x)
  }
  return out
}

// A box laid out in true aspect around a point: 1 unit = 0.1% of the window's height, or of its width when the
// window is taller than wide.
const box = (x: number, y: number, half: number, inner: string, wide = 1) => {
  const hb = half / 5
  const wb = hb * wide
  return `<svg x="${n(x - wb / 2)}%" y="${n(y - hb / 2)}%" width="${n(wb)}%" height="${n(hb)}%" viewBox="${n(-half * wide)} ${n(-half)} ${n(2 * half * wide)} ${n(2 * half)}" preserveAspectRatio="xMidYMid meet">${inner}</svg>`
}

// One step of a path: its command and its numbers, in mark units.
type Step = [string, ...number[]]
// A closed path from points in mark units, scaled by s and moved to (ox, oy).
const path = (cmds: Step[], s: number, ox: number, oy: number, fill: string, o: number) =>
  `<path d="${cmds.map(([c, ...v]) => c + v.map((q, i) => n(i % 2 ? oy + q * s : ox + q * s)).join(' ')).join('')}Z" fill="${fill}"${o < 1 ? ` fill-opacity="${op(o)}"` : ''}/>`
// The context's mark: a plumb bob, tied to its thread at (0,0): an eye, a cap, a round shoulder and a conical point.
const BOB: Record<'eye' | 'cap' | 'body' | 'facet', Step[]> = {
  eye: [['M', -1.4, 0], ['L', 1.4, 0], ['L', 1.4, 2.2], ['L', -1.4, 2.2]],
  cap: [['M', -4.2, 2.2], ['L', 4.2, 2.2], ['L', 4.2, 7.4], ['L', -4.2, 7.4]],
  body: [['M', -4.2, 8.3], ['L', -7.4, 10.2], ['C', -8.1, 11.4, -8.1, 15, -7.5, 17], ['L', 0, 36], ['L', 7.5, 17], ['C', 8.1, 15, 8.1, 11.4, 7.4, 10.2], ['L', 4.2, 8.3]],
  facet: [['M', 0.8, 9.1], ['L', 3.9, 9.1], ['L', 6, 10.8], ['C', 6.4, 12.2, 6.4, 15, 5.8, 16.9], ['L', 0.6, 31]],
}
// The week's mark: a torch on its pole's top at (0,0): a cone of a cup, a rim, and a flame standing in it.
const TORCH: Record<'cup' | 'rim' | 'flame' | 'core', Step[]> = {
  cup: [['M', -1.8, 0], ['L', -5.6, -7.4], ['L', 5.6, -7.4], ['L', 1.8, 0]],
  rim: [['M', -7.4, -7.4], ['L', 7.4, -7.4], ['L', 7.4, -9.8], ['L', -7.4, -9.8]],
  flame: [['M', 0, -34], ['C', 3, -28, 8, -23, 6.4, -15], ['C', 5.6, -11.5, 3.4, -9.4, 0, -9.4], ['C', -3.4, -9.4, -5.6, -11.5, -6.4, -15], ['C', -7.4, -20, -3.2, -22, -2, -27], ['C', -1, -24, 1, -27.5, 0, -34]],
  core: [['M', 0, -23], ['C', 2.4, -19, 3.6, -16, 2.6, -13], ['C', 1.8, -10.8, -1.8, -10.8, -2.6, -13], ['C', -3.6, -16, -2, -18.5, 0, -23]],
}

// The two marks for the shared labels (./place), in its form: the same shapes, fitted to its 20-unit square around
// the origin in one color. The second tone of the drawing becomes a hole with a quieter fill: the bob's lit facet, the
// flame's inner tongue; the bob's eye and cap and the torch's cup and rim are a little quieter than the body.
const pathData = (cmds: Step[], s: number, ox: number, oy: number) => cmds.map(([c, ...v]) => c + v.map((q, i) => n(i % 2 ? oy + q * s : ox + q * s)).join(' ')).join('') + 'Z'
const BOB_FIT = 20 / 36
const TORCH_FIT = 20 / 34
const bobPart = (cmds: Step[]) => pathData(cmds, BOB_FIT, 0, -18 * BOB_FIT)
const torchPart = (cmds: Step[]) => pathData(cmds, TORCH_FIT, 0, 17 * TORCH_FIT)
export const marks: Marks = {
  context: [
    { d: bobPart(BOB.eye) + bobPart(BOB.cap), opacity: 0.75 },
    { d: bobPart(BOB.body) + bobPart(BOB.facet), hasHoles: true },
    { d: bobPart(BOB.facet), opacity: 0.4 },
  ],
  week: [
    { d: torchPart(TORCH.cup) + torchPart(TORCH.rim), opacity: 0.7 },
    { d: torchPart(TORCH.flame) + torchPart(TORCH.core), hasHoles: true },
    { d: torchPart(TORCH.core), opacity: 0.45 },
  ],
}

export function draw(data: Data, options: Options): string {
  const { place, copies, labels, details } = knobsOf(options)
  const p = options.palette
  const light = isLight(p)
  const I = clamp(FIXED_KNOBS.intensity, 0.4, 1.6)
  const W = clamp(FIXED_KNOBS.width, 0.5, 1.5)
  const S = clamp(FIXED_KNOBS.size, 0.6, 1.6)
  // Soft things (glows, thread widths) grow with the square root of size; marks and labels nearly in proportion.
  const Q = Math.sqrt(S)
  const Z = S ** 0.85
  const rep: Repeat = { copies, spacing: FIXED_KNOBS.spacing, opacity: FIXED_KNOBS.opacity }
  const strength = rep.opacity ?? 1
  // Opacity fades every label group and nothing of the picture: the figures, words and lines to its value, the crisp
  // marks (each copy's mark, and the picture's at the level) no lower than MARK_FLOOR. With the labels off nothing is a
  // label, so the marks keep their strength, and the copies asked do not change which lines are labeled.
  const fade = labels !== 'off' && strength < 1 ? ` opacity="${op(strength)}"` : ''
  const markFade = labels !== 'off' && strength < 1 ? ` opacity="${op(Math.max(MARK_FLOOR, strength))}"` : ''
  const pinRep: Repeat = labels !== 'off' ? rep : { copies: 'auto', spacing: 1 }

  const ctx = data.context
  const hasCtx = ctx !== undefined && Number.isFinite(ctx)
  const shares = levels(data)
  const c = percentOf(shares.context)
  // The week: the first seven_day window whose level is a number, as ./place reads it, so the picture and the shared
  // labels name the same week.
  const week = (data.windows ?? []).find(w => w.kind === 'seven_day' && Number.isFinite(w.used))
  const hasWeek = week !== undefined && Number.isFinite(week.used)
  const w = percentOf(shares.week)

  // The context keeps its hue; near compaction its bobs whiten (by night) or darken to ink (by day), and in the last
  // few percent the bob's facet turns alarm.
  const ch = heat(c, compactAt(data))
  const cool = p.cool
  const coolHot = mix(cool, light ? p.ink : '#ffffff', 0.5 * ch)
  const brink = hasCtx && c >= compactAt(data) - 5
  const warm = heated(p, p.warm, heat(w, 100))

  // Intensity drives what lies free of the cap: the threads (strength and width), the crisp marks, the glows, and the
  // dark wash only at the window's outer edge, where no text column ever reaches.
  const k = (v: number, cap: number) => Math.min(cap, v * I)
  const mo = Math.min(1, 0.55 + 0.45 * I)
  const washOf = (color: string) => alphaTo(p.ground, color, lum(p.ground) + Math.min(0.062, 0.03 + 0.02 * I))
  const L = LEFT * W, R = RIGHT * W
  const count = Math.max(3, Math.min(10, Math.round(6 / S)))
  // Half a thread's soft width in units; by day a little wider, a line of wet ink rather than a filament of light.
  const hw = 7 * Q * (0.85 + 0.15 * I) * (light ? 1.25 : 1)
  // A lit part's strength (capped where it lies behind words), how dim it runs at its anchored end, and the track's
  // share of it: the track is clearly fainter than even the dimmest lit stretch.
  const lit = light ? k(0.24, 0.32) : k(0.2, 0.28)
  const FAR = 0.5, TRACK = 0.26
  // By day a thread's steepest step from the paper is its color's largest channel difference from the ground times its
  // strength. A thread whose color lies further from the ground than REACH is drawn fainter in proportion, so it steps
  // no harder than the idea's own threads (whose reach is 215 at most, at every level): grid's and ember's cool, the
  // furthest from their paper of all the palettes, lose about a tenth. Below REACH the strength is the one above.
  const litOf = (color: string) => {
    const [a, b] = [rgb(color), rgb(p.ground)]
    const reach = Math.max(...a.map((v, i) => Math.abs(v - (b[i] ?? 0))))
    return light && reach > REACH ? lit * (REACH / reach) : lit
  }

  // The marks' colors.
  const C = light
    ? { body: mix(coolHot, p.ink, 0.3), facet: brink ? p.alarm : mix(cool, p.ground, 0.55), cap: mix(cool, p.ink, 0.6), text: mix(cool, p.ink, 0.45) }
    : { body: mix(coolHot, '#ffffff', 0.12), facet: brink ? p.alarm : mix(coolHot, '#ffffff', 0.7), cap: mix(cool, p.ground, 0.2), text: mix(cool, '#ffffff', 0.3) }
  const T = light
    ? { flame: mix(warm, p.ink, 0.2), core: mix(warm, p.ground, 0.6), cup: mix(warm, p.ink, 0.6), text: mix(warm, p.ink, 0.45) }
    : { flame: mix(warm, '#ffffff', 0.1), core: mix(warm, '#ffffff', 0.65), cup: mix(mix(warm, p.ink, 0.35), p.ground, 0.3), text: mix(warm, '#ffffff', 0.3) }
  const mark = (which: 'ctx' | 'week', s: number, ox: number, oy: number) => which === 'ctx'
    ? path(BOB.eye, s, ox, oy, C.cap, mo) + path(BOB.cap, s, ox, oy, C.cap, mo) + path(BOB.body, s, ox, oy, C.body, mo) + path(BOB.facet, s, ox, oy, C.facet, mo)
    : path(TORCH.cup, s, ox, oy, T.cup, mo) + path(TORCH.rim, s, ox, oy, T.cup, mo) + path(TORCH.flame, s, ox, oy, T.flame, mo) + path(TORCH.core, s, ox, oy, T.core, mo)

  let defs = ''
  let field = ''                // the stretched layer (preserveAspectRatio none): the dark washes
  let threads = ''              // true-aspect threads and poles, lit parts and tracks
  let glows = ''                // true-aspect soft glows (by day, pools of tint) at the bobs and torches
  let tags = ''                 // the crisp marks shown in every window (class sk-label)
  // A thread's soft cross-section, and its fade along it: `far` at the anchored end, full at the bob (or torch).
  const strandDefs = (id: string, color: string, top: number, far: number, up: boolean) => {
    const prof = [[0, 0], [0.2, 0.06], [0.35, 0.38], [0.5, 1], [0.65, 0.38], [0.8, 0.06], [1, 0]] as const
    return `<linearGradient id="sk-thr-${id}" x1="0" y1="0" x2="1" y2="0">${prof.map(([o, a]) => `<stop offset="${o}" stop-color="${color}" stop-opacity="${op(top * a)}"/>`).join('')}</linearGradient>` +
      `<linearGradient id="sk-fade-${id}" x1="0" y1="${up ? 1 : 0}" x2="0" y2="${up ? 0 : 1}"><stop offset="0" stop-color="#fff" stop-opacity="${op(far)}"/><stop offset="1" stop-color="#fff" stop-opacity="1"/></linearGradient>` +
      `<mask id="sk-mask-${id}" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#sk-fade-${id})"/></mask>`
  }
  // By night only: a deep wash over a side, strongest at the window's edge (stronger still in its outer 9%, which no
  // text column reaches, as intensity rises), fading inward, and reaching from the top down to the bobs (or from the
  // foot up to the torches). By day the paper stays clean and each mark has its own pool of tint instead.
  const wash = (id: string, color: string, a: number, x0: number, x1: number, y0: number, y1: number, fromRight: boolean, edge: number) => {
    const f = clamp(90 / (x1 - x0), 0.08, 0.4)
    const hs = [[0, 0.7 + 0.8 * I], [f, 0.95], [0.45, 0.82], [0.75, 0.4], [1, 0]] as const
    const e = clamp(edge, 0.05, 0.95)
    defs += `<linearGradient id="sk-wash-${id}" x1="${fromRight ? 1 : 0}" y1="0" x2="${fromRight ? 0 : 1}" y2="0">${hs.map(([o, v]) => `<stop offset="${op(o)}" stop-color="${color}" stop-opacity="${op(a * v)}"/>`).join('')}</linearGradient>` +
      `<linearGradient id="sk-wfade-${id}" x1="0" y1="${fromRight ? 1 : 0}" x2="0" y2="${fromRight ? 0 : 1}"><stop offset="0" stop-color="#fff" stop-opacity="0.45"/><stop offset="${op(e)}" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
      `<mask id="sk-wmask-${id}" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#sk-wfade-${id})"/></mask>`
    return `<rect x="${n(x0)}" y="${n(Math.max(0, y0) * 10)}" width="${n(x1 - x0)}" height="${n((Math.min(100, y1) - Math.max(0, y0)) * 10)}" fill="url(#sk-wash-${id})" mask="url(#sk-wmask-${id})"/>`
  }
  const strand = (x: number, y0: number, y1: number, id: string) => {
    const h = Math.max(0.5, y1 - y0)
    return `<svg x="${n(x - 3)}%" y="${n(y0)}%" width="6%" height="${n(h)}%" viewBox="${n(-hw)} 0 ${n(2 * hw)} ${n(h * 10)}" preserveAspectRatio="xMidYMin meet"><rect x="${n(-hw)}" width="${n(2 * hw)}" height="${n(h * 10)}" fill="url(#sk-thr-${id})" mask="url(#sk-mask-${id})"/></svg>`
  }

  // ---- the figures ----
  // What they say beyond the base (the figure, with words its word): the details shown that this idea carries, drawn
  // whenever the labels are not off.
  const checked: readonly Detail[] = details
  const hasLabels = labels !== 'off'
  // Whether a pinned line's crisp mark, spanning `from` to `to` down the height at `x`, would lie under a shared copy...
  const sharedAt = SHARED_AT[place] ?? []
  const yields = (x: number, from: number, to: number) => sharedAt.some(({ rooms, band }) => rooms.some(([a, b]) => x >= a && x <= b) && from < band[1] && to > band[0])
  const shows = (name: Detail) => hasLabels && (meta.details ?? []).includes(name) && checked.includes(name)
  // Each label color is the reading's own, brought only as far toward ink (by day) or white (by night) as it needs to
  // read on the ground: a figure at 4.5:1, its quieter word, reset and lines at 4:1.
  const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const readOn = (color: string, ratio: number) => {
    const toward = light ? p.ink : '#ffffff'
    for (let t = 0; t < 1; t += 0.05) { const tried = mix(color, toward, t); if (contrast(tried, p.ground) >= ratio) return tried }
    return toward
  }
  const quietOf = (color: string) => readOn(mix(color, p.ground, light ? 0.25 : 0.3), 4)
  const ink = { ctx: readOn(C.text, 4.5), week: readOn(T.text, 4.5) }
  // Sizes in label units: the figure about the app's own text, its word and the hanging lines a little smaller (12.5,
  // about 9 of the app's points in a laptop's window: smaller is a blur there).
  const FIGURE = 15 * Z, WORD = 12.5 * Z, LINE = 12.5 * Z, STEP = 15.5 * Z, ROW = 24 * Z
  const ADVANCE = 0.602
  // How far a figure stands from its line: clear of the crisp mark's widest part (8 units at size 1) by a little.
  const OFF = 11 * Z
  const half = ROW / 20
  // A box of label units (0.1% of the window's height each) in a room across: it keeps to the line's side, and shrinks
  // only where the room is too narrow for it. The line is at the box's edge. Everything it draws lies inside its
  // viewBox (the app draws nothing outside a nested svg's box): the row's box is a whole row high, from above the
  // capitals to below the descenders.
  const roomed = (at: Room, y: number, height: number, width: number, top: number, inner: string, vAlign = top < 0 ? 'YMid' : 'YMin') =>
    `<svg x="${n(at.from)}%" y="${n(y)}%" width="${n(at.to - at.from)}%" height="${n(height / 10)}%" viewBox="${n(at.dir > 0 ? 0 : -width)} ${n(top)} ${n(width)} ${n(height)}" preserveAspectRatio="${at.dir > 0 ? 'xMin' : 'xMax'}${vAlign} meet">${inner}</svg>`
  // One reading's words: the figure in bold (found at a glance), then quieter, in the regular weight, its word and, for
  // the week, its reset: the window's word for it as handed in, written as it stands.
  const wordsOf = (which: 'ctx' | 'week') => {
    const isCtx = which === 'ctx'
    const word = labels === 'words' ? (isCtx ? 'ctx' : 'week') : ''
    const reset = !isCtx && shows('reset') ? (week?.resetsWord ?? '') : ''
    return { figure: percentWord(isCtx ? c : w), tail: [word, reset].filter(Boolean).join(' · ') }
  }
  // The figure beside a crisp mark, with its word (and the week's reset) under it, quieter and smaller, as eitr's pair
  // stands: no mark of its own, for the crisp mark beside it is its mark. Stacked, it is narrow enough that the figure
  // keeps its size in the narrowest room (a narrow window's corner), where one line shrank it to a speck. Returns the
  // inner drawing, its width and its height in label units, and its top (the figure's row is centered on 0).
  const tagOf = (which: 'ctx' | 'week', dir: number) => {
    const { figure, tail } = wordsOf(which)
    const x = dir * OFF
    const anchor = dir < 0 ? ' text-anchor="end"' : ''
    const inner = `<text x="${n(x)}" y="${n(0.36 * FIGURE)}" font-family="monospace" font-size="${n(FIGURE)}" font-weight="bold" fill="${ink[which]}"${anchor}>${esc(figure)}</text>` +
      (tail ? `<text x="${n(x)}" y="${n(0.36 * FIGURE + 1.1 * WORD)}" font-family="monospace" font-size="${n(WORD)}" fill="${quietOf(ink[which])}"${anchor}>${esc(tail)}</text>` : '')
    // the word's descenders end 0.24 of its size under its baseline, inside the 1.15 sizes added below the row
    return { inner, width: OFF + ADVANCE * Math.max(figure.length * FIGURE, tail.length * WORD) + 2, height: ROW + (tail ? 1.15 * WORD : 0), top: -ROW / 2 }
  }
  // The figure at the foot of the pole past the box, as the pole stands on it: a small crisp torch on the pole, this
  // copy's mark, and beside it the figure over its words, stacked as at the right corner, so the week has one shape.
  // The torch stands in a true-aspect box of its own, centered on the pole (half of it reaches left of the line, which a
  // box starting at the line could not hold); the words in a box from the line. Both are centered, by their ink, on the
  // row 60 pixels up, so the pair keeps inside the prompt box's rows. Returns the torch and the words apart: opacity
  // takes the torch, a mark, no lower than MARK_FLOOR.
  const footOf = () => {
    const tag = tagOf('week', 1)
    // (tagOf sets the figure 11 units from the line, clear of this torch's rim, 6 units each side at size 1)
    // as tall as the pair's ink at size 1 (about 27 units), so it reads as the pair's mark; no larger above size 1, as
    // its left half reaches left of the pole, and a mid-width window's pane starts at 67.6% (6 units of room at most)
    const m = 0.8 * Math.min(Z, 1)
    const torch = box(PAST_BOX.line, 100, 14 * Z, mark('week', m, 0, 17 * m))
    // the ink runs from the figure's capitals (0.36 of its size above the row's middle) to the word's descenders (1.34
    // of the word's size under the figure's baseline), so its middle is 0.67 of the word's size under the row's middle
    const middle = tag.height > ROW ? 0.67 * WORD : 0
    return { torch, words: roomed(PAST_BOX, 100 - half - middle / 10, tag.height, tag.width, tag.top, tag.inner) }
  }
  // What hangs under the context's figure, as its threads hang: its largest parts (a bead in the part's color on the
  // thread), its tokens, where it compacts (only while the room kept free is told). Under the figure where the window
  // has room below; above it (from the figure up the lit thread) when the bob is so low that they would run off the foot.
  const hanging: { words: string; bead?: string }[] = []
  if (shows('breakdown')) for (const [name, share] of (data.parts ?? []).filter(([, v]) => Number.isFinite(v) && v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3)) hanging.push({ words: `${name} ${percentWord(share)}`, bead: partColor(p, name) })
  if (shows('tokens') && ctx !== undefined && hasCtx && data.window !== undefined && Number.isFinite(data.window) && data.window > 0) hanging.push({ words: `${tokensWord((ctx / 100) * data.window)} of ${tokensWord(data.window)}` })
  if (shows('compact') && isBufferTold(data)) hanging.push({ words: `compacts at ${percentWord(compactAt(data))}` })
  const hangOf = (dir: number) => {
    const tone = quietOf(ink.ctx)
    const inner = hanging.map(({ words, bead }, i) => {
      const y = (i + 0.8) * STEP
      // the bead sits just beside the thread, inside the box (which starts at the line)
      return (bead ? `<circle cx="${n(dir * 4 * Z)}" cy="${n(y - 0.34 * LINE)}" r="${n(2.6 * Z)}" fill="${bead}"/>` : '') +
        `<text x="${n(dir * OFF)}" y="${n(y)}" font-family="monospace" font-size="${n(LINE)}" fill="${tone}"${dir < 0 ? ' text-anchor="end"' : ''}>${esc(words)}</text>`
    }).join('')
    // the last line's descenders fit in the 0.3 of a row below it
    return { inner, width: OFF + ADVANCE * LINE * Math.max(...hanging.map(({ words }) => words.length)) + 2, height: (hanging.length + 0.3) * STEP }
  }
  // The gates used, by id: each becomes a mask in the defs.
  const gates = new Map<string, Gate>()
  const gateAttr = (gate: Gate | undefined) => {
    if (!gate) return ''
    const id = `sk-gate-${gate.from[0]}${gate.keep[0]}${gate.at}-${gate.fade}`
    gates.set(id, gate)
    return ` mask="url(#${id})"`
  }
  let masked = ''
  let figures = ''
  // A crisp mark on a labeled line: in every window, or under its gate with the soft end under the opposite one, so
  // a window too narrow for the crisp mark to stand clear shows the soft end in its place, and none shows both.
  const crispAt = (gate: Gate | undefined, crisp: string, soft: string) => {
    if (!gate) { tags += crisp; return }
    masked += `<g class="sk-label"${gateAttr(gate)}${markFade}>${crisp}</g>`
    glows += `<g${gateAttr(opposite(gate))}>${soft}</g>`
  }
  // A figure riding beside its crisp mark: a flat label group (under its gate, if it has one) holding the figure's
  // row centered at `y` (percent of the height) and, for the context, what hangs under it. What hangs goes under the
  // first copy and the corner's only: a line between has a room too narrow for it, where it shrank to specks.
  const ride = (pin: Pin, which: 'ctx' | 'week', y: number) => {
    if (!pin.hasTag) return
    const row = tagOf(which, pin.at.dir)
    let body = roomed(pin.at, y - half, row.height, row.width, row.top, row.inner)
    if (which === 'ctx' && hanging.length && !pin.isBetween) {
      const hang = hangOf(pin.at.dir)
      const rowFoot = y - half + row.height / 10
      const isAbove = rowFoot + hang.height / 10 > 97
      const top = isAbove ? y - half - hang.height / 10 : rowFoot
      body += roomed(pin.at, top, hang.height, hang.width, 0, hang.inner, isAbove ? 'YMax' : 'YMin')
    }
    figures += `<g class="sk-label"${gateAttr(pin.tag)}${fade}>${body}</g>`
  }
  // A line of a side: a labeled one (`pin`) or an unlabeled one (`i`, its place in the spread, for its offset).
  type Line = { x: number; pin?: Pin; i: number }

  // ---- the context: threads from the top of the left side, lit down to their bobs ----
  const dC = DOWN(c)
  {
    if (!light) field += wash('c', cool, washOf(cool) * (0.35 + 0.65 * (c / 100)), 0, L * 13, 0, dC + 9, false, (dC - 6) / (dC + 9))
    const tc = light ? mix(cool, p.ink, 0.2) : cool
    const lc = litOf(tc)
    defs += strandDefs('c', tc, lc, FAR, false) + strandDefs('tc', tc, lc * TRACK, 1, false)
    const g = light ? k(0.2, 0.28) : k(0.11, 0.18)
    const free = spread(count, L, [LEFT_GAP.line, CORNER_LEFT.line]).map((x, i) => ({ x, i }))
    const side: Side = { inner: LEFT_GAP, corner: CORNER_LEFT, innerGate: GAP_GATE, standIn: CORNER_LEFT_GATE, hasInnerTag: true, between: betweenOf(LEFT_GAP, CORNER_LEFT, free.map(({ x }) => x)) }
    const pins = pinsOf(side, pinRep, hasLabels && hasCtx)
    const lines: Line[] = [...pins.map(pin => ({ x: pin.at.line, pin, i: 0 })), ...free.filter(({ x }) => !pins.some(pin => pin.at.line === x))]
    for (const [j, { x, pin, i }] of lines.entries()) {
      // With no context told the threads hang bare: each its quiet track from the top to the foot, with no lit stretch,
      // no bob and no crisp mark, so nothing reads as a level of nothing.
      if (!hasCtx) {
        threads += strand(x, 0, 100, 'tc')
        continue
      }
      const d = pin ? dC : clamp(dC + (JIT[i % JIT.length] ?? 0), 3, 95)
      threads += strand(x, 0, d, 'c') + strand(x, d, 100, 'tc')
      const at = d + 1.5 * Z
      const isCrisp = pin && !pin.isPlain && !yields(x, d, d + 3.6 * Z)
      const soft = `<ellipse rx="${n(9 * Q)}" ry="${n(16 * Q)}" fill="url(#sk-bob-c)" fill-opacity="${op(I / 1.6)}"/>`
      glows += box(x, at, 60 * Q, `<g class="sk-weight-${j % 3} sk-move"><circle r="${n(60 * Q)}" fill="url(#sk-glow-c)" fill-opacity="${op(g / 0.5)}"/>` + (isCrisp ? '' : soft) + '</g>')
      if (pin && isCrisp) crispAt(pin.crisp, box(x, d, 40 * Z, mark('ctx', Z, 0, 0)), box(x, at, 60 * Q, `<g class="sk-weight-${j % 3} sk-move">${soft}</g>`))
      // the figure stands level with the bob's shoulder, its widest part
      if (pin) ride(pin, 'ctx', d + 1.3 * Z)
    }
    const gc = light ? mix(coolHot, p.ink, 0.15) : coolHot
    const bc = light ? mix(cool, p.ink, 0.3) : mix(coolHot, '#ffffff', 0.2)
    const bo = light ? 0.5 : 0.45
    defs += `<radialGradient id="sk-bob-c" cy="0.45"><stop offset="0" stop-color="${bc}" stop-opacity="${op(bo)}"/><stop offset="0.3" stop-color="${bc}" stop-opacity="${op(bo * 0.7)}"/><stop offset="0.62" stop-color="${bc}" stop-opacity="${op(bo * 0.25)}"/><stop offset="1" stop-color="${bc}" stop-opacity="0"/></radialGradient>`
    defs += `<radialGradient id="sk-glow-c"><stop offset="0" stop-color="${gc}" stop-opacity="0.5"/><stop offset="0.18" stop-color="${gc}" stop-opacity="0.3"/><stop offset="0.5" stop-color="${gc}" stop-opacity="0.08"/><stop offset="1" stop-color="${gc}" stop-opacity="0"/></radialGradient>`
  }

  // ---- the week: poles from the foot of the right side, lit up to their torches ----
  if (hasWeek) {
    const uW = UP(w)
    if (!light) field += wash('w', warm, washOf(warm) * (0.35 + 0.65 * (w / 100)), 1000 - R * 13, 1000, uW - 9, 100, true, (100 - uW - 6) / (100 - uW + 9))
    const tw = light ? mix(warm, p.ink, 0.2) : warm
    const lw = litOf(tw)
    defs += strandDefs('w', tw, lw, FAR, true) + strandDefs('tw', tw, lw * TRACK, 1, true)
    const g = light ? k(0.22, 0.3) : k(0.11, 0.18)
    const free = spread(count, R, [100 - PAST_BOX.line, 100 - CORNER_RIGHT.line]).map((dist, i) => ({ x: 100 - dist, i }))
    const side: Side = { inner: PAST_BOX, corner: CORNER_RIGHT, isInnerPlain: true, standIn: CORNER_RIGHT_GATE, hasInnerTag: false, between: betweenOf(PAST_BOX, CORNER_RIGHT, free.map(({ x }) => x)) }
    const pins = pinsOf(side, pinRep, hasLabels)
    const lines: Line[] = [...pins.map(pin => ({ x: pin.at.line, pin, i: 0 })), ...free.filter(({ x }) => !pins.some(pin => pin.at.line === x))]
    for (const [j, { x, pin, i }] of lines.entries()) {
      const u = pin ? uW : clamp(uW + (JIT[(i + 3) % JIT.length] ?? 0), 5, 97)
      threads += strand(x, u, 100, 'w') + strand(x, 0, u, 'tw')
      const at = u - 2.2 * Z
      const isCrisp = pin && !pin.isPlain && !yields(x, u - 3.4 * Z, u)
      const soft = `<ellipse rx="${n(9 * Q)}" ry="${n(16 * Q)}" fill="url(#sk-bob-w)" fill-opacity="${op(I / 1.6)}"/>`
      glows += box(x, at, 60 * Q, `<g class="sk-torch-${j % 3} sk-move"><ellipse rx="${n(36 * Q)}" ry="${n(60 * Q)}" fill="url(#sk-glow-w)" fill-opacity="${op(g / 0.5)}"/>` + (isCrisp ? '' : soft) + '</g>')
      if (pin && isCrisp) crispAt(pin.crisp, box(x, u, 40 * Z, mark('week', Z, 0, 0)), box(x, at, 60 * Q, `<g class="sk-torch-${j % 3} sk-move">${soft}</g>`))
      // the figure stands level with the flame's widest part
      if (pin) ride(pin, 'week', u - 1.6 * Z)
    }
    // The pole past the box stands on its figure, in the prompt box's rows: copies 1 keeps it first.
    if (hasLabels) {
      const foot = footOf()
      figures += `<g class="sk-label" transform="translate(0 ${-FOOT_Y})"${markFade}>${foot.torch}</g><g class="sk-label" transform="translate(0 ${-FOOT_Y})"${fade}>${foot.words}</g>`
    }
    const gw = light ? mix(warm, p.ink, 0.1) : warm
    const bw = light ? mix(warm, p.ink, 0.2) : mix(warm, '#ffffff', 0.25)
    const bo = light ? 0.52 : 0.45
    defs += `<radialGradient id="sk-bob-w" cy="0.62" fy="0.72"><stop offset="0" stop-color="${bw}" stop-opacity="${op(bo)}"/><stop offset="0.3" stop-color="${bw}" stop-opacity="${op(bo * 0.7)}"/><stop offset="0.62" stop-color="${bw}" stop-opacity="${op(bo * 0.25)}"/><stop offset="1" stop-color="${bw}" stop-opacity="0"/></radialGradient>`
    defs += `<radialGradient id="sk-glow-w" cy="0.55"><stop offset="0" stop-color="${gw}" stop-opacity="0.5"/><stop offset="0.18" stop-color="${gw}" stop-opacity="0.3"/><stop offset="0.5" stop-color="${gw}" stop-opacity="0.08"/><stop offset="1" stop-color="${gw}" stop-opacity="0"/></radialGradient>`
  }

  // The gates as masks, in the root's units (the app's pixels): white on the side kept, the fade beyond the line. A
  // gate from the right edge places its rects at 100% moved back; one from the left at its pixels.
  if (gates.size) defs += '<linearGradient id="sk-gate-fall" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><linearGradient id="sk-gate-rise" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient>'
  for (const [id, { from, keep, at, fade: soft }] of gates) {
    // from the right: the line at 100% - at, the fade on the side away from what is kept
    const rects = from === 'right'
      ? (keep === 'left'
          ? `<rect width="100%" height="100%" fill="#fff" transform="translate(-${at + soft} 0)"/><rect x="100%" width="${soft}" height="100%" fill="url(#sk-gate-fall)" transform="translate(-${at + soft} 0)"/>`
          : `<rect x="100%" width="${at}" height="100%" fill="#fff" transform="translate(-${at} 0)"/><rect x="100%" width="${soft}" height="100%" fill="url(#sk-gate-rise)" transform="translate(-${at + soft} 0)"/>`)
      : (keep === 'left'
          ? `<rect width="${at}" height="100%" fill="#fff"/><rect x="${at}" width="${soft}" height="100%" fill="url(#sk-gate-fall)"/>`
          : `<rect x="${at}" width="${soft}" height="100%" fill="url(#sk-gate-rise)"/><rect x="${at + soft}" width="100%" height="100%" fill="#fff"/>`)
    defs += `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">${rects}</mask>`
  }
  const ground = light
    ? `<linearGradient id="sk-ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.ground}"/><stop offset="1" stop-color="${mix(p.ground, p.deep, 0.35)}"/></linearGradient>`
    : `<linearGradient id="sk-ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(p.ground, p.deep, 0.25)}"/><stop offset="1" stop-color="${p.ground}"/></linearGradient>`
  // Motion: the bobs' light breathes slowly, the torches' a little quicker; each starts from the resting look. Every
  // element that breathes also carries sk-move, and the last rule stills them all where the system asks for less motion.
  const style = '<style>@keyframes sk-breathe{0%,100%{opacity:1}50%{opacity:0.72}}.sk-weight-0{animation:sk-breathe 9s ease-in-out infinite}.sk-weight-1{animation:sk-breathe 11s ease-in-out infinite}.sk-weight-2{animation:sk-breathe 13s ease-in-out infinite}.sk-torch-0{animation:sk-breathe 4.6s ease-in-out infinite}.sk-torch-1{animation:sk-breathe 5.4s ease-in-out infinite}.sk-torch-2{animation:sk-breathe 6.3s ease-in-out infinite}@media (prefers-reduced-motion: reduce){.sk-move{animation:none}}</style>'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">${style}<defs>${ground}${defs}</defs>` +
    `<svg width="100%" height="100%" viewBox="0 0 1000 1000" preserveAspectRatio="none"><rect width="1000" height="1000" fill="url(#sk-ground)"/>${field}</svg>` +
    threads + glows +
    (tags ? `<g class="sk-label"${markFade}>${tags}</g>` : '') + masked + figures +
    `</svg>`
}
