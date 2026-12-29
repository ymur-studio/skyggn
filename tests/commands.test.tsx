// The five commands' words: every reply by its words, and the one rule of all five. Each reads its word
// trimmed, its case not minded; a word it does not take is answered `No /<command> <word>. Try: <its
// words>. /skyggn help lists the commands.` and nothing else is done. /skyggn help names every command
// as it is registered, and the running version last. A demo or the tour started while off turns skyggn
// on again and says so; the off words never turn it on.
import { expect, mock, test } from 'claude-code/testing'

import { CASES, VERSION } from '../mod/hooks/scenarios'
import { askedIds, bandOn, command, engine, keyed, paneOn, spawnReal, start, store } from './harness'

const ALONE = '{"type":"Box","part":{"plugin":"test"}}'
const flat = (node: unknown) => JSON.stringify(node)

const OFF = 'off in this thread. /skyggn on brings it back.'
const OFF_SENDING = 'off in this thread. Its records are still sent. /skyggn on brings it back.'
const ALREADY_OFF = 'already off in this thread. /skyggn on brings it back.'
const ON_AGAIN = 'on again in this thread.'
const ALREADY_ON = 'already on in this thread.'
const HELP = [
  '/skyggn  open the pane',
  '/skyggn off · on  hide skyggn in this thread, and bring it back',
  '/skyggn-clear  forget finished agents, workflows and ended tasks, with no undo',
  '/skyggn-demo [name|help|off]  fake agents in the pane; no model calls',
  '/skyggn-walkthrough [eyes|all|off]  the tour, the eye checks, or every step',
  '/skyggn-grafana  where this session\'s records go, and whether they arrive',
  `skyggn ${VERSION}`,
].join('\n')
const NO_DEMO = 'No demo was on.'
const DEMO_HELP = 'Demos: mixed, failed, quiet, nested, workflow, background. Fixtures: sorting, finished, silent, crowd, releases. /skyggn-demo off ends a demo.'
const DEMO_ON = (scenario: string) => `DEMO on: ${scenario}. These agents are fake and no model is called. /skyggn-demo off ends it.`
const DEMO_OFF = 'DEMO off. Fake agents are gone, and real counts are as they were.'
const NOT_SENDING = 'not sending: otlpEndpoint is empty. Set it in /config, or run node scripts/grafana.mjs start from a clone of skyggn, then /reload-plugins here.'
const NO_UNDO = 'It has no undo; the band\'s clear has one.'

// The session, and every write, open and toast the mod makes from here.
async function session($: any, on: any, surface: 'terminal' | 'desktop' = 'terminal') {
  const { world, clock } = engine(on)
  const seen = store(on)
  askedIds(on)
  const writes: string[] = []
  on('state.set', (_: any, e: any, next: any) => {
    writes.push(e.key)
    return next(e)
  })
  await start($, surface)
  const band = await $.ui.mount(bandOn(surface))
  return { world, clock, seen, writes, band }
}

const say = async ($: any, name: string, word = '') => String((await command($, name, word)).text ?? '')

// ---------- /skyggn ----------

test('/skyggn: off, off again, on, on again, help, and alone while on and while off, by their words', { timeoutMs: 30_000 }, async ($, on) => {
  const { world, band } = await session($, on)
  expect(await say($, 'skyggn', 'on')).toBe(ALREADY_ON)
  expect(await say($, 'skyggn', 'off')).toBe(OFF)
  expect(flat(await band.drawn())).toBe(ALONE)
  expect(await say($, 'skyggn', 'off')).toBe(ALREADY_OFF)
  expect(await say($, 'skyggn', 'on')).toBe(ON_AGAIN)
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  expect(await say($, 'skyggn', 'help')).toBe(HELP)
  // Alone: the pane opens, and says nothing while on.
  const opens = world.opens.length
  expect(await command($, 'skyggn', '')).toEqual({})
  expect(world.opens.length).toBe(opens + 1)
  await command($, 'skyggn', 'off')
  expect(await say($, 'skyggn', '')).toBe(ON_AGAIN)
  expect(world.opens.length).toBe(opens + 2)
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
})

test('/skyggn off with sending on says its records are still sent', { options: { otlpEndpoint: 'http://127.0.0.1:23318' } }, async ($, on) => {
  await session($, on)
  expect(await say($, 'skyggn', 'off')).toBe(OFF_SENDING)
})

for (const word of ['OFF', ' off ', 'Off']) {
  test(`/skyggn reads "${word}" as off`, async ($, on) => {
    const { band } = await session($, on)
    expect(await say($, 'skyggn', word)).toBe(OFF)
    expect(flat(await band.drawn())).toBe(ALONE)
    expect(await say($, 'skyggn', ` ${word.toUpperCase()} `)).toBe(ALREADY_OFF)
    expect(await say($, 'skyggn', ' ON')).toBe(ON_AGAIN)
    expect(await say($, 'skyggn', ' Help ')).toBe(HELP)
  })
}

// ---------- /skyggn-clear ----------

const spawn = ($: any, description: string, extra: object = {}) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...extra,
  })
const end = ($: any, agentId: string, reason: 'answer' | 'error') =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: false, reason })
const shell = ($: any, description: string) => $.tool.call({ tool: 'Bash', command: 'sleep 9', description, run_in_background: true })
const notify = ($: any, id: string, status: string) =>
  $.prompt.submit({ text: `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n<summary>x</summary>\n</task-notification>`, wait: false, origin: { kind: 'task-notification' } })

// The engine beneath, as the harness's, but a Workflow call is launched as the engine answers one: its
// run's id and task, so its run is live until its notification says it ended.
function launching(on: any) {
  mock.clock(on, { now: 10_000_000 })
  on('command.register', () => ({ value: { command: 'skyggn' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.list', () => ({ value: [] }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('tool.call', (_: any, e: any) => {
    if (e.tool === 'Workflow') return { result: { status: 'async_launched', taskId: `task-${e.tool_use_id}`, runId: e.tool_use_id, workflowName: 'nightly-audit' } }
    if (e.tool === 'Bash' && e.run_in_background) return { result: { stdout: '', backgroundTaskId: e.description } }
    return { result: {} }
  })
  on('prompt.submit', (_: any, e: any) => ({ text: e.text }))
  on('ui.toast', () => ({ value: undefined }))
  on('agent.spawn', (_: any, e: any) => ({ model: 'claude-sonnet-5-5', agentId: e.description }))
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
}

// Agents that finished, one that failed and one live; workflows whose agents all finished and whose
// runs ended, and one at work; a shell that ended and one that runs.
async function world($: any, workflows: string[]) {
  for (const id of ['tidy', 'bad', 'live']) await spawn($, id)
  await end($, 'tidy', 'answer')
  await end($, 'bad', 'error')
  for (const run of [...workflows, 'wf_going']) await $.tool.call({ tool: 'Workflow', script: 'x', tool_use_id: run })
  for (const run of workflows) {
    for (const i of [1, 2]) await spawn($, `${run}-${i}`, { tool_use_id: run, workflow: { runId: run, agentIndex: i } })
    for (const i of [1, 2]) await end($, `${run}-${i}`, 'answer')
    await notify($, `task-${run}`, 'completed')
  }
  await spawn($, 'going-1', { tool_use_id: 'wf_going', workflow: { runId: 'wf_going', agentIndex: 1 } })
  await shell($, 'old-job')
  await shell($, 'live-job')
  await notify($, 'old-job', 'completed')
}

for (const [workflows, said] of [
  [['wf_a'], 'Cleared 4 finished agents, 1 workflow and 1 ended task.'],
  [['wf_a', 'wf_b'], 'Cleared 6 finished agents, 2 workflows and 1 ended task.'],
] as const) {
  test(`/skyggn-clear counts what it cleared: ${said}`, async ($, on) => {
    launching(on)
    store(on)
    askedIds(on)
    await start($, 'terminal')
    await world($, [...workflows])
    expect(await say($, 'skyggn-clear')).toBe(`${said} ${NO_UNDO}`)
    expect(await say($, 'skyggn-clear')).toBe('Nothing finished to clear.')
  })
}

test('/skyggn-clear of one ended task alone, and of one finished agent alone', async ($, on) => {
  await session($, on)
  await shell($, 'old-job')
  await notify($, 'old-job', 'completed')
  expect(await say($, 'skyggn-clear')).toBe(`Cleared 1 ended task. ${NO_UNDO}`)
  await spawn($, 'tidy')
  await end($, 'tidy', 'answer')
  expect(await say($, 'skyggn-clear')).toBe(`Cleared 1 finished agent. ${NO_UNDO}`)
})

test('/skyggn-clear under a demo counts the demo\'s agents and says real agents were not touched', async ($, on) => {
  await session($, on)
  await spawnReal($, 'Read the logs')
  await command($, 'skyggn-demo', 'failed')
  const said = await say($, 'skyggn-clear')
  expect(said).toMatch(/^Cleared \d+ finished DEMO agents?(?:, \d+ workflows?)?(?: and \d+ ended tasks?)?\. Real agents were not touched\. It has no undo; the band's clear has one\.$/)
  await command($, 'skyggn-demo', 'off')
  expect(flat(await (await $.ui.mount(bandOn('terminal'))).drawn())).toContain('1 agent live')
})

// ---------- /skyggn-demo ----------

test('/skyggn-demo: a case, its name in any case, none, help, off with none on, off, and off that ends the tour or the eye checks', { timeoutMs: 30_000 }, async ($, on) => {
  const { band } = await session($, on, 'desktop')
  expect(await say($, 'skyggn-demo', 'off')).toBe(NO_DEMO)
  expect(await say($, 'skyggn-demo', 'help')).toBe(DEMO_HELP)
  expect(flat(await band.drawn())).not.toContain('DEMO')
  expect(await say($, 'skyggn-demo', 'Mixed')).toBe(DEMO_ON('mixed'))
  expect(flat(await band.drawn())).toContain('DEMO')
  expect(await say($, 'skyggn-demo', ' FAILED ')).toBe(DEMO_ON('failed'))
  expect(await say($, 'skyggn-demo', ' OFF ')).toBe(DEMO_OFF)
  expect(flat(await band.drawn())).not.toContain('DEMO')
  expect(await say($, 'skyggn-demo')).toBe(DEMO_ON('mixed'))
  expect(await say($, 'skyggn-demo', 'crowd')).toBe(DEMO_ON('crowd'))
  await command($, 'skyggn-demo', 'off')
  const pane = await $.ui.mount(paneOn('desktop'))
  await command($, 'skyggn-walkthrough', '')
  expect(keyed(await pane.drawn(), 'walk')).toBeDefined()
  expect(await say($, 'skyggn-demo', 'off')).toBe('DEMO off, and the tour with it.')
  expect(keyed(await pane.drawn(), 'walk')).toBeUndefined()
  await command($, 'skyggn-walkthrough', 'eyes')
  expect(keyed(await pane.drawn(), 'walk')).toBeDefined()
  expect(await say($, 'skyggn-demo', 'off')).toBe('DEMO off, and the eye checks with it.')
  expect(keyed(await pane.drawn(), 'walk')).toBeUndefined()
})

// ---------- /skyggn-walkthrough and /skyggn-grafana ----------

test('/skyggn-walkthrough: the tour, its words in any case, and off with nothing on', { timeoutMs: 30_000 }, async ($, on) => {
  await session($, on, 'desktop')
  expect(await say($, 'skyggn-walkthrough', ' off ')).toBe('No tour or walkthrough was on.')
  expect(await say($, 'skyggn-walkthrough', '')).toBe('Tour started in the skyggn pane. Press Next to move on.')
  expect(await say($, 'skyggn-walkthrough', 'OFF')).toBe('Tour ended.')
  expect(await say($, 'skyggn-walkthrough', ' Eyes')).toBe('Eye checks started in the skyggn pane.')
  expect(await say($, 'skyggn-walkthrough', 'off')).toBe('Eye checks ended.')
})

const NOT_HERE = 'not sending: otlpEndpoint takes an http or https address on this machine alone (127.0.0.1, localhost or [::1]); to send further, forward from the stack'
for (const [name, options, says] of [['no address says where to set one', {}, NOT_SENDING], ['one that is not http says so', { otlpEndpoint: '127.0.0.1:23318' }, NOT_HERE]] as const) {
  test(`/skyggn-grafana with ${name}`, { options }, async ($, on) => {
    await session($, on)
    expect(await say($, 'skyggn-grafana')).toBe(says)
  })
}

for (const endpoint of ['ftp://127.0.0.1:23318', 'http://otel.example.com:23318', 'https://otel.example.com:23318']) {
  test(`/skyggn-grafana with an address that does not count, ${endpoint}, says only that`, { options: { otlpEndpoint: endpoint } }, async ($, on) => {
    await session($, on)
    expect(await say($, 'skyggn-grafana')).toBe(NOT_HERE)
  })
}

// ---------- the one rule of a word a command does not take ----------

const WRONG: [string, string, string][] = [
  ['skyggn', 'of', '/skyggn, off, on or help'],
  ['skyggn', 'Off now', '/skyggn, off, on or help'],
  ['skyggn-clear', 'all', '/skyggn-clear'],
  ['skyggn-demo', 'nonsense', '/skyggn-demo, mixed, failed, quiet, nested, workflow, background, help or off'],
  ['skyggn-walkthrough', 'eye', '/skyggn-walkthrough, eyes, all or off'],
  ['skyggn-walkthrough', 'help', '/skyggn-walkthrough, eyes, all or off'],
  ['skyggn-grafana', 'now', '/skyggn-grafana'],
]

for (const [name, word, words] of WRONG) {
  test(`/${name} ${word}: the one reply to a word it does not take, and nothing else done`, async ($, on) => {
    const { world, seen, writes, band } = await session($, on)
    await shell($, 'old-job')
    await notify($, 'old-job', 'completed')
    const before = { band: flat(await band.drawn()), opens: world.opens.length, toasts: [...world.toasts], writes: writes.length, sets: seen.sets.length }
    expect(await say($, name, ` ${word} `)).toBe(`No /${name} ${word}. Try: ${words}. /skyggn help lists the commands.`)
    expect({ band: flat(await band.drawn()), opens: world.opens.length, toasts: world.toasts, writes: writes.length, sets: seen.sets.length }).toEqual(before)
    // The ended task is still there to clear.
    expect(await say($, 'skyggn-clear')).toBe(`Cleared 1 ended task. ${NO_UNDO}`)
  })
}

// ---------- a demo or the tour while off ----------

for (const [name, word, said] of [
  ['skyggn-demo', 'failed', `skyggn on again. ${DEMO_ON('failed')}`],
  ['skyggn-demo', '', `skyggn on again. ${DEMO_ON('mixed')}`],
  ['skyggn-walkthrough', '', 'skyggn on again. Tour started in the skyggn pane. Press Next to move on.'],
  ['skyggn-walkthrough', 'eyes', 'skyggn on again. Eye checks started in the skyggn pane.'],
  ['skyggn-walkthrough', 'all', 'skyggn on again. Walkthrough started: all 136 steps, in the skyggn pane.'],
] as const) {
  test(`/${name} ${word || 'alone'} while off turns skyggn on again and says so`, async ($, on) => {
    const { band } = await session($, on)
    await command($, 'skyggn', 'off')
    expect(flat(await band.drawn())).toBe(ALONE)
    expect(await say($, name, word)).toBe(said)
    expect(flat(await band.drawn())).not.toBe(ALONE)
    expect(await say($, 'skyggn', 'on')).toBe(ALREADY_ON)
  })
}

test('the off words and a wrong demo word while off leave it off', async ($, on) => {
  const { band } = await session($, on)
  await command($, 'skyggn-demo', 'mixed')
  await command($, 'skyggn', 'off')
  expect(await say($, 'skyggn-demo', 'nonsense')).toMatch(/^No \/skyggn-demo nonsense\./)
  expect(await say($, 'skyggn-walkthrough', 'eye')).toMatch(/^No \/skyggn-walkthrough eye\./)
  expect(await say($, 'skyggn-walkthrough', 'off')).toBe('No tour or walkthrough was on.')
  expect(await say($, 'skyggn-demo', 'off')).toBe(DEMO_OFF)
  expect(await say($, 'skyggn-demo', 'help')).toBe(DEMO_HELP)
  expect(flat(await band.drawn())).toBe(ALONE)
  expect(await say($, 'skyggn', 'off')).toBe(ALREADY_OFF)
})

// ---------- /skyggn help ----------

// Each command's lines of the help, whole. Where a line says what its command does in the words of the
// registered description, the description stands whole at the line's head, its first letter as the line
// writes it: /skyggn-clear's and /skyggn-grafana's.
const HELP_OF: Record<string, string[]> = {
  skyggn: ['/skyggn  open the pane', '/skyggn off · on  hide skyggn in this thread, and bring it back'],
  'skyggn-clear': ['/skyggn-clear  forget finished agents, workflows and ended tasks, with no undo'],
  'skyggn-demo': ['/skyggn-demo [name|help|off]  fake agents in the pane; no model calls'],
  'skyggn-walkthrough': ['/skyggn-walkthrough [eyes|all|off]  the tour, the eye checks, or every step'],
  'skyggn-grafana': ['/skyggn-grafana  where this session\'s records go, and whether they arrive'],
}
const AS_DESCRIBED = ['skyggn-clear', 'skyggn-grafana']

test('/skyggn help names every registered command with its hint as registered, each line whole, and the running version last', async ($, on) => {
  const specs: { name: string; description: string; argumentHint?: string }[] = []
  mock.clock(on, { now: 10_000_000 })
  on('command.register', (_: any, e: any) => {
    specs.push(e)
    return { value: { command: e.name } }
  })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  await start($, 'terminal')
  const lines = (await say($, 'skyggn', 'help')).split('\n')
  expect(specs.map(spec => spec.name)).toEqual(Object.keys(HELP_OF))
  // Every line but the version is a command's, in the order they are registered.
  expect(lines.slice(0, -1)).toEqual(specs.flatMap(spec => HELP_OF[spec.name] ?? []))
  for (const spec of specs) {
    const mine = lines.filter(line => line.startsWith(`/${spec.name} `))
    expect(mine, spec.name).toEqual(HELP_OF[spec.name])
    // A hint is shown as registered; /skyggn's words stand on its lines, each by itself, help being this.
    if (spec.name === 'skyggn') {
      expect(spec.argumentHint).toBe('[off|on|help]')
      expect(mine).toContain('/skyggn off · on  hide skyggn in this thread, and bring it back')
    } else if (spec.argumentHint) expect(mine[0]?.startsWith(`/${spec.name} ${spec.argumentHint}  `), spec.name).toBe(true)
    else expect(mine[0]?.startsWith(`/${spec.name}  `), spec.name).toBe(true)
    if (AS_DESCRIBED.includes(spec.name)) {
      const said = `/${spec.name}  ${spec.description.charAt(0).toLowerCase()}${spec.description.slice(1)}`
      expect(mine[0] === said || mine[0]?.startsWith(`${said}, `), spec.name).toBe(true)
    }
  }
  // The demo's help is offered where its hint is: in the hint as registered, and so on its line.
  expect(specs.find(spec => spec.name === 'skyggn-demo')?.argumentHint).toBe('[name|help|off]')
  expect(lines.at(-1)).toBe(`skyggn ${VERSION}`)
  // The pane's foot says the same version.
  const pane = await $.ui.mount(paneOn('terminal'))
  expect(flat(await pane.drawn())).toContain(`"skyggn ${VERSION}"`)
})

// ---------- the word said back, cleaned and cut ----------

// A word a command does not take is said back as the mod says any typed text: one printable line, no
// control character (an escape goes, a line break or a tab is a space), cut to 160 characters with `…`.
const TAKES: [string, string][] = [
  ['skyggn', '/skyggn, off, on or help'],
  ['skyggn-clear', '/skyggn-clear'],
  ['skyggn-demo', '/skyggn-demo, mixed, failed, quiet, nested, workflow, background, help or off'],
  ['skyggn-walkthrough', '/skyggn-walkthrough, eyes, all or off'],
  ['skyggn-grafana', '/skyggn-grafana'],
]
const wrong = (name: string, said: string, words: string) => `No /${name} ${said}. Try: ${words}. /skyggn help lists the commands.`

for (const [name, words] of TAKES) {
  test(`/${name}: a word it does not take is said back cleaned, on one line, and cut at 160 characters`, async ($, on) => {
    const { world, band } = await session($, on)
    const before = { band: flat(await band.drawn()), opens: world.opens.length }
    expect(await say($, name, 'x'.repeat(400))).toBe(wrong(name, `${'x'.repeat(159)}…`, words))
    // 160 is kept whole.
    expect(await say($, name, 'y'.repeat(160))).toBe(wrong(name, 'y'.repeat(160), words))
    expect(await say($, name, 'later\nnow')).toBe(wrong(name, 'later now', words))
    expect(await say($, name, 'a\tb\r\nc')).toBe(wrong(name, 'a b c', words))
    const esc = await say($, name, '\u001b[31mred\u0007')
    expect(esc).toBe(wrong(name, '[31mred', words))
    expect(/[\u0000-\u001f\u007f-\u009f]/.test(esc)).toBe(false)
    expect({ band: flat(await band.drawn()), opens: world.opens.length }).toEqual(before)
  })
}

// ---------- the help and a wrong word answer at once, though the store never answers ----------

// A store whose read of the thread's picks never answers: the help and a word a command does not take read
// nothing kept, so each answers with the clock standing still; a word that reads, the demo's, still waits.
const PICKS = 'look-picks-1'
const USAGE = { value: { startedAt: 1000, context: { tokens: 10_000, window: 1_000_000, percent: 1 }, rateLimits: [], cost: { usd: 1 } } }

for (const [name, word, said] of [
  ['skyggn-demo', 'help', DEMO_HELP],
  ['skyggn-demo', 'nonsense', wrong('skyggn-demo', 'nonsense', TAKES[2]![1])],
  ['skyggn-walkthrough', 'eye', wrong('skyggn-walkthrough', 'eye', TAKES[3]![1])],
  ['skyggn-clear', 'all', wrong('skyggn-clear', 'all', TAKES[1]![1])],
  ['skyggn-grafana', 'now', wrong('skyggn-grafana', 'now', TAKES[4]![1])],
] as const) {
  test(`a read of the picks that never answers: /${name} ${word} answers at once`, async ($, on) => {
    const { clock } = engine(on)
    on('session.usage', () => USAGE)
    on('store.get', async (_: any, e: any) => {
      if (e.key === PICKS) await new Promise(() => {})
      return { value: undefined }
    })
    on('store.set', () => ({ value: undefined }))
    askedIds(on)
    void start($, 'terminal')
    await clock.settle()
    let answered = ''
    void command($, name, word).then((reply: { text?: unknown }) => {
      answered = String(reply.text)
    })
    await clock.settle()
    expect(answered).toBe(said)
  })
}

// The presence beside it: the demo's off reads what is on show, so it waits for the read.
test('a read of the picks that never answers holds /skyggn-demo off until the wait\'s bound', async ($, on) => {
  const { clock } = engine(on)
  on('session.usage', () => USAGE)
  on('store.get', async (_: any, e: any) => {
    if (e.key === PICKS) await new Promise(() => {})
    return { value: undefined }
  })
  on('store.set', () => ({ value: undefined }))
  askedIds(on)
  void start($, 'terminal')
  await clock.settle()
  let answered = ''
  void command($, 'skyggn-demo', 'off').then((reply: { text?: unknown }) => {
    answered = String(reply.text)
  })
  await clock.settle()
  expect(answered).toBe('')
  await clock.advance(3000)
  expect(answered).toBe(NO_DEMO)
})

// The engine a start and the commands need, with the pane's open, or each command's register, never answering.
function hanging(on: any, what: 'open' | 'register') {
  const clock = mock.clock(on, { now: 10_000_000 })
  const seen = { opens: 0, registers: 0 }
  on('command.register', () => {
    seen.registers++
    return what === 'register' ? new Promise(() => {}) : { value: { command: 'skyggn' } }
  })
  on('ui.open', () => {
    seen.opens++
    return what === 'open' ? new Promise(() => {}) : { value: { isPlaced: true } }
  })
  on('agent.list', () => ({ value: [] }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('ui.render', ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  store(on)
  askedIds(on, 'T1')
  return { clock, seen }
}

// How many seconds on the clock a reply waits, up to twenty.
async function secondsTo(clock: any, asking: Promise<any>): Promise<number> {
  let isDone = false
  void asking.then(() => {
    isDone = true
  })
  await clock.settle()
  let seconds = 0
  while (!isDone && seconds < 20) {
    await clock.advance(1000)
    seconds += 1
  }
  return seconds
}

test('a pane\'s open that never answers holds the reply of /skyggn, /skyggn-demo and /skyggn-walkthrough no longer than its bound', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock, seen } = hanging(on, 'open')
  await start($)
  expect(await secondsTo(clock, command($, 'skyggn'))).toBe(3)
  expect(await secondsTo(clock, command($, 'skyggn-demo', CASES[0]!.id))).toBe(3)
  expect(await secondsTo(clock, command($, 'skyggn-walkthrough'))).toBe(3)
  expect(seen.opens).toBe(3)
})

test('a command\'s register that never answers holds the start no longer than its bound each, and every command is still registered', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock, seen } = hanging(on, 'register')
  expect(await secondsTo(clock, start($))).toBe(5 * 3)
  expect(seen.registers).toBe(5)
  expect(String((await command($, 'skyggn', 'help')).text)).toContain(`skyggn ${VERSION}`)
})

// The engine a start and the commands need, with the pane's open refused, or one command's register.
function refusing(on: any, what: 'open' | 'register') {
  const clock = mock.clock(on, { now: 10_000_000 })
  const seen = { opens: 0, registers: [] as string[] }
  on('command.register', (_: any, e: any) => {
    seen.registers.push(e.name)
    if (what === 'register' && e.name === 'skyggn-clear') return { deny: 'a name this test refuses' }
    return { value: { command: e.name } }
  })
  on('ui.open', () => {
    seen.opens++
    return what === 'open' ? { deny: 'a pane another mod holds' } : { value: { isPlaced: true } }
  })
  on('agent.list', () => ({ value: [] }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('ui.render', ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  store(on)
  askedIds(on, 'T1')
  return { clock, seen }
}

const outcome = (asking: Promise<any>) => asking.then((r: any) => `text: ${r?.text ?? ''}`, (e: any) => `threw: ${String(e?.message ?? e)}`)

test('a pane\'s open the engine refuses fails /skyggn and /skyggn-walkthrough: neither says the pane opened', async ($, on) => {
  const { clock, seen } = refusing(on, 'open')
  await start($)
  await clock.settle()
  expect([await outcome(command($, 'skyggn')), await outcome(command($, 'skyggn-walkthrough'))]).toEqual(['threw: no implementation for command.run', 'threw: no implementation for command.run'])
  expect(seen.opens).toBe(2)
})

test('a command\'s register the engine refuses ends the start there: the commands before it stay registered', async ($, on) => {
  const { clock, seen } = refusing(on, 'register')
  await start($)
  await clock.settle()
  expect(seen.registers).toEqual(['skyggn', 'skyggn-clear'])
  expect(String((await command($, 'skyggn', 'help')).text)).toContain(`skyggn ${VERSION}`)
})
