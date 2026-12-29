// Random walks over the backdrop's layer, on Claude Code 2.1.330 and later: the look fold's rows pressed, and turns,
// agents, questions, figures, demos, starts and seconds fed in any order. After every act the Backdrop is held to a
// model kept here, apart from the hook: its Svg is the drawing of what stands, and the numbers its layer is told are
// worked out from that same picture and from what the last second found at work. A small layer picked is told the work and
// the wait at most, over the ideas of its list. With the labels at the pointer that is
// the figures over a drawing without labels, where the list lets them play, and their numbers, or over frost with its
// layer on its second layer there and that one's. Over fimbul with snow that gathers picked it is that layer over a drawing
// without labels, wherever they are picked, told the turns that ended too. Then the picks of a thread and a default
// that hold none of the layer's keys, or bad ones. The kit plays no shader. The file type-checks on 2.1.318's types too,
// which name no Shader: what a test takes of one is typed by `Drawn`.
import { expect, test } from 'claude-code/testing'

import { drawIdea, IDEAS } from '../mod/hooks/look'
import type { Idea, Pair } from '../mod/hooks/look'
import type { Copies, Data, Place } from '../mod/hooks/look/kit'
import { LOOK_FOLD } from '../mod/hooks/scenarios'
import type { Act } from '../mod/hooks/scenarios'
import { atRest, hasLayer, layerFor, valuesOf } from '../mod/hooks/shade'
import type { LayerPick } from '../mod/hooks/shade'
import { askedIds, backdropProps, command, drive, engine, gathersAt, hasFigures, homeOf, keyed, OWN_SHADES, paneOn, playsAt, secondAt, SMALL_SHADES, spawnReal, start, store } from './harness'

const SECOND = 1000
const KEY = 'look-picks-1'
const DEFAULT = 'look-default-1'
const LONG = { timeoutMs: 60_000, options: { quietMinutes: 30 } }
const PLACES: Place[] = ['own', 'foot', 'top', 'split']
const COPIES: Copies[] = ['auto', 1, 2, 3]
const SMALL = Object.keys(SMALL_SHADES) as (keyof typeof SMALL_SHADES)[]
const SECONDS = { quick: 0.3, normal: 1, slow: 3 }

/** The layer's file and its numbers, both left out where no Shader is drawn, and the Svg's text. */
type Drawn = { module?: string; values?: Record<string, number>; source: string }
/** The context and the week in percent, each left out where the session tells none. */
type Levels = readonly [number | undefined, number | undefined]
const LEVELS: Levels[] = [[47, 63], [50, 50], [51, 50], [85, 90], [15, 10], [undefined, 50], [50, undefined], [undefined, undefined], [0, 0], [100, 100], [30, 5], [98, 12]]

/** The figures as the engine tells them. No window names its reset, so no drawing writes one. */
const told = ([context, week]: Levels) => ({
  startedAt: 1000,
  context: { window: 1_000_000, ...(context === undefined ? {} : { tokens: context * 10_000, percent: context }) },
  rateLimits: week === undefined ? [] : [{ kind: 'seven_day', percentUsed: week }],
  cost: { usd: 1 },
})
const dataAt = ([context, week]: Levels): Data => ({ ...(context === undefined ? {} : { context }), parts: [], windows: week === undefined ? [] : [{ kind: 'seven_day', used: week }], agents: [], workflows: 0, history: [] })

/** What a picture is made from; `isBare` where the figures play over it, which then holds no label. */
type Made = { idea: Idea; levels: Levels; place: Place; copies: Copies; colors?: string; isBare?: boolean }
const pictures = new Map<string, string>()
function pictureOf({ idea, levels, place, copies, colors = 'own', isBare = false }: Made): string {
  const name = JSON.stringify([idea, levels[0] ?? 'none', levels[1] ?? 'none', place, copies, colors, isBare])
  const pair: Pair = colors === 'own' ? 'own' : { stronger: colors }
  const made = pictures.get(name) ?? drawIdea(idea, dataAt(levels), { place, copies, pair, ...(isBare ? { withoutLabels: true } : { details: ['reset'] }) })
  pictures.set(name, made)
  return made
}

/** The numbers a layer is told of a picture: its context against the 96.7% it compacts at (plumb's as it is), its week as it is. */
const numbersOf = ({ idea, levels: [context, week], place, copies }: Made, live: { busy: number; ask: number; life: number }) => ({
  context: Math.min(1, (context ?? 0) / (idea === 'plumb' ? 100 : 96.7)),
  week: (week ?? 0) / 100,
  ctxOn: context === undefined ? 0 : 1,
  weekOn: week === undefined ? 0 : 1,
  labels: (place === 'own' ? homeOf(idea) : PLACES.indexOf(place)) + (copies === 3 ? 4 : 0),
  ...live,
})

/**
 * The numbers the figures are told of a picture: its percents as they are written, a wait, and how long the pointer rests.
 * How the drawing gives way is the list's own word, which spec `shade` holds.
 */
const saidOf = ({ idea, levels, place, copies }: Made, live: { ask: number; dwell: number }) => ({
  ctxSaid: levels[0] ?? 0,
  weekSaid: levels[1] ?? 0,
  ctxOn: levels[0] === undefined ? 0 : 1,
  weekOn: levels[1] === undefined ? 0 : 1,
  gives: valuesOf('figures', dataAt(levels), { place, copies }, { busy: 0, isAsking: false, life: 'auto', isMoving: false }, idea).gives!,
  // Over fimbul alone their pocket is filled with the ground it lies on.
  fills: idea === 'fimbul' ? 1 : 0,
  ...live,
})

/** A percent as the drawing without labels stands at it: by fives from 5 to 90, and exact under and over them. */
const byFives = (percent: number) => (percent < 5 || percent > 90 ? percent : Math.round(percent / 5) * 5)
/**
 * The numbers frost's second layer at the pointer is told of a picture: the shares that picture stands at, the percents as
 * they are written, -100 for one not told, how much is at work, a wait, and how long the pointer rests.
 */
const thawedOf = ({ levels: [context, week] }: Made, live: { busy: number; ask: number; dwell: number }) => ({
  context: Math.min(1, byFives(context ?? 0) / 96.7),
  week: byFives(week ?? 0) / 100,
  ctxTold: context ?? -100,
  weekTold: week ?? -100,
  ...live,
})

/**
 * The numbers snow that gathers is told of a picture: the context's share that picture stands at, the percents as they are
 * written, what goes on and what is picked, and the turns that ended, a step for each three. No walk lasts a quarter of an
 * hour, so no hours are among them.
 */
const gatheredOf = ({ levels: [context, week] }: Made, turns: number, live: { busy: number; ask: number; life: number; dwell: number }) => ({
  context: Math.min(1, byFives(context ?? 0) / 96.7),
  ctxTold: context ?? -100,
  weekTold: week ?? -100,
  gathered: Math.floor(turns / 3),
  ...live,
})

/** What is wrong with a drawing, given the picture wanted and the numbers of its layer, or none where no layer is drawn. */
function faultsOf(now: Drawn, wanted: Made, numbers?: Record<string, number>): string[] {
  const picture = pictureOf(wanted)
  const names = Object.keys({ ...numbers, ...now.values }).sort()
  return [
    ...(now.source === (numbers ? atRest(picture) : picture) ? [] : [`the Svg is not the drawing of ${JSON.stringify(wanted)}`]),
    ...((now.module !== undefined) === (numbers !== undefined) ? [] : [`the layer is ${now.module ?? 'not there'}`]),
    ...names.filter(name => now.values?.[name] !== numbers?.[name]).map(name => `${name} is ${now.values?.[name]}, not ${numbers?.[name]}`),
  ]
}

async function layerNow($: any, idea: Idea): Promise<Drawn> {
  const ui = await $.ui.mount({ plugin: 'skyggn', surface: 'desktop', component: 'Backdrop', requestId: 'backdrop', props: backdropProps(idea) })
  const shader = await ui.find({ type: 'Shader' })
  const svg = await ui.find({ type: 'Svg' })
  await ui.unmount()
  return { ...(shader ? { module: shader.props.module, values: shader.props.values } : {}), source: String(svg?.props.source) }
}

// A session on Desktop. Its tools answer at once, but a question (AskUserQuestion), which stays open until it is answered.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function world(on: any, held: Record<string, unknown>) {
  let figures = told([47, 63])
  const { clock } = engine((name: string, ...rest: unknown[]) => (name === 'tool.call' ? undefined : on(name, ...rest)))
  const answers = new Map<string, () => void>()
  let reached = () => {}
  on('tool.call', (_: any, e: any) => {
    if (e.tool !== 'AskUserQuestion') return { result: {} }
    return new Promise(resolve => {
      answers.set(e.tool_use_id, () => resolve({ result: {} }))
      reached()
    })
  })
  on('session.usage', () => ({ value: figures }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  on('theme.set', () => ({ value: { isDrawn: true } }))
  on('theme.clear', () => ({ value: { isDrawn: false } }))
  store(on, held)
  askedIds(on)
  return {
    tick: () => clock.advance(SECOND),
    tell: async ($: any, levels: Levels) => {
      figures = told(levels)
      await $.session.measure({ context: figures.context, rateLimits: figures.rateLimits, cost: figures.cost, changed: ['context', 'rateLimits'] })
    },
    /** Opens a question, done once the tool has it; gives what answers it and waits for the call's end. */
    ask: async ($: any, name: string, agentId?: string) => {
      const isOpen = new Promise<void>(resolve => {
        reached = resolve
      })
      const question = { question: `${name}?`, header: name, options: [{ label: 'one', description: 'x' }, { label: 'two', description: 'y' }], multiSelect: false }
      const ended: Promise<unknown> = $.tool.call({ tool: 'AskUserQuestion', questions: [question], tool_use_id: name, ...(agentId ? { agentId } : {}) }).catch(() => undefined)
      await isOpen
      return async () => {
        answers.get(name)?.()
        await ended
      }
    },
  }
}

/** A plain run of numbers from 0 to 1, from a seed. */
const dice = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}

const ACTS = ['idea', 'layer', 'layer', 'life', 'life', 'idle', 'labels', 'labels', 'dwell', 'copies', 'copies', 'colors', 'figures', 'figures', 'figures', 'second', 'second', 'second', 'second', 'request', 'request', 'end', 'spawn', 'spawn', 'agent-end', 'agent-end', 'ask', 'ask', 'answer', 'demo', 'start', 'off-and-on'] as const

// Twelve walks that mostly stand over rivers, three over frost, which has a second layer at the pointer, and three over
// fimbul, over which snow that gathers may be picked.
for (const [seed, home] of Array.from({ length: 18 }, (_, i) => [i + 1, i < 12 ? 'rivers' : i < 15 ? 'frost' : 'fimbul'] as const)) {
  test(`walk ${seed}${home === 'rivers' ? '' : `, mostly over ${home}`}: whatever is pressed and goes on, the Svg is the drawing of what stands and the layer is told what that Svg is made from`, LONG, async ($, on) => {
    // A walk over fimbul starts with the snow picked and the labels at the pointer, which the rows reach only by way of
    // another idea.
    const first = home === 'fimbul' ? { layer: 'gather', labels: 'pointer' } as const : undefined
    const w = world(on, { [KEY]: [['T1', { backdrop: home, ...first }]] })
    const roll = dice(seed * 7919)
    const pick = <T,>(list: readonly T[]): T => list[Math.floor(roll() * list.length)] as T
    // What stands: the picks, the figures, the demo, and what goes on; `pulse` is what the last second found while the
    // layer was drawn.
    const now = {
      idea: home as Idea | 'off', layer: (first?.layer ?? 'own') as LayerPick, life: 'auto' as 'auto' | number, isMoving: false, place: (first?.labels ?? 'own') as Place | 'pointer', dwell: 'normal' as keyof typeof SECONDS, copies: 'auto' as Copies, colors: 'own',
      levels: [47, 63] as Levels, isDemo: false, isAtWork: false, agents: new Set<string>(), pulse: { busy: 0, ask: 0 }, turns: 0,
    }
    const questions = new Map<string, { answer: () => Promise<void>; isWait: boolean }>()
    const trail: string[] = []
    const seen = { layers: 0, small: 0, figures: 0, seconds: 0, snow: 0, snowAtPointer: 0, still: 0, busy: new Set<number>(), asks: 0, demos: 0 }
    let made = 0

    await start($, 'desktop')
    const pane = await $.ui.mount(paneOn('desktop'))
    await drive($, pane, { do: 'open', id: LOOK_FOLD })
    const press = (act: Act) => drive($, pane, act)
    // Whether the figures play; the small layer picked or the idea's own, if one is drawn; and whether its rows stand at all.
    // Snow that gathers brings the figures itself, wherever the labels are picked, and its rows are those of an own layer.
    const isSnow = () => gathersAt(now.idea, now.layer)
    const isSaid = () => now.idea !== 'off' && now.place === 'pointer' && hasFigures(now.idea) && !isSnow()
    const played = () => (now.idea === 'off' || isSaid() ? undefined : layerFor(now.idea, now.layer))
    const isPlayed = () => played() !== undefined
    const canPlay = () => now.idea !== 'off' && !isSaid() && hasLayer(now.idea)
    // Whether the layer's own row stands: also at the pointer, over an idea with a second layer there.
    const canPick = () => canPlay() || (now.idea !== 'off' && isSaid() && secondAt(now.idea) !== undefined)
    // The small layer picked, where it plays over the idea. A small layer has no movement to pick, and snowfall alone one
    // that goes on.
    const small = () => {
      const name = played()
      return name === undefined ? undefined : SMALL.find(each => each === name)
    }
    const hasLife = () => isPlayed() && !small()
    const hasIdle = () => isPlayed() && (small() ?? 'snowfall') === 'snowfall'

    // Whether the idea's own layer was drawn at work, at a wait and under a demo, and pictures without it, small layers and
    // the figures too, over frost its second layer at the pointer, and over fimbul snow with turns in it, at both picks of
    // the labels: a walk goes on until it was, for 400 acts at most.
    const hasReached = () => seen.layers >= 30 && seen.small > 0 && seen.figures > 0 && (home !== 'frost' || seen.seconds > 0) && (home !== 'fimbul' || (seen.snow > 0 && seen.snowAtPointer > 0)) && seen.busy.size >= 3 && seen.asks > 0 && seen.demos > 0 && seen.still > 0
    for (let step = 0; step < 120 || (step < 400 && !hasReached()); step++) {
      // A demo, which quiets all the rest, is wiped again after a few acts. A walk that starts on picks of its own is looked
      // at there first.
      let what: string = first && step === 0 ? 'second' : now.isDemo && roll() < 0.25 ? 'demo' : pick(ACTS)
      // A row that does not stand is pressed by no one: an idea is picked, the layer is turned on, or the labels are placed,
      // in its place.
      if (now.idea === 'off' && ['layer', 'life', 'idle', 'labels', 'dwell', 'copies', 'colors'].includes(what)) what = 'idea'
      if (isSnow() && ['labels', 'copies'].includes(what)) what = 'layer'
      if (isSaid() ? ['life', 'idle', 'copies', ...(canPick() ? [] : ['layer'])].includes(what) : what === 'dwell' && !isSnow()) what = 'labels'
      if (what === 'layer' ? !canPick() : !canPlay() && ['life', 'idle'].includes(what)) what = 'idea'
      if ((what === 'life' && !hasLife()) || (what === 'idle' && !hasIdle())) what = 'layer'
      let said = ''
      if (what === 'idea') {
        now.idea = pick([home, home, home, home, ...IDEAS, 'off'] as const)
        said = now.idea
        await press({ do: 'backdrop', scene: now.idea })
      } else if (what === 'layer') {
        // The menu offers a small layer over an idea of its list alone, and snow that gathers over fimbul; one kept from
        // another idea stays kept.
        now.layer = now.layer === 'off' ? 'own' : pick([...(now.idea === 'fimbul' ? ['gather', 'gather'] as const : []), 'own', 'own', 'off', ...SMALL.filter(name => now.idea !== 'off' && SMALL_SHADES[name].over.includes(now.idea))])
        said = now.layer
        await press({ do: 'layer', value: now.layer })
      } else if (what === 'life') {
        now.life = pick(['auto', 0, 0.5, 1, 1.5, 2] as const)
        said = String(now.life)
        await press({ do: 'life', value: said })
      } else if (what === 'idle') {
        now.isMoving = !now.isMoving
        said = String(now.isMoving)
        await press({ do: 'switch', what: 'idle', on: now.isMoving })
      } else if (what === 'labels') {
        now.place = pick([...PLACES, 'pointer', 'pointer'] as const)
        said = now.place
        await press({ do: 'labels', place: now.place })
      } else if (what === 'dwell') {
        now.dwell = pick(['quick', 'normal', 'slow'] as const)
        said = now.dwell
        await press({ do: 'dwell', value: now.dwell })
      } else if (what === 'copies') {
        now.copies = pick(COPIES)
        said = String(now.copies)
        await press({ do: 'copies', value: said })
      } else if (what === 'colors') {
        now.colors = pick(['own', 'lit'])
        said = now.colors
        await press({ do: 'colors', value: now.colors })
      } else if (what === 'figures') {
        now.levels = pick(LEVELS)
        said = now.levels.join(' ')
        await w.tell($, now.levels)
      } else if (what === 'second') {
        await w.tick()
        if (isPlayed() || isSaid()) now.pulse = { busy: Math.min(1, ((now.isAtWork ? 1 : 0) + now.agents.size) / 4), ask: [...questions.values()].some(q => q.isWait) ? 1 : 0 }
      } else if (what === 'request') {
        now.isAtWork = true
        for await (const _ of $.turn.step({ turnId: 'main', index: 0, model: 'claude-opus-5-5', messageCount: 3 })) void _
      } else if (what === 'end') {
        // Only a turn that made a request counts.
        if (now.isAtWork) now.turns++
        now.isAtWork = false
        for (const question of questions.values()) question.isWait = false
        const reason = pick(['answer', 'aborted'] as const)
        said = reason
        await $.turn.complete({ turnId: 'main', answer: '', durationMs: 1, isAborted: reason === 'aborted', reason })
      } else if (what === 'spawn') {
        said = `a${++made}`
        now.agents.add(said)
        await spawnReal($, said)
      } else if (what === 'agent-end') {
        said = pick([...now.agents]) ?? 'none'
        if (now.agents.delete(said)) await $.turn.complete({ turnId: `t-${said}`, agentId: said, answer: '', durationMs: 1, isAborted: false, reason: 'answer' })
      } else if (what === 'ask') {
        // The main turn's, or an agent's own, which is no wait.
        const by = roll() < 0.3 ? pick([...now.agents]) : undefined
        said = `q${++made}${by ? ` by ${by}` : ''}`
        questions.set(said, { answer: await w.ask($, `q${made}`, by), isWait: by === undefined })
      } else if (what === 'answer') {
        said = pick([...questions.keys()]) ?? 'none'
        await questions.get(said)?.answer()
        questions.delete(said)
      } else if (what === 'demo') {
        now.isDemo = !now.isDemo
        said = now.isDemo ? 'mixed' : 'off'
        await command($, 'skyggn-demo', said)
        // A demo loaded or wiped shuts the folds.
        if (keyed(await pane.drawn(), 'look-idea') === undefined) await press({ do: 'open', id: LOOK_FOLD })
      } else if (what === 'start') {
        await start($, 'desktop')
      } else {
        // While skyggn is off nothing of what goes on is written, however long.
        await command($, 'skyggn', 'off')
        await w.tick()
        await command($, 'skyggn', 'on')
      }
      trail.push(`${what} ${said}`.trim())
      const after = () => `step ${step}, after ${trail.slice(-10).join(' | ')}`

      // The rows stand exactly where there is a layer to pick, and the figures' in their place where those play.
      const tree = await pane.drawn()
      const rows = ['look-idea', 'look-layer-pick', 'look-life-pick', 'look-idle-on', 'look-pointer-note', 'look-dwell-pick', 'look-copies-pick'].map(key => keyed(tree, key) !== undefined)
      const wantedRows = [true, canPick(), hasLife(), hasIdle(), isSaid() || isSnow(), isSaid() || isSnow(), now.idea !== 'off' && !isSaid() && !isSnow()]
      if (rows.join() !== wantedRows.join()) throw new Error(`the rows stand ${rows.join()}, not ${wantedRows.join()}: ${after()}`)

      if (now.idea === 'off') continue
      const drawn = await layerNow($, now.idea)
      const wanted: Made = { idea: now.idea, levels: now.isDemo ? [undefined, undefined] : now.levels, place: now.place === 'pointer' || isSnow() ? 'own' : now.place, copies: now.copies, colors: now.colors, isBare: isSaid() || isSnow() }
      // The snow is told what an own layer is told of the work and the dial, and what the figures are told of the wait.
      if (isSnow()) {
        const live = { busy: now.isDemo ? 0 : Math.max(now.pulse.busy, now.isMoving ? 0.1 : 0), ask: now.isDemo ? 0 : now.pulse.ask, life: now.life === 'auto' ? 1 : now.life, dwell: SECONDS[now.dwell] }
        const faults = faultsOf(drawn, wanted, gatheredOf(wanted, now.isDemo ? 0 : now.turns, live))
        if (!drawn.module?.endsWith('/shade/gather.ts') || faults.length > 0) throw new Error(`${drawn.module}, ${faults.join('; ')}: ${after()}`)
        if (now.turns >= 3 && !now.isDemo) seen.snow++
        if (now.place === 'pointer') seen.snowAtPointer++
        continue
      }
      const layer = played()
      // Whatever its dial, its layer's pick and the work, the figures are told only what they draw and the wait. Over frost
      // with its layer on its second layer plays, which is told how much is at work too, and never more for keep moving.
      if (isSaid()) {
        const there = playsAt(now.idea, now.layer)
        const live = { ask: now.isDemo ? 0 : now.pulse.ask, dwell: SECONDS[now.dwell] }
        const faults = faultsOf(drawn, wanted, there === 'thaw' ? thawedOf(wanted, { busy: now.isDemo ? 0 : now.pulse.busy, ...live }) : saidOf(wanted, live))
        if (!drawn.module?.endsWith(`/shade/${there}.ts`) || faults.length > 0) throw new Error(`${drawn.module}, ${faults.join('; ')}: ${after()}`)
        if (there === 'thaw') seen.seconds++
        seen.figures++
        continue
      }
      // A small layer is told the work and the wait at most, and the ring nothing.
      const picked = small()
      if (picked) {
        const work = now.isDemo ? 0 : Math.max(now.pulse.busy, picked === 'snowfall' && now.isMoving ? 0.1 : 0)
        const faults = faultsOf(drawn, wanted, picked === 'ring' ? {} : { busy: work, ask: now.isDemo ? 0 : now.pulse.ask })
        if (!drawn.module?.endsWith(`/shade/${picked}.ts`) || faults.length > 0) throw new Error(`${picked} is ${drawn.module}, ${faults.join('; ')}: ${after()}`)
        seen.small++
        continue
      }
      const live = now.isDemo ? { busy: 0, ask: 0 } : { busy: Math.max(now.pulse.busy, layer && now.isMoving ? OWN_SHADES[layer]!.idle : 0), ask: now.pulse.ask }
      const faults = faultsOf(drawn, wanted, layer && numbersOf(wanted, { ...live, life: now.life === 'auto' ? OWN_SHADES[layer]!.start : now.life }))
      if (layer && !drawn.module?.endsWith(`/shade/${now.idea}.ts`)) faults.push(`${now.idea}'s own layer is ${drawn.module}`)
      if (faults.length > 0) throw new Error(`${faults.join('; ')}: ${after()}`)
      if (layer) {
        seen.layers++
        seen.busy.add(live.busy)
        seen.asks += live.ask
        if (now.isDemo) seen.demos++
      } else seen.still++
    }
    expect(hasReached(), JSON.stringify({ ...seen, busy: [...seen.busy] })).toBe(true)
    for (const { answer } of questions.values()) await answer()
    await pane.unmount()
  })
}

// ---------- picks and a default from before the layer's keys, and bad ones ----------

const OLD = { backdrop: 'rivers', labels: 'top', copies: 3 }
const KEPT: [string, Record<string, unknown>, { isPlayed: boolean; life: number; busy: number }][] = [
  ['with none of the layer\'s keys', {}, { isPlayed: true, life: 2, busy: 0 }],
  ['with a bad value at each', { layer: 'snow', life: 3, idle: 'yes' }, { isPlayed: true, life: 2, busy: 0 }],
  ['with a bad type at each', { layer: true, life: '1', idle: 1 }, { isPlayed: true, life: 2, busy: 0 }],
  ['with nothing at each', { layer: null, life: null, idle: null }, { isPlayed: true, life: 2, busy: 0 }],
  ['with a bad layer beside a good dial', { layer: 'its own', life: 0.5, idle: true }, { isPlayed: true, life: 0.5, busy: 0.1 }],
  ['with a bad dial beside a good layer', { layer: 'off', life: 'lots', idle: true }, { isPlayed: false, life: 2, busy: 0.1 }],
]
for (const [what, more, { isPlayed, life, busy }] of KEPT) {
  const wantedAt = (levels: Levels, picks: { place: Place; copies: Copies }): Made => ({ idea: 'rivers', levels, ...picks })
  const check = (now: Drawn, wanted: Made, plays: boolean, live: { life: number; busy: number }) => expect(faultsOf(now, wanted, plays ? numbersOf(wanted, { ask: 0, ...live }) : undefined)).toEqual([])
  const TOP = { place: 'top', copies: 3 } as const

  test(`a thread's picks ${what} draw right, before a start and after it`, LONG, async ($, on) => {
    // The state an earlier load left, which a load reads before its start does.
    let held: unknown = { ...OLD, ...more }
    let version = 1
    on('state.get', { plugin: 'skyggn', key: 'chosen' }, () => ({ value: { value: held, version } }))
    on('state.set', { plugin: 'skyggn', key: 'chosen' }, (_: any, e: any) => {
      held = e.value
      return { value: { isSet: true, version: ++version } }
    })
    world(on, { [KEY]: [['T1', { ...OLD, ...more }]] })
    check(await layerNow($, 'rivers'), wantedAt([undefined, undefined], TOP), isPlayed, { life, busy })
    await start($, 'desktop')
    check(await layerNow($, 'rivers'), wantedAt([47, 63], TOP), isPlayed, { life, busy })
  })

  test(`a default ${what} draws right, before a start and after it`, { ...LONG, options: { ...LONG.options, backdrop: 'rivers' } }, async ($, on) => {
    world(on, { [DEFAULT]: { ...OLD, ...more } })
    // Before the start no default is read: the options alone stand.
    check(await layerNow($, 'rivers'), wantedAt([undefined, undefined], { place: 'own', copies: 'auto' }), true, { life: 2, busy: 0 })
    await start($, 'desktop')
    check(await layerNow($, 'rivers'), wantedAt([47, 63], TOP), isPlayed, { life, busy })
  })
}
