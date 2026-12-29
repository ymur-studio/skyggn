// The palettes a person can pick, `lookOf`, which makes the look every drawing takes its colors
// from, a look in picked hues (`customLook`), the pane's and the band's looks, the look fold's
// choices read tidy, what wins for each of them (`inForce`), and `look` itself with its setter.
import type { Chosen } from '../types'
import { PALETTES } from './look/kit'
import type { Copies, Detail, Palette, Place } from './look/kit'
import { detailsDrawn, EXTRA_REASONS, isCopies, isIdea, ownHues, whyNotDrawn } from './look'
import type { ExtraReason, Idea, Told } from './look'
import { isPlace, PLACES } from './look/place'
import { hueAt, isHue, nearestHue } from './look/hue'
import type { Hue } from './look/hue'
import { hasLayer, hasPointerLayer, isLayerPick, isLife, isWait, layerFor, layerTakes, pickBringsFigures } from './shade'
import type { LayerPick, Life, Wait } from './shade'

// ---------- the palette ----------

// The palettes a person can pick, in the order they are offered. `grid` is skyggn's own colors.
export const PALETTE_NAMES = ['grid', 'paper', 'warm', 'lit', 'hologram', 'ember', 'mono'] as const
export type PaletteName = (typeof PALETTE_NAMES)[number]

// The `palette` option, or `grid` for anything it does not name.
export function paletteOf(value: unknown): PaletteName {
  return PALETTE_NAMES.find(name => name === value) ?? 'grid'
}

// The `backdropColors` option: the backdrop's idea in its own colors, or in the pane's (`palette`,
// which the fold says `as pane`): `palette` for exactly that word, `own` for anything else.
export const COLORS = ['own', 'palette'] as const
export type Colors = (typeof COLORS)[number]
export function colorsOf(value: unknown): Colors {
  return value === 'palette' ? 'palette' : 'own'
}

// The `backdropLayer` option: what plays over the backdrop's drawing, for an idea that has a layer. A word
// that is kept for a pick of the layer (`LAYER_PICKS`) is that pick; anything else is the idea's own (`own`,
// which the option says `its own`).
export function layerOf(option: unknown): LayerPick {
  return isLayerPick(option) ? option : 'own'
}

// Where a person has the backdrop's figures, in the order offered: the places a drawing can write them at, then at
// the pointer (`pointer`), which is no place: a layer brings them there, and no drawing is ever asked for it.
export const LABEL_PICKS = [...PLACES, 'pointer'] as const
export type LabelPick = (typeof LABEL_PICKS)[number]
export const isLabelPick = (value: unknown): value is LabelPick => isPlace(value) || value === 'pointer'

// The place a drawing is asked for at a pick of the labels: at the pointer the idea's own.
export const placeAt = (labels: LabelPick): Place => (labels === 'pointer' ? 'own' : labels)

// Whether the figures come to the pointer over an idea: the labels are picked there, and the list of the layers lets
// the figures play over that idea. Over any other the pick reads as the idea's own place, and nothing else changes.
export const figuresCome = (idea: Idea, labels: LabelPick): boolean => labels === 'pointer' && layerFor(idea, 'figures') === 'figures'

// The backdrop's colors as the look fold picks them: its own, as the pane (`palette`), a palette by
// its name, or two picked hues (`custom`). `own` for anything else.
export const BACKDROP_COLORS = [...COLORS, ...PALETTE_NAMES, 'custom'] as const
export type BackdropColors = (typeof BACKDROP_COLORS)[number]
export function backdropColorsOf(value: unknown): BackdropColors {
  return BACKDROP_COLORS.find(word => word === value) ?? 'own'
}

// The pane's colors as the look fold picks them: a palette, or picked hues (`custom`). `grid` for anything else.
export const PANE_COLORS = [...PALETTE_NAMES, 'custom'] as const
export type PaneColors = (typeof PANE_COLORS)[number]
export function paneColorsOf(value: unknown): PaneColors {
  return PANE_COLORS.find(word => word === value) ?? 'grid'
}

// The colors above the prompt: the pane's as they stand (`pane`, which the fold says `as pane`), a
// palette, or picked hues (`custom`). `pane` for anything else.
export const BAND_COLORS = ['pane', ...PALETTE_NAMES, 'custom'] as const
export type BandColors = (typeof BAND_COLORS)[number]
export function bandColorsOf(value: unknown): BandColors {
  return BAND_COLORS.find(word => word === value) ?? 'pane'
}

// The backdrop's extra labels a person ticks, in the order the look fold offers them and keeps them:
// when the week turns, the five-hour window (`five`, said `5h`), the context in tokens, its largest
// parts, and where it compacts. With none ticked anywhere, the reset alone.
export const EXTRAS = ['reset', 'five', 'tokens', 'breakdown', 'compact'] as const satisfies readonly Detail[]
export type Extra = (typeof EXTRAS)[number]
const BUILT_IN_EXTRAS: Extra[] = ['reset']
// A list of extra labels as this version reads it: each word it knows, once, in the order of
// `EXTRAS`; a word it does not know is left out alone. Anything that is not a list is none read.
export function extrasOf(value: unknown): Extra[] | undefined {
  return Array.isArray(value) ? EXTRAS.filter(word => (value as unknown[]).includes(word)) : undefined
}

// The extra labels ticked after a press of one of them: the word turned, on where it was off and off
// where it was on, in the order of `EXTRAS`. A word that is none of them turns nothing.
export function extrasTurned(ticked: readonly Extra[], word: unknown): Extra[] {
  const pressed = EXTRAS.find(each => each === word)
  return EXTRAS.filter(each => (each === pressed ? !ticked.includes(each) : ticked.includes(each)))
}

// Why an extra label is not drawn where the labels stand, as the look fold's note groups the words, in
// its order: `EXTRA_REASONS`, beside `whyNotDrawn` in the look.
export { EXTRA_REASONS }
export type { ExtraReason }

// The extra labels for an idea where its labels stand, with what the session tells and the words
// ticked: those drawn there then (`detailsDrawn`), in the order of `EXTRAS`, the words the look fold
// lets a press turn, so each it offers writes its words once ticked; and each of the others under the
// one reason `whyNotDrawn` gives it, in the order of `EXTRAS`, the words its note names.
export function extrasOffered(idea: Idea, place: Place, told: Told, ticked: readonly Extra[]): { offered: Extra[]; apart: Record<ExtraReason, Extra[]> } {
  const drawn = detailsDrawn(idea, place, told, ticked)
  const why = whyNotDrawn(idea, place, told, ticked)
  const offered = EXTRAS.filter(word => drawn.includes(word))
  const apart = Object.fromEntries(EXTRA_REASONS.map(reason => [reason, EXTRAS.filter(word => !offered.includes(word) && why(word) === reason)])) as Record<ExtraReason, Extra[]>
  return { offered, apart }
}

// The hues a person picks with dots, by surface: the backdrop's context and week; the band's accent
// and workflow; the pane's accent, usage and workflow. A dot a row of the same surface holds swaps.
export const HUE_ROWS = { backdrop: ['context', 'week'], band: ['bandAccent', 'bandWorkflow'], pane: ['paneAccent', 'paneUsage', 'paneWorkflow'] } as const
export const HUE_KEYS = [...HUE_ROWS.backdrop, ...HUE_ROWS.band, ...HUE_ROWS.pane] as const
export type HueKey = (typeof HUE_KEYS)[number]
export const isHueKey = (word: unknown): word is HueKey => typeof word === 'string' && (HUE_KEYS as readonly string[]).includes(word)

// The roles the mod's own pictures and text need beyond the look's palette, for each palette's
// dark half: the hologram's small labels, the readout's plate, the ground of a failure's mark, a
// hovered row's shade, the word DEMO and all a demo says, and the shadow at a pillar's foot. The
// hologram's ground and lines, the status words, the arcs and every state and model color come
// from the palette itself.
// `muted` is a finished agent's name: the color between `ink` and the ground that stands 5.5:1 on
// the hologram's lightest ground (`deep` at 0.85 over a dark page), written down per palette so the
// palette test sees literals. A live name (label at 0.8) stays brighter, 6.3 to 8.2:1.
type Beside = { label: string; plate: string; failPlate: string; hover: string; demo: string; shadow: string; muted: string }
const BESIDE: Record<PaletteName, Beside> = {
  grid: { label: '#9fe9f5', plate: '#07141f', failPlate: '#2a0a12', hover: '#1f2a36', demo: '#ffb454', shadow: '#000', muted: '#7fb2ba' },
  paper: { label: '#c4c9c5', plate: '#181b1c', failPlate: '#2a1414', hover: '#262a2c', demo: '#d8c9a6', shadow: '#000', muted: '#929593' },
  warm: { label: '#c9c4ba', plate: '#18191c', failPlate: '#2a1515', hover: '#27282b', demo: '#e8c27a', shadow: '#000', muted: '#969490' },
  lit: { label: '#a9dcea', plate: '#0f141b', failPlate: '#2a1015', hover: '#1c232c', demo: '#ffd36e', shadow: '#000', muted: '#8a8f94' },
  hologram: { label: '#cfc4d9', plate: '#141019', failPlate: '#2a1012', hover: '#241e2e', demo: '#ffd59a', shadow: '#000', muted: '#918c96' },
  ember: { label: '#f3cdb0', plate: '#160d09', failPlate: '#2e0d0b', hover: '#2a1a12', demo: '#ffe082', shadow: '#000', muted: '#ac9485' },
  mono: { label: '#b9c1c9', plate: '#0e1215', failPlate: '#2a1014', hover: '#1f252b', demo: '#e9d8a6', shadow: '#000', muted: '#92979b' },
}

// Every color the mod draws with, by role. The pane's pictures and text take a palette's dark
// half whatever the app's mode, as they always have.
export type Look = Beside & {
  name: PaneColors
  ground: string
  deep: string
  ink: string
  cool: string
  alarm: string
  workflow: string
  // A usage window, and what a figure turns as its limit comes near.
  warm: string
  near: string
  // An agent's or a task's state, with a stop taken and a stop to come drawn as an ended one.
  state: Record<string, string>
  // A model's hue, by family, and `other` for a model of no known family.
  family: Record<string, string>
}

// Each palette's look, made once.
const LOOKS = new Map<PaletteName, Look>()
export function lookOf(name: PaletteName): Look {
  const made = LOOKS.get(name)
  if (made) return made
  const look = makeLook(name)
  LOOKS.set(name, look)
  return look
}
function makeLook(name: PaletteName): Look {
  const p: Palette = (PALETTES[name] ?? PALETTES.grid)!.dark
  return {
    name,
    ...BESIDE[name],
    ground: p.ground,
    deep: p.deep,
    ink: p.ink,
    cool: p.cool,
    alarm: p.alarm,
    workflow: p.workflow,
    warm: p.warm,
    near: p.near,
    state: { running: p.states.running, quiet: p.states.quiet, done: p.states.done, failed: p.states.failed, stopped: p.states.ended, ended: p.states.ended, stopping: p.states.ended },
    family: { opus: p.families.opus, sonnet: p.families.sonnet, haiku: p.families.haiku, fable: p.families.fable, mythos: p.families.fable, other: p.families.other },
  }
}

// ---------- a look in picked hues, and the pane's and the band's ----------

// The hues grid's own colors are nearest to, of the eight: where a look in picked hues starts.
const GRID = PALETTES.grid!.dark
export const GRID_HUES = { accent: nearestHue(GRID.cool), usage: nearestHue(GRID.warm), workflow: nearestHue(GRID.workflow) }

// grid with three roles in picked hues: the accent (`cool`: the frame, ◈ and skyggn, the context
// bar), the usage windows' bars (`warm`, the pane's alone: the band passes none and keeps grid's),
// and workflows (`workflow`). Each keeps grid's own lightness and strength for its role where the
// hue allows it. Every other role is grid's: the grounds, the words, `near` and `alarm`, and every
// state and model color, which carry a meaning of their own. Made once for each set of hues.
const CUSTOM = new Map<string, Look>()
export function customLook(accent: Hue, usage: Hue | undefined, workflow: Hue): Look {
  const key = `${accent} ${usage ?? ''} ${workflow}`
  const made = CUSTOM.get(key)
  if (made) return made
  const grid = lookOf('grid')
  const look: Look = { ...grid, name: 'custom', cool: hueAt(grid.cool, accent), warm: usage ? hueAt(grid.warm, usage) : grid.warm, workflow: hueAt(grid.workflow, workflow) }
  CUSTOM.set(key, look)
  return look
}

// The pane's look: its palette's, or grid in its three picked hues.
export function paneLookOf(drawn: Pick<InForce, 'palette' | 'paneAccent' | 'paneUsage' | 'paneWorkflow'>): Look {
  return drawn.palette === 'custom' ? customLook(drawn.paneAccent, drawn.paneUsage, drawn.paneWorkflow) : lookOf(drawn.palette)
}

// The band's look: the pane's as it stands, custom included (`pane`); a palette's; or grid with
// its accent and workflow in picked hues.
export function bandLookOf(drawn: Pick<InForce, 'palette' | 'paneAccent' | 'paneUsage' | 'paneWorkflow' | 'bandColors' | 'bandAccent' | 'bandWorkflow'>): Look {
  if (drawn.bandColors === 'pane') return paneLookOf(drawn)
  return drawn.bandColors === 'custom' ? customLook(drawn.bandAccent, undefined, drawn.bandWorkflow) : lookOf(drawn.bandColors)
}

// The color a dot of the pane's or the band's rows shows: that role of grid's in the dot's hue.
export function dotOf(key: HueKey, hue: Hue): string {
  const grid = lookOf('grid')
  return hueAt(key === 'paneUsage' ? grid.warm : key === 'bandWorkflow' || key === 'paneWorkflow' ? grid.workflow : grid.cool, hue)
}

// ---------- the look fold's choices, and the look drawn with ----------

// What is kept of the fold's presses, as this version reads it, whether from the session's own
// atom or from the store: anything not of its shape is unset, each key alone. Off is kept only when
// exactly true. A backdrop is one of
// the ideas or `off`, labels one of `LABEL_PICKS`, how long a hand rests before the figures come to it
// (`dwell`) a word of `WAITS`, copies `auto` or a count the scenes draw, colors one of
// `BACKDROP_COLORS`, the pane's colors a palette or `custom`, the prompt's one of `BAND_COLORS`, each
// picked hue one of the eight by its name, the backdrop's layer one of `LAYER_PICKS`, how much it
// moves one of `LIVES` and whether it keeps moving on or off, the extra labels a list of the words of
// `EXTRAS`, and the pane's picture rows each on or off.
export function tidyChosen(held: unknown): Chosen {
  const c = (held && typeof held === 'object' ? held : {}) as Record<string, unknown>
  const among = (list: readonly string[], value: unknown) => typeof value === 'string' && list.includes(value)
  const extras = extrasOf(c.extras)
  return {
    ...(c.off === true ? { off: true } : {}),
    ...(typeof c.band === 'boolean' ? { band: c.band } : {}),
    ...(typeof c.pane === 'boolean' ? { pane: c.pane } : {}),
    ...(among(PANE_COLORS, c.palette) ? { palette: c.palette as string } : {}),
    ...(isIdea(c.backdrop) || c.backdrop === 'off' ? { backdrop: c.backdrop } : {}),
    ...(isLabelPick(c.labels) ? { labels: c.labels } : {}),
    ...(isWait(c.dwell) ? { dwell: c.dwell } : {}),
    ...(isCopies(c.copies) ? { copies: c.copies } : {}),
    ...(extras ? { extras } : {}),
    ...(among(BACKDROP_COLORS, c.colors) ? { colors: c.colors as string } : {}),
    ...(among(BAND_COLORS, c.bandColors) ? { bandColors: c.bandColors as string } : {}),
    ...Object.fromEntries(HUE_KEYS.filter(key => isHue(c[key])).map(key => [key, c[key]])),
    ...(isLayerPick(c.layer) ? { layer: c.layer } : {}),
    ...(isLife(c.life) ? { life: c.life } : {}),
    ...(typeof c.idle === 'boolean' ? { idle: c.idle } : {}),
    ...(typeof c.scale === 'boolean' ? { scale: c.scale } : {}),
    ...(typeof c.fresh === 'boolean' ? { fresh: c.fresh } : {}),
    ...(typeof c.motion === 'boolean' ? { motion: c.motion } : {}),
  }
}

// ---------- what wins, key by key ----------

// The look fold's rows that a thread picks and a default saves, by their key in what is kept, in the
// fold's order: the backdrop's idea, its colors and their two hues, its layer (`layer`), how much the
// layer moves (`life`, the `movement` row) and whether it goes on between turns (`idle`, the `keep
// moving` row), its labels, how long a hand rests before they come to it (`dwell`, the `figures come`
// row), its extra labels and copies; the picture above the prompt (`band`) and
// its colors (`bandColors`) with their two hues; the picture in the pane (`pane`) and the pane's
// colors (`palette`) with their three hues; then the pane's picture rows: the token scale (`scale`),
// whether a pillar counts its tokens without cache reads (`fresh`, the `tokens counted` row) and the
// floor's motion (`motion`).
export const LOOK_KEYS = ['backdrop', 'colors', 'context', 'week', 'layer', 'life', 'idle', 'labels', 'dwell', 'extras', 'copies', 'band', 'bandColors', 'bandAccent', 'bandWorkflow', 'pane', 'palette', 'paneAccent', 'paneUsage', 'paneWorkflow', 'scale', 'fresh', 'motion'] as const
export type LookKey = (typeof LOOK_KEYS)[number]

// A default made in the look fold: the rows it saved, and whether the open button stands above the
// prompt while nothing is at work. That last is never a thread's own pick.
export type DefaultLook = Chosen & { openButton?: boolean }

// What the options give where neither a thread nor a default says: `limits` holds the built-in for an
// option that is unset or not a value it takes.
export type Given = { picture: boolean; panePicture: boolean; palette: PaletteName; backdrop: Idea | 'off'; labels: LabelPick; copies: Copies; colors: Colors; layer: LayerPick; openButton: boolean }

// What a thread draws, every key with a value.
export type InForce = {
  backdrop: Idea | 'off'
  colors: BackdropColors
  context: Hue
  week: Hue
  layer: LayerPick
  life: Life
  idle: boolean
  labels: LabelPick
  dwell: Wait
  extras: Extra[]
  copies: Copies
  band: boolean
  bandColors: BandColors
  bandAccent: Hue
  bandWorkflow: Hue
  pane: boolean
  palette: PaneColors
  paneAccent: Hue
  paneUsage: Hue
  paneWorkflow: Hue
  scale: boolean
  fresh: boolean
  motion: boolean
  openButton: boolean
}

// A default as this version reads it from the store: its rows read as a thread's are, and the open
// button when it is true or false. Anything that is not an object, a list among them, is no default.
// A thread's off is never a default: it is dropped wherever it stands.
export function tidyDefault(held: unknown): DefaultLook {
  if (!held || typeof held !== 'object' || Array.isArray(held)) return {}
  const openButton = (held as { openButton?: unknown }).openButton
  const { off: _, ...rows } = tidyChosen(held)
  return { ...rows, ...(typeof openButton === 'boolean' ? { openButton } : {}) }
}

// The one rule of what wins, for each key alone: the thread's own pick, else the default saved from
// the look fold, else the option, which is the built-in where it is unset. The open button is the
// default's, else the option's: a thread never picks it for itself. The `backdropColors` option is
// read as the option reads (`own` or `palette`), whatever it holds. A key with no option takes its
// built-in: the prompt's colors as the pane's, the backdrop's hues the nearest of the eight to the
// idea's own (rivers' while it is off), the pane's and the band's the nearest to grid's own, how much
// the backdrop's layer moves the layer's own start (`auto`) and its going on between turns off, how
// long a hand rests before the figures come to it `normal`, the extra labels the reset alone, the
// token scale and the floor's motion on, and a pillar counting all its tokens. A backdrop hue at its built-in that the other reading keeps takes
// the other's built-in, as a swap does, so the context and the week never share one. The extra
// labels are one key, a list taken whole: an empty list is a value, which ticks none. Pure, and
// throws nothing.
export function inForce(pick: unknown, saved: unknown, given: Given): InForce {
  const p = tidyChosen(pick)
  const s = tidyDefault(saved)
  const backdrop = p.backdrop ?? s.backdrop
  const labels = p.labels ?? s.labels
  const copies = p.copies ?? s.copies
  const palette = p.palette ?? s.palette
  const colors = p.colors ?? s.colors
  const layer = p.layer ?? s.layer
  const life = p.life ?? s.life
  const dwell = p.dwell ?? s.dwell
  const drawnIdea = isIdea(backdrop) || backdrop === 'off' ? backdrop : given.backdrop
  const own = ownHues(isIdea(drawnIdea) ? drawnIdea : 'rivers')
  const keptHue = (key: HueKey): Hue | undefined => {
    const kept = p[key] ?? s[key]
    return isHue(kept) ? kept : undefined
  }
  const hue = (key: HueKey, built: Hue): Hue => keptHue(key) ?? built
  const context = keptHue('context')
  const week = keptHue('week')
  return {
    backdrop: drawnIdea,
    colors: colors ? backdropColorsOf(colors) : colorsOf(given.colors),
    context: context ?? (own.context === week ? own.week : own.context),
    week: week ?? (own.week === context ? own.context : own.week),
    layer: isLayerPick(layer) ? layer : given.layer,
    life: isLife(life) ? life : 'auto',
    idle: p.idle ?? s.idle ?? false,
    labels: isLabelPick(labels) ? labels : given.labels,
    dwell: isWait(dwell) ? dwell : 'normal',
    extras: extrasOf(p.extras) ?? extrasOf(s.extras) ?? BUILT_IN_EXTRAS,
    copies: isCopies(copies) ? copies : given.copies,
    band: p.band ?? s.band ?? given.picture,
    bandColors: bandColorsOf(p.bandColors ?? s.bandColors),
    bandAccent: hue('bandAccent', GRID_HUES.accent),
    bandWorkflow: hue('bandWorkflow', GRID_HUES.workflow),
    pane: p.pane ?? s.pane ?? given.panePicture,
    palette: palette ? paneColorsOf(palette) : given.palette,
    paneAccent: hue('paneAccent', GRID_HUES.accent),
    paneUsage: hue('paneUsage', GRID_HUES.usage),
    paneWorkflow: hue('paneWorkflow', GRID_HUES.workflow),
    scale: p.scale ?? s.scale ?? true,
    fresh: p.fresh ?? s.fresh ?? false,
    motion: p.motion ?? s.motion ?? true,
    openButton: s.openButton ?? given.openButton,
  }
}

// A dot pressed in one of the hue rows: the row takes that hue, and a row of the same surface that
// held it takes the pressed row's hue in its place. Both are written as this thread's own. A word
// that is no hue, or the hue the row has already, moves nothing.
export function huesMoved(drawn: InForce, key: string, value: unknown): Partial<Record<HueKey, Hue>> {
  if (!isHue(value) || !isHueKey(key) || drawn[key] === value) return {}
  const rows: readonly HueKey[] = Object.values(HUE_ROWS).find(row => (row as readonly string[]).includes(key)) ?? []
  const holder = rows.find(other => other !== key && drawn[other] === value)
  return holder ? { [key]: value, [holder]: drawn[key] } : { [key]: value }
}

// The rows a look holds, as a thread's picks or a default keeps them: the keys named, each with its
// value in force.
export function chosenOf(drawn: InForce, keys: readonly string[] = LOOK_KEYS): Chosen {
  return Object.fromEntries(LOOK_KEYS.filter(key => keys.includes(key)).map(key => [key, drawn[key]])) as Chosen
}

// The look's keys whose value a thread draws now: every row but the picked hues of a surface not in
// picked hues. The backdrop's two at its colors custom; the band's two at the prompt's colors
// custom; the pane's three at the pane's colors custom, which the backdrop as pane and the prompt
// as pane then draw in too.
export function drawnKeys(drawn: InForce): LookKey[] {
  const hidden: readonly string[] = [
    ...(drawn.colors === 'custom' ? [] : HUE_ROWS.backdrop),
    ...(drawn.bandColors === 'custom' ? [] : HUE_ROWS.band),
    ...(drawn.palette === 'custom' ? [] : HUE_ROWS.pane),
  ]
  return LOOK_KEYS.filter(key => !hidden.includes(key))
}

// Whether two values of a key in force are the same: the extra labels are a list, every other key a
// word, a count or a switch.
export const isSame = (a: unknown, b: unknown): boolean => a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((each, i) => each === b[i]))

// The keys of the rows the look fold shows, which are the ones a default made there saves, in the
// fold's order: the backdrop's menu on Desktop where the engine has a theme, while it shows what is
// drawn; the idea's colors, labels, extra labels and copies while it shows an idea, and the two hues
// while its colors are custom; the layer while it shows an idea that has one, and how much it moves
// and whether it keeps moving, each while the layer that plays takes it (`layerTakes`), the pick of
// the layer saved as it is kept, also where the idea's own plays in its place; while the figures
// come to the pointer over it (`figuresCome`), how long a hand rests for them, and none of the rows
// that say nothing then (how much its layer moves and whether it keeps moving, the extra labels and
// the copies, and the layer too but over an idea with a second layer there, `hasPointerLayer`),
// whose picks stay as they are; while a picked layer brings the figures itself (`pickBringsFigures`),
// that layer's rows and how long a hand rests, and neither the labels, the extra labels nor the copies,
// whose picks stay too; each picture switch wherever a picture can be drawn (not in the
// terminal); the prompt's colors and the pane's everywhere, each with its hues while it is custom;
// the token scale and the count everywhere, since the pane draws its picture or its bar line on
// every surface; the floor's motion on Desktop while the pane's picture is drawn, the one place its
// floor moves.
export function shownKeys(at: { surface: string; hasTheme: boolean; menu: Idea | 'off' }, drawn: InForce): LookKey[] {
  const onDesktop = at.surface === 'desktop' && at.hasTheme
  const hasIdea = onDesktop && at.menu !== 'off'
  const isBrought = onDesktop && at.menu !== 'off' && pickBringsFigures(at.menu, drawn.layer)
  const isAtPointer = onDesktop && at.menu !== 'off' && !isBrought && figuresCome(at.menu, drawn.labels)
  const isLayered = onDesktop && at.menu !== 'off' && hasLayer(at.menu) && !isAtPointer
  const takes = isLayered && at.menu !== 'off' ? layerTakes(at.menu, drawn.layer) : { life: false, idle: false }
  const pictured = at.surface !== 'terminal'
  return [
    ...(onDesktop && at.menu === drawn.backdrop ? (['backdrop'] as const) : []),
    ...(hasIdea ? (['colors'] as const) : []),
    ...(hasIdea && drawn.colors === 'custom' ? HUE_ROWS.backdrop : []),
    ...(isLayered || (isAtPointer && at.menu !== 'off' && hasPointerLayer(at.menu)) ? (['layer'] as const) : []),
    ...(takes.life ? (['life'] as const) : []),
    ...(takes.idle ? (['idle'] as const) : []),
    ...(hasIdea && !isBrought ? (['labels'] as const) : []),
    ...(isAtPointer || isBrought ? (['dwell'] as const) : []),
    ...(hasIdea && !isAtPointer && !isBrought ? (['extras', 'copies'] as const) : []),
    ...(pictured ? (['band'] as const) : []),
    'bandColors' as const,
    ...(drawn.bandColors === 'custom' ? HUE_ROWS.band : []),
    ...(pictured ? (['pane'] as const) : []),
    'palette' as const,
    ...(drawn.palette === 'custom' ? HUE_ROWS.pane : []),
    'scale' as const,
    'fresh' as const,
    ...(at.surface === 'desktop' && drawn.pane ? (['motion'] as const) : []),
  ]
}

// The pane's look: the `palette` option, set in `register`, or the pane's look in force for this
// thread, set at the start of each draw (`drawnLook`). The band never reads it: it is handed its own.
let look: Look = lookOf('grid')
function setLook(value: Look): void {
  look = value
}

export { look, setLook }
