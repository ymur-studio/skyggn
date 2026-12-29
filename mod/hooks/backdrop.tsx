// The backdrop: the idea a thread picked in the look fold (else the option's), drawn behind the
// conversation on Desktop from the thread's picks, the figures the foot shows, and those its extra
// labels write beyond them. Its theme is set on
// a press of an idea, set again on a press that changes its colors, once at a session's start, after a reset of
// the state where one of skyggn's stood or is owed, and wherever skyggn is turned on again (/skyggn on or alone, the pane's turn on, a demo or the tour started
// while off) where off took it or a start kept off put none back; cleared only on a press of off,
// wherever skyggn is turned off (/skyggn off, the look fold's turn off here), or after a reset whose picks
// are kept off or draw no idea (`pickedUp` in acts.ts), while an idea of skyggn's
// stands (a pick's set in flight then is cleared when it answers). Once the engine asks for another
// plugin's Backdrop, no idea of skyggn's stands until one is picked again, and on puts none over that
// plugin's.
import { atom, read } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { UsageExtra, UsageShown } from '../types'
import { NO_EXTRA, NO_PULSE, NO_SHOWN, NOTHING_GATHERED } from './defaults'
import { counted, larger, packedOf } from './gathered'
import { limits } from './options'
import { inTime } from './picks'
import { demoOn, drawnLook, isOff, viewClock } from './state'
import { resetsWord } from './usage'
import { detailsAt, drawIdea, isIdea } from './look'
import type { Idea, Pair, Picks } from './look'
import type { Data } from './look/kit'
import { figuresCome, placeAt } from './palette'
import type { InForce } from './palette'
import { bringsFigures, layerFor, pictureUnder, pointerLayer, SHADES, valuesOf, WAITS } from './shade'
import type { Shade, ShadeName } from './shade'

const usageShown = atom({ plugin: 'skyggn', key: 'usageShown' } as const, NO_SHOWN, { shape: 'usage-shown-1' })
const usageExtra = atom({ plugin: 'skyggn', key: 'usageExtra' } as const, NO_EXTRA, { shape: 'usage-extra-1' })
const pulse = atom({ plugin: 'skyggn', key: 'pulse' } as const, NO_PULSE)
const gathered = atom({ plugin: 'skyggn', key: 'gathered' } as const, NOTHING_GATHERED)

// The plugin a Backdrop names when it is skyggn's own.
const OURS = 'skyggn'

// ---------- the theme, and what the fold's menu shows ----------

// The engine's theme as this file calls it: the scene alone, set or cleared. 2.1.330 and later have it; on 2.1.318
// the noun is missing, so a call throws a TypeError, which is caught.
type Theme = {
  set: (attributes: { backdrop: { scene: string } }) => Promise<unknown>
  clear: () => Promise<unknown>
}
type Themed = EngineInterface & { theme?: Theme }

// Whether a set found the engine's theme missing, in this load: the fold then says so in place of its menu.
let hasNoTheme = false
// Whether an idea of skyggn's stands: true once a pick's set resolved in this load; false from the moment a
// clear is sent, and once the engine asks for another plugin's Backdrop (that plugin's theme then stands).
let isOursDrawn = false
// Whether this thread is off, in the module's memory, for a pick's set in flight to read when it answers: an
// atom read again inside the start's hook may not see an off a command wrote meanwhile.
let isHidden = false
function markHidden(hidden: boolean): void {
  isHidden = hidden
}
// Whether the next turn on owes the thread its idea: a clear was sent while it was off, or a start kept off
// put nothing back. Nothing is owed once the idea is set again, or once the engine asks for another plugin's
// Backdrop, so on and a reset set nothing over that plugin's theme.
let isOwed = false
// How many sets of a pick or of the put-back are in flight: a set again waits for none, since the pick's own
// write draws the palette picked meanwhile.
let picking = 0

function canBackdrop(): boolean {
  return !hasNoTheme
}

// What the fold's menu shows: the idea picked while one of skyggn's stands, else off.
function ideaShown(picked: Idea | 'off'): Idea | 'off' {
  return isOursDrawn ? picked : 'off'
}

// An idea's theme set. Any answer the engine resolves with counts as drawn, one that says no app is
// attached among them: it stands, and is drawn when one attaches. A throw is a refusal. A set again
// (`again`) changes no flag: an off or another plugin's theme while it was in flight still holds.
async function pickIdea($: Themed, idea: Idea, again = false): Promise<boolean> {
  if (!again) picking += 1
  try {
    await $.theme!.set({ backdrop: { scene: idea } })
    if (!again) {
      isOursDrawn = true
      // Set, so nothing is owed any more; a refused set leaves what was owed.
      isOwed = false
      // An off typed while this set was in flight found no idea standing to clear: it is cleared now.
      if (isHidden) await turnOff($)
    }
    return true
  } catch (error) {
    if (error instanceof TypeError) hasNoTheme = true
    return false
  } finally {
    if (!again) picking -= 1
  }
}

// The theme cleared, only while an idea of skyggn's stands: not after the engine asked for another plugin's
// Backdrop (tests backdrop-set). The menu says off from the moment the clear is sent, whatever the engine answers.
// One sent while the thread is off is owed back at on. Its answer is waited for at most its bound (`inTime`), so
// no clear that never answers holds a turn, a reset or a press; it counts as cleared from the send. Says whether
// it sent the clear.
async function turnOff($: Themed): Promise<boolean> {
  if (!isOursDrawn) return false
  isOursDrawn = false
  isLayered = false
  if (isHidden) isOwed = true
  try {
    await inTime($, $.theme!.clear())
  } catch {
    // Off stands in the menu all the same.
  }
  return true
}

// The thread's kept idea, else the option's, set once, at a start and at a turn on that owes it; never a
// clear, and nothing when that is off or the thread is. Throws nothing.
// The set writes no atom, so a fold drawn before it answered is asked to draw again: its menu then shows what
// stands, or the line where the engine has no theme. A start that sets nothing asks nothing. The set is waited for
// at most its bound (`inTime`), so no set that never answers holds a start, a turn on or a reset; one that answers
// later still counts as drawn (`pickIdea`), and the fold is asked to draw again then.
async function restore($: EngineInterface): Promise<void> {
  // A thread kept off has nothing put back until on, which then owes it.
  if (await isOff($)) {
    isOwed = true
    return
  }
  const { backdrop } = await drawnLook($)
  if (!isIdea(backdrop)) return
  const setting = pickIdea($, backdrop).then(() => $.ui.invalidate('ui.render'))
  try {
    await inTime($, setting)
  } catch {
    // Its answer is read when it comes.
  }
}

// At whatever turns skyggn on (`turnSkyggn`): the put-back, only where it is owed. What is owed stays owed until a
// set of the idea answers (`pickIdea`), so one the engine refuses is put back at the next on.
async function putBack($: EngineInterface): Promise<void> {
  if (!isOwed) return
  await restore($)
}

// After a reset of the state under this load (`pickedUp`, acts.ts): the put-back, only where an idea of skyggn's
// stood before the reset (the module's memory, which the reset leaves) or one is owed, so nothing is set over
// another plugin's theme.
async function restoreAgain($: EngineInterface): Promise<void> {
  if (isOursDrawn || isOwed) await restore($)
}

// The pair the backdrop's idea is drawn in, by its colors: its own; as the pane, at the stronger of
// the idea's own and the pane's palette, or in the pane's accent and usage hues while the pane is
// custom; a palette by name, at the stronger of the two; or its own two picked hues.
function pairFor(drawn: InForce): Pair {
  if (drawn.colors === 'own') return 'own'
  if (drawn.colors === 'custom') return { custom: [drawn.context, drawn.week] }
  const palette = drawn.colors === 'palette' ? drawn.palette : drawn.colors
  return palette === 'custom' ? { custom: [drawn.paneAccent, drawn.paneUsage] } : { stronger: palette }
}

// The picked hues the backdrop's pair is drawn in: its own two at custom; the pane's accent and usage
// while it is as the pane and the pane is custom; else none.
function hueKeysOf(drawn: InForce): string[] {
  if (drawn.colors === 'custom') return ['context', 'week']
  return drawn.colors === 'palette' && drawn.palette === 'custom' ? ['paneAccent', 'paneUsage'] : []
}

// The theme set again for a press that changes the colors an idea is drawn in (a press of colors; of
// the pane's colors while colors is as pane; of a dot that moved a hue the pair is drawn in, `moved`
// naming the hues it moved), only while an idea of skyggn's stands and no pick's set is in flight, so
// nothing is set where none was and an older idea never lands over a newer one; the check is made in
// the tick that sends the set (script spec presses). A refusal changes no flag: the pick's write has
// already drawn the fold again.
async function setAgain($: Themed, press: 'colors' | 'palette' | 'hue', moved: readonly string[] = []): Promise<void> {
  const drawn = await drawnLook($)
  const { backdrop, colors } = drawn
  if (!isOursDrawn || picking > 0 || !isIdea(backdrop) || (press === 'palette' && colors !== 'palette')) return
  if (press === 'hue' && !moved.some(key => hueKeysOf(drawn).includes(key))) return
  await pickIdea($, backdrop, true)
}

// ---------- the figures drawn ----------

// A figure as the foot writes it, as a percent from 0 to 100: `<1%` a half, a whole percent of one
// to four digits as it stands (a spend past its limit held at 100), and nothing for anything else.
function figureOf(word: unknown): number | undefined {
  if (word === '<1%') return 0.5
  if (typeof word !== 'string') return undefined
  const whole = /^(\d{1,4})%$/.exec(word)
  return whole ? Math.min(100, Number(whole[1])) : undefined
}

// What the backdrop draws of the figures the foot shows, and no more: the context's percent when
// told, and each usage window with a figure, its kind and its reset as a word. Always a list of
// windows; nothing of the agents or the history. With `extra`, what the extra labels write beyond
// the foot: the window's size, its largest parts and where it compacts, each only when it is a
// figure; without it, no parts and nothing more. Pure, so a test can ask it.
export function dataOfShown(shown: UsageShown, at: number, extra?: UsageExtra): Data {
  const context = shown.context ? figureOf(shown.context.percent) : undefined
  const windows = (Array.isArray(shown.windows) ? shown.windows : []).flatMap(w => {
    const used = figureOf(w.percent)
    const word = resetsWord(w.resetsAt, at)
    return used === undefined ? [] : [{ kind: w.kind, used, ...(word ? { resetsWord: `resets ${word}` } : {}) }]
  })
  const isFigure = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
  const parts = (Array.isArray(extra?.parts) ? extra.parts : []).filter((part): part is [string, number] => Array.isArray(part) && typeof part[0] === 'string' && isFigure(part[1]))
  return {
    ...(context !== undefined ? { context } : {}),
    ...(isFigure(extra?.window) && extra.window > 0 ? { window: extra.window } : {}),
    parts,
    ...(isFigure(extra?.buffer) ? { buffer: extra.buffer } : {}),
    windows,
    agents: [],
    workflows: 0,
    history: [],
  }
}

// The extra labels that write a figure beyond the foot's: the context's tokens, its parts, where it
// compacts. The backdrop reads those figures only while one of them is ticked and the idea writes it
// where its labels stand, so a change of them draws it again only then.
const CONTEXT_EXTRAS = ['tokens', 'breakdown', 'compact']
function needsExtra(idea: Idea, { place, details = [] }: Picks): boolean {
  const carried = detailsAt(idea, place)
  return CONTEXT_EXTRAS.some(word => details.some(each => each === word) && carried.some(name => name === word))
}

// The scene a Backdrop is drawn for: `scene` on 2.1.330, `id` on 2.1.318.
function sceneOf(props: object): string {
  const said = 'scene' in props ? props.scene : 'id' in props ? props.id : undefined
  return typeof said === 'string' ? said : ''
}

// ---------- whether a layer is drawn ----------

// Whether the last Backdrop the engine asked for was an idea of skyggn's with a layer over it, in this load. A cleared
// theme (`turnOff`) and another plugin's Backdrop end it with no drawing of ours to say so.
let isLayered = false

// Whether a layer is drawn now: the poller writes how much is at work only while one is. It follows the drawings and not
// the theme's answers (`isOursDrawn`): an idea drawn after a refused set is told its work too, so its layer comes to rest.
function isLayerDrawn(): boolean {
  return isLayered
}

// ---------- the Backdrop hook ----------

// The engine's element that plays a shader over its child, as this file draws it. The types of Claude Code 2.1.318 do
// not name it, and there it is missing.
type Shaded = (props: { module: string; values: Record<string, number>; children: JSX.Element }) => JSX.Element

// A drawing at rest under its layer. One written-out element a layer: the engine finds a shader by reading its path in
// the source, so no path is put together while this runs.
function underLayer(Shader: Shaded, layer: ShadeName, values: Record<string, number>, still: JSX.Element): JSX.Element {
  switch (layer) {
    case 'rivers':
      return <Shader module="./shade/rivers.ts" values={values}>{still}</Shader>
    case 'aurora':
      return <Shader module="./shade/aurora.ts" values={values}>{still}</Shader>
    case 'plumb':
      return <Shader module="./shade/plumb.ts" values={values}>{still}</Shader>
    case 'eitr':
      return <Shader module="./shade/eitr.ts" values={values}>{still}</Shader>
    case 'frost':
      return <Shader module="./shade/frost.ts" values={values}>{still}</Shader>
    case 'fimbul':
      return <Shader module="./shade/fimbul.ts" values={values}>{still}</Shader>
    case 'blek':
      return <Shader module="./shade/blek.ts" values={values}>{still}</Shader>
    case 'figures':
      return <Shader module="./shade/figures.ts" values={values}>{still}</Shader>
    case 'thaw':
      return <Shader module="./shade/thaw.ts" values={values}>{still}</Shader>
    case 'snowfall':
      return <Shader module="./shade/snowfall.ts" values={values}>{still}</Shader>
    case 'ring':
      return <Shader module="./shade/ring.ts" values={values}>{still}</Shader>
    case 'breath':
      return <Shader module="./shade/breath.ts" values={values}>{still}</Shader>
    case 'gather':
      return <Shader module="./shade/gather.ts" values={values}>{still}</Shader>
  }
}

// Whether a layer is told what has gathered in the thread.
const isToldGathered = (layer: ShadeName): boolean => {
  const shade: Shade = SHADES[layer]
  return shade.told?.some(each => each === 'gathered') ?? false
}

// skyggn's own Backdrop on Desktop, drawn only for the idea the thread draws now, in its labels' place
// and copies, and in the pair its colors name (`pairFor`); any other is passed on. It draws
// whatever the thread's picks name: the engine asks for a Backdrop only while a theme stands, so one
// asked for another plugin means that plugin's theme stands now, and skyggn's idea no longer does nor is owed.
// A demo on show, or usage off, draws the quiet ground. The extra labels' figures are read only
// while a label drawn needs one (`needsExtra`).
// An idea that has a layer is drawn at rest under one (`underLayer`): its own, or the one the thread picks by name where
// that may play over the idea (`layerFor`). With the thread's layer off, or an engine that has no Shader, the drawing
// stands alone, with its own motion. While the labels are picked at the pointer, over an idea
// the figures may play over (`figuresCome`), a layer that brings them plays instead (`pointerLayer`): the idea's own second
// layer there where it has one and the thread's layer is not off, else the figures alone, also with it off. A layer
// picked by its name may bring them too, whatever the labels' pick (`gather`). The drawing under each of these
// (`bringsFigures`) is asked for at the idea's own place, with no labels and no extra label, and with the copies picked,
// which a window too narrow for the figures shows. Which picture lies under a layer goes by the layer that plays
// (`pictureUnder`), never by the pick, so with no Shader, and over an idea the figures may not play over, the labels stand
// at the idea's own place. The drawing and the layer's numbers come from one data and one set of picks. What is at work
// and a question open (`pulse`) reach the layer's numbers alone, so a change of them keeps the drawing as it is; over the
// quiet ground the layer is told neither, nor to keep moving. So with what has gathered in the thread, which is read only
// for a layer that is told it: the larger, part by part, of what is kept and what this load has counted, since a /clear
// empties the one and a reload the other.
function backdropHooks(on: Parameters<Register>[0]): void {
  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.props.plugin !== OURS) {
      isOursDrawn = false
      isOwed = false
      isLayered = false
    }
    if (e.surface !== 'desktop' || e.props.plugin !== OURS) return next(e)
    // Off in this thread: skyggn's scene is passed on, as another plugin's is.
    if (await isOff($)) return next(e)
    const scene = sceneOf(e.props)
    const picks = await drawnLook($)
    if (!isIdea(scene) || picks.backdrop !== scene) return next(e)
    const isDemo = await demoOn($)
    const { shownAt } = await viewClock($)
    const els = $.ui.resolve(e)
    const { Svg } = els
    const { Shader } = els as { Shader?: Shaded }
    const isAtPointer = Shader !== undefined && figuresCome(scene, picks.labels)
    const layer = !Shader ? undefined : isAtPointer ? pointerLayer(scene, picks.layer) : layerFor(scene, picks.layer)
    const isBare = layer !== undefined && bringsFigures(layer)
    const asked: Picks = {
      place: isBare ? 'own' : placeAt(picks.labels),
      copies: picks.copies,
      details: isBare ? [] : picks.extras,
      pair: pairFor(picks),
    }
    const shown = limits.usage && !isDemo ? await read($, usageShown) : NO_SHOWN
    const extra = limits.usage && !isDemo && needsExtra(scene, asked) ? await read($, usageExtra) : NO_EXTRA
    const data = dataOfShown(shown, shownAt, extra)
    const alt = 'How full this session\'s context is, and how much of the week is used'
    isLayered = layer !== undefined
    if (!Shader || layer === undefined) return <Svg source={drawIdea(scene, data, asked)} alt={alt} />
    const { busy, isAsking } = await read($, pulse)
    const isQuiet = isDemo || !limits.usage
    const count = !isQuiet && isToldGathered(layer) ? packedOf(larger(await read($, gathered), counted())) : 0
    const live = isQuiet ? { busy: 0, isAsking: false, isMoving: false } : { busy, isAsking, isMoving: picks.idle }
    const values = valuesOf(layer, data, asked, { ...live, life: picks.life, wait: WAITS[picks.dwell], gathered: count }, scene)
    return underLayer(Shader, layer, values, <Svg source={pictureUnder(layer, scene, data, asked)} alt={alt} />)
  })
}

export { backdropHooks, canBackdrop, ideaShown, isLayerDrawn, markHidden, pickIdea, putBack, restore, restoreAgain, setAgain, turnOff }
