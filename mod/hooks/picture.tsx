// The pictures, pure SVG and drawn on Desktop only: the hologram in the pane, the band's picture,
// and the rails of presses under both. Each is handed the look of the surface it is drawn on: the
// pane's, or the band's, which can differ.
import type { Card, Run, Task } from '../types'
import { MAX_DEPTH, ROW_STEP, TIP_STEP_MS } from './constants'
import type { Look } from './palette'
import { fmtAge, PLAIN, WIDE } from './text'
import { clip, esc, fmtDur, fmtTok, forest, hasHue, hue, isFinished, modelShort, runColor, runProgress, shown, STATE_MARK, tokens } from './view'

// ---------- the hologram (Desktop only) ----------

// A letter's width as a share of its font size, in a monospace face. Whatever fits text to a space measures with it.
const LETTER = 0.62
const FACE = 'ui-monospace,Menlo,Consolas,monospace'

// The hologram's text classes, in px. Nothing is set below 11: Desktop draws the SVG at its own
// size or smaller, and smaller type is hard to read there.
type TextStyle = { size: number; weight: number; spacing: number }
const TEXT = {
  hd: { size: 11, weight: 600, spacing: 3 },
  st: { size: 11, weight: 500, spacing: 1.5 },
  lbl: { size: 11, weight: 400, spacing: 0 },
  dim: { size: 11, weight: 400, spacing: 0 },
  wf: { size: 11, weight: 600, spacing: 0.5 },
  nm: { size: 11, weight: 600, spacing: 0 },
  ro: { size: 11, weight: 400, spacing: 0 },
}

// Each property written out on its own: a renderer that skips the `font` shorthand, as the one
// behind the reference images does, would draw every label at its default size.
function fontCss(t: TextStyle): string {
  return `font-family:${FACE};font-size:${t.size}px;font-weight:${t.weight};letter-spacing:${t.spacing}px`
}

// How many letters of a text class fit across a width. A width worked out as so many letters
// holds them all, whatever the last digit of the sum.
function lettersIn(width: number, t: TextStyle): number {
  return Math.floor(width / (LETTER * t.size + t.spacing) + 1e-9)
}

// How many letters' room a text takes when drawn. A full-width glyph is a whole font size wide,
// over a letter and a half, so it takes two: as an emoji does already, being two units long.
function letters(s: string): number {
  if (PLAIN.test(s)) return s.length
  let n = s.length
  for (const ch of s) if (ch.length === 1 && WIDE.test(ch)) n++
  return n
}

// `s` in the room of at most `n` letters: cut at the end, with an ellipsis, when it is wider.
function cut(s: string, n: number): string {
  if (letters(s) <= n) return s
  let out = ''
  let used = 0
  for (const ch of s) {
    const more = letters(ch)
    if (out && used + more >= n) break
    out += ch
    used += more
  }
  return `${out}…`
}

// Names that share a prefix drop it, so they do not all cut to the same letters: one rule for the
// workflows' names on the floor and the agents' names under their pillars. Each name drops the
// longest prefix, ending at a `-_ ./:` and four letters or more, that it shares with another of
// `names`, and is then read as `shown(whole, rest)`. A name never drops all of itself, and the
// same name twice is not two names. Should two come to read the same, or one read as a name in
// `beside`, none drops a thing. Says what each name reads as.
export function dropShared(names: string[], shown: (whole: string, rest: string) => string, beside: string[] = []): Map<string, string> {
  const unique = [...new Set(names)]
  const sharedOf = (a: string, b: string) => {
    let k = 0
    while (k < a.length && k < b.length && a[k] === b[k]) k++
    return /^.*[-_ .\/:]/.exec(a.slice(0, k))?.[0] ?? ''
  }
  const read = new Map(unique.map(nm => {
    const p = unique.reduce((best, other) => {
      const shared = other === nm ? '' : sharedOf(nm, other)
      return shared.length >= 4 && shared.length < nm.length && shared.length > best.length ? shared : best
    }, '')
    return [nm, p ? shown(nm, nm.slice(p.length)) : nm]
  }))
  const all = [...read.values(), ...beside.filter(b => !read.has(b))]
  return new Set(all).size < all.length ? new Map(unique.map(nm => [nm, nm])) : read
}

// The most slots the floor has. Past it, the agents left out fold into a stub that takes one.
const MAX_PILLARS = 24
// The most pillars that are all named, and the most letters of a name on a plate, unless its
// slot holds more.
const ALL_NAMED = 8
const NAME_LETTERS = 22
// The least room, in the markup's units, between two names side by side under their pillars.
const NAME_GAP = 3
// A spawned agent's tip names its parent, cut to this. A pillar's own name is said whole.
const PARENT_NAME = 40
// What needs watching, most first. It decides who stands on a floor too crowded for everyone.
const WATCH: Record<string, number> = { failed: 0, quiet: 1, running: 2 }
// The most chips the tasks' lane holds.
const MAX_CHIPS = 20

// Who stays where there is room for only `room` of the agents, on the hologram's floor or in the
// terminal's row of bars: the failed, the quiet and the running come first, then the newest of
// the rest. Where the quiet or the running alone are too many, the first to start stay: an agent
// starts before any it spawns, so of two of a kind the one that spawned the other is never the
// one left out. `list` is in the order they started.
function mostWatched(list: Card[], room: number, now: number, quietMs: number): Set<string> {
  const byNeed = list
    .map((c, i) => ({ c, i, watch: WATCH[shown(c, now, quietMs)] ?? 3 }))
    .sort((a, b) => a.watch - b.watch || (a.c.status === 'running' ? a.i - b.i : b.i - a.i))
  return new Set(byNeed.slice(0, room).map(({ c }) => c.id))
}

// Who stands on the floor, and in what order, for the hologram and the band's picture alike. Too
// many for it: the ones to watch stay, and a stub takes a slot. Family beside family: each agent
// next to the ones it spawned, each workflow's agents together. Who is in a loop of parents is
// settled among all the agents, as the rows have it, not among the ones that stand here.
function floorOf(list: Card[], now: number, quietMs: number): { standing: Card[]; folded: Card[]; kids: Map<string, Card[]> } {
  const kept = mostWatched(list, list.length > MAX_PILLARS ? MAX_PILLARS - 1 : MAX_PILLARS, now, quietMs)
  const latest = list.filter(c => kept.has(c.id))
  const folded = list.filter(c => !kept.has(c.id))
  const { roots, kids } = forest(latest, list)
  const together = (cs: Card[]) => [...cs.filter(c => !c.runId), ...cs.filter(c => c.runId).sort((a, b) => a.runId.localeCompare(b.runId))]
  const family = (c: Card): Card[] => [c, ...together(kids.get(c.id) ?? []).flatMap(family)]
  return { standing: together(roots).flatMap(family), folded, kids }
}

// What the stub's tip says it holds: `2 failed, 5 finished`.
function foldedSay(folded: Card[]): string {
  const foldedIn = (...states: string[]) => folded.filter(c => states.includes(c.status)).length
  return [['failed', foldedIn('failed')], ['running', foldedIn('running')], ['finished', foldedIn('done', 'stopped')]]
    .flatMap(([word, count]) => (count ? [`${count} ${word}`] : []))
    .join(', ')
}

// A pillar's color: red once it failed, whatever its model, else its model's.
function pillarColor(c: Card, state: string, look: Look): string {
  return (state === 'failed' ? look.state.failed : '') || hue(c.model, look)
}

// A finished pillar is hollow: its faces all but empty, no glow, a faint reflection, and it fades
// less than a solid one would, since there is so little of it. The outline keeps the model's hue.
const HOLLOW = { front: 0.03, side: 0.02, top: 0.14, reflect: 0.08, fade: 0.7 }

// A failure is the thing to see, so it never fades with the finished or the far away.
function pillarFade(state: string, depth: number): number {
  if (state === 'failed') return 1
  return (state === 'running' || state === 'quiet' ? 1 : HOLLOW.fade) * (1 - 0.1 * depth)
}

// A failure's mark, centered on (x, y): a red ring with a cross.
function failMark(x: string, y: string, color: string, look: Look, scale = 1): string {
  return `<g class="fail-mark" transform="translate(${x} ${y})${scale === 1 ? '' : ` scale(${scale})`}"><circle r="7" fill="${look.failPlate}" stroke="${color}" stroke-width="1.5" filter="url(#glow)"/><path d="M-3 -3L3 3M-3 3L3 -3" stroke="${color}" stroke-width="2" stroke-linecap="round"/></g>`
}

const GLOW = '<filter id="glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>'

// The one time a tip tells: how long an ended task ran. A demo's clock stands still, so its
// times are told to the second, and the same demo draws the same whenever it was loaded; a real
// one is told to the minute once past the first.
function tipClock(now: number, isDemo: boolean): { at: number; say: (ms: number) => string } {
  return isDemo ? { at: now, say: fmtDur } : { at: Math.floor(now / TIP_STEP_MS) * TIP_STEP_MS, say: fmtAge }
}

// What hovering an agent's pillar tells, in one line: who it is, its model and its state, and
// for an agent drawn behind the one that spawned it, that one's name. No figure a step or the
// clock moves: the rows tell those.
function agentTip(c: Card, now: number, quietMs: number, isDemo: boolean, parent?: Card): string {
  return `${isDemo ? 'DEMO · ' : ''}${c.label} · ${modelShort(c.model)} · ${shown(c, now, quietMs)}${parent ? ` · spawned by ${clip(parent.label, PARENT_NAME)}` : ''}`
}

// What the pane's picture draws, as the look fold sets it: the floor's motion while an agent
// works, the scale's dashed lines and their figures, and what a pillar's height counts.
export type PictureSet = { motion: boolean; scale: boolean; count: 'all' | 'fresh' }
export const PICTURE_BUILT_IN: PictureSet = { motion: true, scale: true, count: 'all' }

// The tokens a pillar stands for: all of them, or with `fresh` all but the cache reads. The rows,
// the header's total and the band's bars count all.
export function pictureTokens(c: Card, count: PictureSet['count']): number {
  return count === 'fresh' ? tokens(c) - c.cacheRead : tokens(c)
}

// The scale's measure: the first of 1, 2 or 5 times a power of ten at or over the tallest
// standing pillar's tokens, never under 10k. A pillar of that many tokens stands the whole rise.
const LEAST_MEASURE = 10_000
export function measureOf(tallest: number): number {
  const t = Number.isFinite(tallest) ? Math.max(LEAST_MEASURE, tallest) : LEAST_MEASURE
  let p = 1
  while (p * 10 <= t) p *= 10
  return [p, 2 * p, 5 * p].find(v => v >= t) ?? 10 * p
}

// The levels drawn: the measure, then twice the largest 1, 2 or 5 figure at or under a quarter
// of the one above: 10k, 2k, 500; 1M, 200k, 50k.
export function levelsOf(measure: number): number[] {
  const out = [measure]
  for (let k = 0; k < 2; k++) {
    const quarter = (out[out.length - 1] ?? 0) / 4
    let p = 1
    while (p * 10 <= quarter) p *= 10
    out.push([5 * p, 2 * p, p].find(v => v <= quarter) ?? p)
  }
  return out
}

// A level's figure in round words: 500, 2k, 50k, 1M, 10M, 1B. A level is a round figure, so none
// takes a decimal point, and none is wider than four letters below 10,000B.
export function levelWord(v: number): string {
  if (v < 1000) return String(v)
  if (v < 1_000_000) return `${v / 1000}k`
  if (v < 1_000_000_000) return `${v / 1_000_000}M`
  return `${v / 1_000_000_000}B`
}

// The hologram's markup is this big. Desktop scales it to the box the pane gives it.
const HOLO_W = 460
const HOLO_H = 210

// How tall the pane draws the hologram, so that it fills the pane's width and keeps its shape.
// Desktop draws an interactive Svg with no height at its markup's own size, however wide the
// pane, and a width alone does not enlarge it; given a height, and a width past any pane's
// (FILL_WIDTH; it is held to the pane's), it fills the width at that height. The pane tells its
// width in columns only, so the height takes a column as PX_PER_COLUMN, which must stay under a
// column's true width (CELL_PX) at the font size the ratio assumes: a frame taller than the
// drawing leaves empty bands above and below it, a shorter one only margins at the sides. Desktop
// draws the pane again whenever its width changes, so dragging it wider makes the picture bigger.
const FILL_WIDTH = 4000
const PX_PER_COLUMN = 7.3
const HOLO_MAX_H = 720
export function hologramHeight(columns: number): number {
  const wide = Number.isFinite(columns) ? columns : 0
  return Math.min(HOLO_MAX_H, Math.max(HOLO_H, Math.round((wide * PX_PER_COLUMN * HOLO_H) / HOLO_W)))
}

// The floor's slots start this far in from the left, or at the scale's edge while the scale is
// drawn, its figures in the column left of that edge; they end this far in from the right.
const SLOTS_IN = 24
const SCALE_EDGE = 48

// Where each pillar stands across the hologram's floor, in the markup's units: one slot each,
// the stub, when there is one, in the first. The row of presses under the picture is laid out
// by it too.
function floorSlots(list: Card[], now: number, quietMs: number, isScaled: boolean) {
  const floor = floorOf(list, now, quietMs)
  const stub = floor.folded.length ? 1 : 0
  const n = Math.max(1, floor.standing.length + stub)
  const edge = isScaled ? SCALE_EDGE : SLOTS_IN
  const slot = (HOLO_W - edge - SLOTS_IN) / n
  return { ...floor, stub, n, slot, edge, slotX: (i: number) => edge + slot * (i + stub) }
}

// The hologram, as three Svgs of one size drawn one over another.
export type HologramLayers = { floor: string; picture: string; hover: string }

// What each layer says, for a reader who cannot see it.
const FLOOR_ALT = 'The floor under the pillars: its lines flow and rings spread from its middle while an agent works.'
const HOVER_ALT = 'Readouts under the pointer: each pillar\'s name, model and state.'

// One layer: a whole Svg at the hologram's size, its own defs (one to a line) and style rules
// (one to a line), and its body held inside the frame. `joinLayers` reads them back by this form.
function layerSvg(defs: string[], rules: string[], body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${HOLO_W} ${HOLO_H}" width="${HOLO_W}" height="${HOLO_H}">
<defs>
${[...defs, '<style>', ...rules, '</style>'].join('\n')}
</defs>
<g clip-path="url(#frame)">
${body}
</g>
</svg>`
}

const LAYER = /^<svg [^>]*>\n<defs>\n([^]*?)<style>\n([^]*?)<\/style>\n<\/defs>\n<g clip-path="url\(#frame\)">\n([^]*)\n<\/g>\n<\/svg>(?![^])/

// The three layers as one Svg, for a surface that draws one: one defs block (each def and each
// style rule once), the bodies in order floor, picture, hover, all inside one frame.
export function joinLayers(layers: HologramLayers): string {
  const parts = [layers.floor, layers.picture, layers.hover].map(s => LAYER.exec(s))
  const lines = (k: 1 | 2) => [...new Set(parts.flatMap(m => (m?.[k] ?? '').split('\n').filter(line => line !== '')))]
  return layerSvg(lines(1), lines(2), parts.map(m => m?.[3] ?? '').filter(body => body !== '').join('\n'))
}

// The hologram as one Svg: the three layers joined.
function hologram(list: Card[], runList: Run[], taskList: Task[], now: number, quietMs: number, isDemo: boolean, look: Look, shownAt = now, set: PictureSet = PICTURE_BUILT_IN, hasRun = false): string {
  return joinLayers(hologramLayers(list, runList, taskList, now, quietMs, isDemo, look, shownAt, set, hasRun))
}

// The hologram in three layers. The floor: the ground, the frame and the floor's lines, and while
// an agent works with `set.motion` on, those lines flowing toward the viewer and rings spreading
// from the middle; its source follows the look, `set.motion` and whether any agent works, nothing
// else. The picture over it: the header, the scale, every pillar, arc, name, bracket and chip,
// with no motion, no tip and nothing the pointer finds; it changes with what it shows, at a step
// too. Over both the clear hover layer: each column's tip and readout, and a tip over each
// bracket, chip, name plate, the stub and the scale's column, every hit area where the slots put
// it, never where a pillar's height does; it changes when an agent comes, goes or changes state,
// not at a step. `now` decides what each agent is; `shownAt` is the clock an ended task's time
// is told by. `hasRun` is whether anything has run in this session, which an empty floor says.
export function hologramLayers(list: Card[], runList: Run[], taskList: Task[], now: number, quietMs: number, isDemo: boolean, look: Look, shownAt = now, set: PictureSet = PICTURE_BUILT_IN, hasRun = false): HologramLayers {
  const W = HOLO_W
  const H = HOLO_H
  // Lanes, top to bottom, each kept to itself so nothing prints over anything else: the header's
  // strip down to `sky`, the pillars and their marks from there to the floor at `base`, then the
  // names, the workflow brackets and the tasks. The names have two: one under the feet for a name
  // on a plate, then the row where every pillar is named.
  const sky = 28
  const base = 144
  const nameY = base + 30
  const underY = nameY - 14
  const runY = base + 42
  const taskY = H - 15
  // A failure's mark: a ring this far above its pillar's top, and this big with its stroke. The
  // widest pillar needs `markRoom` above its front edge to carry one.
  const markUp = 12
  const markR = 7.75
  const markRoom = 28 * 0.09 + markUp + markR
  const live = list.filter(c => c.status === 'running').length
  const failed = list.filter(c => c.status === 'failed').length
  const total = list.reduce((sum, c) => sum + tokens(c), 0)
  // The header above still counts everyone, the floor only those who stand on it. The scale is
  // drawn where it is asked for and an agent stands.
  const { standing: shownCards, folded, kids, stub, n, slot, edge, slotX } = floorSlots(list, now, quietMs, set.scale)
  const isScaled = set.scale && shownCards.length > 0
  const barW = Math.max(6, Math.min(28, slot * 0.5))
  const measure = measureOf(Math.max(0, ...shownCards.map(c => pictureTokens(c, set.count))))
  // Depth: an agent stands one row further back than the agent that spawned it, narrower and
  // dimmer, so a family reads as going back into the floor. Who spawned whom is as the rows have
  // it: an agent in a loop of parents stands under no one, in the front row.
  const place = new Map(shownCards.map((c, i) => [c.id, i]))
  const parentOf = new Map([...kids].flatMap(([id, mine]) => mine.map(k => [k.id, id] as const)))
  const depthOf = (c: Card): number => {
    let depth = 0
    for (let up = parentOf.get(c.id); up !== undefined && depth < MAX_DEPTH; up = parentOf.get(up)) depth++
    return depth
  }
  // Height is tokens against the measure, the same for the whole floor, so equal tokens stand
  // equally tall in any row, and a step moves its own pillar alone until the tallest passes the
  // measure. The rise is the room the deepest row standing has below the header's strip, with
  // room above for the mark a failure carries, and 84 at the most. Heights are whole units.
  const deepest = Math.max(0, ...shownCards.map(depthOf))
  const rise = Math.min(84, base - ROW_STEP * deepest - sky - markRoom - 8)
  const heightOf = (count: number) => Math.round(8 + rise * Math.sqrt(count / measure))
  const shape = (c: Card, i: number) => {
    const depth = depthOf(c)
    const w = barW * (1 - 0.15 * depth)
    const h = heightOf(pictureTokens(c, set.count))
    const foot = base - ROW_STEP * depth
    const x = slotX(i) + (slot - w) / 2
    // The side and top faces lean back and to the right, as if seen from slightly above.
    const dx = w * 0.3
    const dy = -w * 0.18
    return { depth, w, h, foot, x, y: foot - h, dx, dy, cx: x + w / 2 + dx / 2, top: foot - h + dy / 2 }
  }
  const px = (n: number) => n.toFixed(1)
  const { say: tipTime } = tipClock(shownAt, isDemo)
  const parentCard = (c: Card): Card | undefined => {
    const up = parentOf.get(c.id)
    return up === undefined ? undefined : shownCards[place.get(up) ?? -1]
  }
  const tipOf = (c: Card) => agentTip(c, now, quietMs, isDemo, parentCard(c))
  // An unseen area the pointer finds, under the tip of the group it ends.
  const hit = (x: number, y: number, w: number, h: number) => `<rect x="${px(x)}" y="${px(y)}" width="${px(w)}" height="${px(h)}" fill="${look.shadow}" fill-opacity="0"/>`
  // Failed and quiet are what need the person. Each has a color for the agent's name, and nothing else does.
  const flagOf = (c: Card): string => {
    const state = shown(c, now, quietMs)
    return (state === 'failed' || state === 'quiet' ? look.state[state] : '') ?? ''
  }
  const nameLetter = LETTER * TEXT.nm.size + TEXT.nm.spacing

  // The letters a name under its pillar has: in the row where every pillar is named, what its slot
  // holds less `NAME_GAP`, so two names side by side never touch; on a plate in that row, the slot
  // less the plate's ends; under the feet, a plate's own.
  const nameRoom = Math.max(4, lettersIn(slot - NAME_GAP, TEXT.lbl))
  const rowLetters = lettersIn(slot - 10, TEXT.nm)

  // Who needs the person is named however crowded the floor: a failed or quiet agent's name on a
  // dark plate, in its state's color, drawn over the pillars and arcs so nothing fades or hides
  // it. Where every pillar is named, it joins their row if its slot holds it whole. Otherwise it
  // goes under the feet, centered on its pillar and kept inside the frame, and failing that into
  // the row: cut to its slot beside the other names, or whole where there are none. A name with
  // no free place is left out. A plate keeps its text 4 from each end, stands 2 clear of the next
  // in its lane, and stays 8 inside the frame. With one pillar or two a slot holds more letters
  // than a plate otherwise takes, and the name gets them. `bare` is its text less its lead.
  const home = n <= ALL_NAMED ? nameY : underY
  type Plate = { c: Card; color: string; text: string; bare: string; y: number; from: number; w: number; mid: number; foot: number }
  const platesOf = (nameOf: (c: Card) => string): Plate[] => {
    const named: Plate[] = []
    shownCards
      .map((c, i) => ({ c, i, color: flagOf(c), watch: WATCH[shown(c, now, quietMs)] ?? 3 }))
      .filter(({ color }) => color)
      .sort((a, b) => a.watch - b.watch || a.i - b.i)
      .forEach(({ c, i, color }) => {
        const whole = cut(nameOf(c), Math.max(NAME_LETTERS, rowLetters))
        const inRow = home === nameY ? cut(nameOf(c), rowLetters) : whole
        // A plate leads with the rows' mark (✕ failed, ◌ quiet), or the word where the palette's
        // color for that state has no hue. Under the feet the plate grows by it, so the name keeps
        // its letters; in the row it is added only where the slot still holds the whole name.
        const state = shown(c, now, quietMs)
        const lead = hasHue(look.state[state] ?? '') ? `${STATE_MARK[state] ?? ''} ` : `${state} `
        const rowText = home !== nameY ? lead + inRow : lead && letters(lead + inRow) <= rowLetters ? lead + inRow : inRow
        const places = home === nameY && inRow === whole ? [{ y: nameY, text: rowText, bare: inRow }] : [{ y: underY, text: lead + whole, bare: whole }, { y: nameY, text: rowText, bare: inRow }]
        const mid = slotX(i) + slot / 2
        for (const { y, text, bare } of places) {
          const w = letters(text) * nameLetter + 8
          const from = Math.max(8, Math.min(W - 8 - w, mid - w / 2))
          if (named.some(p => p.y === y && from < p.from + p.w + 2 && p.from < from + w + 2)) continue
          named.push({ c, color, text, bare, y, from, w, mid, foot: shape(c, i).foot })
          break
        }
      })
    return named
  }

  // Names printed under the pillars that are cut to the same letters drop the prefix they share,
  // by the workflows' rule (`dropShared`), and are cut to their room: `review:docs` and
  // `review:runs` read `docs` and `runs`, not `revie…` twice. A name that cuts like no other keeps
  // its whole text, cut to its room alone. The tips keep the whole name.
  const asToday = platesOf(c => c.label)
  const printed = new Map<string, string[]>()
  const print = (label: string, text: string) => {
    if (text.endsWith('…')) printed.set(text, [...(printed.get(text) ?? []), label])
  }
  if (n <= ALL_NAMED) for (const c of shownCards) if (!flagOf(c)) print(c.label, cut(c.label, nameRoom))
  for (const p of asToday) print(p.c.label, p.bare)
  const everyName = shownCards.filter(c => n <= ALL_NAMED || flagOf(c)).map(c => c.label)
  const groups = [...printed.values()].filter(group => new Set(group).size > 1)
  const drops = groups.map(group => dropShared(group, (_, rest) => rest, everyName.filter(label => !group.includes(label))))
  // Each group drops on its own, so two groups can come to read alike (`review:docs` and
  // `buildx:docs` both `docs`), and a drop can read as another agent's whole name. Every group
  // with such a drop keeps its whole names, and the rest are looked at again until none does.
  const names = [...new Set([...everyName, ...groups.flat()])]
  const keeps = new Set<number>()
  for (let isChanged = true; isChanged; ) {
    isChanged = false
    const final = new Map(names.map(label => [label, label]))
    drops.forEach((drop, i) => { if (!keeps.has(i)) for (const [whole, read] of drop) final.set(whole, read) })
    const readers = new Map<string, number>()
    for (const read of final.values()) readers.set(read, (readers.get(read) ?? 0) + 1)
    drops.forEach((drop, i) => {
      if (keeps.has(i)) return
      if ([...drop].some(([whole, read]) => read !== whole && ((readers.get(read) ?? 0) > 1 || final.has(read)))) {
        keeps.add(i)
        isChanged = true
      }
    })
  }
  const readAs = new Map<string, string>()
  drops.forEach((drop, i) => { if (!keeps.has(i)) for (const [whole, read] of drop) readAs.set(whole, read) })
  const nameOf = (c: Card) => readAs.get(c.label) ?? c.label

  // Hovering a pillar puts a readout in the header's place: who it is, then its model and state.
  // It is one line, and the name comes first and whole: the model gives way to it, and only then
  // is the name cut. An opaque plate hides the header beneath, and a faint band shows which column
  // is read out. It is hidden twice over, by its own attribute and by a rule, so a renderer that
  // drops either still shows the header.
  const readout = (c: Card, column: string) => {
    const who = `${isDemo ? 'DEMO · ' : ''}${c.label}`
    const state = shown(c, now, quietMs)
    const lines = [`${modelShort(c.model)} · ${state}`, state]
    const factLetter = LETTER * TEXT.ro.size + TEXT.ro.spacing
    // Between the header's own margins, with two letters between the name and the facts.
    const room = W - 32
    const whoLetters = letters(who)
    const said = lines.find(line => (whoLetters + 2) * nameLetter + line.length * factLetter <= room) ?? lines[lines.length - 1] ?? ''
    const whoRoom = Math.floor((room - said.length * factLetter) / nameLetter) - 2
    const ink = flagOf(c) || look.ink
    return `<g class="readout" display="none"><rect ${column} fill="${look.ink}" fill-opacity="0.06"/><path d="M1 ${sky}V10a9 9 0 0 1 9-9H${W - 10}a9 9 0 0 1 9 9V${sky}z" fill="${look.plate}"/><text x="16" y="22" class="nm" fill="${ink}" style="fill:${ink}">${esc(cut(who, whoRoom))}</text><text x="${W - 16}" y="22" text-anchor="end" class="ro">${esc(said)}</text></g>`
  }

  // A pillar: its body in the picture, and in the hover layer the group that takes the hover,
  // with an id so one column can be picked out by a style rule: its tip, the unseen rect over its
  // whole column (the column answers the pointer, not only the pillar standing in it), and its
  // readout.
  const pillar = (c: Card, i: number) => {
    const state = shown(c, now, quietMs)
    const color = pillarColor(c, state, look)
    const { depth, w, h, foot, x, y, dx, dy, cx, top } = shape(c, i)
    const isFailed = state === 'failed'
    // A finished pillar is hollow: shape carries the state, so it reads in mono and without
    // color, and color keeps meaning the model.
    const hollow = isFinished(state)
    const fade = pillarFade(state, depth)
    // A letter short of what the slot holds, so neighboring names stay apart. A name that needs
    // the person is drawn later, on a plate. The name stands outside the pillar's fade: a live one
    // is the label at 0.8, dimmer by depth; a finished one is the `muted` ink at full strength, and
    // leads with the rows' own mark (✓ done, ■ stopped, □ ended) when the whole name still fits.
    const name = nameOf(c)
    const finishedMark = hollow ? `${STATE_MARK[state] ?? ''} ` : ''
    const markFits = finishedMark !== '' && letters(finishedMark + name) <= nameRoom
    const label = n <= ALL_NAMED && !flagOf(c)
      ? hollow
        ? `<text x="${px(slotX(i) + slot / 2)}" y="${nameY}" text-anchor="middle" class="lbl" style="fill:${look.muted};opacity:1">${esc(markFits ? finishedMark + name : cut(name, nameRoom))}</text>`
        : `<text x="${px(slotX(i) + slot / 2)}" y="${nameY}" text-anchor="middle" class="lbl"${depth ? ` style="opacity:${(0.8 * fade).toFixed(2)}"` : ''}>${esc(cut(name, nameRoom))}</text>`
      : ''
    const mark = isFailed ? failMark(px(cx), px(top - markUp), color, look) : ''
    const column = `x="${px(slotX(i))}" y="${sky}" width="${px(slot)}" height="${nameY + 3 - sky}"`
    const body = `<g class="body depth-${depth}">
<g opacity="${fade.toFixed(2)}">
<ellipse cx="${px(x + w / 2 + dx / 2)}" cy="${px(foot + 1)}" rx="${px(w * 0.85)}" ry="${px(3.5 - depth * 0.6)}" fill="${look.shadow}" fill-opacity="0.5"/>
<polygon points="${px(x + w)},${px(y)} ${px(x + w + dx)},${px(y + dy)} ${px(x + w + dx)},${px(foot + dy)} ${px(x + w)},${px(foot)}" fill="${color}" fill-opacity="${isFailed ? 0.26 : hollow ? HOLLOW.side : 0.09}" stroke="${color}" stroke-opacity="0.5" stroke-width="0.8"/>
<polygon points="${px(x)},${px(y)} ${px(x + dx)},${px(y + dy)} ${px(x + w + dx)},${px(y + dy)} ${px(x + w)},${px(y)}" fill="${color}" fill-opacity="${hollow ? HOLLOW.top : 0.6}" stroke="${color}" stroke-opacity="0.8" stroke-width="0.8"/>
<rect x="${px(x)}" y="${px(y)}" width="${px(w)}" height="${px(h)}" fill="${color}" fill-opacity="${isFailed ? 0.42 : hollow ? HOLLOW.front : 0.18}" stroke="${color}" stroke-opacity="0.9" stroke-width="${state === 'quiet' ? 1.3 : 1}"${state === 'quiet' ? ' stroke-dasharray="3 2"' : ''}${hollow ? '' : ' filter="url(#glow)"'}/>
<rect x="${px(x)}" y="${foot + 2}" width="${px(w)}" height="${px(h * 0.28)}" fill="url(#reflect-${i})"/>
<linearGradient id="reflect-${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="${hollow ? HOLLOW.reflect : 0.22}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient>
${mark}</g>
${label}</g>`
    const hover = `<g class="pillar depth-${depth}" id="pillar-${i}"><title>${esc(tipOf(c))}</title>
<rect ${column} fill="${look.shadow}" fill-opacity="0"/>
${readout(c, column)}</g>`
    return { body, hover }
  }

  // Back to front, so a near pillar stands in front of a far one; the hover groups in the same order.
  const pillarList = shownCards
    .map((c, i) => ({ c, i, depth: depthOf(c) }))
    .sort((a, b) => b.depth - a.depth || a.i - b.i)
    .map(({ c, i }) => pillar(c, i))
  const pillars = pillarList.map(p => p.body).join('\n')
  const pillarTips = pillarList.map(p => p.hover).join('\n')

  // The agents left out, two at the least: one low gray stub in the first slot that says how
  // many. The count ends clear of the pillar beside it, and of the mark that pillar carries once
  // it has failed: on a short pillar the mark stands level with the count, and its ring reaches
  // further left than the pillar does.
  const foldedTip = foldedSay(folded)
  const plus = `+${fmtTok(folded.length)}`
  const plusW = plus.length * LETTER * TEXT.lbl.size
  const beside = shownCards[0]
  const markEdge = beside?.status === 'failed' ? shape(beside, 0).cx - markR : Infinity
  const plusEnd = Math.min(edge + slot / 2 + plusW / 2, edge + slot + (slot - barW) / 2 - 2, markEdge - 2)
  const stubX = edge + (slot - barW) / 2
  const stubY = base - 9
  const lean = { x: barW * 0.3, y: -barW * 0.18 }
  const plusY = base - 14
  const more = stub
    ? `<g class="more">
<polygon points="${px(stubX + barW)},${stubY} ${px(stubX + barW + lean.x)},${px(stubY + lean.y)} ${px(stubX + barW + lean.x)},${px(base + lean.y)} ${px(stubX + barW)},${base}" fill="${look.state.ended}" fill-opacity="0.05" stroke="${look.state.ended}" stroke-opacity="0.3" stroke-width="0.8"/>
<polygon points="${px(stubX)},${stubY} ${px(stubX + lean.x)},${px(stubY + lean.y)} ${px(stubX + barW + lean.x)},${px(stubY + lean.y)} ${px(stubX + barW)},${stubY}" fill="${look.state.ended}" fill-opacity="0.3" stroke="${look.state.ended}" stroke-opacity="0.4" stroke-width="0.8"/>
<rect x="${px(stubX)}" y="${stubY}" width="${px(barW)}" height="9" fill="${look.state.ended}" fill-opacity="0.1" stroke="${look.state.ended}" stroke-opacity="0.5" stroke-width="1"/>
<text x="${px(plusEnd)}" y="${plusY}" text-anchor="end" class="lbl">${plus}</text></g>`
    : ''
  const moreTip = stub ? `<g class="more-tip"><title>${isDemo ? 'DEMO · ' : ''}${foldedTip} agents not drawn</title>${hit(plusEnd - plusW - 1, base - 24, plusW + 2, 25)}</g>` : ''

  // The scale: a dashed line at a front-row pillar's height of each level's tokens, behind the
  // pillars, its figure in the column left of the slots. A level that would cross the header's
  // strip is left out, and a figure that would meet the stub's count. Its tip, over the whole
  // column, says what a line means and holds no figure, so it stays as it is while the levels move.
  const lvLetter = LETTER * TEXT.lbl.size + TEXT.lbl.spacing
  const countBox = { left: plusEnd - plusW, right: plusEnd, top: plusY - 0.76 * TEXT.lbl.size, bottom: plusY + 0.3 * TEXT.lbl.size }
  const levels = isScaled
    ? levelsOf(measure).flatMap(v => {
        const y = base - heightOf(v)
        const at = y + 3.5
        if (at - 0.76 * TEXT.lbl.size < sky) return []
        const word = levelWord(v)
        const meets = stub > 0 && countBox.left < 14 + letters(word) * lvLetter && at - 0.76 * TEXT.lbl.size < countBox.bottom && countBox.top < at + 0.3 * TEXT.lbl.size
        return [`<path d="M${SCALE_EDGE} ${px(y)}H${W - 12}" stroke="${look.cool}" stroke-opacity="0.35" stroke-width="0.6" stroke-dasharray="3 3"/>${meets ? '' : `<text x="14" y="${px(at)}" class="lv">${word}</text>`}`]
      })
    : []
  const scale = levels.length ? `<g class="levels">${levels.join('')}</g>` : ''
  const scaleTip = isScaled
    ? `<g class="levels-tip"><title>Dashed lines: a front-row pillar that reaches a line has used that many tokens, cache reads ${set.count === 'fresh' ? 'left out' : 'included'}. Pillars further back stand higher.</title>${hit(0, sky, SCALE_EDGE, base - sky)}</g>`
    : ''

  // Who spawned whom: an arc from a parent's top to its child's, ending in a dot at the child.
  // It meets a failed pillar at the top of its mark, so it never crosses the mark of a pillar it
  // joins. The child's own tip names its parent.
  const crown = (c: Card, i: number) => {
    const { cx, top } = shape(c, i)
    return { cx, top: c.status === 'failed' ? top - markUp - markR : top }
  }
  const links = shownCards
    .map((c, i) => {
      const up = parentOf.get(c.id)
      const from = up === undefined ? undefined : place.get(up)
      const parent = shownCards[from ?? -1]
      if (from === undefined || !parent) return ''
      const a = crown(parent, from)
      const b = crown(c, i)
      const lift = Math.max(sky + 2, Math.min(a.top, b.top) - 12 - 3 * Math.abs(i - from))
      const arc = `M${px(a.cx)} ${px(a.top)}C${px(a.cx)} ${px(lift)} ${px(b.cx)} ${px(lift)} ${px(b.cx)} ${px(b.top)}`
      return `<g class="link"><path d="${arc}" fill="none" stroke="${look.ink}" stroke-opacity="0.75" stroke-width="1.2"/><circle cx="${px(b.cx)}" cy="${px(b.top)}" r="2.2" fill="${look.ink}"/></g>`
    })
    .join('\n')

  const named = readAs.size ? platesOf(nameOf) : asToday
  // A thin leader ties a name to its pillar where the two came apart: the frame pushed the name
  // aside, it left its first lane, or its pillar stands in a back row. It runs straight down from
  // the pillar's foot, so it is left out where another name lies in its way.
  const leaders = named
    .filter(p => p.y !== home || Math.abs(p.from + p.w / 2 - p.mid) > 0.5 || (home === underY && p.foot < base))
    .filter(p => !named.some(q => q.y < p.y && q.from < p.mid + 1 && p.mid - 1 < q.from + q.w))
    .map(p => `<path class="leader" d="M${px(p.mid)} ${p.foot + 1}V${p.y - 10}" stroke="${p.color}" stroke-opacity="0.7" stroke-width="0.8"/>`)
    .join('')
  const plates = named
    .map(p => `<g class="name"><rect x="${px(p.from)}" y="${p.y - 10}" width="${px(p.w)}" height="13" rx="2.5" fill="${look.ground}" fill-opacity="0.85"/><text x="${px(p.from + p.w / 2)}" y="${p.y}" text-anchor="middle" class="nm" fill="${p.color}" style="fill:${p.color}">${esc(p.text)}</text></g>`)
    .join('')
  const plateTips = named.map(p => `<g class="name-tip"><title>${esc(tipOf(p.c))}</title>${hit(p.from, p.y - 10, p.w, 13)}</g>`).join('')

  // Tasks aren't agents, so they get no pillar: small chips in the bottom lane, then how many run.
  // Too many for the lane are chosen as pillars are: the failed and the running first, then the
  // newest of the rest, and a count of the ones left out ends the row of chips. A chip's tip says
  // what it is and how it stands, and how long it ran once it has ended.
  const taskRunningCount = taskList.filter(t => t.status === 'running').length
  const chipKept = new Set(
    taskList
      .map((t, i) => ({ t, i, watch: WATCH[t.status] ?? 3 }))
      .sort((a, b) => a.watch - b.watch || (a.t.status === 'running' ? a.i - b.i : b.i - a.i))
      .slice(0, MAX_CHIPS)
      .map(({ t }) => t.id),
  )
  const chipList = taskList.filter(t => chipKept.has(t.id))
  const chips = chipList.map((t, i) => {
    const color = look.state[t.status] ?? look.state.ended
    const isLit = t.status === 'running' || t.status === 'failed'
    return `<rect class="task" x="${16 + i * 13}" y="${taskY}" width="9" height="9" rx="2" fill="${color}" fill-opacity="${isLit ? 0.75 : 0.25}" stroke="${color}"/>`
  }).join('')
  const chipTips = chipList.map((t, i) => {
    const ran = t.status !== 'running' && t.endedAt ? `${tipTime(t.endedAt - t.startedAt)} · ` : ''
    return `<g class="task-tip"><title>${esc(`${isDemo ? 'DEMO · ' : ''}${t.label} · ${t.kind} · ${ran}${t.status}`)}</title>${hit(16 + i * 13, taskY, 9, 9)}</g>`
  }).join('')
  const chipsEnd = 16 + chipList.length * 13 + 3
  const chipsOut = taskList.length - chipList.length
  const outCount = `+${fmtTok(chipsOut)}`
  const taskMore = chipsOut ? `<g class="more-tasks"><text x="${chipsEnd}" y="${taskY + 8}" class="lbl">${outCount}</text></g>` : ''
  const taskMoreTip = chipsOut
    ? `<g class="more-tasks-tip"><title>${isDemo ? 'DEMO · ' : ''}${chipsOut} task${chipsOut === 1 ? '' : 's'} not drawn</title>${hit(chipsEnd, taskY - 1, outCount.length * LETTER * TEXT.lbl.size, 11)}</g>`
    : ''
  // The note starts a letter clear of the count, when there is one, and behind a `·`: two
  // numbers a letter apart would read as one figure.
  const noteX = chipsOut ? px(chipsEnd + (outCount.length + 1) * LETTER * TEXT.lbl.size) : `${chipsEnd}`
  const taskNote = taskList.length
    ? `<text x="${noteX}" y="${taskY + 8}" class="lbl">${chipsOut ? '· ' : ''}${taskRunningCount} task${taskRunningCount === 1 ? '' : 's'} running</text>`
    : ''

  // Where the task lane ends, so a workflow's name dropped into that lane keeps clear of it.
  const laneEnd = taskList.length ? Number(noteX) + letters(`${chipsOut ? '· ' : ''}${taskRunningCount} tasks running`) * LETTER * TEXT.lbl.size : 0

  // Each workflow: a bracket on the floor under its pillars. It breaks where another workflow's
  // pillar stands inside it, so no two brackets ever share floor. Parted so, it says its name and
  // count on one part alone, the widest: said on each, they would read as so many workflows.
  const spans = runList.flatMap(r => {
    const parts: { r: Run; from: number; to: number }[] = []
    shownCards.forEach((c, i) => {
      if (c.runId !== r.id) return
      const last = parts[parts.length - 1]
      if (last && shownCards.slice(last.to + 1, i).every(between => !between.runId)) last.to = i
      else parts.push({ r, from: i, to: i })
    })
    const widest = Math.max(...parts.map(part => part.to - part.from))
    const said = parts.find(part => part.to - part.from === widest)
    return parts.map(part => ({ ...part, isSaid: part === said }))
  })

  // Workflows whose names share a prefix (release-notes-draft, release-notes-check) drop it on the
  // floor, so they do not all cut to the same `relea…`. Each name drops the longest prefix, ending
  // at a `-_ ./:` and four letters or more, that it shares with another name on the floor: an
  // unrelated name beside them changes nothing, and two runs of one workflow are not siblings, so
  // they keep their name. Should two names come to read the same, none drops a thing. The tip
  // keeps the whole name.
  const floorRead = dropShared(spans.map(s => s.r.name), (_, rest) => `…${rest}`)
  const shortOf = (nm: string) => floorRead.get(nm) ?? nm

  // The task lane's spans already taken by dropped names, so no two print over each other.
  const dropped: [number, number][] = []
  const wfLetter = LETTER * TEXT.wf.size + TEXT.wf.spacing
  // How far a bracket may reach past its end pillars: short of the slot's edge, so neighbors
  // stay apart, by less where the slots are tight.
  const free = (slot - barW) / 2
  const farthest = Math.max(free - 6, Math.min(8, free - 1.5))
  const bracketList = spans.map(({ r, from, to, isSaid }) => {
    const mine = list.filter(c => c.runId === r.id)
    const color = runColor(r, mine, look)
    const progress = runProgress(mine)
    // The bracket reaches a little past its end pillars, and further if the caption needs it.
    const whole = isSaid ? (letters(r.name) + 1 + progress.length) * wfLetter + 9 : 0
    const reach = Math.min(farthest, Math.max(8, (whole - slot * (to - from) - barW) / 2))
    const left = slotX(from) + free - reach
    const right = slotX(to) + slot - free + reach
    // The caption sits on the bracket's own line, 4.5 in from each end (a corner's worth of line,
    // then a gap), so two workflows side by side cannot print over each other: the name if it
    // has room, else the count alone, else nothing. Hovering gives the whole of it, on every part.
    const room = lettersIn(right - left - 9, TEXT.wf)
    const nameRoom = room - progress.length - 1
    const count = progress.split(' ')[0] ?? ''
    const name = shortOf(r.name)
    const hasName = nameRoom >= Math.min(5, letters(name))
    const fitted = hasName ? `${cut(name, nameRoom)} ${progress}` : [progress, count].find(text => text.length <= room) ?? ''
    const caption = isSaid ? fitted : ''
    const mid = (left + right) / 2
    const half = (letters(caption) * wfLetter) / 2 + 2
    const line = caption ? `H${px(mid - half)}M${px(mid + half)} ${runY}` : ''
    // The bracket and the name are the workflow's own color, as the band's word is; only the
    // count takes the run's state, so one failed agent reads as one failure, not the whole
    // workflow as a failure.
    const said = (text: string) => {
      const k = text.lastIndexOf(progress)
      if (k < 0) return `<tspan fill="${color}" style="fill:${color}">${esc(text)}</tspan>`
      const head = text.slice(0, k)
      return `${head ? `<tspan fill="${look.workflow}" style="fill:${look.workflow}">${esc(head)}</tspan>` : ''}<tspan fill="${color}" style="fill:${color}">${esc(progress)}</tspan>`
    }
    const words = caption ? `<text x="${px(mid)}" y="${runY + 4}" text-anchor="middle" class="wf">${said(caption)}</text>` : ''
    // A name its bracket has no room for drops to the task lane below, under the bracket's
    // right end, with a thin tick, where that lane is free: 10 clear of the task note and of
    // every name dropped before it. Else the bracket keeps its count alone.
    const dropText = caption ? name : `${name} ${progress}`
    const dropEnd = Math.min(W - 12, right)
    const dropFrom = dropEnd - letters(dropText) * wfLetter
    const isDropped = isSaid && !hasName && dropFrom > laneEnd + 10 && dropped.every(([from, to]) => dropFrom > to + 10 || dropEnd + 10 < from)
    if (isDropped) dropped.push([dropFrom, dropEnd])
    const drop = isDropped ? `<path d="M${px(right)} ${runY}V${taskY - 1}" stroke="${look.workflow}" stroke-opacity="0.6" stroke-width="0.8"/><text x="${px(dropEnd - 3)}" y="${taskY + 8}" text-anchor="end" class="wf"><tspan fill="${look.workflow}" style="fill:${look.workflow}">${esc(name)}</tspan>${caption ? '' : `<tspan fill="${color}" style="fill:${color}"> ${esc(progress)}</tspan>`}</text>` : ''
    return {
      body: `<g class="run-bracket"><path d="M${px(left)} ${runY - 5}V${runY}${line}H${px(right)}V${runY - 5}" fill="none" stroke="${look.workflow}" stroke-width="1.4" filter="url(#glow)"/>${words}${drop}</g>`,
      hover: `<g class="run-tip"><title>${esc(`${r.name} ${progress}`)}</title>${hit(left, runY - 6, right - left, 13)}</g>`,
    }
  })
  const brackets = bracketList.map(b => b.body).join('\n')
  const bracketTips = bracketList.map(b => b.hover).join('')

  // The floor runs back to a horizon behind the furthest row, its lines closing up with distance.
  // While an agent works with motion on, a ninth line waits unseen on the horizon and each line
  // flows toward the viewer to the next one's place, taking its strength, so the lines seem to
  // come on without end; rings spread from the floor's middle. Every motion is a class whose
  // animation the style holds, and `prefers-reduced-motion` stops it. At rest (that rule, or a
  // renderer that runs no animation) the working floor shows what the still floor does: the ninth
  // line and the rings rest unseen.
  const horizon = base - ROW_STEP * MAX_DEPTH - 14
  const isFlowing = set.motion && list.some(c => shown(c, now, quietMs) === 'running')
  const lineAt = (t: number) => horizon + (H - 4 - horizon) * t * t
  const strength = (t: number) => (0.08 + 0.34 * t).toFixed(2)
  const grid = isFlowing
    ? Array.from({ length: 9 }, (_, k) => {
        const t = k / 8
        const y = lineAt(t)
        return `<line x1="12" x2="${W - 12}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="grid flow" style="--d:${(lineAt(t + 1 / 8) - y).toFixed(1)}px;--o:${strength(Math.min(1, t + 1 / 8))}" opacity="${k ? strength(t) : 0}"/>`
      }).join('')
    : Array.from({ length: 8 }, (_, k) => {
        const t = (k + 1) / 8
        const y = lineAt(t)
        return `<line x1="12" x2="${W - 12}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="grid" opacity="${strength(t)}"/>`
      }).join('')
  const rays = Array.from({ length: 17 }, (_, k) => {
    const xb = -60 + ((W + 120) / 16) * k
    return `<line x1="${(W / 2 + (xb - W / 2) * 0.1).toFixed(1)}" y1="${horizon}" x2="${xb.toFixed(1)}" y2="${H - 4}" class="grid" opacity="0.16"/>`
  }).join('')
  const rings = isFlowing
    ? [0, 1, 2].map(k => `<ellipse class="ring ring-${k}" cx="${W / 2}" cy="${base + 8}" rx="8" ry="2" fill="none" stroke="${look.cool}" stroke-width="1.2" opacity="0"/>`).join('')
    : ''
  const motionRules = isFlowing
    ? [
        '.flow{animation:flow 2.8s linear infinite}',
        '@keyframes flow{to{transform:translateY(var(--d));opacity:var(--o)}}',
        '.ring{transform-box:fill-box;transform-origin:center;vector-effect:non-scaling-stroke;animation:ring 6s linear infinite}',
        '.ring-1{animation-delay:2s}',
        '.ring-2{animation-delay:4s}',
        '@keyframes ring{0%{transform:none;opacity:.55}100%{transform:scale(28.75,26);opacity:0}}',
        '@media (prefers-reduced-motion:reduce){.flow,.ring{animation:none}}',
      ]
    : []

  const empty = list.length === 0
    ? `<text x="${W / 2}" y="${base - 34}" text-anchor="middle" class="dim">no agents${hasRun || isDemo ? '' : ' yet'} · they appear here as they spawn</text>`
    : ''

  // Everything is held inside the frame. A pane whose shape is not the drawing's leaves margins
  // in the Svg's box, and the floor's rays, which run past the sides, would show in them.
  const frame = `<clipPath id="frame"><rect width="${W}" height="${H}" rx="10"/></clipPath>`
  const floor = layerSvg(
    [
      `<radialGradient id="bg" cx="50%" cy="85%" r="75%"><stop offset="0" stop-color="${look.deep}" stop-opacity="0.85"/><stop offset="1" stop-color="${look.ground}" stop-opacity="0.92"/></radialGradient>`,
      `<pattern id="scan" width="4" height="3" patternUnits="userSpaceOnUse"><rect width="4" height="1" fill="${look.cool}" fill-opacity="0.05"/></pattern>`,
      frame,
    ],
    [`.grid{stroke:${look.cool};stroke-width:.6}`, ...motionRules],
    `<rect width="${W}" height="${H}" rx="10" fill="url(#bg)"/>
<rect width="${W}" height="${H}" rx="10" fill="url(#scan)"/>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="10" fill="none" stroke="${look.cool}" stroke-opacity="0.35"/>
${rays}${grid}${rings ? `\n${rings}` : ''}`,
  )
  const picture = layerSvg(
    [GLOW, frame],
    [
      `.hd{${fontCss(TEXT.hd)};fill:${look.ink}}`,
      `.st{${fontCss(TEXT.st)};fill:${look.cool}}`,
      `.lbl{${fontCss(TEXT.lbl)};fill:${look.label};opacity:.8}`,
      `.lv{${fontCss(TEXT.lbl)};fill:${look.cool};opacity:.7}`,
      `.dim{${fontCss(TEXT.dim)};fill:${look.cool};opacity:.55}`,
      `.wf{${fontCss(TEXT.wf)}}`,
      `.nm{${fontCss(TEXT.nm)}}`,
      `.bad{fill:${look.alarm};font-weight:700}`,
    ],
    [
      `<text x="16" y="22" class="hd" filter="url(#glow)">◈ SKYGGN${isDemo ? ' DEMO' : ''}</text>`,
      `<text x="${W - 16}" y="22" text-anchor="end" class="st">${live} LIVE · ${failed ? `<tspan class="bad">${failed} FAILED</tspan> · ` : ''}${esc(fmtTok(total).toUpperCase())} TOK</text>`,
      scale, pillars, more, links, `${leaders}${plates}`, brackets, `${chips}${taskMore}${taskNote}`, empty,
    ].filter(part => part !== '').join('\n'),
  )
  const hover = layerSvg(
    [frame],
    [
      `.nm{${fontCss(TEXT.nm)}}`,
      `.ro{${fontCss(TEXT.ro)};fill:${look.ink}}`,
      '.readout{display:none}',
      '.pillar:hover .readout{display:inline}',
    ],
    [pillarTips, scaleTip, moreTip, plateTips, bracketTips, `${chipTips}${taskMoreTip}`].filter(part => part !== '').join('\n'),
  )
  return { floor, picture, hover }
}

// ---------- the band's picture (Desktop only) ----------

// The strip's markup is this big: short, since a failure's mark sits on its own bar rather than
// in room kept above the bars, so the strip is as tall with a failure as without.
const STRIP_W = 460
const STRIP_H = 40
// Given no size, Desktop drew the strip centered in a frame much taller than the drawing, which
// left blank bands above and below it. Given a height and the widest width, the frame is that
// tall and as wide as the band. The height is the band's width in shape, at PX_PER_COLUMN, short
// of a true cell on purpose: the drawing then fills the frame's height and leaves a margin at
// the sides, never a gap above or below. Within bounds, so a wide band stays short.
const STRIP_MIN_H = 24
const STRIP_MAX_H = 64
export function stripHeight(columns: number): number {
  if (!(columns > 0)) return STRIP_MIN_H
  return Math.round(Math.min(STRIP_MAX_H, Math.max(STRIP_MIN_H, (columns * PX_PER_COLUMN * STRIP_H) / STRIP_W)))
}
const STRIP_ALT = 'Agents: one bar per agent, height by tokens, color by model, red if failed, amber if quiet.'
const STRIP_DEMO: TextStyle = { size: 11, weight: 700, spacing: 1 }

// A bar's color: the pillar's, but amber while quiet, since the strip has no names to say so.
function barColor(c: Card, state: string, look: Look): string {
  return state === 'quiet' ? look.state.quiet ?? '' : pillarColor(c, state, look)
}

// Where each bar stands across the strip, in the markup's units: DEMO, then the count of the
// ones left out, then one even slot per agent. The row of presses under it is laid out by it too.
function stripSlots(list: Card[], now: number, quietMs: number, isDemo: boolean) {
  const { standing, folded } = floorOf(list, now, quietMs)
  const demoW = isDemo ? 4 * (LETTER * STRIP_DEMO.size + STRIP_DEMO.spacing) + 14 : 0
  const plus = folded.length ? `+${fmtTok(folded.length)}` : ''
  const plusW = plus ? plus.length * LETTER * TEXT.lbl.size + 6 : 0
  const from = 12 + demoW + plusW
  return { standing, folded, demoW, plus, from, slot: (STRIP_W - 12 - from) / Math.max(1, standing.length) }
}

// The hologram's floor in a short strip above the band's row: the same agents in the same order,
// one bar each, its height by all its tokens against the measure of the tallest (rounded to the
// whole unit, with no level drawn), its color by the hologram's rules. It has no names, so a
// quiet agent's amber goes on its bar. Nothing in it moves, has a tip or can be pressed: the rail
// under it takes the presses, and the row under that has the buttons.
function strip(list: Card[], now: number, quietMs: number, isDemo: boolean, look: Look, shownAt = now): string {
  const W = STRIP_W
  const H = STRIP_H
  const base = H - 6
  // A failure's mark, at this share of the hologram's, sits on the top of its own bar, and on the
  // floor when the bar is shorter than the mark. A bar at the measure leaves room for the mark above.
  const markScale = 0.7
  const markR = 5
  const tallest = base - 8
  const px = (n: number) => n.toFixed(1)
  const { standing, demoW, plus, from, slot } = stripSlots(list, now, quietMs, isDemo)
  const barW = Math.max(3, Math.min(24, slot * 0.6))
  const measure = measureOf(Math.max(0, ...standing.map(tokens)))
  const bars = standing.map((c, i) => {
    const state = shown(c, now, quietMs)
    const color = barColor(c, state, look)
    const h = Math.round(3 + (tallest - 3) * Math.sqrt(tokens(c) / measure))
    const x = from + slot * i + (slot - barW) / 2
    const mark = state === 'failed' ? failMark(px(x + barW / 2), px(Math.min(base - h, base - markR)), color, look, markScale) : ''
    return `<g class="bar" opacity="${pillarFade(state, 0).toFixed(2)}"><rect x="${px(x)}" y="${px(base - h)}" width="${px(barW)}" height="${px(h)}" fill="${color}" fill-opacity="${state === 'failed' ? 0.42 : isFinished(state) ? HOLLOW.front : 0.22}" stroke="${color}" stroke-opacity="0.9" stroke-width="1"${state === 'quiet' ? ' stroke-dasharray="3 2"' : ''}${isFinished(state) ? '' : ' filter="url(#glow)"'}/>${mark}</g>`
  }).join('')
  const more = plus ? `<g class="more"><text x="${px(12 + demoW)}" y="${base - 2}" class="lbl">${plus}</text></g>` : ''
  const label = isDemo ? `<text x="12" y="${H / 2 + 4}" class="demo">DEMO</text>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<defs>
${GLOW}
<style>
.demo{${fontCss(STRIP_DEMO)};fill:${look.demo}}
.lbl{${fontCss(TEXT.lbl)};fill:${look.label};opacity:.8}
</style>
</defs>
<rect width="${W}" height="${H}" rx="6" fill="${look.ground}" fill-opacity="0.92"/>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="6" fill="none" stroke="${look.cool}" stroke-opacity="0.35"/>
<line x1="${from - 4}" x2="${W - 8}" y1="${base + 0.5}" y2="${base + 0.5}" stroke="${look.cool}" stroke-opacity="0.3" stroke-width="0.6"/>
${label}${more}
${bars}
</svg>`
}

// ---------- the rails under the pictures (Desktop only) ----------

// Nothing in a picture can be pressed, nor lit from outside it. So a row of cells under each
// takes both: a span under every agent drawn, which a press acts on, and a mark under it that
// shows while that agent's hover group is lit, wherever the pointer lights it from.

// What one cell of the pane or the band is taken to be across in Desktop, in CSS px; another
// font size moves it. The hologram's height errs short of this on purpose (PX_PER_COLUMN), so
// it is drawn narrower than the pane and centered in it: the rail is placed by the true width.
const CELL_PX = 7.55
const RAIL_LINE = '─'
const RAIL_MARK = '▲'
// Desktop draws a press as a native button in a proportional face and cuts a label wider than
// its span with an ellipsis. A label is sized at 2 cells a glyph with 4 to spare, which must stay
// over the line glyph's width there (near 1.7 cells) and the button's own padding (near 3), so
// it errs short.
export const RAIL_FIT = { glyph: 2, spare: 4 }

// A span's line: as many glyphs as its width holds by that estimate, and never none.
export function railLine(width: number): string {
  return RAIL_LINE.repeat(Math.max(1, Math.floor((width - RAIL_FIT.spare) / RAIL_FIT.glyph)))
}
// One agent's place on a rail, in cells: the span a press there takes, and the cell of its mark.
export type Spot = { card: Card; left: number; width: number; mark: number }

// Spans on a rail of `columns` cells under a picture `markup` wide in its own units, drawn
// `drawn` px wide and centered. Each span starts where the one before it ends, and none is
// narrower than a cell. Where pillars are narrower than a cell, one whose middle falls in a cell
// the span before it took has none, so every mark stands under its own pillar and none piles up.
function spotsOf(slots: { card: Card; from: number; to: number }[], markup: number, drawn: number, columns: number): Spot[] {
  if (!(columns >= 1)) return []
  const offset = (columns * CELL_PX - drawn) / 2
  const at = (x: number) => (offset + (x / markup) * drawn) / CELL_PX
  let edge = 0
  return slots.flatMap(({ card, from, to }) => {
    const mark = Math.min(columns - 1, Math.max(0, Math.floor(at((from + to) / 2))))
    if (mark < edge) return []
    const left = Math.min(mark, Math.max(edge, Math.round(at(from))))
    const right = Math.min(columns, Math.max(mark + 1, Math.round(at(to))))
    edge = right
    return [{ card, left, width: right - left, mark }]
  })
}

// The rail under the pane's hologram, `columns` cells wide. The picture fills the height it is
// given and keeps its shape, so it is as wide as that height allows, or the pane if narrower. Its
// spans follow the picture's slots, which the scale moves, so it takes the set the picture has.
export function hologramRail(list: Card[], now: number, quietMs: number, columns: number, set: PictureSet = PICTURE_BUILT_IN): Spot[] {
  const drawn = Math.min(columns * CELL_PX, (hologramHeight(columns) * HOLO_W) / HOLO_H)
  const { standing, slot, slotX } = floorSlots(list, now, quietMs, set.scale)
  return spotsOf(standing.map((card, i) => ({ card, from: slotX(i), to: slotX(i) + slot })), HOLO_W, drawn, columns)
}

// The rail under the band's strip. The strip fills the height it is given and keeps its shape,
// so it is as wide as that height allows, or the band if narrower, and centered.
export function stripRail(list: Card[], now: number, quietMs: number, isDemo: boolean, columns: number): Spot[] {
  const drawn = Math.min(columns * CELL_PX, (stripHeight(columns) * STRIP_W) / STRIP_H)
  const { standing, from, slot } = stripSlots(list, now, quietMs, isDemo)
  return spotsOf(standing.map((card, i) => ({ card, from: from + slot * i, to: from + slot * (i + 1) })), STRIP_W, drawn, columns)
}

// The hover group an agent's or a workflow's parts share: its rows in the pane, and its marks and
// spans on both rails. Hovering any one lights them all, on the surface, with no hook run. A
// group's name is 1 to 64 characters, with no control character.
export function groupOf(kind: 'agent' | 'workflow', id: string): string {
  const name = `${kind}:${id}`
  if (name.length <= 64 && !/\p{Cc}/u.test(name)) return name
  let hash = 0
  for (const ch of id) hash = (Math.imul(hash, 31) + (ch.codePointAt(0) ?? 0)) | 0
  return `${kind}#${(hash >>> 0).toString(36)}:${id.replace(/\p{Cc}/gu, '').slice(0, 40)}`
}

// A rail as drawn: each spot a span holding a press, a thin line in the agent's color that is
// dim until its group is lit, and the agent's mark, shown while its group is lit. A workflow's
// agent carries a second mark, for its workflow's group. Each mark sits inside its span, so a
// pointer on a mark that has just shown is still on the span, and the group stays lit.
function rail(els: { Box: any; Text: any; Button: any }, key: string, prefix: string, spots: Spot[], colorOf: (c: Card) => string, press: (id: string) => () => Promise<void>, look: Look): JSX.Element {
  const { Box, Text, Button } = els
  return (
    <Box key={key} position="relative" height={1} width="100%">
      {spots.map(({ card, left, width, mark }) => {
        const color = colorOf(card)
        const agent = groupOf('agent', card.id)
        const line = railLine(width)
        return (
          <Box key={`${prefix}h-${card.id}`} position="absolute" left={left} top={0} width={width} height={1} overflow="hidden" justifyContent="center" hover={{ scope: agent, backgroundColor: look.hover }}>
            <Button key={`${prefix}p-${card.id}`} plain label={line} onPress={press(card.id)}>
              <Text color={color} dimColor hover={{ scope: agent, dimColor: false }}>{line}</Text>
            </Button>
            {[agent, ...(card.runId ? [groupOf('workflow', card.runId)] : [])].map((scope, i) => (
              <Box key={`${prefix}${i ? 'w' : 'm'}-${card.id}`} position="absolute" left={mark - left} top={0} display="none" hover={{ display: 'flex', scope }}>
                <Text color={color} bold>{RAIL_MARK}</Text>
              </Box>
            ))}
          </Box>
        )
      })}
    </Box>
  )
}

// What the hologram shows, for a reader who cannot see it.
const HOLOGRAM_ALT = `Agent hologram: one glowing pillar per agent, height by tokens, color by model, hollow and unlit once finished. Spawned agents stand further back, joined to their parents by arcs. Failures carry a red mark, and a bracket groups each workflow. Failed and quiet agents are named where there is room. Past ${MAX_PILLARS} agents a stub counts the rest. Chips along the bottom are background tasks.`

export { barColor, FILL_WIDTH, FLOOR_ALT, hologram, HOLOGRAM_ALT, HOVER_ALT, mostWatched, pillarColor, rail, strip, STRIP_ALT }
