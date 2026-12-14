// What the mod keeps and how it holds up: a string a model wrote is cleaned and cut where it
// enters, kept values carry a shape tag (the tasks none, as the version before kept them), the
// poller neither overlaps itself nor rejects, and a watcher that fails never stands in the way
// of the call it watched.
import { expect, mock, test } from 'claude-code/testing'

import { readTree } from '../mod/hooks/scenarios'
import type { Act } from '../mod/hooks/scenarios'
import type { Card, Demo, Run, Task } from '../mod/types'
import { bandOn, command, drive, keyed, laid, paneOn, start } from './harness'
import { paneLayers } from './picture-layers'

// What the engine beneath answers, so a test can tell its answer from any other.
const TOOL_ANSWER = { result: { from: 'the engine' } }
const STOP_ANSWER = { additionalContext: ['from the engine'] }
const END_ANSWER = { text: 'from the engine' }
const SPAWN_MODEL = 'claude-sonnet-5-5'
const OWN = "the engine's own"
// A background shell described so is one the engine ends with the agent that started it.
const ENDS_WITH_OWNER = 'ends with its owner'

// The longest SVG a surface draws. A longer one is refused, and the pane with it.
const SVG_LIMIT = 131_072

type World = { listed: number; tools: number; prompts: number; stops: number; spawns: number; steps: number; ends: number }

// What the test sets of the engine beneath: its agent list, what a workflow's launch answers,
// the model a spawn answers with, and a response as it streams: its chunks, and what happens
// between the last of them and the result.
type Beneath = { listed?: () => unknown; launch?: object; model?: string; chunks?: object[]; afterStream?: () => void }

// Stands in for the engine. Unlike the shared kit's, a background shell gets a task id whether
// or not it was described, an agent's id is its prompt, and the drawing beneath says whose it is.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any, options: Beneath = {}) {
  const clock = mock.clock(on, { now: 1_000_000 })
  const world: World = { listed: 0, tools: 0, prompts: 0, stops: 0, spawns: 0, steps: 0, ends: 0 }
  const toasts: string[] = []
  on('command.register', () => ({ value: { command: 'skyggn' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', (_: any, e: any) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('agent.list', () => {
    world.listed++
    return options.listed ? options.listed() : { value: [] }
  })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('tool.call', (_: any, e: any) => {
    world.tools++
    if (e.tool === 'Workflow') return { result: { status: 'async_launched', ...options.launch } }
    if (e.tool === 'Monitor') return { result: { taskId: `task-${world.tools}` } }
    if (e.run_in_background) return { result: { backgroundTaskId: `task-${world.tools}`, ...(e.description === ENDS_WITH_OWNER ? { backgroundEndsWithFinalResponse: true } : {}) } }
    return TOOL_ANSWER
  })
  on('prompt.submit', (_: any, e: any) => {
    world.prompts++
    return { text: e.text }
  })
  on('classic.Stop', () => {
    world.stops++
    return STOP_ANSWER
  })
  on('agent.spawn', (_: any, e: any) => {
    world.spawns++
    return { model: options.model ?? SPAWN_MODEL, agentId: e.prompt }
  })
  on('turn.step', async function* (_: any, e: any) {
    world.steps++
    for (const chunk of options.chunks ?? []) yield chunk
    options.afterStream?.()
    const usage = { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: e.model }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage }
  })
  on('turn.complete', () => {
    world.ends++
    return END_ANSWER
  })
  on('ui.render', ($: any, e: any) => {
    const { Box, Text } = $.ui.resolve(e)
    return <Box><Text>{OWN}</Text></Box>
  })
  return { clock, world, toasts }
}

type Key = 'cards' | 'runs' | 'tasks' | 'demo' | 'walk' | 'workflowNames'

// The mod's writes under one of its keys, seen from beneath it: the last value to land, the
// shape tag it landed under, and how many landed. While `isRefusing`, each write is refused
// instead, which fails the hook that made it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function writes(on: any, key: Key) {
  const seen = { value: undefined as any, shape: undefined as string | undefined, landed: 0, refused: 0, isRefusing: false }
  on('state.set', { plugin: 'skyggn', key }, (_: any, e: any, next: any) => {
    if (seen.isRefusing) {
      seen.refused++
      return { deny: 'refused by the test' }
    }
    // A tagged value crosses as { shape, value }.
    const isTagged = typeof e.value?.shape === 'string' && 'value' in e.value
    seen.shape = isTagged ? e.value.shape : undefined
    seen.value = isTagged ? e.value.value : e.value
    seen.landed++
    return next(e)
  })
  return seen
}

const spawn = ($: any, id: string, description: string, extra: object = {}) =>
  $.agent.spawn({
    prompt: id, description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...extra,
  })

const call = ($: any, input: object) => $.tool.call(input)

async function step($: any, agentId: string, model = SPAWN_MODEL) {
  for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index: 0, model, messageCount: 3, agentId })) void _
}

// One request of an agent's, read to its end: each chunk as it came, then what the chain answered.
async function stream($: any, agentId: string): Promise<{ chunks: unknown[]; result: unknown }> {
  const chunks: unknown[] = []
  const pieces = $.turn.step({ turnId: `t-${agentId}`, index: 0, model: SPAWN_MODEL, messageCount: 3, agentId })
  for (;;) {
    const piece = await pieces.next()
    if (piece.done) return { chunks, result: piece.value }
    chunks.push(piece.value)
  }
}

const complete = ($: any, agentId: string, reason = 'answer') =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: reason === 'aborted', reason })

const NOTICE = '<task-notification>\n<task-id>task-1</task-id>\n<status>failed</status>\n<summary>x</summary>\n</task-notification>'
const notify = ($: any) => $.prompt.submit({ text: NOTICE, wait: false, origin: { kind: 'task-notification' } })

// A command of the size a heredoc write runs to.
const HEREDOC = `cat > notes.txt <<'EOF'\n${'all work and no play\n'.repeat(2000)}EOF`

const BEL = '\u0007'
// A control character that is not whitespace: one of these in a drawing makes it invalid.
const CONTROL = /[\u0000-\u0008\u000e-\u001f\u007f-\u009f]/

// Longer than anything the mod keeps, with a control character, a newline and a tab in it.
const dirty = (word: string) => `${word}${BEL}\n\t${`${word} `.repeat(100)}`
// The same once cleaned, and what is kept of it at a length.
const cleaned = (word: string) => `${word} `.repeat(101).trim()
const cut = (s: string, n: number) => `${s.slice(0, n - 1)}…`

// Everything a drawing shows as text, its SVG included.
async function shown(ui: { drawn: () => Promise<unknown> }): Promise<string[]> {
  const seen = readTree(await ui.drawn())
  return [...seen.texts, seen.svg]
}

// ---------- strings a model wrote ----------

test('a 40,000-character command is kept as one short line, in the card and in every trace line', async ($, on) => {
  engine(on)
  const cards = writes(on, 'cards')
  await start($)
  await spawn($, 'a1', 'Write notes')
  for (let i = 0; i < 9; i++) await call($, { tool: 'Bash', command: `${i} ${HEREDOC}`, agentId: 'a1' })

  expect(HEREDOC.length).toBeGreaterThan(40_000)
  const card: Card = cards.value.a1
  expect(card.lastTool).toBe(cut(`Bash  8 cat > notes.txt <<'EOF' ${'all work and no play '.repeat(10)}`, 160))
  expect(card.lastTool).toHaveLength(160)
  expect(card.trace).toHaveLength(8)
  for (const line of card.trace) expect(line.length).toBeLessThanOrEqual(160)
})

test('a tool line is cut whole, the tool name counted', async ($, on) => {
  engine(on)
  const cards = writes(on, 'cards')
  await start($)
  await spawn($, 'a1', 'Read it')
  await call($, { tool: `mcp__${'server_'.repeat(30)}_read`, path: HEREDOC, agentId: 'a1' })
  const card: Card = cards.value.a1
  expect(card.lastTool).toHaveLength(160)
  expect(card.trace.map(line => line.length)).toEqual([160])
})

test('a tool line is one printable line: control characters go, and whitespace runs become one space', async ($, on) => {
  engine(on)
  const cards = writes(on, 'cards')
  await start($)
  await spawn($, 'a1', 'List it')
  await call($, { tool: 'Bash', command: 'ls\t-la \n\n /tmp\u0007\u001b[31m\u007f\u0085 now\r\n', agentId: 'a1' })
  const card: Card = cards.value.a1
  expect(card.lastTool).toBe('Bash  ls -la /tmp[31m now')
  expect(card.trace).toEqual(['Bash  ls -la /tmp[31m now'])
})

// U+FFFE and U+FFFF are no characters: no XML may hold either, and the hologram is XML.
test('the two code points no XML may hold are dropped from whatever a model wrote', async ($, on) => {
  engine(on)
  const cards = writes(on, 'cards')
  const tasks = writes(on, 'tasks')
  const runs = writes(on, 'runs')
  await start($, 'desktop')
  await call($, { tool: 'Workflow', tool_use_id: 'tu', name: 'night\ufffely\uffff audit' })
  await spawn($, 'a1', 'Fix\ufffe the\uffff build', { subagentType: 'Ex\uffffplore', workflow: { runId: 'wf_1', agentIndex: 1 } })
  await call($, { tool: 'Bash', command: 'make\ufffe all\uffff', agentId: 'a1' })
  await call($, { tool: 'Bash', command: 'npm\uffff run dev', run_in_background: true })

  const card: Card = cards.value.a1
  expect([card.label, card.type, card.lastTool]).toEqual(['Fix the build', 'Explore', 'Bash  make all'])
  expect(Object.values(tasks.value as Record<string, Task>).map(t => t.label)).toEqual(['npm run dev'])
  expect((runs.value.wf_1 as Run).name).toBe('nightly audit')

  const pane = await $.ui.mount(paneOn('desktop'))
  await pane.press({ key: 'ro-wf_1' })
  const texts = await shown(pane)
  expect(texts.includes(OWN), 'the engine drew its own pane').toBe(false)
  for (const kept of ['Fix the build', 'nightly audit', 'npm run dev']) expect(texts.some(t => t.includes(kept)), kept).toBe(true)
  expect(texts.filter(t => /[\ufffe\uffff]/.test(t))).toEqual([])
  await pane.unmount()
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`a label holding a control character still draws [${surface}]`, async ($, on) => {
    engine(on)
    await start($, surface)
    await spawn($, 'a1', 'Fix\u0007 the\u001b[1m build\u007f\u0085', { subagentType: 'Ex\u0007plore' })
    await call($, { tool: 'Bash', command: 'make\u0007 all', agentId: 'a1' })
    await call($, { tool: 'Bash', command: 'npm\u0007 run dev', run_in_background: true })

    const pane = await $.ui.mount(paneOn(surface))
    expect((await shown(pane)).includes(OWN), 'the engine drew its own pane').toBe(false)
    // The open row and its trace draw the type and the tool line too.
    await drive($, pane, { do: 'open', id: 'a1' })
    await drive($, pane, { do: 'trace', id: 'a1' })
    const texts = await shown(pane)
    expect(texts.includes(OWN), 'the engine drew its own pane').toBe(false)
    for (const kept of ['Fix the[1m build', 'make all', 'npm run dev']) expect(texts.some(t => t.includes(kept)), kept).toBe(true)
    expect(texts.filter(t => CONTROL.test(t))).toEqual([])
    await pane.unmount()

    const band = await $.ui.mount(bandOn(surface))
    expect(await band.find({ key: 'skyggn-band' })).toBeDefined()
    expect((await shown(band)).filter(t => CONTROL.test(t))).toEqual([])
    await band.unmount()
  })
}

test('an agent is kept under a clean label and type, cut to their lengths', async ($, on) => {
  engine(on)
  const cards = writes(on, 'cards')
  await start($)
  await spawn($, 'a1', dirty('audit'), { subagentType: dirty('explore') })
  const card: Card = cards.value.a1
  expect(card.label).toBe(cut(cleaned('audit'), 80))
  expect(card.label).toHaveLength(80)
  expect(card.type).toBe(cut(cleaned('explore'), 40))
  expect(card.type).toHaveLength(40)
})

test('a label that cleans to nothing gives way to the name, then the type', async ($, on) => {
  engine(on)
  const cards = writes(on, 'cards')
  await start($)
  await spawn($, 'a1', `${BEL} \n`, { name: 'scout' })
  await spawn($, 'a2', `${BEL} \n`, { name: '\t', subagentType: 'Explore' })
  expect(cards.value.a1.label).toBe('scout')
  expect(cards.value.a2.label).toBe('Explore')
})

test('a label that falls back to the agent type is cleaned and cut as a label is', async ($, on) => {
  engine(on)
  const cards = writes(on, 'cards')
  await start($)
  await spawn($, 'a1', `${BEL} \n`, { subagentType: dirty('explore') })
  const card: Card = cards.value.a1
  expect(card.label).toBe(cut(cleaned('explore'), 80))
  expect(card.label).toHaveLength(80)
  // The type itself is kept shorter.
  expect(card.type).toBe(cut(cleaned('explore'), 40))
})

test('a cut never leaves half a character', async ($, on) => {
  engine(on)
  const cards = writes(on, 'cards')
  await start($)
  // Cut where any other label is, this one would keep half the emoji: it goes whole.
  await spawn($, 'a1', `${'a'.repeat(78)}😀${'b'.repeat(10)}`)
  // One place earlier, both halves fit in front of the ellipsis.
  await spawn($, 'a2', `${'a'.repeat(77)}😀${'b'.repeat(10)}`)
  expect(cards.value.a1.label).toBe(`${'a'.repeat(78)}…`)
  expect(cards.value.a2.label).toBe(`${'a'.repeat(77)}😀…`)
})

test('a label and type adopted from the agent list are cleaned and cut', async ($, on) => {
  const { clock } = engine(on, { listed: () => ({ value: [{ id: 'a1', status: 'running', description: dirty('resumed'), type: dirty('explore') }] }) })
  const cards = writes(on, 'cards')
  await start($)
  await step($, 'a1')
  await clock.advance(1000)
  const card: Card = cards.value.a1
  expect(card.spawned).toBe(true)
  expect(card.label).toBe(cut(cleaned('resumed'), 80))
  expect(card.type).toBe(cut(cleaned('explore'), 40))
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`a model id is kept clean and cut to 200, from a spawn's answer and from a response [${surface}]`, { timeoutMs: 30_000 }, async ($, on) => {
    engine(on, { model: dirty('claude-opus-5-5') })
    const cards = writes(on, 'cards')
    await start($, surface)
    await spawn($, 'a1', 'Audit auth')
    // What a model id is kept as: far longer than a type or a stop reason, so its family word is not lost.
    expect((cards.value.a1 as Card).model).toBe(cut(cleaned('claude-opus-5-5'), 200))
    expect((cards.value.a1 as Card).model).toHaveLength(200)

    await spawn($, 'a2', 'Audit billing')
    await step($, 'a2', dirty('claude-haiku-5-5'))
    expect((cards.value.a2 as Card).model).toBe(cut(cleaned('claude-haiku-5-5'), 200))

    // Drawn where a row unfolds its model, the pane is still the mod's.
    const pane = await $.ui.mount(paneOn(surface))
    for (const id of ['a1', 'a2']) {
      await drive($, pane, { do: 'open', id })
      await drive($, pane, { do: 'trace', id })
    }
    const texts = await shown(pane)
    expect(texts.includes(OWN), 'the engine drew its own pane').toBe(false)
    expect(texts.some(t => t.includes(cut(cleaned('claude-haiku-5-5'), 200))), 'the id under the last call').toBe(true)
    expect(texts.filter(t => t === 'opus' || t === 'haiku').sort()).toEqual(['haiku', 'opus'])
    expect(texts.filter(t => CONTROL.test(t))).toEqual([])
    await pane.unmount()
  })
}

test('a background task is kept under a clean label of 120 characters, described or not', async ($, on) => {
  engine(on)
  const tasks = writes(on, 'tasks')
  await start($)
  await call($, { tool: 'Bash', command: 'sleep 9', description: dirty('serve'), run_in_background: true })
  await call($, { tool: 'Bash', command: dirty('sleep'), run_in_background: true })
  await call($, { tool: 'Bash', command: dirty('tail'), description: ` ${BEL}\n`, run_in_background: true })
  await call($, { tool: 'Monitor', command: 'tail -f x', description: dirty('watch'), timeout_ms: 1000 })
  const labels = Object.values(tasks.value as Record<string, Task>).map(t => t.label)
  expect(labels).toEqual(['serve', 'sleep', 'tail', 'watch'].map(word => cut(cleaned(word), 120)))
  for (const label of labels) expect(label).toHaveLength(120)
})

const WORKFLOW_NAMES: [string, object][] = [
  ['the call', { name: dirty('nightly') }],
  ['the script', { script: `export const meta = { name: '${`nightly${BEL} `.repeat(101)}' }` }],
  ['the script path', { scriptPath: `/tmp/workflows/${`nightly${BEL} `.repeat(101)}.js` }],
]
for (const [from, input] of WORKFLOW_NAMES) {
  test(`a workflow's name is cleaned and cut when it comes from ${from}`, async ($, on) => {
    engine(on)
    const runs = writes(on, 'runs')
    await start($)
    await call($, { tool: 'Workflow', tool_use_id: 'tu', ...input })
    await spawn($, 'w1', 'Audit auth', { workflow: { runId: 'wf_1', agentIndex: 1 } })
    const run: Run = runs.value.wf_1
    expect(run.name).toBe(cut(cleaned('nightly'), 60))
    expect(run.name).toHaveLength(60)
  })
}

for (const [from, input] of WORKFLOW_NAMES) {
  test(`a workflow's name is kept clean and cut from the moment of its call, when it comes from ${from}`, async ($, on) => {
    engine(on)
    const names = writes(on, 'workflowNames')
    await start($)
    await call($, { tool: 'Workflow', tool_use_id: 'tu', ...input })
    // No agent has been spawned, so no run has taken the name yet: this is the name as first kept.
    expect(names.value).toEqual({ tu: cut(cleaned('nightly'), 60) })
    expect(names.shape).toBeUndefined()
  })
}

test("a workflow's name is cleaned and cut when it comes from the launch's answer", async ($, on) => {
  engine(on, { launch: { taskId: 'task9', runId: 'wf_1', workflowName: dirty('nightly') } })
  const runs = writes(on, 'runs')
  await start($)
  await call($, { tool: 'Workflow', tool_use_id: 'tu', script: 'x' })
  const run: Run = runs.value.wf_1
  expect(run.name).toBe(cut(cleaned('nightly'), 60))
  expect(run.taskId).toBe('task9')
})

test('a workflow name an older version kept whole is cleaned and cut when a run takes it', async ($, on) => {
  engine(on)
  const runs = writes(on, 'runs')
  on('state.get', { plugin: 'skyggn', key: 'workflowNames' }, () => ({ value: { value: { tu: dirty('nightly') }, version: 1 } }))
  await start($)
  await spawn($, 'w1', 'Audit auth', { workflow: { runId: 'wf_1', agentIndex: 1 } })
  expect((runs.value.wf_1 as Run).name).toBe(cut(cleaned('nightly'), 60))
})

test('a run name an older version kept whole is cleaned and cut when a launch takes it', async ($, on) => {
  // The launch's answer names no workflow, so the name already kept for the run is the one taken.
  engine(on, { launch: { taskId: 'task9', runId: 'wf_1' } })
  // Stands in for the older version: the run's first write lands with its name whole.
  const landed: Run[] = []
  on('state.set', { plugin: 'skyggn', key: 'runs' }, (_: any, e: any, next: any) => {
    const held = e.value.value as Record<string, Run>
    const value = landed.length ? held : Object.fromEntries(Object.entries(held).map(([id, run]) => [id, { ...run, name: dirty('nightly') }]))
    landed.push(...Object.values(value))
    return next({ ...e, value: { ...e.value, value } })
  })
  await start($)
  await spawn($, 'w1', 'Audit auth', { workflow: { runId: 'wf_1', agentIndex: 1 } })
  expect(landed.map(run => run.name)).toEqual([dirty('nightly')])

  await call($, { tool: 'Workflow', tool_use_id: 'tu', script: 'x' })
  expect(landed).toHaveLength(2)
  expect(landed[1]).toMatchObject({ id: 'wf_1', name: cut(cleaned('nightly'), 60), taskId: 'task9' })
  expect(landed[1]?.name).toHaveLength(60)
})

test('what is typed to a demo agent is kept nowhere, and is cleaned and cut before the toast says it', async ($, on) => {
  const { toasts } = engine(on)
  const demo = writes(on, 'demo')
  await start($)
  const pane = await $.ui.mount(paneOn('terminal'))
  const acts: Act[] = [
    { do: 'demo', scenario: 'nested' }, { do: 'open', id: 'demo-plan' }, { do: 'compose', id: 'demo-plan' },
    { do: 'send', id: 'demo-plan', text: dirty('wrap') },
  ]
  for (const act of acts) await drive($, pane, act)

  // The demo keeps what was pressed, and on what: nothing of what was typed.
  expect((demo.value as Demo).log).toEqual(['message demo-plan'])
  // The toast says the call, on one clean line, with a hundred characters of it.
  expect(toasts).toEqual([`DEMO: nothing was sent. Would have called ${cut(`session.send to demo-plan: ${cleaned('wrap')}`, 100)}`])
  const texts = await shown(pane)
  expect(texts.includes(OWN), 'the engine drew its own pane').toBe(false)
  expect(texts).toContain('DEMO · nothing sent · message demo-plan')
  expect(texts.filter(t => CONTROL.test(t))).toEqual([])
  await pane.unmount()
})

// ---------- the hologram's size ----------

// Each of the hologram's three Svgs, and the three as one (as the phone draws them), drawn and under
// the limit of one Svg.
function underLimit(layers: { floor?: string; picture: string; hover?: string; joined: string }): void {
  for (const [name, source] of Object.entries({ floor: layers.floor, picture: layers.picture, hover: layers.hover, joined: layers.joined })) {
    expect(String(source ?? '').startsWith('<svg'), `the ${name} was not drawn`).toBe(true)
    expect(String(source).length, name).toBeLessThan(SVG_LIMIT)
  }
}

test('the hologram of 20 background tasks given 40,000-character commands stays under the SVG limit', async ($, on) => {
  engine(on)
  const tasks = writes(on, 'tasks')
  await start($, 'desktop')
  for (let i = 0; i < 20; i++) await call($, { tool: 'Bash', command: `${i} ${HEREDOC}`, run_in_background: true })
  expect(Object.keys(tasks.value)).toHaveLength(20)

  const pane = await $.ui.mount(paneOn('desktop'))
  underLimit(await paneLayers(pane, { layered: true }))
  await pane.unmount()
})

test('the fullest hologram of the longest names the mod keeps stays under the SVG limit', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  // Quotes are the worst case: each becomes six characters in the SVG.
  const quotes = '"'.repeat(500)
  for (let i = 0; i < 30; i++) {
    await call($, { tool: 'Workflow', tool_use_id: `tu-${i}`, name: quotes })
    await spawn($, `a${i}`, quotes, { tool_use_id: `tu-${i}`, workflow: { runId: `wf_${i}`, agentIndex: 1 }, ...(i ? { parentAgentId: `a${i - 1}` } : {}) })
    await call($, { tool: 'Bash', command: quotes, run_in_background: true })
  }

  const pane = await $.ui.mount(paneOn('desktop'))
  underLimit(await paneLayers(pane, { layered: true }))
  await pane.unmount()
})

// ---------- shape tags ----------

test('each kept value is written under its shape tag, and the tasks under none', async ($, on) => {
  engine(on)
  const seen = { cards: writes(on, 'cards'), runs: writes(on, 'runs'), tasks: writes(on, 'tasks'), demo: writes(on, 'demo'), walk: writes(on, 'walk') }
  await start($)
  await spawn($, 'w1', 'Audit auth', { workflow: { runId: 'wf_1', agentIndex: 1 } })
  await call($, { tool: 'Bash', command: 'sleep 9', run_in_background: true })
  await command($, 'skyggn-demo', 'mixed')
  await command($, 'skyggn-walkthrough')

  const tags = Object.fromEntries(Object.entries(seen).map(([key, w]) => [key, w.shape ?? 'none']))
  // The version before this one kept the tasks bare, and a tag would drop what it kept.
  expect(tags).toEqual({ cards: 'cards-3', runs: 'runs-1', tasks: 'none', demo: 'demo-1', walk: 'walk-1' })
  expect(Object.values(seen.tasks.value as Record<string, Task>).map(t => t.label)).toEqual(['sleep 9'])
})

// What the version before this one left under `tasks`: bare, each task with six fields. It is
// read as it stands until the mod's first write lands over it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function leftBare(on: any, value: Record<string, object>) {
  let isOver = false
  on('state.get', { plugin: 'skyggn', key: 'tasks' }, (_: any, e: any, next: any) => (isOver ? next(e) : { value: { value, version: 0 } }))
  on('state.set', { plugin: 'skyggn', key: 'tasks' }, (_: any, e: any, next: any) => {
    isOver = true
    return next(e)
  })
}

// A task is learned only from the answer to the call that started it. So a session upgraded
// while a shell or a monitor runs must find its tasks where the version before left them: a
// tag on a value kept with none would drop it, and their rows with it, for good.
test('tasks the version before kept, under no tag, are drawn once the session starts: the running and the ended', async ($, on) => {
  engine(on)
  const old = (id: string, kind: string, label: string, status: string, startedAt: number, endedAt = 0) => ({ id, kind, label, status, startedAt, endedAt })
  leftBare(on, {
    'task-1': old('task-1', 'shell', 'npm run dev', 'running', 400_000),
    watch: old('watch', 'monitor', 'Watch the deploy log', 'running', 880_000),
    build: old('build', 'shell', 'go build ./...', 'done', 500_000, 560_000),
    e2e: old('e2e', 'shell', 'npm run test:e2e', 'failed', 700_000, 940_000),
    lost: old('lost', 'shell', 'make docs', 'ended', 800_000, 830_000),
  })
  const tasks = writes(on, 'tasks')
  await start($)
  const pane = await $.ui.mount(paneOn('terminal'))
  const band = await $.ui.mount(bandOn('terminal'))
  const row = async (id: string) => laid(keyed(await pane.drawn(), `t-${id}`)).replace(/ +/g, ' ')

  expect(await shown(pane)).toContain('background tasks (5)')
  // The two that ended some other way than failing are folded under the tasks' finished line.
  await pane.press({ key: 'tasks-done-toggle' })
  expect(await row('task-1')).toBe('● npm run dev shell 10m stop')
  expect(await row('watch')).toBe('● Watch the deploy log monitor 2m stop')
  expect(await row('build')).toBe('✓ go build ./... shell 1m')
  expect(await row('e2e')).toBe('✕ npm run test:e2e shell 4m')
  expect(await row('lost')).toBe('□ make docs shell 30s')
  expect(laid(keyed(await band.drawn(), 'skyggn-band'))).toBe('◈ 2 tasks [ ✕ 1 task failed ]  [ open ]  [ clear ]')
  // Clean already, they were not written again.
  expect(tasks.landed).toBe(0)

  // They are kept on as any other: the shell's notification ends it, and all five are written.
  // The pane read them from what was left, not from the kit, so it is drawn again by hand.
  await notify($)
  await pane.redraw()
  expect(await row('task-1')).toBe('✕ npm run dev shell 10m')
  expect(tasks.shape).toBeUndefined()
  expect(Object.keys(tasks.value).sort()).toEqual(['build', 'e2e', 'lost', 'task-1', 'watch'])
  await pane.unmount()
  await band.unmount()
})

test('a demo kept by a version that knew no tags is not read, and the pane still draws', async ($, on) => {
  engine(on)
  // What such a version left behind: a demo that is on, its view without tasks, kept bare.
  const view = { cards: {}, runs: {}, open: [], deep: [], stateFilter: 'all', modelFilter: 'all', sortBy: 'started', confirming: '', composing: '' }
  const old = { scenario: 'mixed', frozenAt: 1, quietMs: 1, hideMs: 1, view, log: [] }
  on('state.get', { plugin: 'skyggn', key: 'demo' }, () => ({ value: { value: old, version: 1 } }))
  await start($)
  await spawn($, 'a1', 'Real work')
  const pane = await $.ui.mount(paneOn('terminal'))
  const texts = await shown(pane)
  expect(texts.includes(OWN), 'the engine drew its own pane').toBe(false)
  // A real agent shows only while no demo is on.
  expect(texts.some(t => t.includes('Real work'))).toBe(true)
  await pane.unmount()
})

// ---------- what an earlier version kept ----------

// The value of a write as it lands, with each item of it changed on its way down: the earlier
// version, which kept every string as it came.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function landing<T extends object>(on: any, key: Key, isOld: () => boolean, soil: (item: T) => T) {
  on('state.set', { plugin: 'skyggn', key }, (_: any, e: any, next: any) => {
    if (!isOld()) return next(e)
    // A tagged value crosses as { shape, value }. The tasks carry no tag, and cross as they are.
    const isTagged = typeof e.value?.shape === 'string' && 'value' in e.value
    const held = (isTagged ? e.value.value : e.value) as Record<string, T>
    const soiled = Object.fromEntries(Object.entries(held).map(([id, item]) => [id, soil(item)]))
    return next({ ...e, value: isTagged ? { ...e.value, value: soiled } : soiled })
  })
}

for (const surface of ['terminal', 'desktop'] as const) {
  test(`what an earlier version kept is cleaned and cut once, when a session starts [${surface}]`, async ($, on) => {
    engine(on)
    let isOld = true
    landing<Card>(on, 'cards', () => isOld, c => ({ ...c, label: dirty('audit'), type: dirty('explore'), model: dirty('claude-opus-5-5'), lastTool: `Bash  ${dirty('make')}`, trace: [`Read${BEL}  ${dirty('notes')}`, 'Grep  TODO'] }))
    landing<Run>(on, 'runs', () => isOld, r => ({ ...r, name: dirty('nightly') }))
    landing<Task>(on, 'tasks', () => isOld, t => ({ ...t, label: dirty('serve') }))
    const seen = { cards: writes(on, 'cards'), runs: writes(on, 'runs'), tasks: writes(on, 'tasks') }
    await start($, surface)
    await spawn($, 'w1', 'Audit auth', { workflow: { runId: 'wf_1', agentIndex: 1 } })
    await call($, { tool: 'Bash', command: 'npm run dev', run_in_background: true })
    // As that version left them: whole, with a control character in each.
    expect((seen.cards.value.w1 as Card).label).toBe(dirty('audit'))
    expect((seen.runs.value.wf_1 as Run).name).toBe(dirty('nightly'))
    expect(Object.values(seen.tasks.value as Record<string, Task>).map(t => t.label)).toEqual([dirty('serve')])

    // This version loads over it: the session starts again.
    isOld = false
    const before = { cards: seen.cards.landed, runs: seen.runs.landed, tasks: seen.tasks.landed }
    await start($, surface)
    const card: Card = seen.cards.value.w1
    expect([card.label, card.type, card.model]).toEqual([cut(cleaned('audit'), 80), cut(cleaned('explore'), 40), cut(cleaned('claude-opus-5-5'), 200)])
    // A tool line keeps its shape: the tool's name, two spaces, then the rest, on one clean line.
    expect(card.lastTool).toBe(cut(`Bash  ${cleaned('make')}`, 160))
    expect(card.trace).toEqual([cut(`Read  ${cleaned('notes')}`, 160), 'Grep  TODO'])
    expect((seen.runs.value.wf_1 as Run).name).toBe(cut(cleaned('nightly'), 60))
    expect(Object.values(seen.tasks.value as Record<string, Task>).map(t => t.label)).toEqual([cut(cleaned('serve'), 120)])
    // Everything else of each is as it was kept.
    expect(card).toMatchObject({ id: 'w1', runId: 'wf_1', spawned: true, status: 'running', startedAt: 1_000_000 })
    expect(seen.runs.value.wf_1).toMatchObject({ id: 'wf_1', startedAt: 1_000_000 })
    // One write each. What is clean already is not written again, at this start or the next.
    expect([seen.cards.landed, seen.runs.landed, seen.tasks.landed]).toEqual([before.cards + 1, before.runs + 1, before.tasks + 1])
    await start($, surface)
    expect([seen.cards.landed, seen.runs.landed, seen.tasks.landed]).toEqual([before.cards + 1, before.runs + 1, before.tasks + 1])

    // And the pane, which the engine took away from a label with a control character, is the mod's.
    const pane = await $.ui.mount(paneOn(surface))
    await pane.press({ key: 'ro-wf_1' })
    await drive($, pane, { do: 'open', id: 'w1' })
    await drive($, pane, { do: 'trace', id: 'w1' })
    const texts = await shown(pane)
    expect(texts.includes(OWN), 'the engine drew its own pane').toBe(false)
    expect(texts.filter(t => CONTROL.test(t))).toEqual([])
    expect(String(readTree(await pane.drawn()).svg).length).toBeLessThan(SVG_LIMIT)
    await pane.unmount()
  })
}

test('the commands are registered though what an earlier version kept cannot be cleaned', async ($, on) => {
  // Each of the mod's commands as it is registered, seen ahead of the kit's answer.
  const all = ['skyggn', 'skyggn-clear', 'skyggn-demo', 'skyggn-walkthrough', 'skyggn-grafana']
  const registered: string[] = []
  for (const name of all) {
    on('command.register', { name }, (_: any, e: any, next: any) => {
      registered.push(e.name)
      return next(e)
    })
  }
  const { clock, world } = engine(on)
  let isOld = true
  landing<Card>(on, 'cards', () => isOld, c => ({ ...c, label: dirty('audit') }))
  const cards = writes(on, 'cards')
  await start($)
  await spawn($, 'a1', 'Audit auth')
  expect((cards.value.a1 as Card).label).toBe(dirty('audit'))
  expect(registered).toEqual(all)

  // This version loads over it, and the write that would clean it is refused.
  isOld = false
  registered.length = 0
  cards.isRefusing = true
  await start($)
  cards.isRefusing = false
  expect(cards.refused).toBe(1)
  expect((cards.value.a1 as Card).label).toBe(dirty('audit'))
  // All five commands are there all the same, and so is the poller.
  expect(registered).toEqual(all)
  const asked = world.listed
  await clock.advance(1000)
  expect(world.listed).toBeGreaterThan(asked)

  // The next start cleans what that one could not.
  await start($)
  expect((cards.value.a1 as Card).label).toBe(cut(cleaned('audit'), 80))
})

// ---------- names every object has ----------

test('a tool named like something every object has is counted as any other', async ($, on) => {
  engine(on)
  const cards = writes(on, 'cards')
  await start($)
  await spawn($, 'a1', 'Odd tools')
  for (const tool of ['constructor', 'constructor', 'toString', 'valueOf', '__proto__', '__proto__', 'Bash']) await call($, { tool, command: 'ls', agentId: 'a1' })
  const card: Card = cards.value.a1
  expect(card.tools).toBe(7)
  expect(Object.entries(card.toolCounts).sort()).toEqual([['Bash', 1], ['__proto__', 2], ['constructor', 2], ['toString', 1], ['valueOf', 1]])

  const pane = await $.ui.mount(paneOn('terminal'))
  await drive($, pane, { do: 'open', id: 'a1' })
  await drive($, pane, { do: 'trace', id: 'a1' })
  const mix = (await shown(pane)).filter(t => /tools |×/.test(t)).join(' ')
  expect(mix).toMatch(/tools constructor×2 __proto__×2 toString×1 valueOf×1 Bash×1/)
  expect(mix).not.toMatch(/native code|object Object/)
  await pane.unmount()
})

test('an agent, a workflow and a task whose ids are names every object has are kept as any other', async ($, on) => {
  // The task's id is the engine's answer to the call that starts it.
  on('tool.call', { tool: 'Bash', description: 'odd task' }, () => ({ result: { backgroundTaskId: 'constructor' } }))
  engine(on, { launch: { taskId: 'task9', runId: '__proto__', workflowName: 'nightly' } })
  const seen = { cards: writes(on, 'cards'), runs: writes(on, 'runs'), tasks: writes(on, 'tasks') }
  await start($)
  await call($, { tool: 'Workflow', tool_use_id: 'toString', script: 'x' })
  await spawn($, 'constructor', 'Audit auth', { tool_use_id: 'toString', workflow: { runId: '__proto__', agentIndex: 1 } })
  await spawn($, '__proto__', 'Audit billing', { tool_use_id: 'valueOf', workflow: { runId: 'constructor', agentIndex: 1 } })
  for (const id of ['constructor', '__proto__']) {
    await step($, id)
    await call($, { tool: 'Bash', command: 'ls', agentId: id })
  }
  await call($, { tool: 'Bash', command: 'npm run dev', description: 'odd task', run_in_background: true })

  // Each agent has a card of its own, with its counters.
  const own = (held: object, id: string) => Object.getOwnPropertyDescriptor(held, id)?.value
  expect(own(seen.cards.value, 'constructor')).toMatchObject({ id: 'constructor', label: 'Audit auth', runId: '__proto__', steps: 1, tools: 1, input: 100, spawned: true })
  expect(own(seen.cards.value, '__proto__')).toMatchObject({ id: '__proto__', label: 'Audit billing', runId: 'constructor', steps: 1, tools: 1, input: 100, spawned: true })
  // Each run has a record of its own: the launched one under its name, the other under none it was given.
  expect(own(seen.runs.value, '__proto__')).toMatchObject({ id: '__proto__', name: 'nightly', taskId: 'task9', live: true })
  expect(own(seen.runs.value, 'constructor')).toMatchObject({ id: 'constructor', name: 'workflow' })
  expect(own(seen.tasks.value, 'constructor')).toMatchObject({ id: 'constructor', label: 'odd task', status: 'running' })

  // And each is drawn, stopped and ended as any other is.
  const pane = await $.ui.mount(paneOn('terminal'))
  const rows = async () => readTree(await pane.drawn()).keys.filter(key => /^(ro|ao|ts)-/.test(key)).sort()
  for (const key of ['ro-__proto__', 'ro-constructor']) await pane.press({ key })
  expect(await rows()).toEqual(['ao-__proto__', 'ao-constructor', 'ro-__proto__', 'ro-constructor', 'ts-constructor'])
  expect((await shown(pane)).filter(t => /native code|object Object|undefined|NaN/.test(t))).toEqual([])
  await pane.press({ key: 'ts-constructor' })
  await pane.press({ key: 'ty-constructor' })
  expect(own(seen.tasks.value, 'constructor')).toMatchObject({ status: 'stopped' })
  for (const id of ['constructor', '__proto__']) await complete($, id)
  expect([own(seen.cards.value, 'constructor').status, own(seen.cards.value, '__proto__').status]).toEqual(['done', 'done'])
  await pane.unmount()
})

// ---------- the poller ----------

test('the poller runs though a command could not be registered', async ($, on) => {
  // A name the engine has taken for a command of its own is refused.
  on('command.register', { name: 'skyggn-clear' }, () => ({ deny: 'a built-in has that name' }))
  const ended: string[] = []
  const { clock, world } = engine(on, { listed: () => ({ value: ended.map(id => ({ id, status: 'completed', description: id, type: 'general-purpose' })) }) })
  const cards = writes(on, 'cards')
  await start($)
  await spawn($, 'a1', 'Listed as over')
  await clock.advance(2000)
  expect(world.listed).toBe(2)
  // The session's list is still asked each second, and what it says still lands.
  ended.push('a1')
  await clock.advance(1000)
  expect(world.listed).toBe(3)
  expect((cards.value.a1 as Card).status).toBe('done')
})

// A reload starts the mod afresh, while the earlier module's timers run on for as long as any of
// its hooks is still at work: its poller stops at its next tick, and only the later one sweeps.
test('a poller stops once a later load of the mod has started its own', async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'a1', 'Works on')
  await clock.advance(3000)
  expect(world.listed).toBe(3)
  // Loaded again a moment later: its session starts anew.
  await start($)
  await clock.advance(5000)
  expect(world.listed).toBe(8)
  // Loaded twice at one moment, neither came later: both sweep on, and neither stops itself.
  await start($)
  await start($)
  await clock.advance(2000)
  expect(world.listed).toBe(12)
})

test('a slow sweep is not overlapped: a held agent list is asked once in three seconds', async ($, on) => {
  let release = () => {}
  const held = new Promise<{ value: unknown[] }>(resolve => { release = () => resolve({ value: [] }) })
  let isHeld = true
  const { clock, world } = engine(on, { listed: () => (isHeld ? held : { value: [] }) })
  await start($)
  await spawn($, 'a1', 'Slow list')
  await clock.advance(3000)
  expect(world.listed).toBe(1)

  // Once the slow sweep is over, the next tick sweeps again.
  isHeld = false
  release()
  await clock.settle()
  await clock.advance(1000)
  expect(world.listed).toBe(2)
})

test('a sweep that fails is tried again the next second, and rejects nothing', async ($, on) => {
  let isFailing = true
  const ended: string[] = []
  const { clock, world } = engine(on, {
    listed: () => (isFailing ? { deny: 'not now' } : { value: ended.map(id => ({ id, status: 'completed', description: id, type: 'general-purpose' })) }),
  })
  const cards = writes(on, 'cards')
  await start($)
  await spawn($, 'a1', 'Flaky list')
  ended.push('a1')
  await clock.advance(3000)
  expect(world.listed).toBe(3)
  expect((cards.value.a1 as Card).status).toBe('running')

  isFailing = false
  await clock.advance(1000)
  expect((cards.value.a1 as Card).status).toBe('done')

  // A write the sweep cannot make is no worse: the next sweep's lands.
  await spawn($, 'a2', 'Flaky write')
  ended.push('a2')
  cards.isRefusing = true
  await clock.advance(2000)
  expect(cards.refused).toBe(2)
  cards.isRefusing = false
  await clock.advance(1000)
  expect((cards.value.a2 as Card).status).toBe('done')
})

// ---------- a watcher fails open ----------

// Each case makes one of the mod's own writes fail inside a hook that could refuse, and expects
// what the engine beneath answered, once. `first` runs while writes still land.
type FailOpen = { what: string; key: Key; first?: ($: any) => Promise<unknown>; act: ($: any) => Promise<unknown>; answer: unknown; ran: keyof World }
const WORKFLOW = { workflow: { runId: 'wf_1', agentIndex: 1 } }
const FAIL_OPEN: FailOpen[] = [
  { what: "a subagent's tool call, before it runs", key: 'cards', act: $ => call($, { tool: 'Bash', command: 'ls', agentId: 'a1' }), answer: TOOL_ANSWER, ran: 'tools' },
  {
    what: "a subagent's tool call, after it ran", key: 'tasks', first: $ => spawn($, 'a1', 'Serve'),
    act: $ => call($, { tool: 'Bash', command: 'npm run dev', run_in_background: true, agentId: 'a1' }), answer: { result: { backgroundTaskId: 'task-1' } }, ran: 'tools',
  },
  { what: 'a background shell', key: 'tasks', act: $ => call($, { tool: 'Bash', command: 'npm run dev', run_in_background: true }), answer: { result: { backgroundTaskId: 'task-1' } }, ran: 'tools' },
  { what: 'a workflow launch', key: 'runs', act: $ => call($, { tool: 'Workflow', tool_use_id: 'tu', script: 'x' }), answer: { result: { status: 'async_launched', taskId: 'task9', runId: 'wf_1' } }, ran: 'tools' },
  { what: 'a task notification', key: 'tasks', first: $ => call($, { tool: 'Bash', command: 'npm run dev', run_in_background: true }), act: notify, answer: { text: NOTICE }, ran: 'prompts' },
  {
    what: 'the end of a turn', key: 'tasks', first: $ => call($, { tool: 'Bash', command: 'npm run dev', run_in_background: true }),
    act: $ => $.classic.Stop({ stop_hook_active: false, background_tasks: [] }), answer: STOP_ANSWER, ran: 'stops',
  },
  { what: 'a spawn', key: 'cards', act: $ => spawn($, 'a1', 'Audit auth'), answer: { model: SPAWN_MODEL, agentId: 'a1' }, ran: 'spawns' },
  { what: "a workflow agent's spawn", key: 'runs', act: $ => spawn($, 'w1', 'Audit auth', WORKFLOW), answer: { model: SPAWN_MODEL, agentId: 'w1' }, ran: 'spawns' },
  { what: "the end of a subagent's turn", key: 'cards', first: $ => spawn($, 'a1', 'Audit auth'), act: $ => complete($, 'a1'), answer: END_ANSWER, ran: 'ends' },
  {
    // The shell is one the engine ends with its agent, so the turn's end has a task to write.
    what: "the end of a turn that takes the agent's shell with it", key: 'tasks',
    first: async $ => {
      await spawn($, 'a1', 'Serve')
      await call($, { tool: 'Bash', command: 'npm run dev', description: ENDS_WITH_OWNER, run_in_background: true, agentId: 'a1' })
    },
    act: $ => complete($, 'a1'), answer: END_ANSWER, ran: 'ends',
  },
  // A workflow's last agent, cut short: the turn's end has the run's halt to write.
  {
    what: "the end of a workflow's last agent, cut short", key: 'runs',
    first: async $ => {
      await call($, { tool: 'Workflow', tool_use_id: 'tu', script: 'x' })
      await spawn($, 'w1', 'Audit auth', WORKFLOW)
    },
    act: $ => complete($, 'w1', 'aborted'), answer: END_ANSWER, ran: 'ends',
  },
]

for (const c of FAIL_OPEN) {
  test(`${c.what} goes ahead when the mod cannot write its ${c.key}`, async ($, on) => {
    const { world } = engine(on, { launch: { taskId: 'task9', runId: 'wf_1' } })
    const mine = writes(on, c.key)
    await start($)
    await c.first?.($)
    const before = world[c.ran]

    mine.isRefusing = true
    const answer = await c.act($)
    mine.isRefusing = false

    expect(answer).toEqual(c.answer)
    // The write was really refused, so the mod's hook did fail.
    expect(mine.refused).toBe(1)
    // The engine beneath ran once: the failed hook neither swallowed the call nor ran it twice.
    expect(world[c.ran]).toBe(before + 1)
  })
}

// The mod's reads under one of its keys, seen from beneath it. While `isRefusing`, each read is
// refused, which fails the hook that made it as a refused write does.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function reads(on: any, key: Key) {
  const seen = { refused: 0, isRefusing: false }
  on('state.get', { plugin: 'skyggn', key }, (_: any, e: any, next: any) => {
    if (!seen.isRefusing) return next(e)
    seen.refused++
    return { deny: 'refused by the test' }
  })
  return seen
}

for (const key of ['cards', 'tasks'] as const) {
  test(`the end of a subagent's turn goes ahead when the mod cannot read its ${key}`, async ($, on) => {
    const mine = reads(on, key)
    const { world } = engine(on)
    await start($)
    await spawn($, 'a1', 'Audit auth')
    mine.isRefusing = true
    const answer = await complete($, 'a1')
    mine.isRefusing = false
    expect(answer).toEqual(END_ANSWER)
    expect(mine.refused).toBeGreaterThan(0)
    expect(world.ends).toBe(1)
  })
}

test("the end of a subagent's turn goes ahead when the session's agent list cannot be read, and is kept", async ($, on) => {
  let isRefusing = false
  const { world } = engine(on, { listed: () => (isRefusing ? { deny: 'not now' } : { value: [] }) })
  const cards = writes(on, 'cards')
  await start($)
  await spawn($, 'a1', 'Audit auth')
  isRefusing = true
  expect(await complete($, 'a1')).toEqual(END_ANSWER)
  expect(world.listed).toBe(1)
  expect(world.ends).toBe(1)
  // The list only says whether an answered turn is held: with no word of it, the turn has ended.
  expect((cards.value.a1 as Card).status).toBe('done')
})

// A response as it streams: two pieces of its text, then its result.
const CHUNKS = [{ kind: 'text', index: 0, text: 'Hel' }, { kind: 'text', index: 0, text: 'lo' }]
const WHOLE = { turnId: 't-a1', index: 0, stopReason: 'end_turn', usage: { input_tokens: 100, output_tokens: 10 } }

for (const when of ['before the stream', 'after the stream'] as const) {
  test(`a subagent's response streams through whole when the mod cannot write its cards ${when}`, async ($, on) => {
    const seen: { cards?: ReturnType<typeof writes> } = {}
    // Refused from the stream's end on: the write the mod makes once the response is in.
    const { world } = engine(on, { chunks: CHUNKS, afterStream: () => { if (when === 'after the stream' && seen.cards) seen.cards.isRefusing = true } })
    const cards = seen.cards = writes(on, 'cards')
    await start($)
    await spawn($, 'a1', 'Audit auth')
    const landed = cards.landed
    if (when === 'before the stream') cards.isRefusing = true
    const { chunks, result } = await stream($, 'a1')
    cards.isRefusing = false

    // Every chunk, in order, and the result the engine beneath gave.
    expect(chunks).toEqual(CHUNKS)
    expect(result).toMatchObject(WHOLE)
    // One write was really refused, and the request was made once: neither swallowed nor made again.
    expect(cards.refused).toBe(1)
    expect(cards.landed).toBe(when === 'before the stream' ? landed : landed + 1)
    expect(world.steps).toBe(1)
  })
}

test("a subagent's response streams through whole when the mod cannot read its cards", async ($, on) => {
  const mine = reads(on, 'cards')
  const { world } = engine(on, { chunks: CHUNKS })
  await start($)
  await spawn($, 'a1', 'Audit auth')
  mine.isRefusing = true
  const { chunks, result } = await stream($, 'a1')
  mine.isRefusing = false
  expect(chunks).toEqual(CHUNKS)
  expect(result).toMatchObject(WHOLE)
  expect(mine.refused).toBeGreaterThan(0)
  expect(world.steps).toBe(1)
})

test('with nothing refused, the mod passes every chunk on and counts the response', async ($, on) => {
  const { world } = engine(on, { chunks: CHUNKS })
  const cards = writes(on, 'cards')
  await start($)
  await spawn($, 'a1', 'Audit auth')
  const { chunks, result } = await stream($, 'a1')
  expect(chunks).toEqual(CHUNKS)
  expect(result).toMatchObject(WHOLE)
  expect(cards.value.a1).toMatchObject({ steps: 1, input: 100, output: 10, lastStop: 'end_turn' })
  expect(world.steps).toBe(1)
})
