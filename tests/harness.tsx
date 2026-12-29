// Shared by the step, demo, walkthrough and snapshot tests. Not a test file itself.
import { mock } from 'claude-code/testing'

import { IDEAS } from '../mod/hooks/look'
import type { Idea } from '../mod/hooks/look'
import * as aurora from '../mod/hooks/look/aurora'
import * as blek from '../mod/hooks/look/blek'
import * as eitr from '../mod/hooks/look/eitr'
import * as fimbul from '../mod/hooks/look/fimbul'
import * as frost from '../mod/hooks/look/frost'
import type { SceneModule } from '../mod/hooks/look/kit'
import * as plumb from '../mod/hooks/look/open'
import * as rivers from '../mod/hooks/look/rivers'
import { cells } from '../mod/hooks/register'
import { readTree, uiAct } from '../mod/hooks/scenarios'
import type { Act, Reading, Surface } from '../mod/hooks/scenarios'
import { atRest, hasLayer, SHADES } from '../mod/hooks/shade'
import type { Guest, LayerPick, Own, Shade, ShadeName } from '../mod/hooks/shade'

export const BODY = { isFocused: false, bodyColumns: 80, scroll: { offset: 0, bodyRows: 60 }, view: {} }

export const paneOn = (surface: Surface) =>
  ({ plugin: 'skyggn', component: 'Pane', requestId: 'skyggn', surface, props: { ...BODY, title: 'skyggn', placement: 'dock' } }) as const

// The band at the width the walkthrough reads it at, so a step is judged on the same row in both.
export const bandOn = (surface: Surface, bodyColumns = 100) =>
  ({ plugin: 'skyggn', component: 'AbovePrompt', surface, props: { ...BODY, bodyColumns, hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 6, scroll: { offset: 0, bodyRows: 6 } } }) as const

export type World = { opens: unknown[]; stops: string[]; sent: string[]; views: unknown[]; toasts: string[]; spawns: number; steps: number; listed: number; tools: string[] }

// Stands in for the engine, and counts every way the mod could reach out. Its clock starts later
// than any fixture reaches back (the oldest by forty minutes), so no fake agent starts or ends
// before zero: a failure dated there would count as seen before anyone looked.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function engine(on: any, listed: () => unknown[] = () => [], env: Record<string, string> = {}) {
  const world: World = { opens: [], stops: [], sent: [], views: [], toasts: [], spawns: 0, steps: 0, listed: 0, tools: [] }
  const clock = mock.clock(on, { now: 10_000_000 })
  // No proxy variable is set unless a case gives one: with no answer to that ask nothing is ever sent.
  mock.env(on, env)
  on('command.register', () => ({ value: { command: 'skyggn' } }))
  on('ui.open', (_: any, e: any) => {
    world.opens.push(e)
    return { value: { isPlaced: true } }
  })
  on('agent.list', () => {
    world.listed++
    return { value: listed() }
  })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('tool.call', (_: any, e: any) => {
    world.tools.push(e.tool)
    if (e.tool === 'TaskStop') world.stops.push(e.task_id)
    if (e.tool === 'Bash' && e.run_in_background) return { result: { stdout: '', backgroundTaskId: e.description } }
    if (e.tool === 'Monitor') return { result: { taskId: e.description } }
    return { result: {} }
  })
  on('prompt.submit', (_: any, e: any) => ({ text: e.text }))
  on('classic.Stop', () => ({}))
  on('session.send', (_: any, e: any) => {
    world.sent.push(e.text)
    return { isDelivered: true }
  })
  // `{}`: the view moved as asked.
  on('ui.view', (_: any, e: any) => {
    world.views.push(e)
    return { value: {} }
  })
  on('ui.toast', (_: any, e: any) => {
    world.toasts.push(e.text)
    return { value: undefined }
  })
  on('agent.spawn', (_: any, e: any) => {
    world.spawns++
    return { model: 'claude-sonnet-5-5', agentId: e.description }
  })
  on('turn.step', async function* (_: any, e: any) {
    world.steps++
    const usage = { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: e.model }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage }
  })
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  return { clock, world }
}

export const start = ($: any, surface: Surface = 'terminal') => $.session.start({ cwd: '/', surface, isInteractive: true })

export const command = ($: any, name: string, args = '') => $.command.run({ command: name, args })

// A start with no person at the prompt and no surface: a print run, or the SDK.
export const startQuiet = ($: any) => $.session.start({ cwd: '/', surface: null, isInteractive: false })

/**
 * A Backdrop's props as both builds' kits take them: 2.1.330 names the scene `scene`, 2.1.318 names it `id`. Both are
 * given, held in a value of its own so that each build's type takes the field it knows and passes over the other.
 */
export function backdropProps(scene: string, plugin = 'skyggn') {
  const props = { scene, id: scene, plugin, glass: { blur: 14, opacity: 0.55 } }

  return props
}

/** The entries of the list that are an idea's own layer, by name. A guest is in none of the tests that go over them. */
export const OWN_SHADES = Object.fromEntries(
  Object.entries(SHADES as Readonly<Record<string, Shade>>).filter(([, shade]) => (shade.on ?? 'own') === 'own'),
) as Record<string, Own>

/** The small layers: the guests of the list that play at a person's pick, by name. A guest has no dial, so no start. */
export const SMALL_SHADES = Object.fromEntries(
  Object.entries(SHADES as Readonly<Record<string, Shade>>).filter(([, shade]) => shade.on === 'pick' && shade.start === undefined),
) as Record<Exclude<LayerPick, 'own' | 'gather' | 'off'>, Guest>

/** Whether the figures may come to the pointer over an idea, read from their entry of the list and not from what asks it. */
export const hasFigures = (idea: Idea): boolean => (SHADES.figures.over as readonly Idea[]).includes(idea)

/** The second layer an idea has at the pointer, the one there that is that idea's alone, or nothing, read from the list. */
export const secondAt = (idea: Idea): ShadeName | undefined =>
  Object.entries(SHADES as Readonly<Record<string, Shade>>).find(([, { on, over }]) => on === 'pointer' && over.length === 1 && over[0] === idea)?.[0] as ShadeName | undefined

/** Whether snow gathers over an idea at a pick of the layer, said here by name: that layer brings the figures wherever the labels are picked. */
export const gathersAt = (idea: Idea | 'off', layer: LayerPick): boolean => idea === 'fimbul' && layer === 'gather'

/**
 * The layer the list has play at the pointer over an idea the figures may come over, at a pick of the layer. It is worked
 * out here and not asked of what the hook asks.
 */
export const playsAt = (idea: Idea, layer: LayerPick): ShadeName => (gathersAt(idea, layer) ? 'gather' : layer === 'off' ? undefined : secondAt(idea)) ?? 'figures'

/** The first idea that has no layer, or nothing once each has one: a test then leaves out what it would ask of one. */
export const bareIdea = (): Idea | undefined => IDEAS.find(idea => !hasLayer(idea))

/**
 * The picture a Backdrop holds with its layer at its own: the drawing at rest where the idea has a layer, else as it is.
 * It goes by the list and not by the build, so it is for the test files that run where the engine has a Shader.
 */
export const underIts = (idea: Idea, drawing: string): string => (hasLayer(idea) ? atRest(drawing) : drawing)

const SCENES: Record<Idea, SceneModule> = { rivers, aurora, plumb, eitr, frost, fimbul, blek }
/**
 * The number a layer is told of an idea's own place, before the 4 more of three copies: the shared place its scene names
 * as its own, or 0 where it writes its labels in its picture. It is read from the scene, not from the list of layers.
 */
export const homeOf = (idea: Idea): number => ({ own: 0, foot: 1, top: 2, split: 3 })[SCENES[idea].meta.ownPlace ?? 'own']
/** Whether an idea's own picture writes the five-hour window's reset beside its 5h, as its scene says. */
export const hasFiveReset = (idea: Idea): boolean => SCENES[idea].meta.fiveResets === true

// A store in memory that notes what reached it: the keys asked, the values written (a JSON round
// trip, as the engine keeps them), and every call in order with its key (`get look-picks-1`,
// `set look-default-1`). The kit's own store cannot be watched, and a test's own `$` has no store
// to read: a test that reads what is stored uses this.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function store(on: any, held: Record<string, unknown> = {}) {
  const seen = { gets: [] as string[], sets: [] as unknown[], log: [] as string[], held }
  on('store.get', (_: any, e: any) => {
    seen.gets.push(e.key)
    seen.log.push(`get ${e.key}`)
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    seen.sets.push(e.value)
    seen.log.push(`set ${e.key}`)
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  return seen
}

// The session's id, counted at each ask.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function askedIds(on: any, id = 'T1') {
  const seen = { asks: 0 }
  on('session.id', () => {
    seen.asks++
    return { value: id }
  })
  return seen
}

export const spawnReal = ($: any, description: string) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false,
  })

export async function stepReal($: any, agentId: string) {
  for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index: 0, model: 'claude-sonnet-5-5', messageCount: 3, agentId })) void _
}

// Runs an act the way a person would: the command typed, the button pressed. A press above the
// prompt needs the band.
export async function drive($: any, ui: any, act: Act, band?: any): Promise<void> {
  const how = uiAct(act)
  if ('command' in how) await command($, how.command, how.args)
  else if ('press' in how && how.in === 'band') {
    if (!band) throw new Error(`${how.press} is pressed in the band, and no band is mounted`)
    await band.press({ key: how.press })
  } else if ('press' in how) await ui.press({ key: how.press })
  else if ('select' in how) await ui.select({ key: how.select, value: how.value })
  else await ui.input({ key: how.input, text: how.text })
}

export async function readings(pane: any, band: any): Promise<{ pane: Reading; band: Reading | null }> {
  const drawnBand = readTree(await band.drawn())
  return { pane: readTree(await pane.drawn()), band: drawnBand.keys.includes('skyggn-band') ? drawnBand : null }
}

// The first element in a drawing that carries this key, or undefined.
export function keyed(node: unknown, key: string): unknown {
  if (Array.isArray(node)) {
    for (const kid of node) {
      const hit = keyed(kid, key)
      if (hit !== undefined) return hit
    }
    return undefined
  }
  if (!node || typeof node !== 'object') return undefined
  const el = node as { props?: Record<string, unknown>; children?: unknown[] }
  if (el.props?.key === key) return node
  return keyed(el.children ?? [], key)
}

// A drawing with what changes between runs taken out: press handles and plugin parts.
export function stable(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stable)
  if (!node || typeof node !== 'object') return node
  const drop = new Set(['press', 'part', 'submit', 'select', 'change', 'input'])
  return Object.fromEntries(Object.entries(node).filter(([k]) => !drop.has(k)).map(([k, v]) => [k, stable(v)]))
}

// A drawing as the terminal lays it out: a Box's children a gap apart, after its padding; a Box
// of fixed width filled out to it, its content flush right when it holds a figure; a real
// button in its brackets; a menu as its label and the option picked. Good for one row: a Box
// that wraps or stacks is not broken into lines.
export function laid(node: unknown): string {
  if (typeof node === 'string') return node
  const el = (node ?? {}) as { type?: string; props?: Record<string, unknown>; children?: unknown[] }
  const props = el.props ?? {}
  const kids = (el.children ?? []).map(laid)
  if (el.type === 'Text') return kids.join('')
  if (el.type === 'Button') return props.plain ? String(props.label) : `[ ${String(props.label)} ]`
  if (el.type === 'Select') {
    const picked = ((props.options ?? []) as { value: string; label?: string }[]).find(o => o.value === props.value)
    return `${String(props.label)}: ${picked?.label ?? String(props.value)} ▾`
  }
  const inner = kids.join(' '.repeat(Number(props.columnGap ?? 0)))
  const spare = typeof props.width === 'number' ? ' '.repeat(Math.max(0, props.width - cells(inner))) : ''
  return ' '.repeat(Number(props.paddingLeft ?? 0)) + (props.justifyContent === 'flex-end' ? spare + inner : inner + spare)
}

// A wrapping Box as the terminal breaks it into lines: each child whole, a gap apart, on the
// line that still has room for it, and every line set in by the Box's padding.
export function wrapped(node: unknown, width: number): string[] {
  const el = (node ?? {}) as { props?: Record<string, unknown>; children?: unknown[] }
  const pad = ' '.repeat(Number(el.props?.paddingLeft ?? 0))
  const gap = ' '.repeat(Number(el.props?.columnGap ?? 0))
  const lines: string[] = []
  for (const part of (el.children ?? []).map(laid)) {
    const last = lines[lines.length - 1]
    if (last !== undefined && cells(`${last}${gap}${part}`) <= width) lines[lines.length - 1] = `${last}${gap}${part}`
    else lines.push(`${pad}${part}`)
  }
  return lines
}

// The backdrop's extra labels as their row and its note say them, spelled here and not taken from the
// mod: each word, then the reason each sentence of the note gives, by the words that end it, and the two
// quiet notes, each the whole note while a demo is on show or usage is off.
export const EXTRA_SAID: Record<string, string> = { reset: 'reset', five: '5h', tokens: 'tokens', breakdown: 'breakdown', compact: 'compact' }
const REASONS_SAID: [string, RegExp][] = [
  ['five', / (needs|need) a five-hour window, and this session reports none$/],
  ['buffer', / (needs|need) the autocompact buffer, and this session reports none$/],
  ['parts', / (needs|need) the context's parts, and this session reports none$/],
  ['context', / (needs|need) the context window, and this session reports none$/],
  ['reset', / (needs|need) the week's next reset time, and this session reports none$/],
  ['beside', / (sits|sit) beside 5h in this picture, and 5h is not ticked$/],
  ['top', / (shows|show) with labels at the top$/],
  ['week', / (sits|sit) under the week in this picture, and this session reports no week$/],
]
export const QUIET_SAID: Record<'demo' | 'usage', string> = {
  demo: 'While the demo shows, the backdrop writes no labels; your ticks are kept.',
  usage: 'With Context and usage off, the backdrop writes no labels; your ticks are kept.',
}
// The note as a person reads it: each sentence (`; ` apart), the reason it gives (`none` where its words
// end in none, each joined by `+` where in more than one), and the extra labels it names as words of their
// own (`compact`, not `compacts`), in any case, by their keys, in the order the sentence names them, before
// the words of its reason (`5h` in "beside 5h … and 5h is not ticked" is the reason's, not a word named). A
// quiet note is one sentence, `quiet`, which speaks of every label ("writes no labels").
export function extrasNoteSays(note: string): { reason: string; words: string[] }[] {
  if (note === '') return []
  if (Object.values(QUIET_SAID).includes(note)) return [{ reason: 'quiet', words: Object.keys(EXTRA_SAID) }]
  return note.split('; ').map(sentence => {
    const reasons = REASONS_SAID.filter(([, said]) => said.test(sentence))
    const head = sentence.slice(0, Math.min(sentence.length, ...reasons.map(([, said]) => sentence.search(said))))
    const at = (word: string) => head.search(new RegExp(`(^|[ ,])${EXTRA_SAID[word]}(?=[ ,]|$)`, 'i'))
    return {
      reason: reasons.map(([reason]) => reason).join('+') || 'none',
      words: Object.keys(EXTRA_SAID).filter(word => at(word) >= 0).sort((a, b) => at(a) - at(b)),
    }
  })
}

// The session's state kept by the test, beneath every plugin, so it can be reset as the engine resets it at a
// /clear, a /branch or a resume in the same process: every value unwritten again (read as undefined at version
// 0), with no start, while the module and its timers run on. A drawing mounted before a reset keeps what it
// last drew until it is drawn again; the engine draws everything again at a /clear, so a test mounts it again.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function resettable(on: any) {
  const held = new Map<string, { value: unknown; version: number }>()
  const name = (e: any) => `${e.plugin}\u0000${e.key}\u0000${e.id ?? ''}`
  on('state.get', (_: any, e: any) => ({ value: held.get(name(e)) ?? { value: undefined, version: 0 } }))
  on('state.set', (_: any, e: any) => {
    const version = held.get(name(e))?.version ?? 0
    held.set(name(e), { value: e.value, version: version + 1 })
    return { value: { isSet: true, version: version + 1 } }
  })
  return {
    reset: () => held.clear(),
    // What a key holds now, untagged.
    valueOf: (key: string): unknown => {
      const at = held.get(`skyggn\u0000${key}\u0000`)?.value
      return at && typeof at === 'object' && 'shape' in at && 'value' in at ? (at as { value: unknown }).value : at
    },
  }
}

// The figures and the words of the backdrop's drawings, for the tests that read a drawing (`backdrop`, `backdrop-offers`).
// The engine's figures with a breakdown, as `session.usage` answers them: the context's parts in tokens of a window of
// 1M (`messages`, `tools`, `memory` and `skills` as the mod names them), the room kept free at its top, and the windows.
export const parted = (parts: { messages: number; tools: number; memory: number; skills: number }, buffer = 100_000, rateLimits: unknown[] = [{ kind: 'seven_day', percentUsed: 60, resetsAt: '2031-01-06T09:00:00Z' }]) => {
  const category = (name: string, tokens: number, kind = 'used') => ({ name, tokens, color: 'x', isDeferred: false, kind })
  const used = parts.messages + parts.tools + parts.memory + parts.skills
  const categories = [category('Messages', parts.messages), category('System tools', parts.tools), category('Memory files', parts.memory), category('Skills', parts.skills), category('Autocompact buffer', buffer, 'buffer'), category('Free space', 1_000_000 - used - buffer, 'free')]
  const breakdown = { categories, totalTokens: used, maxTokens: 1_000_000, rawMaxTokens: 1_000_000, autocompactSource: 'model-default', percentage: used / 10_000, gridRows: [], model: 'm', memoryFiles: [], mcpTools: [], agents: [], isAutoCompactEnabled: true, apiUsage: null }
  return { startedAt: 1000, context: { tokens: used, window: 1_000_000, percent: used / 10_000, breakdown }, rateLimits, cost: { usd: 1 } }
}
// 27% of 1M: messages 12%, tools 8%, memory 4%, skills 3%; 10% kept free, so it compacts at 90%.
export const PARTS = { messages: 120_000, tools: 80_000, memory: 40_000, skills: 30_000 }
/** The words of every `<text>` in a drawing's dark half, its tspans joined. */
export const textsOf = (svg: string | undefined) => {
  const dark = (svg ?? '').split('<svg class="sk-mode-light"')[0] ?? ''
  return [...dark.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map(found => (found[1] ?? '').replace(/<[^>]*>/g, ''))
}
