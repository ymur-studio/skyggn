// /skyggn off: skyggn off in this thread alone, and the ways back on. While off the band draws nothing of
// its own above the prompt, an open pane draws one dim line and `turn on`, the sending's toasts say
// nothing, and everything that records keeps going. Off is kept with the thread's picks in the store,
// so a reload and a resume keep it, a /clear keeps it, a new thread starts on, and it is never a
// default. Every off and on waits for the start's read of the thread's picks, or for the wait's bound
// should the store not answer. A /clear while off keeps it off under the new id too, and a reset of the
// state (a /clear, a /branch, a resume in the same process) loses neither off nor a pick. Every absence here is
// claimed after the same test showed the thing present. The theme's part is in off-theme.test.tsx,
// the commands' words in commands.test.tsx.
import { expect, mock, test } from 'claude-code/testing'

import { cells, inForce, tidyChosen, tidyDefault } from '../mod/hooks/register'
import type { Given } from '../mod/hooks/register'
import { CASES, LOOK_FOLD, SCENARIOS, eyeChecks, stepById } from '../mod/hooks/scenarios'
import { askedIds, bandOn, command, drive, engine, keyed, laid, paneOn, resettable, spawnReal, stable, start, store, wrapped } from './harness'

const KEY = 'look-picks-1'
const DEFAULT = 'look-default-1'
const OFF_LINE = 'skyggn is off in this thread'
type Surface = 'terminal' | 'desktop' | 'mobile'
const SURFACES = ['terminal', 'desktop', 'mobile'] as const

const flat = (node: unknown) => JSON.stringify(node)
// A drawing with its press handles taken out, to compare two drawings of the same thing.
const same = (node: unknown) => flat(stable(node))
const bandAt = (surface: Surface, cols = 100) => ({ ...bandOn(surface === 'terminal' ? 'terminal' : 'desktop', cols), surface })
const paneAt = (surface: Surface) => ({ ...paneOn(surface === 'terminal' ? 'terminal' : 'desktop'), surface })

// What the harness alone draws above the prompt: its own `next(e)`, a bare Box of the test's plugin.
const ALONE = '{"type":"Box","part":{"plugin":"test"}}'
const nextAlone = async (_$: unknown, _surface: Surface) => ALONE

// A promise a test lets go of, and one that says the held call was reached.
function gate() {
  let release = () => {}
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  let reached = () => {}
  const atGate = new Promise<void>(resolve => {
    reached = resolve
  })
  return { held, release: () => release(), reached: () => reached(), atGate }
}

// A store in memory whose first read of the thread's picks waits for the test, and answers what the
// store held when it was asked.
function heldStore(on: any, held: Record<string, unknown>) {
  const g = gate()
  let isFirst = true
  on('store.get', async (_: any, e: any) => {
    const value = held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key]))
    if (e.key === KEY && isFirst) {
      isFirst = false
      g.reached()
      await g.held
    }
    return { value }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  return g
}

const USAGE = { value: { startedAt: 1000, context: { tokens: 10_000, window: 1_000_000, percent: 1 }, rateLimits: [], cost: { usd: 1 } } }

// ---------- the band draws nothing of its own ----------

for (const surface of SURFACES) {
  test(`off draws above the prompt only what the harness draws alone: with nothing at work, with a demo on, and with a real agent at work; on draws it again [${surface}]`, { timeoutMs: 30_000 }, async ($, on) => {
    engine(on)
    store(on)
    askedIds(on)
    await start($, surface === 'mobile' ? 'desktop' : surface)
    const band = await $.ui.mount(bandAt(surface))
    const alone = await nextAlone($, surface)
    // Nothing at work: the open button row stands, then goes.
    expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
    await command($, 'skyggn', 'off')
    expect(flat(await band.drawn())).toBe(alone)
    await command($, 'skyggn', 'on')
    expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
    // A demo on.
    await command($, 'skyggn-demo', 'mixed')
    expect(flat(await band.drawn())).toContain('DEMO')
    await command($, 'skyggn', 'off')
    expect(flat(await band.drawn())).toBe(alone)
    await command($, 'skyggn', 'on')
    expect(flat(await band.drawn())).toContain('DEMO')
    await command($, 'skyggn-demo', 'off')
    // A real agent at work.
    await spawnReal($, 'Read the logs')
    expect(flat(await band.drawn())).toContain('1 agent live')
    await command($, 'skyggn', 'off')
    expect(flat(await band.drawn())).toBe(alone)
    await command($, 'skyggn', 'on')
    expect(flat(await band.drawn())).toContain('1 agent live')
  })

  test(`with the open button off, off draws above the prompt only what the harness draws alone, a real agent at work [${surface}]`, { options: { openButton: false } }, async ($, on) => {
    engine(on)
    store(on)
    askedIds(on)
    await start($, surface === 'mobile' ? 'desktop' : surface)
    const band = await $.ui.mount(bandAt(surface))
    const alone = await nextAlone($, surface)
    await spawnReal($, 'Read the logs')
    expect(flat(await band.drawn())).toContain('1 agent live')
    await command($, 'skyggn', 'off')
    expect(flat(await band.drawn())).toBe(alone)
    await command($, 'skyggn', 'on')
    expect(flat(await band.drawn())).toContain('1 agent live')
  })
}

// ---------- where it is kept ----------

test('off is kept with this thread\'s entry, another thread\'s entry kept as stored; a resume of this thread starts off', async ($, on) => {
  engine(on)
  const other = ['U1', { off: true, palette: 'lit', later: { kept: 1 } }]
  const seen = store(on, { [KEY]: [other] })
  askedIds(on, 'T1')
  await start($, 'terminal')
  const band = await $.ui.mount(bandAt('terminal'))
  // Another thread's off is that thread's: this one starts on.
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  await command($, 'skyggn', 'off')
  expect(seen.held[KEY]).toEqual([other, ['T1', { off: true }]])
})

for (const [name, id, isOff] of [['a resume of the thread kept off starts off', 'T1', true], ['a new thread starts on, whatever another thread kept', 'T2', false]] as const) {
  test(name, async ($, on) => {
    engine(on)
    store(on, { [KEY]: [['T1', { off: true, palette: 'lit' }]] })
    askedIds(on, id)
    await start($, 'terminal')
    const band = await $.ui.mount(bandAt('terminal'))
    if (isOff) expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
    else expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  })
}

test('a reload keeps off: the session starts again in the same process and nothing is drawn above the prompt', async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  await start($, 'terminal')
  const band = await $.ui.mount(bandAt('terminal'))
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  await command($, 'skyggn', 'off')
  await start($, 'terminal')
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
})

// ---------- never a default ----------

const GIVEN: Given = { picture: false, panePicture: true, palette: 'grid', backdrop: 'off', labels: 'own', copies: 'auto', colors: 'own', layer: 'own', openButton: true }

test('off as the picks read it: kept only when exactly true; a default never holds it, and a default read with it draws as one without', () => {
  expect(tidyChosen({ off: true, palette: 'lit' })).toEqual({ off: true, palette: 'lit' })
  for (const odd of ['true', 1, 'yes', false, null, {}]) expect(tidyChosen({ off: odd, palette: 'lit' }), String(odd)).toEqual({ palette: 'lit' })
  expect(tidyDefault({ off: true, palette: 'lit', openButton: false })).toEqual({ palette: 'lit', openButton: false })
  expect(tidyDefault({ off: true })).toEqual({})
  expect(inForce({}, { off: true, palette: 'lit' }, GIVEN)).toEqual(inForce({}, { palette: 'lit' }, GIVEN))
})

test('a default read at a start with off in it: a new thread starts on, in the default\'s colors', async ($, on) => {
  engine(on)
  store(on, { [DEFAULT]: { off: true, palette: 'lit' } })
  askedIds(on, 'T2')
  await start($, 'terminal')
  const band = await $.ui.mount(bandAt('terminal'))
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  const pane = await $.ui.mount(paneAt('terminal'))
  await drive($, pane, { do: 'open', id: LOOK_FOLD })
  expect(flat(keyed(await pane.drawn(), 'look-colors'))).toContain('"value":"lit"')
})

// A press under way while /skyggn off lands: its first read of the thread's picks is held until the
// off has answered, so it reads them with off. The fold draws only while skyggn is on, so this is the
// one way a press of the fold meets off.
function holdFirstRead(on: any) {
  const g = gate()
  let isArmed = false
  on('state.get', { plugin: 'skyggn', key: 'chosen' }, async (_: any, e: any, next: any) => {
    if (isArmed) {
      isArmed = false
      g.reached()
      await g.held
    }
    return next(e)
  })
  return { ...g, arm: () => (isArmed = true) }
}

test('make default pressed alone while off lands: the stored default holds no off, and the thread stays off', async ($, on) => {
  engine(on)
  const seen = store(on)
  askedIds(on)
  const hold = holdFirstRead(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneAt('desktop'))
  await drive($, pane, { do: 'open', id: LOOK_FOLD })
  await drive($, pane, { do: 'palette', value: 'lit' })
  hold.arm()
  const pressing = pane.press({ key: 'look-default-make-press' })
  await hold.atGate
  await command($, 'skyggn', 'off')
  hold.release()
  await pressing
  // Presence first: the press wrote the default, with the row pressed.
  expect(seen.held[DEFAULT]).toMatchObject({ palette: 'lit' })
  expect(Object.hasOwn(seen.held[DEFAULT] as object, 'off')).toBe(false)
  expect(seen.held[KEY]).toEqual([['T1', { off: true, palette: 'lit' }]])
  expect(flat(await pane.drawn())).toContain(OFF_LINE)
})

test('forget default pressed alone while off lands: the stored default holds no off, and the thread\'s off is kept with its look', async ($, on) => {
  engine(on)
  const seen = store(on, { [DEFAULT]: { palette: 'lit', openButton: false } })
  askedIds(on)
  const hold = holdFirstRead(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneAt('desktop'))
  await drive($, pane, { do: 'open', id: LOOK_FOLD })
  hold.arm()
  const pressing = pane.press({ key: 'look-default-forget-press' })
  await hold.atGate
  await command($, 'skyggn', 'off')
  hold.release()
  await pressing
  expect(seen.held[DEFAULT]).toEqual({ openButton: false })
  const kept = (seen.held[KEY] as [string, Record<string, unknown>][]).find(([id]) => id === 'T1')?.[1]
  expect(kept).toMatchObject({ off: true, palette: 'lit' })
  expect(flat(await pane.drawn())).toContain(OFF_LINE)
})

// ---------- a store that refuses ----------

test('off with the store refusing at the start and at the press: it answers, and the thread is off for this session all the same', async ($, on) => {
  engine(on)
  on('store.get', () => {
    throw new Error('no store')
  })
  on('store.set', () => {
    throw new Error('no store')
  })
  askedIds(on)
  await start($, 'terminal')
  const band = await $.ui.mount(bandAt('terminal'))
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  const reply = await command($, 'skyggn', 'off')
  expect(String(reply.text).startsWith('off in this thread.')).toBe(true)
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
})

test('a start whose last registration is refused still lets /skyggn off answer: the wait is settled whatever the start threw', async ($, on) => {
  // The engine's fakes by hand: the harness's own answer every registration.
  mock.clock(on, { now: 10_000_000 })
  let isRefused = false
  on('command.register', (_: any, e: any) => {
    if (e.name !== 'skyggn-grafana') return { value: { command: e.name } }
    isRefused = true
    throw new Error('refused')
  })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  store(on)
  askedIds(on)
  // The engine reports the start's hook skipped, its error its own, and goes on.
  await start($, 'terminal')
  expect(isRefused).toBe(true)
  const reply = await command($, 'skyggn', 'off')
  expect(String(reply.text).startsWith('off in this thread.')).toBe(true)
})

// ---------- a store that never answers: the start's wait has a bound ----------

// The bound, PICKS_WAIT_MS in picks.ts.
const WAIT_MS = 3000

// A store whose read of the thread's picks never answers; its other reads and its writes answer.
function stuckStore(on: any) {
  on('store.get', async (_: any, e: any) => {
    if (e.key === KEY) await new Promise(() => {})
    return { value: undefined }
  })
  on('store.set', () => ({ value: undefined }))
}

test('a read of the picks that never answers holds /skyggn alone only until the wait\'s bound: then the pane opens, and the usage is asked', async ($, on) => {
  const { clock, world } = engine(on)
  let asked = 0
  on('session.usage', () => {
    asked++
    return USAGE
  })
  stuckStore(on)
  askedIds(on)
  void start($, 'terminal')
  await clock.settle()
  let answered = false
  void command($, 'skyggn', '').then(() => {
    answered = true
  })
  await clock.settle()
  expect([answered, world.opens.length, asked]).toEqual([false, 0, 0])
  await clock.advance(WAIT_MS)
  expect([answered, world.opens.length, asked]).toEqual([true, 1, 1])
})

// The help and a word /skyggn does not take read nothing kept: they answer with the clock standing still.
for (const word of ['help', 'later']) {
  test(`a read of the picks that never answers: /skyggn ${word} answers at once`, async ($, on) => {
    const { clock } = engine(on)
    on('session.usage', () => USAGE)
    stuckStore(on)
    askedIds(on)
    void start($, 'terminal')
    await clock.settle()
    let answered = ''
    void command($, 'skyggn', word).then((reply: { text?: unknown }) => {
      answered = String(reply.text)
    })
    await clock.settle()
    expect(answered).toContain(word === 'help' ? '/skyggn-clear' : 'later')
  })
}

for (const [name, word] of [['skyggn-demo', 'mixed'], ['skyggn-walkthrough', '']] as const) {
  test(`a read of the picks that never answers holds /${name} ${word || 'alone'} only until the wait's bound`, async ($, on) => {
    const { clock, world } = engine(on)
    on('session.usage', () => USAGE)
    stuckStore(on)
    askedIds(on)
    void start($, 'terminal')
    await clock.settle()
    let answered = false
    void command($, name, word).then(() => {
      answered = true
    })
    await clock.settle()
    expect(answered).toBe(false)
    await clock.advance(WAIT_MS)
    expect([answered, world.opens.length]).toEqual([true, 1])
  })
}

// Off typed once the bound let the commands go, before the read answered: the read, answering with the
// thread's older picks, loads nothing over the off.
test('a read of the picks that answers after the wait\'s bound loads nothing over an off typed meanwhile', async ($, on) => {
  const { clock } = engine(on)
  const held: Record<string, unknown> = { [KEY]: [['T1', { palette: 'lit' }]] }
  const read = heldStore(on, held)
  askedIds(on, 'T1')
  const started = start($, 'terminal')
  await read.atGate
  await clock.advance(WAIT_MS)
  await command($, 'skyggn', 'off')
  expect(held[KEY]).toEqual([['T1', { off: true }]])
  read.release()
  await started
  const band = await $.ui.mount(bandAt('terminal'))
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
  expect(held[KEY]).toEqual([['T1', { off: true }]])
})

// ---------- what records keeps going ----------

test('while off the hooks keep writing what happens: an agent spawned while off has its own row once on', async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneAt('desktop'))
  await command($, 'skyggn', 'off')
  await spawnReal($, 'Read the logs')
  expect(await pane.find({ key: 'ao-Read the logs' })).toBeUndefined()
  await command($, 'skyggn', 'on')
  expect(await pane.find({ key: 'ao-Read the logs' })).toBeDefined()
})

// The same session twice, with the same clock and the same events, on and then off: what reaches the
// stack is byte for byte the same. Each run fills its side; the third test compares them.
const ENDPOINT = { otlpEndpoint: 'http://127.0.0.1:23318' }
const posted: Record<string, string[]> = {}
for (const isOff of [false, true]) {
  test(`the records sent with skyggn ${isOff ? 'off' : 'on'} in this thread, the same events and clock`, { options: ENDPOINT, timeoutMs: 30_000 }, async ($, on) => {
    const { clock } = engine(on)
    store(on)
    askedIds(on)
    on('session.root', () => {
      throw new Error('no root')
    })
    const bodies: string[] = []
    on('http.fetch', (_: any, e: any) => {
      bodies.push(`${String(e.url)} ${String(e.init.body)}`)
      return { value: { status: 200, ok: true, headers: {}, text: '' } }
    })
    await start($, 'terminal')
    await command($, 'skyggn', isOff ? 'off' : 'on')
    await spawnReal($, 'Read the logs')
    for (let i = 0; i < 5; i++) await clock.advance(1000)
    expect(bodies.some(body => body.includes('/v1/logs'))).toBe(true)
    posted[isOff ? 'off' : 'on'] = bodies
  })
}

test('the records sent while off are byte for byte those sent while on', () => {
  expect(posted.on?.length ?? 0).toBeGreaterThan(0)
  expect(posted.off).toEqual(posted.on)
})

// ---------- the sending's toasts ----------

for (const isOff of [true, false]) {
  test(`a failed send ${isOff ? 'says nothing while off, and once on a send that works again toasts' : 'toasts while on'}`, { options: ENDPOINT, timeoutMs: 60_000 }, async ($, on) => {
    const { clock, world } = engine(on)
    store(on)
    askedIds(on)
    on('session.root', () => {
      throw new Error('no root')
    })
    let isUp = false
    on('http.fetch', () => ({ value: isUp ? { status: 200, ok: true, headers: {}, text: '' } : { status: 503, ok: false, headers: {}, text: 'down' } }))
    await start($, 'terminal')
    if (isOff) await command($, 'skyggn', 'off')
    await spawnReal($, 'Read the logs')
    for (let i = 0; i < 5; i++) await clock.advance(1000)
    // The send failed either way: /skyggn-grafana says so.
    expect(String((await command($, 'skyggn-grafana')).text)).toContain('the last send failed')
    if (!isOff) {
      expect(world.toasts).toEqual(['skyggn: sending fails'])
      return
    }
    expect(world.toasts).toEqual([])
    await command($, 'skyggn', 'on')
    isUp = true
    for (let i = 0; i < 60; i++) await clock.advance(1000)
    expect(world.toasts).toEqual(['skyggn: sending again'])
  })
}

// While an address that does not count, or a web proxy, stops the sending, a /clear goes on in the same thread: its reset
// takes what was kept of the toast, so the load at work keeps it again, for the next load to read, and says nothing more.
for (const [what, otlpEndpoint, env] of [['an address that does not count', 'https://otel.example.com:23318', {}], ['a web proxy', ENDPOINT.otlpEndpoint, { HTTP_PROXY: 'http://proxy.example.com:3128' }]] as const) for (const isOff of [false, true]) {
  test(`a /clear under ${what}, skyggn ${isOff ? 'off: nothing is said before it, after it or once on again' : 'on: it was said once before it, and is not said again'}`, { options: { otlpEndpoint }, timeoutMs: 60_000 }, async ($, on) => {
    const { clock, world } = engine(on, undefined, env)
    const state = resettable(on)
    store(on)
    let id = 'T1'
    on('session.id', () => ({ value: id }))
    const said = isOff ? [] : ['skyggn: not sending']
    await start($, 'terminal')
    if (isOff) await command($, 'skyggn', 'off')
    for (let i = 0; i < 3; i++) await clock.advance(1000)
    expect(world.toasts).toEqual(said)
    id = 'T2'
    state.reset()
    for (let i = 0; i < 30; i++) await clock.advance(1000)
    expect(world.toasts).toEqual(said)
    expect(state.valueOf('exported')).toMatchObject({ ok: false })
    await command($, 'skyggn', 'on')
    for (let i = 0; i < 30; i++) await clock.advance(1000)
    expect(world.toasts).toEqual(said)
  })
}

// ---------- the pane while off ----------

for (const surface of SURFACES) {
  test(`the pane while off: one dim line and a turn on button and nothing else, which brings everything back [${surface}]`, async ($, on) => {
    engine(on)
    store(on)
    askedIds(on)
    await start($, surface === 'mobile' ? 'desktop' : surface)
    await command($, 'skyggn-demo', 'mixed')
    const pane = await $.ui.mount(paneAt(surface))
    const band = await $.ui.mount(bandAt(surface))
    const before = same(await pane.drawn())
    expect(before).toContain('DEMO')
    if (surface !== 'terminal') expect(before).toContain('"type":"Svg"')
    await command($, 'skyggn', 'off')
    const off = (await pane.drawn()) as { type: string; props: Record<string, unknown>; children: { type: string; props: Record<string, unknown>; children?: unknown[] }[] }
    expect(off.type).toBe('Box')
    expect(off.props.key).toBe('skyggn-off')
    expect(off.children.map(el => el.type)).toEqual(['Text', 'Button'])
    expect(off.children[0]?.props.dimColor).toBe(true)
    expect(off.children[0]?.props.wrap).toBe('wrap')
    expect(off.children[0]?.children).toEqual([OFF_LINE])
    expect(off.children[1]?.props).toMatchObject({ key: 'skyggn-on', label: 'turn on' })
    await pane.press({ key: 'skyggn-on' })
    expect(same(await pane.drawn())).toBe(before)
    expect(flat(await band.drawn())).toContain('DEMO')
  })
}

// The pane while off laid out at the dock's 38 columns, at 30 and at 20, as the terminal lays a
// row that wraps: the button goes under the line, whole, and the line breaks only between its words. At 80
// the two stand on one line.
function byWords(text: string, width: number): string[] {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1]
    if (last !== undefined && cells(`${last} ${word}`) <= width) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

for (const [cols, lines] of [
  [80, ['skyggn is off in this thread  [ turn on ]']],
  [38, [OFF_LINE, '[ turn on ]']],
  [30, [OFF_LINE, '[ turn on ]']],
  [20, ['skyggn is off in', 'this thread', '[ turn on ]']],
] as const) {
  test(`the pane while off at ${cols} columns: the button whole, the line broken only between its words`, async ($, on) => {
    engine(on)
    store(on)
    askedIds(on)
    await start($, 'terminal')
    const seat = paneOn('terminal')
    const pane = await $.ui.mount({ ...seat, props: { ...seat.props, bodyColumns: cols } })
    await command($, 'skyggn', 'off')
    const row = keyed(await pane.drawn(), 'skyggn-off') as { props: Record<string, unknown> }
    expect(row.props.flexWrap).toBe('wrap')
    expect(laid(keyed(row, 'skyggn-on'))).toBe('[ turn on ]')
    const laidOut = wrapped(row, cols).flatMap(part => (cells(part) > cols ? byWords(part, cols) : [part]))
    expect(laidOut).toEqual([...lines])
    for (const line of laidOut) expect(cells(line) <= cols, line).toBe(true)
  })
}

// ---------- the fold's turn off here ----------

test('the fold\'s turn off here does what /skyggn off does: the thread\'s entry, the band and the pane', async ($, on) => {
  engine(on)
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  const pane = await $.ui.mount(paneAt('desktop'))
  const band = await $.ui.mount(bandAt('desktop'))
  await drive($, pane, { do: 'open', id: LOOK_FOLD })
  await drive($, pane, { do: 'turn-off' })
  // The thread's entry alone: no default is written.
  expect(seen.held).toEqual({ [KEY]: [['T1', { off: true }]] })
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'desktop'))
  expect(flat(await pane.drawn())).toContain(OFF_LINE)
  // Typed again, it is already off.
  expect((await command($, 'skyggn', 'off')).text).toBe('already off in this thread. /skyggn on brings it back.')
})

// Every demo, each a case of the menu or a fixture: the press hides it, and turn on shows it again.
for (const surface of ['desktop', 'terminal'] as const) {
  test(`the fold's turn off here hides every demo, and turn on brings each back [${surface}]`, { timeoutMs: 120_000 }, async ($, on) => {
    engine(on)
    store(on)
    askedIds(on)
    await start($, surface)
    const pane = await $.ui.mount(paneAt(surface))
    const band = await $.ui.mount(bandAt(surface))
    const alone = await nextAlone($, surface)
    expect(SCENARIOS.length).toBeGreaterThan(CASES.length)
    for (const s of SCENARIOS) {
      await command($, 'skyggn-demo', s.id)
      await drive($, pane, { do: 'open', id: LOOK_FOLD })
      const shown = same(await pane.drawn())
      expect(shown, s.id).toContain('DEMO')
      expect(shown, s.id).toContain('look-turn-off-press')
      await drive($, pane, { do: 'turn-off' })
      expect(flat(await band.drawn()), s.id).toBe(alone)
      expect(flat(await pane.drawn()), s.id).not.toContain('DEMO')
      await pane.press({ key: 'skyggn-on' })
      expect(flat(await band.drawn()), s.id).toContain('DEMO')
      expect(same(await pane.drawn()), s.id).toBe(shown)
      await drive($, pane, { do: 'open', id: LOOK_FOLD })
    }
  })
}

test('off while the tour runs hides it, and on shows the same stop again', async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  await start($, 'desktop')
  await command($, 'skyggn-walkthrough', '')
  const pane = await $.ui.mount(paneAt('desktop'))
  await pane.press({ key: 'tour-next' })
  const stop = same(keyed(await pane.drawn(), 'walk'))
  expect(stop).toContain('The hologram')
  await command($, 'skyggn', 'off')
  expect(keyed(await pane.drawn(), 'walk')).toBeUndefined()
  await pane.press({ key: 'skyggn-on' })
  expect(same(keyed(await pane.drawn(), 'walk'))).toBe(stop)
})

test('off while a walkthrough step stands hides it, and on shows the same step', async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  await start($, 'terminal')
  await command($, 'skyggn-walkthrough', 'all')
  const pane = await $.ui.mount(paneAt('terminal'))
  const card = same(keyed(await pane.drawn(), 'walk'))
  expect(card).toContain('Band: counts')
  await command($, 'skyggn', 'off')
  expect(keyed(await pane.drawn(), 'walk')).toBeUndefined()
  await command($, 'skyggn', 'on')
  expect(same(keyed(await pane.drawn(), 'walk'))).toBe(card)
})

// The eye check of off draws the fold on Desktop: its press is there, it hides the check, and turn on
// shows the check again where a verdict can be given.
test('at the eye check of off on Desktop, turn off here hides the check, and turn on brings it back with its verdicts', { timeoutMs: 60_000 }, async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  await start($, 'desktop')
  expect(stepById('eyes-off')?.lookFold).toBe(true)
  await command($, 'skyggn-walkthrough', 'eyes')
  const pane = await $.ui.mount(paneAt('desktop'))
  for (const step of eyeChecks('desktop')) {
    if (step.id === 'eyes-off') break
    await pane.press({ key: 'eyes-skip' })
  }
  const band = await $.ui.mount(bandAt('desktop'))
  expect(flat(await band.drawn())).toContain('DEMO')
  expect(keyed(await pane.drawn(), 'eyes-good')).toBeDefined()
  await drive($, pane, { do: 'open', id: LOOK_FOLD })
  await pane.press({ key: 'look-turn-off-press' })
  expect(keyed(await pane.drawn(), 'eyes-good')).toBeUndefined()
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'desktop'))
  await pane.press({ key: 'skyggn-on' })
  expect(keyed(await pane.drawn(), 'eyes-good')).toBeDefined()
  expect(flat(await band.drawn())).toContain('DEMO')
})

// ---------- the start's order ----------

test('a resume kept off draws no row above the prompt while the usage answer is held', async ($, on) => {
  const { clock } = engine(on)
  store(on, { [KEY]: [['T1', { off: true }]] })
  askedIds(on, 'T1')
  const usage = gate()
  on('session.usage', async () => {
    usage.reached()
    await usage.held
    return USAGE
  })
  const started = start($, 'terminal')
  await usage.atGate
  await clock.settle()
  const band = await $.ui.mount(bandAt('terminal'))
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
  usage.release()
  await started
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
})

test('off typed while the start\'s usage answer is held answers at once, and keeps the thread\'s picks beside off', async ($, on) => {
  engine(on)
  const seen = store(on, { [KEY]: [['T1', { palette: 'lit', band: false }]] })
  askedIds(on, 'T1')
  const usage = gate()
  on('session.usage', async () => {
    usage.reached()
    await usage.held
    return USAGE
  })
  const started = start($, 'terminal')
  await usage.atGate
  await command($, 'skyggn', 'off')
  expect(seen.held[KEY]).toEqual([['T1', { off: true, palette: 'lit', band: false }]])
  usage.release()
  await started
  await command($, 'skyggn', 'on')
  expect(seen.held[KEY]).toEqual([['T1', { palette: 'lit', band: false }]])
})

// ---------- off and on wait for the start's read of the picks ----------

test('off sent while the start\'s read of the picks is held keeps the thread\'s picks beside off, and on gives them back', async ($, on) => {
  const { clock } = engine(on)
  const held: Record<string, unknown> = { [KEY]: [['T1', { palette: 'lit', band: false }]] }
  const read = heldStore(on, held)
  askedIds(on, 'T1')
  const started = start($, 'terminal')
  await read.atGate
  const offing = command($, 'skyggn', 'off')
  await clock.settle()
  read.release()
  await offing
  await started
  expect(held[KEY]).toEqual([['T1', { off: true, palette: 'lit', band: false }]])
  await command($, 'skyggn', 'on')
  expect(held[KEY]).toEqual([['T1', { palette: 'lit', band: false }]])
})

for (const [word, picks] of [['on', { off: true, palette: 'lit' }], ['', { off: true }]] as const) {
  test(`/skyggn ${word || 'alone'} sent at a resume kept off, before the start's read answered, turns it on`, async ($, on) => {
    const { clock } = engine(on)
    const held: Record<string, unknown> = { [KEY]: [['T1', picks]] }
    const read = heldStore(on, held)
    askedIds(on, 'T1')
    const started = start($, 'terminal')
    await read.atGate
    const turning = command($, 'skyggn', word)
    await clock.settle()
    read.release()
    const reply = await turning
    await started
    expect(reply).toEqual({ text: 'on again in this thread.' })
    const { off: _, ...rest } = picks as Record<string, unknown>
    expect(held[KEY]).toEqual([['T1', rest]])
    const band = await $.ui.mount(bandAt('terminal'))
    expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  })
}

for (const name of ['skyggn-demo', 'skyggn-walkthrough']) {
  test(`/${name} sent at a resume kept off, before the start's read answered, turns it on and keeps the thread's picks`, async ($, on) => {
    const { clock } = engine(on)
    const held: Record<string, unknown> = { [KEY]: [['T1', { off: true, palette: 'lit' }]] }
    const read = heldStore(on, held)
    askedIds(on, 'T1')
    const started = start($, 'terminal')
    await read.atGate
    const loading = command($, name, '')
    await clock.settle()
    read.release()
    const reply = await loading
    await started
    expect(String(reply.text).slice(0, 17)).toBe('skyggn on again. ')
    expect(held[KEY]).toEqual([['T1', { palette: 'lit' }]])
  })
}

// turnSkyggn's own wait, reached with no command's: the fold's press and the pane's turn on.
test('the fold\'s turn off here pressed before the start\'s read of the picks answered keeps the thread\'s picks beside off', async ($, on) => {
  const { clock } = engine(on)
  const held: Record<string, unknown> = { [KEY]: [['T1', { palette: 'lit', band: false }]] }
  const read = heldStore(on, held)
  askedIds(on, 'T1')
  const started = start($, 'desktop')
  await read.atGate
  const pane = await $.ui.mount(paneAt('desktop'))
  await drive($, pane, { do: 'open', id: LOOK_FOLD })
  const pressing = drive($, pane, { do: 'turn-off' })
  await clock.settle()
  read.release()
  await pressing
  await started
  expect(held[KEY]).toEqual([['T1', { off: true, palette: 'lit', band: false }]])
  expect(flat(await pane.drawn())).toContain(OFF_LINE)
})

test('the pane\'s turn on pressed while a reload\'s start reads the picks turns skyggn on only once that read is done', async ($, on) => {
  const { clock } = engine(on)
  const held: Record<string, unknown> = {}
  const g = gate()
  let isArmed = false
  on('store.get', async (_: any, e: any) => {
    const value = held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key]))
    if (isArmed && e.key === DEFAULT) {
      isArmed = false
      g.reached()
      await g.held
    }
    return { value }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  askedIds(on, 'T1')
  await start($, 'terminal')
  await command($, 'skyggn', 'off')
  const pane = await $.ui.mount(paneAt('terminal'))
  const band = await $.ui.mount(bandAt('terminal'))
  expect(flat(await pane.drawn())).toContain(OFF_LINE)
  isArmed = true
  const restarted = start($, 'terminal')
  await g.atGate
  const pressing = pane.press({ key: 'skyggn-on' })
  await clock.settle()
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
  expect(held[KEY]).toEqual([['T1', { off: true }]])
  g.release()
  await pressing
  await restarted
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  expect(held[KEY]).toEqual([['T1', {}]])
})

// ---------- a /clear while off ----------

test('a /clear while off keeps it off: the id moves with no start, nothing is drawn, the next tick keeps off under the new id, and on writes the new id\'s entry', async ($, on) => {
  const { clock } = engine(on)
  const seen = store(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  const band = await $.ui.mount(bandAt('terminal'))
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  expect(String((await command($, 'skyggn', 'off')).text)).toBe('off in this thread. /skyggn on brings it back.')
  id = 'T2'
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
  await clock.advance(1000)
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
  expect(seen.held[KEY]).toEqual([['T1', { off: true }], ['T2', { off: true }]])
  await command($, 'skyggn', 'on')
  expect(seen.held[KEY]).toEqual([['T1', { off: true }], ['T2', {}]])
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
})

// A /clear while off, then the app closed and the conversation the /clear began resumed: its start finds
// the new id's entry. The second test starts on what the first left stored.
let afterClear: Record<string, unknown> = {}
test('off, then a /clear moves the id and nothing more is typed: the thread\'s entry is written under the new id too', async ($, on) => {
  const { clock } = engine(on)
  const seen = store(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await command($, 'skyggn', 'off')
  expect(seen.held[KEY]).toEqual([['T1', { off: true }]])
  id = 'T2'
  for (let i = 0; i < 3; i++) await clock.advance(1000)
  afterClear = JSON.parse(JSON.stringify(seen.held))
  // Written once: the id moved once.
  expect(afterClear[KEY]).toEqual([['T1', { off: true }], ['T2', { off: true }]])
  expect(seen.log.filter(line => line === `set ${KEY}`).length).toBe(2)
})

test('a resume of the conversation a /clear began while off stays off', async ($, on) => {
  expect(afterClear[KEY]).toBeDefined()
  engine(on)
  store(on, afterClear)
  askedIds(on, 'T2')
  await start($, 'terminal')
  const band = await $.ui.mount(bandAt('terminal'))
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
})

test('a resume kept off, then a /clear with nothing typed: the next tick keeps off under the new id', async ($, on) => {
  const { clock } = engine(on)
  const seen = store(on, { [KEY]: [['T1', { off: true, palette: 'lit' }]] })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  const band = await $.ui.mount(bandAt('terminal'))
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
  await clock.advance(1000)
  // The id has not moved: nothing is written.
  expect(seen.log.filter(line => line.startsWith('set ')).length).toBe(0)
  id = 'T2'
  await clock.advance(1000)
  expect(seen.held[KEY]).toEqual([['T1', { off: true, palette: 'lit' }], ['T2', { off: true, palette: 'lit' }]])
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
})

// A /clear that runs the start again: the id moved, the thread's picks are held, so off stays.
test('a /clear that runs the start again keeps off: nothing is drawn, and the next tick keeps off under the new id', async ($, on) => {
  const { clock } = engine(on)
  const seen = store(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  const band = await $.ui.mount(bandAt('terminal'))
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  await command($, 'skyggn', 'off')
  id = 'T2'
  await start($, 'terminal')
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
  await clock.advance(1000)
  expect(flat(await band.drawn())).toBe(await nextAlone($, 'terminal'))
  expect(seen.held[KEY]).toEqual([['T1', { off: true }], ['T2', { off: true }]])
})

// Only while off: a thread that is on writes nothing when the id moves.
test('while on, a move of the id writes nothing to the store, and the poller asks no id for it', async ($, on) => {
  const { clock } = engine(on)
  const seen = store(on, { [KEY]: [['U1', { palette: 'lit' }]] })
  let id = 'T1'
  let asks = 0
  on('session.id', () => {
    asks++
    return { value: id }
  })
  await start($, 'terminal')
  // Presence first: a press writes this thread's entry, asking the id.
  const pane = await $.ui.mount(paneAt('terminal'))
  await drive($, pane, { do: 'open', id: LOOK_FOLD })
  const before = asks
  await drive($, pane, { do: 'palette', value: 'lit' })
  expect(asks).toBe(before + 1)
  expect(seen.log.filter(line => line.startsWith('set ')).length).toBe(1)
  id = 'T2'
  for (let i = 0; i < 3; i++) await clock.advance(1000)
  expect(asks).toBe(before + 1)
  expect(seen.log.filter(line => line.startsWith('set ')).length).toBe(1)
})

// The keeping at a move is never awaited by the poller: a store that stops answering holds no sweep.
test('a store that stops answering once the thread is off holds no sweep: the poller still asks the list each second', async ($, on) => {
  const { clock, world } = engine(on)
  let isStuck = false
  const held: Record<string, unknown> = {}
  on('store.get', async (_: any, e: any) => {
    if (isStuck) await new Promise(() => {})
    return { value: held[e.key] }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = e.value
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await spawnReal($, 'Read the logs')
  await command($, 'skyggn', 'off')
  isStuck = true
  id = 'T2'
  const before = world.listed
  for (let i = 0; i < 3; i++) await clock.advance(1000)
  expect(world.listed - before).toBe(3)
})

// A /clear's follow whose store write is refused once: tried again at the next tick, so the entry reaches the new id.
test('the follow\'s write refused once at a move is tried again at the next tick', async ($, on) => {
  const { clock } = engine(on)
  const held: Record<string, unknown> = {}
  let refuse = false
  on('store.get', (_: any, e: any) => ({ value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }))
  on('store.set', (_: any, e: any) => {
    if (refuse) {
      refuse = false
      throw new Error('refused')
    }
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await command($, 'skyggn', 'off')
  id = 'T2'
  refuse = true
  await clock.advance(1000)
  expect(held[KEY]).toEqual([['T1', { off: true }]])
  for (let i = 0; i < 3; i++) await clock.advance(1000)
  expect(held[KEY]).toEqual([['T1', { off: true }], ['T2', { off: true }]])
})

// ---------- a reset of the state ----------

// A /clear and a /branch reset the state as the engine does (`resettable`): every value unwritten, no start,
// the poller's timer running on, and the session under a new id. The poller sees the reset at its next tick
// and loads the thread's picks again. Each test first shows the reset alone turning skyggn on and dropping
// the pick, as a real /clear did before the poller loaded them. The state is the test's, so a drawing is
// mounted again to be drawn again.

// A palette picked in the look fold: the fold opened, then the palette pressed in the pane drawn again.
async function pick($: any, value: string): Promise<void> {
  for (const act of [{ do: 'open', id: LOOK_FOLD }, { do: 'palette', value }] as const) {
    const pane = await $.ui.mount(paneAt('terminal'))
    await drive($, pane, act)
    await pane.unmount()
  }
}
for (const how of ['/clear', '/branch']) {
  test(`a reset of the state at a ${how} while off, after a pick: on and the pick gone until the next tick, then off and the pick back, written under the new id; on keeps the pick`, async ($, on) => {
    const { clock } = engine(on)
    const seen = store(on)
    const state = resettable(on)
    let id = 'T1'
    on('session.id', () => ({ value: id }))
    await start($, 'terminal')
    await pick($, 'lit')
    await command($, 'skyggn', 'off')
    expect(seen.held[KEY]).toEqual([['T1', { palette: 'lit', off: true }]])
    const loadedAt = state.valueOf('loadedAt')
    expect(loadedAt).toBeGreaterThan(0)
    id = 'T2'
    state.reset()
    expect(state.valueOf('chosen')).toBeUndefined()
    expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
    await clock.advance(1000)
    expect(flat(await (await $.ui.mount(bandAt('terminal'))).drawn())).toBe(await nextAlone($, 'terminal'))
    expect(state.valueOf('chosen')).toEqual({ palette: 'lit', off: true })
    expect(state.valueOf('loadedAt')).toBe(loadedAt)
    expect(seen.held[KEY]).toEqual([['T1', { palette: 'lit', off: true }], ['T2', { palette: 'lit', off: true }]])
    // Once loaded, the next ticks load nothing again.
    const sets = seen.log.filter(line => line.startsWith('set ')).length
    for (let i = 0; i < 3; i++) await clock.advance(1000)
    expect(seen.log.filter(line => line.startsWith('set ')).length).toBe(sets)
    expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
    expect(seen.held[KEY]).toEqual([['T1', { palette: 'lit', off: true }], ['T2', { palette: 'lit' }]])
  })
}

test('a reset of the state while on, after a pick: the pick is back at the next tick and written under the new id; with nothing picked, a reset writes nothing', async ($, on) => {
  const { clock } = engine(on)
  const seen = store(on)
  const state = resettable(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  // Nothing picked: a reset loads nothing and writes nothing.
  id = 'T2'
  state.reset()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(seen.log.filter(line => line.startsWith('set ')).length).toBe(0)
  expect(state.valueOf('chosen')).toEqual({})
  await pick($, 'ember')
  expect(seen.held[KEY]).toEqual([['T2', { palette: 'ember' }]])
  id = 'T3'
  state.reset()
  expect(state.valueOf('chosen')).toBeUndefined()
  await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'ember' })
  expect(seen.held[KEY]).toEqual([['T2', { palette: 'ember' }], ['T3', { palette: 'ember' }]])
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
})

test('a reset of the state at a resume of another conversation the store keeps loads that one\'s own: off there stays off, on there is on with its pick, and nothing is written', async ($, on) => {
  const { clock } = engine(on)
  const seen = store(on, { [KEY]: [['U1', { palette: 'warm' }], ['U2', { off: true, palette: 'mono' }]] })
  const state = resettable(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await command($, 'skyggn', 'off')
  const sets = seen.log.filter(line => line.startsWith('set ')).length
  // From this thread kept off to another conversation, which is on.
  id = 'U1'
  state.reset()
  await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'warm' })
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
  // From that one to a third, which is kept off.
  id = 'U2'
  state.reset()
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
  await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ off: true, palette: 'mono' })
  expect(flat(await (await $.ui.mount(bandAt('terminal'))).drawn())).toBe(await nextAlone($, 'terminal'))
  expect(seen.log.filter(line => line.startsWith('set ')).length).toBe(sets)
})

test('a press made after a reset and before the next tick stands over the thread\'s picks', async ($, on) => {
  const { clock } = engine(on)
  const seen = store(on)
  const state = resettable(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await pick($, 'lit')
  await command($, 'skyggn', 'off')
  id = 'T2'
  state.reset()
  await pick($, 'paper')
  // The press saw the reset first: the thread's picks are in the state at once, the press over them.
  expect(state.valueOf('chosen')).toEqual({ palette: 'paper', off: true })
  await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'paper', off: true })
  expect(seen.held[KEY]).toEqual([['T1', { palette: 'lit', off: true }], ['T2', { palette: 'paper', off: true }]])
})

test('a press made after a reset into a resumed conversation, before the next tick, stands over that conversation\'s own', async ($, on) => {
  const { clock } = engine(on)
  const seen = store(on, { [KEY]: [['R1', { palette: 'ember', off: true }]] })
  const state = resettable(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await pick($, 'lit')
  id = 'R1'
  state.reset()
  await pick($, 'paper')
  await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'paper', off: true })
  expect(seen.held[KEY]).toEqual([['T1', { palette: 'lit' }], ['R1', { palette: 'paper', off: true }]])
})

test('/skyggn on or off typed after a reset and before the poller\'s next tick loads the thread\'s picks first', async ($, on) => {
  engine(on)
  const seen = store(on)
  const state = resettable(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await pick($, 'lit')
  await command($, 'skyggn', 'off')
  id = 'T2'
  state.reset()
  // No tick has run: on finds the thread off, as it was kept.
  expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
  expect(seen.held[KEY]).toEqual([['T1', { palette: 'lit', off: true }], ['T2', { palette: 'lit' }]])
  id = 'T3'
  state.reset()
  expect((await command($, 'skyggn', 'off')).text).toBe('off in this thread. /skyggn on brings it back.')
  expect(state.valueOf('chosen')).toEqual({ palette: 'lit', off: true })
  expect(seen.held[KEY]).toEqual([['T1', { palette: 'lit', off: true }], ['T2', { palette: 'lit' }], ['T3', { palette: 'lit', off: true }]])
})

test('/skyggn on typed while a reset\'s read of the store is out waits for it, then turns on what it loaded', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  const g = gate()
  let isArmed = false
  on('store.get', async (_: any, e: any) => {
    const value = held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key]))
    if (e.key === KEY && isArmed) {
      isArmed = false
      g.reached()
      await g.held
    }
    return { value }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await command($, 'skyggn', 'off')
  id = 'T2'
  state.reset()
  isArmed = true
  const ticking = clock.advance(1000)
  await g.atGate
  const turning = command($, 'skyggn', 'on')
  await clock.settle()
  g.release()
  await ticking
  expect(await turning).toEqual({ text: 'on again in this thread.' })
  expect(held[KEY]).toEqual([['T1', { off: true }], ['T2', {}]])
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
})

test('a reset\'s read that the store refuses is tried again at the next tick; one that never answers holds no sweep', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock, world } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  let mode: 'answer' | 'refuse' | 'stuck' = 'answer'
  on('store.get', async (_: any, e: any) => {
    if (e.key === KEY && mode === 'refuse') {
      mode = 'answer'
      throw new Error('refused')
    }
    if (e.key === KEY && mode === 'stuck') await new Promise(() => {})
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await spawnReal($, 'Read the logs')
  await command($, 'skyggn', 'off')
  id = 'T2'
  state.reset()
  mode = 'refuse'
  await clock.advance(1000)
  // Refused, the thread's own picks are put into the state meanwhile, and nothing is written yet.
  expect(state.valueOf('chosen')).toEqual({ off: true })
  expect(held[KEY]).toEqual([['T1', { off: true }]])
  await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ off: true })
  expect(held[KEY]).toEqual([['T1', { off: true }], ['T2', { off: true }]])
  // A store that never answers at the next reset: the poller still asks the list each second.
  id = 'T3'
  state.reset()
  mode = 'stuck'
  await spawnReal($, 'Read the logs again')
  const before = world.listed
  for (let i = 0; i < 3; i++) await clock.advance(1000)
  expect(world.listed - before).toBe(3)
})

test('/skyggn on typed while the poller writes this load\'s time again after a reset waits for the thread\'s picks, then turns on', async ($, on) => {
  const { clock } = engine(on)
  store(on)
  // The state kept here, so the poller's write of loadedAt can land and its answer be held.
  const held = new Map<string, { value: unknown; version: number }>()
  const name = (e: any) => `${e.plugin}\u0000${e.key}\u0000${e.id ?? ''}`
  const g = gate()
  let isArmed = false
  on('state.get', (_: any, e: any) => ({ value: held.get(name(e)) ?? { value: undefined, version: 0 } }))
  on('state.set', async (_: any, e: any) => {
    const version = (held.get(name(e))?.version ?? 0) + 1
    held.set(name(e), { value: e.value, version })
    if (isArmed && e.key === 'loadedAt') {
      isArmed = false
      g.reached()
      await g.held
    }
    return { value: { isSet: true, version } }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await command($, 'skyggn', 'off')
  id = 'T2'
  held.clear()
  isArmed = true
  const ticking = clock.advance(1000)
  await g.atGate
  const turning = command($, 'skyggn', 'on')
  await clock.settle()
  g.release()
  await ticking
  expect(await turning).toEqual({ text: 'on again in this thread.' })
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
})

// Each way a turn off or on is reached, typed or pressed after a reset and before the poller's next tick: what
// it needs drawn is made ready first, and it gives the turn itself.
const TURNS: [string, ($: any) => Promise<() => Promise<unknown>>][] = [
  ['/skyggn', async $ => () => command($, 'skyggn', '')],
  ['/skyggn off', async $ => () => command($, 'skyggn', 'off')],
  ['/skyggn on', async $ => () => command($, 'skyggn', 'on')],
  ['/skyggn-demo', async $ => () => command($, 'skyggn-demo', 'mixed')],
  ['/skyggn-walkthrough', async $ => () => command($, 'skyggn-walkthrough', '')],
  ['the fold\'s turn off here', async $ => {
    // The state is the test's, so the pane is mounted again to be drawn with the fold open.
    const opening = await $.ui.mount(paneAt('desktop'))
    await drive($, opening, { do: 'open', id: LOOK_FOLD })
    await opening.unmount()
    const pane = await $.ui.mount(paneAt('desktop'))
    return () => drive($, pane, { do: 'turn-off' })
  }],
]
for (const [way, turn] of TURNS) {
  for (const how of ['never answers', 'throws'] as const) {
    test(`${way} after a reset, with a store whose read of the thread's picks ${how}, goes on with what the thread holds${how === 'throws' ? ' within a second' : ' once the start\'s bound has passed'}`, { timeoutMs: 30_000 }, async ($, on) => {
      const { clock } = engine(on)
      const state = resettable(on)
      let isArmed = false
      on('store.get', async (_: any, e: any) => {
        if (e.key === KEY && isArmed) {
          if (how === 'throws') throw new Error('refused')
          await new Promise(() => {})
        }
        return { value: undefined }
      })
      on('store.set', () => ({ value: undefined }))
      let id = 'T1'
      on('session.id', () => ({ value: id }))
      await start($, 'desktop')
      id = 'T2'
      state.reset()
      const turning = await turn($)
      isArmed = true
      let isAnswered = false
      void turning().then(() => {
        isAnswered = true
      })
      await clock.settle()
      if (how === 'never answers') {
        for (let i = 0; i < 2; i++) await clock.advance(1000)
        expect(isAnswered).toBe(false)
        await clock.advance(1000)
      }
      await clock.advance(1000)
      expect(isAnswered).toBe(true)
    })
  }
}

test('a reset\'s read of the thread\'s picks that answers after /skyggn went on without it leaves skyggn on, as the person turned it', async ($, on) => {
  const { clock, world } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  const g = gate()
  let isArmed = false
  on('store.get', async (_: any, e: any) => {
    if (e.key === KEY && isArmed) {
      isArmed = false
      g.reached()
      await g.held
    }
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await command($, 'skyggn', 'off')
  expect(held[KEY]).toEqual([['T1', { off: true }]])
  id = 'T2'
  state.reset()
  isArmed = true
  const opens = world.opens.length
  const turning = command($, 'skyggn', '')
  await g.atGate
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  await turning
  expect(world.opens.length).toBe(opens + 1)
  g.release()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({})
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
})

test('a reset\'s read of the thread\'s picks that answers after /skyggn off went on without it leaves skyggn off, with the pick kept', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  const g = gate()
  let isArmed = false
  on('store.get', async (_: any, e: any) => {
    if (e.key === KEY && isArmed) {
      isArmed = false
      g.reached()
      await g.held
    }
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await pick($, 'lit')
  expect(held[KEY]).toEqual([['T1', { palette: 'lit' }]])
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
  id = 'T2'
  state.reset()
  isArmed = true
  const turning = command($, 'skyggn', 'off')
  await g.atGate
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  expect((await turning).text).toBe('off in this thread. /skyggn on brings it back.')
  g.release()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'lit', off: true })
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeUndefined()
  expect(held[KEY]).toEqual([['T1', { palette: 'lit' }], ['T2', { palette: 'lit', off: true }]])
})

test('a store that refuses every call keeps off and the pick through a reset for this session, and a later answer still loads a resumed conversation\'s own', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = { [KEY]: [['R1', { palette: 'ember' }]] }
  let isRefused = true
  on('store.get', (_: any, e: any) => {
    if (isRefused) throw new Error('refused')
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    if (isRefused) throw new Error('refused')
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await pick($, 'lit')
  expect(String((await command($, 'skyggn', 'off')).text).startsWith('off in this thread.')).toBe(true)
  expect(state.valueOf('chosen')).toEqual({ palette: 'lit', off: true })
  id = 'T2'
  state.reset()
  for (let i = 0; i < 3; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'lit', off: true })
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeUndefined()
  // Turned on while the store still refuses: on holds, and a later tick puts no off back.
  expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'lit' })
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
  // A second reset, still refused, keeps what the thread held.
  state.reset()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'lit' })
  // The id was a resume of a conversation the store keeps: once the store answers, that one's own is loaded.
  id = 'R1'
  isRefused = false
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'ember' })
  expect(held[KEY]).toEqual([['R1', { palette: 'ember' }]])
})

test('/skyggn on typed after a reset, while a keeping at a move asks for the id, waits for it, asks again and turns on', async ($, on) => {
  const { clock } = engine(on)
  const seen = store(on)
  const state = resettable(on)
  let id = 'T1'
  const g = gate()
  let isArmed = false
  on('session.id', async () => {
    if (isArmed) {
      isArmed = false
      g.reached()
      await g.held
    }
    return { value: id }
  })
  await start($, 'terminal')
  await command($, 'skyggn', 'off')
  isArmed = true
  const ticking = clock.advance(1000)
  await g.atGate
  // The reset lands while the off thread's follow asks for the id.
  id = 'T2'
  state.reset()
  const turning = command($, 'skyggn', 'on')
  await clock.settle()
  g.release()
  await ticking
  expect(await turning).toEqual({ text: 'on again in this thread.' })
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({})
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
  expect(seen.held[KEY]).toEqual([['T1', { off: true }], ['T2', {}]])
})

// ---------- a reset's read that never answers ----------

// The store's read of the thread's picks, or the ask of the session's id, that never answers once the reset lands.
function stuckAfter(on: any, what: 'read of the picks' | 'ask of the id', held: Record<string, unknown>) {
  const s = { isStuck: false }
  on('store.get', async (_: any, e: any) => {
    if (what === 'read of the picks' && e.key === KEY && s.isStuck) await new Promise(() => {})
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', async () => {
    if (what === 'ask of the id' && s.isStuck) await new Promise(() => {})
    return { value: id }
  })
  return { s, moveTo: (next: string) => { id = next } }
}

for (const what of ['read of the picks', 'ask of the id'] as const) {
  test(`a reset whose ${what} never answers keeps off: the thread's picks are in the state at once, the band stays down, and a second reset keeps them too`, async ($, on) => {
    const { clock } = engine(on)
    const state = resettable(on)
    const held: Record<string, unknown> = {}
    const { s, moveTo } = stuckAfter(on, what, held)
    await start($, 'terminal')
    await pick($, 'lit')
    await command($, 'skyggn', 'off')
    expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeUndefined()
    moveTo('T2')
    s.isStuck = true
    state.reset()
    // The reset alone turns skyggn on and drops the pick, as a real /clear did.
    expect(state.valueOf('chosen') ?? {}).toEqual({})
    await clock.advance(1000)
    expect(state.valueOf('chosen')).toEqual({ palette: 'lit', off: true })
    // Past the bound, and past many asks given up on.
    for (let i = 0; i < 20; i++) await clock.advance(1000)
    expect(state.valueOf('chosen')).toEqual({ palette: 'lit', off: true })
    expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeUndefined()
    // A second reset while the first is owed: the picks are lent again.
    state.reset()
    for (let i = 0; i < 2; i++) await clock.advance(1000)
    expect(state.valueOf('chosen')).toEqual({ palette: 'lit', off: true })
    // A turn waits each bound once, then answers from what the state holds.
    const turning = command($, 'skyggn', 'off')
    for (let i = 0; i < 8; i++) await clock.advance(1000)
    expect(await turning).toEqual({ text: 'already off in this thread. /skyggn on brings it back.' })
    expect(held[KEY]).toEqual([['T1', { palette: 'lit', off: true }]])
  })
}

for (const what of ['read of the picks', 'ask of the id'] as const) {
  test(`a reset whose ${what} never answers once is given up at the bound and asked again: what is pressed and turned after is written under the new id, and a turn waits no bound`, async ($, on) => {
    const { clock } = engine(on)
    const state = resettable(on)
    const held: Record<string, unknown> = {}
    const { s, moveTo } = stuckAfter(on, what, held)
    await start($, 'terminal')
    await pick($, 'lit')
    expect(held[KEY]).toEqual([['T1', { palette: 'lit' }]])
    moveTo('T2')
    s.isStuck = true
    state.reset()
    await clock.advance(1000)
    // Only the first ask hangs: every later call answers.
    s.isStuck = false
    for (let i = 0; i < 9; i++) await clock.advance(1000)
    expect(held[KEY]).toEqual([['T1', { palette: 'lit' }], ['T2', { palette: 'lit' }]])
    await pick($, 'paper')
    const turning = command($, 'skyggn', 'off')
    await clock.advance(1000)
    expect(await turning).toEqual({ text: 'off in this thread. /skyggn on brings it back.' })
    expect(state.valueOf('chosen')).toEqual({ palette: 'paper', off: true })
    expect(held[KEY]).toEqual([['T1', { palette: 'lit' }], ['T2', { palette: 'paper', off: true }]])
  })
}

test('/skyggn on typed after a reset, while a keeping at a move is held past the wait\'s bound, turns on and stays on, in the state and in the store', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  const g = gate()
  let isArmed = false
  on('store.get', async (_: any, e: any) => {
    if (e.key === KEY && isArmed) {
      isArmed = false
      g.reached()
      await g.held
    }
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await command($, 'skyggn', 'off')
  expect(held[KEY]).toEqual([['T1', { off: true }]])
  // The id moves; the next tick's follow writes the off under it, and its read of the list is held.
  id = 'T2'
  isArmed = true
  const ticking = clock.advance(1000)
  await g.atGate
  await ticking
  // The reset lands while that read is out; /skyggn on waits the bound, sees the thread's off and turns on.
  state.reset()
  const turning = command($, 'skyggn', 'on')
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  expect(await turning).toEqual({ text: 'on again in this thread.' })
  // The held read answers after: the follow writes the off it read before the reset, and the reset's load keeps on over it.
  g.release()
  for (let i = 0; i < 3; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({})
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
  expect(held[KEY]).toEqual([['T1', { off: true }], ['T2', {}]])
})

test('/skyggn on typed while a resumed conversation\'s read is held, that conversation kept off, leaves it on in the store too', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = { [KEY]: [['R1', { off: true }]] }
  const g = gate()
  let isArmed = false
  on('store.get', async (_: any, e: any) => {
    if (e.key === KEY && isArmed) {
      isArmed = false
      g.reached()
      await g.held
    }
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  id = 'R1'
  state.reset()
  isArmed = true
  const turning = command($, 'skyggn', 'on')
  await g.atGate
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  expect(await turning).toEqual({ text: 'already on in this thread.' })
  g.release()
  for (let i = 0; i < 3; i++) await clock.advance(1000)
  expect(state.valueOf('chosen') ?? {}).toEqual({})
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
  expect(held[KEY]).toEqual([['R1', {}]])
})

// ---------- a reset's read refused, then answered ----------

// A store that refuses every call while `isRefused` holds.
function refusing(on: any, held: Record<string, unknown>) {
  const s = { isRefused: true }
  on('store.get', (_: any, e: any) => {
    if (s.isRefused) throw new Error('refused')
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    if (s.isRefused) throw new Error('refused')
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  return s
}

test('off, a refused reset, on, then a second refused reset: once the store answers for a resumed conversation kept off, on stands', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const s = refusing(on, { [KEY]: [['R1', { off: true }]] })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await command($, 'skyggn', 'off')
  id = 'T2'
  state.reset()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ off: true })
  expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
  state.reset()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  id = 'R1'
  s.isRefused = false
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen') ?? {}).toEqual({})
})

test('off, a refused reset, on and off again: once the store answers for a resumed conversation that is on, off stands over its pick', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const s = refusing(on, { [KEY]: [['R1', { palette: 'ember' }]] })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await command($, 'skyggn', 'off')
  id = 'T2'
  state.reset()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  await command($, 'skyggn', 'on')
  await command($, 'skyggn', 'off')
  expect(state.valueOf('chosen')).toEqual({ off: true })
  id = 'R1'
  s.isRefused = false
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'ember', off: true })
})

test('a refused reset, then one answered: a later off and a /clear keep off, written under each id', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  const s = refusing(on, held)
  s.isRefused = false
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await pick($, 'lit')
  // Turns counted before the refused read.
  await command($, 'skyggn', 'off')
  await command($, 'skyggn', 'on')
  id = 'T2'
  s.isRefused = true
  state.reset()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'lit' })
  s.isRefused = false
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'lit' })
  await command($, 'skyggn', 'off')
  id = 'T3'
  state.reset()
  for (let i = 0; i < 3; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'lit', off: true })
  expect(held[KEY]).toEqual([['T1', { palette: 'lit' }], ['T2', { palette: 'lit', off: true }], ['T3', { palette: 'lit', off: true }]])
})

test('on typed while a reset\'s read is held, which the store then refuses, stays on', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  const g = gate()
  let isArmed = false
  let isRefused = false
  on('store.get', async (_: any, e: any) => {
    if (e.key === KEY && isArmed) {
      isArmed = false
      g.reached()
      await g.held
      throw new Error('refused')
    }
    if (isRefused) throw new Error('refused')
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    if (isRefused) throw new Error('refused')
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await command($, 'skyggn', 'off')
  id = 'T2'
  state.reset()
  isArmed = true
  isRefused = true
  const turning = command($, 'skyggn', 'on')
  await g.atGate
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  expect(await turning).toEqual({ text: 'on again in this thread.' })
  g.release()
  for (let i = 0; i < 3; i++) await clock.advance(1000)
  expect(state.valueOf('chosen') ?? {}).toEqual({})
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
})

// ---------- no ask of the store or of the id holds a keeping, the follow, a reset or a turn ----------

// A store in memory whose next calls of the thread's picks, as many as `hang` counts for each kind, never
// answer, the reads past the first `readsFirst` of them; every other call answers.
function hangingStore(on: any, held: Record<string, unknown>) {
  const hang = { get: 0, set: 0, readsFirst: 0 }
  on('store.get', async (_: any, e: any) => {
    if (e.key === KEY && hang.get > 0) {
      if (hang.readsFirst > 0) hang.readsFirst -= 1
      else {
        hang.get -= 1
        await new Promise(() => {})
      }
    }
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', async (_: any, e: any) => {
    if (e.key === KEY && hang.set > 0) {
      hang.set -= 1
      await new Promise(() => {})
    }
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  return hang
}

// A command's reply, and how many seconds of the clock went by before it answered (ten at most).
async function timed(clock: any, turning: Promise<any>): Promise<{ text: unknown; seconds: number }> {
  let reply: any
  let isDone = false
  void turning.then(r => {
    reply = r
    isDone = true
  })
  await clock.settle()
  let seconds = 0
  while (!isDone && seconds < 10) {
    await clock.advance(1000)
    seconds += 1
  }
  return { text: reply?.text, seconds }
}

test('off, then a follow of the moved id whose ask never answers once, then a /clear: the new id\'s entry is written, and a turn waits no bound', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  hangingStore(on, held)
  let id = 'T1'
  let idHangs = 0
  on('session.id', async () => {
    if (idHangs > 0) {
      idHangs -= 1
      await new Promise(() => {})
    }
    return { value: id }
  })
  await start($, 'terminal')
  await command($, 'skyggn', 'off')
  expect(held[KEY]).toEqual([['T1', { off: true }]])
  // The poller's follow asks the id while off, and that ask never answers.
  idHangs = 1
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(idHangs).toBe(0)
  id = 'T2'
  state.reset()
  for (let i = 0; i < 10; i++) await clock.advance(1000)
  expect(held[KEY]).toEqual([['T1', { off: true }], ['T2', { off: true }]])
  expect(await timed(clock, command($, 'skyggn', 'on'))).toEqual({ text: 'on again in this thread.', seconds: 0 })
  await pick($, 'paper')
  expect(state.valueOf('chosen')).toEqual({ palette: 'paper' })
  expect(held[KEY]).toEqual([['T1', { off: true }], ['T2', { palette: 'paper' }]])
})

test('a reset whose write never answers once, then a second reset: what is pressed and turned after is written under the newest id, and a turn waits no bound', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  const hang = hangingStore(on, held)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await pick($, 'lit')
  expect(held[KEY]).toEqual([['T1', { palette: 'lit' }]])
  id = 'T2'
  hang.set = 1
  state.reset()
  for (let i = 0; i < 10; i++) await clock.advance(1000)
  expect(hang.set).toBe(0)
  expect(held[KEY]).toEqual([['T1', { palette: 'lit' }]])
  id = 'T3'
  state.reset()
  for (let i = 0; i < 10; i++) await clock.advance(1000)
  expect(held[KEY]).toEqual([['T1', { palette: 'lit' }], ['T3', { palette: 'lit' }]])
  await pick($, 'paper')
  expect(await timed(clock, command($, 'skyggn', 'off'))).toEqual({ text: 'off in this thread. /skyggn on brings it back.', seconds: 0 })
  expect(state.valueOf('chosen')).toEqual({ palette: 'paper', off: true })
  expect(held[KEY]).toEqual([['T1', { palette: 'lit' }], ['T3', { palette: 'paper', off: true }]])
})

test('/skyggn off with a store whose read of the picks stops answering after the start: it answers at the bound, and the thread is off', async ($, on) => {
  const { clock } = engine(on)
  const held: Record<string, unknown> = {}
  const hang = hangingStore(on, held)
  on('session.id', () => ({ value: 'T1' }))
  await start($, 'terminal')
  hang.get = 99
  expect(await timed(clock, command($, 'skyggn', 'off'))).toEqual({ text: 'off in this thread. /skyggn on brings it back.', seconds: WAIT_MS / 1000 })
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeUndefined()
  // A later turn asks again. The keepings read the list one after another, and the follow of the id that the off
  // began at the poller's tick reads first: two reads left unanswered, each given up at its bound.
  expect(await timed(clock, command($, 'skyggn', 'on'))).toEqual({ text: 'on again in this thread.', seconds: 2 * WAIT_MS / 1000 })
})

for (const kind of ['read', 'write'] as const) {
  test(`off and a pick, a /clear whose load's own keeping ${kind === 'read' ? 'reads the list' : 'writes'} and never hears back, then a second /clear: the second is loaded and written under its id, and a turn waits no bound`, async ($, on) => {
    const { clock } = engine(on)
    const state = resettable(on)
    const held: Record<string, unknown> = {}
    const hang = hangingStore(on, held)
    let id = 'T1'
    on('session.id', () => ({ value: id }))
    await start($, 'terminal')
    await pick($, 'lit')
    await command($, 'skyggn', 'off')
    expect(held[KEY]).toEqual([['T1', { palette: 'lit', off: true }]])
    // The load's own read answers; its keeping's read of the list, or its write, never does.
    if (kind === 'read') Object.assign(hang, { get: 1, readsFirst: 1 })
    else hang.set = 1
    id = 'T2'
    state.reset()
    for (let i = 0; i < 2; i++) await clock.advance(1000)
    expect(hang).toEqual({ get: 0, set: 0, readsFirst: 0 })
    expect(state.valueOf('chosen')).toEqual({ palette: 'lit', off: true })
    id = 'T3'
    state.reset()
    for (let i = 0; i < 8; i++) await clock.advance(1000)
    expect(state.valueOf('chosen')).toEqual({ palette: 'lit', off: true })
    expect((held[KEY] as [string, unknown][]).find(([at]) => at === 'T3')).toEqual(['T3', { palette: 'lit', off: true }])
    expect(await timed(clock, command($, 'skyggn', 'on'))).toEqual({ text: 'on again in this thread.', seconds: 0 })
    await pick($, 'paper')
    expect((held[KEY] as [string, unknown][]).find(([at]) => at === 'T3')).toEqual(['T3', { palette: 'paper' }])
  })
}

test('off and on typed at once: the keepings write one after another, the later last, so on stands in the store', async ($, on) => {
  engine(on)
  const held: Record<string, unknown> = {}
  const g = gate()
  let isArmed = false
  on('store.get', async (_: any, e: any) => {
    if (e.key === KEY && isArmed) {
      isArmed = false
      g.reached()
      await g.held
    }
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  on('session.id', () => ({ value: 'T1' }))
  await start($, 'terminal')
  isArmed = true
  const offing = command($, 'skyggn', 'off')
  await g.atGate
  const oning = command($, 'skyggn', 'on')
  // The on's keeping waits for the off's, whose read of the list is out.
  expect(held[KEY]).toBeUndefined()
  g.release()
  expect(await offing).toEqual({ text: 'off in this thread. /skyggn on brings it back.' })
  expect(await oning).toEqual({ text: 'on again in this thread.' })
  expect(held[KEY]).toEqual([['T1', {}]])
  expect(await (await $.ui.mount(bandAt('terminal'))).find({ key: 'skyggn-idle' })).toBeDefined()
})

test('/skyggn off whose keeping\'s read of the list is out across a /clear: the conversation it was typed in keeps off, and the /clear\'s is written after it', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  const g = gate()
  let isArmed = false
  on('store.get', async (_: any, e: any) => {
    if (e.key === KEY && isArmed) {
      isArmed = false
      g.reached()
      await g.held
    }
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  isArmed = true
  const offing = command($, 'skyggn', 'off')
  await g.atGate
  id = 'T2'
  state.reset()
  // The poller loads the picks again under the new id, inside the read's bound: its keeping waits for the off's.
  await clock.advance(1000)
  await clock.advance(1000)
  expect(held[KEY]).toBeUndefined()
  g.release()
  expect(await offing).toEqual({ text: 'off in this thread. /skyggn on brings it back.' })
  await clock.settle()
  expect(held[KEY]).toEqual([['T1', { off: true }], ['T2', { off: true }]])
})

// A store in memory whose read answers what it held when it was asked, and whose next read or write of the picks
// waits for the test.
function staleStore(on: any, held: Record<string, unknown>) {
  const g = gate()
  const at = { armed: '' as '' | 'read' | 'write' }
  on('store.get', async (_: any, e: any) => {
    const asked = held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key]))
    if (e.key === KEY && at.armed === 'read') {
      at.armed = ''
      g.reached()
      await g.held
    }
    return { value: asked }
  })
  on('store.set', async (_: any, e: any) => {
    if (e.key === KEY && at.armed === 'write') {
      at.armed = ''
      g.reached()
      await g.held
    }
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  return { g, at }
}

for (const kind of ['read', 'write'] as const) {
  test(`a keeping whose ${kind} of the list is out while a later keeping under another id begins: neither drops the other's entry`, async ($, on) => {
    const { clock } = engine(on)
    const held: Record<string, unknown> = {}
    const { g, at } = staleStore(on, held)
    let id = 'T1'
    on('session.id', () => ({ value: id }))
    await start($, 'terminal')
    at.armed = kind
    const offing = command($, 'skyggn', 'off')
    await g.atGate
    // A later keeping, under another id: /skyggn on, which waits for the off's.
    id = 'T2'
    const oning = command($, 'skyggn', 'on')
    await clock.settle()
    expect(held[KEY]).toBeUndefined()
    g.release()
    expect(await offing).toEqual({ text: 'off in this thread. /skyggn on brings it back.' })
    expect(await oning).toEqual({ text: 'on again in this thread.' })
    await clock.settle()
    expect(held[KEY]).toEqual([['T1', { off: true }], ['T2', {}]])
  })
}

test('a keeping that meets a reset and writes nothing lets the next go only once the keeping before it is done: no write of the list begins while an earlier one is out', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  // Each ask of the list, each write as it begins and as the store takes it, in order.
  const calls: string[] = []
  const write = gate()
  let isWriteArmed = false
  on('store.get', (_: any, e: any) => {
    if (e.key === KEY) calls.push('get')
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', async (_: any, e: any) => {
    if (e.key !== KEY) {
      held[e.key] = JSON.parse(JSON.stringify(e.value))
      return { value: undefined }
    }
    calls.push(`set ${JSON.stringify(e.value)}`)
    if (isWriteArmed) {
      isWriteArmed = false
      write.reached()
      await write.held
    }
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    calls.push('taken')
    return { value: undefined }
  })
  let id = 'here'
  const ask = gate()
  // The asks of the id to let by before the one the test holds; none is held while it is below 0.
  let asksBefore = -1
  on('session.id', async () => {
    if (asksBefore === 0) {
      asksBefore = -1
      ask.reached()
      await ask.held
    } else if (asksBefore > 0) asksBefore -= 1
    return { value: id }
  })
  await start($, 'terminal')
  isWriteArmed = true
  const offing = command($, 'skyggn', 'off')
  await write.atGate
  // The session's id moves with no reset: the poller's follow asks it, then its keeping asks it again, which the test
  // holds while a reset lands. That keeping then meets the reset and writes nothing.
  id = 'moved'
  asksBefore = 1
  await clock.advance(1000)
  await ask.atGate
  state.reset()
  ask.release()
  // The next tick loads the thread's picks again under the new id, and its keeping waits for the off's write.
  await clock.advance(1000)
  expect(calls.filter(call => call.startsWith('set'))).toHaveLength(1)
  write.release()
  expect(await offing).toEqual({ text: 'off in this thread. /skyggn on brings it back.' })
  await clock.settle()
  // Each write of the list begins only once the one before it is taken.
  const writes = calls.filter(call => call !== 'get')
  expect(writes.every((call, at) => (at % 2 === 0) === call.startsWith('set'))).toBe(true)
  expect(held[KEY]).toEqual([['here', { off: true }], ['moved', { off: true }]])
})

// The state, reset at will, whose next read of one key can be held: the value is taken when it is asked, and handed
// back when the test lets it go (a read asked before a write, answered after it).
function heldState(on: any) {
  const held = new Map<string, { value: unknown; version: number }>()
  const name = (e: any) => `${e.plugin}\u0000${e.key}\u0000${e.id ?? ''}`
  const g = { key: '', release: () => {}, reached: false }
  on('state.get', async (_: any, e: any) => {
    const snapshot = JSON.parse(JSON.stringify(held.get(name(e)) ?? { value: undefined, version: 0 }))
    if (g.key && e.key === g.key) {
      g.key = ''
      g.reached = true
      await new Promise<void>(resolve => {
        g.release = resolve
      })
    }
    return { value: snapshot }
  })
  on('state.set', (_: any, e: any) => {
    const version = held.get(name(e))?.version ?? 0
    held.set(name(e), { value: e.value, version: version + 1 })
    return { value: { isSet: true, version: version + 1 } }
  })
  return {
    reset: () => held.clear(),
    hold: (key: string) => {
      g.key = key
    },
    gate: g,
    valueOf: (key: string): unknown => {
      const at = held.get(`skyggn\u0000${key}\u0000`)?.value
      return at && typeof at === 'object' && 'shape' in at && 'value' in at ? (at as { value: unknown }).value : at
    },
  }
}

// A store in memory whose next read of the picks can be held until the test lets it go.
function nextReadHeld(on: any, held: Record<string, unknown>) {
  const g = { armed: false, release: () => {}, reached: false }
  on('store.get', async (_: any, e: any) => {
    const value = held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key]))
    if (e.key === KEY && g.armed) {
      g.armed = false
      g.reached = true
      await new Promise<void>(resolve => {
        g.release = resolve
      })
    }
    return { value }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  return g
}

for (const turn of ['off', 'on'] as const) for (const isStateHeld of [true, false]) {
  test(`/skyggn ${turn} typed after a reset, let go at the turns' bound while the reset's read of the picks is out${isStateHeld ? `, whose read of the state answers after the ${turn}` : ''}: the ${turn} stands, in the state and in the store`, async ($, on) => {
    const { clock } = engine(on)
    const st = heldState(on)
    const kept = turn === 'off' ? { palette: 'lit' } : { palette: 'lit', off: true }
    const turned = turn === 'off' ? { palette: 'lit', off: true } : { palette: 'lit' }
    const held: Record<string, unknown> = { [KEY]: [['T1', kept]] }
    const storeGate = nextReadHeld(on, held)
    askedIds(on, 'T1')
    await start($, 'terminal')
    expect(st.valueOf('chosen')).toEqual(kept)
    st.reset()
    storeGate.armed = true
    await clock.advance(1000)
    expect(storeGate.reached).toBe(true)
    let reply = ''
    void command($, 'skyggn', turn).then((r: any) => {
      reply = String(r.text)
    })
    if (isStateHeld) {
      await clock.advance(WAIT_MS - 10)
      expect(reply).toBe('')
      // The store's read answers just inside its bound; the load's read of the state is answered only after the
      // turns' bound let the turn go and it was written.
      st.hold('chosen')
      storeGate.release()
      await clock.settle()
      expect(st.gate.reached).toBe(true)
      await clock.advance(10)
      await clock.settle()
      expect(reply).toContain(`${turn === 'off' ? 'off' : 'on again'} in this thread`)
      expect(st.valueOf('chosen')).toEqual(turned)
      st.gate.release()
    } else {
      await clock.advance(WAIT_MS)
      await clock.advance(WAIT_MS)
      expect(reply).toContain(`${turn === 'off' ? 'off' : 'on again'} in this thread`)
      storeGate.release()
    }
    await clock.settle()
    await clock.advance(1000)
    expect([st.valueOf('chosen'), held[KEY]]).toEqual([turned, [['T1', turned]]])
  })
}

test('a press in the look fold made after a reset, while the reset\'s read of the state is out and answers after it: the press stands, in the state and in the store', async ($, on) => {
  const { clock } = engine(on)
  const st = heldState(on)
  const held: Record<string, unknown> = { [KEY]: [['T1', { palette: 'lit' }]] }
  const storeGate = nextReadHeld(on, held)
  askedIds(on, 'T1')
  await start($, 'terminal')
  expect(st.valueOf('chosen')).toEqual({ palette: 'lit' })
  st.reset()
  storeGate.armed = true
  await clock.advance(1000)
  expect(storeGate.reached).toBe(true)
  // The load's read of the state is taken now and answered only after the press is written.
  st.hold('chosen')
  storeGate.release()
  await clock.settle()
  expect(st.gate.reached).toBe(true)
  await pick($, 'ember')
  await clock.settle()
  st.gate.release()
  await clock.settle()
  await clock.advance(1000)
  const entry = (held[KEY] as [string, Record<string, unknown>][]).find(([id]) => id === 'T1')
  expect([(st.valueOf('chosen') as Record<string, unknown>).palette, entry?.[1].palette]).toEqual(['ember', 'ember'])
})

// A store in memory whose first write of the picks is taken only when the test lets it go, past the write's bound:
// every read answers what the store holds when it is asked.
function lateWriteStore(on: any, held: Record<string, unknown>) {
  const g = gate()
  let isArmed = true
  on('store.get', (_: any, e: any) => ({ value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }))
  on('store.set', async (_: any, e: any) => {
    const value = JSON.parse(JSON.stringify(e.value))
    if (e.key === KEY && isArmed) {
      isArmed = false
      g.reached()
      await g.held
    }
    held[e.key] = value
    return { value: undefined }
  })
  return g
}

test('an off whose write is given up at its bound and taken by the store after a later on: the store ends with the on', async ($, on) => {
  const { clock } = engine(on)
  const held: Record<string, unknown> = {}
  const g = lateWriteStore(on, held)
  askedIds(on, 'T1')
  await start($, 'terminal')
  const offing = command($, 'skyggn', 'off')
  await g.atGate
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  expect((await offing).text).toBe('off in this thread. /skyggn on brings it back.')
  expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
  expect(held[KEY]).toEqual([['T1', {}]])
  g.release()
  await clock.settle()
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  expect(held[KEY]).toEqual([['T1', {}]])
})

test('an off whose write is given up at its bound and taken by the store after a /clear\'s keeping: the /clear\'s entry is written again', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  const g = lateWriteStore(on, held)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  const offing = command($, 'skyggn', 'off')
  await g.atGate
  id = 'T2'
  state.reset()
  for (let i = 0; i < 8; i++) await clock.advance(1000)
  await clock.settle()
  expect((await offing).text).toBe('off in this thread. /skyggn on brings it back.')
  expect(held[KEY]).toEqual([['T2', { off: true }]])
  g.release()
  await clock.settle()
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  await clock.settle()
  expect(held[KEY]).toEqual([['T1', { off: true }], ['T2', { off: true }]])
})

// A /clear while a turn's ask of the session's id is out, landing before the turn writes its off or on, or once its
// keeping waits for that id: the id answers as the session was when it was asked.
for (const [turn, when] of [['off', 'before its write'], ['on', 'before its write'], ['off', 'while its keeping waits'], ['on', 'while its keeping waits']] as const) {
  test(`/skyggn ${turn} whose ask of the id is answered after a /clear ${when}: the ${turn} stands in the thread, and the conversation it was typed in keeps it`, async ($, on) => {
    const { clock } = engine(on)
    const state = resettable(on)
    const was = turn === 'off' ? {} : { off: true }
    const turned = turn === 'off' ? { off: true } : {}
    const held: Record<string, unknown> = { [KEY]: [['T1', was]] }
    store(on, held)
    let id = 'T1'
    let isArmed = false
    const g = gate()
    on('session.id', async () => {
      const asked = id
      if (isArmed) {
        isArmed = false
        g.reached()
        await g.held
      }
      return { value: asked }
    })
    await start($, 'terminal')
    for (let i = 0; i < 2; i++) await clock.advance(1000)
    await clock.settle()
    expect(state.valueOf('chosen') ?? {}).toEqual(was)
    isArmed = true
    let reply = ''
    void command($, 'skyggn', turn).then((r: any) => {
      reply = String(r.text)
    })
    await g.atGate
    if (when === 'while its keeping waits') await clock.settle()
    // The /clear: the state reset and the id moved, while the ask is out.
    id = 'T2'
    state.reset()
    g.release()
    await clock.settle()
    for (let i = 0; i < 6; i++) await clock.advance(1000)
    await clock.settle()
    expect(reply).toBe(turn === 'off' ? 'off in this thread. /skyggn on brings it back.' : 'on again in this thread.')
    // The /clear's conversation is written where the thread's picks hold anything.
    expect({ state: state.valueOf('chosen') ?? {}, store: held[KEY] }).toEqual({ state: turned, store: turn === 'off' ? [['T1', turned], ['T2', turned]] : [['T1', turned]] })
  })
}

// A press is the thread's from the moment it is made, as a turn is: a /clear or a resume that lands while its keeping
// asks the id lends it to the thread, and its entry goes under the conversation it was made in.
for (const into of ['/clear', 'resume'] as const) {
  test(`a press whose keeping's ask of the id is out across a ${into === '/clear' ? '/clear' : 'resume of another conversation the store keeps'}: the conversation it was made in keeps the press, ${into === '/clear' ? 'and the thread holds it, so the /clear\'s takes it too' : 'and the resumed one loads its own'}`, async ($, on) => {
    const { clock } = engine(on)
    const state = resettable(on)
    const held: Record<string, unknown> = { [KEY]: into === '/clear' ? [['T1', { palette: 'lit' }]] : [['C1', { palette: 'warm' }], ['T1', { palette: 'lit' }]] }
    store(on, held)
    let id = 'T1'
    let isArmed = false
    const g = gate()
    on('session.id', async () => {
      const asked = id
      if (isArmed) {
        isArmed = false
        g.reached()
        await g.held
      }
      return { value: asked }
    })
    await start($, 'terminal')
    await clock.settle()
    expect(state.valueOf('chosen')).toEqual({ palette: 'lit' })
    isArmed = true
    const pressing = pick($, 'ember')
    await g.atGate
    await clock.settle()
    id = into === '/clear' ? 'T2' : 'C1'
    state.reset()
    g.release()
    await pressing
    await clock.settle()
    for (let i = 0; i < 4; i++) await clock.advance(1000)
    await clock.settle()
    expect({ state: state.valueOf('chosen'), store: Object.fromEntries(held[KEY] as [string, unknown][]) }).toEqual(
      into === '/clear' ? { state: { palette: 'ember' }, store: Object.fromEntries([['T1', { palette: 'ember' }], ['T2', { palette: 'ember' }]]) } : { state: { palette: 'warm' }, store: Object.fromEntries([['C1', { palette: 'warm' }], ['T1', { palette: 'ember' }]]) },
    )
  })
}

test('/skyggn off queued behind a press whose read of the list is out, and a /clear whose keeping begins meanwhile: each conversation keeps the off', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  const g = gate()
  let isArmed = false
  on('store.get', async (_: any, e: any) => {
    if (e.key === KEY && isArmed) {
      isArmed = false
      g.reached()
      await g.held
    }
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  // The fold opened first, so the press alone keeps.
  const pane = await $.ui.mount(paneOn('terminal'))
  await drive($, pane, { do: 'open', id: LOOK_FOLD })
  await pane.unmount()
  await clock.settle()
  isArmed = true
  const pressed = await $.ui.mount(paneOn('terminal'))
  const pressing = drive($, pressed, { do: 'palette', value: 'lit' })
  await g.atGate
  const offing = command($, 'skyggn', 'off')
  await clock.settle()
  id = 'T2'
  state.reset()
  await clock.advance(1000)
  await clock.advance(1000)
  g.release()
  await pressing
  expect(await offing).toEqual({ text: 'off in this thread. /skyggn on brings it back.' })
  await clock.settle()
  await clock.advance(1000)
  await clock.settle()
  expect(Object.fromEntries(held[KEY] as [string, unknown][])).toEqual({ T1: { palette: 'lit', off: true }, T2: { palette: 'lit', off: true } })
})

// The state in memory, as resettable keeps it, with each write's version checked as the engine checks it and every
// version new, so a write made before a reset misses after it; one write the test names is held until it lets it go.
function writeHeldState(on: any) {
  const held = new Map<string, { value: unknown; version: number }>()
  let versions = 0
  const name = (e: any) => `${e.plugin}\u0000${e.key}\u0000${e.id ?? ''}`
  const untagged = (at: unknown) => (at && typeof at === 'object' && 'shape' in at && 'value' in at ? (at as { value: unknown }).value : at)
  let holding: ((key: string, value: any) => boolean) | undefined
  const g = gate()
  on('state.get', (_: any, e: any) => ({ value: held.get(name(e)) ?? { value: undefined, version: 0 } }))
  on('state.set', async (_: any, e: any) => {
    if (holding && e.plugin === 'skyggn' && holding(e.key, untagged(e.value))) {
      holding = undefined
      g.reached()
      await g.held
    }
    const at = held.get(name(e))?.version ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== at) return { value: { isSet: false, version: at } }
    versions += 1
    held.set(name(e), { value: e.value, version: versions })
    return { value: { isSet: true, version: versions } }
  })
  return {
    reset: () => held.clear(),
    valueOf: (key: string): unknown => untagged(held.get(`skyggn\u0000${key}\u0000`)?.value),
    hold: (when: (key: string, value: any) => boolean) => {
      holding = when
      return g
    },
  }
}

test('/skyggn off whose write to the state is out while a resume of another conversation lands and is loaded again: the conversation it was typed in keeps its own picks with the off, and the resumed one\'s entry stays as stored', async ($, on) => {
  const { clock } = engine(on)
  const state = writeHeldState(on)
  const held: Record<string, unknown> = { [KEY]: [['C1', { palette: 'ember' }], ['T1', { palette: 'lit' }]] }
  store(on, held)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await clock.settle()
  expect(state.valueOf('chosen')).toEqual({ palette: 'lit' })
  const g = state.hold((key, value) => key === 'chosen' && value?.off === true)
  let reply = ''
  void command($, 'skyggn', 'off').then((r: any) => {
    reply = String(r.text)
  })
  await g.atGate
  // The resume lands while the off's write is out, and the poller's next tick loads that conversation's own.
  id = 'C1'
  state.reset()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  await clock.settle()
  expect(state.valueOf('chosen')).toEqual({ palette: 'ember' })
  g.release()
  await clock.settle()
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  await clock.settle()
  expect(reply).toBe('off in this thread. /skyggn on brings it back.')
  expect(Object.fromEntries(held[KEY] as [string, unknown][])).toEqual(Object.fromEntries([['C1', { palette: 'ember' }], ['T1', { palette: 'lit', off: true }]]))
})

test('/skyggn off typed after a resume of another conversation the store keeps, seen first by the turn, whose read of the picks the store refused: the resumed conversation keeps its own picks with the off, and the thread\'s entry stays as stored', async ($, on) => {
  const { clock } = engine(on)
  const state = writeHeldState(on)
  const held: Record<string, unknown> = { [KEY]: [['C1', { palette: 'ember' }], ['T1', { palette: 'lit' }]] }
  let refusals = 0
  on('store.get', (_: any, e: any) => {
    if (e.key === KEY && refusals > 0) {
      refusals -= 1
      throw new Error('the store is busy')
    }
    return { value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }
  })
  on('store.set', (_: any, e: any) => {
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await clock.settle()
  expect(state.valueOf('chosen')).toEqual({ palette: 'lit' })
  // The resume, seen first by the turn, whose own read of the picks the store refuses: the reset stays owed, and the
  // turn's id is asked while it is.
  id = 'C1'
  state.reset()
  refusals = 1
  let reply = ''
  void command($, 'skyggn', 'off').then((r: any) => {
    reply = String(r.text)
  })
  await clock.settle()
  // The poller's next tick reads the picks again and loads the resumed conversation's own, with the off.
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  await clock.settle()
  expect(reply).toBe('off in this thread. /skyggn on brings it back.')
  expect(state.valueOf('chosen')).toEqual({ palette: 'ember', off: true })
  expect(Object.fromEntries(held[KEY] as [string, unknown][])).toEqual(Object.fromEntries([['C1', { palette: 'ember', off: true }], ['T1', { palette: 'lit' }]]))
})

// A store whose every write of the picks is taken 4 s on the clock after it is asked; every read answers at once.
function slowStore(on: any, held: Record<string, unknown>) {
  const pending: { age: number; go: () => void }[] = []
  const seen = { sets: 0 }
  on('store.get', (_: any, e: any) => ({ value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }))
  on('store.set', async (_: any, e: any) => {
    const value = JSON.parse(JSON.stringify(e.value))
    if (e.key === KEY) {
      seen.sets += 1
      await new Promise<void>(go => pending.push({ age: 0, go }))
    }
    held[e.key] = value
    return { value: undefined }
  })
  // A second on the clock: each write out that long is taken.
  const second = async (clock: any) => {
    await clock.advance(1000)
    for (const p of pending) p.age += 1
    for (const p of pending.filter(p => p.age >= 4)) p.go()
    for (let i = pending.length - 1; i >= 0; i--) if (pending[i]!.age >= 4) pending.splice(i, 1)
    await clock.settle()
  }
  return { seen, second }
}

for (const [what, kept] of [['/skyggn off', { off: true }], ['a press while on', { palette: 'lit' }]] as const) {
  test(`${what} with a store that takes every write of the picks 4 s after it is asked: in a minute, one write past the first at most, and the store holds the thread's entry`, { timeoutMs: 60_000 }, async ($, on) => {
    const { clock } = engine(on)
    askedIds(on, 'T1')
    const held: Record<string, unknown> = {}
    const slow = slowStore(on, held)
    await start($, 'terminal')
    await clock.settle()
    const doing = what === '/skyggn off' ? command($, 'skyggn', 'off') : pick($, 'lit')
    await clock.settle()
    for (let s = 0; s < 60; s++) await slow.second(clock)
    await doing
    expect(slow.seen.sets).toBeGreaterThanOrEqual(1)
    expect(slow.seen.sets).toBeLessThanOrEqual(2)
    expect(held[KEY]).toEqual([['T1', kept]])
  })
}

test('make default whose write is given up at its bound and taken by the store after a later forget default: the store ends with no default', async ($, on) => {
  const { clock } = engine(on)
  const held: Record<string, unknown> = { [DEFAULT]: { palette: 'ember' } }
  const g = gate()
  let isArmed = false
  on('store.get', (_: any, e: any) => ({ value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }))
  on('store.set', async (_: any, e: any) => {
    const value = JSON.parse(JSON.stringify(e.value))
    if (e.key === DEFAULT && isArmed) {
      isArmed = false
      g.reached()
      await g.held
    }
    held[e.key] = value
    return { value: undefined }
  })
  askedIds(on, 'T1')
  await start($, 'desktop')
  await clock.settle()
  const pane = await $.ui.mount(paneAt('desktop'))
  await drive($, pane, { do: 'open', id: LOOK_FOLD })
  await drive($, pane, { do: 'palette', value: 'lit' })
  isArmed = true
  const making = pane.press({ key: 'look-default-make-press' })
  await g.atGate
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  await making
  await pane.press({ key: 'look-default-forget-press' })
  await clock.settle()
  expect(held[DEFAULT]).toBeNull()
  // The make default's write is taken now, over the forget's.
  g.release()
  await clock.settle()
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  await clock.settle()
  expect((held[DEFAULT] as Record<string, unknown> | null)?.palette).toBeUndefined()
})

test('/skyggn on in T1 whose keeping asks the id across a /clear, and a press made in the /clear\'s conversation meanwhile: T1 keeps the on without that press, and the /clear\'s keeps both', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = { [KEY]: [['T1', { palette: 'lit', off: true }]] }
  store(on, held)
  let id = 'T1'
  let isArmed = false
  const g = gate()
  on('session.id', async () => {
    const asked = id
    if (isArmed) {
      isArmed = false
      g.reached()
      await g.held
    }
    return { value: asked }
  })
  await start($, 'terminal')
  await clock.settle()
  isArmed = true
  let reply = ''
  void command($, 'skyggn', 'on').then((r: any) => {
    reply = String(r.text)
  })
  await g.atGate
  await clock.settle()
  id = 'T2'
  state.reset()
  await clock.advance(1000)
  await clock.settle()
  await pick($, 'ember')
  await clock.settle()
  g.release()
  await clock.settle()
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  await clock.settle()
  expect(reply).toBe('on again in this thread.')
  expect(Object.fromEntries(held[KEY] as [string, unknown][])).toEqual(Object.fromEntries([['T1', { palette: 'lit' }], ['T2', { palette: 'ember' }]]))
})

test('/skyggn on typed after a resume of a conversation the store keeps off, before the poller\'s next tick: it loads that conversation\'s own first, then turns it on there', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = { [KEY]: [['C1', { off: true, palette: 'mono' }], ['T1', { palette: 'lit' }]] }
  store(on, held)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await clock.settle()
  expect(state.valueOf('chosen')).toEqual({ palette: 'lit' })
  id = 'C1'
  state.reset()
  expect(await command($, 'skyggn', 'on')).toEqual({ text: 'on again in this thread.' })
  await clock.settle()
  expect({ state: state.valueOf('chosen'), store: Object.fromEntries(held[KEY] as [string, unknown][]) }).toEqual({ state: { palette: 'mono' }, store: Object.fromEntries([['C1', { palette: 'mono' }], ['T1', { palette: 'lit' }]]) })
})

// ---------- an agent list the engine refuses while an agent is at work ----------

// An agent at work, and the engine refusing every ask of the agent list once `refuse` is called.
function refusedList(on: any) {
  let isRefused = false
  const seen = { refused: 0 }
  const { clock } = engine(on, () => {
    if (isRefused) {
      seen.refused++
      throw new Error('the list is busy')
    }
    return [{ id: 'a1', status: 'running', description: 'a1', type: 'general-purpose' }]
  })
  return { clock, seen, refuse: () => (isRefused = true) }
}

test('a /clear while an agent is at work and the engine refuses the agent list: a press after it is kept under the new id', async ($, on) => {
  const { clock, seen, refuse } = refusedList(on)
  const state = resettable(on)
  const held: Record<string, unknown> = {}
  store(on, held)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await clock.settle()
  await spawnReal($, 'a1')
  await pick($, 'lit')
  await clock.settle()
  expect(held[KEY]).toEqual([['T1', { palette: 'lit' }]])
  refuse()
  id = 'T2'
  state.reset()
  // The agent at work goes on past the /clear: its next word draws its card again.
  await spawnReal($, 'a1')
  for (let i = 0; i < 3; i++) await clock.advance(1000)
  await clock.settle()
  await pick($, 'ember')
  for (let i = 0; i < 5; i++) await clock.advance(1000)
  await clock.settle()
  expect(seen.refused).toBeGreaterThan(0)
  expect({ state: state.valueOf('chosen'), store: Object.fromEntries(held[KEY] as [string, unknown][]) }).toEqual({ state: { palette: 'ember' }, store: Object.fromEntries([['T1', { palette: 'lit' }], ['T2', { palette: 'ember' }]]) })
})

test('/skyggn off typed a second after a /clear while an agent is at work and the engine refuses the agent list: it replies at once', async ($, on) => {
  const { clock, seen, refuse } = refusedList(on)
  const state = resettable(on)
  store(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await clock.settle()
  await spawnReal($, 'a1')
  await pick($, 'lit')
  await clock.settle()
  refuse()
  id = 'T2'
  state.reset()
  // The agent at work goes on past the /clear: its next word draws its card again.
  await spawnReal($, 'a1')
  await clock.advance(1000)
  await clock.settle()
  expect(seen.refused).toBeGreaterThan(0)
  expect(await timed(clock, command($, 'skyggn', 'off'))).toEqual({ text: 'off in this thread. /skyggn on brings it back.', seconds: 0 })
})

// Off typed while the list still answers, or kept in the store from the start; then the list refused and a /clear.
for (const how of ['typed before it', 'kept from the start'] as const) {
  test(`a /clear while off (${how}), an agent at work and the engine refusing the agent list: the off follows under the new id`, async ($, on) => {
    const { clock, seen, refuse } = refusedList(on)
    const state = resettable(on)
    const held: Record<string, unknown> = how === 'kept from the start' ? { [KEY]: [['T1', { palette: 'lit', off: true }]] } : {}
    store(on, held)
    let id = 'T1'
    on('session.id', () => ({ value: id }))
    await start($, 'terminal')
    await clock.settle()
    await spawnReal($, 'a1')
    if (how === 'typed before it') {
      await pick($, 'lit')
      await command($, 'skyggn', 'off')
    }
    await clock.settle()
    expect(held[KEY]).toEqual([['T1', { palette: 'lit', off: true }]])
    refuse()
    id = 'T2'
    state.reset()
    // The agent at work goes on past the /clear: its next word draws its card again.
    await spawnReal($, 'a1')
    for (let i = 0; i < 6; i++) await clock.advance(1000)
    await clock.settle()
    expect(seen.refused).toBeGreaterThan(0)
    expect({ state: state.valueOf('chosen'), store: Object.fromEntries(held[KEY] as [string, unknown][]) }).toEqual({ state: { palette: 'lit', off: true }, store: Object.fromEntries([['T1', { palette: 'lit', off: true }], ['T2', { palette: 'lit', off: true }]]) })
  })
}

test('a /clear while off, an agent at work and the engine refusing the agent list, then /skyggn on and a press: on replies at once, and the new id keeps the press', async ($, on) => {
  const { clock, seen, refuse } = refusedList(on)
  const state = resettable(on)
  const held: Record<string, unknown> = { [KEY]: [['T1', { palette: 'lit', off: true }]] }
  store(on, held)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await clock.settle()
  refuse()
  id = 'T2'
  state.reset()
  // The agent at work goes on past the /clear: its next word draws its card again.
  await spawnReal($, 'a1')
  await clock.advance(1000)
  await clock.settle()
  expect(seen.refused).toBeGreaterThan(0)
  expect(await timed(clock, command($, 'skyggn', 'on'))).toEqual({ text: 'on again in this thread.', seconds: 0 })
  await pick($, 'ember')
  for (let i = 0; i < 4; i++) await clock.advance(1000)
  await clock.settle()
  expect({ state: state.valueOf('chosen'), T2: Object.fromEntries(held[KEY] as [string, unknown][]).T2 }).toEqual({ state: { palette: 'ember' }, T2: { palette: 'ember' } })
})

// ---------- an id ask answered as the session is after a resume ----------

// A press or /skyggn off in T1 whose ask of the session's id Claude Code answers only once a resume of another
// conversation the store keeps has moved the id: the answer names that conversation, not T1.
for (const [what, own] of [['a press', { bandColors: 'warm' }], ['a press', { palette: 'warm', off: true }], ['/skyggn off', { bandColors: 'warm' }], ['/skyggn off', { palette: 'warm', off: true }]] as const) {
  test(`${what} in T1 whose ask of the id is answered as the session is after a resume of another conversation the store keeps ${'off' in own ? 'off' : 'on'}: that conversation keeps its own picks, in the store and in the state, and T1's entry is left as it was`, async ($, on) => {
    const { clock } = engine(on)
    const state = resettable(on)
    const held: Record<string, unknown> = { [KEY]: [['C1', own], ['T1', { palette: 'lit' }]] }
    store(on, held)
    let id = 'T1'
    let isArmed = false
    const g = gate()
    on('session.id', async () => {
      if (isArmed) {
        isArmed = false
        g.reached()
        await g.held
      }
      return { value: id }
    })
    await start($, 'terminal')
    for (let i = 0; i < 2; i++) await clock.advance(1000)
    await clock.settle()
    expect(state.valueOf('chosen')).toEqual({ palette: 'lit' })
    isArmed = true
    const making = what === 'a press' ? pick($, 'ember') : command($, 'skyggn', 'off')
    await g.atGate
    await clock.settle()
    id = 'C1'
    state.reset()
    g.release()
    await making
    await clock.settle()
    for (let i = 0; i < 4; i++) await clock.advance(1000)
    await clock.settle()
    expect({ state: state.valueOf('chosen'), store: Object.fromEntries(held[KEY] as [string, unknown][]) }).toEqual({ state: own, store: Object.fromEntries([['C1', own], ['T1', { palette: 'lit' }]]) })
  })
}

// ---------- an id ask out across two resets ----------

// A press or /skyggn off in T1 whose ask of the id is out across a resume of another conversation the store keeps off
// and then a /clear, each loaded at the poller's tick: answered T1, as it was asked, or as the session was after the
// resume, which names the resumed conversation.
for (const what of ['a press', '/skyggn off'] as const) for (const answered of ['as it was asked', 'as the session was after the resume'] as const) {
  test(`${what} in T1 whose ask of the id is out across a resume of a conversation the store keeps off and a /clear after it, answered ${answered}: ${answered === 'as it was asked' ? `T1 keeps its own picks with ${what === 'a press' ? 'the press' : 'the off'}, not the resumed conversation's` : 'the resumed conversation keeps its own picks, and T1\'s entry is left as it was'}`, async ($, on) => {
    const { clock } = engine(on)
    const state = resettable(on)
    const resumed = { palette: 'warm', off: true }
    const held: Record<string, unknown> = { [KEY]: [['C1', resumed], ['T1', { palette: 'lit' }]] }
    store(on, held)
    let id = 'T1'
    let isArmed = false
    const g = gate()
    on('session.id', async () => {
      const asked = id
      if (isArmed) {
        isArmed = false
        g.reached()
        await g.held
        return { value: answered === 'as it was asked' ? asked : 'C1' }
      }
      return { value: asked }
    })
    await start($, 'terminal')
    for (let i = 0; i < 2; i++) await clock.advance(1000)
    await clock.settle()
    isArmed = true
    const making = what === 'a press' ? pick($, 'ember') : command($, 'skyggn', 'off')
    await g.atGate
    await clock.settle()
    id = 'C1'
    state.reset()
    await clock.advance(1000)
    await clock.settle()
    expect(state.valueOf('chosen')).toEqual(resumed)
    id = 'T3'
    state.reset()
    await clock.advance(1000)
    await clock.settle()
    g.release()
    await making
    await clock.settle()
    for (let i = 0; i < 4; i++) await clock.advance(1000)
    await clock.settle()
    const mine = answered !== 'as it was asked' ? { palette: 'lit' } : what === 'a press' ? { palette: 'ember' } : { palette: 'lit', off: true }
    expect({ state: state.valueOf('chosen'), store: Object.fromEntries(held[KEY] as [string, unknown][]) }).toEqual({ state: resumed, store: Object.fromEntries([['C1', resumed], ['T1', mine], ['T3', resumed]]) })
  })
}

// ---------- an id ask out across three resets ----------

// A press or /skyggn off whose ask of the id is out across a /clear, a resume of a conversation the store keeps, and a
// /clear after it, each loaded at the poller's tick, answered as the session was after the resume: the answer names the
// resumed conversation, not the one the press or the off was made in.
for (const what of ['a press', '/skyggn off'] as const) {
  test(`${what} whose ask of the id is out across a /clear, a resume of a kept conversation and a /clear after it, answered as the session was after the resume: the resumed conversation keeps its own picks, and the first is left as it was`, async ($, on) => {
    const { clock } = engine(on)
    const state = resettable(on)
    const own = { palette: 'warm', bandColors: 'mono' }
    const held: Record<string, unknown> = { [KEY]: [['resumed', own], ['here', { palette: 'lit' }]] }
    store(on, held)
    let id = 'here'
    let isArmed = false
    const g = gate()
    on('session.id', async () => {
      const asked = id
      if (isArmed) {
        isArmed = false
        g.reached()
        await g.held
        return { value: 'resumed' }
      }
      return { value: asked }
    })
    await start($, 'terminal')
    for (let i = 0; i < 2; i++) await clock.advance(1000)
    await clock.settle()
    await clock.advance(500)
    await clock.settle()
    isArmed = true
    const making = what === 'a press' ? pick($, 'ember') : command($, 'skyggn', 'off')
    await g.atGate
    await clock.settle()
    for (const [next, step] of [['cleared', 600], ['resumed', 1000], ['later', 1000]] as const) {
      id = next
      state.reset()
      await clock.advance(step)
      await clock.settle()
      if (next === 'resumed') expect(state.valueOf('chosen')).toEqual(own)
    }
    g.release()
    await making
    await clock.settle()
    for (let i = 0; i < 4; i++) await clock.advance(1000)
    await clock.settle()
    const kept = Object.fromEntries(held[KEY] as [string, unknown][])
    expect({ resumed: kept.resumed, here: kept.here }).toEqual({ resumed: own, here: { palette: 'lit' } })
  })
}

// ---------- a write of the list the store never answers ----------

test('off, and a /clear whose first write of the list under the new id the store never answers: the new id\'s entry is written once that write\'s own bound has passed, and no sooner', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = { [KEY]: [['T1', { palette: 'lit', off: true }]] }
  let isArmed = false
  let lost = 0
  let writes = 0
  on('store.get', (_: any, e: any) => ({ value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }))
  on('store.set', async (_: any, e: any) => {
    if (e.key === KEY && (e.value as [string, unknown][]).some(([at]) => at === 'T2')) {
      writes += 1
      if (isArmed) {
        isArmed = false
        lost += 1
        await new Promise<void>(() => {})
      }
    }
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await clock.settle()
  expect(state.valueOf('chosen')).toEqual({ palette: 'lit', off: true })
  isArmed = true
  id = 'T2'
  state.reset()
  for (let i = 0; i < 6; i++) await clock.advance(1000)
  await clock.settle()
  expect({ lost, writes, T2: Object.fromEntries(held[KEY] as [string, unknown][]).T2 }).toEqual({ lost: 1, writes: 1, T2: undefined })
  for (let i = 0; i < 6; i++) await clock.advance(1000)
  await clock.settle()
  expect({ lost, writes, T2: Object.fromEntries(held[KEY] as [string, unknown][]).T2 }).toEqual({ lost: 1, writes: 2, T2: { palette: 'lit', off: true } })
})

test('off, and a /clear after which the store answers no write of the list under the new id: in a minute the follow writes it twice, the first and one more once its bound has passed, and the thread stays off', async ($, on) => {
  const { clock } = engine(on)
  const state = resettable(on)
  const held: Record<string, unknown> = { [KEY]: [['here', { palette: 'lit', off: true }]] }
  let writes = 0
  on('store.get', (_: any, e: any) => ({ value: held[e.key] === undefined ? undefined : JSON.parse(JSON.stringify(held[e.key])) }))
  on('store.set', async (_: any, e: any) => {
    if (e.key === KEY && (e.value as [string, unknown][]).some(([at]) => at === 'moved')) {
      writes += 1
      await new Promise<void>(() => {})
    }
    held[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  let id = 'here'
  on('session.id', () => ({ value: id }))
  await start($, 'terminal')
  await clock.settle()
  id = 'moved'
  state.reset()
  for (let i = 0; i < 60; i++) await clock.advance(1000)
  await clock.settle()
  expect({ writes, state: state.valueOf('chosen') }).toEqual({ writes: 2, state: { palette: 'lit', off: true } })
})
