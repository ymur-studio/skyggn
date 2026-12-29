// The backdrop's layer as the session drives it, on Claude Code 2.1.330 and later: a Shader over the idea's own drawing
// at rest, told the figures, the labels' place and the copies that drawing is made from; how much is at work, and a
// question left open, which the poller writes once a second as `pulse` and only while a layer is drawn. A small layer
// that a person picks plays in its place over the ideas of its list, told the work and the wait or nothing. With the
// labels at the pointer, over an idea the figures may play over, that
// layer is the figures, over the drawing without labels, told the percents to write; over frost, while its layer is on, it
// is frost's second one, which is told how much is at work too. Over fimbul snow that gathers, picked by its name, brings
// the figures wherever the labels are picked, and is told how long the thread has been open and its turns. The kit plays no
// shader, so what one looks like is seen by no test. The file type-checks on 2.1.318's types too, which name no Shader:
// what a test takes of one is typed by `Drawn`.
import { expect, test } from 'claude-code/testing'

import { dataOfShown, shownTime } from '../mod/hooks/register'
import { drawIdea, IDEAS } from '../mod/hooks/look'
import type { Idea, Picks } from '../mod/hooks/look'
import { LOOK_FOLD } from '../mod/hooks/scenarios'
import { atRest, hasLayer, layerFor } from '../mod/hooks/shade'
import type { UsageShown } from '../mod/types'
import { backdropProps, bandOn, bareIdea, command, drive, engine, hasFigures, homeOf, OWN_SHADES, paneOn, resettable, secondAt, SMALL_SHADES, spawnReal, start, stepReal, store, underIts } from './harness'

const NOW = 10_000_000
const SECOND = 1000
const KEY = 'look-picks-1'
const DEFAULT = 'look-default-1'
const LONG = { timeoutMs: 60_000 }
// The ideas that have a layer. A rule of the layer itself is held for each; one of the hook, for rivers alone.
const LAYERED = IDEAS.filter(hasLayer)
const OWN: Picks = { place: 'own', copies: 'auto', details: ['reset'] }
const MOVES = /animation|@keyframes/
// The numbers a layer is told with nothing told, nothing at work and nothing picked, by an idea with its labels in its
// picture, as rivers has them.
const NOTHING = { context: 0, week: 0, ctxOn: 0, weekOn: 0, busy: 0, ask: 0, labels: 0, life: 2 }
// The same at 47% of the context and 63% of the week: the context against the 96.7% it compacts at, as rivers draws it.
const REST = { ...NOTHING, context: 47 / 96.7, week: 0.63, ctxOn: 1, weekOn: 1 }
// The share of the context an idea draws, where it compacts at `full` percent: plumb draws it on a plain scale of 100, the
// others against where it compacts.
const shareOf = (idea: Idea, context: number, full: number) => context / (idea === 'plumb' ? 100 : full)
// The two sets of numbers for an idea, with the place its labels stand at.
const nothingOf = (idea: Idea) => ({ ...NOTHING, labels: homeOf(idea) })
const restOf = (idea: Idea) => ({ ...REST, context: shareOf(idea, 47, 96.7), labels: homeOf(idea) })

/** The layer's file and its numbers, both left out where no Shader is drawn, and the Svg's text. */
type Drawn = { module?: string; values?: Record<string, number>; source: string }

/** The figures as the engine tells them, in percent; `buffer` is the room kept free before the context compacts. */
function told(context?: number, week?: number, buffer?: number) {
  const tokens = Math.round((context ?? 0) * 10_000)
  const category = (name: string, count: number, kind = 'used') => ({ name, tokens: count, color: 'x', isDeferred: false, kind })
  const categories = [category('Messages', tokens), ...(buffer === undefined ? [] : [category('Autocompact buffer', buffer * 10_000, 'buffer')])]
  const breakdown = { categories, totalTokens: tokens, maxTokens: 1_000_000, rawMaxTokens: 1_000_000, autocompactSource: 'model-default', percentage: context, gridRows: [], model: 'm', memoryFiles: [], mcpTools: [], agents: [], isAutoCompactEnabled: true, apiUsage: null }
  return {
    startedAt: 1000,
    context: { window: 1_000_000, ...(context === undefined ? {} : { tokens, percent: context, breakdown }) },
    rateLimits: week === undefined ? [] : [{ kind: 'seven_day', percentUsed: week, resetsAt: '2031-01-06T09:00:00Z' }],
    cost: { usd: 1 },
  }
}
type Told = ReturnType<typeof told>

type Setup = {
  /** The idea each thread keeps: rivers unless given. */
  idea?: Idea
  /** What the session's thread keeps beside its idea. */
  picks?: Record<string, unknown>
  /** What other threads keep, each by its id, for a test that goes on in one of them (`clear`). */
  others?: [string, Record<string, unknown>][]
  /** The default made in the look fold. */
  saved?: unknown
  figures?: Told
  /** False where another mod takes the Shader out of what a drawing is given. */
  hasShader?: boolean
  /** True where the engine refuses each theme set. */
  isThemeRefused?: boolean
  /** What the session's agent list answers; a throw refuses it. */
  listed?: () => unknown[]
  /** The pulse an earlier load of the mod left behind. */
  keptPulse?: { busy: number; isAsking: boolean }
  /** What had gathered in the thread, as an earlier load of the mod left it. */
  keptGathered?: { minutes: number; turns: number }
  /** True where the test resets the state, as a /clear and a resume in place do. */
  isReset?: boolean
}

// A session on Desktop with its picks stored and its figures told. Its tools answer at once, but a question
// (AskUserQuestion) and a command (Bash), which stay open until the test answers them or has them fail.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function world($: any, on: any, setup: Setup = {}) {
  const own = setup.idea ?? 'rivers'
  let figures = setup.figures ?? told(47, 63)
  let id = 'T1'
  const seen = { writes: [] as string[], pulses: [] as unknown[], themes: [] as string[], shown: { windows: [] } as UsageShown, cardReads: 0, extraReads: 0, shownReads: 0, gatheredReads: 0, counts: [] as { minutes: number; turns: number }[] }
  // The harness's state that can be reset answers beneath these counts, since one test has one handler for each ask.
  const beneath = new Map<string, (_: any, e: any) => unknown>()
  const state = setup.isReset ? resettable((name: string, answer: (_: any, e: any) => unknown) => beneath.set(name, answer)) : undefined
  on('state.set', (_: any, e: any, next: any) => {
    seen.writes.push(String(e.key))
    if (e.key === 'pulse') seen.pulses.push(e.value)
    if (e.key === 'gathered') seen.counts.push(e.value)
    if (e.key === 'usageShown') seen.shown = e.value && typeof e.value === 'object' && 'shape' in e.value ? e.value.value : e.value
    return beneath.get('state.set')?.(_, e) ?? next(e)
  })
  on('state.get', (_: any, e: any, next: any) => {
    if (e.key === 'cards') seen.cardReads++
    if (e.key === 'usageExtra') seen.extraReads++
    if (e.key === 'usageShown') seen.shownReads++
    if (e.key === 'gathered') seen.gatheredReads++
    return beneath.get('state.get')?.(_, e) ?? next(e)
  })
  for (const [key, left] of [['pulse', setup.keptPulse], ['gathered', setup.keptGathered]] as const) {
    if (left === undefined) continue
    let kept: unknown = left
    let version = 1
    on('state.get', { plugin: 'skyggn', key }, () => ({ value: { value: kept, version } }))
    on('state.set', { plugin: 'skyggn', key }, (_: any, e: any) => {
      kept = e.value
      return { value: { isSet: true, version: ++version } }
    })
  }

  // The harness's engine but for its tools, since a call has to stay open here.
  const { clock } = engine((name: string, ...rest: unknown[]) => (name === 'tool.call' ? undefined : on(name, ...rest)), setup.listed)
  const calls = new Map<string, { answer: () => void; fail: () => void }>()
  let reached = () => {}
  on('tool.call', (_: any, e: any) => {
    if (e.tool !== 'AskUserQuestion' && e.tool !== 'Bash') return { result: {} }
    return new Promise((resolve, reject) => {
      calls.set(e.tool_use_id, { answer: () => resolve({ result: {} }), fail: () => reject(new Error('the call went wrong')) })
      reached()
    })
  })
  // Opens a call, and is done once the tool has it. `ended` is the call's own end, whatever it is.
  const open = async (name: string, call: any) => {
    const isOpen = new Promise<void>(resolve => {
      reached = resolve
    })
    const ended: Promise<unknown> = $.tool.call({ ...call, tool_use_id: name }).catch(() => undefined)
    await isOpen
    return { answer: async () => { calls.get(name)?.answer(); await ended }, fail: async () => { calls.get(name)?.fail(); await ended } }
  }
  on('session.id', () => ({ value: id }))
  on('session.usage', () => ({ value: figures }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  on('theme.set', (_: any, e: any) => {
    seen.themes.push(`set ${e.backdrop?.scene}`)
    if (setup.isThemeRefused) throw new Error('refused')
    return { value: { isDrawn: true } }
  })
  on('theme.clear', () => {
    seen.themes.push('clear')
    return { value: { isDrawn: false } }
  })
  if (setup.hasShader === false) {
    on('ui.resolve', async (_: any, e: any, next: any) => {
      const { Shader: _gone, ...rest } = await next(e)
      return rest
    })
  }
  const threads = [[id, setup.picks ?? {}] as const, ...(setup.others ?? [])].map(([thread, picks]) => [thread, { backdrop: own, ...picks }])
  store(on, { [KEY]: threads, ...(setup.saved === undefined ? {} : { [DEFAULT]: setup.saved }) })
  await start($, 'desktop')

  const mount = (scene: string = own, plugin?: string) => $.ui.mount({ plugin: 'skyggn', surface: 'desktop', component: 'Backdrop', requestId: 'backdrop', props: backdropProps(scene, plugin) })
  const tell = async (next: Told) => {
    figures = next
    await $.session.measure({ context: next.context, rateLimits: next.rateLimits, cost: next.cost, changed: ['context', 'rateLimits'] })
  }
  return {
    seen, mount, tell,
    /** What the idea draws of the figures on show, by the same two pure functions the mod draws with. */
    drawing: (idea: Idea = own, picks: Partial<Picks> = {}) => drawIdea(idea, dataOfShown(seen.shown, shownTime(NOW)), { ...OWN, ...picks }),
    /** One mount read and let go, for a test that looks at the Backdrop anew. */
    look: async (scene?: string) => {
      const ui = await mount(scene)
      const now = await layer(ui)
      await ui.unmount()
      return now
    },
    tick: () => clock.advance(SECOND),
    /** The thread left open for some minutes, the poller ticking each second. */
    open: (minutes: number) => clock.advance(minutes * 60 * SECOND),
    ask: (name: string, agentId?: string) => {
      const question = { question: `${name}?`, header: name, options: [{ label: 'one', description: 'x' }, { label: 'two', description: 'y' }], multiSelect: false }
      return open(name, { tool: 'AskUserQuestion', questions: [question], ...(agentId ? { agentId } : {}) })
    },
    command: (name: string) => open(name, { tool: 'Bash', command: 'sleep 60' }),
    /** The state emptied under the running mod, as a /clear does, which starts the conversation `to`. */
    clear: (to: string) => {
      if (!state) throw new Error('this world was not set up to be reset')
      id = to
      state.reset()
    },
  }
}

async function layer(ui: any): Promise<Drawn> {
  const shader = await ui.find({ type: 'Shader' })
  const svg = await ui.find({ type: 'Svg' })
  return { module: shader?.props.module, values: shader?.props.values, source: String(svg?.props.source) }
}

// One request of the main turn, and that turn's end.
async function request($: any, turn = 'main') {
  for await (const _ of $.turn.step({ turnId: turn, index: 0, model: 'claude-opus-5-5', messageCount: 3 })) void _
}
const endTurn = ($: any, reason = 'answer', turn = 'main') => $.turn.complete({ turnId: turn, answer: '', durationMs: 1, isAborted: reason === 'aborted', reason, ...(reason === 'refusal' ? { refusal: { category: null, explanation: null } } : {}) })
const endAgent = ($: any, agentId: string) => $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: false, reason: 'answer' })

async function foldOpen($: any) {
  const pane = await $.ui.mount(paneOn('desktop'))
  await drive($, pane, { do: 'open', id: LOOK_FOLD })
  return pane
}

// ---------- what is drawn ----------

for (const idea of IDEAS) {
  const name = layerFor(idea, 'own')
  test(name ? `${idea} is its Shader over its own drawing at rest, told the shares that drawing draws` : `${idea} is its Svg alone, as it is`, LONG, async ($, on) => {
    const w = await world($, on, { idea })
    const now = await w.look()
    const drawing = w.drawing()
    // Reached: the figures told are the ones drawn.
    expect([now.source.includes('47%'), now.source.includes('63%')]).toEqual([true, true])
    if (name) {
      expect(now.module?.endsWith(`/shade/${name}.ts`), String(now.module)).toBe(true)
      expect(now.values).toEqual(restOf(idea))
      expect(now.source === atRest(drawing), 'not the drawing at rest').toBe(true)
      expect(MOVES.test(now.source)).toBe(false)
    } else {
      expect([now.module, now.values]).toEqual([undefined, undefined])
      expect(now.source === drawing, 'not the drawing as it is').toBe(true)
    }
  })
}

// How a thread's layer comes to be off or its own, with the ideas each way is held for.
const LAYERS: [string, Setup, Record<string, string>, boolean, readonly Idea[]][] = [
  ['off by the thread\'s pick', { picks: { layer: 'off' } }, {}, false, LAYERED],
  ['off by the default', { saved: { layer: 'off' } }, {}, false, ['rivers']],
  ['off by the option', {}, { backdropLayer: 'off' }, false, ['rivers']],
  ['off by the pick, over a default of its own', { picks: { layer: 'off' }, saved: { layer: 'own' } }, {}, false, ['rivers']],
  ['its own by the pick, over a default and an option of off', { picks: { layer: 'own' }, saved: { layer: 'off' } }, { backdropLayer: 'off' }, true, LAYERED],
  ['its own by the default, over an option of off', { saved: { layer: 'own' } }, { backdropLayer: 'off' }, true, ['rivers']],
]
for (const [what, setup, options, isPlayed, ideas] of LAYERS) for (const idea of ideas) {
  test(`the layer of ${idea} is ${what}: ${isPlayed ? 'the Shader is drawn' : 'the drawing alone, byte for byte'}`, { ...LONG, options }, async ($, on) => {
    const w = await world($, on, { ...setup, idea })
    const now = await w.look()
    expect(now.module !== undefined).toBe(isPlayed)
    expect(now.source === (isPlayed ? underIts(idea, w.drawing()) : w.drawing()), 'not the drawing').toBe(true)
  })
}

for (const idea of LAYERED) {
  test(`${idea} with the Shader taken out by another mod, which the hook cannot tell: the drawing stands at rest, and the pulse is written as ever`, LONG, async ($, on) => {
    const w = await world($, on, { idea, hasShader: false })
    const ui = await w.mount()
    const now = await layer(ui)
    expect(now.module).toBe(undefined)
    expect(now.source === atRest(w.drawing()), 'not the drawing at rest').toBe(true)
    await request($)
    await w.tick()
    expect(w.seen.pulses).toEqual([{ busy: 0.25, isAsking: false }])
    await ui.unmount()
  })
}

test('what this file holds for each idea that has a layer is held for as many as the list of layers names, and it names some', () => {
  const named = Object.values(OWN_SHADES).flatMap(({ over }) => over)
  expect([LAYERED.length, named.length > 0]).toEqual([named.length, true])
})

test('another idea is drawn from what stands, at once: its own layer over its own drawing, then rivers again', LONG, async ($, on) => {
  const w = await world($, on)
  const pane = await foldOpen($)
  await w.look()
  await w.tell(told(90, 12))
  // Plumb's context is told on a scale of its own, so the numbers show whose they are.
  await drive($, pane, { do: 'backdrop', scene: 'plumb' })
  const plumb = await w.look('plumb')
  expect(plumb.module?.endsWith('/shade/plumb.ts'), String(plumb.module)).toBe(true)
  expect(plumb.values).toEqual({ ...REST, context: 0.9, week: 0.12 })
  expect([plumb.source === atRest(w.drawing('plumb')), plumb.source.includes('90%')]).toEqual([true, true])
  await drive($, pane, { do: 'backdrop', scene: 'rivers' })
  const rivers = await w.look()
  expect(rivers.module?.endsWith('/shade/rivers.ts'), String(rivers.module)).toBe(true)
  expect(rivers.values).toEqual({ ...REST, context: 90 / 96.7, week: 0.12 })
  expect(rivers.source === w.drawing()).toBe(true)
  await pane.unmount()
})

// ---------- the figures, the labels and the dial ----------

for (const idea of LAYERED) {
  test(`${idea}: a level not told is 0 with its On at 0, each alone and both`, LONG, async ($, on) => {
    const w = await world($, on, { idea })
    const ui = await w.mount()
    const rest = restOf(idea)
    expect((await layer(ui)).values).toEqual(rest)
    for (const [context, week, values] of [
      [undefined, 63, { ...rest, context: 0, ctxOn: 0 }],
      [47, undefined, { ...rest, week: 0, weekOn: 0 }],
      [undefined, undefined, nothingOf(idea)],
      [0, 0, { ...nothingOf(idea), ctxOn: 1, weekOn: 1 }],
    ] as const) {
      await w.tell(told(context, week))
      const now = await layer(ui)
      expect(now.values, `${context} ${week}`).toEqual(values)
      expect(now.source === underIts(idea, w.drawing()), `${context} ${week}`).toBe(true)
    }
    await ui.unmount()
  })
}

test('a tenth of a percent more changes neither the Svg nor a number; a whole percent changes both', LONG, async ($, on) => {
  const w = await world($, on, { figures: told(47.2, 63.2) })
  const ui = await w.mount()
  const before = await layer(ui)
  expect(before.values).toEqual(REST)
  await w.tell(told(47.3, 63.3))
  expect(await layer(ui)).toEqual(before)
  await w.tell(told(48.2, 63.3))
  const after = await layer(ui)
  expect(after.values).toEqual({ ...REST, context: 48 / 96.7 })
  expect([after.source === before.source, after.source.includes('48%')]).toEqual([false, true])
  await ui.unmount()
})

for (const idea of LAYERED) {
  test(`${idea}: the room kept free that the labels write is the room the layer is told: 50% of a context that compacts at 84%`, LONG, async ($, on) => {
    const w = await world($, on, { idea, picks: { labels: 'top', extras: ['reset', 'compact'] }, figures: told(50, 63, 16) })
    const now = await w.look()
    // Reached: the drawing knows the room.
    expect(now.source.includes('compacts at 84%')).toBe(true)
    expect(now.values).toEqual({ ...REST, context: shareOf(idea, 50, 84), labels: 2 })
  })

  test(`${idea}: the layer is told the place and the copies its very Svg is drawn with, in four places by four copies`, LONG, async ($, on) => {
    const w = await world($, on, { idea })
    const pane = await foldOpen($)
    const ui = await w.mount()
    const sources = new Set<string>()
    for (const [place, number] of [['foot', 1], ['top', 2], ['split', 3], ['own', homeOf(idea)]] as const) {
      await drive($, pane, { do: 'labels', place })
      for (const copies of [1, 2, 3, 'auto'] as const) {
        await drive($, pane, { do: 'copies', value: String(copies) })
        const now = await layer(ui)
        expect(now.values, `${place} ${copies}`).toEqual({ ...restOf(idea), labels: number + (copies === 3 ? 4 : 0) })
        expect(now.source === atRest(w.drawing(idea, { place, copies })), `${place} ${copies}`).toBe(true)
        sources.add(now.source)
      }
    }
    // Reached: the places draw apart, and three copies apart from one.
    expect(sources.size >= 8, String(sources.size)).toBe(true)
    await ui.unmount()
    await pane.unmount()
  })

  test(`${idea}: the dial is 2 at auto and the number a thread keeps, over the very same Svg; a value it does not take reads as auto`, LONG, async ($, on) => {
    const lives: [unknown, number][] = [['auto', 2], [0, 0], [0.5, 0.5], [1, 1], [1.5, 1.5], [2, 2], [3, 2], ['1', 2]]
    const w = await world($, on, { idea, others: lives.map(([life], n) => [`T${n + 2}`, { life }]), isReset: true })
    const first = await w.look()
    expect(first.values).toEqual(restOf(idea))
    for (const [n, [life, number]] of lives.entries()) {
      w.clear(`T${n + 2}`)
      await w.tick()
      await w.tell(told(47, 63))
      const now = await w.look()
      expect(now.values, String(life)).toEqual({ ...restOf(idea), life: number })
      expect(now.source === first.source, String(life)).toBe(true)
    }
  })
}

test('all eight numbers are always told, each within its range, over levels, places, copies and dials', LONG, async ($, on) => {
  const ranges: Record<string, [number, number]> = { ask: [0, 1], busy: [0, 1], context: [0, 1], ctxOn: [0, 1], labels: [0, 8], life: [0, 2], week: [0, 1], weekOn: [0, 1] }
  const places = ['own', 'foot', 'top', 'split']
  const copies = ['auto', 1, 2, 3]
  const lives = ['auto', 0, 0.5, 1, 1.5, 2]
  const threads = lives.flatMap((life, l) => places.map((labels, p): [string, Record<string, unknown>] => [`T${l * 4 + p + 2}`, { life, labels, copies: copies[(l + p) % 4], idle: l % 2 === 0 }]))
  const w = await world($, on, { others: threads, isReset: true })
  const seen = { labels: new Set<unknown>(), life: new Set<unknown>(), busy: new Set<unknown>() }
  for (const [id, picks] of threads) {
    w.clear(id)
    await w.tick()
    for (const [context, week] of [[undefined, undefined], [0, 0], [100, 100], [0.4, 140], [98, undefined]] as const) {
      await w.tell(told(context, week))
      const values = (await w.look()).values ?? {}
      const what = `${JSON.stringify(picks)} ${context} ${week}`
      expect(Object.keys(values).sort(), what).toEqual(Object.keys(ranges))
      for (const [key, [low, high]] of Object.entries(ranges)) {
        const value = values[key] ?? NaN
        expect(Number.isFinite(value) && value >= low && value <= high, `${what}: ${key} ${value}`).toBe(true)
      }
      for (const key of ['labels', 'life', 'busy'] as const) seen[key].add(values[key])
    }
  }
  // Reached: each thread's own picks were told.
  expect(Object.values(seen).map(told => [...told].sort())).toEqual([[0, 1, 2, 3, 4, 5, 6, 7], [0, 0.5, 1, 1.5, 2], [0, 0.1]])
})

// ---------- how much is at work ----------

test('a change of the pulse changes the numbers alone: the same Svg, and no theme set', LONG, async ($, on) => {
  const w = await world($, on)
  const ui = await w.mount()
  const before = await layer(ui)
  const themes = [...w.seen.themes]
  expect(before.values).toEqual(REST)
  await request($)
  await w.ask('q')
  await w.tick()
  const after = await layer(ui)
  expect(after.values).toEqual({ ...REST, busy: 0.25, ask: 1 })
  expect(after.source === before.source, 'the Svg changed').toBe(true)
  expect(w.seen.themes).toEqual(themes)
  // Written once for one change, however long it stands.
  for (let n = 0; n < 10; n++) await w.tick()
  expect(w.seen.pulses).toEqual([{ busy: 0.25, isAsking: true }])
  await ui.unmount()
})

test('the main turn and each agent raise busy by a quarter and their ends lower it; four at work is 1, and so is five', LONG, async ($, on) => {
  const w = await world($, on)
  const ui = await w.mount()
  const busy = async () => {
    await w.tick()
    return (await layer(ui)).values?.busy
  }
  expect(await busy()).toBe(0)
  // A prompt alone is no work yet: the main turn is at work from its first request.
  await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } })
  expect(await busy()).toBe(0)
  await request($)
  expect(await busy()).toBe(0.25)
  const said: (number | undefined)[] = []
  for (const id of ['a', 'b', 'c', 'd']) {
    await spawnReal($, id)
    said.push(await busy())
  }
  expect(said).toEqual([0.5, 0.75, 1, 1])
  await endTurn($)
  expect(await busy()).toBe(1)
  await endAgent($, 'a')
  expect(await busy()).toBe(0.75)
  for (const id of ['b', 'c', 'd']) await endAgent($, id)
  expect(await busy()).toBe(0)
  await ui.unmount()
})

test('a quiet agent and one the session holds count for nothing, and count again once at work', { ...LONG, options: { quietMinutes: 0.1 } }, async ($, on) => {
  let listed: unknown[] = []
  const w = await world($, on, { listed: () => listed })
  const ui = await w.mount()
  const busy = async () => (await layer(ui)).values?.busy
  await spawnReal($, 'one')
  await spawnReal($, 'two')
  await w.tick()
  expect(await busy()).toBe(0.5)
  // The list's word is read in one tick and counted in the next.
  listed = [{ id: 'two', status: 'waiting' }]
  await w.tick()
  await w.tick()
  expect(await busy()).toBe(0.25)
  // Silent past the six seconds that make an agent quiet.
  for (let n = 0; n < 6; n++) await w.tick()
  expect(await busy()).toBe(0)
  await stepReal($, 'one')
  await w.tick()
  expect(await busy()).toBe(0.25)
  await ui.unmount()
})

for (const idea of LAYERED) {
  test(`${idea}: keep moving is the least busy the layer is told, and never less than the work`, LONG, async ($, on) => {
    const w = await world($, on, { idea, picks: { idle: true } })
    const ui = await w.mount()
    const still = await layer(ui)
    expect(still.values).toEqual({ ...restOf(idea), busy: 0.1 })
    await request($)
    await w.tick()
    expect((await layer(ui)).values).toEqual({ ...restOf(idea), busy: 0.25 })
    await endTurn($)
    await w.tick()
    expect(await layer(ui)).toEqual(still)
    // It is the hook's own: the pulse says rest.
    expect(w.seen.pulses).toEqual([{ busy: 0.25, isAsking: false }, { busy: 0, isAsking: false }])
    await ui.unmount()
  })
}

test('the pulse is written though the agent list is refused at every tick', LONG, async ($, on) => {
  let refusals = 0
  const w = await world($, on, {
    listed: () => {
      refusals++
      throw new Error('refused')
    },
  })
  const ui = await w.mount()
  await spawnReal($, 'one')
  await w.tick()
  expect((await layer(ui)).values?.busy).toBe(0.25)
  await request($)
  await w.tick()
  expect((await layer(ui)).values?.busy).toBe(0.5)
  // Reached: the list was asked and refused in both ticks.
  expect(refusals).toBe(2)
  await ui.unmount()
})

// ---------- a question open ----------

test('a turn aborted with its question open ends the wait and the work, and the late answer changes nothing, not even for the next turn\'s question', LONG, async ($, on) => {
  const w = await world($, on)
  const ui = await w.mount()
  const now = async () => {
    await w.tick()
    const { values } = await layer(ui)
    return [values?.busy, values?.ask]
  }
  await request($, 'first')
  expect(await now()).toEqual([0.25, 0])
  const first = await w.ask('q1')
  expect(await now()).toEqual([0.25, 1])
  await endTurn($, 'aborted', 'first')
  expect(await now()).toEqual([0, 0])
  await request($, 'second')
  const second = await w.ask('q2')
  expect(await now()).toEqual([0.25, 1])
  await first.answer()
  expect(await now()).toEqual([0.25, 1])
  await second.answer()
  expect(await now()).toEqual([0.25, 0])
  await endTurn($, 'answer', 'second')
  expect(await now()).toEqual([0, 0])
  await ui.unmount()
})

test('a main turn is over for each reason the engine names, its work and its open question with it', LONG, async ($, on) => {
  const w = await world($, on)
  const ui = await w.mount()
  for (const reason of ['answer', 'aborted', 'refusal', 'error']) {
    await request($, reason)
    await w.ask(reason)
    await w.tick()
    expect((await layer(ui)).values, reason).toEqual({ ...REST, busy: 0.25, ask: 1 })
    await endTurn($, reason, reason)
    await w.tick()
    expect((await layer(ui)).values, reason).toEqual(REST)
  }
  await ui.unmount()
})

test('a command the main turn holds open is work and no wait, and its end ends no question\'s wait', LONG, async ($, on) => {
  const w = await world($, on)
  const ui = await w.mount()
  await request($)
  const command = await w.command('c')
  await w.tick()
  expect((await layer(ui)).values).toEqual({ ...REST, busy: 0.25 })
  await w.ask('q')
  await command.answer()
  await w.tick()
  expect((await layer(ui)).values).toEqual({ ...REST, busy: 0.25, ask: 1 })
  await ui.unmount()
})

test('a question asked with no turn at work is a wait too, and with no answer it stands until a main turn ends', LONG, async ($, on) => {
  const w = await world($, on)
  const ui = await w.mount()
  await w.ask('q')
  for (let n = 0; n < 60; n++) await w.tick()
  expect((await layer(ui)).values).toEqual({ ...REST, ask: 1 })
  await request($)
  await w.tick()
  expect((await layer(ui)).values).toEqual({ ...REST, busy: 0.25, ask: 1 })
  await endTurn($)
  await w.tick()
  expect((await layer(ui)).values).toEqual(REST)
  await ui.unmount()
})

test('a wait ends at its answer, and at a question that fails, with the turn still at work; of two open the last to end ends it', LONG, async ($, on) => {
  const w = await world($, on)
  const ui = await w.mount()
  const now = async () => {
    await w.tick()
    const { values } = await layer(ui)
    return [values?.busy, values?.ask]
  }
  await request($)
  for (const end of ['answer', 'fail'] as const) {
    const question = await w.ask(end)
    expect(await now(), end).toEqual([0.25, 1])
    await question[end]()
    expect(await now(), end).toEqual([0.25, 0])
  }
  const [one, two] = [await w.ask('one'), await w.ask('two')]
  await one.answer()
  expect(await now()).toEqual([0.25, 1])
  await two.answer()
  expect(await now()).toEqual([0.25, 0])
  await ui.unmount()
})

test('a /clear ends the work and the wait before it, and the old question\'s late answer ends no later one', LONG, async ($, on) => {
  const w = await world($, on, { others: [['T2', {}]], isReset: true })
  const now = async () => {
    const { values } = await w.look()
    return [values?.busy, values?.ask]
  }
  await w.look()
  await request($, 'first')
  const first = await w.ask('q1')
  await w.tick()
  expect(await now()).toEqual([0.25, 1])
  w.clear('T2')
  for (let n = 0; n < 3; n++) await w.tick()
  expect(await now()).toEqual([0, 0])
  // Not written and taken back either: nothing was at work since the reset.
  expect(w.seen.pulses).toEqual([{ busy: 0.25, isAsking: true }])
  await request($, 'second')
  const second = await w.ask('q2')
  await first.answer()
  await w.tick()
  expect(await now()).toEqual([0.25, 1])
  await second.answer()
  await w.tick()
  expect(await now()).toEqual([0.25, 0])
})

test('an agent\'s own question is no wait, and an agent\'s end ends neither the main turn\'s wait nor its work', LONG, async ($, on) => {
  const w = await world($, on)
  const ui = await w.mount()
  await spawnReal($, 'one')
  const question = await w.ask('q1', 'one')
  await w.tick()
  expect((await layer(ui)).values).toEqual({ ...REST, busy: 0.25 })
  // Reached: the same question asked by the main turn is one, and the end of the agent's turn ends neither it nor the main
  // turn's work.
  await request($)
  await w.ask('q2')
  await w.tick()
  expect((await layer(ui)).values).toEqual({ ...REST, busy: 0.5, ask: 1 })
  await question.answer()
  await endAgent($, 'one')
  await w.tick()
  expect((await layer(ui)).values).toEqual({ ...REST, busy: 0.25, ask: 1 })
  await ui.unmount()
})

// ---------- the small layers a person picks ----------

type Small = keyof typeof SMALL_SHADES
const SMALL = Object.keys(SMALL_SHADES) as Small[]
const isPlayed = (now: Drawn, name: string) => now.module?.endsWith(`/shade/${name}.ts`) === true
// What each is told at a level of work and a wait: the ring nothing at all.
const smallNumbers = (name: Small, busy: number, ask: number): Record<string, number> => (name === 'ring' ? {} : { busy, ask })
// How busy `keep moving` makes each at rest.
const KEPT: Record<Small, number> = { snowfall: 0.1, ring: 0, breath: 0 }

test('this file\'s tests of the small layers go over some ideas each plays over and some it does not', () => {
  expect(SMALL.map(name => [name, SMALL_SHADES[name].over.length > 0, IDEAS.some(idea => !SMALL_SHADES[name].over.includes(idea))])).toEqual(SMALL.map(name => [name, true, true]))
})

for (const name of SMALL) for (const idea of IDEAS.filter(each => SMALL_SHADES[name].over.includes(each))) {
  test(`${name} over ${idea}: its own file plays over the drawing at rest, told the work and the wait it says and no other number, whatever the dial, the place and the copies`, LONG, async ($, on) => {
    const w = await world($, on, { idea, picks: { layer: name, life: 0.5, labels: 'top', copies: 3 } })
    const ui = await w.mount()
    const first = await layer(ui)
    expect([isPlayed(first, name), first.values]).toEqual([true, smallNumbers(name, 0, 0)])
    expect(first.source === atRest(w.drawing(idea, { place: 'top', copies: 3 })), 'not the drawing at rest').toBe(true)
    await request($)
    await w.tick()
    expect(await layer(ui)).toEqual({ ...first, values: smallNumbers(name, 0.25, 0) })
    const question = await w.ask('q')
    await w.tick()
    expect(await layer(ui)).toEqual({ ...first, values: smallNumbers(name, 0.25, 1) })
    await question.answer()
    await endTurn($)
    await w.tick()
    expect(await layer(ui)).toEqual(first)
    // Reached: a small layer counts as one drawn, so the poller wrote each change.
    expect(w.seen.pulses).toEqual([{ busy: 0.25, isAsking: false }, { busy: 0.25, isAsking: true }, { busy: 0, isAsking: false }])
    expect(w.seen.themes).toEqual([`set ${idea}`])
    await ui.unmount()
  })

  test(`${name} over ${idea}, kept moving: ${KEPT[name] ? 'at rest it is told that little, and never less than the work' : 'at rest it is told rest all the same'}`, LONG, async ($, on) => {
    const w = await world($, on, { idea, picks: { layer: name, idle: true } })
    const ui = await w.mount()
    expect((await layer(ui)).values).toEqual(smallNumbers(name, KEPT[name], 0))
    await request($)
    await w.tick()
    expect((await layer(ui)).values).toEqual(smallNumbers(name, 0.25, 0))
    await ui.unmount()
  })

  test(`${name} over ${idea}, labels at the pointer: the figures play and it does not, and at any other place it plays again`, LONG, async ($, on) => {
    const w = await world($, on, { idea, picks: { layer: name, labels: 'pointer' } })
    const pane = await foldOpen($)
    const now = await w.look()
    expect([now.module?.endsWith('/shade/figures.ts'), Object.keys(now.values ?? {}).includes('ctxSaid')]).toEqual([true, true])
    await drive($, pane, { do: 'labels', place: 'own' })
    const back = await w.look()
    expect([isPlayed(back, name), back.values]).toEqual([true, smallNumbers(name, 0, 0)])
    await pane.unmount()
  })
}

for (const name of SMALL) for (const idea of IDEAS.filter(each => !SMALL_SHADES[name].over.includes(each))) {
  test(`${name} kept over ${idea}, which it does not play over: the idea's own layer, told its eight numbers, the dial and keep moving among them`, LONG, async ($, on) => {
    const w = await world($, on, { idea, picks: { layer: name, life: 1, idle: true } })
    const now = await w.look()
    expect([isPlayed(now, idea), now.values]).toEqual([true, { ...restOf(idea), life: 1, busy: 0.1 }])
    expect(now.source === atRest(w.drawing()), 'not the drawing at rest').toBe(true)
  })
}

for (const [what, options, quiet] of [
  ['a demo on show', {}, ($: any) => command($, 'skyggn-demo', 'mixed')],
  ['usage off', { usage: false }, async () => {}],
] as [string, Record<string, boolean>, ($: any) => Promise<unknown>][]) for (const name of SMALL) for (const idea of IDEAS.filter(each => SMALL_SHADES[name].over.includes(each))) {
  test(`${name} over ${idea} with ${what}: it plays over the quiet ground and is told rest and no wait, though a turn is at work, a question is open and it is kept moving`, { ...LONG, options }, async ($, on) => {
    const w = await world($, on, { idea, picks: { layer: name, idle: true } })
    const ui = await w.mount()
    await request($)
    const question = await w.ask('q')
    await w.tick()
    await quiet($)
    // Reached: the poller saw both.
    expect(w.seen.pulses).toEqual([{ busy: 0.25, isAsking: true }])
    const now = await layer(ui)
    expect([isPlayed(now, name), now.values]).toEqual([true, smallNumbers(name, 0, 0)])
    expect(now.source === atRest(drawIdea(idea, dataOfShown({ windows: [] }, NOW), OWN)), 'not the quiet ground').toBe(true)
    await question.answer()
    await ui.unmount()
  })
}

// ---------- the figures that come to the pointer ----------

const AT_POINTER = IDEAS.filter(hasFigures)
// What the figures are told at 47% of the context and 63% of the week with nothing picked but the labels, but for how the
// drawing gives way and what their pocket is filled with, which each idea has its own numbers for.
const SAID = { ctxSaid: 47, weekSaid: 63, ctxOn: 1, weekOn: 1, ask: 0, dwell: 1 }
const isFigures = (now: Drawn) => now.module?.endsWith('/shade/figures.ts') === true
// The numbers with those two apart, once each is one.
const apart = ({ values }: Drawn) => {
  const { gives, fills, ...rest } = values ?? {}
  expect([typeof gives, typeof fills]).toEqual(['number', 'number'])
  return rest
}
// What frost's second layer at the pointer is told at the same: the shares its drawing without labels stands at, which
// goes by steps of five (47 as 45, 63 as 65), the exact percents, and how much is at work.
const THAWED = { busy: 0, context: 45 / 96.7, week: 0.65, ctxTold: 47, weekTold: 63, ask: 0, dwell: 1 }
const isThaw = (now: Drawn) => now.module?.endsWith('/shade/thaw.ts') === true

test('this file\'s tests of the figures go over every idea the list lets them play over, and it names some', () => {
  expect([AT_POINTER, AT_POINTER.length > 0]).toEqual([IDEAS.filter(idea => layerFor(idea, 'figures') === 'figures'), true])
  // frost alone has a second layer there, so with its layer on the tests of the figures over it are the ones further down.
  expect(IDEAS.filter(idea => secondAt(idea) !== undefined)).toEqual(['frost'])
})

for (const idea of AT_POINTER) {
  test(`${idea}, labels at the pointer: the figures are told the two percents as the foot shows them, a half for one under 1, and each not told as such, over the drawing without labels`, LONG, async ($, on) => {
    const w = await world($, on, { idea, picks: { labels: 'pointer', ...(secondAt(idea) ? { layer: 'off' } : {}) } })
    const ui = await w.mount()
    for (const [context, week, values] of [
      [47, 63, SAID],
      [47.4, 63.4, SAID],
      [0.4, 0.4, { ...SAID, ctxSaid: 0.5, weekSaid: 0.5 }],
      [0, 100, { ...SAID, ctxSaid: 0, weekSaid: 100 }],
      [undefined, 63, { ...SAID, ctxSaid: 0, ctxOn: 0 }],
      [47, undefined, { ...SAID, weekSaid: 0, weekOn: 0 }],
      [undefined, undefined, { ...SAID, ctxSaid: 0, ctxOn: 0, weekSaid: 0, weekOn: 0 }],
    ] as const) {
      await w.tell(told(context, week))
      const now = await layer(ui)
      expect([isFigures(now), apart(now)], `${context} ${week}`).toEqual([true, values])
      expect(now.source === atRest(w.drawing(idea, { withoutLabels: true })), `${context} ${week}: not the drawing without labels`).toBe(true)
    }
    await ui.unmount()
  })

  test(`${idea}, labels at the pointer: no extra label is written or read for, and none of the picks that give way changes the numbers`, LONG, async ($, on) => {
    const EVERY = ['reset', 'five', 'tokens', 'breakdown', 'compact']
    const w = await world($, on, { idea, picks: { labels: 'pointer', extras: EVERY, layer: 'off', life: 0, idle: true }, figures: told(50, 63, 16) })
    const before = w.seen.extraReads
    const now = await w.look()
    expect(w.seen.extraReads - before).toBe(0)
    // The room kept free, which compact writes, reaches neither the drawing nor the numbers: `drawing` is made without it.
    expect([isFigures(now), apart(now)]).toEqual([true, { ...SAID, ctxSaid: 50 }])
    expect(now.source === atRest(w.drawing(idea, { withoutLabels: true, details: [] })), 'not the drawing without labels').toBe(true)
    // Reached: at the top the same ticks have them read.
    const pane = await foldOpen($)
    await drive($, pane, { do: 'labels', place: 'top' })
    const atTop = w.seen.extraReads
    await w.look()
    expect(w.seen.extraReads - atTop).toBe(1)
    await pane.unmount()
  })
}

test('frost, labels at the pointer, its layer on: its second layer there is told the stepped shares its drawing stands at and the exact percents, each not told as such, over the drawing without labels', LONG, async ($, on) => {
  const w = await world($, on, { idea: 'frost', picks: { labels: 'pointer' } })
  const ui = await w.mount()
  for (const [context, week, values] of [
    [47, 63, THAWED],
    [43.4, 87, { ...THAWED, week: 0.85, ctxTold: 43, weekTold: 87 }],
    [0.4, 96, { ...THAWED, context: 1 / 96.7, week: 0.96, ctxTold: 0.5, weekTold: 96 }],
    [0, 0, { ...THAWED, context: 0, week: 0, ctxTold: 0, weekTold: 0 }],
    [undefined, 63, { ...THAWED, context: 0, ctxTold: -100 }],
    [47, undefined, { ...THAWED, week: 0, weekTold: -100 }],
    [undefined, undefined, { ...THAWED, context: 0, ctxTold: -100, week: 0, weekTold: -100 }],
  ] as const) {
    await w.tell(told(context, week))
    const now = await layer(ui)
    expect([isThaw(now), now.values], `${context} ${week}`).toEqual([true, values])
    expect(now.source === atRest(w.drawing('frost', { withoutLabels: true })), `${context} ${week}: not the drawing without labels`).toBe(true)
  }
  await ui.unmount()
})

test('frost, labels at the pointer, its layer on: how much is at work and a wait change its numbers alone, never the drawing; how much it moves and keep moving change nothing', LONG, async ($, on) => {
  const w = await world($, on, { idea: 'frost', picks: { labels: 'pointer', life: 0, idle: true } })
  const ui = await w.mount()
  const before = await layer(ui)
  expect([isThaw(before), before.values]).toEqual([true, THAWED])
  await request($)
  await w.tick()
  expect(await layer(ui)).toEqual({ ...before, values: { ...THAWED, busy: 0.25 } })
  const question = await w.ask('q')
  await w.tick()
  expect(await layer(ui)).toEqual({ ...before, values: { ...THAWED, busy: 0.25, ask: 1 } })
  await question.answer()
  await endTurn($)
  await w.tick()
  expect(await layer(ui)).toEqual(before)
  await ui.unmount()
})

test('frost, labels at the pointer, its layer on: no extra label is written or read for', LONG, async ($, on) => {
  const w = await world($, on, { idea: 'frost', picks: { labels: 'pointer', extras: ['reset', 'five', 'tokens', 'breakdown', 'compact'] }, figures: told(50, 63, 16) })
  const before = w.seen.extraReads
  const now = await w.look()
  expect([isThaw(now), w.seen.extraReads - before]).toEqual([true, 0])
  expect(now.values).toEqual({ ...THAWED, context: 50 / 96.7, ctxTold: 50 })
  expect(now.source === atRest(w.drawing('frost', { withoutLabels: true, details: [] })), 'not the drawing without labels').toBe(true)
})

for (const [what, options, quiet] of [
  ['a demo on show', {}, ($: any) => command($, 'skyggn-demo', 'mixed')],
  ['usage off', { usage: false }, async () => {}],
] as [string, Record<string, boolean>, ($: any) => Promise<unknown>][]) {
  test(`frost, labels at the pointer, its layer on, with ${what}: it is told rest and neither percent, over the quiet ground`, { ...LONG, options }, async ($, on) => {
    const w = await world($, on, { idea: 'frost', picks: { labels: 'pointer', idle: true } })
    const ui = await w.mount()
    await request($)
    const question = await w.ask('q')
    await w.tick()
    await quiet($)
    // Reached: the poller saw the work and the question.
    expect(w.seen.pulses).toEqual([{ busy: 0.25, isAsking: true }])
    const now = await layer(ui)
    expect([isThaw(now), now.values]).toEqual([true, { busy: 0, context: 0, week: 0, ctxTold: -100, weekTold: -100, ask: 0, dwell: 1 }])
    expect(now.source === atRest(drawIdea('frost', dataOfShown({ windows: [] }, NOW), { ...OWN, withoutLabels: true })), 'not the quiet ground').toBe(true)
    await question.answer()
    await ui.unmount()
  })
}

test('each word of figures come reaches the figures as its seconds, over the very same Svg', LONG, async ($, on) => {
  const w = await world($, on, { picks: { labels: 'pointer' } })
  const pane = await foldOpen($)
  const first = await w.look()
  for (const [value, seconds] of [['quick', 0.3], ['slow', 3], ['normal', 1]] as const) {
    await drive($, pane, { do: 'dwell', value })
    expect(await w.look(), value).toEqual({ ...first, values: { ...first.values, dwell: seconds } })
  }
  expect(w.seen.themes).toEqual(['set rivers'])
  await pane.unmount()
})

test('while the figures play, with the layer off too, a layer counts as drawn: the pulse is written, a wait reaches them, and the work does not', LONG, async ($, on) => {
  const w = await world($, on, { picks: { labels: 'pointer', layer: 'off' } })
  const ui = await w.mount()
  const before = await layer(ui)
  await request($)
  await w.tick()
  expect(w.seen.pulses).toEqual([{ busy: 0.25, isAsking: false }])
  expect(await layer(ui)).toEqual(before)
  const question = await w.ask('q')
  await w.tick()
  expect(await layer(ui)).toEqual({ ...before, values: { ...before.values, ask: 1 } })
  await question.answer()
  await w.tick()
  expect([isFigures(before), await layer(ui)]).toEqual([true, before])
  await ui.unmount()
})

for (const [what, options, quiet] of [
  ['a demo on show', {}, ($: any) => command($, 'skyggn-demo', 'mixed')],
  ['usage off', { usage: false }, async () => {}],
] as [string, Record<string, boolean>, ($: any) => Promise<unknown>][]) {
  test(`labels at the pointer with ${what}: the figures are told no percent and no wait, over the quiet ground, which holds no label`, { ...LONG, options }, async ($, on) => {
    const w = await world($, on, { picks: { labels: 'pointer', dwell: 'slow' } })
    const ui = await w.mount()
    const question = await w.ask('q')
    await w.tick()
    await quiet($)
    // Reached: the poller saw the question.
    expect(w.seen.pulses).toEqual([{ busy: 0, isAsking: true }])
    const now = await layer(ui)
    expect([isFigures(now), apart(now)]).toEqual([true, { ctxSaid: 0, weekSaid: 0, ctxOn: 0, weekOn: 0, ask: 0, dwell: 3 }])
    expect(now.source === atRest(drawIdea('rivers', dataOfShown({ windows: [] }, NOW), { ...OWN, withoutLabels: true })), 'not the quiet ground').toBe(true)
    expect(/%<\/tspan>|sk-asked/.test(now.source)).toBe(false)
    await question.answer()
    await ui.unmount()
  })
}

for (const idea of IDEAS.filter(each => !hasFigures(each))) {
  test(`${idea}, labels at the pointer, which the figures do not play over: its own layer, told as at the labels' own place, or none at off`, LONG, async ($, on) => {
    const w = await world($, on, { idea, picks: { labels: 'pointer' } })
    const pane = await foldOpen($)
    const now = await w.look()
    expect(now.module?.endsWith(`/shade/${layerFor(idea, 'own')}.ts`), String(now.module)).toBe(true)
    expect(now.values).toEqual(restOf(idea))
    expect(now.source === atRest(w.drawing()), 'not the drawing with its labels').toBe(true)
    await drive($, pane, { do: 'layer', value: 'off' })
    const still = await w.look()
    expect([still.module, still.source === w.drawing()]).toEqual([undefined, true])
    await pane.unmount()
  })
}

// The loop above makes a case for each idea the figures do not play over. There is none today, and a case that is no
// longer made says nothing: so this says it. An idea that comes without figures turns it red, and has its case above.
test('labels at the pointer: the figures play over every idea, so none keeps its own layer there', () => {
  expect(IDEAS.filter(each => !hasFigures(each))).toEqual([])
})

// ---------- snow that gathers over fimbul ----------

const GATHER = { layer: 'gather' }
const isGather = (now: Drawn) => now.module?.endsWith('/shade/gather.ts') === true
// What it is told at 47% of the context and 63% of the week with nothing gathered and nothing picked but itself: the share
// its drawing without labels stands at, by steps of five, and the exact percents to write.
const GATHERED = { busy: 0, context: 45 / 96.7, ctxTold: 47, weekTold: 63, ask: 0, life: 1, dwell: 1, gathered: 0 }
// Some turns of the main loop, each with its request.
async function turns($: any, count: number) {
  for (let i = 0; i < count; i++) {
    await request($)
    await endTurn($)
  }
}

test('fimbul with snow that gathers: it plays over the drawing without labels, told nothing gathered in a new thread, then the turns as they end and the hours as they pass', LONG, async ($, on) => {
  const w = await world($, on, { idea: 'fimbul', picks: GATHER })
  await w.tick()
  const first = await w.look()
  expect([isGather(first), first.values]).toEqual([true, GATHERED])
  expect(first.source === atRest(w.drawing('fimbul', { withoutLabels: true })), 'not the drawing without labels').toBe(true)
  await turns($, 7)
  // Before the poller has kept them: what this load has counted is told too.
  expect((await w.look()).values).toEqual({ ...GATHERED, gathered: 2 })
  await w.tick()
  expect((await w.look()).values?.gathered).toBe(2)
  await w.open(31)
  // Two quarters of an hour, and the same turns.
  expect((await w.look()).values?.gathered).toBe(2 * 32 + 2)
})

for (const [what, picks, plays] of [
  ['the labels at the pointer', { labels: 'pointer', layer: 'gather' }, 'gather'],
  ['the labels at the top, three copies and every extra label', { labels: 'top', copies: 3, layer: 'gather', extras: ['reset', 'five', 'tokens', 'breakdown', 'compact'] }, 'gather'],
  ['the labels in the picture and one copy', { labels: 'own', copies: 1, layer: 'gather' }, 'gather'],
  ['its own layer, the labels at the pointer and three copies', { labels: 'pointer', layer: 'own', copies: 3 }, 'figures'],
  ['its own layer, the labels at the pointer and one copy', { labels: 'pointer', layer: 'own', copies: 1 }, 'figures'],
  ['the layer off and the labels at the pointer', { labels: 'pointer', layer: 'off' }, 'figures'],
] as [string, Record<string, unknown>, string][]) {
  test(`fimbul with ${what}: ${plays === 'gather' ? 'snow that gathers' : 'the figures alone'} over the drawing without labels at its own place, with the copies picked, and no extra label is read for`, LONG, async ($, on) => {
    const w = await world($, on, { idea: 'fimbul', picks })
    const before = w.seen.extraReads
    const now = await w.look()
    expect(w.seen.extraReads - before).toBe(0)
    expect(now.module?.endsWith(`/shade/${plays}.ts`), String(now.module)).toBe(true)
    const wanted = (copies: Picks['copies']) => atRest(w.drawing('fimbul', { withoutLabels: true, details: [], copies }))
    const copies = (picks.copies ?? 'auto') as Picks['copies']
    expect(now.source === wanted(copies), 'not the drawing without labels').toBe(true)
    // Reached: one copy and three are two drawings, since a narrow window shows the labels this one hides.
    expect(wanted(1) === wanted(3)).toBe(false)
  })
}

test('over frost a kept pick of snow that gathers is no layer: frost\'s own plays', LONG, async ($, on) => {
  const w = await world($, on, { idea: 'frost', picks: GATHER })
  const now = await w.look()
  expect([now.module?.endsWith('/shade/frost.ts'), now.values]).toEqual([true, restOf('frost')])
})

test('a /clear empties what is kept and the snow stays: no drawing on the way is told less than had gathered', LONG, async ($, on) => {
  const w = await world($, on, { idea: 'fimbul', picks: GATHER, others: [['T2', GATHER]], isReset: true })
  await w.tick()
  await turns($, 9)
  await w.tick()
  await w.open(16)
  expect((await w.look()).values?.gathered).toBe(32 + 3)
  w.clear('T2')
  const ui = await w.mount()
  const seen = [await layer(ui)]
  for (let i = 0; i < 4; i++) {
    await w.tick()
    await ui.drawn()
    seen.push(await layer(ui))
  }
  // For a moment, until the picks are loaded again, no layer may be drawn; one that is shows it all.
  expect(seen.filter(now => now.module !== undefined).map(now => now.values?.gathered).filter(told => told !== 32 + 3)).toEqual([])
  expect(isGather(seen.at(-1)!)).toBe(true)
  await ui.unmount()
})

for (const [name, picks] of [['its own layer', {}], ['snow that gathers', GATHER]] as [string, Record<string, unknown>][]) {
  test(`fimbul with ${name}: a quarter of an hour that is kept ${name === 'its own layer' ? 'draws no backdrop again, and is not read for it' : 'draws it again once, told the new step'}`, LONG, async ($, on) => {
    const w = await world($, on, { idea: 'fimbul', picks })
    const ui = await w.mount()
    for (let i = 0; i < 3; i++) await w.tick()
    await turns($, 1)
    for (let i = 0; i < 2; i++) await w.tick()
    const [draws, reads, kept] = [w.seen.shownReads, w.seen.gatheredReads, w.seen.counts.length]
    await w.open(16)
    await ui.drawn()
    // Reached: it was written once.
    expect(w.seen.counts.slice(kept)).toEqual([{ minutes: 15, turns: 1 }])
    const isShown = name !== 'its own layer'
    expect(w.seen.shownReads - draws).toBe(isShown ? 1 : 0)
    // The poller's own write reads it once.
    expect(w.seen.gatheredReads - reads).toBe(isShown ? 2 : 1)
    const now = await layer(ui)
    expect([isGather(now), now.values?.gathered]).toEqual([isShown, isShown ? 32 : undefined])
    await ui.unmount()
  })
}

test('with usage off snow that gathers is told neither percent and nothing gathered, and the count goes on', { ...LONG, options: { usage: false } }, async ($, on) => {
  const w = await world($, on, { idea: 'fimbul', picks: GATHER })
  await w.tick()
  await turns($, 9)
  await w.tick()
  const now = await w.look()
  expect([isGather(now), now.values]).toEqual([true, { ...GATHERED, context: 0, ctxTold: -100, weekTold: -100 }])
  expect(w.seen.counts.at(-1)).toEqual({ minutes: 0, turns: 9 })
})

test('with a demo on show snow that gathers is told nothing gathered; once it is wiped, all that had', LONG, async ($, on) => {
  const w = await world($, on, { idea: 'fimbul', picks: GATHER })
  await w.tick()
  await turns($, 9)
  await w.tick()
  await command($, 'skyggn-demo', 'mixed')
  const under = await w.look()
  expect([isGather(under), under.values?.gathered, under.values?.ctxTold]).toEqual([true, 0, -100])
  await command($, 'skyggn-demo', 'off')
  expect((await w.look()).values?.gathered).toBe(3)
})

test('what an earlier load kept is told from the first drawing, part by part with what this load counts', LONG, async ($, on) => {
  const w = await world($, on, { idea: 'fimbul', picks: GATHER, keptGathered: { minutes: 200, turns: 2 } })
  expect((await w.look()).values?.gathered).toBe(13 * 32)
  await turns($, 7)
  // Before the poller keeps it: seven turns here against two there, and 200 minutes there against none here.
  expect((await w.look()).values?.gathered).toBe(13 * 32 + 2)
  await w.tick()
  await turns($, 1)
  await w.tick()
  // No write lowers either.
  expect(w.seen.counts.map(({ minutes }) => minutes >= 200)).toEqual(w.seen.counts.map(() => true))
  expect(w.seen.counts.at(-1)!.turns).toBeGreaterThanOrEqual(8)
  await w.open(11)
  expect((await w.look()).values?.gathered).toBeGreaterThanOrEqual(14 * 32 + 2)
})

// ---------- when nothing is told, and when nothing is written ----------

test('a demo on show tells the layer rest and neither level, though a turn is at work, a question is open and it keeps moving; the dial stands', LONG, async ($, on) => {
  const w = await world($, on, { picks: { idle: true, life: 1 } })
  const ui = await w.mount()
  await request($)
  const question = await w.ask('q')
  await w.tick()
  expect((await layer(ui)).values).toEqual({ ...REST, busy: 0.25, ask: 1, life: 1 })
  await command($, 'skyggn-demo', 'mixed')
  expect((await layer(ui)).values).toEqual({ ...NOTHING, life: 1 })
  await w.tick()
  expect((await layer(ui)).values).toEqual({ ...NOTHING, life: 1 })
  await command($, 'skyggn-demo', 'off')
  expect((await layer(ui)).values).toEqual({ ...REST, busy: 0.25, ask: 1, life: 1 })
  await question.answer()
  await ui.unmount()
})

test('with usage off the layer is told rest and neither level, though a turn is at work, a question is open and it keeps moving', { ...LONG, options: { usage: false } }, async ($, on) => {
  const w = await world($, on, { picks: { idle: true } })
  const ui = await w.mount()
  await request($)
  const question = await w.ask('q')
  await w.tick()
  // Reached: the poller saw both.
  expect(w.seen.pulses).toEqual([{ busy: 0.25, isAsking: true }])
  const now = await layer(ui)
  expect(now.values).toEqual(NOTHING)
  expect(now.source === atRest(w.drawing()) && !now.source.includes('47%')).toBe(true)
  await question.answer()
  await ui.unmount()
})

test('the poller writes no pulse while skyggn is off, the backdrop is off or another mod\'s backdrop is drawn, and does once rivers is drawn again', LONG, async ($, on) => {
  // An idea the list does not name is given no layer, which is what the hook goes by. One of the ideas is asked below
  // while there is one with none.
  expect(layerFor('moss' as Idea, 'own')).toBe(undefined)
  const none = bareIdea()
  const w = await world($, on)
  const pane = await foldOpen($)
  // Before the first drawing no layer is known to be drawn.
  await request($)
  await w.tick()
  expect(w.seen.pulses.length).toBe(0)
  await w.look()
  await w.tick()
  expect(w.seen.pulses.length).toBe(1)
  let isAtWork = true
  // The main turn ends or begins, three seconds go by, and the pulses written since are counted.
  const written = async () => {
    const before = w.seen.pulses.length
    await (isAtWork ? endTurn($) : request($))
    isAtWork = !isAtWork
    for (let n = 0; n < 3; n++) await w.tick()
    return w.seen.pulses.length - before
  }
  expect(await written()).toBe(1)
  const ways: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
    ['skyggn off', () => command($, 'skyggn', 'off'), () => command($, 'skyggn', 'on')],
    ['the backdrop off', () => drive($, pane, { do: 'backdrop', scene: 'off' }), () => drive($, pane, { do: 'backdrop', scene: 'rivers' })],
    ...(none ? [['an idea with no layer', async () => { await drive($, pane, { do: 'backdrop', scene: none }); await w.look(none) }, () => drive($, pane, { do: 'backdrop', scene: 'rivers' })] as [string, () => Promise<unknown>, () => Promise<unknown>]] : []),
    ['another mod\'s backdrop', async () => { const other = await w.mount('dunes', 'made-up'); await other.unmount() }, () => drive($, pane, { do: 'backdrop', scene: 'rivers' })],
  ]
  for (const [what, off, back] of ways) {
    await off()
    expect(await written(), what).toBe(0)
    await back()
    await w.look()
    // What went on meanwhile is written, or, where it is back as it was, the next change is.
    await w.tick()
    expect(await written(), `${what}, then back`).toBe(1)
  }
  await pane.unmount()
})

test('the poller writes no pulse while the layer is off by the thread\'s pick, and does in a thread whose layer is its own', LONG, async ($, on) => {
  const w = await world($, on, { picks: { layer: 'off' }, others: [['T2', {}]], isReset: true })
  expect((await w.look()).module).toBe(undefined)
  await request($)
  await spawnReal($, 'one')
  await w.ask('q')
  for (let n = 0; n < 5; n++) await w.tick()
  expect(w.seen.writes.includes('pulse')).toBe(false)
  w.clear('T2')
  await w.tick()
  expect((await w.look()).module !== undefined).toBe(true)
  await request($)
  await w.tick()
  expect(w.seen.pulses).toEqual([{ busy: 0.25, isAsking: false }])
})

test('with every theme set refused, a Backdrop asked for all the same is told rest, not the pulse kept from before', LONG, async ($, on) => {
  const w = await world($, on, { isThemeRefused: true, keptPulse: { busy: 0.75, isAsking: true } })
  // Reached: the start asked for the theme.
  expect(w.seen.themes).toEqual(['set rivers'])
  await w.look()
  await w.tick()
  expect((await w.look()).values).toEqual(REST)
  expect(w.seen.pulses).toEqual([{ busy: 0, isAsking: false }])
})

test('another mod\'s backdrop, then rivers asked for again with nothing picked between: the turn that ended meanwhile is over', LONG, async ($, on) => {
  const w = await world($, on)
  await w.look()
  await request($)
  await w.tick()
  expect((await w.look()).values).toEqual({ ...REST, busy: 0.25 })
  const other = await w.mount('dunes', 'made-up')
  await other.unmount()
  await endTurn($)
  await w.look()
  await w.tick()
  expect((await w.look()).values).toEqual(REST)
})

// The kit loads the mod once a test, so an earlier load is stood in for by what it left: its pulse, kept in the state,
// beside a load that remembers no turn.
test('a load that finds the pulse of one before it in mid-turn says rest from its first tick with a layer drawn, until the main loop\'s next request', LONG, async ($, on) => {
  const w = await world($, on, { keptPulse: { busy: 0.75, isAsking: true } })
  await w.tick()
  // Nothing is written before the Backdrop is drawn; its first drawing shows what was kept.
  expect(w.seen.pulses).toEqual([])
  expect((await w.look()).values).toEqual({ ...REST, busy: 0.75, ask: 1 })
  await w.tick()
  expect(w.seen.pulses).toEqual([{ busy: 0, isAsking: false }])
  expect((await w.look()).values).toEqual(REST)
  for (let n = 0; n < 5; n++) await w.tick()
  expect((await w.look()).values).toEqual(REST)
  await request($)
  await w.tick()
  expect((await w.look()).values).toEqual({ ...REST, busy: 0.25 })
})

// Every draw of the pane and of the band reads the cards, and so does each tick, once; the Backdrop never does.
test('a pulse that changed draws neither the pane nor the band', LONG, async ($, on) => {
  const w = await world($, on)
  const pane = await $.ui.mount(paneOn('desktop'))
  const band = await $.ui.mount(bandOn('desktop'))
  const ui = await w.mount()
  const reads = async (what: () => Promise<unknown>) => {
    const before = w.seen.cardReads
    await what()
    for (const drawn of [pane, band, ui]) await drawn.drawn()
    return w.seen.cardReads - before
  }
  await reads(w.tick)
  const idle = await reads(w.tick)
  await request($)
  const busy = await reads(w.tick)
  expect(w.seen.pulses.length).toBe(1)
  expect((await layer(ui)).values?.busy).toBe(0.25)
  expect(busy).toBe(idle)
  // Reached: a figure that moved draws them, and is counted so.
  expect((await reads(async () => { await w.tell(told(80, 63)); await w.tick() })) > idle).toBe(true)
  for (const drawn of [pane, band, ui]) await drawn.unmount()
})
