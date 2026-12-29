// The legend's rows and the menus' options: every mark a row can carry, the figures, the bars, the
// hologram, the names of the palettes, the backdrop's menus with the words its options take, and
// the look fold's words.
import { CASES } from './scenarios'
import { EXTRA_REASONS, EXTRAS, LABEL_PICKS, PALETTE_NAMES } from './palette'
import type { Extra, ExtraReason, HueKey, LabelPick } from './palette'
import { COPIES, IDEAS, isCopies } from './look'
import type { Idea, Told } from './look'
import { KEEP, kept } from './view'
import type { Copies } from './look/kit'
import { LAYER_PICKS, LIVES, WAITS } from './shade'
import type { LayerPick } from './shade'

// Every mark a row can carry: its state first, then what its name can start with. The states
// are listed by the legend's rows, and the three ends said in one word share a row. That holds
// the legend to nine rows: standing alone, with the first row of a demo's banner, the bars and
// the foot, it takes the twelve a box above the prompt has in a terminal of 44 rows.
const LEGEND_MARKS: [string, string][][] = [
  [['running', 'running']],
  [['quiet', 'quiet: running, silent for a while']],
  [['done', 'done'], ['failed', 'failed'], ['stopped', 'stopped']],
  [['ended', 'ended, outcome unknown']],
]
const LEGEND_SIGNS = ['⟁ a workflow', '└ started by the agent it sits under']
// The figures a row carries with no word beside them: a workflow's count, then tokens and time.
const LEGEND_FIGURES = ['2/4 ✕1  2 of 4 ended, 1 failed', '140k 7m  tokens, time']
// What the picture means. Where the pane opens on bars, the legend says nothing of a hologram: what a
// bar's height is, then a key of the colors a bar takes, each word after a sample in its color (`model`
// after two, in two models' colors). The key is two pieces, each kept whole where a narrow pane wraps
// them: `▁▄█ tokens ▄▄ model` and `▄ quiet ▄ failed ▄ ended`.
const LEGEND_BARS = '▁▄█ tokens'
const LEGEND_KEY: ['model' | 'quiet' | 'failed' | 'ended', string][][] = [[['model', 'model']], [['quiet', 'quiet'], ['failed', 'failed'], ['ended', 'ended']]]
// The line of bars' `max`, said as the figures are, only while the line draws it, by what the bars
// count. It shares the key's row where it fits, as it does in 78 columns: the legend keeps its nine rows.
const LEGEND_TOP = {
  all: 'max 140k  tallest bar\'s tokens',
  fresh: 'max 140k  tallest bar, no cache reads',
} as const
// The hologram's lines, each said only where the picture draws what it tells: the floor's motion
// where the floor moves (Desktop, with the `floor motion` row on), the dashed lines while the picture
// draws one, said by what a pillar counts.
const LEGEND_HOLOGRAM = {
  lead: [
    'Height is tokens, color is model, red is a failure, and hollow is finished.',
    'In the hologram: further back means spawned by the agent in front, and arcs join them.',
    'A bracket on the floor is a workflow. Chips along the bottom are background tasks.',
  ],
  motion: 'The floor flows and rings spread while an agent is at work. Still means none is.',
  scale: 'Dashed lines: a front-row pillar that reaches one has used that many tokens.',
  scaleFresh: 'Dashed lines: a front-row pillar that reaches one has used that many tokens, cache reads left out.',
  last: 'Failed and quiet agents are named where there is room. +N stands for what is left out.',
} as const

// The hologram's lines in the legend, for a picture whose floor moves or not, with dashed lines
// drawn or not, its pillars counting all tokens or without cache reads.
function hologramLegend(at: { moves: boolean; levels: boolean; count: 'all' | 'fresh' }): string[] {
  const levels = at.count === 'fresh' ? LEGEND_HOLOGRAM.scaleFresh : LEGEND_HOLOGRAM.scale
  return [...LEGEND_HOLOGRAM.lead, ...(at.moves ? [LEGEND_HOLOGRAM.motion] : []), ...(at.levels ? [levels] : []), LEGEND_HOLOGRAM.last]
}

// The demo's menu: off, then each case under the words that say what it shows.
const DEMO_OPTIONS: { value: string; label?: string }[] = [{ value: 'off' }, ...CASES.map(s => ({ value: s.id, label: s.menu ?? s.id }))]
const STATE_OPTIONS = ['all', 'live', 'failed', 'finished'].map(value => ({ value }))
const SORT_OPTIONS = ['started', 'tokens', 'duration', 'name'].map(value => ({ value }))
// The pane's colors: grid is skyggn's own, then the other six, then picked hues.
const PALETTE_OPTIONS = [...PALETTE_NAMES.map(value => (value === 'grid' ? { value, label: 'grid (its own)' } : { value })), { value: 'custom' }]
// The prompt's colors: the pane's as they stand, a palette, or picked hues.
const BAND_COLORS_OPTIONS = [{ value: 'pane', label: 'as pane' }, ...PALETTE_NAMES.map(value => ({ value })), { value: 'custom' }]
// The width of a switch's or a row of dots' name in the look fold, so `on · off` and the dots stand in
// one column: the longest names, `prompt picture`, `workflow color` and `tokens counted`, and one cell more.
const LOOK_NAME = 15

// The look fold's words, each said once: the heads of its three groups, each row's name, the notes
// beside how much the backdrop's layer moves and whether it keeps moving, the line in place of those
// rows while the figures come to the pointer (`pointerNote`, and `pointerMovesNote` while the idea's
// second layer there plays), the line in place of the labels' rows while a picked layer brings the
// figures itself (`figuresNote`), what brings them there (`dwellNote`), the open button, the
// prompt's colors, the pane's picture rows (each note as the surface draws: the picture, or the bar
// line), the default rows and the press that turns skyggn off in this thread, and its last line. The
// backdrop's layer has the words of each pick and its note in `LAYER_WORDS`, the rows of hue dots
// have theirs in `HUE_WORDS`, the extra labels' words theirs in `EXTRA_WORDS` and their note's in
// `EXTRA_REASON_WORDS` and `EXTRA_QUIET_WORDS`.
const LOOK_WORDS = {
  backdropGroup: 'the backdrop',
  promptGroup: 'above the prompt',
  paneGroup: 'the pane',
  backdrop: 'backdrop',
  colors: 'backdrop colors',
  layer: 'layer',
  life: 'movement',
  lifeNote: 'at 0 it still answers the pointer and shows a wait',
  idle: 'keep moving',
  idleNote: 'between turns too; the graphics card then goes on working',
  labels: 'labels',
  dwell: 'figures come',
  dwellNote: 'once the pointer rests beside the words',
  pointerNote: 'with labels at the pointer the picture stands still; your other picks are kept',
  pointerMovesNote: 'with labels at the pointer movement and keep moving have no say; your picks are kept',
  figuresNote: 'labels and extra labels have no say with this layer; your picks, text copies too, are kept',
  extras: 'extra labels',
  copies: 'text copies',
  openButton: 'open button',
  openButtonNote: 'while nothing is at work, here and in new threads',
  band: 'prompt picture',
  pane: 'pane picture',
  palette: 'pane colors',
  scale: 'token scale',
  scaleNote: 'dashed lines with round figures',
  scaleBarsNote: 'the tallest bar\'s figure at the line\'s end',
  count: 'tokens counted',
  countAll: 'all',
  countFresh: 'without cache reads',
  countNote: 'the pillars\' heights and dashed lines; the rows and header count all',
  countBarsNote: 'the bars and their figure; the rows still count all',
  motion: 'floor motion',
  motionNote: 'the floor flows and rings spread while an agent works, unless the system asks for less motion',
  bandColors: 'prompt colors',
  fromPane: 'from the pane',
  makeDefault: 'make default',
  makeDefaultNote: 'the rows above, for new threads',
  forgetDefault: 'forget default',
  forgetDefaultNote: 'new threads then start from /config',
  turnOffHere: 'turn off here',
  turnOffHereNote: '/skyggn on brings skyggn back; this hides it in this thread',
  noBackdrop: 'this version draws no backdrop',
  phone: 'the backdrop is drawn in the Desktop app',
  terminal: 'pictures are drawn outside a terminal',
  last: 'more settings are in /config',
} as const

// Each pick of the backdrop's layer: what the menu calls it, and the dim note beside the menu while it
// stands, which says what the name leaves out. `off` has none.
const LAYER_WORDS: Record<LayerPick, { name: string; note: string }> = {
  own: { name: 'its own', note: 'moves while Claude works and near the pointer' },
  snowfall: { name: 'snowfall', note: 'falls while Claude works, and hangs still while it waits for your answer' },
  ring: { name: 'a ring at a press', note: 'the picture stands still but for that' },
  breath: { name: 'a breath while Claude works', note: 'with a still light by the prompt box while it waits for your answer' },
  gather: { name: 'snow that gathers', note: 'stones and tracks come with the hours and turns' },
  off: { name: 'off', note: '' },
}

// The backdrop's menus: off then each idea; what plays over it, every pick there is, of which the fold
// offers those that go with the idea drawn (`layerPicksOver`); how much the layer moves; where its labels
// stand, said in words; how long a hand rests before they come to it; how many copies. The
// `backdropLabels` option takes the same words as the menu shows, and `backdropLayer` the picks as they
// are kept, with `its own` for `own`.
const LABEL_WORDS: Record<LabelPick, string> = { own: 'in the picture', foot: 'by the prompt', top: 'at the top', split: 'top and prompt', pointer: 'at the pointer' }
const IDEA_OPTIONS = [{ value: 'off' }, ...IDEAS.map((value: Idea) => ({ value }))]
const LAYER_OPTIONS = LAYER_PICKS.map(value => (LAYER_WORDS[value].name === value ? { value } : { value, label: LAYER_WORDS[value].name }))
const LIFE_OPTIONS = LIVES.map(value => ({ value: String(value) }))
const LABEL_OPTIONS = LABEL_PICKS.map(value => ({ value, label: LABEL_WORDS[value] }))
const DWELL_OPTIONS = Object.keys(WAITS).map(value => ({ value }))
const COPIES_OPTIONS = COPIES.map(value => ({ value: String(value) }))
// Each row of hue dots: its name, and a dim note of what it colors where the name alone does not say.
const HUE_WORDS: Record<HueKey, { name: string; note: string }> = {
  context: { name: 'context color', note: '' },
  week: { name: 'week color', note: '' },
  bandAccent: { name: 'accent color', note: '◈, skyggn, the picture\'s frame' },
  bandWorkflow: { name: 'workflow color', note: 'workflows' },
  paneAccent: { name: 'accent color', note: '◈, the picture\'s frame, the context bar' },
  paneUsage: { name: 'usage color', note: 'the 5h, week and spend bars' },
  paneWorkflow: { name: 'workflow color', note: 'workflows' },
}

// Each extra label as the look fold offers it: by its name, but the five-hour window, said `5h`.
const EXTRA_WORDS = Object.fromEntries(EXTRAS.map(word => [word, word === 'five' ? '5h' : word])) as Record<Extra, string>
// Each extra label as its row draws it: its box, ticked or not, then its word, the two never parted (a
// no-break space). The ticked box carries U+FE0E, the text form, so no font draws it as a color emoji;
// the empty box has no emoji form and carries none.
const extraDrawn = (word: Extra, isTicked: boolean) => `${isTicked ? '☑\ufe0e' : '☐'}\u00a0${EXTRA_WORDS[word]}`

// The dim note under the extra labels: each word the row lists that is not drawn where the labels
// stand, named in the one sentence of its reason (`extrasOffered`), a word alone or several, each
// sentence in the order of `EXTRA_REASONS` and joined by `; `. While a demo is on show or usage is
// off (`quiet`), every word is under that one reason, and the note is that cause's sentence alone.
// Empty while every word draws there.
const EXTRA_REASON_WORDS: Record<Exclude<ExtraReason, 'quiet'>, { one: string; many: string }> = {
  five: { one: 'needs a five-hour window, and this session reports none', many: 'need a five-hour window, and this session reports none' },
  buffer: { one: 'needs the autocompact buffer, and this session reports none', many: 'need the autocompact buffer, and this session reports none' },
  parts: { one: 'needs the context\'s parts, and this session reports none', many: 'need the context\'s parts, and this session reports none' },
  context: { one: 'needs the context window, and this session reports none', many: 'need the context window, and this session reports none' },
  reset: { one: 'needs the week\'s next reset time, and this session reports none', many: 'need the week\'s next reset time, and this session reports none' },
  beside: { one: 'sits beside 5h in this picture, and 5h is not ticked', many: 'sit beside 5h in this picture, and 5h is not ticked' },
  top: { one: 'shows with labels at the top', many: 'show with labels at the top' },
  week: { one: 'sits under the week in this picture, and this session reports no week', many: 'sit under the week in this picture, and this session reports no week' },
}
const EXTRA_QUIET_WORDS: Record<NonNullable<Told['quiet']>, string> = {
  demo: 'While the demo shows, the backdrop writes no labels; your ticks are kept.',
  usage: 'With Context and usage off, the backdrop writes no labels; your ticks are kept.',
}
function extrasNote(apart: Record<ExtraReason, readonly Extra[]>, quiet?: Told['quiet']): string {
  if (quiet !== undefined) return EXTRA_QUIET_WORDS[quiet]
  const listed = (words: readonly Extra[]) => {
    const said = words.map(word => EXTRA_WORDS[word])
    return said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}` : (said[0] ?? '')
  }
  return EXTRA_REASONS.filter((reason): reason is Exclude<ExtraReason, 'quiet'> => reason !== 'quiet' && apart[reason].length > 0)
    .map(reason => `${listed(apart[reason])} ${apart[reason].length > 1 ? EXTRA_REASON_WORDS[reason].many : EXTRA_REASON_WORDS[reason].one}`)
    .join('; ')
}

// The backdrop's colors: its own, the colors the pane is drawn in, a palette by its name, or picked hues.
const COLORS_OPTIONS = [{ value: 'own', label: 'its own' }, { value: 'palette', label: 'as pane' }, ...PALETTE_NAMES.map(value => ({ value })), { value: 'custom' }]

// The `backdropLabels` option's words as a pick of the labels: `own` for any word the menu does not show.
function placeOfWord(word: unknown): LabelPick {
  return LABEL_PICKS.find(place => LABEL_WORDS[place] === word) ?? 'own'
}

// The `backdropCopies` option as a count: `auto` for anything the menu does not offer.
function copiesOfWord(word: unknown): Copies {
  const value = word === 'auto' ? 'auto' : typeof word === 'string' || typeof word === 'number' ? Number(word) : NaN
  return isCopies(value) ? value : 'auto'
}

// The one reply of every command to a word it does not take: the word typed, cleaned and cut as the mod's
// other typed text is (`kept`: one printable line of at most KEEP.line characters), the words it takes,
// and where the commands are listed. Nothing else is done.
function noSuchWord(command: string, word: string, words: string): string {
  return `No /${command} ${kept(word, KEEP.line)}. Try: ${words}. /skyggn help lists the commands.`
}

export { BAND_COLORS_OPTIONS, COLORS_OPTIONS, COPIES_OPTIONS, copiesOfWord, DEMO_OPTIONS, DWELL_OPTIONS, EXTRA_WORDS, extraDrawn, extrasNote, hologramLegend, HUE_WORDS, IDEA_OPTIONS, LABEL_OPTIONS, LAYER_OPTIONS, LAYER_WORDS, LEGEND_BARS, LEGEND_FIGURES, LEGEND_HOLOGRAM, LEGEND_KEY, LEGEND_MARKS, LEGEND_SIGNS, LEGEND_TOP, LIFE_OPTIONS, LOOK_NAME, LOOK_WORDS, noSuchWord, PALETTE_OPTIONS, placeOfWord, SORT_OPTIONS, STATE_OPTIONS }
