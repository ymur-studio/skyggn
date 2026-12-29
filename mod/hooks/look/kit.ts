// What every backdrop scene shares: the data a scene is handed, its options, the two knobs a person turns and the
// values the other knobs keep, the colors, the form a scene file takes, and the cases every scene is drawn in. A scene
// is a pure function of its data and options that answers one SVG string: no clock, no state, nothing asked of the engine.

/** One thing that fills the context window: its short name and its share of the window in percent. */
export type Part = [name: string, percent: number]

/** One usage window of the account, as the engine tells it. Any may be absent, and one can appear or leave. */
export type UsageWindow = {
  /** `five_hour`, `seven_day`, a gateway's `spend_limit`, or a kind not yet known. */
  kind: string
  /** Percent used, 0 to 100; a spend limit can pass 100. */
  used: number
  /** Minutes until it resets, when told. */
  resetsIn?: number
  /**
   * When it resets, as a fixed word handed in (`resets Thu`, `resets 14:30`), written as it stands. A scene never works
   * it out from `resetsIn` and never counts down; with no word, no reset is written.
   */
  resetsWord?: string
}


export type AgentState = 'running' | 'quiet' | 'failed' | 'done' | 'ended'
export type Agent = { state: AgentState; family: 'opus' | 'sonnet' | 'haiku' | 'fable' | 'other' }

export type Data = {
  /** Percent of the context window in use; absent before the session's first reply. */
  context?: number
  /** The window's size in tokens. */
  window?: number
  /** What fills the window, largest growing part last; may be empty. */
  parts: Part[]
  /** Percent kept free at the top: the conversation compacts when use reaches 100 less this. */
  buffer?: number
  /** The usage windows told, in the engine's order: none (an API key), one, two or three. */
  windows: UsageWindow[]
  /** The session's agents, oldest first; there can be many. */
  agents: Agent[]
  /** Workflows running now. */
  workflows: number
  /** Context percent after each of the last turns, oldest first, 40 at most; empty in a new session. */
  history: number[]
}

export type Palette = {
  ground: string
  /** The ground's lighter end, for a soft gradient. */
  deep: string
  ink: string
  /** The context window and what is well. */
  cool: string
  /** The usage windows. */
  warm: string
  /** A limit is coming: what a thing turns on its way to alarm. In most palettes the warm color itself. */
  near: string
  /** A limit is near, or something failed. */
  alarm: string
  states: Record<AgentState, string>
  families: Record<Agent['family'], string>
  parts: Record<string, string>
  /** A workflow running. */
  workflow: string
}

/** A palette for each mode of the app: a scene is drawn in both, and the app shows the one that matches it. */
export type PalettePair = { dark: Palette; light: Palette }

/** Where the figures stand: the idea's own placing, by the prompt, at the top, or the context at the top and the week by the prompt. */
export type Place = 'own' | 'foot' | 'top' | 'split'
/** How many copies of each figure: the idea's own count (`auto`), or at most one, two or three. */
export type Copies = 'auto' | 1 | 2 | 3
/**
 * The knobs a person turns: where the labels stand, how many copies, and the details a label shows beyond the mark, the
 * figure and the word. Each absent is its default: `own`, `auto`, the reset alone. `withoutLabels` is no place: the
 * figures then come from a layer over the drawing, and ./place draws them only where that layer cannot bring them.
 */
export type Knobs = { place?: Place; copies?: Copies; details?: readonly Detail[]; withoutLabels?: boolean }

export type Options = {
  palette: Palette
  knobs?: Knobs
}

export type Scene = (data: Data, options: Options) => string

/**
 * What a figure's label may carry beyond the mark, the figure and the word: when the week turns (`reset`), what fills
 * the context by name and share (`breakdown`), the context in tokens (`tokens`), where the conversation compacts
 * (`compact`), and the five-hour window as a third small reading (`five`).
 */
export type Detail = 'reset' | 'breakdown' | 'tokens' | 'compact' | 'five'
/** The details, in the order a label shows them. */
export const DETAILS: readonly Detail[] = ['reset', 'breakdown', 'tokens', 'compact', 'five']

/**
 * The knobs a person does not turn, each held at the value every idea was drawn and checked at: the picture's
 * strength, the width of its strokes, the labels' size, and the spacing and strength of the copies. A scene reads
 * these where it read a knob.
 */
export const FIXED_KNOBS: { intensity: number; width: number; size: number; spacing: number; opacity: number } = {
  intensity: 1,
  width: 1,
  size: 1,
  spacing: 1,
  opacity: 1,
}

/**
 * The knobs as a drawing uses them, each unknown value read as its default, and whether the scene writes its own
 * labels: `words` at its own place, `off` at a shared one, where the shared layer of `./place` writes them instead.
 * The details are the ones named in the list handed in, in the order of `DETAILS`, a name the kit does not know left
 * out; with no list, the reset alone; an empty list, none. A drawing asked for without labels is at its own place, with
 * its labels off and no details, whatever place is named: so it yields to no label anywhere.
 */
export function knobsOf(options: Options): { place: Place; copies: Copies; labels: 'words' | 'off'; details: Detail[] } {
  const asked = options.knobs?.place
  const place = asked === 'foot' || asked === 'top' || asked === 'split' ? asked : 'own'
  const wanted = options.knobs?.copies
  const copies = wanted === 1 || wanted === 2 || wanted === 3 ? wanted : 'auto'
  if (options.knobs?.withoutLabels === true) return { place: 'own', copies, labels: 'off', details: [] }
  const listed: unknown = options.knobs?.details
  const details = Array.isArray(listed) ? DETAILS.filter(name => (listed as unknown[]).includes(name)) : DETAILS.filter(name => name === 'reset')

  return { place, copies, labels: place === 'own' ? 'words' : 'off', details }
}

/**
 * One part of a figure's mark, drawn in a square of 20 units centered on its origin (y downward) in the figure's one
 * color: path data alone (filled), or with `stroke` (stroked that many units wide, not filled), `hasHoles` (filled by
 * the even-odd rule) or `opacity` (0 to 1). Path data holds only commands and numbers; anything else falls back to the
 * plain mark.
 */
export type MarkPart = string | { d: string; stroke?: number; hasHoles?: boolean; opacity?: number }
/** A mark: one part, or parts laid one over the next. */
export type Mark = MarkPart | MarkPart[]
/** A scene's own marks for the shared labels; without one, the plain mark of `./place`. */
export type Marks = { context?: Mark; week?: Mark; five?: Mark }

/**
 * What a scene says of itself: its key, its name, its own palette pair, the details its own labels can carry, and of
 * those the ones they hang under the week, drawn only while a week is told (`underWeek`); and whether its own labels
 * write the five-hour window's reset beside its 5h as well as the week's beside the week (`fiveResets`). A scene that
 * writes no labels of its own names the shared place that serves as its own (`ownPlace`).
 */
export type SceneMeta<K extends string = string> = { key: K; name: string; palette: PalettePair; details?: readonly Detail[]; underWeek?: readonly Detail[]; fiveResets?: true; ownPlace?: Exclude<Place, 'own'> }

/**
 * What the shared places and the index take from a scene file: `meta`, its `marks` for the shared labels, and `draw`.
 * Each scene file also exports `levels`, the shares its two levels are drawn at.
 */
export type SceneModule<K extends string = string> = { meta: SceneMeta<K>; marks?: Marks; draw: Scene }


const STATES: Palette['states'] = { running: '#5ef2ff', quiet: '#ffd36e', failed: '#ff6b81', done: '#7dffb2', ended: '#9fb3c8' }
const FAMILIES: Palette['families'] = { opus: '#c792ff', sonnet: '#5ef2ff', haiku: '#7dffb2', fable: '#7b93ff', other: '#9fb3c8' }

/**
 * Each palette in both modes. `grid` is skyggn's own colors, the default. `paper` is ink on paper with no accent;
 * `warm`, `lit` and `hologram` keep one color for what runs now and nothing else, a second for what rests, and a
 * muted one for what can be skipped. `ember` and `mono` are a warm glow and plain grays. The pane, the band and the
 * hologram take each color from here by its role, and so does a backdrop idea drawn with colors at palette; at its
 * own, an idea draws in its own pair, `meta.palette` in its scene file.
 */
export const PALETTES: Record<string, PalettePair> = {
  grid: {
    dark: {
      ground: '#050b14', deep: '#0f3b4a', ink: '#bff9ff', cool: '#5ef2ff', warm: '#ffd36e', near: '#ffd36e', alarm: '#ff6b81', states: STATES, families: FAMILIES, workflow: '#c792ff',
      parts: { system: '#7b93ff', tools: '#4dd0e1', memory: '#c792ff', skills: '#7dffb2', mcp: '#9fb3c8', agents: '#9fa8da', messages: '#5ef2ff', context: '#5ef2ff' },
    },
    light: {
      ground: '#f2f6f8', deep: '#d6e8ee', ink: '#0b3a4a', cool: '#007d99', warm: '#a86400', near: '#a86400', alarm: '#c62842', workflow: '#7a3fc4',
      states: { running: '#007d99', quiet: '#a86400', failed: '#c62842', done: '#1b8f5a', ended: '#6b7c88' },
      families: { opus: '#7a3fc4', sonnet: '#007d99', haiku: '#1b8f5a', fable: '#3b55c9', other: '#6b7c88' },
      parts: { system: '#3b55c9', tools: '#0e8fa3', memory: '#7a3fc4', skills: '#1b8f5a', mcp: '#6b7c88', agents: '#6f79b8', messages: '#007d99', context: '#007d99' },
    },
  },
  // Paper and ink, no accent. A thing at work is ink, a usage window a lighter ink, a limit coming is told by weight,
  // and red arrives only at the limit, beside a failure.
  paper: {
    dark: {
      ground: '#121415', deep: '#1b1e20', ink: '#e6e9e6', cool: '#e6e9e6', warm: '#9ba39f', near: '#e6e9e6', alarm: '#e07a7a', workflow: '#9ba39f',
      states: { running: '#e6e9e6', quiet: '#9ba39f', failed: '#e07a7a', done: '#6c7572', ended: '#6c7572' },
      families: { opus: '#e6e9e6', sonnet: '#e6e9e6', haiku: '#e6e9e6', fable: '#e6e9e6', other: '#9ba39f' },
      parts: { system: '#6c7572', tools: '#9ba39f', memory: '#6c7572', skills: '#9ba39f', mcp: '#6c7572', agents: '#9ba39f', messages: '#e6e9e6', context: '#e6e9e6' },
    },
    light: {
      ground: '#f1f2ef', deep: '#e6e8e4', ink: '#15181a', cool: '#15181a', warm: '#58615e', near: '#15181a', alarm: '#a33a3a', workflow: '#58615e',
      states: { running: '#15181a', quiet: '#58615e', failed: '#a33a3a', done: '#7e8783', ended: '#7e8783' },
      families: { opus: '#15181a', sonnet: '#15181a', haiku: '#15181a', fable: '#15181a', other: '#58615e' },
      parts: { system: '#7e8783', tools: '#58615e', memory: '#7e8783', skills: '#58615e', mcp: '#7e8783', agents: '#58615e', messages: '#15181a', context: '#15181a' },
    },
  },
  // Paper's ink with an orange for what runs now, and for nothing else.
  warm: {
    dark: {
      ground: '#121316', deep: '#1d1e20', ink: '#ece8e0', cool: '#ece8e0', warm: '#9b968c', near: '#ece8e0', alarm: '#e07a7a', workflow: '#d98a3e',
      states: { running: '#d98a3e', quiet: '#9b968c', failed: '#e07a7a', done: '#7dbf93', ended: '#6e6c6b' },
      families: { opus: '#d98a3e', sonnet: '#d98a3e', haiku: '#d98a3e', fable: '#d98a3e', other: '#9b968c' },
      parts: { system: '#6e6c6b', tools: '#9b968c', memory: '#6e6c6b', skills: '#9b968c', mcp: '#6e6c6b', agents: '#9b968c', messages: '#ece8e0', context: '#ece8e0' },
    },
    light: {
      ground: '#f1f2ef', deep: '#e6e8e4', ink: '#15181a', cool: '#15181a', warm: '#58615e', near: '#15181a', alarm: '#a33a3a', workflow: '#a8571a',
      states: { running: '#a8571a', quiet: '#58615e', failed: '#a33a3a', done: '#3d7a52', ended: '#7e8783' },
      families: { opus: '#a8571a', sonnet: '#a8571a', haiku: '#a8571a', fable: '#a8571a', other: '#58615e' },
      parts: { system: '#7e8783', tools: '#58615e', memory: '#7e8783', skills: '#58615e', mcp: '#7e8783', agents: '#58615e', messages: '#15181a', context: '#15181a' },
    },
  },
  // The lit grid: the pen takes color and the ink stays white. What rests is cyan, what runs is orange. Its light
  // half is "sun and shade": running in the sun, resting in the shade.
  lit: {
    dark: {
      ground: '#0a0d12', deep: '#10151c', ink: '#e9eef2', cool: '#5fd0ee', warm: '#8f9ba7', near: '#e9eef2', alarm: '#ff7a85', workflow: '#ff9447',
      states: { running: '#ff9447', quiet: '#5fd0ee', failed: '#ff7a85', done: '#6fd6a0', ended: '#8f9ba7' },
      families: { opus: '#ff9447', sonnet: '#ff9447', haiku: '#ff9447', fable: '#ff9447', other: '#8f9ba7' },
      parts: { system: '#2c7f95', tools: '#8f9ba7', memory: '#2c7f95', skills: '#8f9ba7', mcp: '#2c7f95', agents: '#8f9ba7', messages: '#5fd0ee', context: '#5fd0ee' },
    },
    light: {
      ground: '#f4f1ea', deep: '#e9e4d8', ink: '#16181b', cool: '#1f6a94', warm: '#5f5a50', near: '#16181b', alarm: '#a12d3a', workflow: '#ad400d',
      states: { running: '#ad400d', quiet: '#1f6a94', failed: '#a12d3a', done: '#2f6f48', ended: '#857d6c' },
      families: { opus: '#ad400d', sonnet: '#ad400d', haiku: '#ad400d', fable: '#ad400d', other: '#5f5a50' },
      parts: { system: '#857d6c', tools: '#5f5a50', memory: '#857d6c', skills: '#5f5a50', mcp: '#857d6c', agents: '#5f5a50', messages: '#1f6a94', context: '#1f6a94' },
    },
  },
  // The hologram: what runs is projected in pink, the rest is haze, and what rests is amber.
  hologram: {
    dark: {
      ground: '#0e0b14', deep: '#16121f', ink: '#efe9f2', cool: '#9d93ab', warm: '#ffb35c', near: '#efe9f2', alarm: '#ff7b6b', workflow: '#ff6bb0',
      states: { running: '#ff6bb0', quiet: '#ffb35c', failed: '#ff7b6b', done: '#7fd6a2', ended: '#6f5c8c' },
      families: { opus: '#ff6bb0', sonnet: '#ff6bb0', haiku: '#ff6bb0', fable: '#ff6bb0', other: '#9d93ab' },
      parts: { system: '#6f5c8c', tools: '#9d93ab', memory: '#6f5c8c', skills: '#9d93ab', mcp: '#6f5c8c', agents: '#9d93ab', messages: '#9d93ab', context: '#9d93ab' },
    },
    light: {
      ground: '#f3f0f6', deep: '#e6e0ee', ink: '#17141c', cool: '#5d5270', warm: '#9a5a12', near: '#17141c', alarm: '#b3362f', workflow: '#b81f72',
      states: { running: '#b81f72', quiet: '#9a5a12', failed: '#b3362f', done: '#2f6f48', ended: '#8a7fa0' },
      families: { opus: '#b81f72', sonnet: '#b81f72', haiku: '#b81f72', fable: '#b81f72', other: '#5d5270' },
      parts: { system: '#8a7fa0', tools: '#5d5270', memory: '#8a7fa0', skills: '#5d5270', mcp: '#8a7fa0', agents: '#5d5270', messages: '#5d5270', context: '#5d5270' },
    },
  },
  ember: {
    dark: {
      ground: '#0d0806', deep: '#3a1c10', ink: '#ffe9d6', cool: '#ffb454', warm: '#ff8a65', near: '#ff8a65', alarm: '#ff5252', workflow: '#f48fb1',
      states: { running: '#ffb454', quiet: '#c9a27a', failed: '#ff5252', done: '#d8e36f', ended: '#9a8f86' },
      families: { opus: '#ff9e80', sonnet: '#ffb454', haiku: '#d8e36f', fable: '#f48fb1', other: '#9a8f86' },
      parts: { system: '#f48fb1', tools: '#ff8a65', memory: '#ce93d8', skills: '#d8e36f', mcp: '#9a8f86', agents: '#bcaaa4', messages: '#ffb454', context: '#ffb454' },
    },
    light: {
      ground: '#fbf5ef', deep: '#f1dfcf', ink: '#3a1c10', cool: '#b35c00', warm: '#c2410c', near: '#c2410c', alarm: '#b3261e', workflow: '#ad1457',
      states: { running: '#b35c00', quiet: '#8a6d52', failed: '#b3261e', done: '#5d7a14', ended: '#857a71' },
      families: { opus: '#c2410c', sonnet: '#b35c00', haiku: '#5d7a14', fable: '#ad1457', other: '#857a71' },
      parts: { system: '#ad1457', tools: '#c2410c', memory: '#7b1fa2', skills: '#5d7a14', mcp: '#857a71', agents: '#8d6e63', messages: '#b35c00', context: '#b35c00' },
    },
  },
  mono: {
    dark: {
      ground: '#07090b', deep: '#1c2126', ink: '#e6eaee', cool: '#c7d0d9', warm: '#8f9aa5', near: '#8f9aa5', alarm: '#ff6b81', workflow: '#d5dbe1',
      states: { running: '#e6eaee', quiet: '#8f9aa5', failed: '#ff6b81', done: '#aeb8c2', ended: '#5d6670' },
      families: { opus: '#e6eaee', sonnet: '#c7d0d9', haiku: '#aeb8c2', fable: '#d5dbe1', other: '#8f9aa5' },
      parts: { system: '#8f9aa5', tools: '#aeb8c2', memory: '#7d8791', skills: '#9aa4ae', mcp: '#6c757e', agents: '#7d8791', messages: '#c7d0d9', context: '#c7d0d9' },
    },
    light: {
      ground: '#f4f5f6', deep: '#e3e6e9', ink: '#15191d', cool: '#39424b', warm: '#6c757e', near: '#6c757e', alarm: '#c62842', workflow: '#2a3138',
      states: { running: '#15191d', quiet: '#6c757e', failed: '#c62842', done: '#55606a', ended: '#9aa4ae' },
      families: { opus: '#15191d', sonnet: '#39424b', haiku: '#55606a', fable: '#2a3138', other: '#6c757e' },
      parts: { system: '#6c757e', tools: '#55606a', memory: '#7d8791', skills: '#6c757e', mcp: '#9aa4ae', agents: '#7d8791', messages: '#39424b', context: '#39424b' },
    },
  },
}

// Words in a scene are plain text: the engine refuses a scene that holds a control character or a stray reference.
export const esc = (text: string) => text.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** A place or a size for an attribute: one decimal at most, never NaN, never negative zero. For an opacity use `op`. */
export const n = (value: number) => (Number.isFinite(value) ? String(Math.round(value * 10) / 10 + 0) : '0')
/** An opacity for an attribute: two decimals, so a faint thing is not rounded away to nothing. */
export const op = (value: number) => (Number.isFinite(value) ? String(Math.round(Math.max(0, Math.min(1, value)) * 100) / 100 + 0) : '0')
export const clamp = (value: number, low = 0, high = 100) => Math.max(low, Math.min(high, Number.isFinite(value) ? value : low))
export const partColor = (palette: Palette, name: string) => palette.parts[name] ?? palette.cool

/** A usage window's short name: `5h`, `7d`, `spend`, or its kind cut short. */
export function windowName(kind: string): string {
  return kind === 'five_hour' ? '5h' : kind === 'seven_day' ? '7d' : kind === 'spend_limit' ? 'spend' : kind.replace(/_/g, ' ').slice(0, 6)
}

/**
 * A percent as a scene writes it: whole, with `<1%` for a share above nothing that would round to 1 or to 0 (so 0.5
 * is not written as the 1% it is not). It can hold a `<`: pass it through `esc` before it goes into the drawing.
 */
export function percentWord(value: number): string {
  if (!Number.isFinite(value)) return ''

  return value > 0 && value < 1 ? '<1%' : `${Math.round(value)}%`
}

/**
 * A count of tokens in few characters: `270k`, `1M`, `1.5M`. Each unit holds what rounds to under a thousand of it, so
 * a count that rounds to a thousand of the smaller unit is written in the next (`1k`, never `1000`; `1M`, never
 * `1000k`).
 */
export const tokensWord = (count: number) => {
  const thousands = Math.round(count / 1e3)

  return thousands >= 1000 ? `${Math.round(count / 1e5) / 10}M` : Math.round(count) >= 1000 ? `${thousands}k` : `${Math.round(count)}`
}

/**
 * Where the conversation compacts, in percent of the window, for a reading's heat: with no room told kept free, 3.3
 * below the whole. The `compact` label writes it only while the room is told (`isBufferTold`).
 */
export const compactAt = (data: Data) => 100 - (data.buffer ?? 3.3)

/** Whether the room kept free before the conversation compacts is told: only then is where it compacts written. */
export const isBufferTold = (data: Data) => data.buffer !== undefined && Number.isFinite(data.buffer)

/**
 * How near a value is to its limit, 0 (well away) to 1 (there): 0 until 70% of the way, then rising. One rule for the
 * context window (against the line where it compacts) and for every usage window (against 100), so every scene turns
 * warm, and then to alarm, at the same moments.
 */
export function heat(value: number | undefined, limit = 100): number {
  if (value === undefined || !Number.isFinite(value) || limit <= 0) return 0

  return clamp((value / limit - 0.7) / 0.25, 0, 1)
}

/**
 * The color of a thing at a heat. A thing keeps its own color until it is half way to its limit's alarm (heat 0.5),
 * so the context window stays cool, and plainly not a usage window, through most of its life. Past that it goes to
 * the palette's `near` color by way of a neutral, never through the gray-green that lies between a cool and a warm
 * color, and from there to alarm at the limit. A usage window, warm already, goes to near and on to alarm.
 */
export function heated(palette: Palette, own: string, heatNow: number): string {
  const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  const mix = (from: string, to: string, share: number) => {
    const [a, b] = [rgb(from), rgb(to)]

    return `#${[0, 1, 2].map(i => Math.round((a[i] ?? 0) + ((b[i] ?? 0) - (a[i] ?? 0)) * clamp(share, 0, 1)).toString(16).padStart(2, '0')).join('')}`
  }
  const at = clamp(heatNow, 0, 1)
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
  // The way from a cool color to a warm one goes by a neutral as light as the ink: by the ink itself, where the ink
  // is tinted, the half-way color turns a muddy green.
  const [r = 0, g = 0, b = 0] = rgb(palette.ink)
  const gray = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b).toString(16).padStart(2, '0')
  const neutral = `#${gray}${gray}${gray}`

  if (at <= 0.5) return own
  if (same(own, palette.near)) return mix(palette.near, palette.alarm, (at - 0.5) * 2)
  if (at > 0.75) return mix(palette.near, palette.alarm, (at - 0.75) * 4)
  if (same(own, palette.warm)) return mix(own, palette.near, (at - 0.5) * 4)
  if (at <= 0.625) return mix(own, neutral, (at - 0.5) * 8)

  return mix(neutral, palette.near, (at - 0.625) * 8)
}

/** Whether a palette's ground is light: on paper a glow is a smudge, and a faint line needs more ink. */
export function isLight(palette: Palette): boolean {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(i => parseInt(palette.ground.slice(i, i + 2), 16))

  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140
}

/**
 * One drawing for both modes of the app: the scene drawn in the dark palette and in the light one, each a whole
 * picture, with a rule that shows the one matching the mode the app is in. The dark one shows where the rule is not
 * read. The light copy's ids and class names are renamed so the two never share one.
 */
export function both(scene: Scene, data: Data, options: Options, pair: PalettePair): string {
  const dark = scene(data, { ...options, palette: pair.dark }).replace('<svg ', '<svg class="sk-mode-dark" ')
  const light = scene(data, { ...options, palette: pair.light }).replace(/sk-/g, 'skl-').replace('<svg ', '<svg class="sk-mode-light" ')

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">' +
    '<style>.sk-mode-light{display:none}@media (prefers-color-scheme: light){.sk-mode-dark{display:none}.sk-mode-light{display:inline}}</style>' +
    `${dark}${light}</svg>`
  )
}

const PARTS_SMALL: Part[] = [['system', 0.6], ['tools', 1.4], ['memory', 0.9], ['mcp', 0.2], ['skills', 0.3]]
const rise = (from: number, to: number, turns: number) => Array.from({ length: turns }, (_, i) => Math.round((from + ((to - from) * (i + 1)) / turns) * 10) / 10)
const agents = (...groups: [number, AgentState, Agent['family']][]): Agent[] => groups.flatMap(([many, state, family]) => Array.from({ length: many }, () => ({ state, family })))

/** The cases every scene is drawn in. The first three are a session's life; the rest are the hard ones. */
export const CASES: Record<string, Data> = {
  // A quiet session: one usage window told (the week), nothing running.
  calm: { context: 33, window: 1_000_000, parts: [...PARTS_SMALL, ['messages', 29.6]], buffer: 3.3, windows: [{ kind: 'seven_day', used: 3, resetsIn: 8640 }], agents: agents([2, 'done', 'opus']), workflows: 0, history: rise(4, 33, 30) },
  busy: {
    context: 78,
    window: 1_000_000,
    parts: [...PARTS_SMALL, ['messages', 74.6]],
    buffer: 3.3,
    windows: [{ kind: 'five_hour', used: 64, resetsIn: 100 }, { kind: 'seven_day', used: 41, resetsIn: 4300 }],
    agents: agents([4, 'done', 'opus'], [1, 'failed', 'sonnet'], [1, 'quiet', 'opus'], [1, 'running', 'opus'], [1, 'running', 'sonnet'], [1, 'running', 'fable']),
    workflows: 1,
    history: [...rise(20, 52, 24), ...rise(54, 78, 16)],
  },
  // About to compact, and a window nearly spent.
  edge: {
    context: 96,
    window: 1_000_000,
    parts: [...PARTS_SMALL, ['messages', 92.6]],
    buffer: 3.3,
    windows: [{ kind: 'five_hour', used: 95, resetsIn: 22 }, { kind: 'seven_day', used: 92, resetsIn: 1500 }],
    agents: agents([3, 'done', 'opus'], [1, 'failed', 'opus'], [2, 'running', 'opus']),
    workflows: 1,
    history: rise(60, 96, 40),
  },
  // A new session: no reply yet, so no fill is told.
  fresh: { window: 1_000_000, parts: [], windows: [], agents: [], workflows: 0, history: [] },
  tiny: { context: 2, window: 1_000_000, parts: [['system', 0.6], ['tools', 1.4]], buffer: 3.3, windows: [{ kind: 'seven_day', used: 0.5, resetsIn: 10000 }], agents: [], workflows: 0, history: [2] },
  // An API key: no usage window at all.
  nowindows: { context: 45, window: 200_000, parts: [['system', 3], ['tools', 7], ['messages', 35]], buffer: 16.5, windows: [], agents: agents([1, 'running', 'haiku']), workflows: 0, history: rise(10, 45, 12) },
  three: {
    context: 60,
    window: 1_000_000,
    parts: [...PARTS_SMALL, ['messages', 56.6]],
    buffer: 3.3,
    windows: [{ kind: 'five_hour', used: 30, resetsIn: 200 }, { kind: 'seven_day', used: 55, resetsIn: 6000 }, { kind: 'spend_limit', used: 112 }],
    agents: agents([1, 'done', 'opus'], [1, 'running', 'opus']),
    workflows: 0,
    history: rise(30, 60, 20),
  },
  crowd: {
    context: 51,
    window: 1_000_000,
    parts: [...PARTS_SMALL, ['messages', 47.6]],
    buffer: 3.3,
    windows: [{ kind: 'seven_day', used: 20, resetsIn: 7000 }],
    agents: agents([2, 'done', 'opus'], [1, 'failed', 'haiku'], [2, 'quiet', 'sonnet'], [5, 'running', 'opus'], [3, 'running', 'sonnet'], [1, 'running', 'fable']),
    workflows: 3,
    history: rise(35, 51, 40),
  },
  // Just compacted: the fill fell from the line to a tenth of it.
  compacted: { context: 12, window: 1_000_000, parts: [...PARTS_SMALL, ['messages', 8.6]], buffer: 3.3, windows: [{ kind: 'seven_day', used: 47, resetsIn: 3000 }], agents: agents([1, 'running', 'opus']), workflows: 0, history: [...rise(70, 96, 20), 12, 12.4] },
  // Nearly full, one usage window told, one agent and one workflow at work.
  now: { context: 93, window: 1_000_000, parts: [...PARTS_SMALL, ['messages', 89.6]], buffer: 3.3, windows: [{ kind: 'seven_day', used: 21, resetsIn: 4320 }], agents: agents([1, 'running', 'opus']), workflows: 1, history: rise(60, 93, 40) },
}
