// What makes each layer of the hologram change, and what never does: a step changes the picture
// alone; a tool call, a tick and a second drawing of the same moment change nothing; an agent
// coming, going or changing state changes the picture and the hover layer; the floor changes only
// when work starts or stops, with the look, and with the motion row. The still floor and the
// working one, line by line.
import { expect, test } from 'claude-code/testing'

import { hologramLayers, joinLayers, lookOf, PICTURE_BUILT_IN, shownTime } from '../mod/hooks/register'
import type { HologramLayers, PaletteName, PictureSet } from '../mod/hooks/register'
import { engine, start } from './harness'

const SECOND = 1000
const MINUTE = 60 * SECOND
const QUIET = 3 * MINUTE

const spawn = ($: any, description: string, more: object = {}) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...more,
  })
// Each step carries 110 tokens.
const steps = new Map<string, number>()
async function step($: any, agentId: string) {
  const index = steps.get(agentId) ?? 0
  steps.set(agentId, index + 1)
  for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index, model: 'claude-sonnet-5-5', messageCount: 3, agentId })) void _
}
const end = ($: any, agentId: string, reason: string) =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: reason === 'aborted', reason })
const toolOf = ($: any, agentId: string) => $.tool.call({ tool: 'Read', file_path: '/x', agentId })
const shell = ($: any, description: string) => $.tool.call({ tool: 'Bash', command: 'sleep 9', description, run_in_background: true })
const notify = ($: any, id: string, status: string) =>
  $.prompt.submit({ text: `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n<summary>x</summary>\n</task-notification>`, wait: false, origin: { kind: 'task-notification' } })

// What the engine last wrote of the cards, the runs and the tasks, as the pane reads them.
function heldState(on: any): { cards: Record<string, any>; runs: Record<string, any>; tasks: Record<string, any> } {
  const held = { cards: {}, runs: {}, tasks: {} } as Record<'cards' | 'runs' | 'tasks', Record<string, any>>
  for (const key of ['cards', 'runs', 'tasks'] as const) {
    on('state.set', { plugin: 'skyggn', key }, (_: any, e: any, next: any) => {
      // A tagged value crosses as { shape, value }.
      held[key] = typeof e.value?.shape === 'string' && 'value' in e.value ? e.value.value : e.value
      return next(e)
    })
  }
  return held
}

// The layers the pane draws at this moment, from what is held, as the pane draws them.
function drawer(on: any, clock: any) {
  const held = heldState(on)
  return (set: PictureSet = PICTURE_BUILT_IN, palette: PaletteName = 'grid'): HologramLayers => {
    const now = clock.now()
    const byStart = (a: any, b: any) => a.startedAt - b.startedAt
    const list = Object.values(held.cards).filter((c: any) => c.spawned).sort(byStart) as any[]
    return hologramLayers(list, Object.values(held.runs).sort(byStart) as any[], Object.values(held.tasks).sort(byStart) as any[], now, QUIET, false, lookOf(palette), shownTime(now), set)
  }
}

const KINDS = ['floor', 'picture', 'hover'] as const
type Kind = (typeof KINDS)[number]

// Each look at the layers after an event: which changed, by the event's cause. A second drawing
// of the same moment is the same, byte for byte, at every look.
function watcher(draw: () => HologramLayers) {
  let last = draw()
  const seen: { cause: string; changed: Kind[] }[] = []
  return {
    seen,
    look(cause: string): Kind[] {
      const now = draw()
      const again = draw()
      for (const kind of KINDS) expect(again[kind] === now[kind], `${cause}: a second drawing changed the ${kind}`).toBe(true)
      const changed = KINDS.filter(kind => now[kind] !== last[kind])
      seen.push({ cause, changed })
      last = now
      return changed
    },
    // Each cause, with how many looks after it changed each layer.
    byCause(): Record<string, string> {
      const out: Record<string, Record<Kind | 'looks', number>> = {}
      for (const { cause, changed } of seen) {
        const kind = cause.split(' ')[0] ?? cause
        const row = (out[kind] ??= { looks: 0, floor: 0, picture: 0, hover: 0 })
        row.looks++
        for (const k of changed) row[k]++
      }
      return Object.fromEntries(Object.entries(out).map(([k, r]) => [k, `${r.looks} looks: floor ${r.floor}, picture ${r.picture}, hover ${r.hover}`]))
    },
  }
}

// A made-up order of events, the same at every run.
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

// ---------- a step, a tool call, a tick ----------

for (const crew of [1, 8]) {
  test(`with ${crew === 1 ? 'one agent' : `${crew} agents`} at work for two minutes, a step changes the picture alone, and a tool call or a tick changes nothing`, { timeoutMs: 30_000 }, async ($, on) => {
    const { clock } = engine(on)
    const draw = drawer(on, clock)
    await start($, 'desktop')
    const w = watcher(() => draw())
    const names = Array.from({ length: crew }, (_, i) => `agent-${i}`)
    // The first to come starts the work: the floor changes with it, and only with it.
    for (const [i, name] of names.entries()) {
      await spawn($, name)
      expect(w.look(`spawn ${name}`), name).toEqual(i === 0 ? ['floor', 'picture', 'hover'] : ['picture', 'hover'])
    }
    const rand = seeded(crew)
    let moved = 0
    for (let t = 0; t < 120; t++) {
      const who = names[Math.floor(rand() * crew)] ?? ''
      const roll = rand()
      if (roll < 0.45) {
        await step($, who)
        const changed = w.look(`step ${who}`)
        expect(changed.filter(k => k !== 'picture'), `a step of ${who} at ${t} s`).toEqual([])
        if (changed.includes('picture')) moved++
      } else if (roll < 0.8) {
        await toolOf($, who)
        expect(w.look(`tool ${who}`), `a tool call of ${who} at ${t} s`).toEqual([])
      }
      await clock.advance(SECOND)
      expect(w.look('tick'), `the tick at ${t} s`).toEqual([])
    }
    // The steps did move the picture: what is drawn is no still image.
    expect(moved > 10, `${moved} steps moved the picture`).toBe(true)
    // They end one by one: the last to end stops the work, and the floor with it.
    for (const [i, name] of names.entries()) {
      await end($, name, 'answer')
      expect(w.look(`end ${name}`), name).toEqual(i === crew - 1 ? ['floor', 'picture', 'hover'] : ['picture', 'hover'])
    }
  })
}

test('in a nested family, each coming, going and change of state changes the picture and the hover layer, the floor only as work starts and stops', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  const draw = drawer(on, clock)
  await start($, 'desktop')
  const w = watcher(() => draw())
  const both = ['picture', 'hover']
  await spawn($, 'lead')
  expect(w.look('spawn lead')).toEqual(['floor', 'picture', 'hover'])
  await spawn($, 'scout', { parentAgentId: 'lead' })
  expect(w.look('spawn scout')).toEqual(both)
  await spawn($, 'digger', { parentAgentId: 'scout' })
  expect(w.look('spawn digger')).toEqual(both)
  for (const name of ['lead', 'scout', 'digger', 'digger', 'scout']) {
    await step($, name)
    expect(w.look(`step ${name}`).filter(k => k !== 'picture'), name).toEqual([])
  }
  // A failure.
  await end($, 'digger', 'error')
  expect(w.look('end digger')).toEqual(both)
  // The lead falls silent while the scout works: at the quiet moment, and only then.
  let quietAt = 0
  for (let t = 1; t <= 200; t++) {
    if (t % 20 === 0) {
      await step($, 'scout')
      expect(w.look('step scout').filter(k => k !== 'picture')).toEqual([])
    }
    await clock.advance(SECOND)
    const changed = w.look('tick')
    if (changed.length) {
      expect([quietAt, changed], `the tick at ${t} s`).toEqual([0, both])
      quietAt = t
    }
  }
  expect(quietAt > 170 && quietAt <= 181, `quiet at ${quietAt} s`).toBe(true)
  // A tool call from the quiet one brings it back: an expected change.
  await toolOf($, 'lead')
  expect(w.look('tool lead')).toEqual(both)
  // A background task's call puts its chip down, and its end changes the chip.
  await shell($, 'job-1')
  expect(w.look('task job-1')).toEqual(both)
  await notify($, 'job-1', 'completed')
  expect(w.look('task-end job-1')).toEqual(both)
  // A workflow and its agent come; the agent ends.
  await $.tool.call({ tool: 'Workflow', name: 'sweep', tool_use_id: 'tu-sweep' })
  await spawn($, 'sweep-1', { tool_use_id: 'tu-sweep', workflow: { runId: 'wf_sweep', agentIndex: 1 } })
  expect(w.look('run sweep')).toEqual(both)
  await end($, 'sweep-1', 'answer')
  expect(w.look('end sweep-1')).toEqual(both)
  // The last two end: the work stops.
  await end($, 'scout', 'answer')
  expect(w.look('end scout')).toEqual(both)
  await end($, 'lead', 'answer')
  expect(w.look('end lead')).toEqual(['floor', 'picture', 'hover'])
})

// Ninety-one steps: too much for a busy machine in a test's usual five seconds.
test('when the tallest passes the measure the picture changes, and the floor and the hover layer stay as they were', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  const draw = drawer(on, clock)
  await start($, 'desktop')
  await spawn($, 'tall')
  await spawn($, 'short')
  await step($, 'short')
  const w = watcher(() => draw())
  const levelsOf = (svg: string) => [...svg.matchAll(/class="lv">([^<]*)</g)].map(m => m[1]).join(' ')
  // 91 steps of 110 tokens: past 10,000 at the last.
  for (let k = 1; k <= 91; k++) {
    await step($, 'tall')
    expect(w.look(`step ${k}`).filter(c => c !== 'picture'), `step ${k}`).toEqual([])
    if (k === 90) expect(levelsOf(draw().picture)).toBe('10k 2k 500')
  }
  expect(levelsOf(draw().picture)).toBe('20k 5k 1k')
  expect(w.seen.at(-1)?.changed).toEqual(['picture'])
})

// ---------- an hour of ticks ----------

// An hour of the refresh's ticks: too much for a busy machine in a test's usual five seconds.
test('over an hour of ticks with agents and tasks running, no layer changes but at the quiet moment, once', { timeoutMs: 60_000 }, async ($, on) => {
  // The session lists both agents as running, so neither is taken for gone.
  const { clock } = engine(on, () => ['north', 'south'].map(id => ({ id, status: 'running', description: id, type: 'general-purpose' })))
  const draw = drawer(on, clock)
  await start($, 'desktop')
  await spawn($, 'north')
  await spawn($, 'south', { parentAgentId: 'north' })
  await step($, 'north')
  await step($, 'south')
  await shell($, 'job-1')
  await shell($, 'job-2')
  await notify($, 'job-2', 'completed')
  const w = watcher(() => draw())
  const started = clock.now()
  const changes: { at: number; changed: Kind[] }[] = []
  for (let t = 0; t < 720; t++) {
    await clock.advance(5 * SECOND)
    const changed = w.look('tick')
    if (changed.length) changes.push({ at: clock.now() - started, changed })
  }
  // Once: the two fall quiet together, past the quiet limit, and the work stops with them.
  expect(changes.map(c => c.changed)).toEqual([['floor', 'picture', 'hover']])
  expect(changes[0]!.at > QUIET && changes[0]!.at <= QUIET + 5 * SECOND, `${changes[0]?.at}`).toBe(true)
})

// ---------- the floor ----------

// The floor with nothing at work, or with the motion off: the ground's 17 rays from the horizon,
// and its eight lines, deeper ones nearer and brighter.
const STILL_LINES = [
  '<line x1="201.0" y1="97" x2="-60.0" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="204.6" y1="97" x2="-23.8" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="208.3" y1="97" x2="12.5" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="211.9" y1="97" x2="48.8" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="215.5" y1="97" x2="85.0" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="219.1" y1="97" x2="121.3" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="222.8" y1="97" x2="157.5" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="226.4" y1="97" x2="193.8" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="230.0" y1="97" x2="230.0" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="233.6" y1="97" x2="266.3" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="237.3" y1="97" x2="302.5" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="240.9" y1="97" x2="338.8" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="244.5" y1="97" x2="375.0" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="248.1" y1="97" x2="411.3" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="251.8" y1="97" x2="447.5" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="255.4" y1="97" x2="483.8" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="259.0" y1="97" x2="520.0" y2="206" class="grid" opacity="0.16"/>',
  '<line x1="12" x2="448" y1="98.7" y2="98.7" class="grid" opacity="0.12"/>',
  '<line x1="12" x2="448" y1="103.8" y2="103.8" class="grid" opacity="0.17"/>',
  '<line x1="12" x2="448" y1="112.3" y2="112.3" class="grid" opacity="0.21"/>',
  '<line x1="12" x2="448" y1="124.3" y2="124.3" class="grid" opacity="0.25"/>',
  '<line x1="12" x2="448" y1="139.6" y2="139.6" class="grid" opacity="0.29"/>',
  '<line x1="12" x2="448" y1="158.3" y2="158.3" class="grid" opacity="0.34"/>',
  '<line x1="12" x2="448" y1="180.5" y2="180.5" class="grid" opacity="0.38"/>',
  '<line x1="12" x2="448" y1="206.0" y2="206.0" class="grid" opacity="0.42"/>',
]

// The lines and the rings a floor holds, in order.
const linesOf = (floor: string) => floor.match(/<line [^>]*\/>/g) ?? []
const ringsOf = (floor: string) => floor.match(/<ellipse class="ring[^>]*\/>/g) ?? []

test('the still floor holds its 25 lines as written here, and no ring and no flow', async ($, on) => {
  const { clock } = engine(on)
  const draw = drawer(on, clock)
  await start($, 'desktop')
  // Nobody there.
  const empty = draw().floor
  expect(linesOf(empty)).toEqual(STILL_LINES)
  expect(ringsOf(empty)).toEqual([])
  expect(/flow|ring|@keyframes|animation|<animate|<set\b/i.test(empty)).toBe(false)
  // At work, with the motion off: the same floor.
  await spawn($, 'one')
  await spawn($, 'two')
  await step($, 'two')
  expect(draw({ ...PICTURE_BUILT_IN, motion: false }).floor).toBe(empty)
  for (const scale of [true, false]) for (const count of ['all', 'fresh'] as const) expect(draw({ motion: false, scale, count }).floor).toBe(empty)
  // A crew that has finished: the same floor again.
  await end($, 'one', 'answer')
  await end($, 'two', 'error')
  expect(draw().floor).toBe(empty)
})

test('the working floor flows nine lines, the first from the horizon unseen, and spreads three rings, each resting unseen', async ($, on) => {
  const { clock } = engine(on)
  const draw = drawer(on, clock)
  await start($, 'desktop')
  await spawn($, 'one')
  const floor = draw().floor
  const lines = linesOf(floor)
  // The rays as on the still floor; then nine lines that flow.
  expect(lines.slice(0, 17)).toEqual(STILL_LINES.slice(0, 17))
  const flowing = lines.slice(17)
  expect(flowing.length).toBe(9)
  expect(flowing.every(line => line.includes('class="grid flow" style="--d:') && /style="--d:[\d.]+px;--o:[\d.]+"/.test(line))).toBe(true)
  // The first at the horizon, unseen at rest; the other eight where the still lines stand, as bright.
  const at = (line: string) => [/ y1="([\d.]+)"/.exec(line)?.[1], / opacity="([\d.]+)"\/>$/.exec(line)?.[1]].map(Number)
  expect(at(flowing[0] ?? '')).toEqual([97, 0])
  flowing.slice(1).forEach((line, i) => expect(at(line), line).toEqual(at(STILL_LINES[17 + i] ?? '')))
  // Three rings, each resting unseen until its turn.
  const rings = ringsOf(floor)
  expect(rings.length).toBe(3)
  rings.forEach((ring, k) => {
    expect(ring.startsWith(`<ellipse class="ring ring-${k}" `), ring).toBe(true)
    expect(ring.endsWith(' opacity="0"/>'), ring).toBe(true)
  })
})

test('the floor stays as it is while agents come, step, end and fall quiet as long as one works, and changes as work starts or stops, with the look and with the motion', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  const draw = drawer(on, clock)
  await start($, 'desktop')
  const still = draw().floor
  await spawn($, 'one')
  const working = draw().floor
  expect(working === still).toBe(false)
  // Another crew at work, any size, any tokens, any failure among them: the same floor.
  const seen = new Set<string>()
  for (const name of ['two', 'three', 'four']) {
    await spawn($, name)
    await step($, name)
    seen.add(draw().floor)
  }
  await end($, 'two', 'error')
  seen.add(draw().floor)
  await end($, 'three', 'answer')
  seen.add(draw().floor)
  // Falling quiet while another works: still the same.
  for (let t = 0; t < 200; t += 20) {
    await step($, 'four')
    await clock.advance(20 * SECOND)
    seen.add(draw().floor)
  }
  expect([...seen]).toEqual([working])
  // The look and the motion row change it.
  expect(draw(PICTURE_BUILT_IN, 'paper').floor === working).toBe(false)
  expect(draw({ ...PICTURE_BUILT_IN, motion: false }).floor).toBe(still)
  // The scale and the count leave it as it is.
  for (const scale of [true, false]) for (const count of ['all', 'fresh'] as const) expect(draw({ motion: true, scale, count }).floor).toBe(working)
  // The work stops.
  await end($, 'four', 'answer')
  expect(draw().floor === working).toBe(false)
  expect(joinLayers(draw()).includes('class="grid flow"')).toBe(false)
})
