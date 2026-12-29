// skyggn's own records, sent when `otlpEndpoint` is set: off by default, one snapshot per agent,
// workflow run, background task and session, as OTLP logs over HTTP, and never anything an agent
// was asked or said, nor what it found unless `otlpReports` is on too. A POST at a time, never
// awaited, retried with a backoff, what waits kept in order while it fails; what was delivered is
// remembered, so nothing goes twice. The pane's foot says how sending goes, and a toast each flip.
import { expect, mock, test } from 'claude-code/testing'

import { BATCH, POINT_MS, PROGRESS_MS, SESSION_SIG, WAITING_KEPT, agentName, agentRecord, addressOf, backlog, backoff, batchOf, bodyOf, delivered, digest, endpointOf, givenAs, grafanaOf, grafanaSays, hasSession, isDue, isGiven, isPointDue, isProxied, keptOf, metricsOf, pointBody, shownAddress, pickOf, projectOf, queued, readApart, reportsOn, runRecord, sessionKey, sessionRecord, sessionStart, taskRecord, tidyTold, toldAfter, trimmed } from '../mod/hooks/export'
import type { Rules } from '../mod/hooks/export'
import { VERSION } from '../mod/hooks/scenarios'
import type { Card, Told } from '../mod/types'
import { BODY, command, keyed, laid, wrapped } from './harness'

const SECOND = 1000
const MINUTE = 60 * SECOND
const NOW = 10_000_000
const ADDR = 'http://127.0.0.1:4318'
const LOGS = `${ADDR}/v1/logs`
const ON = { options: { otlpEndpoint: ADDR } }
const SESSION = 'sess-7f3a'
const DOCK = 39
const RED = '#ff6b81'

// What a fetch answers: 2xx, a refusal, nothing ever, 2xx once the test lets it go, or a redirect elsewhere, now
// or once the test lets it go.
type Answer = 'ok' | 'fail' | 'hang' | 'reject' | 'hold' | 'moved' | 'holdmoved'
// A redirect to another host, as an address answers a POST that asks not to follow one.
const MOVED = { status: 307, ok: false, headers: { location: 'http://127.0.0.3:4318/v1/logs' }, text: '' }
// One POST as the mod sent it, and its records with their attributes read back.
type Rec = { name: string; body: string; severity: number; severityText: string; time: string; attrs: Record<string, string | number | boolean>; raw: Record<string, unknown> }
type Post = { url: string; init: { method?: string; headers?: Record<string, string>; body: string }; at: number; parsed: any; records: Rec[] }
// One session's point as the mod sent it: its gauge's one data point, its attributes read back.
type Point = { url: string; init: { method?: string; headers?: Record<string, string>; body: string }; at: number; parsed: any; time: string; attrs: Record<string, string | number | boolean> }

// A record's attributes as values: digits for an intValue, which the test turns into a number
// only after checking it is a string of digits.
function valuesOf(attributes: { key: string; value: Record<string, unknown> }[]): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  for (const { key, value } of attributes) {
    if (Object.hasOwn(out, key)) throw new Error(`attribute ${key} twice`)
    const [kind, ...more] = Object.keys(value)
    if (more.length) throw new Error(`attribute ${key} holds ${Object.keys(value).join(', ')}`)
    const v = value[kind ?? '']
    if (kind === 'stringValue' && typeof v === 'string' && v !== '') out[key] = v
    else if (kind === 'intValue' && typeof v === 'string' && /^\d+$/.test(v)) out[key] = Number(v)
    else if (kind === 'boolValue' && typeof v === 'boolean') out[key] = v
    else throw new Error(`attribute ${key} is not well formed: ${JSON.stringify(value)}`)
  }
  return out
}

type Env = Record<string, string | undefined>

// Stands in for the engine: its agent list, a background shell or monitor's answer with a task
// id of its own, a workflow's launch, and the far end of every POST.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
// `root`: the session's own folder as the engine gives it; with none the call fails.
// `pointAnswer`: how the far end answers a session's point (`/v1/metrics`), apart from the records.
// `hangs`: the engine's asks that never answer.
// `env`: the variables the engine answers `$.env.get` from, read at each ask; none set when not given.
function engine(on: any, given: { listed?: () => unknown[]; answer?: () => Answer; pointAnswer?: () => Answer; idRefusals?: number; sessionId?: () => unknown; ids?: Record<string, string>; root?: () => unknown; hangs?: ('list' | 'root')[]; env?: () => Env | Promise<Env> } = {}) {
  const clock = mock.clock(on, { now: NOW })
  const world = { envs: [] as string[], kept: [] as string[], posts: [] as Post[], points: [] as Point[], asked: 0, roots: 0, writes: [] as string[], told: [] as Told[], exported: [] as { ok: boolean; at: number }[], invalidations: 0, listed: 0, tasks: 0, toasts: [] as string[], opens: 0, held: [] as (() => void)[] }
  on('command.register', () => ({ value: { command: 'skyggn' } }))
  on('ui.open', () => {
    world.opens++
    return { value: { isPlaced: true } }
  })
  on('ui.toast', (_: any, e: any) => {
    world.toasts.push(e.text)
    return { value: undefined }
  })
  on('agent.list', () => {
    world.listed++
    if (given.hangs?.includes('list')) return new Promise(() => {})
    return { value: given.listed ? given.listed() : [] }
  })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('tool.call', (_: any, e: any) => {
    if (e.tool === 'Workflow') return { result: { status: 'async_launched', taskId: 'task9', runId: 'wf_real', workflowName: 'nightly-audit' } }
    if (e.tool === 'Monitor') return { result: { taskId: `mon-${++world.tasks}` } }
    if (e.tool === 'Bash' && e.run_in_background) return { result: { backgroundTaskId: `bg-${++world.tasks}` } }
    return { result: {} }
  })
  on('prompt.submit', (_: any, e: any) => ({ text: e.text }))
  on('classic.Stop', () => ({}))
  on('session.send', () => ({ isDelivered: true }))
  on('agent.spawn', (_: any, e: any) => ({ model: 'claude-sonnet-5-5', agentId: (given.ids && Object.hasOwn(given.ids, e.description) ? given.ids[e.description] : undefined) ?? e.description }))
  on('turn.step', async function* (_: any, e: any) {
    const usage = { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 5, cache_creation_input_tokens: 2, model: e.model }
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage }
  })
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  on('ui.invalidate', (_: any, e: any, next: any) => {
    world.invalidations++
    return next(e)
  })
  let refusals = given.idRefusals ?? 0
  on('session.id', () => {
    world.asked++
    if (refusals-- > 0) throw new Error('not yet')
    const id = given.sessionId ? given.sessionId() : SESSION
    return id instanceof Promise ? id : { value: id }
  })
  on('env.get', async (_: any, e: any) => {
    world.envs.push(e.name)
    return { value: (given.env ? await given.env() : {})[e.name] }
  })
  on('session.root', () => {
    world.roots++
    if (given.hangs?.includes('root')) return new Promise(() => {})
    if (!given.root) throw new Error('no root')
    return { value: given.root() }
  })
  on('http.fetch', async (_: any, e: any) => {
    const parsed = JSON.parse(e.init.body)
    if (String(e.url).endsWith('/v1/metrics')) {
      const point = parsed.resourceMetrics?.[0]?.scopeMetrics?.[0]?.metrics?.[0]?.gauge?.dataPoints?.[0] ?? {}
      world.points.push({ url: e.url, init: e.init, at: await clock.now(), parsed, time: point.timeUnixNano, attrs: valuesOf(point.attributes ?? []) })
      const answer = given.pointAnswer ? given.pointAnswer() : 'ok'
      if (answer === 'hang') return new Promise(() => {})
      if (answer === 'reject') throw new Error('connect ECONNREFUSED')
      if (answer === 'moved') return { value: MOVED }
      if (answer === 'hold') return new Promise(resolve => world.held.push(() => resolve({ value: { status: 200, ok: true, headers: {}, text: '' } })))
      if (answer === 'holdmoved') return new Promise(resolve => world.held.push(() => resolve({ value: MOVED })))
      return { value: answer === 'fail' ? { status: 503, ok: false, headers: {}, text: 'down' } : { status: 200, ok: true, headers: {}, text: '' } }
    }
    const records = (parsed.resourceLogs?.[0]?.scopeLogs?.[0]?.logRecords ?? []).map((r: any) => ({
      name: r.attributes.find((a: any) => a.key === 'event.name')?.value?.stringValue, body: r.body?.stringValue,
      severity: r.severityNumber, severityText: r.severityText, time: r.timeUnixNano, attrs: valuesOf(r.attributes), raw: r,
    }))
    world.posts.push({ url: e.url, init: e.init, at: await clock.now(), parsed, records })
    const answer = given.answer ? given.answer() : 'ok'
    if (answer === 'hang') return new Promise(() => {})
    if (answer === 'hold') return new Promise(resolve => world.held.push(() => resolve({ value: { status: 200, ok: true, headers: {}, text: '' } })))
    if (answer === 'reject') throw new Error('connect ECONNREFUSED')
    if (answer === 'moved') return { value: MOVED }
    return { value: answer === 'ok' ? { status: 200, ok: true, headers: {}, text: '' } : { status: 503, ok: false, headers: {}, text: 'down' } }
  })
  // Every key the mod writes, and what it delivered and how sending went, as each write lands.
  on('state.set', (_: any, e: any, next: any) => {
    world.writes.push(e.key)
    world.kept.push(JSON.stringify(e.value) ?? '')
    if (e.key === 'told') world.told.push(e.value)
    if (e.key === 'exported') world.exported.push(e.value)
    return next(e)
  })
  return { clock, world }
}

const start = ($: any, cwd = '/home/someone/dev/harbor', surface = 'terminal') => $.session.start({ cwd, surface, isInteractive: true })

const spawn = ($: any, description: string, extra: object = {}) =>
  $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: 'tu',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...extra,
  })

async function step($: any, agentId: string) {
  for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index: 0, model: 'claude-sonnet-5-5', messageCount: 3, agentId })) void _
}

const end = ($: any, agentId: string, reason: 'answer' | 'aborted' | 'error', answer = '') =>
  $.turn.complete({ turnId: `t-${agentId}`, agentId, answer, durationMs: 1, isAborted: reason === 'aborted', reason })

const tick = (clock: any, n = 1) => clock.advance(n * SECOND)

// A session's name in a picker, worked out apart from the mod: its start in the machine's own
// time to the minute, its project when known, and its id after a bar.
function pickAt(ms: number, project: string, id: string): string {
  const d = new Date(ms)
  const two = (n: number) => String(n).padStart(2, '0')
  const time = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
  return `${time}${project ? ` ${project}` : ''} | ${id}`
}

// What every record of a session says of it, as the session's own record does.
const namedAs = (ms: number, project: string, id: string) => ({ 'session.pick': pickAt(ms, project, id), 'session.started_at': ms })

// A turn's end, with the background tasks still running.
const turnEnds = ($: any, running: string[]) =>
  $.classic.Stop({ stop_hook_active: false, background_tasks: running.map(id => ({ id, type: 'local_bash', status: 'running', description: id })) })

// Every record sent, oldest first, and the newest of a kind for one subject.
const allOf = (world: { posts: Post[] }) => world.posts.flatMap(p => p.records)
const ofKind = (world: { posts: Post[] }, name: string, key?: string, id?: string) =>
  allOf(world).filter(r => r.name === name && (key === undefined || r.attrs[key] === id))
const newest = (world: { posts: Post[] }, name: string, key?: string, id?: string) => ofKind(world, name, key, id).at(-1)

const paneAt = (bodyColumns: number, surface: 'terminal' | 'desktop' = 'terminal') =>
  ({ plugin: 'skyggn', component: 'Pane', requestId: 'skyggn', surface, props: { ...BODY, bodyColumns, title: 'skyggn', placement: 'dock' } }) as const
const bandAt = (bodyColumns = 100) =>
  ({ plugin: 'skyggn', component: 'AbovePrompt', surface: 'terminal', props: { ...BODY, bodyColumns, hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 6, scroll: { offset: 0, bodyRows: 6 } } }) as const

// What 0.8.0 wrote, and whether anything has run: no key of the records' own.
const OLD_KEYS = new Set(['cards', 'runs', 'tasks', 'workflowNames', 'open', 'deep', 'stateFilter', 'modelFilter', 'sortBy', 'confirming', 'composing', 'seenAt', 'reports', 'notes', 'draft', 'loadedAt', 'undo', 'demo', 'walk', 'ran'])

// A session that touches every kind of subject: agents nested and in a workflow, a step, a
// tool, ends of three kinds, a task with and without a description, a clear and its undo.
async function busySession($: any, clock: any) {
  await start($)
  await $.tool.call({ tool: 'Workflow', script: 'x', tool_use_id: 'tu' })
  await spawn($, 'lead')
  await spawn($, 'helper', { parentAgentId: 'lead' })
  await spawn($, 'w1', { workflow: { runId: 'wf_real', agentIndex: 1 } })
  await step($, 'lead')
  await $.tool.call({ tool: 'Read', file_path: '/x', agentId: 'helper', tool_use_id: 'r1' })
  await $.tool.call({ tool: 'Bash', command: 'sleep 9', description: 'warm cache', run_in_background: true })
  await $.tool.call({ tool: 'Bash', command: 'sleep 9', run_in_background: true })
  await tick(clock, 5)
  await end($, 'helper', 'answer', 'done')
  await end($, 'w1', 'error')
  await end($, 'lead', 'aborted')
  await tick(clock, 5)
}

// ---------- off by default ----------

for (const [name, options, mark] of [['no option', {}, ''], ['an empty option', { options: { otlpEndpoint: '' } }, ''], ['an address that is not http', { options: { otlpEndpoint: 'ftp://127.0.0.1:4318' } }, 'not sending'],
  ['an https address on another machine', { options: { otlpEndpoint: 'https://otel.example.com:4318', otlpReports: true } }, 'not sending']] as const) {
  test(`with ${name} nothing is fetched, no session id is asked, and ${mark ? 'it is said once, and only that is written anew' : 'nothing new is written, nor said'}`, { ...options, timeoutMs: 30_000 }, async ($, on) => {
    const { clock, world } = engine(on)
    await busySession($, clock)
    const pane = await $.ui.mount(paneAt(80))
    const band = await $.ui.mount(bandAt())
    await pane.press({ key: 'done-clear' })
    await pane.press({ key: 'undo-clear' })
    await tick(clock, 120)
    expect(world.posts).toEqual([])
    expect(world.points).toEqual([])
    expect(world.asked).toBe(0)
    expect(world.roots).toBe(0)
    expect(world.writes.length).toBeGreaterThan(0)
    expect(world.writes.filter(key => !OLD_KEYS.has(key))).toEqual(mark ? ['exported'] : [])
    // Beside the undo's own toast.
    expect(world.toasts.filter(text => text.startsWith('skyggn: '))).toEqual(mark ? [STOPPED] : [])
    // The foot is the version and nothing more, but for an address that does not count: there it says nothing is sent.
    expect(laid(keyed(await pane.drawn(), 'foot'))).toBe(`[ what do these mean? ]  skyggn ${VERSION}${mark && `  ${mark}`}  [ tour ]  demo: off ▾`)
    expect((await pane.find({ key: 'foot-export' })) !== undefined).toBe(mark !== '')
    await pane.unmount()
    await band.unmount()
  })
}

test('with the option off the pane never reads how sending goes', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  let reads = 0
  let isCounting = false
  on('state.get', { plugin: 'skyggn', key: 'exported' }, (_: any, e: any, next: any) => {
    if (isCounting) reads++
    return next(e)
  })
  await busySession($, clock)
  // A start may clean what it finds; from here on, nothing reads it.
  isCounting = true
  const pane = await $.ui.mount(paneAt(80))
  const desk = await $.ui.mount(paneAt(80, 'desktop'))
  await tick(clock, 10)
  await pane.redraw(paneAt(120).props)
  await desk.redraw(paneAt(120, 'desktop').props)
  expect(reads).toBe(0)
  await pane.unmount()
  await desk.unmount()
})

// ---------- the address ----------

// The mod sends to this computer alone, whatever the scheme: what goes further goes through forwarding.
const BOTH = (hosts: string[]) => hosts.flatMap(host => [`http://${host}`, `https://${host}`])
test('an address counts only on 127.0.0.1, localhost or [::1], over http and https alike, with a user, a port or a path, in any case', () => {
  for (const on of BOTH(['127.0.0.1:4318', 'localhost:4318', 'LOCALHOST:4318', '[::1]:4318', 'u:p@127.0.0.1:4318/base', 'localhost'])) {
    expect(endpointOf(on), on).not.toBe('')
  }
  for (const off of BOTH(['otel.example.com', 'otel.example.com:4318', '192.0.2.7:4318', '127.0.0.2:4318', 'localhost.example.com:4318', '[::2]:4318', '127.0.0.1.example.com', 'u@otel.example.com', '127.0.0.1@otel.example.com:4318', '0.0.0.0:4318',
    '10.0.0.5:4318', '192.168.1.5:4318', '[fe80::1]:4318', 'host.docker.internal:4318', 'made-up.localhost:4318'])) {
    expect(endpointOf(off), off).toBe('')
  }
  // The link /skyggn-grafana gives sends nothing, and keeps taking http on any host.
  expect(grafanaOf('http://grafana.example.com:3000')).toBe('http://grafana.example.com:3000')
})

// The host is judged as a URL parser reads it, the one the engine's fetch reads: a number or an IPv6 form is read
// to the address it stands for. A backslash, or an '@' after the first '/', is read apart by a reader and the
// parser, so an address that holds one does not count.
test('an address counts by the host a URL parser reads in it, over http and https alike: a user and the forms of 127.0.0.1 and [::1] are read as fetch reads them, and a backslash or an @ in the path does not count', () => {
  for (const on of BOTH(['evil.example@127.0.0.1:4318', 'u:p@localhost:4318', '2130706433:4318', '0x7f000001:4318', '0x7f.1:4318', '127.1:4318', '0177.0.0.1:4318', '127.0.0.1.:4318', '[0:0:0:0:0:0:0:1]:4318', 'u:p%2Fq%5Cr%40s@127.0.0.1:4318'])) {
    expect(new URL(endpointOf(on)).hostname, on).toMatch(/^(127\.0\.0\.1|localhost|\[::1\])$/)
  }
  for (const off of BOTH(['evil.example\\@127.0.0.1:4318', 'evil.example\\@localhost', 'u:p@evil.example\\@[::1]:4318', 'localhost.:4318', '[::ffff:127.0.0.1]:4318', '127.0.0.1@evil.example:4318', '2130706434:4318',
    '127.0.0.1\\@evil.example', '127.0.0.1:4318/x\\y', 'u:p/q@127.0.0.1:4318', '127.0.0.1:4318/a@b', 'u:12/secret@localhost', 'localhost/x\\y'])) {
    expect(endpointOf(off), off).toBe('')
  }
  // An address the parser cannot read is off too: its port is past the last.
  expect(endpointOf('https://localhost:99999')).toBe('')
  // Shown, a name and password go as ***, and the host the parser reads stays.
  expect(shownAddress('https://u:p@otel.example.com/v1/logs')).toBe('https://***@otel.example.com/v1/logs')
  expect(new URL(endpointOf('https://u:p@localhost')).hostname).toBe('localhost')
})

test('the address counts only as http or https, without its trailing slashes, the logs path added unless there', () => {
  expect(endpointOf('http://127.0.0.1:4318')).toBe('http://127.0.0.1:4318/v1/logs')
  expect(endpointOf('http://127.0.0.1:4318/')).toBe('http://127.0.0.1:4318/v1/logs')
  expect(endpointOf('http://127.0.0.1:4318///')).toBe('http://127.0.0.1:4318/v1/logs')
  expect(endpointOf('https://localhost/collect')).toBe('https://localhost/collect/v1/logs')
  expect(endpointOf('http://127.0.0.1:4318/v1/logs')).toBe('http://127.0.0.1:4318/v1/logs')
  expect(endpointOf('http://127.0.0.1:4318/v1/logs/')).toBe('http://127.0.0.1:4318/v1/logs')
  // A pasted address keeps no space at either end.
  expect(endpointOf(' http://127.0.0.1:4318 ')).toBe('http://127.0.0.1:4318/v1/logs')
  expect(endpointOf('http://127.0.0.1:4318\n')).toBe('http://127.0.0.1:4318/v1/logs')
  expect(endpointOf('http://u:p@127.0.0.1:4318')).toBe('http://u:p@127.0.0.1:4318/v1/logs')
  expect(endpointOf('http://[::1]:4318')).toBe('http://[::1]:4318/v1/logs')
  // The path is appended, so nothing may stand after it: no query, no fragment, no space inside.
  for (const off of ['', '   ', 'ftp://127.0.0.1:4318', '127.0.0.1:4318', 'http://', 'http:///x', 'HTTP://127.0.0.1:4318', 'javascript:alert(1)', undefined, 4318, null, true,
    'http://127.0.0.1:4318?x=1', 'http://127.0.0.1:4318/?token=a', 'https://localhost/v1/logs?x', 'http://127.0.0.1:4318#top', 'http://#', 'http://?', 'http://127.0.0.1 :4318', 'http://a\tb']) {
    expect(endpointOf(off), String(off)).toBe('')
  }
})

// A port or a user is not a host, and an address holds plain visible ASCII alone.
for (const off of ['http://:4318', 'http://@', 'http://u@:1', 'http://u:p@', 'https://u@/v1/logs', 'http://[]:4318', 'http://:4318/v1/logs',
  'http://h\u00e9st:4318', 'http://127.0.0.1:4318/caf\u00e9', 'http://127.0.0.1\u00a0:4318', 'http://127.0.0.1:4318/\u200b', 'http://127.0.0.1:4318\u0000', 'http://127.0.0.1:4318/\x7f', 'http://\uff48:4318']) {
  test(`${JSON.stringify(off)} is off`, () => {
    expect(endpointOf(off)).toBe('')
  })
}

test('a host with a user, a port or both still counts', () => {
  expect(endpointOf('https://u@localhost:1')).toBe('https://u@localhost:1/v1/logs')
  expect(endpointOf('https://u:p@localhost')).toBe('https://u:p@localhost/v1/logs')
  expect(endpointOf('https://localhost:4318')).toBe('https://localhost:4318/v1/logs')
  expect(endpointOf('http://u@localhost:1')).toBe('http://u@localhost:1/v1/logs')
  expect(endpointOf('http://u@[::1]:4318')).toBe('http://u@[::1]:4318/v1/logs')
  expect(endpointOf('https://localhost/a~b_c-d.e!$&\'()*+,;=')).toBe("https://localhost/a~b_c-d.e!$&'()*+,;=/v1/logs")
})

for (const [given, url] of [['http://127.0.0.1:4318/', LOGS], ['http://127.0.0.1:4318/v1/logs', LOGS], ['https://localhost:9443/base//', 'https://localhost:9443/base/v1/logs']] as const) {
  test(`set to ${given}, the records go to ${url}`, { options: { otlpEndpoint: given } }, async ($, on) => {
    const { clock, world } = engine(on)
    await start($)
    await tick(clock)
    expect(world.posts.map(p => p.url)).toEqual([url])
  })
}

test('a project is the last segment of the working folder', () => {
  expect(projectOf('/home/someone/dev/harbor')).toBe('harbor')
  expect(projectOf('/home/someone/dev/harbor/')).toBe('harbor')
  expect(projectOf('C:\\Users\\someone\\harbor')).toBe('harbor')
  expect(projectOf('/')).toBe('')
  expect(projectOf(undefined)).toBe('')
  // One line of plain text: a control character in the folder's name is a space.
  expect(projectOf('/home/someone/dev/har\nbor')).toBe('har bor')
  expect(projectOf('/x/a\r\tb\u0000c\u007f\u0085d\u2028e')).toBe('a  b c  d e')
  // And no double quote: the pick is read back out of a label's quoted value.
  expect(projectOf('/x/p | 1",session_id="2"x')).toBe("p | 1',session_id='2'x")
})

// ---------- what a record holds ----------

test('a spawned agent gives one POST of well-formed OTLP JSON, with every attribute the contract names', ON, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await $.tool.call({ tool: 'Workflow', script: 'x', tool_use_id: 'tu' })
  await spawn($, 'lead')
  await spawn($, 'w1', { workflow: { runId: 'wf_real', agentIndex: 1 }, parentAgentId: 'lead' })
  await step($, 'w1')
  await $.tool.call({ tool: 'Read', file_path: '/x', agentId: 'w1', tool_use_id: 'r1' })
  expect(world.posts).toEqual([])
  await tick(clock)
  expect(world.posts).toHaveLength(1)
  const [post] = world.posts
  expect(post?.url).toBe(LOGS)
  expect(post?.init.method).toBe('POST')
  expect(post?.init.headers).toEqual({ 'content-type': 'application/json' })
  // One resource, one scope, the service named and versioned.
  expect(Object.keys(post?.parsed)).toEqual(['resourceLogs'])
  expect(post?.parsed.resourceLogs).toHaveLength(1)
  expect(post?.parsed.resourceLogs[0].resource).toEqual({ attributes: [
    { key: 'service.name', value: { stringValue: 'skyggn' } },
    { key: 'service.version', value: { stringValue: VERSION } },
  ] })
  expect(post?.parsed.resourceLogs[0].scopeLogs).toHaveLength(1)
  expect(post?.parsed.resourceLogs[0].scopeLogs[0].scope).toEqual({ name: 'skyggn', version: VERSION })
  // The session's own record, two agents, the run.
  expect(post?.records.map(r => r.name).sort()).toEqual(['agent', 'agent', 'session', 'workflow'])
  const now = NOW + SECOND
  for (const r of post?.records ?? []) {
    expect(Object.keys(r.raw).sort()).toEqual(['attributes', 'body', 'observedTimeUnixNano', 'severityNumber', 'severityText', 'timeUnixNano'])
    expect(r.time).toBe(`${now}000000`)
    expect(r.raw.observedTimeUnixNano).toBe(`${now}000000`)
    expect(r.body).toBe(`skyggn.${r.name}`)
    expect([r.severity, r.severityText]).toEqual([9, 'INFO'])
    // Every record says what it is, which session, its project, its pick and its start.
    expect(r.attrs).toMatchObject({ 'event.name': r.name, 'session.id': SESSION, project: 'harbor', ...namedAs(NOW, 'harbor', SESSION) })
    expect((r.raw.attributes as { key: string }[]).slice(0, 5).map(a => a.key)).toEqual(['event.name', 'session.id', 'project', 'session.pick', 'session.started_at'])
  }
  expect(newest(world, 'agent', 'agent_id', 'w1')?.attrs).toEqual({
    'event.name': 'agent', 'session.id': SESSION, project: 'harbor', ...namedAs(NOW, 'harbor', SESSION),
    agent_id: 'w1', parent_agent_id: 'lead', 'workflow.run_id': 'wf_real', 'workflow.name': 'nightly-audit', 'agent.name': 'w1',
    agent_type: 'general-purpose', model: 'claude-sonnet-5-5', state: 'running', background: true,
    started_at: NOW, duration_ms: SECOND, steps: 1, tool_calls: 1, tokens: 117,
    input_tokens: 100, output_tokens: 10, cache_read_tokens: 5, cache_creation_tokens: 2,
  })
  // An attribute with no value is left out: a lead agent has no parent and no run.
  expect(newest(world, 'agent', 'agent_id', 'lead')?.attrs).toEqual({
    'event.name': 'agent', 'session.id': SESSION, project: 'harbor', ...namedAs(NOW, 'harbor', SESSION), agent_id: 'lead', 'agent.name': 'lead',
    agent_type: 'general-purpose', model: 'claude-sonnet-5-5', state: 'running', background: true,
    started_at: NOW, duration_ms: SECOND, steps: 0, tool_calls: 0, tokens: 0, input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
  })
  // The session's own record keeps its started_at too.
  expect(newest(world, 'session')?.attrs).toEqual({ 'event.name': 'session', 'session.id': SESSION, project: 'harbor', ...namedAs(NOW, 'harbor', SESSION), surface: 'terminal', 'skyggn.version': VERSION, started_at: NOW })
  expect(newest(world, 'workflow')?.attrs).toEqual({
    'event.name': 'workflow', 'session.id': SESSION, project: 'harbor', ...namedAs(NOW, 'harbor', SESSION), 'workflow.run_id': 'wf_real', 'workflow.name': 'nightly-audit',
    state: 'running', agents: 1, agents_ended: 0, agents_failed: 0, tokens: 117, started_at: NOW, duration_ms: SECOND,
  })
  // 64-bit integers go as strings of digits, booleans as booleans.
  const raw = (post?.records.find(r => r.attrs.agent_id === 'w1')?.raw.attributes ?? []) as { key: string; value: object }[]
  expect(raw.find(a => a.key === 'tokens')?.value).toEqual({ intValue: '117' })
  expect(raw.find(a => a.key === 'background')?.value).toEqual({ boolValue: true })
  // Asked once, and delivered: the next ticks send nothing.
  await tick(clock, 10)
  expect(world.posts).toHaveLength(1)
  expect(world.asked).toBe(1)
})

test('an unknown working folder leaves the project out, and a Desktop session says so', ON, async ($, on) => {
  const { clock, world } = engine(on)
  await start($, '/', 'desktop')
  await tick(clock)
  expect(newest(world, 'session')?.attrs).toEqual({ 'event.name': 'session', 'session.id': SESSION, ...namedAs(NOW, '', SESSION), surface: 'desktop', 'skyggn.version': VERSION, started_at: NOW })
})

test('an agent\'s end, its failure and why, and a stop each go out as they happen', ON, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'fine')
  await spawn($, 'broke')
  await spawn($, 'cut')
  await tick(clock)
  await step($, 'broke')
  await end($, 'fine', 'answer', 'all good')
  await end($, 'broke', 'error')
  await end($, 'cut', 'aborted')
  await tick(clock)
  expect(world.posts).toHaveLength(2)
  const at = NOW + SECOND
  expect(newest(world, 'agent', 'agent_id', 'fine')?.attrs).toMatchObject({ state: 'done', started_at: NOW, ended_at: at, duration_ms: SECOND })
  expect(newest(world, 'agent', 'agent_id', 'fine')?.severityText).toBe('INFO')
  const broke = newest(world, 'agent', 'agent_id', 'broke')
  expect(broke?.attrs).toMatchObject({ state: 'failed', why: 'API error', ended_at: at, steps: 1 })
  expect([broke?.severity, broke?.severityText]).toEqual([17, 'ERROR'])
  expect(newest(world, 'agent', 'agent_id', 'cut')?.attrs).toMatchObject({ state: 'stopped', ended_at: at })
  expect(newest(world, 'agent', 'agent_id', 'cut')?.attrs.why).toBeUndefined()
  expect(newest(world, 'agent', 'agent_id', 'cut')?.attrs.presumed).toBeUndefined()
})

test('a quiet agent goes out as a warning once quietMinutes pass, and running again once it is heard', { options: { otlpEndpoint: ADDR, quietMinutes: 1 }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'slow')
  await tick(clock)
  expect(newest(world, 'agent')?.attrs.state).toBe('running')
  await tick(clock, 59)
  expect(world.posts).toHaveLength(1)
  await tick(clock, 2)
  const quiet = newest(world, 'agent')
  expect(quiet?.attrs.state).toBe('quiet')
  expect([quiet?.severity, quiet?.severityText]).toEqual([13, 'WARN'])
  await step($, 'slow')
  await tick(clock)
  expect(newest(world, 'agent')?.attrs).toMatchObject({ state: 'running', steps: 1 })
  expect(ofKind(world, 'agent').map(r => r.attrs.state)).toEqual(['running', 'quiet', 'running'])
})

test('an agent the session lists as waiting goes out as waiting, then done when the list says so', ON, async ($, on) => {
  let status = 'running'
  const { clock, world } = engine(on, { listed: () => [{ id: 'held', status, description: 'held', type: 'general-purpose' }] })
  await start($)
  await spawn($, 'held')
  await tick(clock)
  status = 'waiting'
  await tick(clock)
  expect(newest(world, 'agent')?.attrs.state).toBe('waiting')
  status = 'completed'
  await tick(clock)
  expect(newest(world, 'agent')?.attrs).toMatchObject({ state: 'done', ended_at: NOW + 3 * SECOND })
  expect(ofKind(world, 'agent').map(r => r.attrs.state)).toEqual(['running', 'waiting', 'done'])
})

test('a stop taken from the pane goes out as stopping, then stopped by the agent\'s own end', ON, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'a1')
  await tick(clock)
  const pane = await $.ui.mount(paneAt(80))
  await pane.press({ key: 'ao-a1' })
  await pane.press({ key: 'as-a1' })
  await pane.press({ key: 'ay-a1' })
  await tick(clock)
  expect(newest(world, 'agent')?.attrs.state).toBe('stopping')
  await end($, 'a1', 'aborted')
  await tick(clock)
  expect(ofKind(world, 'agent').map(r => r.attrs.state)).toEqual(['running', 'stopping', 'stopped'])
  await pane.unmount()
})

test('an agent the stale rule ends goes out as stopped and presumed, and as running should it come back', { options: { otlpEndpoint: ADDR, staleMinutes: 1, quietMinutes: 5 }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'lost')
  await tick(clock, 62)
  const gone = newest(world, 'agent')
  expect(gone?.attrs).toMatchObject({ state: 'stopped', presumed: true })
  expect(gone?.attrs.ended_at).toBeGreaterThan(NOW + MINUTE)
  await step($, 'lost')
  await tick(clock)
  expect(newest(world, 'agent')?.attrs.state).toBe('running')
  expect(newest(world, 'agent')?.attrs.presumed).toBeUndefined()
  expect(ofKind(world, 'agent').map(r => r.attrs.state)).toEqual(['running', 'stopped', 'running'])
})

test('a held agent with a stop taken goes out as stopping', ON, async ($, on) => {
  const { clock, world } = engine(on, { listed: () => [{ id: 'held', status: 'waiting', description: 'held', type: 'general-purpose' }] })
  await start($)
  await spawn($, 'held')
  await tick(clock, 2)
  expect(newest(world, 'agent')?.attrs.state).toBe('waiting')
  const pane = await $.ui.mount(paneAt(80))
  await pane.press({ key: 'ao-held' })
  await pane.press({ key: 'as-held' })
  await pane.press({ key: 'ay-held' })
  await tick(clock)
  expect(newest(world, 'agent')?.attrs.state).toBe('stopping')
  await pane.unmount()
})

test('presumed is never sent on a running agent', () => {
  const running = agentRecord({ ...endedCard('a1'), status: 'running', endedAt: 0, presumed: true }, undefined, NOW, MINUTE, RULES)
  expect(running.fields.find(([key]) => key === 'presumed')?.[1]).toBeUndefined()
  const gone = agentRecord({ ...endedCard('a1'), status: 'stopped', presumed: true }, undefined, NOW, MINUTE, { ...RULES, shown: () => 'stopped' })
  expect(gone.fields.find(([key]) => key === 'presumed')?.[1]).toBe(true)
})

// ---------- workflows ----------

test('a workflow goes out with its counts, its inferred halt and the halt\'s lift, then its end', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await $.tool.call({ tool: 'Workflow', script: 'x', tool_use_id: 'tu' })
  await spawn($, 'w1', { workflow: { runId: 'wf_real', agentIndex: 1 } })
  await spawn($, 'w2', { workflow: { runId: 'wf_real', agentIndex: 2 } })
  await tick(clock)
  expect(newest(world, 'workflow')?.attrs).toMatchObject({ 'workflow.run_id': 'wf_real', 'workflow.name': 'nightly-audit', state: 'running', agents: 2, agents_ended: 0, agents_failed: 0 })
  await tick(clock, 14)
  await end($, 'w1', 'error')
  await tick(clock)
  expect(newest(world, 'workflow')?.attrs).toMatchObject({ state: 'running', agents_ended: 1, agents_failed: 1 })
  expect(newest(world, 'workflow')?.severityText).toBe('INFO')
  // Its last agent at work cut short, with nothing started again: taken as stopped. A run with a
  // failed agent says failed, its worst ending.
  await end($, 'w2', 'aborted')
  await tick(clock)
  const halted = newest(world, 'workflow')
  expect(halted?.attrs).toMatchObject({ state: 'failed', halted: true, agents: 2, agents_ended: 2, agents_failed: 1 })
  expect(halted?.severityText).toBe('ERROR')
  // A second try asks at once: the halt is lifted, and the run is at work again.
  await step($, 'second-try')
  await tick(clock)
  const lifted = newest(world, 'workflow')
  expect(lifted?.attrs).toMatchObject({ state: 'running' })
  expect(lifted?.attrs.halted).toBeUndefined()
  // Its notification ends it, with its time.
  await end($, 'second-try', 'answer')
  await $.prompt.submit({ text: '<task-notification>\n<task-id>task9</task-id>\n<status>completed</status>\n<summary>x</summary>\n</task-notification>', wait: false, origin: { kind: 'task-notification' } })
  await tick(clock)
  const ended = newest(world, 'workflow')
  expect(ended?.attrs).toMatchObject({ state: 'failed', ended_at: NOW + 18 * SECOND, duration_ms: 18 * SECOND })
  expect(ofKind(world, 'workflow').map(r => [r.attrs.state, r.attrs.halted ?? false])).toEqual([['running', false], ['running', false], ['failed', true], ['running', false], ['failed', false]])
})

test('a halt that changes nothing else still sends halted', () => {
  const rules: Rules = { ...RULES, runState: () => 'stopped' }
  const mine = [{ ...endedCard('w1'), runId: 'wf', status: 'stopped' as const }]
  const run = { id: 'wf', name: 'nightly', startedAt: NOW - 2 * MINUTE }
  const before = runRecord(run, mine, NOW, rules)
  const halted = runRecord({ ...run, haltedAt: NOW - 30 * SECOND }, mine, NOW, rules)
  expect(isDue(halted, toldAfter({}, [before]), NOW + SECOND)).toBe(true)
  expect(halted.fields.find(([key]) => key === 'halted')?.[1]).toBe(true)
})

// A second try that works on after its spawned agent is cut, and is cut in turn, halts the run
// after its last known agent's end.
test('a halted run tells its time as the pane does, up to the halt', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await $.tool.call({ tool: 'Workflow', script: 'x', tool_use_id: 'tu' })
  await spawn($, 'w1', { workflow: { runId: 'wf_real', agentIndex: 1 } })
  await tick(clock, 5)
  await end($, 'w1', 'aborted')
  await step($, 'second-try')
  await tick(clock, 20)
  await end($, 'second-try', 'aborted')
  await tick(clock, 2)
  const pane = await $.ui.mount(paneAt(100))
  expect(laid(keyed(await pane.drawn(), 'r-wf_real'))).toMatch(/ 25s$/)
  expect(newest(world, 'workflow')?.attrs).toMatchObject({ state: 'stopped', halted: true, duration_ms: 25 * SECOND })
  expect(newest(world, 'workflow')?.attrs.ended_at).toBeUndefined()
  await pane.unmount()
})

// ---------- tasks ----------

test('a task goes out by its description, or with none by its kind: its command never', ON, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'rm -rf /tmp/SECRET-COMMAND && make', description: 'build the site', run_in_background: true })
  await $.tool.call({ tool: 'Bash', command: 'curl https://example.com/SECRET-COMMAND-2', run_in_background: true })
  await $.tool.call({ tool: 'Monitor', command: 'tail -f SECRET-COMMAND-3.log' } as any)
  await spawn($, 'owner')
  await $.tool.call({ tool: 'Bash', command: 'sleep 99', description: 'agent job', run_in_background: true, agentId: 'owner', tool_use_id: 'b4' })
  await tick(clock)
  expect(newest(world, 'task', 'task_id', 'bg-1')?.attrs).toEqual({ 'event.name': 'task', 'session.id': SESSION, project: 'harbor', ...namedAs(NOW, 'harbor', SESSION), task_id: 'bg-1', task_kind: 'shell', 'task.name': 'build the site', state: 'running', started_at: NOW, duration_ms: SECOND })
  expect(newest(world, 'task', 'task_id', 'bg-2')?.attrs).toMatchObject({ task_kind: 'shell', 'task.name': 'shell' })
  expect(newest(world, 'task', 'task_id', 'mon-3')?.attrs).toMatchObject({ task_kind: 'monitor', 'task.name': 'monitor' })
  expect(newest(world, 'task', 'task_id', 'bg-4')?.attrs).toMatchObject({ 'task.name': 'agent job', agent_id: 'owner' })
  // Its end goes out, and the three ways tasks end.
  await turnEnds($, ['bg-4'])
  await $.prompt.submit({ text: '<task-notification>\n<task-id>bg-1</task-id>\n<status>failed</status>\n<summary>x</summary>\n</task-notification>', wait: false, origin: { kind: 'task-notification' } })
  await $.prompt.submit({ text: '<task-notification>\n<task-id>mon-3</task-id>\n<status>completed</status>\n<summary>x</summary>\n</task-notification>', wait: false, origin: { kind: 'task-notification' } })
  await tick(clock)
  const failed = newest(world, 'task', 'task_id', 'bg-1')
  expect(failed?.attrs).toMatchObject({ state: 'failed', ended_at: NOW + SECOND })
  expect(failed?.severityText).toBe('ERROR')
  expect(newest(world, 'task', 'task_id', 'bg-2')?.attrs).toMatchObject({ state: 'ended', ended_at: NOW + SECOND })
  expect(newest(world, 'task', 'task_id', 'mon-3')?.attrs).toMatchObject({ state: 'done' })
  expect(newest(world, 'task', 'task_id', 'bg-4')?.attrs.state).toBe('running')
  for (const p of world.posts) expect(p.init.body).not.toMatch(/SECRET-COMMAND|rm -rf|curl|tail -f|sleep 99/)
})

test('a task kept by 0.8.0 has no name of its own, and goes out by its kind', ON, async ($, on) => {
  const { clock, world } = engine(on)
  const old = { 'bg-old': { id: 'bg-old', kind: 'shell', label: 'npm run SECRET-LABEL', status: 'running', startedAt: NOW - MINUTE, endedAt: 0 } }
  on('state.get', { plugin: 'skyggn', key: 'tasks' }, () => ({ value: { value: old, version: 1 } }))
  await start($)
  await tick(clock)
  expect(newest(world, 'task')?.attrs).toMatchObject({ task_id: 'bg-old', 'task.name': 'shell', state: 'running', started_at: NOW - MINUTE })
  expect(world.posts[0]?.init.body).not.toContain('SECRET-LABEL')
})

// ---------- what is never sent ----------

test('no body ever holds what an agent was asked, said or found, nor a tool line', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  on('turn.step', { agentId: 'talker' }, async function* (_: any, e: any) {
    const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: e.model }
    return { turnId: e.turnId, index: e.index, answer: 'MARK-SAID it went fine', toolUses: [], stopReason: 'end_turn', usage }
  })
  await start($)
  await spawn($, 'talker', { prompt: 'MARK-ASKED look into the build' })
  await tick(clock)
  await step($, 'talker')
  await $.tool.call({ tool: 'Bash', command: 'grep MARK-TOOL-LINE src', agentId: 'talker', tool_use_id: 'g1' })
  await $.tool.call({ tool: 'WebFetch', url: 'https://example.com/MARK-URL', prompt: 'MARK-PROMPT', agentId: 'talker', tool_use_id: 'g2' })
  await $.tool.call({ tool: 'Bash', command: 'MARK-COMMAND --watch', run_in_background: true, agentId: 'talker', tool_use_id: 'g3' })
  await tick(clock, 40)
  await end($, 'talker', 'answer', 'MARK-REPORT found three things')
  await tick(clock, 40)
  const pane = await $.ui.mount(paneAt(80))
  // The words are kept, and drawn: the pane has them, the bodies never do.
  await pane.press({ key: 'done-toggle' })
  await pane.press({ key: 'ao-talker' })
  expect(JSON.stringify(await pane.drawn())).toContain('MARK-REPORT')
  await pane.unmount()
  expect(world.posts.length).toBeGreaterThan(2)
  for (const p of world.posts) expect(p.init.body).not.toMatch(/MARK-|look into|went fine|three things|grep|example\.com|--watch/)
})

// Claude Code names a workflow agent given no label by its prompt's first 60 characters, and
// hands that to agent.spawn as its description.
test('a workflow agent named by how its prompt starts goes out by its type; a real label still goes out', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const asked = 'Look   into MARK-ASKED the\tbilling export for acme and fix whatever is broken there, then report back'
  const ellipsis = 'Write the MARK-CUT release notes for every package that changed since the last tag'
  const plain = 'Check MARK-SHORT'
  const { clock, world } = engine(on, { ids: { [asked.slice(0, 60)]: 'wf-unlabeled', [`${ellipsis.slice(0, 59)}…`]: 'wf-cut', [plain]: 'wf-short' } })
  await start($)
  await $.tool.call({ tool: 'Workflow', script: 'x', tool_use_id: 'tu' })
  await spawn($, asked.slice(0, 60), { prompt: asked, workflow: { runId: 'wf_real', agentIndex: 1 } })
  await spawn($, `${ellipsis.slice(0, 59)}…`, { prompt: ellipsis, subagentType: undefined, workflow: { runId: 'wf_real', agentIndex: 2 } })
  await spawn($, plain, { prompt: plain, workflow: { runId: 'wf_real', agentIndex: 3 } })
  // A real label, in the workflow and out of it: an Agent call's description is written as one.
  await spawn($, 'billing audit', { prompt: 'Go over MARK-REAL-PROMPT the export', workflow: { runId: 'wf_real', agentIndex: 4 } })
  await spawn($, 'Look into the build', { prompt: 'Look into the build and say what broke' })
  await tick(clock)
  await end($, 'wf-unlabeled', 'answer')
  await tick(clock)
  const names = Object.fromEntries(ofKind(world, 'agent').map(r => [r.attrs.agent_id, r.attrs['agent.name']]))
  expect(names).toEqual({ 'wf-unlabeled': 'general-purpose', 'wf-cut': 'agent', 'wf-short': 'general-purpose', 'billing audit': 'billing audit', 'Look into the build': 'Look into the build' })
  expect(newest(world, 'agent', 'agent_id', 'wf-unlabeled')?.attrs.state).toBe('done')
  for (const p of world.posts) expect(p.init.body).not.toMatch(/MARK-|acme|release notes/)
  // The pane shows what it showed.
  const pane = await $.ui.mount(paneAt(160))
  await pane.press({ key: 'ro-wf_real' })
  expect(JSON.stringify(await pane.drawn())).toContain('MARK-CUT')
  await pane.unmount()
})

test('the name an agent goes out by: its label, unless it is a workflow agent\'s prompt start', () => {
  const c = { ...endedCard('x'), runId: 'wf', task: 'Fix the flaky test in src/a.ts and say why it failed' }
  expect(agentName({ ...c, label: 'Fix the flaky test in src/a.ts' })).toBe('general-purpose')
  expect(agentName({ ...c, label: 'Fix the flaky test...' })).toBe('general-purpose')
  expect(agentName({ ...c, label: 'Fix the flaky test…', type: '' })).toBe('agent')
  expect(agentName({ ...c, label: 'flaky test' })).toBe('flaky test')
  expect(agentName({ ...c, label: 'Fix the flaky test', runId: '' })).toBe('Fix the flaky test')
  expect(agentName({ ...c, label: 'agent 2', task: undefined })).toBe('agent 2')
})

test('a loop no spawn named is in no body', ON, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'real')
  await step($, 'fork-xyz')
  await tick(clock, 3)
  expect(ofKind(world, 'agent').map(r => r.attrs.agent_id)).toEqual(['real'])
  for (const p of world.posts) expect(p.init.body).not.toContain('fork-xyz')
})

test('nothing of a demo is sent, while a real agent\'s records still are', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'real-one')
  await command($, 'skyggn-demo', 'nested')
  const pane = await $.ui.mount(paneAt(80))
  await tick(clock, 3)
  await end($, 'real-one', 'answer')
  await tick(clock, 3)
  await pane.press({ key: 'ao-demo-plan' })
  await tick(clock, 3)
  expect(ofKind(world, 'agent').map(r => [r.attrs.agent_id, r.attrs.state])).toEqual([['real-one', 'running'], ['real-one', 'done']])
  expect(allOf(world).map(r => r.name).sort()).toEqual(['agent', 'agent', 'session'])
  for (const p of world.posts) expect(p.init.body).not.toMatch(/demo/i)
  // The session's point names the real session alone.
  expect(world.points.map(p => p.attrs['session.id'])).toEqual([SESSION])
  for (const p of world.points) expect(p.init.body).not.toMatch(/demo/i)
  await pane.unmount()
})

// ---------- when a record goes ----------

test('the session\'s record goes once, however many POSTs follow', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await busySession($, clock)
  await start($)
  await tick(clock, 5)
  expect(world.posts.length).toBeGreaterThanOrEqual(2)
  expect(ofKind(world, 'session')).toHaveLength(1)
})

test('an agent at work sends its figures again every 30 seconds while they change, and not sooner', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'worker')
  await tick(clock)
  // A step every five seconds: its tokens grow at each.
  for (let i = 0; i < 18; i++) {
    await step($, 'worker')
    await tick(clock, 5)
  }
  const sent = ofKind(world, 'agent').map(r => Number(r.time.slice(0, -6)) - NOW)
  expect(sent).toEqual([1, 31, 61, 91].map(s => s * SECOND))
  // The figures are the newest at each.
  expect(ofKind(world, 'agent').map(r => r.attrs.steps)).toEqual([0, 6, 12, 18])
  // Still, it sends nothing: its figures stand.
  await tick(clock, 90)
  expect(ofKind(world, 'agent')).toHaveLength(4)
  // Ended, it goes at once; figures that come after its end, once more.
  await end($, 'worker', 'answer')
  await tick(clock)
  expect(newest(world, 'agent')?.attrs).toMatchObject({ state: 'done', steps: 18 })
  await step($, 'worker')
  await end($, 'worker', 'answer')
  await tick(clock)
  expect(newest(world, 'agent')?.attrs).toMatchObject({ state: 'done', steps: 19 })
  await tick(clock, 60)
  expect(ofKind(world, 'agent')).toHaveLength(6)
})

test('a workflow at work sends its tokens again every 30 seconds too', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await $.tool.call({ tool: 'Workflow', script: 'x', tool_use_id: 'tu' })
  await spawn($, 'w1', { workflow: { runId: 'wf_real', agentIndex: 1 } })
  await tick(clock)
  for (let i = 0; i < 7; i++) {
    await step($, 'w1')
    await tick(clock, 5)
  }
  expect(ofKind(world, 'workflow').map(r => r.attrs.tokens)).toEqual([0, 6 * 117])
})

test('201 changes go out as 200, then 1', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  for (let i = 0; i < 200; i++) await $.tool.call({ tool: 'Bash', command: 'sleep 9', description: `job ${i}`, run_in_background: true })
  await tick(clock)
  expect(world.posts.map(p => p.records.length)).toEqual([BATCH])
  await tick(clock)
  expect(world.posts.map(p => p.records.length)).toEqual([BATCH, 1])
  expect(new Set(allOf(world).map(r => `${r.name}:${r.attrs.task_id ?? ''}`)).size).toBe(201)
  await tick(clock, 5)
  expect(world.posts).toHaveLength(2)
})

// ---------- when the far end fails ----------

test('a failed POST is tried again after 5 s, doubling to 60 s, and what was noticed meanwhile goes in order once one answers', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let answer: Answer = 'fail'
  const { clock, world } = engine(on, { answer: () => answer })
  await start($)
  await spawn($, 'a1')
  await tick(clock)
  // Rejected and refused alike: each failure waits longer.
  let i = 0
  answer = 'fail'
  for (; i < 9 * 60; i++) {
    if (i === 30) answer = 'reject'
    if (i === 100) await step($, 'a1')
    if (i === 200) await end($, 'a1', 'error')
    await tick(clock)
  }
  const gaps = world.posts.map(p => p.at).slice(1).map((at, n) => (at - (world.posts[n]?.at ?? 0)) / SECOND)
  expect(gaps.slice(0, 7)).toEqual([5, 10, 20, 40, 60, 60, 60])
  expect(world.told).toEqual([])
  // Each try carries what waits, the oldest first: what the first tick noticed leads every one
  // (the session's record goes in once its id is known, after the agent's).
  for (const p of world.posts) expect(p.records.slice(0, 2).map(r => `${r.name}:${r.attrs.state ?? ''}`)).toEqual(['agent:running', 'session:'])
  // Back: one POST takes all that waits, in the order noticed, each record at its own time.
  answer = 'ok'
  const tries = world.posts.length
  await tick(clock, 61)
  expect(world.posts.length).toBe(tries + 1)
  const back = world.posts.at(-1)?.records ?? []
  expect(back.map(r => r.name)).toEqual(['agent', 'session', 'agent', 'agent'])
  const agents = back.filter(r => r.name === 'agent')
  expect(agents.map(r => [r.attrs.state, r.attrs.steps, Number(r.time.slice(0, -6)) - NOW])).toEqual([['running', 0, 1 * SECOND], ['running', 1, 102 * SECOND], ['failed', 1, 202 * SECOND]])
  expect(agents.at(-1)?.attrs).toMatchObject({ why: 'API error' })
  // What was delivered of a subject is its last record.
  expect(world.told).toHaveLength(1)
  expect(world.told[0]?.['agent:a1']?.at).toBe(NOW + 202 * SECOND)
  await tick(clock, 30)
  expect(world.posts.length).toBe(tries + 1)
  answer = 'fail'
  await spawn($, 'a2')
  await tick(clock)
  await tick(clock, 5)
  expect(world.posts.length).toBe(tries + 3)
  const [failedAt = 0, againAt = 0] = world.posts.slice(-2).map(p => p.at)
  expect(againAt - failedAt).toBe(5 * SECOND)
})

test('a POST that never answers holds back the next, while the poller still sweeps and draws', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let status = 'running'
  const { clock, world } = engine(on, { listed: () => [{ id: 'a1', status, description: 'a1', type: 'general-purpose' }], answer: () => 'hang' })
  await start($)
  await spawn($, 'a1')
  const pane = await $.ui.mount(paneAt(80))
  await tick(clock)
  expect(world.posts).toHaveLength(1)
  const listed = world.listed
  const drawn = world.invalidations
  // The list ends the agent: the sweep writes it, and the pane shows it.
  status = 'completed'
  await tick(clock, 3)
  expect(world.listed).toBe(listed + 1)
  expect(laid(keyed(await pane.drawn(), 'done-toggle'))).toBe('▸ finished (1)')
  // Running again, ticks go on asking the list, and the clock alone still redraws.
  status = 'running'
  await spawn($, 'a2')
  await tick(clock, 20)
  expect(world.listed).toBeGreaterThan(listed + 15)
  expect(world.invalidations).toBeGreaterThan(drawn)
  expect(world.posts).toHaveLength(1)
  expect(world.told).toEqual([])
  await pane.unmount()
})

test('the session\'s id is asked before each POST, only when something waits, and again at the next tick after a failure', ON, async ($, on) => {
  const { clock, world } = engine(on, { idRefusals: 1 })
  await start($)
  await tick(clock)
  expect(world.posts).toEqual([])
  await tick(clock)
  expect(world.posts).toHaveLength(1)
  expect(newest(world, 'session')?.attrs['session.id']).toBe(SESSION)
  // Nothing waits: nothing is asked.
  await tick(clock, 5)
  expect(world.asked).toBe(2)
  await spawn($, 'a1')
  await tick(clock, 5)
  expect(world.posts).toHaveLength(2)
  expect(world.asked).toBe(3)
})

// A /clear goes on under a new session id, and no session.start fires for it.
test('after a /clear the records go under the new session\'s id, which sends its own session record', ON, async ($, on) => {
  let id = 'first-id'
  const { clock, world } = engine(on, { sessionId: () => id })
  await start($)
  await spawn($, 'before')
  await tick(clock)
  id = 'second-id'
  await spawn($, 'after')
  await tick(clock, 3)
  const ids = world.posts.map(p => [...new Set(p.records.map(r => r.attrs['session.id']))])
  expect(ids).toEqual([['first-id'], ['second-id']])
  expect(ofKind(world, 'session').map(r => r.attrs['session.id'])).toEqual(['first-id', 'second-id'])
  expect(world.posts[1]?.records.map(r => `${r.name}:${r.attrs.agent_id ?? ''}`).sort()).toEqual(['agent:after', 'session:'])
  // An earlier agent's later word goes under the id the session has now.
  await end($, 'before', 'answer')
  await tick(clock)
  expect(newest(world, 'agent', 'agent_id', 'before')?.attrs).toMatchObject({ state: 'done', 'session.id': 'second-id' })
  expect(world.told.at(-1)).toMatchObject({ 'session:first-id': {}, 'session:second-id': {} })
})

test('no body ever goes out with an empty session id: it waits for one', ON, async ($, on) => {
  let id: unknown = ''
  const { clock, world } = engine(on, { sessionId: () => id })
  await start($)
  await spawn($, 'a1')
  await tick(clock, 3)
  expect(world.posts).toEqual([])
  expect(world.asked).toBe(3)
  id = SESSION
  await tick(clock)
  expect(allOf(world).map(r => r.attrs['session.id'])).toEqual([SESSION, SESSION])
})

test('a session id that never answers holds back sending, not the sweep', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { sessionId: () => new Promise(() => {}), listed: () => [{ id: 'a1', status: 'running', description: 'a1', type: 'general-purpose' }] })
  await start($)
  await spawn($, 'a1')
  const pane = await $.ui.mount(paneAt(80))
  const drawn = world.invalidations
  await tick(clock, 20)
  expect(world.listed).toBeGreaterThan(15)
  expect(world.invalidations).toBeGreaterThan(drawn)
  // One turn at sending at a time, each ask given up at its bound of 3 seconds and asked again at a later tick:
  // more than once in 20 seconds, at most once in each 3, and nothing is sent.
  expect(world.asked).toBeGreaterThan(1)
  expect(world.asked).toBeLessThanOrEqual(7)
  expect(world.posts).toEqual([])
  await pane.unmount()
})

test('a session id that does not answer once is given up at its bound, and the next ask sends what waits', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let asks = 0
  const { clock, world } = engine(on, { sessionId: () => (++asks === 1 ? new Promise(() => {}) : SESSION) })
  await start($)
  await spawn($, 'a1')
  await tick(clock, 2)
  expect(world.posts).toEqual([])
  await tick(clock, 6)
  expect(world.asked).toBeGreaterThan(1)
  expect(world.posts.length).toBeGreaterThan(0)
  expect(world.posts[0]?.records.map(r => r.name)).toContain('agent')
})

test('/skyggn-grafana with a session id that never answers answers at the bound, with no id in its link', { options: { otlpEndpoint: ADDR, grafanaUrl: 'http://127.0.0.1:3000' }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on, { sessionId: () => new Promise(() => {}) })
  await start($)
  let reply = ''
  void command($, 'skyggn-grafana').then((r: any) => {
    reply = String(r?.text)
  })
  await clock.advance(2 * SECOND)
  expect(reply).toBe('')
  await clock.advance(SECOND)
  await clock.settle()
  expect(reply.split('\n').at(-1)).toBe('this session: http://127.0.0.1:3000/d/skyggn-session')
})

test('a POST that never settles frees the sending at its bound, past the engine\'s own 30 seconds: what waits goes again', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let posts = 0
  const { clock, world } = engine(on, { answer: () => (++posts === 1 ? 'hang' : 'ok') })
  await start($)
  await spawn($, 'a1')
  await tick(clock, 30)
  expect(world.posts).toHaveLength(1)
  await tick(clock, 20)
  expect(world.posts.length).toBeGreaterThan(1)
  expect(world.told.length).toBeGreaterThan(0)
})

test('a POST answered with a redirect is not followed and stops the sending for the load: no retry, no point, one toast, and /skyggn-grafana says why', { options: { otlpEndpoint: ADDR, grafanaUrl: 'http://127.0.0.1:3000' }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { answer: () => 'moved', listed: () => [{ id: 'a1', status: 'running', description: 'a1', type: 'general-purpose' }] })
  await start($)
  await spawn($, 'a1')
  await tick(clock, 3)
  // Each POST asks not to follow it (the access spec holds the option; 2.1.318 drops it from what it passes on).
  expect(world.posts).toHaveLength(1)
  await spawn($, 'a2')
  await tick(clock, 5 * 60)
  expect(world.posts).toHaveLength(1)
  expect(world.points).toEqual([])
  expect(world.toasts).toEqual(['skyggn: sending fails'])
  expect((await say($)).split('\n')[0]).toBe('not sending: otlpEndpoint answered with a redirect, which skyggn does not follow')
})

test('a point answered with a redirect stops the sending for the load too', { options: { otlpEndpoint: ADDR }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { pointAnswer: () => 'moved' })
  await start($)
  await spawn($, 'a1')
  await tick(clock, 3)
  expect(world.posts).toHaveLength(1)
  expect(world.points).toHaveLength(1)
  await spawn($, 'a2')
  await tick(clock, 5 * 60)
  expect([world.posts.length, world.points.length]).toEqual([1, 1])
  expect(world.toasts).toEqual(['skyggn: sending fails'])
})

test('a point redirected while a POST of records is out, which then answers 2xx: the sending stays stopped, and neither the foot nor a toast says it goes again', { options: { otlpEndpoint: ADDR, grafanaUrl: 'http://127.0.0.1:3000' }, timeoutMs: 30_000 }, async ($, on) => {
  let posts = 0
  const { clock, world } = engine(on, { answer: () => (++posts === 1 ? 'ok' : 'hold'), pointAnswer: () => 'holdmoved', listed: () => [{ id: 'a1', status: 'running', description: 'a1', type: 'general-purpose' }, { id: 'a2', status: 'running', description: 'a2', type: 'general-purpose' }] })
  await start($)
  await spawn($, 'a1')
  await tick(clock, 3)
  expect([world.posts.length, world.points.length]).toEqual([1, 1])
  await spawn($, 'a2')
  await tick(clock, 3)
  expect(world.posts).toHaveLength(2)
  // The point answers with a redirect while the second POST is out: the sending stops, and says so.
  world.held[0]?.()
  await clock.settle()
  await tick(clock, 1)
  expect([world.toasts, world.exported.at(-1)?.ok]).toEqual([['skyggn: sending fails'], false])
  // That POST then answers 2xx.
  world.held[1]?.()
  await clock.settle()
  await tick(clock, 1)
  await spawn($, 'a3')
  await tick(clock, 5 * 60)
  expect({ posts: world.posts.length, toasts: world.toasts, ok: world.exported.at(-1)?.ok, grafana: (await say($)).split('\n')[0] }).toEqual({ posts: 2, toasts: ['skyggn: sending fails'], ok: false, grafana: 'not sending: otlpEndpoint answered with a redirect, which skyggn does not follow' })
})

test('/skyggn off says the records are still sent while they are, and not once a redirect has stopped the sending', ON, async ($, on) => {
  let posts = 0
  const { clock, world } = engine(on, { answer: () => (++posts === 1 ? 'ok' : 'moved'), listed: () => [{ id: 'a1', status: 'running', description: 'a1', type: 'general-purpose' }, { id: 'a2', status: 'running', description: 'a2', type: 'general-purpose' }] })
  await start($)
  await spawn($, 'a1')
  await tick(clock, 3)
  expect((await command($, 'skyggn', 'off')).text).toBe('off in this thread. Its records are still sent. /skyggn on brings it back.')
  expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
  await spawn($, 'a2')
  await tick(clock, 3)
  expect(world.posts).toHaveLength(2)
  expect((await command($, 'skyggn', 'off')).text).toBe('off in this thread. /skyggn on brings it back.')
})

test('an agent list that never answers is given up at its bound at each tick, and the sending goes on', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { hangs: ['list'] })
  await start($)
  await spawn($, 'a1')
  await tick(clock, 20)
  expect(world.listed).toBeGreaterThan(1)
  expect(world.posts.length).toBeGreaterThan(0)
  expect(newest(world, 'agent', 'agent_id', 'a1')?.attrs.agent_id).toBe('a1')
})

test('a session folder ask that never answers is given up at its bound: the start goes on, with the commands, the poller and the sending, and records go by the shell\'s folder', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { hangs: ['root'] })
  let isStarted = false
  void start($).then(() => {
    isStarted = true
  })
  await clock.settle()
  await spawn($, 'a1')
  await tick(clock, 10)
  expect([isStarted, world.roots, world.posts.length > 0]).toEqual([true, 1, true])
  expect((await command($, 'skyggn', 'help')).text).toContain('/skyggn-grafana')
  expect(newest(world, 'session')?.attrs.project).toBe('harbor')
})

// ---------- while sending fails, what waits is kept in order ----------

const agentLine = (r: Rec) => [r.attrs.state, Number(r.time.slice(0, -6)) - NOW]

test('an agent that goes quiet and comes back while every POST fails is told as three records in order, each at its own time', { options: { otlpEndpoint: ADDR, quietMinutes: 2 }, timeoutMs: 30_000 }, async ($, on) => {
  let answer: Answer = 'fail'
  const { clock, world } = engine(on, { answer: () => answer })
  await start($)
  await spawn($, 'a1')
  await tick(clock)
  // Not heard for two minutes: quiet. Heard again: running.
  await tick(clock, 120)
  await step($, 'a1')
  await tick(clock, 5)
  expect(world.told).toEqual([])
  const tries = world.posts.length
  answer = 'ok'
  // The tries go at 1, 6, 16, 36, 76 and 136 seconds: the last is the first to be answered.
  await tick(clock, 15)
  expect(world.posts).toHaveLength(tries + 1)
  const told = world.posts.at(-1)?.records ?? []
  expect(told.filter(r => r.name === 'agent').map(agentLine)).toEqual([['running', 1 * SECOND], ['quiet', 121 * SECOND], ['running', 122 * SECOND]])
  // Delivered once, and nothing of it goes again.
  await tick(clock, 20)
  expect(world.posts).toHaveLength(tries + 1)
  expect(world.told.at(-1)?.['agent:a1']?.at).toBe(NOW + 122 * SECOND)
})

test('while every POST fails an agent at work still adds its figures no sooner than 30 seconds after its last record', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let answer: Answer = 'fail'
  const { clock, world } = engine(on, { answer: () => answer })
  await start($)
  await spawn($, 'worker')
  await tick(clock)
  for (let i = 0; i < 18; i++) {
    await step($, 'worker')
    await tick(clock, 5)
  }
  // Not one a tick: the session's record and four of the agent's wait.
  expect(await say($)).toBe(`sending to ${LOGS} ✕  the last send failed, 5 waiting\n${NO_LINK}`)
  answer = 'ok'
  await tick(clock, 61)
  const agents = allOf(world).filter(r => r.name === 'agent')
  const delivered = agents.slice(-4)
  expect(delivered.map(r => Number(r.time.slice(0, -6)) - NOW)).toEqual([1, 31, 61, 91].map(s => s * SECOND))
  expect(delivered.map(r => r.attrs.steps)).toEqual([0, 6, 12, 18])
  expect(await say($)).toBe(`sending to ${LOGS} ✓\n${NO_LINK}`)
})

test('450 records waiting go as 200, 200 and 50, the oldest first, one POST at a time', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let answer: Answer = 'fail'
  const { clock, world } = engine(on, { answer: () => answer })
  await start($)
  // Noticed over three ticks while failing: 449 tasks and the session's record.
  let n = 0
  for (const count of [149, 150, 150]) {
    for (let i = 0; i < count; i++, n++) await $.tool.call({ tool: 'Bash', command: 'sleep 9', description: `job ${n}`, run_in_background: true })
    await tick(clock)
  }
  expect(await say($)).toBe(`sending to ${LOGS} ✕  the last send failed, 450 waiting\n${NO_LINK}`)
  answer = 'ok'
  const tries = world.posts.length
  await tick(clock, 61)
  const back = world.posts.slice(tries)
  expect(back.map(p => p.records.length)).toEqual([BATCH, BATCH, 50])
  // Each went when the one before it was answered, a tick apart.
  expect(back.map(p => p.at - (back[0]?.at ?? 0))).toEqual([0, SECOND, 2 * SECOND])
  const recs = back.flatMap(p => p.records)
  const order = recs.map(r => (r.name === 'task' ? String(r.attrs['task.name']) : r.name))
  expect(order).toEqual([...Array.from({ length: 149 }, (_, i) => `job ${i}`), 'session', ...Array.from({ length: 300 }, (_, i) => `job ${149 + i}`)])
  const times = recs.map(r => Number(r.time.slice(0, -6)))
  expect([...times].sort((a, b) => a - b)).toEqual(times)
  expect(new Set(times).size).toBe(3)
})

test('past 2,000 waiting the oldest goes and is counted; never a record in a POST that is out, nor the session\'s', () => {
  const task = (i: number) => taskRecord({ id: `bg-${i}`, kind: 'shell', label: `job ${i}`, status: 'running', startedAt: NOW } as never, NOW + i)
  const waiting = backlog()
  queued(waiting, Array.from({ length: WAITING_KEPT }, (_, i) => task(i)), {}, NOW, WAITING_KEPT)
  expect(waiting.recs).toHaveLength(2000)
  expect(waiting.dropped).toBe(0)
  // The 2,001st.
  queued(waiting, [task(2000)], {}, NOW, WAITING_KEPT)
  expect(waiting.recs).toHaveLength(2000)
  expect(waiting.dropped).toBe(1)
  expect(waiting.recs[0]?.key).toBe('task:bg-1')
  expect(waiting.recs.at(-1)?.key).toBe('task:bg-2000')
  // A subject whose newest record was dropped is owed, not added again at every tick while
  // sending fails: it goes once more after the next 2xx.
  expect([...waiting.owed]).toEqual(['task:bg-0'])
  queued(waiting, [task(0)], {}, NOW + 5000, WAITING_KEPT)
  expect(waiting.recs.some(rec => rec.key === 'task:bg-0')).toBe(false)
  expect(waiting.dropped).toBe(1)
  // What a POST that is out holds stays, and the session's own record; the next oldest go.
  const posted = new Set(batchOf(waiting))
  expect([...posted].map(rec => rec.key)).toEqual(Array.from({ length: BATCH }, (_, i) => `task:bg-${i + 1}`))
  const session = sessionRecord('terminal', VERSION, NOW, NOW, SESSION)
  waiting.recs.unshift(session)
  queued(waiting, [task(2001), task(2002)], {}, NOW, WAITING_KEPT, posted)
  expect(waiting.recs).toHaveLength(2000)
  expect(waiting.dropped).toBe(4)
  expect(waiting.recs.slice(0, 1 + BATCH + 1).map(rec => rec.key)).toEqual([session.key, ...[...posted].map(rec => rec.key), 'task:bg-204'])
  // Once a POST is answered 2xx its records go, and what came since stays.
  delivered(waiting, [...posted])
  expect(waiting.recs).toHaveLength(1800)
  expect(waiting.recs[1]?.key).toBe('task:bg-204')
  // And each subject owed, with nothing of it waiting, is judged by what was delivered again:
  // its current state goes once, then not again.
  expect(waiting.owed.size).toBe(0)
  const told = toldAfter({}, [...posted])
  queued(waiting, [task(0), task(1), task(204)], told, NOW + 6000)
  expect(waiting.recs.filter(rec => rec.key === 'task:bg-0')).toHaveLength(1)
  expect(waiting.recs.filter(rec => rec.key === 'task:bg-1')).toHaveLength(0)
  expect(waiting.recs.filter(rec => rec.key === 'task:bg-204')).toHaveLength(1)
  queued(waiting, [task(0)], told, NOW + 7000)
  expect(waiting.recs.filter(rec => rec.key === 'task:bg-0')).toHaveLength(1)
  expect(waiting.recs).toHaveLength(1801)
  // A subject gone from the state by the time its record is dropped is owed nothing: through a
  // long outage with many short-lived subjects, what is kept beside the records stays small.
  const long = backlog()
  let held: ReturnType<typeof task>[] = []
  for (let i = 0; i < 10_000; i += 50) {
    held = [...held, ...Array.from({ length: 50 }, (_, j) => task(i + j))].slice(-500)
    queued(long, held, {}, NOW + i, WAITING_KEPT)
    expect(long.owed.size).toBeLessThanOrEqual(550)
    expect(Object.keys(long.noticed).length).toBeLessThanOrEqual(2500)
  }
  expect([long.recs.length, long.dropped]).toEqual([2000, 8000])
  // While sending works nothing is dropped, however many wait.
  const open = backlog()
  queued(open, Array.from({ length: 5000 }, (_, i) => task(i)), {}, NOW)
  expect(open.recs).toHaveLength(5000)
  expect(open.dropped).toBe(0)
  trimmed(open, WAITING_KEPT)
  expect([open.recs.length, open.dropped]).toEqual([2000, 3000])
})

test('2,001 tasks while sending fails: two dropped and counted, one more for each record past 2,000, the rest delivered in order once it works', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  let answer: Answer = 'fail'
  const { clock, world } = engine(on, { answer: () => answer })
  const many: Record<string, unknown> = {}
  for (let i = 0; i < 2001; i++) many[`bg-${i}`] = { id: `bg-${i}`, kind: 'shell', label: `job ${i}`, named: true, status: 'done', startedAt: NOW - MINUTE, endedAt: NOW - 1000 }
  on('state.get', { plugin: 'skyggn', key: 'tasks' }, () => ({ value: { value: many, version: 0 } }))
  await start($)
  await tick(clock, 120)
  expect(await say($)).toBe(`sending to ${LOGS} ✕  the last send failed, 2000 waiting, 2 dropped\n${NO_LINK}`)
  // One more noticed while it fails pushes out the next oldest.
  many['bg-2001'] = { id: 'bg-2001', kind: 'shell', label: 'job 2001', named: true, status: 'done', startedAt: NOW, endedAt: NOW + 1000 }
  await tick(clock)
  expect(await say($)).toBe(`sending to ${LOGS} ✕  the last send failed, 2000 waiting, 3 dropped\n${NO_LINK}`)
  answer = 'ok'
  const tries = world.posts.length
  await tick(clock, 75)
  const back = world.posts.slice(tries)
  expect(back.map(p => p.records.length)).toEqual([...Array.from({ length: 10 }, () => BATCH), 3])
  // The dropped subjects' current states go once more, after what waited.
  const order = back.flatMap(p => p.records).map(r => (r.name === 'task' ? r.attrs.task_id : r.name))
  expect(order).toEqual([...Array.from({ length: 1998 }, (_, i) => `bg-${i + 3}`), 'session', 'bg-2001', 'bg-0', 'bg-1', 'bg-2'])
  // The dropped stay counted; nothing waits.
  expect(await say($)).toBe(`sending to ${LOGS} ✓  3 dropped\n${NO_LINK}`)
  await tick(clock, 40)
  expect(world.posts.length).toBe(tries + 11)
})

test('records in a POST that is out are never the ones dropped', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  let answer: Answer = 'fail'
  const { clock, world } = engine(on, { answer: () => answer })
  const many: Record<string, unknown> = {}
  const task = (i: number) => ({ id: `bg-${i}`, kind: 'shell', label: `job ${i}`, named: true, status: 'done', startedAt: NOW - MINUTE, endedAt: NOW - 1000 })
  for (let i = 0; i < 2001; i++) many[`bg-${i}`] = task(i)
  on('state.get', { plugin: 'skyggn', key: 'tasks' }, () => ({ value: { value: many, version: 0 } }))
  await start($)
  await tick(clock, 2)
  expect(await say($)).toBe(`sending to ${LOGS} ✕  the last send failed, 2000 waiting, 2 dropped\n${NO_LINK}`)
  // The next try goes out and is held: the oldest 200 are in it.
  answer = 'hold'
  await tick(clock, 5)
  expect(world.held).toHaveLength(1)
  expect(world.posts.at(-1)?.records.map(r => r.attrs.task_id)).toEqual(Array.from({ length: BATCH }, (_, i) => `bg-${i + 2}`))
  // Two more while it is out push out the oldest two not in it.
  many['bg-2001'] = task(2001)
  many['bg-2002'] = task(2002)
  await tick(clock)
  expect(await say($)).toBe(`sending to ${LOGS} ✕  the last send failed, 2000 waiting, 4 dropped\n${NO_LINK}`)
  answer = 'ok'
  world.held[0]?.()
  await tick(clock, 15)
  const order = world.posts.slice(-11).flatMap(p => p.records).map(r => (r.name === 'task' ? r.attrs.task_id : r.name))
  expect(order).toEqual([...Array.from({ length: 200 }, (_, i) => `bg-${i + 2}`), ...Array.from({ length: 1797 }, (_, i) => `bg-${i + 204}`), 'session', 'bg-2001', 'bg-2002', 'bg-0', 'bg-1', 'bg-202', 'bg-203'])
  expect(await say($)).toBe(`sending to ${LOGS} ✓  4 dropped\n${NO_LINK}`)
})

test('an agent whose end was dropped while sending failed has its end delivered once sending works', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  let answer: Answer = 'ok'
  const { clock, world } = engine(on, { answer: () => answer })
  const many: Record<string, unknown> = {}
  let isMany = false
  on('state.get', { plugin: 'skyggn', key: 'tasks' }, (_: any, e: any, next: any) => (isMany ? { value: { value: many, version: 0 } } : next(e)))
  await start($)
  await spawn($, 'a1')
  await tick(clock, 2)
  expect(newest(world, 'agent', 'agent_id', 'a1')?.attrs.state).toBe('running')
  // Every POST fails; a1 ends, then 2,001 ended tasks push its end out.
  answer = 'fail'
  await end($, 'a1', 'answer')
  await tick(clock, 2)
  for (let i = 0; i < 2001; i++) many[`bg-${i}`] = { id: `bg-${i}`, kind: 'shell', label: `job ${i}`, named: true, status: 'done', startedAt: NOW, endedAt: NOW + 1000 }
  isMany = true
  await tick(clock, 70)
  expect(await say($)).toBe(`sending to ${LOGS} ✕  the last send failed, 2000 waiting, 2 dropped\n${NO_LINK}`)
  // Not noticed again at every tick while it fails.
  await tick(clock, 5)
  expect(await say($)).toBe(`sending to ${LOGS} ✕  the last send failed, 2000 waiting, 2 dropped\n${NO_LINK}`)
  answer = 'ok'
  const tries = world.posts.length
  await tick(clock, 120)
  const back = world.posts.slice(tries).flatMap(p => p.records)
  expect(back.filter(r => r.attrs.agent_id === 'a1' && r.name === 'agent').map(r => r.attrs.state)).toEqual(['done'])
  expect(JSON.parse(world.told.at(-1)?.['agent:a1']?.sig ?? '[]')[0]).toBe('done')
  expect(back.filter(r => r.attrs.task_id === 'bg-0')).toHaveLength(1)
  expect(await say($)).toBe(`sending to ${LOGS} ✓  2 dropped\n${NO_LINK}`)
})

test('a 2xx takes only the records that were in its POST: a state noticed while an earlier one is out goes after it', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let answer: Answer = 'hold'
  const { clock, world } = engine(on, { answer: () => answer })
  await start($)
  await spawn($, 'a1')
  await tick(clock)
  expect(world.held).toHaveLength(1)
  await end($, 'a1', 'answer')
  await tick(clock)
  answer = 'ok'
  world.held[0]?.()
  await tick(clock, 3)
  expect(ofKind(world, 'agent', 'agent_id', 'a1').map(r => r.attrs.state)).toEqual(['running', 'done'])
  expect(world.posts.map(p => p.records.filter(r => r.name === 'agent').length)).toEqual([1, 1])
})

test('a /clear while sending fails: what was noticed before it goes under the earlier id, with that session\'s own record', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let id = 'first-id'
  let answer: Answer = 'fail'
  const { clock, world } = engine(on, { sessionId: () => id, answer: () => answer })
  await start($)
  await spawn($, 'before')
  await tick(clock)
  await end($, 'before', 'answer')
  await tick(clock, 10)
  id = 'second-id'
  answer = 'ok'
  await tick(clock, 70)
  await spawn($, 'after')
  await tick(clock, 2)
  const sent = world.posts.filter((_, i) => i >= world.posts.length - 2).flatMap(p => p.records.map(r => `${r.name}:${r.attrs.agent_id ?? ''}:${r.attrs.state ?? ''}@${r.attrs['session.id']}`))
  expect(sent).toEqual(['agent:before:running@first-id', 'session::@first-id', 'agent:before:done@first-id', 'session::@second-id', 'agent:after:running@second-id'])
  expect(world.told.at(-1)).toMatchObject({ 'session:first-id': {}, 'session:second-id': {} })
})

test('a reload while sending fails sends each subject\'s current state once', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let answer: Answer = 'fail'
  const { clock, world } = engine(on, { answer: () => answer })
  // As an earlier load left them: a1 delivered while it ran, a2 never; what that load had waiting
  // was in its memory, and is gone.
  const held = { a1: endedCard('a1'), a2: endedCard('a2') }
  const told: Told = toldAfter({}, [agentRecord({ ...held.a1, status: 'running', endedAt: 0 }, undefined, NOW - 2 * MINUTE, MINUTE, { ...RULES, shown: () => 'running' })])
  on('state.get', { plugin: 'skyggn', key: 'cards' }, (_: any, e: any, next: any) => (world.writes.includes('cards') ? next(e) : { value: { value: { shape: 'cards-3', value: held }, version: 0 } }))
  on('state.get', { plugin: 'skyggn', key: 'told' }, (_: any, e: any, next: any) => (world.told.length ? next(e) : { value: { value: told, version: 0 } }))
  await start($)
  await tick(clock, 100)
  answer = 'ok'
  await tick(clock, 61)
  const delivered = world.posts.at(-1)?.records ?? []
  expect(delivered.map(r => `${r.name}:${r.attrs.agent_id ?? ''}:${r.attrs.state ?? ''}`).sort()).toEqual(['agent:a1:done', 'agent:a2:done', 'session::'])
  const sent = world.posts.length
  await tick(clock, 40)
  expect(world.posts).toHaveLength(sent)
})

// ---------- remembered, so nothing goes twice ----------

// The pane's rules, as a test can spell them, for records seeded as an earlier load left them.
const RULES: Rules = {
  tokens: c => c.input + c.cacheRead + c.cacheWrite + c.output,
  elapsed: (c, now) => (c.endedAt || now) - c.startedAt,
  shown: c => c.status,
  runState: () => 'done',
}

function endedCard(id: string): Card {
  return {
    id, label: id, type: 'general-purpose', model: 'claude-sonnet-5-5', runId: '', parentId: '', background: true, spawned: true,
    status: 'done', startedAt: NOW - 2 * MINUTE, endedAt: NOW - MINUTE, lastSeenAt: NOW - MINUTE, steps: 3, tools: 2, toolCounts: { Read: 2 }, busy: 0,
    input: 300, output: 30, cacheRead: 0, cacheWrite: 0, context: 100, lastTool: 'Read  /x', trace: ['Read  /x'],
  }
}

for (const isToldKept of [true, false]) {
  test(`a reload ${isToldKept ? 'sends nothing it delivered before' : 'with nothing remembered sends it all again'}`, ON, async ($, on) => {
    const { clock, world } = engine(on)
    const held = { a1: endedCard('a1'), a2: endedCard('a2') }
    // What the earlier load delivered of them, and of the session, its record in this form.
    const told: Told = toldAfter({}, [agentRecord(held.a1, undefined, NOW - MINUTE, MINUTE, RULES), agentRecord(held.a2, undefined, NOW - MINUTE, MINUTE, RULES)])
    told.session = { sig: SESSION_SIG, figs: '', at: NOW - 2 * MINUTE }
    // As the earlier load left them, until this one writes its own.
    on('state.get', { plugin: 'skyggn', key: 'cards' }, (_: any, e: any, next: any) => (world.writes.includes('cards') ? next(e) : { value: { value: { shape: 'cards-3', value: held }, version: 0 } }))
    if (isToldKept) on('state.get', { plugin: 'skyggn', key: 'told' }, (_: any, e: any, next: any) => (world.told.length ? next(e) : { value: { value: told, version: 0 } }))
    await start($)
    await tick(clock, 40)
    if (isToldKept) {
      expect(world.posts).toEqual([])
      expect(world.asked).toBe(0)
      // Once something new goes, the session's record kept under the old fixed key is this id's.
      await spawn($, 'a3')
      await tick(clock)
      expect(world.posts.flatMap(p => p.records.map(r => r.name))).toEqual(['agent'])
      expect(Object.keys(world.told.at(-1) ?? {}).sort()).toEqual(['agent:a1', 'agent:a2', 'agent:a3', `session:${SESSION}`])
    } else {
      expect(allOf(world).map(r => r.name).sort()).toEqual(['agent', 'agent', 'session'])
    }
  })
}

test('what was delivered is remembered once a POST answers 2xx, held to the newest 5,000, and cleaned at a start', () => {
  const rec = agentRecord(endedCard('a1'), undefined, NOW, MINUTE, RULES)
  expect(isDue(rec, {}, NOW)).toBe(true)
  const told = toldAfter({}, [rec])
  expect(told).toEqual({ 'agent:a1': { sig: rec.sig, figs: rec.figs, at: NOW } })
  expect(isDue(rec, told, NOW + 1)).toBe(false)
  const many: Told = Object.fromEntries(Array.from({ length: 5003 }, (_, i) => [`task:${i}`, { sig: 's', figs: '', at: i }]))
  const kept = toldAfter(many, [rec])
  expect(Object.keys(kept)).toHaveLength(5000)
  expect(Object.hasOwn(kept, 'agent:a1')).toBe(true)
  expect(Object.hasOwn(kept, 'task:0')).toBe(false)
  expect(Object.hasOwn(kept, 'task:3')).toBe(false)
  expect(Object.hasOwn(kept, 'task:4')).toBe(true)
  // What a later or broken version stored is read with care: what cannot be read goes.
  const good: Told = { 'agent:a1': { sig: 'x', figs: '', at: 1 } }
  expect(tidyTold(good)).toBe(good)
  expect(tidyTold({ ...good, bad: { sig: 1 }, worse: null })).toEqual(good)
  for (const odd of [undefined, null, 'x', [], 7]) expect(tidyTold(odd)).toEqual({})
  expect(backoff(0)).toBe(5000)
  expect([5000, 10_000, 20_000, 40_000, 60_000].map(backoff)).toEqual([10_000, 20_000, 40_000, 60_000, 60_000])
  expect(PROGRESS_MS).toBe(30_000)
})

test('past 5,000 only subjects the state no longer holds leave what was delivered', () => {
  const many: Told = Object.fromEntries(Array.from({ length: 5003 }, (_, i) => [`task:${i}`, { sig: 's', figs: '', at: i }]))
  const present = new Set(['task:0', 'task:1', 'task:2', 'task:4'])
  const kept = toldAfter(many, [], present)
  expect(Object.keys(kept)).toHaveLength(5000)
  for (const key of present) expect(Object.hasOwn(kept, key)).toBe(true)
  for (const key of ['task:3', 'task:5', 'task:6']) expect(Object.hasOwn(kept, key)).toBe(false)
  // With every subject still held, none goes: it would only be sent again.
  const all = new Set(Object.keys(many))
  expect(Object.keys(toldAfter(many, [], all))).toHaveLength(5003)
  // A start keeps what it finds, however much.
  expect(tidyTold(many)).toBe(many)
})

test('with more than 5,000 subjects held, sending settles', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  const many: Record<string, unknown> = {}
  for (let i = 0; i < 5001; i++) many[`bg-${i}`] = { id: `bg-${i}`, kind: 'shell', label: 'x', status: 'done', startedAt: NOW - MINUTE, endedAt: NOW - 1000 }
  on('state.get', { plugin: 'skyggn', key: 'tasks' }, () => ({ value: { value: many, version: 0 } }))
  await start($)
  await tick(clock, 40)
  const first = world.posts.length
  expect(first).toBe(Math.ceil(5002 / BATCH))
  await tick(clock, 40)
  expect(world.posts.length).toBe(first)
})

test('a start cleans what it finds in told and exported, and writes nothing where all is well', ON, async ($, on) => {
  const { world } = engine(on)
  const stored = { 'agent:a1': { sig: 'x', figs: '', at: 1 }, junk: 'not a record' }
  on('state.get', { plugin: 'skyggn', key: 'told' }, (_: any, e: any, next: any) => (world.told.length ? next(e) : { value: { value: stored, version: 0 } }))
  on('state.get', { plugin: 'skyggn', key: 'exported' }, (_: any, e: any, next: any) => (world.exported.length ? next(e) : { value: { value: { ok: 'yes' }, version: 0 } }))
  await start($)
  expect(world.told).toEqual([{ 'agent:a1': { sig: 'x', figs: '', at: 1 } }])
  expect(world.exported).toEqual([{ ok: true, at: 0 }])
})

test('an undo after a clear sends nothing twice', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'a1')
  await spawn($, 'a2')
  await end($, 'a1', 'answer')
  await $.tool.call({ tool: 'Bash', command: 'sleep 9', description: 'job', run_in_background: true })
  await turnEnds($, [])
  await tick(clock)
  const sent = world.posts.length
  const pane = await $.ui.mount(paneAt(80))
  await pane.press({ key: 'done-clear' })
  await pane.press({ key: 'tasks-clear' })
  await tick(clock, 3)
  await pane.press({ key: 'undo-clear' })
  await tick(clock, 40)
  expect(world.toasts).toEqual(['restored 1'])
  expect(world.posts.length).toBe(sent)
  // What is new goes, and only that.
  await end($, 'a2', 'answer')
  await tick(clock)
  expect(world.posts.at(-1)?.records.map(r => `${r.name}:${r.attrs.agent_id}`)).toEqual(['agent:a2'])
  await pane.unmount()
})

// ---------- the pane's foot ----------

test('the foot says nothing of sending before the first answer', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { answer: () => 'hang' })
  await start($)
  await spawn($, 'a1')
  const pane = await $.ui.mount(paneAt(80))
  const desk = await $.ui.mount(paneAt(80, 'desktop'))
  await tick(clock, 10)
  // Out, and never answered: nothing, on either surface.
  expect(world.posts).toHaveLength(1)
  expect(laid(keyed(await pane.drawn(), 'foot'))).toBe(`[ what do these mean? ]  skyggn ${VERSION}  [ tour ]  demo: off ▾`)
  expect(await pane.find({ key: 'foot-export' })).toBeUndefined()
  expect(await desk.find({ key: 'foot-export' })).toBeUndefined()
  expect(world.exported).toEqual([])
  await pane.unmount()
  await desk.unmount()
})

test('sending ✓ and ✕ flip with each answer that differs, the atom written once a flip', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let answer: Answer = 'ok'
  const { clock, world } = engine(on, { answer: () => answer })
  await start($)
  await spawn($, 'a1')
  const pane = await $.ui.mount(paneAt(80))
  const desk = await $.ui.mount(paneAt(80, 'desktop'))
  const foot = async (ui: any = pane) => laid(keyed(await ui.drawn(), 'foot'))
  const mark = async (ui: any = pane) => keyed(await ui.drawn(), 'foot-export') as { children?: { props?: Record<string, unknown> }[] } | undefined
  expect(await foot()).toBe(`[ what do these mean? ]  skyggn ${VERSION}  [ tour ]  demo: off ▾`)
  await tick(clock)
  expect(await foot()).toBe(`[ what do these mean? ]  skyggn ${VERSION}  sending ✓  [ tour ]  demo: off ▾`)
  expect((await mark())?.children?.[0]?.props).toEqual({ dimColor: true })
  expect(world.exported).toEqual([{ ok: true, at: NOW + SECOND }])
  // More successes write nothing more.
  await step($, 'a1')
  await end($, 'a1', 'answer')
  await tick(clock)
  expect(world.posts).toHaveLength(2)
  expect(world.exported).toHaveLength(1)
  // A failure flips it, red.
  answer = 'fail'
  await spawn($, 'a2')
  await tick(clock)
  expect(await foot()).toBe(`[ what do these mean? ]  skyggn ${VERSION}  sending ✕  [ tour ]  demo: off ▾`)
  expect((await mark())?.children?.[0]?.props).toEqual({ color: RED })
  expect((await mark(desk))?.children?.[0]?.props).toEqual({ color: RED })
  // A rejection too, and the failures since write nothing more.
  answer = 'reject'
  await tick(clock, 20)
  expect(world.posts.length).toBeGreaterThan(3)
  expect(world.exported).toHaveLength(2)
  answer = 'ok'
  await tick(clock, 40)
  expect(await foot()).toBe(`[ what do these mean? ]  skyggn ${VERSION}  sending ✓  [ tour ]  demo: off ▾`)
  expect(world.exported.map(x => x.ok)).toEqual([true, false, true])
  await pane.unmount()
  await desk.unmount()
})

test('in the terminal\'s narrow box the mark gives way before the version, and Desktop keeps it', ON, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await spawn($, 'a1')
  await tick(clock)
  const pane = await $.ui.mount(paneAt(DOCK))
  // At the dock the mark gives way and the version stays whole: with a version as long as 0.10.0 the tour leads the second row.
  expect(wrapped(keyed(await pane.drawn(), 'foot'), DOCK)).toEqual([`[ what do these mean? ]  skyggn ${VERSION}`, '[ tour ]  demo: off ▾'])
  expect(await pane.find({ key: 'foot-export' })).toBeUndefined()
  // From the width where its row holds it, it is there.
  const row = `[ what do these mean? ]  skyggn ${VERSION}  sending ✓  [ tour ]`
  await pane.redraw(paneAt(row.length - 1).props)
  expect(await pane.find({ key: 'foot-export' })).toBeUndefined()
  await pane.redraw(paneAt(row.length).props)
  expect(wrapped(keyed(await pane.drawn(), 'foot'), row.length)).toEqual([row, 'demo: off ▾'])
  await pane.unmount()
  const desk = await $.ui.mount(paneAt(DOCK, 'desktop'))
  expect(await desk.find({ key: 'foot-export' })).toBeDefined()
  await desk.unmount()
})

for (const [name, endpoint] of [['an https address on another machine', 'https://otel.example.com'], ['an http one', 'http://otel.example.com:4318'], ['an address read apart', 'https://user:pa/ss@localhost']] as const) {
  test(`with ${name} in otlpEndpoint the foot says not sending, in red, on both surfaces, and nothing goes`, { options: { otlpEndpoint: endpoint }, timeoutMs: 30_000 }, async ($, on) => {
    const { clock, world } = engine(on)
    await start($)
    await spawn($, 'a1')
    const pane = await $.ui.mount(paneAt(80))
    const desk = await $.ui.mount(paneAt(80, 'desktop'))
    await tick(clock, 10)
    expect(laid(keyed(await pane.drawn(), 'foot'))).toBe(`[ what do these mean? ]  skyggn ${VERSION}  not sending  [ tour ]  demo: off ▾`)
    for (const ui of [pane, desk]) {
      const mark = keyed(await ui.drawn(), 'foot-export') as { children?: { props?: Record<string, unknown> }[] } | undefined
      expect(mark?.children?.[0]?.props).toEqual({ color: RED })
    }
    // One toast says it too, and in the terminal's narrow box the mark gives way, as the mark of an answer does; Desktop keeps it.
    expect([world.posts, world.points, world.toasts]).toEqual([[], [], [STOPPED]])
    await pane.redraw(paneAt(DOCK).props)
    expect(await pane.find({ key: 'foot-export' })).toBeUndefined()
    await desk.redraw(paneAt(DOCK, 'desktop').props)
    expect(await desk.find({ key: 'foot-export' })).toBeDefined()
    await pane.unmount()
    await desk.unmount()
  })
}

// ---------- a toast when sending stops working, and when it works again ----------

const FAILS = 'skyggn: sending fails'
const AGAIN = 'skyggn: sending again'
const STOPPED = 'skyggn: not sending'

test('one toast when sending starts to fail, none while it stays failing, one when it works again', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let answer: Answer = 'ok'
  const { clock, world } = engine(on, { answer: () => answer })
  await start($)
  await spawn($, 'a1')
  // A first answer that is a success says nothing.
  await tick(clock)
  expect(world.posts).toHaveLength(1)
  expect(world.toasts).toEqual([])
  // A failure after a success: one toast, however many tries fail after it.
  answer = 'fail'
  await spawn($, 'a2')
  await tick(clock)
  expect(world.toasts).toEqual([FAILS])
  answer = 'reject'
  await tick(clock, 120)
  expect(world.posts.length).toBeGreaterThan(5)
  expect(world.toasts).toEqual([FAILS])
  // A success after a failure: one, and none for the successes after it.
  answer = 'ok'
  await tick(clock, 61)
  expect(world.toasts).toEqual([FAILS, AGAIN])
  await end($, 'a1', 'answer')
  await tick(clock, 5)
  expect(world.toasts).toEqual([FAILS, AGAIN])
  // And again at the next flip.
  answer = 'fail'
  await end($, 'a2', 'answer')
  await tick(clock, 30)
  expect(world.toasts).toEqual([FAILS, AGAIN, FAILS])
})

test('a failure as the first answer of all is said once', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { answer: () => 'fail' })
  await start($)
  await spawn($, 'a1')
  await tick(clock, 90)
  expect(world.posts.length).toBeGreaterThan(3)
  expect(world.toasts).toEqual([FAILS])
})

test('a POST never answered says nothing yet', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { answer: () => 'hang' })
  await start($)
  await spawn($, 'a1')
  await tick(clock, 20)
  expect(world.toasts).toEqual([])
})

test('the toasts tell the real state under a demo too, and with the option empty there are none', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { answer: () => 'fail' })
  await busySession($, clock)
  await command($, 'skyggn-demo', 'failed')
  await tick(clock, 60)
  await command($, 'skyggn-demo', 'off')
  expect(world.posts).toEqual([])
  expect(world.toasts).toEqual([])
})

test('under a demo a flip of the real sending is still said', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let answer: Answer = 'ok'
  const { clock, world } = engine(on, { answer: () => answer })
  await start($)
  await spawn($, 'a1')
  await tick(clock)
  await command($, 'skyggn-demo', 'failed')
  answer = 'fail'
  await end($, 'a1', 'error')
  await tick(clock, 2)
  expect(world.toasts).toEqual([FAILS])
  answer = 'ok'
  await tick(clock, 10)
  expect(world.toasts).toEqual([FAILS, AGAIN])
})

// ---------- one toast where the address does not count ----------

const ELSEWHERE = 'https://otel.example.com:4318'
type Sent = { ok: boolean; at: number }
// How sending went, as an earlier load of the thread left it, until this load writes its own.
const leftAs = (on: any, world: { exported: Sent[] }, sent: Sent) =>
  on('state.get', { plugin: 'skyggn', key: 'exported' }, (_: any, e: any, next: any) => (world.exported.length ? next(e) : { value: { value: sent, version: 0 } }))
const GOOD: Sent = { ok: true, at: NOW - MINUTE }

// What the first test leaves in the thread, for the load with the address mended below.
let afterStopped: Sent = GOOD
for (const [name, left] of [['a thread that was sending', GOOD], ['a new thread', undefined]] as const) {
  test(`${name}, at an address that does not count: said once, however long it works, and the last answer is no longer a good one`, { options: { otlpEndpoint: ELSEWHERE }, timeoutMs: 60_000 }, async ($, on) => {
    const { clock, world } = engine(on)
    if (left) leftAs(on, world, left)
    await start($)
    await spawn($, 'a1')
    await tick(clock, 300)
    if (left) afterStopped = world.exported.at(-1) ?? left
    expect(world.toasts).toEqual([STOPPED])
    expect(world.exported.map(x => x.ok)).toEqual([false])
    expect([world.posts, world.points, world.asked]).toEqual([[], [], 0])
  })
}

test('a thread told that its address does not count is not told again at the next load', { options: { otlpEndpoint: ELSEWHERE }, timeoutMs: 60_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  leftAs(on, world, { ok: false, at: NOW - MINUTE })
  await start($)
  await tick(clock, 60)
  expect([world.toasts, world.exported]).toEqual([[], []])
})

test('an address that does not count is said only once that is kept: a write refused twice is tried again, and it is said once', { options: { otlpEndpoint: ELSEWHERE }, timeoutMs: 60_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  let refusals = 2
  on('state.set', { plugin: 'skyggn', key: 'exported' }, (_: any, e: any, next: any) => (refusals-- > 0 ? { deny: 'refused by the test' } : next(e)))
  await start($)
  await tick(clock, 2)
  expect([refusals, world.toasts]).toEqual([0, []])
  await tick(clock, 20)
  // The two writes refused and the one kept: none after it.
  expect([world.toasts, world.exported.map(x => x.ok)]).toEqual([[STOPPED], [false, false, false]])
})

for (const [name, options] of [['no option', {}], ['an empty option', { otlpEndpoint: '' }], ['an option of blanks', { otlpEndpoint: '   ' }], ['an address that counts', { otlpEndpoint: ADDR }]] as const) {
  test(`with ${name} no toast says that nothing is sent, and a last answer that was good stays so`, { options, timeoutMs: 60_000 }, async ($, on) => {
    const { clock, world } = engine(on)
    leftAs(on, world, GOOD)
    await start($)
    await spawn($, 'a1')
    await tick(clock, 60)
    expect([world.toasts, world.exported]).toEqual([[], []])
  })
}

// The thread's off is read from the store, at a start by `picks` seconds: until it is known nothing is said.
for (const picks of [0, 2]) {
  test(`a thread kept off, its picks read after ${picks} s, says nothing of an address that does not count, then or once it is on again`, { options: { otlpEndpoint: ELSEWHERE }, timeoutMs: 60_000 }, async ($, on) => {
    const { clock, world } = engine(on)
    let answer = () => {}
    const answered = new Promise<void>(resolve => {
      answer = resolve
    })
    if (picks === 0) answer()
    on('store.get', async (_: any, e: any) => {
      await answered
      return { value: e.key === 'look-picks-1' ? [[SESSION, { off: true }]] : undefined }
    })
    on('store.set', () => ({ value: undefined }))
    const started = start($)
    await tick(clock, 2)
    answer()
    await started
    await tick(clock, 30)
    expect(world.toasts).toEqual([])
    expect(world.exported.map(x => x.ok)).toEqual([false])
    expect(String((await command($, 'skyggn', 'on')).text)).toBe('on again in this thread.')
    await tick(clock, 30)
    expect(world.toasts).toEqual([])
  })
}

test('a demo on show says nothing of an address that does not count; the real state says it once, when the demo is gone', { options: { otlpEndpoint: ELSEWHERE }, timeoutMs: 60_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await command($, 'skyggn-demo', 'failed')
  await tick(clock, 60)
  expect([world.toasts, world.exported]).toEqual([[], []])
  await command($, 'skyggn-demo', 'off')
  await tick(clock, 60)
  expect(world.toasts).toEqual([STOPPED])
})

// The same thread loaded again with an address that counts: what stood was the answer of another address.
for (const surface of ['terminal', 'desktop'] as const) {
  test(`the address mended and nothing listening there: neither the foot nor /skyggn-grafana says that records arrive; the first good answer does, once [${surface}]`, { ...ON, timeoutMs: 60_000 }, async ($, on) => {
    let answer: Answer = 'reject'
    const { clock, world } = engine(on, { answer: () => answer })
    leftAs(on, world, afterStopped)
    const pane = await $.ui.mount(paneAt(100, surface))
    await start($)
    const foot = async () => laid(keyed(await pane.drawn(), 'foot'))
    const says = async () => String((await command($, 'skyggn-grafana')).text).split('\n')[0]
    await pane.redraw(paneAt(100, surface).props)
    expect([(await foot()).includes('✓'), (await says())?.includes('✓')]).toEqual([false, false])
    await spawn($, 'a1')
    await tick(clock, 30)
    expect(world.posts.length).toBeGreaterThan(1)
    expect([(await foot()).includes('✓'), (await says())?.includes('✓'), world.toasts]).toEqual([false, false, []])
    answer = 'ok'
    await tick(clock, 61)
    expect(await foot()).toContain('sending ✓')
    expect(await says()).toBe(`sending to ${LOGS} ✓`)
    expect(world.toasts).toEqual([AGAIN])
    await pane.unmount()
  })
}

// With all the thread had delivered before, no record is due: only the session's point goes, until an agent starts.
for (const [name, isDelivered, isSpawning] of [['a point, where every record was delivered before', true, false], ['an agent\'s record, where every other was', true, true], ['the session\'s own record, with no work at all', false, false]] as const) {
  test(`the address mended: the mark of a failure stands until the first good answer, to ${name}, and that is said once`, { ...ON, timeoutMs: 60_000 }, async ($, on) => {
    const { clock, world } = engine(on)
    leftAs(on, world, afterStopped)
    if (isDelivered) earlierLoad(on, world, deliveredIn('harbor'))
    const pane = await $.ui.mount(paneAt(100))
    await start($)
    const seen = async () => {
      await pane.redraw(paneAt(100).props)
      return [/sending ./.exec(laid(keyed(await pane.drawn(), 'foot')))?.[0], (await say($)).split('\n')[0], world.toasts]
    }
    if (isDelivered) await tick(clock, 300)
    expect(await seen()).toEqual(['sending ✕', `sending to ${LOGS} ✕  the last send failed`, []])
    if (isSpawning) await spawn($, 'a2')
    else if (isDelivered) for (let n = 0; n < 4; n++) await mainMinute($, clock, n)
    await tick(clock, 5)
    expect(await seen()).toEqual(['sending ✓', `sending to ${LOGS} ✓`, [AGAIN]])
    expect([world.posts.length > 0, world.points.length > 0]).toEqual([isSpawning || !isDelivered, true])
    await pane.unmount()
  })
}

// The records have the say where there are any: the point went alone, and an agent starts before its answer comes.
for (const [name, answer, id] of [['a record waits for the session\'s id', 'ok', ''], ['a POST of records is out', 'hang', SESSION], ['a POST of records has failed', 'reject', SESSION]] as const) {
  test(`a point's good answer while ${name} says nothing of how sending goes`, { ...ON, timeoutMs: 60_000 }, async ($, on) => {
    let asked: string = SESSION
    const { clock, world } = engine(on, { answer: () => answer, pointAnswer: () => 'hold', sessionId: () => asked })
    leftAs(on, world, afterStopped)
    earlierLoad(on, world, deliveredIn('harbor'))
    await start($)
    for (let n = 0; n < 2; n++) await mainMinute($, clock, n)
    asked = id
    await spawn($, 'a2')
    await tick(clock)
    expect([world.points.length, world.posts.length]).toEqual([1, id ? 1 : 0])
    world.held[0]?.()
    await clock.settle()
    expect([world.toasts, world.exported]).toEqual([[], []])
  })
}

// ---------- a web proxy that could carry the records ----------

const HERE = 'localhost,127.0.0.1,::1'
const PROXY = 'http://made-up-name:made-up-word@proxy.example.com:3128'
const SETS_PROXY = ['HTTP_PROXY', 'http_proxy', 'HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy']
const PROXIED = "not sending: a web proxy is set for Claude Code and could carry skyggn's records; add localhost,127.0.0.1,::1 to NO_PROXY, and to no_proxy where it is set, then start Claude Code again"

test('a proxy variable that holds anything stops the records, alone or with others and whatever the scheme; none set, or each empty, does not', () => {
  for (const at of [LOGS, 'https://localhost:4318/v1/logs', 'http://[::1]:4318/v1/logs']) {
    for (let i = 0; i < SETS_PROXY.length; i++) {
      const only = (value: string, rest?: string) => SETS_PROXY.map((_, j) => (j === i ? value : rest))
      expect([only(PROXY), only('proxy.example.com'), only(' '), only(PROXY, ''), only('', PROXY)].map(set => isProxied(at, set, []))).toEqual([true, true, true, true, true])
      expect(isProxied(at, only(''), [])).toBe(false)
    }
    expect([isProxied(at, [], []), isProxied(at, SETS_PROXY.map(() => ''), [])]).toEqual([false, false])
  }
})

test('NO_PROXY spares an address by its own host however it is spelled, or by * alone, as an entry in each of the two names that is set, and by nothing else', () => {
  const by = (host: string, ...spared: (string | undefined)[]) => isProxied(`http://${host}:4318/v1/logs`, [PROXY], spared)
  for (const [host, entry] of [['127.0.0.1', '127.0.0.1'], ['localhost', 'localhost'], ['LOCALHOST', 'localhost'], ['[::1]', '::1']] as const) {
    for (const list of [HERE, 'localhost, 127.0.0.1, ::1', entry, `corp.example.com,${entry}`, `${entry},,10.0.0.0/8`, `${entry},`, `  ${entry}  `, `corp.example.com , ${entry} ,10.0.0.0/8`,
      // spaces alone between entries, or both
      'localhost 127.0.0.1 ::1', `corp.example.com ${entry}`, `${entry} corp.example.com`, `corp.example.com  ${entry}`, `10.0.0.0/8, corp.example.com ${entry}`,
      '*', 'corp.example.com, *', '* corp.example.com', ...(entry === 'localhost' ? ['LOCALHOST', 'corp.example.com, LocalHost'] : []), ...(entry === '::1' ? ['[::1]', 'corp.example.com, [::1]'] : [])]) {
      expect([by(host, list, undefined), by(host, undefined, list), by(host, list, list), by(host, list, HERE)], `${host} ${list}`).toEqual([false, false, false, false])
      // the other name set to something else, or to nothing
      expect([by(host, list, 'corp.example.com'), by(host, 'corp.example.com', list), by(host, list, ''), by(host, '', list)], `${host} ${list}`).toEqual([true, true, true, true])
    }
    const others = HERE.split(',').filter(x => x !== entry)
    for (const list of ['', ',', ' ', others.join(','), `${entry}:4318`, `[${entry}]:4318`, `.${entry}`, `*.${entry}`, `*${entry}`, '**', `${entry}.`, `http://${entry}`, `x${entry}`, '127.0.0.0/8', '::/0', '0:0:0:0:0:0:0:1',
      // one bracket alone, or brackets round what a URL parser gives none
      `[${entry}`, `${entry}]`, `[[${entry}]]`, ...(entry === '::1' ? [] : [`[${entry}]`]),
      // a blank that is no space, or a semicolon
      `\t${entry}`, `${entry}\n`, `\u00a0${entry}`, ...['\t', '\n', '\u00a0', ';'].map(between => `corp.example.com${between}${entry}`)]) {
      expect(by(host, list, list), `${host} ${JSON.stringify(list)}`).toBe(true)
    }
  }
  expect(by('127.0.0.1')).toBe(true)
})

for (const name of SETS_PROXY) {
  test(`with ${name} set and no NO_PROXY nothing goes, however long: one toast, a red foot and the reply say so, and no value of it is kept or said`, { options: { otlpEndpoint: ADDR, otlpReports: true }, timeoutMs: 60_000 }, async ($, on) => {
    const { clock, world } = engine(on, { env: () => ({ [name]: PROXY, NO_PROXY: 'made-up-list.example.com' }) })
    on('store.set', (_: any, e: any) => {
      world.kept.push(JSON.stringify(e.value) ?? '')
      return { value: undefined }
    })
    await busySession($, clock)
    await tick(clock, 180)
    expect([world.posts, world.points, world.asked]).toEqual([[], [], 0])
    expect(world.toasts).toEqual([STOPPED])
    expect(world.exported.map(x => x.ok)).toEqual([false])
    // All eight are asked, and again a minute on, not at every tick.
    expect([...new Set(world.envs)].sort()).toEqual([...SETS_PROXY, 'NO_PROXY', 'no_proxy'].sort())
    expect(world.envs.length / 8).toBeLessThanOrEqual(4)
    const reply = await say($)
    expect(reply.split('\n')[0]).toBe(PROXIED)
    const pane = await $.ui.mount(paneAt(100))
    const mark = keyed(await pane.drawn(), 'foot-export') as { children?: { props?: Record<string, unknown> }[] } | undefined
    expect([laid(mark), mark?.children?.[0]?.props]).toEqual(['not sending', { color: RED }])
    const off = String((await command($, 'skyggn', 'off')).text)
    expect(off).not.toContain('still sent')
    const all = [...world.kept, ...world.toasts, reply, off, JSON.stringify(await pane.drawn())].join('\n')
    expect(world.kept.length).toBeGreaterThan(0)
    expect(all).not.toMatch(/made-up-(?:name|word|list)|proxy\.example/)
    await pane.unmount()
  })
}

test('nothing is sent before the engine has said whether a proxy is set, and an ask that fails sends nothing and is made again', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  let answer: (env: Env) => void = () => {}
  let env: () => Env | Promise<Env> = () => new Promise<Env>(resolve => { answer = resolve })
  const { clock, world } = engine(on, { env: () => env() })
  await start($)
  await tick(clock, 2)
  expect([world.envs.length > 0, world.posts, world.points]).toEqual([true, [], []])
  // Never answered: given up at its bound, said as a failed send is, and asked again.
  await tick(clock, 20)
  expect([world.envs.length > 1, world.posts, world.points, world.toasts]).toEqual([true, [], [], [FAILS]])
  env = () => {
    throw new Error('no environment')
  }
  answer({})
  const asked = world.envs.length
  await tick(clock, 600)
  // Refused for ten minutes: said no more, asked at the pace of a failed send, and both places call it one.
  expect([world.posts, world.points, world.toasts]).toEqual([[], [], [FAILS]])
  expect(world.envs.length - asked).toBeLessThanOrEqual(15)
  expect((await say($)).split('\n')[0]).toContain('✕  the last send failed')
  env = () => ({})
  await tick(clock, 61)
  expect([world.posts.length, world.points.length, world.toasts]).toEqual([1, 1, [FAILS, AGAIN]])
})

test('a proxy set while a session runs stops its records at the next send, and once its variable is gone or NO_PROXY names this machine all that waited goes, within a minute', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  let env: Env = {}
  const { clock, world } = engine(on, { env: () => env })
  const pane = await $.ui.mount(paneAt(100))
  const foot = async () => {
    await pane.redraw(paneAt(100).props)
    return laid(keyed(await pane.drawn(), 'foot-export'))
  }
  await start($)
  await tick(clock, 2)
  expect([world.posts.length, world.points.length]).toEqual([1, 1])
  env = { HTTPS_PROXY: PROXY }
  await spawn($, 'a1')
  await tick(clock, 30)
  await end($, 'a1', 'answer')
  await tick(clock, 300)
  expect([world.posts.length, world.points.length, world.toasts, await foot()]).toEqual([1, 1, [STOPPED], 'not sending'])
  // Its variable gone: the engine follows that in a running session, and so does the sending, with no new start.
  env = {}
  await tick(clock, 62)
  expect(ofKind(world, 'agent', 'agent_id', 'a1').map(r => r.attrs.state)).toEqual(['running', 'done'])
  expect([world.toasts, (await say($)).split('\n')[0], await foot()]).toEqual([[STOPPED, AGAIN], `sending to ${LOGS} ✓`, 'sending ✓'])
  // Set again: stopped again, as the foot and the reply say, and a toast says each change.
  env = { HTTPS_PROXY: PROXY }
  const gone = [world.posts.length, world.points.length]
  await spawn($, 'a2')
  await tick(clock, 30)
  await end($, 'a2', 'answer')
  await tick(clock, 130)
  expect([[world.posts.length, world.points.length], world.toasts, (await say($)).split('\n')[0], await foot()]).toEqual([gone, [STOPPED, AGAIN, STOPPED], PROXIED, 'not sending'])
  env = { HTTPS_PROXY: PROXY, NO_PROXY: HERE }
  await tick(clock, 62)
  expect(ofKind(world, 'agent', 'agent_id', 'a2').map(r => r.attrs.state)).toEqual(['running', 'done'])
  expect([world.toasts, (await say($)).split('\n')[0], await foot()]).toEqual([[STOPPED, AGAIN, STOPPED, AGAIN], `sending to ${LOGS} ✓`, 'sending ✓'])
  await pane.unmount()
})

test('where sending had failed first, a proxy that is then set has the pane drawn again', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  let env: Env = {}
  const { clock, world } = engine(on, { env: () => env, answer: () => 'fail' })
  await start($)
  await tick(clock, 30)
  const before = [world.invalidations, world.exported.length]
  env = { HTTP_PROXY: PROXY }
  await tick(clock, 61)
  expect([world.invalidations, world.exported.length, world.toasts]).toEqual([before[0]! + 1, before[1], [FAILS]])
})

test('a session at work with nothing to send asks before its point too, and sends none under a proxy or while the ask fails, which is not said', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  let env: () => Env = () => ({})
  const { clock, world } = engine(on, { env: () => env() })
  const works = async (minutes: number) => {
    for (let i = 0; i < minutes; i++) {
      await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } })
      await tick(clock, 61)
    }
  }
  await start($)
  await tick(clock, 2)
  env = () => {
    throw new Error('no environment')
  }
  await works(2)
  expect([world.posts.length, world.points.length, world.toasts]).toEqual([1, 1, []])
  env = () => ({ ALL_PROXY: PROXY })
  await works(5)
  expect([world.posts.length, world.points.length, world.toasts]).toEqual([1, 1, [STOPPED]])
  // Mended: the point's own good answer says so, with no record due.
  env = () => ({ ALL_PROXY: PROXY, NO_PROXY: HERE })
  await works(2)
  expect([world.posts.length, world.toasts, (await say($)).split('\n')[0]]).toEqual([1, [STOPPED, AGAIN], `sending to ${LOGS} ✓`])
})

test('with no address that counts no proxy variable is asked for', { options: { otlpEndpoint: 'http://otel.example.com' }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { env: () => ({ HTTP_PROXY: PROXY }) })
  await start($)
  await tick(clock, 10)
  expect(world.envs).toEqual([])
})

// ---------- what an agent found, only when asked for ----------

const REPORTS = { otlpEndpoint: ADDR, otlpReports: true }

// The other words a session holds, each marked: none of them may ever be in a body, reports on
// or off.
const NEVER = /MARK-(?!REPORT)|look into|went fine|grep|example\.com|--watch|sleep 77/

// A session where reports are kept for agents that end three ways: by their own end, by the
// session's list before their report lands, and held while their work runs. One fails, with no
// report. Every word they were asked, said or ran is marked too.
async function reportSession($: any, clock: any, on: any, list: { late: string; held: string }) {
  on('turn.step', { agentId: 'fine' }, async function* (_: any, e: any) {
    const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: e.model }
    return { turnId: e.turnId, index: e.index, answer: 'MARK-SAID it went fine', toolUses: [], stopReason: 'end_turn', usage }
  })
  await start($)
  await spawn($, 'fine', { prompt: 'MARK-ASKED look into the build' })
  await spawn($, 'late', { prompt: 'MARK-ASKED-2 look into the docs' })
  await spawn($, 'held', { prompt: 'MARK-ASKED-3 look into the tests' })
  await spawn($, 'broke', { prompt: 'MARK-ASKED-4 look into the logs' })
  await step($, 'fine')
  await $.tool.call({ tool: 'Bash', command: 'grep MARK-TOOL-LINE src', agentId: 'fine', tool_use_id: 'g1' })
  await $.tool.call({ tool: 'WebFetch', url: 'https://example.com/MARK-URL', prompt: 'MARK-PROMPT', agentId: 'fine', tool_use_id: 'g2' })
  await $.tool.call({ tool: 'Bash', command: 'MARK-COMMAND --watch', description: 'watcher', run_in_background: true, agentId: 'held', tool_use_id: 'g3' })
  await $.tool.call({ tool: 'Bash', command: 'sleep 77 MARK-COMMAND-2', run_in_background: true })
  await tick(clock)
  await end($, 'fine', 'answer', 'MARK-REPORT-1 three things\nand a fourth')
  await end($, 'broke', 'error')
  // The list ends it before its report lands.
  list.late = 'completed'
  await tick(clock)
  await end($, 'late', 'answer', 'MARK-REPORT-2 the docs are fine')
  await tick(clock)
  // It answers while its own work runs: it is still at work, its report kept.
  await end($, 'held', 'answer', 'MARK-REPORT-3 waiting on the watcher')
  await tick(clock, 40)
}

const listOf = (list: { late: string; held: string }) => () => [
  { id: 'late', status: list.late, description: 'late', type: 'general-purpose' },
  { id: 'held', status: list.held, description: 'held', type: 'general-purpose' },
]

// A body with every `found` taken out, to show nothing else in it holds a report.
const withoutFound = (p: Post) => JSON.stringify(p.parsed, (key, value) => (Array.isArray(value) && key === 'attributes' ? value.filter((a: any) => a.key !== 'found') : value))

// The engine itself refuses a value that is not a boolean, before the mod loads; the mod's own
// rule, exactly true, is pinned apart below.
for (const [name, otlpReports] of [['absent', undefined], ['false', false]] as const) {
  test(`with otlpReports ${name} no body holds a report, and the reports are never read to send`, { options: { otlpEndpoint: ADDR, ...(otlpReports === undefined ? {} : { otlpReports }) }, timeoutMs: 30_000 }, async ($, on) => {
    const list = { late: 'running', held: 'waiting' }
    const { clock, world } = engine(on, { listed: listOf(list) })
    let reads = 0
    let isCounting = false
    on('state.get', { plugin: 'skyggn', key: 'reports' }, (_: any, e: any, next: any) => {
      if (isCounting) reads++
      return next(e)
    })
    await reportSession($, clock, on, list)
    // A late report sends nothing more.
    const late = ofKind(world, 'agent', 'agent_id', 'late')
    expect(late.map(r => r.attrs.state)).toEqual(['running', 'done'])
    list.held = 'completed'
    isCounting = true
    await tick(clock, 40)
    expect(reads).toBe(0)
    expect(newest(world, 'agent', 'agent_id', 'held')?.attrs.state).toBe('done')
    // The reports are kept, and drawn: the bodies never hold one.
    const pane = await $.ui.mount(paneAt(80))
    await pane.press({ key: 'done-toggle' })
    await pane.press({ key: 'ao-fine' })
    expect(JSON.stringify(await pane.drawn())).toContain('MARK-REPORT-1')
    await pane.unmount()
    expect(world.posts.length).toBeGreaterThan(2)
    for (const r of allOf(world)) expect(Object.hasOwn(r.attrs, 'found')).toBe(false)
    for (const p of world.posts) expect(p.init.body).not.toMatch(/MARK-|three things|the docs are fine|waiting on/)
    for (const t of world.told) for (const entry of Object.values(t)) expect(Object.hasOwn(entry, 'found')).toBe(false)
  })
}

test('with otlpReports on but no address, nothing is fetched and no id is asked', { options: { otlpReports: true }, timeoutMs: 30_000 }, async ($, on) => {
  const list = { late: 'running', held: 'waiting' }
  const { clock, world } = engine(on, { listed: listOf(list) })
  await reportSession($, clock, on, list)
  expect(world.posts).toEqual([])
  expect(world.asked).toBe(0)
  expect(world.writes.filter(key => !OLD_KEYS.has(key))).toEqual([])
})

test('with otlpReports on, an ended agent\'s record holds its report as kept, a running one\'s none, and nothing else of its words', { options: REPORTS, timeoutMs: 30_000 }, async ($, on) => {
  const list = { late: 'running', held: 'waiting' }
  const { clock, world } = engine(on, { listed: listOf(list) })
  await reportSession($, clock, on, list)
  // Its own end: the record carries the report, lines and all.
  const fine = ofKind(world, 'agent', 'agent_id', 'fine')
  expect(fine.map(r => [r.attrs.state, r.attrs.found])).toEqual([['running', undefined], ['done', 'MARK-REPORT-1 three things\nand a fourth']])
  expect((fine[1]?.raw.attributes as { key: string; value: object }[]).find(a => a.key === 'found')?.value).toEqual({ stringValue: 'MARK-REPORT-1 three things\nand a fourth' })
  // Failed with no report: none.
  expect(newest(world, 'agent', 'agent_id', 'broke')?.attrs).toMatchObject({ state: 'failed', why: 'API error' })
  expect(newest(world, 'agent', 'agent_id', 'broke')?.attrs.found).toBeUndefined()
  // Ended by the list before its report landed: the record goes once more, with it, and not again.
  const late = ofKind(world, 'agent', 'agent_id', 'late')
  expect(late.map(r => [r.attrs.state, r.attrs.found])).toEqual([['running', undefined], ['done', undefined], ['done', 'MARK-REPORT-2 the docs are fine']])
  // Held, still at work: its report goes nowhere yet.
  expect(ofKind(world, 'agent', 'agent_id', 'held').map(r => [r.attrs.state, r.attrs.found])).toEqual([['waiting', undefined]])
  // Its work ends: done, with the report it gave.
  list.held = 'completed'
  await tick(clock, 60)
  expect(newest(world, 'agent', 'agent_id', 'held')?.attrs).toMatchObject({ state: 'done', found: 'MARK-REPORT-3 waiting on the watcher' })
  expect(ofKind(world, 'agent', 'agent_id', 'held')).toHaveLength(2)
  expect(ofKind(world, 'agent', 'agent_id', 'late')).toHaveLength(3)
  expect(ofKind(world, 'agent', 'agent_id', 'fine')).toHaveLength(2)
  // Nothing else of any agent's words, nor a command, ever.
  for (const p of world.posts) {
    expect(p.init.body).not.toMatch(NEVER)
    expect(withoutFound(p)).not.toMatch(/MARK-REPORT|three things|docs are fine|waiting on/)
  }
})

test('with otlpReports on, the report goes as the mod keeps it: cleaned, and cut to 2,000 characters', { options: REPORTS, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'long')
  await end($, 'long', 'answer', `MARK-REPORT line one\r\n\n\n\nline\ttwo  \u0007\n${'x'.repeat(3000)}`)
  await tick(clock)
  const found = newest(world, 'agent', 'agent_id', 'long')?.attrs.found
  expect(found).toBe(`${`MARK-REPORT line one\n\nline two\n${'x'.repeat(3000)}`.slice(0, 1999)}…`)
  expect(String(found)).toHaveLength(2000)
})

test('with otlpReports on, an agent whose report left the newest 50 sends none', { options: REPORTS, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  for (let i = 0; i < 51; i++) await spawn($, `a${i}`)
  for (let i = 0; i < 51; i++) await end($, `a${i}`, 'answer', `report of a${i}`)
  await tick(clock, 3)
  expect(newest(world, 'agent', 'agent_id', 'a0')?.attrs.state).toBe('done')
  expect(newest(world, 'agent', 'agent_id', 'a0')?.attrs.found).toBeUndefined()
  expect(newest(world, 'agent', 'agent_id', 'a1')?.attrs.found).toBe('report of a1')
  expect(newest(world, 'agent', 'agent_id', 'a50')?.attrs.found).toBe('report of a50')
  expect(ofKind(world, 'agent').filter(r => r.attrs.found !== undefined)).toHaveLength(50)
})

test('with otlpReports on, a report delivered and later dropped from the newest 50 sends nothing more', { options: REPORTS, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'first')
  await end($, 'first', 'answer', 'report of first')
  await tick(clock)
  expect(newest(world, 'agent', 'agent_id', 'first')?.attrs.found).toBe('report of first')
  const sent = ofKind(world, 'agent', 'agent_id', 'first').length
  for (let i = 0; i < 50; i++) await spawn($, `a${i}`)
  for (let i = 0; i < 50; i++) await end($, `a${i}`, 'answer', `report of a${i}`)
  await tick(clock, 5)
  expect(ofKind(world, 'agent', 'agent_id', 'first')).toHaveLength(sent)
})

test('with otlpReports on, nothing of a demo is sent, its reports neither', { options: REPORTS, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'real-one')
  await command($, 'skyggn-demo', 'nested')
  const pane = await $.ui.mount(paneAt(80))
  await pane.press({ key: 'ao-demo-plan' })
  await tick(clock, 3)
  await end($, 'real-one', 'answer', 'MARK-REPORT real')
  await tick(clock, 3)
  expect(ofKind(world, 'agent').map(r => [r.attrs.agent_id, r.attrs.state, r.attrs.found])).toEqual([['real-one', 'running', undefined], ['real-one', 'done', 'MARK-REPORT real']])
  expect(allOf(world).map(r => r.name).sort()).toEqual(['agent', 'agent', 'session'])
  for (const p of world.posts) expect(p.init.body).not.toMatch(/demo/i)
  await pane.unmount()
})

for (const isFoundKept of [true, false]) {
  test(`with otlpReports on, a reload ${isFoundKept ? 'sends no report twice' : 'sends a report the earlier load did not, once'}`, { options: REPORTS }, async ($, on) => {
    const { clock, world } = engine(on)
    const held = { a1: endedCard('a1'), a2: endedCard('a2') }
    const kept = { a1: 'report of a1' }
    // The earlier load sent a1 with its report, or with reports off without it.
    const told: Told = toldAfter({}, [agentRecord(held.a1, undefined, NOW - MINUTE, MINUTE, RULES, isFoundKept ? kept.a1 : undefined), agentRecord(held.a2, undefined, NOW - MINUTE, MINUTE, RULES)])
    told[`session:${SESSION}`] = { sig: SESSION_SIG, figs: '', at: NOW - 2 * MINUTE }
    on('state.get', { plugin: 'skyggn', key: 'cards' }, (_: any, e: any, next: any) => (world.writes.includes('cards') ? next(e) : { value: { value: { shape: 'cards-3', value: held }, version: 0 } }))
    on('state.get', { plugin: 'skyggn', key: 'reports' }, (_: any, e: any, next: any) => (world.writes.includes('reports') ? next(e) : { value: { value: kept, version: 0 } }))
    on('state.get', { plugin: 'skyggn', key: 'told' }, (_: any, e: any, next: any) => (world.told.length ? next(e) : { value: { value: told, version: 0 } }))
    await start($)
    await tick(clock, 40)
    if (isFoundKept) {
      expect(world.posts).toEqual([])
    } else {
      expect(allOf(world).map(r => [r.attrs.agent_id, r.attrs.found])).toEqual([['a1', 'report of a1']])
      expect(world.told.at(-1)?.['agent:a1']?.found).toBe(digest('report of a1'))
      await tick(clock, 40)
      expect(world.posts).toHaveLength(1)
    }
  })
}

test('reports count only when the option is exactly true and records go at all', () => {
  expect(reportsOn(true, LOGS)).toBe(true)
  for (const off of [false, 'true', 'TRUE', 1, 'yes', {}, [true], null, undefined]) expect(reportsOn(off, LOGS), JSON.stringify(off) ?? 'undefined').toBe(false)
  expect(reportsOn(true, '')).toBe(false)
  expect(reportsOn(true, endpointOf('ftp://127.0.0.1:4318'))).toBe(false)
})

test('a report is a change once, by its digest, and what was delivered keeps only the digest', () => {
  const card = endedCard('a1')
  const plain = agentRecord(card, undefined, NOW, MINUTE, RULES)
  const found = agentRecord(card, undefined, NOW, MINUTE, RULES, 'it worked')
  expect(found.sig).toBe(plain.sig)
  expect(found.found).toBe('it worked')
  expect(found.fields.find(([key]) => key === 'found')?.[1]).toBe('it worked')
  expect(Object.hasOwn(plain, 'found')).toBe(false)
  expect(plain.fields.find(([key]) => key === 'found')?.[1]).toBeUndefined()
  // Delivered without it, the report is due; with it, not; a new report is due again.
  const toldPlain = toldAfter({}, [plain])
  expect(toldPlain['agent:a1']).toEqual({ sig: plain.sig, figs: plain.figs, at: NOW })
  expect(isDue(found, toldPlain, NOW + 1)).toBe(true)
  const toldFound = toldAfter({}, [found])
  expect(toldFound['agent:a1']).toEqual({ sig: found.sig, figs: found.figs, at: NOW, found: digest('it worked') })
  expect(isDue(found, toldFound, NOW + 1)).toBe(false)
  expect(isDue(agentRecord(card, undefined, NOW, MINUTE, RULES, 'it worked again'), toldFound, NOW + 1)).toBe(true)
  // Gone from the reports kept: what was sent stands.
  expect(isDue(plain, toldFound, NOW + 1)).toBe(false)
  // Still waiting without it when the report lands, the record gives way to the one that holds it: one send, not two.
  const waiting = backlog()
  queued(waiting, [plain], {}, NOW)
  queued(waiting, [found], {}, NOW + 1)
  expect(waiting.recs.map(rec => rec.found)).toEqual(['it worked'])
  // In that record's place it keeps the session id the record was already tried under.
  const tried = backlog()
  queued(tried, [plain], {}, NOW)
  tried.recs[0]!.sessionId = 'first-id'
  queued(tried, [found], {}, NOW + 1)
  expect(tried.recs.map(rec => [rec.found, rec.sessionId])).toEqual([['it worked', 'first-id']])
  // One that lands while its record is in the POST that is out does not take that record's
  // place: it goes as a record of its own after it. Dropped past the limit as the oldest, it is
  // owed, and goes once more when that POST is answered without it.
  const outbound = backlog()
  queued(outbound, [plain], {}, NOW, WAITING_KEPT)
  const posted = new Set(batchOf(outbound))
  const task = (i: number) => taskRecord({ id: `bg-${i}`, kind: 'shell', label: `job ${i}`, status: 'running', startedAt: NOW } as never, NOW + i)
  queued(outbound, [found, ...Array.from({ length: WAITING_KEPT }, (_, i) => task(i))], {}, NOW + 1, WAITING_KEPT, posted)
  expect(outbound.recs[0]).toBe([...posted][0])
  expect(outbound.recs[1]?.key).toBe('task:bg-1')
  expect([outbound.dropped, [...outbound.owed]]).toEqual([2, ['agent:a1', 'task:bg-0']])
  delivered(outbound, [...posted])
  queued(outbound, [found], toldAfter({}, [...posted]), NOW + 2)
  expect(outbound.recs.filter(rec => rec.key === 'agent:a1').map(rec => rec.found)).toEqual(['it worked'])
  // A running agent's report goes nowhere.
  const running = agentRecord({ ...card, status: 'running', endedAt: 0 }, undefined, NOW, MINUTE, { ...RULES, shown: () => 'running' }, 'not yet')
  expect(running.found).toBeUndefined()
  expect(running.fields.find(([key]) => key === 'found')?.[1]).toBeUndefined()
  // The digest: short, and different for different reports of one length.
  expect(digest('it worked')).toMatch(/^9:[0-9a-f]{1,8}$/)
  expect(digest('it worked')).not.toBe(digest('it workee'))
  expect(digest('x'.repeat(2000)).length).toBeLessThan(16)
  // A start keeps a digest, and drops an entry whose digest it cannot read.
  const good: Told = { 'agent:a1': { sig: 'x', figs: '', at: 1, found: '9:abc' } }
  expect(tidyTold(good)).toBe(good)
  expect(tidyTold({ ...good, 'agent:a2': { sig: 'x', figs: '', at: 1, found: 7 } })).toEqual(good)
})

// ---------- how a session names itself for a picker ----------

test('a session names itself by its start to the minute, its project when known, then its id', () => {
  const at = Date.UTC(2001, 1, 3, 4, 5, 30)
  // A made-up start. Five hours behind UTC, as Date tells it: the local time, with no mark.
  expect(pickOf(at, 300, 'skyggn', 'abcd1234')).toBe('2001-02-02 23:05 skyggn | abcd1234')
  expect(pickOf(at, 300, '', 'abcd1234')).toBe('2001-02-02 23:05 | abcd1234')
  expect(pickOf(at, 0, 'skyggn', 'abcd1234')).toBe('2001-02-03 04:05 skyggn | abcd1234')
  expect(pickOf(at, -60, 'skyggn', 'abcd1234')).toBe('2001-02-03 05:05 skyggn | abcd1234')
  expect(pickOf(at, -330, 'skyggn', 'abcd1234')).toBe('2001-02-03 09:35 skyggn | abcd1234')
  // With no zone known it is UTC, and says so.
  expect(pickOf(at, undefined, 'skyggn', 'abcd1234')).toBe('2001-02-03 04:05Z skyggn | abcd1234')
  expect(pickOf(at, Number.NaN, '', 'x')).toBe('2001-02-03 04:05Z | x')
  // Sorted as text, sorted by time: across an hour of two digits, a day, a month and a year.
  const times = [Date.UTC(2026, 11, 31, 9, 5), Date.UTC(2026, 11, 31, 10, 0), Date.UTC(2026, 11, 31, 23, 59), Date.UTC(2027, 0, 1, 0, 0), Date.UTC(2027, 0, 10, 0, 0)]
  for (const zone of [0, undefined]) {
    const picks = times.map((t, i) => pickOf(t, zone, i % 2 ? 'b' : 'a', `id-${4 - i}`))
    expect([...picks].sort()).toEqual(picks)
  }
})

test('the session\'s record carries its pick, and only a record in this form counts as delivered', () => {
  const rec = sessionRecord('terminal', VERSION, NOW, NOW + 1, 'sid', 'p')
  expect(rec.sig).toBe(SESSION_SIG)
  // Its pick goes on it as on every record, with the start, from what the session is named by.
  const named = { project: 'p', startedAt: NOW, pick: 'p | sid' }
  const attrs = JSON.parse(bodyOf([{ ...rec, sessionId: 'sid' }], { sessionId: 'sid', version: VERSION, named: () => named })).resourceLogs[0].scopeLogs[0].logRecords[0].attributes
  expect(valuesOf(attrs)).toEqual({ 'event.name': 'session', 'session.id': 'sid', project: 'p', 'session.pick': 'p | sid', 'session.started_at': NOW, surface: 'terminal', 'skyggn.version': VERSION, started_at: NOW })
  expect(hasSession({ 'session:sid': { sig: SESSION_SIG, figs: '', at: 1 } })).toBe(true)
  expect(hasSession({ session: { sig: SESSION_SIG, figs: '', at: 1 } })).toBe(true)
  // As the build before the pick left it.
  expect(hasSession({ 'session:sid': { sig: '', figs: '', at: 1 } })).toBe(false)
  expect(hasSession({ session: { sig: '', figs: '', at: 1 } })).toBe(false)
  expect(isDue(rec, { 'session:sid': { sig: '', figs: '', at: 1 } }, NOW)).toBe(true)
  expect(isDue(rec, { 'session:sid': { sig: SESSION_SIG, figs: '', at: 1, project: 'p', startedAt: NOW } }, NOW)).toBe(false)
  // Delivered under another project, or with none kept, it names the session anew.
  expect(isDue(rec, { 'session:sid': { sig: SESSION_SIG, figs: '', at: 1, project: 'thread', startedAt: NOW } }, NOW)).toBe(true)
  expect(isDue(rec, { 'session:sid': { sig: SESSION_SIG, figs: '', at: 1 } }, NOW)).toBe(true)
})

test('the pick tells the session\'s start by the clock, in the machine\'s time', { options: { otlpEndpoint: ADDR } }, async ($, on) => {
  const { clock, world } = engine(on)
  await clock.advance(7 * 60 * MINUTE)
  const at = NOW + 7 * 60 * MINUTE
  await start($, '/home/someone/dev/harbor')
  await tick(clock)
  const rec = newest(world, 'session')
  expect(rec?.attrs.started_at).toBe(at)
  expect(rec?.attrs['session.pick']).toBe(pickAt(at, 'harbor', SESSION))
  expect(rec?.attrs['session.pick']).toBe(pickOf(at, new Date(at).getTimezoneOffset(), 'harbor', SESSION))
  // In Loki it is structured metadata, so it goes as a string.
  const raw = (rec?.raw.attributes ?? []) as { key: string; value: object }[]
  expect(raw.find(a => a.key === 'session.pick')?.value).toEqual({ stringValue: pickAt(at, 'harbor', SESSION) })
})

// What the build before the pick left: the session's record delivered with no pick, under its
// id, or under the fixed key of an earlier load still.
for (const key of [`session:${SESSION}`, 'session']) {
  test(`a session record delivered before it named itself (${key}) goes once more, with its pick, then no more`, { ...ON, timeoutMs: 30_000 }, async ($, on) => {
    const { clock, world } = engine(on)
    const held = { a1: endedCard('a1') }
    const told: Told = toldAfter({}, [agentRecord(held.a1, undefined, NOW - MINUTE, MINUTE, RULES)])
    told[key] = { sig: '', figs: '', at: NOW - 2 * MINUTE }
    on('state.get', { plugin: 'skyggn', key: 'cards' }, (_: any, e: any, next: any) => (world.writes.includes('cards') ? next(e) : { value: { value: { shape: 'cards-3', value: held }, version: 0 } }))
    on('state.get', { plugin: 'skyggn', key: 'told' }, (_: any, e: any, next: any) => (world.told.length ? next(e) : { value: { value: told, version: 0 } }))
    await start($)
    await tick(clock)
    // The session alone: the agent was delivered and is not sent again.
    expect(world.posts).toHaveLength(1)
    expect(allOf(world).map(r => r.name)).toEqual(['session'])
    // Its start is the earlier load's, noticed within a tick of it, not this load's.
    expect(newest(world, 'session')?.attrs).toMatchObject({ 'session.id': SESSION, started_at: NOW - 2 * MINUTE, 'session.pick': pickAt(NOW - 2 * MINUTE, 'harbor', SESSION) })
    const kept = world.told.at(-1) ?? {}
    expect(kept[`session:${SESSION}`]?.sig).toBe(SESSION_SIG)
    expect(Object.hasOwn(kept, 'session')).toBe(false)
    await tick(clock, 40)
    expect(world.posts).toHaveLength(1)
    // A start again, as a reload's, sends it no more.
    await start($)
    await tick(clock, 40)
    expect(world.posts).toHaveLength(1)
  })
}

test('after a /clear the new id sends its own record, its pick from when it was first asked', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let id = 'first-id'
  const { clock, world } = engine(on, { sessionId: () => id })
  await start($)
  await spawn($, 'before')
  await tick(clock)
  await tick(clock, 120)
  id = 'second-id'
  await spawn($, 'after')
  await tick(clock)
  const second = NOW + 122 * SECOND
  const picks = ofKind(world, 'session').map(r => [r.attrs['session.id'], r.attrs.started_at, r.attrs['session.pick']])
  expect(picks).toEqual([['first-id', NOW, pickAt(NOW, 'harbor', 'first-id')], ['second-id', second, pickAt(second, 'harbor', 'second-id')]])
  // The newer one sorts after.
  const texts = picks.map(p => String(p[2]))
  expect([...texts].sort()).toEqual(texts)
  await tick(clock, 40)
  expect(ofKind(world, 'session')).toHaveLength(2)
})

// ---------- a session keeps the name it was first known by ----------

// What an earlier load delivered: the session's record, started two hours ago in harbor, and an
// agent. `isKept` false: as this build's predecessor left it, with no project or start kept.
const EARLIER = NOW - 120 * MINUTE
function deliveredIn(project: string, isKept = true): Told {
  const session = sessionRecord('terminal', VERSION, EARLIER, EARLIER + SECOND, SESSION, project)
  const told = toldAfter({}, [session, agentRecord(endedCard('a1'), undefined, NOW - MINUTE, MINUTE, RULES)])
  if (!isKept) told[sessionKey(SESSION)] = { sig: SESSION_SIG, figs: '', at: EARLIER + SECOND }
  return told
}

// The state as the earlier load left it, until this one writes its own.
function earlierLoad(on: any, world: { writes: string[]; told: Told[] }, told: Told) {
  const held = { a1: endedCard('a1') }
  on('state.get', { plugin: 'skyggn', key: 'cards' }, (_: any, e: any, next: any) => (world.writes.includes('cards') ? next(e) : { value: { value: { shape: 'cards-3', value: held }, version: 0 } }))
  on('state.get', { plugin: 'skyggn', key: 'told' }, (_: any, e: any, next: any) => (world.told.length ? next(e) : { value: { value: told, version: 0 } }))
}

// Where a `cd` in a Bash call had taken the shell when the mod loaded again.
const THREAD = '/home/someone/dev/harbor/studio/scratch/thread'

test('a reload after the shell moved keeps the project and the start that were delivered', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  earlierLoad(on, world, deliveredIn('harbor'))
  await start($, THREAD)
  await spawn($, 'a2')
  await tick(clock)
  // The session's record is not sent again, and what is goes under the project it was known by.
  expect(allOf(world).map(r => `${r.name}:${r.attrs.project}`)).toEqual(['agent:harbor'])
  expect(world.told.at(-1)?.[sessionKey(SESSION)]).toMatchObject({ project: 'harbor', startedAt: EARLIER })
  // A start again, the shell elsewhere once more, names it the same.
  await start($, '/home/someone/dev/elsewhere')
  await spawn($, 'a3')
  await tick(clock)
  expect(allOf(world).map(r => `${r.name}:${r.attrs.project}`)).toEqual(['agent:harbor', 'agent:harbor'])
})

test('a load that has delivered nothing goes by the folder it is given, and keeps it', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($, THREAD)
  await spawn($, 'a1')
  await tick(clock)
  expect(allOf(world).map(r => `${r.name}:${r.attrs.project}`).sort()).toEqual(['agent:thread', 'session:thread'])
  expect(newest(world, 'session')?.attrs['session.pick']).toBe(pickAt(NOW, 'thread', SESSION))
  expect(world.told.at(-1)?.[sessionKey(SESSION)]).toMatchObject({ project: 'thread', startedAt: NOW })
})

test('a /clear after a reload gives the new id the project the earlier one went by', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let id = SESSION
  const { clock, world } = engine(on, { sessionId: () => id })
  earlierLoad(on, world, deliveredIn('harbor'))
  await start($, THREAD)
  await spawn($, 'a2')
  await tick(clock)
  id = 'second-id'
  await spawn($, 'a3')
  await tick(clock)
  const second = NOW + 2 * SECOND
  expect(ofKind(world, 'session').map(r => r.attrs)).toEqual([expect.objectContaining({ 'session.id': 'second-id', project: 'harbor', started_at: second, 'session.pick': pickAt(second, 'harbor', 'second-id') })])
  expect(new Set(allOf(world).map(r => r.attrs.project))).toEqual(new Set(['harbor']))
  expect(world.told.at(-1)?.['session:second-id']).toMatchObject({ project: 'harbor', startedAt: second })
})

test('what an earlier build delivered still loads, and a thread upgrading from it is named once, not again', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  const told = deliveredIn('harbor', false)
  earlierLoad(on, world, told)
  await start($, THREAD)
  // Read as it is: nothing written, nothing sent, no id asked.
  await tick(clock, 40)
  expect(world.told).toEqual([])
  expect(world.posts).toEqual([])
  expect(world.asked).toBe(0)
  // The pick that went out stands: what was sent with it is not known, so the folder known now is
  // kept, with the start the earlier load's record tells.
  await spawn($, 'a2')
  await tick(clock)
  expect(allOf(world).map(r => `${r.name}:${r.attrs.project}`)).toEqual(['agent:thread'])
  expect(world.told.at(-1)?.[sessionKey(SESSION)]).toEqual({ sig: SESSION_SIG, figs: '', at: EARLIER + SECOND, project: 'thread', startedAt: EARLIER + SECOND })
  // A start again, the shell back in the session's own folder, renames nothing.
  await start($, '/home/someone/dev/harbor')
  await spawn($, 'a3')
  await tick(clock)
  expect(allOf(world).map(r => `${r.name}:${r.attrs.project}`)).toEqual(['agent:thread', 'agent:thread'])
})

test('a session\'s project and start are kept with its entry in what was delivered, and go with it', () => {
  const told = deliveredIn('harbor')
  const key = sessionKey(SESSION)
  expect(keptOf(told, SESSION)).toEqual({ project: 'harbor', startedAt: EARLIER })
  expect(keptOf(told, 'other')).toEqual({})
  expect(keptOf(deliveredIn('harbor', false), SESSION)).toEqual({})
  // The start that went out holds, though its record was noticed later and this load began later
  // still; without one kept, the earlier of when it was noticed and this load's own.
  const late: Told = { ...told, [key]: { ...told[key], at: EARLIER + 5 * MINUTE } as Told[string] }
  expect(sessionStart(late, SESSION, NOW)).toBe(EARLIER)
  expect(sessionStart(deliveredIn('harbor', false), SESSION, NOW)).toBe(EARLIER + SECOND)
  expect(sessionStart({}, SESSION, NOW)).toBe(NOW)
  // A start cleans them as it cleans the rest: together or not at all, and a bad one takes its entry.
  expect(tidyTold(told)).toBe(told)
  const others = { 'agent:a1': told['agent:a1'] }
  expect(tidyTold({ ...told, [key]: { ...told[key], project: 7 } })).toEqual(others)
  expect(tidyTold({ ...others, [key]: { sig: SESSION_SIG, figs: '', at: 1, project: 'harbor' } })).toEqual(others)
  expect(tidyTold({ ...others, [key]: { sig: SESSION_SIG, figs: '', at: 1, startedAt: 1 } })).toEqual(others)
  // Past 5,000, the session's entry goes whole when the state no longer holds it.
  const many: Told = { ...told, ...Object.fromEntries(Array.from({ length: 4999 }, (_, i) => [`task:${i}`, { sig: 's', figs: '', at: NOW + i }])) }
  const kept = toldAfter(many, [taskRecord({ id: 'bg', kind: 'shell', label: 'x', status: 'done', startedAt: NOW, endedAt: NOW } as never, NOW)])
  expect(Object.hasOwn(kept, key)).toBe(false)
  expect(keptOf(kept, SESSION)).toEqual({})
})

// ---------- the session's own folder ----------

// The folder the session was opened in, as the engine gives it: a `cd` in a Bash call moves the
// shell (THREAD), not this.
const ROOT = '/home/someone/dev/harbor'

test('a load names the session by its own folder, wherever the shell stands, and asks it once', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { root: () => ROOT })
  await start($, THREAD)
  expect(world.roots).toBe(1)
  await spawn($, 'a1')
  await tick(clock, 40)
  expect(allOf(world).map(r => `${r.name}:${r.attrs.project}`).sort()).toEqual(['agent:harbor', 'session:harbor'])
  expect(newest(world, 'session')?.attrs['session.pick']).toBe(pickAt(NOW, 'harbor', SESSION))
  expect(world.told.at(-1)?.[sessionKey(SESSION)]).toMatchObject({ project: 'harbor', startedAt: NOW })
  // Asked at a load, not at a tick or a POST.
  expect(world.roots).toBe(1)
  await start($, '/home/someone/dev/elsewhere')
  expect(world.roots).toBe(2)
})

for (const [name, root] of [['fails', undefined], ['gives nothing', () => ''], ['gives the top folder', () => '/'], ['gives no string', () => 7]] as const) {
  test(`with the session's folder call that ${name}, the folder the shell is in names it`, { ...ON, timeoutMs: 30_000 }, async ($, on) => {
    const { clock, world } = engine(on, root ? { root } : {})
    await start($, THREAD)
    await spawn($, 'a1')
    await tick(clock)
    expect(world.roots).toBe(1)
    expect(allOf(world).map(r => `${r.name}:${r.attrs.project}`).sort()).toEqual(['agent:thread', 'session:thread'])
  })
}

test('a session kept under another project is named once by its own folder, and what is kept follows', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { root: () => ROOT })
  earlierLoad(on, world, deliveredIn('thread'))
  await start($, THREAD)
  await spawn($, 'a2')
  await tick(clock)
  // Its own record goes again with the new pick, the start it was known by kept; the rest follow.
  expect(ofKind(world, 'session').map(r => r.attrs)).toEqual([expect.objectContaining({ project: 'harbor', started_at: EARLIER, ...namedAs(EARLIER, 'harbor', SESSION) })])
  expect(allOf(world).map(r => `${r.name}:${r.attrs.project}:${r.attrs['session.pick']}`).sort()).toEqual([`agent:harbor:${pickAt(EARLIER, 'harbor', SESSION)}`, `session:harbor:${pickAt(EARLIER, 'harbor', SESSION)}`])
  expect(world.told.at(-1)?.[sessionKey(SESSION)]).toMatchObject({ project: 'harbor', startedAt: EARLIER })
  // Once: neither a later tick nor a later load names it again.
  await tick(clock, 40)
  await start($, '/home/someone/dev/elsewhere')
  await spawn($, 'a3')
  await tick(clock, 40)
  expect(ofKind(world, 'session')).toHaveLength(1)
  expect(new Set(allOf(world).map(r => r.attrs.project))).toEqual(new Set(['harbor']))
})

test('a session delivered before its project was kept is named once by its own folder, at the start its record tells', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { root: () => ROOT })
  earlierLoad(on, world, deliveredIn('harbor', false))
  await start($, THREAD)
  await spawn($, 'a2')
  await tick(clock)
  expect(ofKind(world, 'session').map(r => r.attrs['session.pick'])).toEqual([pickAt(EARLIER + SECOND, 'harbor', SESSION)])
  expect(world.told.at(-1)?.[sessionKey(SESSION)]).toMatchObject({ project: 'harbor', startedAt: EARLIER + SECOND })
  await start($, THREAD)
  await spawn($, 'a3')
  await tick(clock, 40)
  expect(ofKind(world, 'session')).toHaveLength(1)
})

test('a /clear goes on under the session\'s own folder, whatever the earlier id kept', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let id = SESSION
  const { clock, world } = engine(on, { sessionId: () => id, root: () => ROOT })
  earlierLoad(on, world, deliveredIn('harbor'))
  await start($, THREAD)
  await spawn($, 'a2')
  await tick(clock)
  id = 'second-id'
  await spawn($, 'a3')
  await tick(clock)
  expect(new Set(allOf(world).map(r => r.attrs.project))).toEqual(new Set(['harbor']))
  expect(world.told.at(-1)?.['session:second-id']).toMatchObject({ project: 'harbor', startedAt: NOW + 2 * SECOND })
})

test('a folder whose name holds a line break names the session on one line', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { root: () => '/home/someone/dev/har\nbor' })
  await start($, THREAD)
  await spawn($, 'a1')
  await tick(clock)
  for (const r of allOf(world)) {
    expect(r.attrs.project).toBe('har bor')
    expect(r.attrs['session.pick']).toBe(pickAt(NOW, 'har bor', SESSION))
  }
  expect(world.posts[0]?.init.body).not.toMatch(/\\n|\\r/)
})

// ---------- every record names its session ----------

test('every kind of record carries the session\'s project, pick and start, as its own record does', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on, { root: () => ROOT })
  await clock.advance(5 * MINUTE)
  const at = NOW + 5 * MINUTE
  await busySession($, clock)
  await tick(clock, 40)
  const records = allOf(world)
  expect(new Set(records.map(r => r.name))).toEqual(new Set(['session', 'agent', 'workflow', 'task']))
  const own = newest(world, 'session')?.attrs ?? {}
  expect(own).toMatchObject({ project: 'harbor', started_at: at, ...namedAs(at, 'harbor', SESSION) })
  for (const r of records) expect([r.name, r.attrs.project, r.attrs['session.pick'], r.attrs['session.started_at']]).toEqual([r.name, own.project, own['session.pick'], own.started_at])
})

test('records of an earlier id noticed before a /clear keep that id\'s pick and start, and the new id\'s carry its own', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let id = 'first-id'
  let answer: Answer = 'fail'
  const { clock, world } = engine(on, { sessionId: () => id, answer: () => answer, root: () => ROOT })
  await start($)
  await spawn($, 'before')
  await tick(clock)
  await end($, 'before', 'answer')
  await tick(clock, 10)
  id = 'second-id'
  answer = 'ok'
  await tick(clock, 70)
  await spawn($, 'after')
  await tick(clock, 2)
  const second = ofKind(world, 'session', 'session.id', 'second-id')[0]?.attrs.started_at as number
  expect(second).toBeGreaterThan(NOW)
  const delivered = world.posts.filter((_, i) => i >= world.posts.length - 2).flatMap(p => p.records)
  expect(delivered.map(r => `${r.name}:${r.attrs.agent_id ?? ''}@${r.attrs['session.id']}`)).toEqual(['agent:before@first-id', 'session:@first-id', 'agent:before@first-id', 'session:@second-id', 'agent:after@second-id'])
  for (const r of delivered) {
    const [ms, sid] = r.attrs['session.id'] === 'first-id' ? [NOW, 'first-id'] : [second, 'second-id']
    expect(r.attrs).toMatchObject({ project: 'harbor', ...namedAs(ms, 'harbor', sid) })
  }
})

// The engine refuses a body over 4,194,304 characters.
const BODY_LIMIT = 4_194_304

test('a POST of 200 records stays far below the engine\'s limit, with every record naming its session', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  // A folder name as long as a file system allows, and 200 tasks with descriptions of the most kept.
  const { clock, world } = engine(on, { root: () => `/home/someone/${'p'.repeat(255)}` })
  await start($)
  for (let i = 0; i < 200; i++) await $.tool.call({ tool: 'Bash', command: 'sleep 9', description: `job ${i} ${'d'.repeat(200)}`, run_in_background: true })
  await tick(clock)
  const [post] = world.posts
  expect(post?.records).toHaveLength(BATCH)
  const size = post?.init.body.length ?? Infinity
  expect(size).toBeLessThan(BODY_LIMIT / 10)
  // The most a record can hold: an ended agent with a report of the most kept, every name at its
  // longest. 200 of them still go in one body under a quarter of the limit.
  const card = { ...endedCard('a'), id: 'a'.repeat(64), label: 'l'.repeat(80), type: 't'.repeat(40), model: 'm'.repeat(200), runId: 'r'.repeat(64), parentId: 'p'.repeat(64) } as Card
  const recs = Array.from({ length: BATCH }, (_, i) => ({ ...agentRecord({ ...card, id: `${card.id}${i}` }, 'w'.repeat(60), NOW, MINUTE, RULES, 'f'.repeat(2000)), sessionId: SESSION }))
  const project = 'p'.repeat(255)
  const worst = bodyOf(recs, { sessionId: SESSION, version: VERSION, named: () => ({ project, startedAt: NOW, pick: pickOf(NOW, 0, project, SESSION) }) }).length
  expect(worst).toBeLessThan(BODY_LIMIT / 4)
})

// ---------- /skyggn-grafana ----------

const GRAFANA = 'http://127.0.0.1:3000'
const LINK = `this session: ${GRAFANA}/d/skyggn-session?var-session=${SESSION}`
const NO_LINK = 'set grafanaUrl for a link to this session'
// Why an address a reader and a URL parser read apart does not count, and how to write it so it does.
const APART = 'holds a \\ or an @ after a / past its //; write a / \\ or @ in a name or password as %2F %5C %40'
const NOT_SENDING_APART = `not sending: otlpEndpoint ${APART}`
// An address that is not on this machine, or not http or https.
const NOT_HERE = 'not sending: otlpEndpoint takes an http or https address on this machine alone (127.0.0.1, localhost or [::1]); to send further, forward from the stack'
const GRAFANA_APART = `grafanaUrl does not count: it ${APART}`
const say = async ($: any) => String((await command($, 'skyggn-grafana'))?.text)

test('Grafana\'s address counts by the shape the OTLP address has, on any host, with nothing added', () => {
  expect(grafanaOf(GRAFANA)).toBe(GRAFANA)
  expect(grafanaOf(` ${GRAFANA}// `)).toBe(GRAFANA)
  expect(grafanaOf('https://grafana.example.com/sub/')).toBe('https://grafana.example.com/sub')
  // Nothing appended, a logs path neither.
  expect(grafanaOf('http://h:3000/v1/logs')).toBe('http://h:3000/v1/logs')
  for (const off of ['', '127.0.0.1:3000', 'ftp://h', 'http://h:3000/?orgId=1', 'http://h#x', 'http://h 1', 'http://:3000', 'http://hé', 7, true, null, undefined]) {
    expect(grafanaOf(off), JSON.stringify(off) ?? 'undefined').toBe('')
  }
  // An address a URL parser cannot read gives no link: its port is past the last.
  expect(grafanaOf('https://grafana.example.com:99999')).toBe('')
  // The one shape both use; Grafana's address takes http on any host, since nothing is sent to it.
  expect(grafanaOf('http://grafana.example.com:3000')).toBe('http://grafana.example.com:3000')
  expect(endpointOf(GRAFANA)).toBe(`${addressOf(GRAFANA)}/v1/logs`)
})

test('what the command says, a line each, for every state', () => {
  const sent = (ok: boolean, at: number) => ({ ok, at })
  const base = { endpoint: LOGS, reports: false, grafana: '', sent: sent(true, 0), sessionId: SESSION }
  expect(grafanaSays({ ...base, endpoint: '' })).toBe('not sending: otlpEndpoint is empty')
  expect(grafanaSays({ ...base, endpoint: '', reports: true, grafana: GRAFANA })).toBe('not sending: otlpEndpoint is empty')
  expect(grafanaSays(base)).toBe(`sending to ${LOGS}, no answer yet\n${NO_LINK}`)
  expect(grafanaSays({ ...base, sent: sent(true, 5) })).toBe(`sending to ${LOGS} ✓\n${NO_LINK}`)
  expect(grafanaSays({ ...base, sent: sent(false, 5) })).toBe(`sending to ${LOGS} ✕  the last send failed\n${NO_LINK}`)
  expect(grafanaSays({ ...base, sent: sent(true, 5), reports: true, grafana: GRAFANA })).toBe(`sending to ${LOGS} ✓\nreports on\n${LINK}`)
  expect(grafanaSays({ ...base, grafana: GRAFANA, sessionId: '' })).toBe(`sending to ${LOGS}, no answer yet\nthis session: ${GRAFANA}/d/skyggn-session`)
  // What waits, and what was dropped, each only when there are any.
  expect(grafanaSays({ ...base, sent: sent(false, 5), waiting: 37 })).toBe(`sending to ${LOGS} ✕  the last send failed, 37 waiting\n${NO_LINK}`)
  expect(grafanaSays({ ...base, sent: sent(false, 5), waiting: 37, dropped: 12 })).toBe(`sending to ${LOGS} ✕  the last send failed, 37 waiting, 12 dropped\n${NO_LINK}`)
  expect(grafanaSays({ ...base, sent: sent(false, 5), waiting: 0, dropped: 0 })).toBe(`sending to ${LOGS} ✕  the last send failed\n${NO_LINK}`)
  expect(grafanaSays({ ...base, sent: sent(true, 5), waiting: 1800, dropped: 12 })).toBe(`sending to ${LOGS} ✓  1800 waiting, 12 dropped\n${NO_LINK}`)
  expect(grafanaSays({ ...base, sent: sent(true, 5), waiting: 0, dropped: 12 })).toBe(`sending to ${LOGS} ✓  12 dropped\n${NO_LINK}`)
  expect(grafanaSays({ ...base, waiting: 3 })).toBe(`sending to ${LOGS}, no answer yet, 3 waiting\n${NO_LINK}`)
  expect(grafanaSays({ ...base, endpoint: '', waiting: 3 })).toBe('not sending: otlpEndpoint is empty')
  // An option that holds something that does not count is told apart from an empty one.
  expect(grafanaSays({ ...base, endpoint: '', given: true })).toBe(NOT_HERE)
  expect(grafanaSays({ ...base, endpoint: '', given: false })).toBe('not sending: otlpEndpoint is empty')
  // One a reader and a URL parser read apart says why, and how to write it.
  expect(grafanaSays({ ...base, endpoint: '', given: 'apart' })).toBe(NOT_SENDING_APART)
  // A grafanaUrl that does not count says so, and does not ask for one.
  expect(grafanaSays({ ...base, grafanaGiven: true })).toBe(`sending to ${LOGS}, no answer yet\ngrafanaUrl does not count, so there is no link to this session`)
  expect(grafanaSays({ ...base, grafanaGiven: 'apart' })).toBe(`sending to ${LOGS}, no answer yet\n${GRAFANA_APART}`)
  expect(grafanaSays({ ...base, grafanaGiven: false })).toBe(`sending to ${LOGS}, no answer yet\n${NO_LINK}`)
  expect(grafanaSays({ ...base, grafana: GRAFANA, grafanaGiven: true })).toBe(`sending to ${LOGS}, no answer yet\n${LINK}`)
})

test('an option read apart is an http or https address with a backslash, or an @ after the first / past //', () => {
  for (const apart of ['https://u:pa/ss@h', 'https://u:pa\\ss@h', 'http://h/a@b', ' https://h:1/x/y@z ', 'http://h\\x', 'https://u\\:p@h']) {
    expect(readApart(apart), apart).toBe(true)
    expect(givenAs(apart), apart).toBe('apart')
    expect(addressOf(apart), apart).toBe('')
  }
  for (const plain of ['https://u:p@h', 'https://u:pa%2Fss@h/v1/logs', 'http://h/a', 'ftp://u:p/x@h', 'HTTPS://u:p/x@h', 'h/a@b', 'x\\y', '', 7, null, undefined]) {
    expect(readApart(plain), String(plain)).toBe(false)
    expect(givenAs(plain), String(plain)).toBe(isGiven(plain))
  }
})

test('the command never shows a user and password held in an address', () => {
  expect(shownAddress('http://u:p@h:3000')).toBe('http://***@h:3000')
  expect(shownAddress('https://me@grafana.example.com/sub')).toBe('https://***@grafana.example.com/sub')
  expect(shownAddress('http://u:p@q@h/v1/logs')).toBe('http://***@h/v1/logs')
  expect(shownAddress(GRAFANA)).toBe(GRAFANA)
  const said = grafanaSays({ endpoint: endpointOf('https://u:secret@localhost:4318'), reports: false, grafana: grafanaOf('http://admin:hunter2@h:3000/'), sent: { ok: true, at: 5 }, sessionId: SESSION })
  expect(said).toBe(`sending to https://***@localhost:4318/v1/logs ✓\nthis session: http://***@h:3000/d/skyggn-session?var-session=${SESSION}`)
  expect(said).not.toContain('secret')
  expect(said).not.toContain('hunter2')
  // A name or password written percent-encoded counts, and is shown as *** too.
  expect(shownAddress(grafanaOf('https://admin:ab%2Fc%5Cd%40e@grafana.example.com'))).toBe('https://***@grafana.example.com')
  expect(shownAddress(endpointOf('https://user:ab%2Fc%5Cd%40e@localhost'))).toBe('https://***@localhost/v1/logs')
})

// A password that holds a '/', a '\\', or a '\\' beside an '@': a reader and a URL parser read such an address apart, so
// neither address counts with one, and the command shows neither the address nor its password.
const UNREAD = [['a slash', 'admin:Zm9v/YmFy'], ['a backslash', 'admin:se\\cret'], ['a backslash and an @', 'admin\\:se@cret']] as const
for (const [name, user] of UNREAD) {
  test(`an address whose password holds ${name} does not count, for either option, and is never shown`, () => {
    const grafana = `https://${user}@grafana.example.com`
    const endpoint = `https://${user}@localhost`
    expect(grafanaOf(grafana)).toBe('')
    expect(addressOf(endpoint)).toBe('')
    expect(endpointOf(endpoint)).toBe('')
    expect(grafanaSays({ endpoint: endpointOf(endpoint), given: givenAs(endpoint), reports: false, grafana: grafanaOf(grafana), sent: { ok: true, at: 5 }, sessionId: SESSION })).toBe(NOT_SENDING_APART)
    expect(grafanaSays({ endpoint: LOGS, reports: false, grafana: grafanaOf(grafana), grafanaGiven: givenAs(grafana), sent: { ok: true, at: 5 }, sessionId: SESSION })).toBe(`sending to ${LOGS} ✓\n${GRAFANA_APART}`)
  })
}

test('an option is given when it holds anything but blanks', () => {
  for (const off of ['', '  ', undefined, null]) expect(isGiven(off), String(off)).toBe(false)
  for (const on of ['ftp://h', '127.0.0.1:4318', 'x', 7, true]) expect(isGiven(on), String(on)).toBe(true)
})

test('/skyggn-grafana with a user and password in both addresses shows neither', { options: { otlpEndpoint: 'http://u:secret@127.0.0.1:4318', grafanaUrl: 'http://admin:hunter2@127.0.0.1:3000' }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  await busySession($, clock)
  await tick(clock, 10)
  const said = await say($)
  expect(said).toContain('sending to http://***@127.0.0.1:4318/v1/logs')
  expect(said).toContain('this session: http://***@127.0.0.1:3000/d/skyggn-session')
  expect(said).not.toMatch(/secret|hunter2/)
})

for (const [name, user] of UNREAD) {
  test(`/skyggn-grafana with ${name} in the password of otlpEndpoint sends nothing and shows no password`, { options: { otlpEndpoint: `https://${user}@localhost`, grafanaUrl: GRAFANA }, timeoutMs: 30_000 }, async ($, on) => {
    const { clock, world } = engine(on)
    await busySession($, clock)
    await tick(clock, 10)
    expect(await say($)).toBe(NOT_SENDING_APART)
    expect(world.posts).toEqual([])
  })
  test(`/skyggn-grafana with ${name} in the password of grafanaUrl gives no link, says why, and shows no password`, { options: { otlpEndpoint: 'http://127.0.0.1:4318', grafanaUrl: `https://${user}@grafana.example.com` }, timeoutMs: 30_000 }, async ($, on) => {
    const { clock } = engine(on)
    await busySession($, clock)
    await tick(clock, 10)
    const said = await say($)
    expect(said).toContain('sending to http://127.0.0.1:4318/v1/logs')
    expect(said.split('\n').at(-1)).toBe(GRAFANA_APART)
    expect(said).not.toMatch(/Zm9v|YmFy|cret|grafana\.example/)
  })
}

// What /skyggn-grafana answers with no address: the pure line, then where to set one.
const EMPTY = 'not sending: otlpEndpoint is empty. Set it in /config, or run node scripts/grafana.mjs start from a clone of skyggn, then /reload-plugins here.'
for (const [name, options, says] of [['no option', {}, EMPTY], ['an empty option', { otlpEndpoint: '' }, EMPTY], ['an option of blanks', { otlpEndpoint: '   ' }, EMPTY], ['an address that is not http', { otlpEndpoint: 'ftp://127.0.0.1:4318' }, NOT_HERE], ['an address with no scheme', { otlpEndpoint: '127.0.0.1:4318' }, NOT_HERE], ['an https address on another machine', { otlpEndpoint: 'https://otel.example.com' }, NOT_HERE], ['an http address on another machine', { otlpEndpoint: 'http://otel.example.com:4318' }, NOT_HERE], ['Grafana\'s address but no OTLP address', { grafanaUrl: GRAFANA, otlpReports: true }, EMPTY]] as const) {
  test(`/skyggn-grafana with ${name} says it is not sending, and asks no session id`, { options, timeoutMs: 30_000 }, async ($, on) => {
    const { clock, world } = engine(on)
    await busySession($, clock)
    expect(await say($)).toBe(says)
    await tick(clock, 10)
    expect(await say($)).toBe(says)
    expect(world.asked).toBe(0)
    expect(world.posts).toEqual([])
    // An address that does not count is said once, and kept as a last answer that was not good; none at all is neither.
    expect(world.writes.filter(key => !OLD_KEYS.has(key))).toEqual(says === NOT_HERE ? ['exported'] : [])
    expect(world.toasts).toEqual(says === NOT_HERE ? [STOPPED] : [])
  })
}

test('/skyggn-grafana before any answer says so, and fetches nothing itself', ON, async ($, on) => {
  const { world } = engine(on)
  await start($)
  await spawn($, 'a1')
  expect(await say($)).toBe(`sending to ${LOGS}, no answer yet\n${NO_LINK}`)
  // Something waits to go, and the command sends none of it, nor asks the id with no link to give.
  expect(world.posts).toEqual([])
  expect(world.asked).toBe(0)
})

test('/skyggn-grafana says how the last send went, and with Grafana\'s address the link to this session', { options: { otlpEndpoint: ADDR, grafanaUrl: `${GRAFANA}/` }, timeoutMs: 30_000 }, async ($, on) => {
  let answer: Answer = 'ok'
  const { clock, world } = engine(on, { answer: () => answer })
  await start($)
  await tick(clock)
  expect(world.posts).toHaveLength(1)
  const asked = world.asked
  expect(await say($)).toBe(`sending to ${LOGS} ✓\n${LINK}`)
  expect(world.posts).toHaveLength(1)
  expect(world.asked).toBe(asked + 1)
  answer = 'fail'
  await spawn($, 'a1')
  await tick(clock)
  expect(world.posts).toHaveLength(2)
  expect(await say($)).toBe(`sending to ${LOGS} ✕  the last send failed, 1 waiting\n${LINK}`)
  answer = 'reject'
  await tick(clock, 10)
  expect(await say($)).toBe(`sending to ${LOGS} ✕  the last send failed, 1 waiting\n${LINK}`)
  answer = 'ok'
  await tick(clock, 20)
  expect(await say($)).toBe(`sending to ${LOGS} ✓\n${LINK}`)
})

test('/skyggn-grafana says reports on only when they are', { options: { otlpEndpoint: ADDR, otlpReports: true, grafanaUrl: GRAFANA } }, async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await tick(clock)
  expect(await say($)).toBe(`sending to ${LOGS} ✓\nreports on\n${LINK}`)
})

for (const grafanaUrl of ['127.0.0.1:3000', 'http://h:3000/?orgId=1', 'ftp://h']) {
  test(`/skyggn-grafana with grafanaUrl ${grafanaUrl} gives no link, says it does not count, and asks no id for one`, { options: { otlpEndpoint: ADDR, grafanaUrl } }, async ($, on) => {
    const { world } = engine(on)
    await start($)
    expect(await say($)).toBe(`sending to ${LOGS}, no answer yet\ngrafanaUrl does not count, so there is no link to this session`)
    expect(world.asked).toBe(0)
  })
}

test('/skyggn-grafana links the id the session has now: after a /clear, the new one', { options: { otlpEndpoint: ADDR, grafanaUrl: GRAFANA } }, async ($, on) => {
  let id = 'first-id'
  const { clock, world } = engine(on, { sessionId: () => id })
  await start($)
  await tick(clock)
  id = 'second-id'
  const sent = world.posts.length
  expect(await say($)).toBe(`sending to ${LOGS} ✓\nthis session: ${GRAFANA}/d/skyggn-session?var-session=second-id`)
  expect(world.posts).toHaveLength(sent)
})

test('/skyggn-grafana with an id that cannot be asked links the last one sent under, or the dashboard alone', { options: { otlpEndpoint: ADDR, grafanaUrl: GRAFANA } }, async ($, on) => {
  let isFailing = true
  const { clock } = engine(on, {
    sessionId: () => {
      if (isFailing) throw new Error('not yet')
      return SESSION
    },
  })
  await start($)
  expect(await say($)).toBe(`sending to ${LOGS}, no answer yet\nthis session: ${GRAFANA}/d/skyggn-session`)
  isFailing = false
  await tick(clock)
  isFailing = true
  expect(await say($)).toBe(`sending to ${LOGS} ✓\n${LINK}`)
})

test('/skyggn-grafana draws nothing, writes nothing, and leaves the pane and the band as they were', { options: { otlpEndpoint: ADDR, grafanaUrl: GRAFANA }, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await busySession($, clock)
  const pane = await $.ui.mount(paneAt(80))
  const band = await $.ui.mount(bandAt())
  await tick(clock, 2)
  const trees = async () => JSON.stringify([await pane.drawn(), await band.drawn()])
  const before = { trees: await trees(), writes: world.writes.length, invalidations: world.invalidations, opens: world.opens, posts: world.posts.length, toasts: world.toasts.length }
  expect(await say($)).toBe(`sending to ${LOGS} ✓\n${LINK}`)
  expect({ trees: await trees(), writes: world.writes.length, invalidations: world.invalidations, opens: world.opens, posts: world.posts.length, toasts: world.toasts.length }).toEqual(before)
  await pane.unmount()
  await band.unmount()
})

for (const isSending of [true, false]) {
  const options: Record<string, string> = isSending ? { otlpEndpoint: ADDR, grafanaUrl: GRAFANA } : {}
  test(`/skyggn-grafana under a demo says the real state, ${isSending ? 'sending' : 'not sending'}`, { options, timeoutMs: 30_000 }, async ($, on) => {
    const { clock } = engine(on)
    await start($)
    await spawn($, 'real-one')
    await tick(clock)
    const real = await say($)
    for (const scenario of ['failed', 'nested', 'mixed']) {
      await command($, 'skyggn-demo', scenario)
      await tick(clock, 2)
      expect(await say($), scenario).toBe(real)
    }
    await command($, 'skyggn-demo', 'off')
    expect(await say($)).toBe(real)
    expect(real).toBe(isSending ? `sending to ${LOGS} ✓\n${LINK}` : EMPTY)
  })
}


// ---------- the session's point ----------

// Beside its records, a session sends one point of a gauge at most once a minute, after a POST of
// its records was delivered: Grafana's picker lists every session with a point in its range.

const METRICS = `${ADDR}/v1/metrics`
// The point's attributes for a session, worked out apart from the mod.
const pointOf = (ms: number, project: string, id: string) => ({ 'session.id': id, 'session.pick': pickAt(ms, project, id), ...(project ? { project } : {}), 'session.started_at': ms })

test('a session\'s point is one gauge of value 1, named as its records name the session, under the service skyggn', () => {
  const pick = pickOf(NOW, 300, 'harbor', SESSION)
  expect(JSON.parse(pointBody(SESSION, { project: 'harbor', startedAt: NOW, pick }, { now: NOW + SECOND, version: VERSION }))).toEqual({
    resourceMetrics: [{
      resource: { attributes: [{ key: 'service.name', value: { stringValue: 'skyggn' } }, { key: 'service.version', value: { stringValue: VERSION } }] },
      scopeMetrics: [{
        scope: { name: 'skyggn', version: VERSION },
        metrics: [{
          name: 'skyggn.session.info',
          gauge: { dataPoints: [{
            timeUnixNano: `${NOW + SECOND}000000`,
            asInt: '1',
            attributes: [
              { key: 'session.id', value: { stringValue: SESSION } },
              { key: 'session.pick', value: { stringValue: pick } },
              { key: 'project', value: { stringValue: 'harbor' } },
              { key: 'session.started_at', value: { intValue: String(NOW) } },
            ],
          }] },
        }],
      }],
    }],
  })
  // With no project known, the attribute is left out, as on the records.
  const bare = JSON.parse(pointBody(SESSION, { project: '', startedAt: NOW, pick: pickOf(NOW, 300, '', SESSION) }, { now: NOW, version: VERSION }))
  expect(bare.resourceMetrics[0].scopeMetrics[0].metrics[0].gauge.dataPoints[0].attributes.map((a: { key: string }) => a.key)).toEqual(['session.id', 'session.pick', 'session.started_at'])
})

test('the point goes beside the records, to the same base\'s metrics path, once a minute at most', () => {
  expect(metricsOf(LOGS)).toBe(METRICS)
  expect(metricsOf(endpointOf('https://localhost:9443/base//'))).toBe('https://localhost:9443/base/v1/metrics')
  expect(metricsOf(endpointOf('http://127.0.0.1:4318/v1/logs'))).toBe(METRICS)
  expect(metricsOf('')).toBe('')
  expect(POINT_MS).toBe(MINUTE)
  expect(isPointDue(undefined, NOW)).toBe(true)
  expect(isPointDue(NOW, NOW + MINUTE - 1)).toBe(false)
  expect(isPointDue(NOW, NOW + MINUTE)).toBe(true)
})

test('a delivered POST of records sends the session\'s point, none within the next minute, one after it', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'a1')
  expect(world.points).toEqual([])
  await tick(clock)
  expect(world.points).toHaveLength(1)
  const [point] = world.points
  expect(point?.url).toBe(METRICS)
  expect(point?.init.method).toBe('POST')
  expect(point?.init.headers).toEqual({ 'content-type': 'application/json' })
  expect(point?.at).toBe(NOW + SECOND)
  expect(point?.time).toBe(`${NOW + SECOND}000000`)
  expect(point?.attrs).toEqual(pointOf(NOW, 'harbor', SESSION))
  // The agent at work sends its figures every 30 s; the point goes once a minute.
  for (let i = 0; i < 9; i++) {
    await step($, 'a1')
    await tick(clock, 10)
  }
  expect(world.posts.length).toBeGreaterThan(2)
  expect(world.points.map(p => p.at - NOW)).toEqual([SECOND, 61 * SECOND])
  expect(world.points[1]?.attrs).toEqual(pointOf(NOW, 'harbor', SESSION))
  // Its end goes within that minute, with no point; the minute's work sends one more when it is
  // up, and then the session, idle, sends nothing.
  const sent = world.posts.length
  await end($, 'a1', 'answer')
  await tick(clock, 200)
  expect(world.posts).toHaveLength(sent + 1)
  expect(world.points.map(p => p.at - NOW)).toEqual([SECOND, 61 * SECOND, 121 * SECOND])
})

test('no point goes while the records\' POST fails, and one goes with the first that is delivered', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let answer: Answer = 'fail'
  const { clock, world } = engine(on, { answer: () => answer })
  await start($)
  await spawn($, 'a1')
  await tick(clock, 120)
  expect(world.posts.length).toBeGreaterThan(2)
  expect(world.points).toEqual([])
  answer = 'reject'
  await tick(clock, 120)
  expect(world.points).toEqual([])
  answer = 'ok'
  await tick(clock, 61)
  expect(world.points).toHaveLength(1)
  expect(world.points[0]?.attrs).toEqual(pointOf(NOW, 'harbor', SESSION))
})

for (const pointAnswer of ['fail', 'reject', 'hang'] as const) {
  test(`a point that is answered ${pointAnswer} changes nothing: the foot, the toasts, what is delivered and the command go by the records`, { options: { otlpEndpoint: ADDR, grafanaUrl: 'http://127.0.0.1:3000' }, timeoutMs: 30_000 }, async ($, on) => {
    const { clock, world } = engine(on, { pointAnswer: () => pointAnswer })
    await start($)
    await spawn($, 'a1')
    const pane = await $.ui.mount(paneAt(80))
    await tick(clock)
    expect(world.points).toHaveLength(1)
    expect(world.exported).toEqual([{ ok: true, at: NOW + SECOND }])
    expect(laid(keyed(await pane.drawn(), 'foot'))).toBe(`[ what do these mean? ]  skyggn ${VERSION}  sending ✓  [ tour ]  demo: off ▾`)
    expect(world.told.at(-1)).toMatchObject({ 'agent:a1': {}, [sessionKey(SESSION)]: {} })
    // Not tried again, not with the next delivered POST either.
    await tick(clock, 30)
    await step($, 'a1')
    await tick(clock)
    expect(world.posts).toHaveLength(2)
    expect(world.points).toHaveLength(1)
    await tick(clock, 39)
    await end($, 'a1', 'answer')
    await tick(clock)
    expect(world.posts).toHaveLength(3)
    // The next went a minute on, as ever: the agent was at work.
    expect(world.points.map(p => p.at - NOW)).toEqual([SECOND, 61 * SECOND])
    expect(world.exported).toHaveLength(1)
    expect(world.toasts).toEqual([])
    expect(String((await command($, 'skyggn-grafana'))?.text)).toBe(`sending to ${LOGS} ✓\nthis session: http://127.0.0.1:3000/d/skyggn-session?var-session=${SESSION}`)
    await pane.unmount()
  })
}

test('across a /clear each id sends its own point, under its own pick, an earlier id\'s records delivered late too', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let id = 'first-id'
  let answer: Answer = 'fail'
  const { clock, world } = engine(on, { sessionId: () => id, answer: () => answer })
  await start($)
  await spawn($, 'before')
  await tick(clock)
  await end($, 'before', 'answer')
  await tick(clock, 10)
  expect(world.points).toEqual([])
  id = 'second-id'
  answer = 'ok'
  await tick(clock, 70)
  await spawn($, 'after')
  await tick(clock, 2)
  // The earlier id was first asked at the load, the later one when its records first went.
  const second = world.points.find(p => p.attrs['session.id'] === 'second-id')
  expect([...new Set(world.points.map(p => p.attrs['session.id']))].sort()).toEqual(['first-id', 'second-id'])
  expect(world.points.filter(p => p.attrs['session.id'] === 'first-id')).toHaveLength(1)
  expect(world.points.find(p => p.attrs['session.id'] === 'first-id')?.attrs).toEqual(pointOf(NOW, 'harbor', 'first-id'))
  const started = Number(second?.attrs['session.started_at'])
  expect(started).toBeGreaterThan(NOW)
  expect(second?.attrs).toEqual(pointOf(started, 'harbor', 'second-id'))
})

test('a session named anew sends its next point under the new pick', { ...ON, timeoutMs: 30_000 }, async ($, on) => {
  let root: (() => unknown) | undefined
  const { clock, world } = engine(on, { root: () => (root ? root() : undefined) })
  // The session's own folder not known at first: the shell's names it.
  await start($, THREAD)
  await spawn($, 'a1')
  await tick(clock)
  expect(world.points.map(p => p.attrs['session.pick'])).toEqual([pickAt(NOW, 'thread', SESSION)])
  // A load that knows it: the session's record goes again, and the next point carries the new pick.
  root = () => ROOT
  await start($, THREAD)
  await tick(clock, 70)
  expect(newest(world, 'session')?.attrs['session.pick']).toBe(pickAt(NOW, 'harbor', SESSION))
  await step($, 'a1')
  await tick(clock, 2)
  expect(world.points.map(p => p.attrs['session.pick'])).toEqual([pickAt(NOW, 'thread', SESSION), pickAt(NOW, 'harbor', SESSION)])
  expect(world.points[1]?.attrs).toEqual(pointOf(NOW, 'harbor', SESSION))
})

// ---------- a session at work with nothing to send ----------

// A minute of the main thread at work, no agent anywhere: a prompt, a step, two tool calls, the
// turn's end; then the clock runs on to the minute's end.
async function mainMinute($: any, clock: any, n: number) {
  await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } })
  for await (const _ of $.turn.step({ turnId: `main-${n}`, index: 0, model: 'claude-opus-5-5', messageCount: 3 })) void _
  await $.tool.call({ tool: 'Read', file_path: '/x', tool_use_id: `read-${n}` })
  await $.tool.call({ tool: 'Grep', pattern: 'y', tool_use_id: `grep-${n}` })
  await $.turn.complete({ turnId: `main-${n}`, answer: 'ok', durationMs: 1, isAborted: false, reason: 'answer' })
  await turnEnds($, [])
  await tick(clock, 60)
}

const minutes = (from: number, count: number) => Array.from({ length: count }, (_, i) => (from + i * 60) * SECOND)

test('a session at work in its main thread alone sends its point each minute, the id asked once for each, and none once idle', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await tick(clock)
  // The session's own record, and its point beside it.
  expect(world.posts).toHaveLength(1)
  expect(world.asked).toBe(1)
  for (let n = 0; n < 10; n++) await mainMinute($, clock, n)
  // Ten minutes of work: no record to send, a point each minute, each asking the id once. Before
  // this, the same ten minutes made 2 requests (the record and one point) and asked the id once.
  expect(world.posts).toHaveLength(1)
  expect(world.points.map(p => p.at - NOW)).toEqual(minutes(1, 11))
  for (const p of world.points) expect(p.attrs).toEqual(pointOf(NOW, 'harbor', SESSION))
  expect(world.asked).toBe(11)
  expect(world.posts.length + world.points.length).toBe(12)
  // The last minute's work sent its point when the minute was up; idle from there, nothing.
  await tick(clock, 600)
  expect(world.points).toHaveLength(11)
  expect(world.asked).toBe(11)
})

test('a session open and idle sends one point at its start and none after, and asks its id no more', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await tick(clock, 600)
  expect(world.posts).toHaveLength(1)
  expect(world.points.map(p => p.at - NOW)).toEqual([SECOND])
  expect(world.asked).toBe(1)
})

test('an agent at work beside the main thread still sends about one point a minute, not two', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await spawn($, 'a1')
  for (let n = 0; n < 10; n++) {
    await $.tool.call({ tool: 'Read', file_path: '/x', tool_use_id: `read-${n}` })
    for (let s = 0; s < 6; s++) {
      await step($, 'a1')
      await tick(clock, 10)
    }
  }
  // Its records go every 30 s; the points, one a minute, whichever way each went.
  expect(world.posts.length).toBeGreaterThan(15)
  expect(world.points.map(p => p.at - NOW)).toEqual(minutes(1, 10))
})

test('a background task alive sends the point each minute with no hook at all, and its end the last', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'sleep 900', description: 'long build', run_in_background: true })
  await tick(clock, 300)
  const posts = world.posts.length
  expect(world.points.map(p => p.at - NOW)).toEqual(minutes(1, 5))
  // Its end is the turn's end: one record, and the minute's point; then nothing.
  await turnEnds($, [])
  await tick(clock, 600)
  expect(world.posts).toHaveLength(posts + 1)
  expect(world.points.map(p => p.at - NOW)).toEqual(minutes(1, 6))
})

test('while records fail to go no point goes, however the session works; once they go, the points do', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  let answer: Answer = 'ok'
  const { clock, world } = engine(on, { answer: () => answer })
  await start($)
  await tick(clock)
  expect(world.points).toHaveLength(1)
  // The stack goes down as an agent starts: its records wait, and the main thread works on.
  answer = 'fail'
  await spawn($, 'a1')
  for (let n = 0; n < 5; n++) await mainMinute($, clock, n)
  expect(world.posts.length).toBeGreaterThan(3)
  expect(world.points).toHaveLength(1)
  answer = 'reject'
  for (let n = 5; n < 8; n++) await mainMinute($, clock, n)
  expect(world.points).toHaveLength(1)
  // Back: what waited goes, with its point, and the work's points follow a minute apart.
  answer = 'ok'
  await mainMinute($, clock, 8)
  await mainMinute($, clock, 9)
  const after = world.points.slice(1).map(p => p.at)
  expect(after.length).toBeGreaterThanOrEqual(1)
  for (let i = 1; i < after.length; i++) expect(after[i]! - after[i - 1]!).toBeGreaterThanOrEqual(MINUTE)
})

test('a /clear between two points: the next is the new id\'s, its own record gone before it', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  let id = SESSION
  const { clock, world } = engine(on, { sessionId: () => id })
  await start($)
  await tick(clock)
  await mainMinute($, clock, 0)
  expect(world.points.map(p => p.attrs['session.id'])).toEqual([SESSION, SESSION])
  id = 'after-clear'
  await mainMinute($, clock, 1)
  await mainMinute($, clock, 2)
  expect(world.points.map(p => p.attrs['session.id'])).toEqual([SESSION, SESSION, 'after-clear', 'after-clear'])
  // The new id was first heard when its first point asked it: its record and its points start there.
  const first = world.points[2]!
  expect(first.at).toBe(NOW + 121 * SECOND)
  expect(first.attrs).toEqual(pointOf(NOW + 121 * SECOND, 'harbor', 'after-clear'))
  expect(newest(world, 'session', 'session.id', 'after-clear')?.attrs['session.pick']).toBe(pickAt(NOW + 121 * SECOND, 'harbor', 'after-clear'))
  expect(world.posts).toHaveLength(2)
})

test('noting that the session is at work costs a hook nothing: no write, no id asked, no request', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await tick(clock)
  const writes = world.writes.length
  const asked = world.asked
  const sent = world.posts.length + world.points.length
  // Within one minute, every hook that hears the session at work, many times over.
  for (let n = 0; n < 20; n++) {
    await $.prompt.submit({ text: 'go on', wait: false, origin: { kind: 'composer' } })
    for await (const _ of $.turn.step({ turnId: `main-${n}`, index: 0, model: 'claude-opus-5-5', messageCount: 3 })) void _
    await $.tool.call({ tool: 'Read', file_path: '/x', tool_use_id: `read-${n}` })
    await $.turn.complete({ turnId: `main-${n}`, answer: 'ok', durationMs: 1, isAborted: false, reason: 'answer' })
    await $.classic.Stop({ stop_hook_active: false })
  }
  expect(world.writes.slice(writes)).toEqual([])
  expect(world.asked).toBe(asked)
  expect(world.posts.length + world.points.length).toBe(sent)
  // The poller, once the minute is up, sends the one point, and keeps the twenty turns in one write of its own.
  await tick(clock, 60)
  expect(world.asked).toBe(asked + 1)
  expect(world.writes.slice(writes)).toEqual(['gathered'])
  expect(world.points).toHaveLength(2)
})

test('an open thread with nothing going on writes nothing but how long it has been open, once a quarter of an hour', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  await start($)
  await tick(clock)
  const writes = world.writes.length
  await tick(clock, 60)
  expect(world.writes.slice(writes)).toEqual([])
  await tick(clock, 14 * 60 - 1)
  expect(world.writes.slice(writes)).toEqual([])
  await tick(clock)
  expect(world.writes.slice(writes)).toEqual(['gathered'])
})

test('a point whose id cannot be had asks no more than once a minute, and sends nothing', { ...ON, timeoutMs: 60_000 }, async ($, on) => {
  let id = SESSION
  const { clock, world } = engine(on, { sessionId: () => id })
  await start($)
  await tick(clock)
  expect(world.asked).toBe(1)
  id = ''
  for (let n = 0; n < 3; n++) await mainMinute($, clock, n)
  expect(world.asked).toBe(4)
  expect(world.points).toHaveLength(1)
  expect(world.posts).toHaveLength(1)
})
