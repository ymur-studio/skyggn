// The backdrop's ideas, in the order a person is offered them, and the one drawing of an idea the mod hands the app:
// both modes of the app, in the idea's own pair, a palette's at the stronger of the two, or two picked hues (./hue),
// with its labels placed by ./place. Each idea is a scene file of the form `SceneModule` in ./kit; plumb's file is
// `open.ts`, the name it was drawn under first.
import { both, PALETTES } from './kit'
import type { Copies, Data, Detail, PalettePair, Place, SceneModule, UsageWindow } from './kit'
import { custom, hueAt, isHue, nearestHue, stronger } from './hue'
import type { Hue } from './hue'
import { fits, placed } from './place'
import * as aurora from './aurora'
import * as blek from './blek'
import * as eitr from './eitr'
import * as fimbul from './fimbul'
import * as frost from './frost'
import * as plumb from './open'
import * as rivers from './rivers'

/** The ideas' keys, in the order offered. */
export const IDEAS = ['rivers', 'aurora', 'plumb', 'eitr', 'frost', 'fimbul', 'blek'] as const
export type Idea = (typeof IDEAS)[number]

/** Whether a word names an idea. */
export const isIdea = (word: unknown): word is Idea => typeof word === 'string' && (IDEAS as readonly string[]).includes(word)

// Each idea's scene, by its key; a scene whose `meta.key` is not its key here fails the type-check.
const SCENES: { [K in Idea]: SceneModule<K> } = { rivers, aurora, plumb, eitr, frost, fimbul, blek }

/** How many copies a person can ask for, in the order offered: the idea's own count, then one, two, three. */
export const COPIES = ['auto', 1, 2, 3] as const satisfies readonly Copies[]
// Every value of the type is in the list: one added to the type and not here fails the type-check.
type Listed<Missing extends never> = Missing
export type EveryCopiesListed = Listed<Exclude<Copies, (typeof COPIES)[number]>>

/** Whether a value is one of the copies offered. */
export const isCopies = (value: unknown): value is Copies => (COPIES as readonly unknown[]).includes(value)

/** How many copies of each figure `auto` draws in each idea at its own place, as the scene holds it. */
export const AUTO_COPIES: Record<Idea, number> = { rivers: 2, aurora: 3, plumb: 2, eitr: 3, frost: 3, fimbul: 3, blek: 3 }

/**
 * The pair an idea is drawn in: its own (`own`); a palette's at the stronger of the palette's colors and the idea's
 * own (`{ stronger: name }`); or two picked hues, the context's and then the week's (`{ custom: [context, week] }`).
 */
export type Pair = 'own' | { stronger: string } | { custom: [string, string] }

/**
 * The knobs a person turns, as the drawing takes them: where the labels stand, how many copies, and the details ticked
 * (absent, the reset alone; each drawn only where the place has room for it, `detailsAt`); and the pair the idea is
 * drawn in: absent, or naming no palette of the kit or no hue of the eight, the idea's own pair. `withoutLabels` is no
 * pick: it asks for the drawing that lies under a layer which brings the figures itself (`placed` in ./place).
 */
export type Picks = { place: Place; copies: Copies; details?: readonly Detail[]; pair?: Pair; withoutLabels?: boolean }

/** An idea's name, as its scene gives it. */
export const nameOf = (idea: Idea) => SCENES[idea].meta.name

/**
 * The details an idea's labels can carry at a place, in the order a label shows them: in the picture what the idea
 * declares, at a shared place what that place has room for.
 */
export const detailsAt = (idea: Idea, place: Place): Detail[] => fits(SCENES[idea], place)

/**
 * What the session tells that some details need: a five-hour window, the week, a reset word for each (`fiveReset`,
 * `weekReset`: a reset time told and still to come), the room kept free before the context compacts (`buffer`), the
 * context's parts (`parts`) and the context with its window (`context`); and, while a demo is on show or usage is off,
 * which of the two (`quiet`), when the backdrop is drawn with no figure at all.
 */
export type Told = { five: boolean; week: boolean; fiveReset: boolean; weekReset: boolean; buffer: boolean; parts: boolean; context: boolean; quiet?: 'demo' | 'usage' }

/**
 * Why a detail is not drawn at a place, in the order the look fold's note says them: no figure read at all (`quiet`:
 * a demo on show, or usage off); no five-hour window told (`five`, for 5h), no room kept free told (`buffer`, for
 * compact), no parts of the context told (`parts`, for breakdown), no context with its window told (`context`, for
 * tokens), each drawn then at no place; no reset word written (`reset`: the week's while the week and its reset word are
 * told, and in a picture whose 5h writes its own reset, `meta.fiveResets`, the five-hour window's while its word is told
 * and 5h is drawn there and ticked), but where that picture's 5h is drawn with its reset word told and is not ticked, so
 * a tick of 5h would make it pressable (`beside`); the place has no room for it or the idea does not carry it there, and the top,
 * which carries every one, would draw it (`top`); the idea hangs it under the week in its picture (`meta.underWeek`) and
 * no week is told (`week`).
 */
export const EXTRA_REASONS = ['quiet', 'five', 'buffer', 'parts', 'context', 'reset', 'beside', 'top', 'week'] as const
export type ExtraReason = (typeof EXTRA_REASONS)[number]

/**
 * The one reason a detail is not drawn by an idea at a place with what the session tells and the details ticked
 * (`EXTRA_REASONS`, the first that holds), or none while it is drawn there: `detailsDrawn` is what has none. The ticks
 * matter to the reset alone, which a picture whose 5h writes its own reset draws with 5h ticked, and names `beside`
 * while 5h, drawn there with its reset word told, is not.
 */
export function whyNotDrawn(idea: Idea, place: Place, told: Told, ticked: readonly Detail[]): (name: Detail) => ExtraReason | undefined {
  const meta = SCENES[idea].meta
  const carried = detailsAt(idea, place)
  const underWeek = place === 'own' ? (meta.underWeek ?? []) : []
  const isFiveDrawn = carried.includes('five') && told.five && (told.week || !underWeek.includes('five'))
  const isFiveResetHere = place === 'own' && meta.fiveResets === true && isFiveDrawn && told.fiveReset
  const isResetWritten = (told.week && told.weekReset) || (isFiveResetHere && ticked.includes('five'))
  return name =>
    told.quiet !== undefined ? 'quiet'
    : name === 'five' && !told.five ? 'five'
    : name === 'compact' && !told.buffer ? 'buffer'
    : name === 'breakdown' && !told.parts ? 'parts'
    : name === 'tokens' && !told.context ? 'context'
    : name === 'reset' && !isResetWritten && !isFiveResetHere ? 'reset'
    : name === 'reset' && !isResetWritten ? 'beside'
    : !carried.includes(name) ? 'top'
    : !told.week && underWeek.includes(name) ? 'week'
    : undefined
}

/**
 * The details an idea draws at a place with what the session tells and the details ticked, in the order a label shows
 * them: of those it carries there (`detailsAt`), every one `whyNotDrawn` gives no reason.
 */
export function detailsDrawn(idea: Idea, place: Place, told: Told, ticked: readonly Detail[]): Detail[] {
  const why = whyNotDrawn(idea, place, told, ticked)

  return detailsAt(idea, place).filter(name => why(name) === undefined)
}

// Of the eight hues, the two nearest the idea's own context and week colors by night: where its picked hues start.
const OWN_HUES = Object.fromEntries(IDEAS.map(idea => [idea, { context: nearestHue(SCENES[idea].meta.palette.dark.cool), week: nearestHue(SCENES[idea].meta.palette.dark.warm) }])) as Record<Idea, { context: Hue; week: Hue }>

/** The hues an idea's custom colors start at: the nearest of the eight to its own context and week colors. */
export const ownHues = (idea: Idea) => OWN_HUES[idea]

/** What a dot of a hue shows for an idea's context or week: that reading by night, as custom draws it in the hue. */
export const ownDot = (idea: Idea, reading: 'context' | 'week', hue: Hue) => hueAt(SCENES[idea].meta.palette.dark[reading === 'context' ? 'cool' : 'warm'], hue)

// What a drawing is handed, made safe to read: the picks as the knobs (anything else read as the place `own`, the
// copies `auto` and the reset alone by `knobsOf` in ./kit), and the data with its windows as a list of objects. Windows
// absent or not a list are none, and a window that is not an object is left out, so a scene never reads a field of
// nothing. Data already in that form is handed on as it came.
const knobsFrom = (picks: Picks | undefined) => ({ place: picks?.place, copies: picks?.copies, details: picks?.details, withoutLabels: picks?.withoutLabels })
// The pair an idea is drawn in, as the picks name it: a palette matched exactly and only among the kit's own names
// (never a name every object answers, such as `constructor`), two hues among the eight, else the idea's own pair.
// Each derived pair is made once for its idea and pick.
const PAIRS = new Map<string, PalettePair>()
function pairOf(scene: SceneModule, picks: Picks | undefined): PalettePair {
  const own = scene.meta.palette
  const pair: unknown = picks?.pair
  if (!pair || typeof pair !== 'object') return own
  const made = (key: string, make: () => PalettePair) => {
    const found = PAIRS.get(`${scene.meta.key} ${key}`)
    if (found) return found
    const fresh = make()
    PAIRS.set(`${scene.meta.key} ${key}`, fresh)
    return fresh
  }
  const asked = pair as { stronger?: unknown; custom?: unknown }
  if (Object.hasOwn(asked, 'stronger')) {
    const name = asked.stronger
    const palette = typeof name === 'string' && Object.hasOwn(PALETTES, name) ? PALETTES[name] : undefined
    return palette ? made(`stronger ${String(name)}`, () => stronger(own, palette)) : own
  }
  if (Object.hasOwn(asked, 'custom') && Array.isArray(asked.custom) && asked.custom.length === 2) {
    const [context, week] = asked.custom as unknown[]
    return isHue(context) && isHue(week) ? made(`custom ${context} ${week}`, () => custom(own, context, week)) : own
  }

  return own
}
const isWindow = (found: unknown): found is UsageWindow => typeof found === 'object' && found !== null
function tidyData(data: Data | undefined): Data {
  if (typeof data !== 'object' || data === null) return { parts: [], agents: [], workflows: 0, history: [], windows: [] }
  const windows: unknown = data.windows
  const kept = Array.isArray(windows) ? windows.filter(isWindow) : []
  if (Array.isArray(windows) && kept.length === windows.length) return data

  return { ...data, windows: kept }
}

/**
 * The whole drawing of an idea: one SVG string holding both modes of the app (the one matching the app's mode shows),
 * each in the pair the picks name (its own when they name none), and no other, with the labels where
 * `picks.place` says and as many copies as `picks.copies` keeps. Pure: the same data and picks give the same string.
 * Total: a key that names no idea answers an empty string; absent picks draw at the idea's own place with its own
 * count, absent data as nothing told, and absent windows as no window told; it never throws.
 */
export function drawIdea(idea: Idea, data: Data, picks: Picks): string {
  if (!isIdea(idea)) return ''
  const scene = SCENES[idea]
  const pair = pairOf(scene, picks)

  return both(placed(scene), tidyData(data), { palette: pair.dark, knobs: knobsFrom(picks) }, pair)
}

/** One mode of an idea alone, as `drawIdea` draws that mode inside its drawing: for a picture of dark or light apart. */
export function drawIdeaMode(idea: Idea, data: Data, picks: Picks, mode: 'dark' | 'light'): string {
  if (!isIdea(idea)) return ''
  const scene = SCENES[idea]
  const pair = pairOf(scene, picks)

  return placed(scene)(tidyData(data), { palette: pair[mode === 'light' ? 'light' : 'dark'], knobs: knobsFrom(picks) })
}
