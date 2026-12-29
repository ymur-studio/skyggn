// The backdrop's layers: each a shader (`./<name>.ts`) that the app plays over an idea's drawing. The numbers there are
// to tell one (`NUMBERS`), the one list of the layers (`SHADES`: an idea's own, a guest, which is no idea's own, or an
// idea's second), which of them plays (`layerFor`, and at the pointer `pointerLayer`), the picks a person makes of them
// (`LAYER_PICKS`, `LIVES`, `WAITS`), the numbers each is told (`valuesOf`), and the picture for one to play over
// (`pictureUnder`, a drawing at rest: `atRest`). Pure: no clock and no call to the engine. A shader's
// file is named where it is drawn, in the Backdrop hook, since the engine reads its path from the source.
import { drawIdea } from '../look'
import type { Idea, Picks } from '../look'
import type { Data, Place } from '../look/kit'
import { steppedData } from '../look/place'
import * as aurora from '../look/aurora'
import * as blek from '../look/blek'
import * as eitr from '../look/eitr'
import * as fimbul from '../look/fimbul'
import * as frost from '../look/frost'
import * as plumb from '../look/open'
import * as rivers from '../look/rivers'

// ---------- the numbers a layer may be told ----------

/**
 * Every number a layer may be told, each with its range, which the shader that is told it declares too (spec `shade`).
 * A number that no layer is told has no row. One layer is told eight at the most, by Claude Code's own description.
 */
export const NUMBERS = {
  context: [0, 1], week: [0, 1], ctxOn: [0, 1], weekOn: [0, 1], busy: [0, 1], ask: [0, 1], labels: [0, 8], life: [0, 2],
  ctxSaid: [0, 100], weekSaid: [0, 100], dwell: [0, 3], gives: [0, 1], fills: [0, 1],
  // A percent to write that says by itself whether it is told: the range's low end is a percent that is not. It lies that
  // far under nothing, since the app eases a changed number, and one on its way there is soon under nothing.
  ctxTold: [-100, 100], weekTold: [-100, 100],
  // Two in one whole number: 32 times the steps of the hours a thread has been open, and the steps of its turns, each 0 to
  // 31 (`packedOf` in ../gathered.ts). The app eases it as any other, so a layer takes it only once it stands.
  gathered: [0, 1024],
} as const satisfies Record<string, readonly [number, number]>
export type NumberName = keyof typeof NUMBERS

// What an idea's own layer is told, always all eight.
const EIGHT = ['context', 'week', 'ctxOn', 'weekOn', 'busy', 'ask', 'labels', 'life'] as const satisfies readonly NumberName[]
// A guest is told none of these four: the two levels on the scale an idea's drawing sets them on, where the idea's own
// labels stand, and the dial. It plays over several ideas. What one is told of the drawing it plays over now is how that
// gives way (`gives`, by `GIVES`) and what the figures' pocket is filled with (`fills`, by `FILLS`). The percents that say
// whether they are told, and what has gathered in the thread, are a second layer's alone.
type GuestNumber = Exclude<NumberName, 'context' | 'week' | 'labels' | 'life' | 'ctxTold' | 'weekTold' | 'gathered'>

// ---------- the list ----------

/**
 * An idea's own layer: the ideas it may play over (`over`), where its dial starts while a person has picked none
 * (`start`, one of `LIVES`), and how busy `keep moving` makes it while nothing is at work (`idle`, a share of 1). It is
 * told the eight numbers and names none.
 */
export type Own = { over: readonly Idea[]; on?: 'own'; told?: never; start: number; idle: number }
/**
 * A guest, a layer that is no idea's own (`figures`, `snowfall`, `ring`, `breath`): the ideas it may play over (`over`),
 * when it plays (`on`: at a person's `pick` of the layer, or at the `pointer`, while the labels are picked there and also
 * with the layer off) and the numbers it is told (`told`, which may be none). It has no dial. Only one told `busy`, which
 * then stands first, may have an `idle`; without it `keep moving` does nothing to it.
 */
export type Guest = { over: readonly Idea[]; on: 'pick' | 'pointer'; start?: never } & (
  | { told: readonly ['busy', ...GuestNumber[]]; idle?: number }
  | { told: readonly Exclude<GuestNumber, 'busy'>[]; idle?: never }
)
/**
 * A second layer of one idea, at a person's pick (`gather`, over fimbul: it then has a dial's start and an idle, as an own
 * layer has) or at the pointer (`thaw`, over frost). It knows the drawing it plays over, so it may be told that drawing's
 * two shares (`context`, `week`) beside how much is at work, which stands first; it then has a line in `LEVELS`.
 */
export type Second = { over: readonly [Idea]; told: readonly ['busy', ...NumberName[]] } & (
  | { on: 'pick'; start: number; idle: number }
  | { on: 'pointer'; start?: never; idle?: never }
)
export type Shade = Own | Guest | Second

/** Every layer, by its name, which is its file's name. An idea that is in no own layer's `over` has none of its own. */
export const SHADES = {
  rivers: { over: ['rivers'], start: 2, idle: 0.1 },
  aurora: { over: ['aurora'], start: 2, idle: 0.1 },
  plumb: { over: ['plumb'], start: 2, idle: 0.1 },
  eitr: { over: ['eitr'], start: 2, idle: 0.1 },
  frost: { over: ['frost'], start: 2, idle: 0.1 },
  fimbul: { over: ['fimbul'], start: 2, idle: 0.1 },
  blek: { over: ['blek'], start: 2, idle: 0.1 },
  figures: { over: ['rivers', 'aurora', 'plumb', 'eitr', 'frost', 'fimbul', 'blek'], on: 'pointer', told: ['ctxSaid', 'weekSaid', 'ctxOn', 'weekOn', 'ask', 'dwell', 'gives', 'fills'] },
  thaw: { over: ['frost'], on: 'pointer', told: ['busy', 'context', 'week', 'ctxTold', 'weekTold', 'ask', 'dwell'] },
  snowfall: { over: ['rivers', 'aurora', 'plumb', 'eitr'], on: 'pick', told: ['busy', 'ask'], idle: 0.1 },
  ring: { over: ['rivers', 'aurora', 'plumb', 'eitr'], on: 'pick', told: [] },
  breath: { over: ['aurora', 'eitr'], on: 'pick', told: ['busy', 'ask'] },
  gather: { over: ['fimbul'], on: 'pick', told: ['busy', 'context', 'ctxTold', 'weekTold', 'ask', 'life', 'dwell', 'gathered'], start: 1, idle: 0.1 },
} as const satisfies Record<string, Shade>
export type ShadeName = keyof typeof SHADES
type OwnName = { [Name in ShadeName]: (typeof SHADES)[Name] extends { on: Guest['on'] } ? never : Name }[ShadeName]

// The list as its functions read it, each time they are asked.
const LIST: Readonly<Record<ShadeName, Shade>> = SHADES
const isOwn = (name: ShadeName): name is OwnName => (LIST[name].on ?? 'own') === 'own'
const isOver = (name: ShadeName, idea: Idea) => LIST[name].over.includes(idea)
const ownOf = (idea: Idea) => (Object.keys(LIST) as ShadeName[]).find(name => isOwn(name) && isOver(name, idea))
// An idea's second layer at the pointer: the one that plays there over that idea and no other.
const secondAtPointer = (idea: Idea) => (Object.keys(LIST) as ShadeName[]).find(name => LIST[name].on === 'pointer' && LIST[name].over.length === 1 && isOver(name, idea))

/** Whether an idea has a layer of its own. */
export const hasLayer = (idea: Idea): boolean => ownOf(idea) !== undefined

type PickedName = { [Name in ShadeName]: (typeof SHADES)[Name] extends { on: 'pick' } ? Name : never }[ShadeName]
/** What a person picks of the layer: the idea's own, one that plays at a pick, by its name, or none. */
export const LAYER_PICKS = ['own', 'snowfall', 'ring', 'breath', 'gather', 'off'] as const satisfies readonly ('own' | PickedName | 'off')[]
export type LayerPick = (typeof LAYER_PICKS)[number]
export const isLayerPick = (value: unknown): value is LayerPick => (LAYER_PICKS as readonly unknown[]).includes(value)

/** How much a layer moves by itself, as a person picks it: `auto` (the layer's own start), or a number from none to most. */
export const LIVES = ['auto', 0, 0.5, 1, 1.5, 2] as const
export type Life = (typeof LIVES)[number]
export const isLife = (value: unknown): value is Life => (LIVES as readonly unknown[]).includes(value)

/** How long a hand rests before the figures come to it, in seconds, by the word a person picks. */
export const WAITS = { quick: 0.3, normal: 1, slow: 3 } as const
export type Wait = keyof typeof WAITS
export const isWait = (value: unknown): value is Wait => typeof value === 'string' && Object.hasOwn(WAITS, value)

/**
 * The layer to play over an idea at a pick: none at `off`; at a layer's name that layer, where it may play over the idea;
 * else the idea's own, and none for an idea that has none.
 */
export const layerFor = (idea: Idea, pick: LayerPick | ShadeName): ShadeName | undefined =>
  pick === 'off' ? undefined : pick !== 'own' && isOver(pick, idea) ? pick : ownOf(idea)

/** The picks of the layer an idea is offered, in the order of `LAYER_PICKS`: a layer by its name only where it may play over the idea. */
export const layerPicksOver = (idea: Idea): LayerPick[] => LAYER_PICKS.filter(pick => pick === 'own' || pick === 'off' || isOver(pick, idea))

/** A pick of the layer as it stands over an idea: one that may not play over it stands as the idea's own, which plays. */
export const layerPickOver = (idea: Idea, pick: LayerPick): LayerPick => (layerPicksOver(idea).includes(pick) ? pick : 'own')

/**
 * What a person can set of the layer that plays over an idea at a pick: how much it moves (`life`), where it has a dial,
 * and whether it goes on between turns (`idle`), where its entry says how busy that makes it. Neither where none plays.
 */
export function layerTakes(idea: Idea, pick: LayerPick): { life: boolean; idle: boolean } {
  const name = layerFor(idea, pick)
  const shade = name && LIST[name]

  return { life: shade?.start !== undefined, idle: shade?.idle !== undefined }
}

/** Whether a layer brings the figures to the resting pointer: it is told how long a hand rests first. Under it lies the drawing without labels. */
export const bringsFigures = (name: ShadeName): boolean => LIST[name].told?.some(each => each === 'dwell') ?? false

/** Whether the layer that plays over an idea at a pick of the layer brings the figures itself, wherever the labels are picked (`gather`). */
export function pickBringsFigures(idea: Idea, pick: LayerPick): boolean {
  const name = layerFor(idea, pick)

  return name !== undefined && bringsFigures(name)
}

/** Whether an idea has a second layer that brings the figures to the pointer and keeps the idea moving (`thaw`, over frost). */
export const hasPointerLayer = (idea: Idea): boolean => secondAtPointer(idea) !== undefined

/**
 * The layer that brings the figures to the pointer over an idea they may come over: a second layer of the idea that is
 * picked by its name and brings them itself (`gather`, over fimbul); at `off` the plain figures; at any other pick, a
 * guest's name too, the idea's own second layer there, where it has one, else the plain figures.
 */
export const pointerLayer = (idea: Idea, pick: LayerPick | ShadeName): ShadeName | undefined => {
  if (pick !== 'own' && pick !== 'off' && LIST[pick].on === 'pick' && isOver(pick, idea) && bringsFigures(pick)) return pick

  return (pick === 'off' ? undefined : secondAtPointer(idea)) ?? layerFor(idea, 'figures')
}

// ---------- what a layer is told ----------

/**
 * What goes on: how much is at work (`busy`, 0 at rest to 1), whether Claude waits for an answer to a question
 * (`isAsking`), the picks: how much the layer moves (`life`), whether it goes on between turns (`isMoving`), and how
 * many seconds a hand rests before figures come to it (`wait`, one of `WAITS`; left out, none), and what has gathered in
 * the thread, in one number (`gathered`; left out, nothing).
 */
export type Live = { busy: number; isAsking: boolean; life: Life; isMoving: boolean; wait?: number; gathered?: number }

// The shares the drawing under a layer draws its two levels at, from the drawing's own file: a line for each idea's own
// layer, and one for a second layer that is told them. One that brings the figures plays over the drawing without labels,
// which stands at the stepped data, so it is told the shares of that.
const LEVELS: Record<OwnName | 'thaw' | 'gather', (data: Data) => { context?: number; week?: number }> = {
  rivers: rivers.levels, aurora: aurora.levels, plumb: plumb.levels, eitr: eitr.levels, frost: frost.levels, fimbul: fimbul.levels, blek: blek.levels,
  thaw: data => frost.levels(steppedData(data)),
  gather: data => fimbul.levels(steppedData(data)),
}
const hasLevels = (name: ShadeName): name is keyof typeof LEVELS => Object.hasOwn(LEVELS, name)

// How high up the drawing of each idea the figures play over gives way when they open a place in it, as a share of the
// window's height from its foot: 1 everywhere, 0 nowhere. An idea put into the figures' `over` has to say it here, or the
// type check fails. Bands bend round a place and stay bands (rivers, aurora). A small solid shape would be
// pressed to a chip, so plumb's bobs and torches, and eitr's drips and beads, only fade out there; eitr's pool gives way up
// to its line, which stands at 0.06 of the height for an empty session and at half of it for a full one (`reach` in
// ../look/eitr.ts, held by spec `shade`). Frost's spires and the needles of its rime would be wound round the place, and
// a pillar of fimbul's that ends beside it would be pulled to a thorn, so both only fade out. So does blek: its lines could
// bend, but most of its ground is even ink, and the rim of a place that bends is hard there. It is asked of the picture
// under the layer, so at the stepped levels.
const GIVES: Record<(typeof SHADES)['figures']['over'][number], (data: Data) => number> = {
  rivers: () => 1,
  aurora: () => 1,
  plumb: () => 0,
  eitr: data => {
    const { context } = eitr.levels(steppedData(data))

    return context === undefined ? 0 : 0.06 + 0.44 * context
  },
  frost: () => 0,
  fimbul: () => 0,
  blek: () => 0,
}
// What the pocket the figures stand in is filled with over each idea: 0 the drawing's emptiest color, 1 the ground the
// pocket lies on, calmed. Fimbul's lying snow is ground and no shape to be cleared away: by night it is far lighter than
// the air, and a pocket in the color of the air would be a dark hole in it.
const FILLS: Record<(typeof SHADES)['figures']['over'][number], 0 | 1> = { rivers: 0, aurora: 0, plumb: 0, eitr: 0, frost: 0, fimbul: 1, blek: 0 }
function givesOf(name: ShadeName, idea: Idea, data: Data): number {
  const row = isOver(name, idea) ? (GIVES as Partial<Record<Idea, (data: Data) => number>>)[idea] : undefined
  if (!row) throw new TypeError(`${name} does not play over ${idea}`)

  return row(data)
}

// The two percents of a session's data, as the foot shows them. A guest is told these (`ctxSaid`, `weekSaid`), and of
// each whether it stands, since a percent that is written has to be the foot's own and not the share a drawing draws.
const percentsOf = (data: Data) => ({ context: data.context, week: data.windows.find(w => w.kind === 'seven_day' && Number.isFinite(w.used))?.used })

// The number of each place. `own` is 0 for an idea that writes its labels in its picture.
const PLACE_NUMBERS: Record<Place, number> = { own: 0, foot: 1, top: 2, split: 3 }
// The shared place a layer's drawing names as its own (`meta.ownPlace` of its scene): its labels stand there at `own`.
const HOMES: Partial<Record<ShadeName, Place>> = { frost: frost.meta.ownPlace ?? 'own', blek: blek.meta.ownPlace ?? 'own' }

/**
 * Two shares as a layer is told them, each with whether it is told: a share left out, or one that is no finite number,
 * is not told, and is 0.
 */
export function toldShares(shares: { context?: number; week?: number }): { context: number; week: number; ctxOn: number; weekOn: number } {
  const isTold = (share: number | undefined): share is number => share !== undefined && Number.isFinite(share)
  const { context, week } = shares

  return { context: isTold(context) ? context : 0, week: isTold(week) ? week : 0, ctxOn: isTold(context) ? 1 : 0, weekOn: isTold(week) ? 1 : 0 }
}

/**
 * The numbers a layer is told, the ones its entry names and no other. An idea's own layer is told eight, always all of
 * them: the shares its drawing draws the two levels at (`context`, `week`) and whether each is told (`ctxOn`, `weekOn`);
 * how much is at work (`busy`), at least the layer's `idle`, where it has one, while it keeps moving; whether Claude
 * waits for an answer (`ask`); where the labels stand (`labels`: the place's number, and 4 more with three copies of
 * each); and the dial (`life`). A guest may be told the two percents themselves (`ctxSaid`, `weekSaid`: a drawing's share
 * is not always one), how long a hand rests first (`dwell`), how high up the drawing under it gives way (`gives`), and
 * what the figures' pocket is filled with (`fills`).
 * A second layer may be told its drawing's two shares as an own layer is, and the two percents in a form that says by
 * itself whether each is told (`ctxTold`, `weekTold`: -100 where it is not), and what has gathered (`gathered`). `data`
 * and `picks` are the ones the drawing is made from, and `idea` is the drawing's, so the two never differ; `data` always
 * holds a list of windows. A name the list does not hold throws a TypeError, and so do an idea that a layer told `gives`
 * may not play over and a layer told a share that has no line in `LEVELS`.
 */
export function valuesOf(name: ShadeName, data: Data, picks: Pick<Picks, 'place' | 'copies'>, live: Live, idea: Idea): Record<string, number> {
  const told: readonly NumberName[] = LIST[name].told ?? EIGHT
  // A guest, and a second layer at the pointer, has no start and may have no idle: it is told no dial, and `keep moving`
  // lifts nothing.
  const { start = 0, idle = 0 } = LIST[name]
  const said = toldShares(percentsOf(data))
  if (!hasLevels(name) && (told.includes('context') || told.includes('week'))) throw new TypeError(`${name} is told a share and has no line in LEVELS`)
  const all: Record<NumberName, number> = {
    ...(hasLevels(name) ? toldShares(LEVELS[name](data)) : said),
    busy: live.isMoving ? Math.max(live.busy, idle) : live.busy,
    ask: live.isAsking ? 1 : 0,
    labels: PLACE_NUMBERS[picks.place === 'own' ? (HOMES[name] ?? 'own') : picks.place] + (picks.copies === 3 ? 4 : 0),
    life: live.life === 'auto' ? start : live.life,
    ctxSaid: said.context,
    weekSaid: said.week,
    dwell: live.wait ?? 0,
    gives: told.includes('gives') ? givesOf(name, idea, data) : 0,
    fills: (FILLS as Partial<Record<Idea, number>>)[idea] ?? 0,
    ctxTold: said.ctxOn ? said.context : NUMBERS.ctxTold[0],
    weekTold: said.weekOn ? said.week : NUMBERS.weekTold[0],
    gathered: live.gathered ?? 0,
  }

  return Object.fromEntries(told.map(each => [each, all[each]]))
}

// ---------- a drawing at rest ----------

/**
 * A drawing with its CSS motion taken out, for a layer to play over: the app then counts the picture as still and hands
 * it to the layer once, and the layer does the moving. The rule for less motion that a drawing carries holds nothing but
 * an end to that motion, so it goes too. The rules for light and dark, and those that hide a label in a narrow window,
 * stay.
 */
export const atRest = (drawing: string): string =>
  drawing
    .replace(/@media\s*\(prefers-reduced-motion[^)]*\)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
    .replace(/@keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
    .replace(/animation(?:-[a-z-]+)?\s*:[^;}]*;?/g, '')

/**
 * The picture that lies under a layer, at rest: the idea's drawing, and for a layer that brings the figures to the pointer
 * the one without labels. It goes by the layer that is played, never by a pick.
 */
export const pictureUnder = (layer: ShadeName, idea: Idea, data: Data, picks: Picks): string =>
  atRest(drawIdea(idea, data, bringsFigures(layer) ? { ...picks, withoutLabels: true } : picks))
