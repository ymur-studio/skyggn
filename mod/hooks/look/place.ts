// Where the labels stand: one shared layer that draws the two figures the same way over every idea, so that a place
// found clear is clear whatever the picture. A window is resized and its panels opened and shut, and a label that sits
// at a share of the width which is margin in one size is words in the next; these places stand where no words are in
// any arrangement of the window the look library holds (`WINDOWS` in scripts/lib/look.mjs).
//
// The places (`options.knobs.place`, `Place` in ./kit):
//   own    where the idea puts its labels itself (the drawing is the idea's, untouched), or the shared place it names
//          for them (`meta.ownPlace`).
//   foot   the pair stacked beside the block at the foot (skyggn's widget and status line, the prompt box, the model
//          line), in three copies: at the left corner, just right of where the block ends with no panels, and at the
//          right corner. The middle copy stands where eitr's own pair stands, at its size. A copy the block lands on
//          is hidden by it (it is opaque), and its two parts close on the gap between skyggn's panel and the prompt
//          box, so nothing of it shows there.
//   top    the same pair just under the app's title strip: at the left corner, in the gap between a docked sidebar and
//          the column, and at the right corner. The strip is the app's own and the backdrop never shows there, so
//          nothing is drawn in it.
//   split  the context alone at top's spots, the week alone at foot's.
// Each middle copy is left out (a CSS @media rule on its own class) in windows too narrow for it to stand clear: there
// the corners serve, and a middle copy would only lie on the column. With fewer copies asked than a place has, the copy
// that stands in for a middle one has the mirror rule. Chrome honors such rules; a screenshot of the app pointed to
// it honoring them too (a gap copy left out under 2200 CSS pixels by such a rule showed in the backdrop of a window
// about 2400 wide, and not in a still preview about 500 wide). Seen, not proven.
// Where no bare ground is left (both panels open in a window under about 2000 CSS pixels) no copy at any shared place
// is clear, and none is drawn over the words either: each is under a panel or the block.
//
// What the labels say: the mark, the figure and the word (`ctx`, `week`), and beyond that the details a person ticked
// (`options.knobs.details`, absent the reset alone) that the place has room for (`fits`). Under the week its reset, the
// fixed word the window hands in (`resetsWord`), written as it stands; with no word, no reset line. Above the week the
// five-hour window as a third, smaller reading (`5h`), when one is told. Under the context its largest three parts by
// name and whole percent, each with a dot in the part's color; the context in tokens (`270k of 1M`); and where it
// compacts (`compacts at 97%`). A detail never moves a figure: each figure has a fixed row, the five-hour row stands in
// the room kept above the week, and the lines under the context hang below the frame from its left edge, each held to
// the frame's width. A figure not told is not drawn: no context, no context row and no line under it; no week (only
// the kind `seven_day` is the week), no week row; no five-hour window, no five-hour row; no room told kept free before
// it compacts (`buffer`), no compact line. Every color is the palette's,
// brought only as far toward black by day (white by night) as it needs to read on the ground.
//
// How many copies (`options.knobs.copies`): `auto` (as many as it takes for one to be clear in each arrangement) or 1
// to 3: at most that many of each figure. The copies kept are the most useful first: at the foot past the block, then
// the right corner, then the left; at the top the left gap, then the left corner, then the right. A shared place has
// three spots, so 3 is the same as auto there. The first of each order is a middle copy, left out of windows too
// narrow for it by its width rule; there the next in the order stands in for it (a second width rule, the mirror of
// the first, leaves the stand-in out of windows wide enough for the middle copy), so one copy is one copy in every
// window. One copy asked accepts that some arrangement hides it: at the foot the copy past the block is under the
// block whenever the sidebar is docked, and a corner is under the sidebar or behind the pane when that is open.
//
// No box here relies on `overflow`, and every box lies inside the window: each box holds all it draws (its pool, its
// marks, every row and the widest figure), and a move by pixels is a transform on the label's own group, so the box
// moves with what it holds. (In a tall window the pool of the drawing without labels passes the window's foot by its
// faint edge, which the window cuts: `BARE_POOL`.) A foot drawn outside its boxes (a box below the window's foot, its
// content moved back up by an inner box, both with overflow set visible) did not show in the app at all, though Chrome
// draws it. A drawing that relies on neither is safe whatever the app does with overflow.
//
// The marks. A scene may export `marks` (`Marks` in ./kit), each figure's mark, so that the shared labels carry the
// idea's own marks; a scene without them (or with one that does not parse) gets the plain ones below.
import { clamp, compactAt, esc, heat, heated, isBufferTold, isLight, knobsOf, n, op, partColor, percentWord, tokensWord, DETAILS, FIXED_KNOBS } from './kit'
import type { Copies, Data, Detail, Mark, Marks, Options, Palette, Place, Scene, SceneModule } from './kit'

/** Where the labels can stand, in the order offered: in the picture, by the prompt, at the top, top and prompt. */
export const PLACES = ['own', 'foot', 'top', 'split'] as const satisfies readonly Place[]
// Every place of the type is in the list: a place added to the type and not here fails the type-check.
type Listed<Missing extends never> = Missing
export type EveryPlaceListed = Listed<Exclude<Place, (typeof PLACES)[number]>>

/** Whether a word names a place. */
export const isPlace = (word: unknown): word is Place => typeof word === 'string' && (PLACES as readonly string[]).includes(word)

// What each shared place has room for: at the foot only what stands above the context (the reset and the five-hour
// row), since a line under the context would come out below the prompt box; at the top every line; at split every
// line, the context's under it at the top and the week's with it at the foot.
const ROOM: Record<Exclude<Place, 'own'>, readonly Detail[]> = { foot: ['reset', 'five'], top: DETAILS, split: DETAILS }

/**
 * The details this idea can show at this place: a shared place's own answer, or for `own` what the idea declares in
 * `meta.details` (absent, none). In the order of the details.
 */
export function fits(mod: { meta?: { details?: readonly Detail[] } }, place: Place): Detail[] {
  if (place !== 'own') return [...ROOM[place]]
  const declared = mod.meta?.details ?? []

  return DETAILS.filter(name => declared.includes(name))
}

// The plain marks: a vessel filled to a level for the context (what fills), a drop for the week (what is drawn down),
// a clock face for the five-hour window.
const PLAIN: { context: Mark; week: Mark; five: Mark } = {
  context: [{ d: 'M-8 0A8 8 0 1 0 8 0A8 8 0 1 0 -8 0Z', stroke: 2.2 }, 'M-5.5 1A5.6 5.6 0 0 0 5.5 1Z'],
  week: 'M0 -8.6C1.8 -4.2 5.6 -0.8 5.6 2.6A5.6 5.6 0 0 1 -5.6 2.6C-5.6 -0.8 -1.8 -4.2 0 -8.6Z',
  five: [{ d: 'M-7.6 0A7.6 7.6 0 1 0 7.6 0A7.6 7.6 0 1 0 -7.6 0Z', stroke: 2 }, { d: 'M0 -4.6V0L3.4 2.4', stroke: 2 }],
}
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]+$/

/** One part of a mark as it is drawn. */
type Shape = { d: string; stroke: number | undefined; hasHoles: boolean; opacity: number }

/** A mark as a list of parts, or nothing when any part of it does not parse. */
function partsOf(mark: Mark | undefined): Shape[] | undefined {
  if (mark === undefined) return undefined
  const list = Array.isArray(mark) ? mark : [mark]
  if (list.length === 0) return undefined
  const parts: Shape[] = []
  for (const part of list) {
    const shape = typeof part === 'string' ? { d: part } : part
    if (typeof shape.d !== 'string' || !PATH_DATA.test(shape.d)) return undefined
    const stroke = 'stroke' in shape ? Number(shape.stroke) : NaN
    const opacity = 'opacity' in shape ? Number(shape.opacity) : NaN
    parts.push({
      d: shape.d.trim().replace(/\s+/g, ' '),
      stroke: Number.isFinite(stroke) && stroke > 0 ? Math.min(stroke, 10) : undefined,
      hasHoles: 'hasHoles' in shape && shape.hasHoles === true,
      opacity: Number.isFinite(opacity) ? clamp(opacity, 0, 1) : 1,
    })
  }

  return parts
}
const marksOf = (marks: Marks | undefined) => ({
  context: partsOf(marks?.context) ?? partsOf(PLAIN.context) ?? [],
  week: partsOf(marks?.week) ?? partsOf(PLAIN.week) ?? [],
  five: partsOf(marks?.five) ?? partsOf(PLAIN.five) ?? [],
})

// A palette color mixed toward another, for the quieter word beside a figure: still the figure's own hue.
const rgbOf = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const mixed = (from: string, to: string, share: number) => {
  const [a, b] = [rgbOf(from), rgbOf(to)]

  return '#' + a.map((v, i) => Math.round(v + ((b[i] ?? 0) - v) * clamp(share, 0, 1)).toString(16).padStart(2, '0')).join('')
}
// How a color reads on the ground (WCAG's contrast), and the color brought to `ratio` by mixing it toward black by
// day or white by night, in small steps, so it keeps its hue and changes no more than it must.
const LINEAR = (c: number) => (c <= 10 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4)
const luminanceOf = (hex: string) => {
  const [r = 0, g = 0, b = 0] = rgbOf(hex).map(LINEAR)

  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrastOf = (a: string, b: string) => {
  const [x, y] = [luminanceOf(a), luminanceOf(b)]

  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
const legible = (color: string, ground: string, ratio: number, isPaper: boolean) => {
  for (let share = 0; share < 1; share += 0.04) {
    const tried = mixed(color, isPaper ? '#000000' : '#ffffff', share)
    if (contrastOf(tried, ground) >= ratio) return tried
  }

  return isPaper ? '#000000' : '#ffffff'
}
// A figure reads at 4.5:1 on the ground at least; its quieter word, its reset and the lines under it at 4:1.
const FIGURE_CONTRAST = 4.5
const QUIET_CONTRAST = 4
// A figure's color: the palette's, brought to read on the ground. The week's goes by how near its limit it is.
const strong = (color: string, palette: Palette) => legible(color, palette.ground, FIGURE_CONTRAST, isLight(palette))
const contextColor = (palette: Palette) => strong(palette.cool, palette)
const weekColor = (palette: Palette, used: number) => strong(heated(palette, palette.warm, heat(used, 100)), palette)
// The week among a session's windows: the first of its kind with a number.
const weekOf = (data: Data) => (data.windows ?? []).find(w => w.kind === 'seven_day' && Number.isFinite(w.used))
// A length as the drawing writes it, kept as a number.
const rounded = (value: number) => Number(n(value))

// Sizes, in label units, as eitr has them: a figure is 20 units tall and a unit is 0.084% of the window's height, so a
// figure keeps its share of the height in any window, as the scenes do. A word is 17; the five-hour figure is a word's
// size, its own word 13; a line under the context is 15 (13 is a blur in a laptop's window), one every 17.
const FIGURE = 20
const WORD = 17
const FIVE_WORD = 13
const DETAIL = 15
const LINE = 17
const UNIT = 0.084
const MARK_AT = 11
const TEXT_AT = 26
// The lines under the context hang from the box's left edge (the mark's ink starts 1.5 units in, and a letter's own
// side bearing about as much), not from the figure's, so the longest (`compacts at 97%`) stays within the frame's
// width and the 2 units `across` allows: a line that widened the box would move every figure of a copy in a narrow
// room. A part's dot stands at DOT_AT, its words from DOT_TEXT_AT.
const DETAIL_AT = 0
const DOT_AT = 6
const DOT_TEXT_AT = 13
// The pair's fixed rows (eitr's): the week's figure, its reset, the context's figure. A copy's box is this frame, a
// fixed WIDTH across, so a figure stands where it stands whatever is told or written beside it; ABOVE units over the
// frame are kept for the five-hour reading (its row at FIVE_AT), and the frame's size counts them.
const WIDTH = 136
const WEEK_AT = 20
const RESET_AT = 38.4
const CONTEXT_AT = 65.6
const HEIGHT = 73.6
const ABOVE = 24
const FIVE_AT = -7
// A monospace letter's advance, as a share of its size (DejaVu Sans Mono's; the app's own monospace is a little
// narrower, so a box sized by it is roomier in the app, not tighter).
const ADVANCE = 0.61
// The frame's empty band: below the week's reset (its ink ends at 39.1, no descenders) and above the context's mark
// (its top at about 48.9). At the foot a copy is parted there (BAND_TOP and BAND_FOOT bound the two parts).
const BAND = 44
const BAND_TOP = 40
const BAND_FOOT = 48
// The gap between skyggn's panel and the prompt box, which shows the backdrop: its middle stands this many CSS pixels
// above the window's foot in every window (the model line 34, the prompt box 52.8 as it stands idle, half the gap's
// 8), so a copy at the foot stands on it in the root's units, which are the app's CSS pixels. A part keeps GAP_HALF
// from its middle: the gap's half and 1.5 to spare. (While a person types more than one line the prompt box grows
// upward and the gap with it; then the copy under the block can show a sliver there until the box shrinks back.)
const GAP_MIDDLE = 90.4
const GAP_HALF = 5.5

/**
 * A spot a copy stands at. `x` and `width`, in percent of the window, bound the room a copy may take across (it
 * shrinks to fit only where the window is too narrow for its height-given size), moved by `dx` CSS pixels; `align`
 * says which side it keeps to. A middle copy has a class (`name`) and is hidden below a width in CSS pixels; the copy
 * that stands in for it is hidden from that width up.
 */
type At = { x: number; dx?: number; width: number; align: 'xMin' | 'xMax'; name?: string; hide?: { below: number } | { from: number } }

// Where the copies stand, as shares of the `user` window in `WINDOWS` (2234 CSS pixels wide; its prompt box, `PROMPT_BOX`, about 770).
//   left corner (1.2% to 9%):     clear with no panels, with the pane, in a laptop, a narrow window, a mid-width one
//                                 with the pane; under the sidebar wherever one is open. It ends at 9% so that at the
//                                 largest label size it is still clear of a mid-width window's column with the pane open.
//   right corner (89.5% to 98.5%): clear with no panels, with the sidebar, in a laptop, a narrow window, a mid-width one
//                                 with the sidebar; behind the pane wherever one is open (the pane is opaque).
//   past the block (eitr's own spot), at the foot only: 401 CSS pixels right of the window's middle, which is just
//                                 right of where the block ends with no panels (half of its 770, and 16 more) at any
//                                 width, so the block never cuts into it there. Left of an open pane: clear with the
//                                 pane, with both, and in the wide window. It is 5.8% wide, so that in a window of
//                                 2000 CSS pixels with a pane of 480 it ends before the pane. (In a window under about
//                                 1990 CSS pixels with a pane of a quarter of it, the box still reaches behind the pane.)
//                                 With the sidebar docked the block, moved right by half the sidebar, covers it whole,
//                                 and its two parts close on the gap (GAP_MIDDLE), so nothing of it shows. Left out
//                                 under 1520 CSS pixels, where the corners are clear wherever it would be (with no
//                                 panels), and elsewhere it would be behind the pane or shrunk so far that its parts no
//                                 longer close on the gap.
//   the left gap (15.5% to 21%), at the top only: right of a docked sidebar (15.1%) and left of the column with both
//                                 panels open (28.7%), with the sidebar alone (40.3%), with none (32.8%) and with the
//                                 pane alone (21.2%, its words from 22.3%), and in the wide window. It is the only spot
//                                 under the strip clear with both panels open that is not on the column with the
//                                 sidebar alone. Left out under 2200 CSS pixels: in a narrower window with the pane
//                                 open the column starts left of 21%.
const LEFT: At = { x: 1.2, width: 7.8, align: 'xMin' }
const RIGHT: At = { x: 89.5, width: 9, align: 'xMax' }
const PAST_BLOCK: At = { x: 50, dx: 401, width: 5.8, align: 'xMin', name: 'sk-place-mid', hide: { below: 1520 } }
const LEFT_GAP: At = { x: 15.5, width: 5.5, align: 'xMin', name: 'sk-place-wide', hide: { below: 2200 } }
const AT_FOOT = [LEFT, PAST_BLOCK, RIGHT]
const AT_TOP = [LEFT, LEFT_GAP, RIGHT]
// The same spots, the most useful first, for `copies`. At the foot: eitr's spot (clear in a wide window with the pane,
// with both, and with none; under the block with the sidebar docked), then the right corner (clear with no panels and
// with the sidebar, and in every small window), then the left (clear with the pane). At the top: the left gap (clear in
// all four arrangements of a window 2200 CSS pixels and up), then the left corner, then the right. Below 2200 one copy
// at the top is then the left corner, clear with the pane open, where the right corner is behind it.
const FOOT_FIRST = [PAST_BLOCK, RIGHT, LEFT]
const TOP_FIRST = [LEFT_GAP, LEFT, RIGHT]

/**
 * The spots a place keeps for `copies`, in drawing order: the first `copies` of `first`. The first of `first` is a
 * middle copy, left out of narrower windows by its width rule; when fewer copies are kept than there are, the next in
 * the order stands in for it there, with the mirror rule, so that it is left out of the windows the middle copy shows in.
 */
function keptOf(drawn: At[], first: At[], copies: 'auto' | number): At[] {
  const middle = first[0]
  if (copies === 'auto' || copies >= first.length || middle === undefined) return drawn
  const kept = first.slice(0, copies)
  const standIn = first[copies]
  const below = middle.hide !== undefined && 'below' in middle.hide ? middle.hide.below : undefined

  return drawn
    .filter(at => kept.includes(at) || at === standIn)
    .map(at => (at === standIn ? { ...at, name: `${middle.name ?? ''}-instead`, hide: below === undefined ? undefined : { from: below } } : at))
}
// At the top the box (the row kept clear above the week included) starts at 6% of the height and keeps to its top when
// it shrinks: the title strip is 36 CSS pixels, 3.3% of a window 1090 tall and 5% of a laptop's, so nothing is drawn in
// it in any window 600 CSS pixels tall or more; the week's figure stands about 9.7% down, where the conversation's
// margins are bare. (At the foot see GAP_MIDDLE.)
const TOP_EDGE = 6

/**
 * A scene drawn with its labels where `options.knobs.place` says. At `own` (or with no place) the idea's own drawing
 * comes back untouched, unless it names a shared place as its own (`meta.ownPlace`): then `own` is that place. At a
 * shared place the idea is drawn told that place (it then writes no labels of its own: `knobsOf` in ./kit) and the
 * shared labels are laid inside its root (so the kit's `both()` still works on the result), each copy in a flat
 * `sk-label` group. Asked for without labels it is `bared`, whatever the place.
 */
export function placed(mod: SceneModule): Scene {
  return (data, options) => {
    const { place: asked, copies, details } = knobsOf(options)
    if (options.knobs?.withoutLabels === true) return bared(mod, data, options, copies)
    const place = asked === 'own' ? (mod.meta.ownPlace ?? 'own') : asked
    if (place === 'own') return mod.draw(data, options)
    const scene = mod.draw(data, { ...options, knobs: { ...options.knobs, place } })
    const shown = new Set(fits(mod, place).filter(name => details.includes(name)))
    const layer = layerOf(copiesOf(data, options.palette, place, copies, marksOf(mod.marks), shown), options.palette)
    const end = scene.lastIndexOf('</svg>')

    return layer === '' || end < 0 ? scene : scene.slice(0, end) + layer + scene.slice(end)
  }
}

// ---------- the drawing without labels, for a layer that brings the figures itself ----------

// The narrowest window, in CSS pixels, that has room beside the words for the layer's figures. Under it, and where the
// person asked for less motion and no layer plays, the drawing shows labels of its own. Its rule ends a 50th of a pixel
// short of this width, since a zoomed page may be a part of a pixel wide.
const FIGURES_FROM = 980
// The two flat squares at the top left corner, the context's and then the week's, that hold the labels' two colors for
// the layer to read. In shares of the window, since a layer is not told how far a large window was scaled down for it:
// six CSS pixels a side in a window of 980 by 800, so that a layer drawn at half the pixels still reads each color whole in
// its middle. The layer covers them itself, and they are left out where it does nothing (`bared`).
const SWATCH_WIDE = 0.00612
const SWATCH_TALL = 0.0075
// The levels the drawing steps between: from the first to the last by five.
const STEPS_FROM = 5
const STEPS_TO = 90
// The size of a figure with the sign for "about" before it: one letter more, so that the word after it stays in the box.
const ABOUT = 15.5
// The one pool under a copy of these labels. The drawing makes no room for them, and a narrow window draws a label small,
// so a pool held in the label's own box would end at its letters: this one reaches past them on every side. In label units
// it is `wide` across, and `tall` under both rows or `lone` under one. `stops` say how much of the ground it holds, from
// its middle to its edge.
const BARE_POOL = { wide: 240, tall: 180, lone: 142, stops: [[0, 0.72], [0.5, 0.65], [0.7, 0.56], [0.87, 0.28], [1, 0]] } as const

/**
 * A level as the drawing without labels stands at it: by five from 5 to 90, and as told outside. A changed drawing starts
 * the layer anew and takes its figures away until the hand moves, so it changes seldom; the layer writes the exact figure.
 */
const stepped = (percent: number): number => {
  const whole = Math.round(percent)

  return whole < STEPS_FROM || whole > STEPS_TO ? percent : Math.round(whole / 5) * 5
}

/** A session's data with every level as the drawing without labels stands at it. */
export const steppedData = (data: Data): Data => ({
  ...data,
  ...(data.context === undefined ? {} : { context: stepped(data.context) }),
  windows: (data.windows ?? []).map(each => ({ ...each, used: stepped(each.used) })),
})

/**
 * The drawing without labels: the idea's at the stepped levels, the two squares, and the labels of the shared foot in one
 * hidden group. One rule shows that group and takes the squares out, in a window too narrow for the layer's figures and
 * under less motion: there nothing reads the squares, and nothing covers them. (`atRest` in ../shade takes out only a rule
 * about motion alone, so this one stays.) A label says that its level is stepped with a `~`. They are the mark, the figure
 * and the word: a reset or an extra would change the drawing more often. With no level told there is neither.
 */
function bared(mod: SceneModule, data: Data, options: Options, copies: Copies): string {
  const { palette } = options
  const rough = steppedData(data)
  const scene = mod.draw(rough, options)
  const end = scene.lastIndexOf('</svg>')
  if (end < 0) return scene
  const share = (value: number) => `${Number((value * 100).toFixed(3))}%`
  const square = (at: number, color: string) => `<rect x="${share(at * SWATCH_WIDE)}" y="0" width="${share(SWATCH_WIDE)}" height="${share(SWATCH_TALL)}" fill="${color}"/>`
  const squares = square(0, contextColor(palette)) + square(1, weekColor(palette, weekOf(rough)?.used ?? 0))
  const labels = layerOf(copiesOf(rough, palette, 'foot', copies, marksOf(mod.marks), new Set(), true), palette, true).replace(/<tspan font-weight="bold">(\d+)%/g, (exact: string, figure: string) =>
    Number(figure) < STEPS_FROM || Number(figure) > STEPS_TO ? exact : `<tspan font-weight="bold" font-size="${ABOUT}">~${figure}%`,
  )
  const added = labels && `<g class="sk-dyes">${squares}</g><style>.sk-asked{display:none}@media (max-width: ${FIGURES_FROM - 0.02}px), (prefers-reduced-motion: reduce){.sk-asked{display:inline}.sk-dyes{display:none}}</style><g class="sk-asked">${labels}</g>`

  return scene.slice(0, end) + added + scene.slice(end)
}

/** A copy as the layer lays it: its drawing, and the width rule of its class when it has one. */
type Copy = { svg: string; rules: [name: string, condition: string][] }

/**
 * The layer itself: the soft pool's gradient, the middle copies' width rules, and every copy. `isBare` gives the pool the
 * shares of the drawing without labels.
 */
function layerOf(copies: Copy[], palette: Palette, isBare = false): string {
  if (copies.length === 0) return ''
  const least = isLight(palette) ? 0.4 : 0.45
  const stops = isBare ? BARE_POOL.stops : ([[0, least + 0.2], [0.55, least], [1, 0]] as const)
  const pool = `<defs><radialGradient id="sk-place-pool">${stops.map(([at, share]) => `<stop offset="${at}" stop-color="${palette.ground}" stop-opacity="${op(share)}"/>`).join('')}</radialGradient></defs>`
  // The middle copies are left out by width, one rule each, in CSS pixels as the app's window has them. A stand-in
  // for a middle copy (fewer copies asked) has the mirror rule: left out from that width up.
  const used = new Map(copies.flatMap(copy => copy.rules))
  const rules = [...used].map(([name, condition]) => `@media (${condition}){.${name}{display:none}}`).join('')

  return pool + (rules ? `<style>${rules}</style>` : '') + copies.map(copy => copy.svg).join('')
}

/** Where a line's ink lies, in label units: left, top, right, foot. */
type Box = [left: number, top: number, right: number, foot: number]
/** One row of a copy: its drawing and where its ink lies. */
type Row = { box: Box; drawing: string }
/** One figure as the labels say it. */
type Reading = { figure: string; word: string; color: string; mark: Shape[]; reset: string }

/** The copies of a place. `isBare` lays one pool under a whole copy (`BARE_POOL`), for the drawing without labels. */
function copiesOf(data: Data, palette: Palette, place: Exclude<Place, 'own'>, copies: 'auto' | number, marks: { context: Shape[]; week: Shape[]; five: Shape[] }, shown: Set<Detail>, isBare = false): Copy[] {
  // Labels grow with size at half the rate the picture's things do, as the ideas' own labels did.
  const scale = 1 + 0.5 * (clamp(FIXED_KNOBS.size, 0.6, 1.6) - 1)
  const isPaper = isLight(palette)
  // The quieter word beside a figure: its color toward the ground, which by night dims it and by day pales it, keeping
  // its hue, and then brought back only as far as it needs to read.
  const quiet = (color: string) => legible(mixed(color, palette.ground, isPaper ? 0.25 : 0.3), palette.ground, QUIET_CONTRAST, isPaper)

  const windows = data.windows ?? []
  const seven = weekOf(data)
  const fiveHour = shown.has('five') ? windows.find(w => w.kind === 'five_hour' && Number.isFinite(w.used)) : undefined
  const context: Reading | undefined =
    data.context !== undefined && Number.isFinite(data.context) ? { figure: percentWord(data.context), word: 'ctx', color: contextColor(palette), mark: marks.context, reset: '' } : undefined
  const week: Reading | undefined = seven
    ? { figure: percentWord(seven.used), word: 'week', color: weekColor(palette, seven.used), mark: marks.week, reset: seven.resetsWord ?? '' }
    : undefined
  // The five-hour reading: its figure and its word, no reset (a third line beside it would widen the box).
  const five: Reading | undefined = fiveHour
    ? { figure: percentWord(fiveHour.used), word: '5h', color: weekColor(palette, fiveHour.used), mark: marks.five, reset: '' }
    : undefined
  if (!context && !week && !five) return []

  // Where a line's ink lies: its letters at a monospace advance, its cap height above the baseline, and a descender
  // below only where it has one.
  const inkOf = (x: number, baseline: number, size: number, words: string): Box => [x, baseline - 0.76 * size, x + ADVANCE * size * words.length, baseline + (/[gjpqy,]/.test(words) ? 0.24 : 0.04) * size]
  const markOf = (reading: Reading, y: number, size: number) =>
    reading.mark
      .map(
        part =>
          `<path transform="translate(${MARK_AT} ${n(y)}) scale(${Number(n(((0.95 * size) / FIGURE) * 100)) / 100})" d="${part.d}"` +
          (part.stroke ? ` fill="none" stroke="${reading.color}" stroke-width="${n(part.stroke)}" stroke-linecap="round" stroke-linejoin="round"` : ` fill="${reading.color}"${part.hasHoles ? ' fill-rule="evenodd"' : ''}`) +
          (part.opacity < 1 ? ` opacity="${op(part.opacity)}"` : '') +
          '/>',
      )
      .join('')
  // One figure on its row: its mark, its figure in bold, and its word.
  const row = (reading: Reading, baseline: number, size: number, wordSize: number): Row => {
    const word = ` ${reading.word}`
    const half = 0.475 * size
    const mark = baseline - 0.36 * size
    const text = inkOf(TEXT_AT, baseline, size, reading.figure)

    return {
      drawing:
        markOf(reading, mark, size) +
        `<text x="${TEXT_AT}" y="${n(baseline)}" font-family="monospace" font-size="${size}" fill="${reading.color}"><tspan font-weight="bold">${esc(reading.figure)}</tspan>` +
        `<tspan font-size="${wordSize}" fill="${quiet(reading.color)}">${esc(word)}</tspan></text>`,
      box: [MARK_AT - half, Math.min(mark - half, text[1]), text[2] + ADVANCE * wordSize * word.length, Math.max(mark + half, text[3])],
    }
  }
  const line = (words: string, baseline: number, color: string, size: number, x: number): Row => ({
    drawing: `<text x="${x}" y="${n(baseline)}" font-family="monospace" font-size="${size}" fill="${color}">${esc(words)}</text>`,
    box: inkOf(x, baseline, size, words),
  })
  const roundBox = (box: Box): Box => [rounded(box[0]), rounded(box[1]), rounded(box[2]), rounded(box[3])]
  // How many letters a line under the context may have from `x` and stay within the frame and its 2 units of slack.
  const roomFor = (x: number) => Math.floor((WIDTH + 2 - x) / (ADVANCE * DETAIL))

  // The lines under the context, in the order of the details, each a row LINE below the one before, from `baseline`
  // (the context's row): its largest three parts, its tokens, where it compacts. Gives the last row's baseline.
  const underContext = (reading: Reading, baseline: number, add: (drawn: Row) => void): number => {
    const tone = quiet(reading.color)
    let y = baseline
    if (shown.has('breakdown')) {
      const largest = (data.parts ?? []).filter(([, share]) => Number.isFinite(share) && share > 0).sort((a, b) => b[1] - a[1]).slice(0, 3)
      for (const [name, share] of largest) {
        y += LINE
        const figure = percentWord(share)
        const drawn = line(`${name.slice(0, Math.max(1, roomFor(DOT_TEXT_AT) - figure.length - 1))} ${figure}`, y, tone, DETAIL, DOT_TEXT_AT)
        add({ drawing: `<circle cx="${DOT_AT}" cy="${n(y - 0.34 * DETAIL)}" r="3.6" fill="${partColor(palette, name)}"/>` + drawn.drawing, box: [DOT_AT - 3.6, drawn.box[1], drawn.box[2], drawn.box[3]] })
      }
    }
    const window = data.window
    if (shown.has('tokens') && data.context !== undefined && window !== undefined && Number.isFinite(window) && window > 0) {
      y += LINE
      add(line(`${tokensWord((data.context / 100) * window)} of ${tokensWord(window)}`, y, tone, DETAIL, DETAIL_AT))
    }
    if (shown.has('compact') && isBufferTold(data)) {
      y += LINE
      add(line(`compacts at ${percentWord(compactAt(data))}`, y, tone, DETAIL, DETAIL_AT))
    }

    return y
  }
  // The frame for a copy: which figures stand in it, each on its fixed row, and the details shown beside them. `contextAt`
  // is the context's row (the pair's, or the first row where the context stands alone). `top` is where its ink starts
  // (above the frame when the five-hour row is drawn), `last` the baseline of its lowest row.
  const frameOf = (hasWeek: boolean, hasContext: boolean, contextAt: number, height: number) => {
    const rows: Row[] = []
    const add = (drawn: Row) => rows.push({ box: roundBox(drawn.box), drawing: drawn.drawing })
    let top = 0
    if (hasWeek && five) {
      add(row(five, FIVE_AT, WORD, FIVE_WORD))
      top = -ABOVE
    }
    if (hasWeek && week) {
      add(row(week, WEEK_AT, FIGURE, WORD))
      if (shown.has('reset') && week.reset) add(line(week.reset, RESET_AT, quiet(week.color), WORD, TEXT_AT))
    }
    let last = contextAt
    if (hasContext && context) {
      add(row(context, contextAt, FIGURE, WORD))
      last = underContext(context, contextAt, add)
    }
    if (rows.length === 0) return undefined

    return { rows, height, top, contextAt, last }
  }
  // The pool keeps inside its box: nothing here relies on a nested svg drawing past its own edges, and a pool reaching
  // past the box would be cut to a faint rectangle wherever it is not.
  const ellipse = (from: number, to: number) => `<ellipse cx="${WIDTH / 2}" cy="${n((from + to) / 2)}" rx="${WIDTH / 2}" ry="${n((to - from) / 2)}" fill="url(#sk-place-pool)"/>`
  // The box holds all it draws: it is the frame, and wider only where a row runs past it (a figure of 100% with its
  // word). A row found to end within 2 units past the frame is left as it is: the ink is reckoned at DejaVu Sans Mono's
  // advance and a little over, and the app's monospace is narrower still.
  const across = (rows: Row[]) => {
    const widest = Math.max(...rows.map(each => each.box[2]))

    return widest <= WIDTH + 2 ? WIDTH : Math.ceil(widest) + 1
  }
  type Part = { viewBox: [number, number, number, number]; vAlign: 'YMin' | 'YMax'; rows: Row[]; pool: string; y: number; dy: number }
  // A copy: its frame in a box of label units, laid in the room `at` gives it. The box's height follows the window's
  // height; `meet` shrinks it only where the room across is too narrow. Under the title strip the box keeps to its top
  // (so it never rises into the strip).
  //   At the foot a copy is two boxes, parted at the frame's empty band (between the week's reset and the context's
  // row): the upper (the week and its reset) stands on the top of the gap between skyggn's panel and the prompt box,
  // and the lower (the context) hangs from its foot. The gap is a fixed distance from the window's foot (GAP_MIDDLE, in
  // the root's units, which are the app's CSS pixels), so wherever the block covers a copy, the gap shows only bare
  // ground between its two parts, at any size and in any window. Each part has its own pool. The two parts are as wide as
  // the widest row of the whole copy, so where a long reset word widens the box and `meet` shrinks it, both parts shrink
  // alike and the week is never drawn smaller than the context under it.
  //   A soft pool of the ground lies under all a copy shows, so a figure reads over whatever part of the picture it
  // lands on; it has no edge, so it costs nothing. A middle copy carries its class.
  // Lines under the context make a top copy deeper (to 6 units past the last), with a second pool under them, centered
  // on what it lies under, so the last line has as much of the pool as the figures have.
  //   In the drawing without labels a copy has one pool, in a box of its own that lies under all its words. The box is drawn
  // at the label's own scale (its width grows with its units), and its middle stands on the gap's; the pool lies halfway
  // between the rows told, so it crosses the gap, softly. The box starts at the window's own side for a corner's copy, and
  // as far outside its label as the left corner's for the middle one. In a window over about 1,300 CSS pixels tall the
  // window's foot cuts the pool's faint edge.
  const poolUnder = (at: At, parts: Part[], u: number): string => {
    const mids = parts.map(part => (part.vAlign === 'YMax' ? WEEK_AT - BAND_TOP : CONTEXT_AT - BAND_FOOT) - 0.36 * FIGURE)
    const mid = mids.reduce((sum, each) => sum + each, 0) / mids.length
    const [rx, ry] = [BARE_POOL.wide / 2, (mids.length > 1 ? BARE_POOL.tall : BARE_POOL.lone) / 2]
    const half = Math.ceil(Math.abs(mid) + ry)
    const width = rounded((at.width * BARE_POOL.wide) / (parts[0]?.viewBox[2] ?? WIDTH))
    const x = at.align === 'xMax' ? 100 - width : at.x - LEFT.x

    return (
      `<g class="sk-label" transform="translate(${n(at.dx ?? 0)} ${n(-GAP_MIDDLE)})"><svg${at.name ? ` class="${at.name}"` : ''} x="${n(x)}%" y="${n(100 - half * u)}%" width="${n(width)}%" height="${n(2 * half * u)}%" viewBox="0 ${-half} ${BARE_POOL.wide} ${2 * half}" preserveAspectRatio="${at.align}YMid meet">` +
      `<ellipse cx="${rx}" cy="${n(mid)}" rx="${rx}" ry="${ry}" fill="url(#sk-place-pool)"/></svg></g>`
    )
  }
  const copy = (at: At, frame: { rows: Row[]; height: number; top: number; contextAt: number; last: number }, isTop: boolean): Copy => {
    const u = UNIT * scale
    const hangs = frame.last > frame.contextAt
    const parts: Part[] = isTop
      ? [{ viewBox: [0, -ABOVE, across(frame.rows), ABOVE + Math.max(frame.height, hangs ? frame.last + 6 : 0)], y: TOP_EDGE, dy: 0, vAlign: 'YMin', rows: frame.rows, pool: ellipse(frame.top, frame.height) + (hangs ? ellipse(frame.contextAt + 4, frame.last + 4) : '') }]
      : (
          [
            { viewBox: [0, -ABOVE, WIDTH, ABOVE + BAND_TOP], vAlign: 'YMax', rows: frame.rows.filter(each => each.box[3] <= BAND), pool: ellipse(frame.top, BAND_TOP) },
            { viewBox: [0, BAND_FOOT, WIDTH, frame.height - BAND_FOOT], vAlign: 'YMin', rows: frame.rows.filter(each => each.box[3] > BAND), pool: ellipse(BAND_FOOT, frame.height) },
          ] satisfies Omit<Part, 'y' | 'dy'>[]
        )
          .map((part): Omit<Part, 'y' | 'dy'> => ({ ...part, viewBox: part.rows.length ? [0, part.viewBox[1], across(frame.rows), part.viewBox[3]] : part.viewBox }))
          .map(part => ({ ...part, y: part.vAlign === 'YMax' ? 100 - part.viewBox[3] * u : 100, dy: part.vAlign === 'YMax' ? -(GAP_MIDDLE + GAP_HALF) : -(GAP_MIDDLE - GAP_HALF) }))
    // A window can be a part of a pixel wide, so the rule of a middle copy reaches to just under the one of its stand-in.
    const rule: [string, string][] = at.name === undefined || at.hide === undefined ? [] : [[at.name, 'from' in at.hide ? `min-width: ${at.hide.from}px` : `max-width: ${at.hide.below - 0.02}px`]]
    // One flat group for each part. A part moved by pixels is a box in shares of the window inside a group moved by
    // those pixels (the root's units): a length cannot be a share and pixels at once. The move is on the label's own
    // group, so the box moves with its content, lies in the window, and nothing is ever drawn outside a box.
    const told = parts.filter(part => part.rows.length > 0)
    const svg = (isBare && told.length > 0 ? poolUnder(at, told, u) : '') + told
      .map(part => {
        const [x, dx, y, height] = [rounded(at.x), rounded(at.dx ?? 0), rounded(part.y), rounded(part.viewBox[3] * u)]
        const moved = dx || part.dy ? ` transform="translate(${n(dx)} ${n(part.dy)})"` : ''

        return (
          `<g class="sk-label"${moved}><svg${at.name ? ` class="${at.name}"` : ''} x="${n(x)}%" y="${y}%" width="${n(at.width)}%" height="${height}%" viewBox="${part.viewBox.map(rounded).join(' ')}" preserveAspectRatio="${at.align}${part.vAlign} meet">` +
          `${isBare ? '' : part.pool}${part.rows.map(each => each.drawing).join('')}</svg></g>`
        )
      })
      .join('')

    return { svg, rules: svg === '' ? [] : rule }
  }
  const drawn: Copy[] = []
  const atFoot = keptOf(AT_FOOT, FOOT_FIRST, copies)
  const atTop = keptOf(AT_TOP, TOP_FIRST, copies)
  if (place === 'foot' || place === 'top') {
    const frame = frameOf(true, true, CONTEXT_AT, HEIGHT)
    if (frame) for (const at of place === 'foot' ? atFoot : atTop) drawn.push(copy(at, frame, place === 'top'))
  } else {
    // split: the context alone at the top, on the week's row there, with its lines under it; the week (and the
    // five-hour reading) at the foot
    const high = frameOf(false, true, WEEK_AT, WEEK_AT + 8)
    if (high) for (const at of atTop) drawn.push(copy(at, high, true))
    const low = frameOf(true, false, CONTEXT_AT, HEIGHT)
    if (low) for (const at of atFoot) drawn.push(copy(at, low, false))
  }

  return drawn
}

