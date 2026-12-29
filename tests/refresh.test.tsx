// How often the band and the pane are drawn again by the clock alone: at the refresh, only where
// something drawn has changed, and never while nothing runs. Events still draw at once, and tell
// the time the last refresh told. And what the clock and the turns alone add up: how long a thread has been open and how
// many turns it had (`gathered`), which a layer of the backdrop shows.
import { expect, test } from 'claude-code/testing'

import { packedOf } from '../mod/hooks/gathered'
import { refreshEvery, shownTime } from '../mod/hooks/register'
import { bandOn, command, engine, keyed, laid, paneOn, resettable, spawnReal, start, stepReal, store } from './harness'
import { paneLayers } from './picture-layers'

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

// Every redraw the mod asks for, and every value it writes, by key, from when it is reset.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function watch(on: any) {
  const seen = { invalidates: 0, writes: [] as string[] }
  on('ui.invalidate', (_: any, e: any, next: any) => {
    seen.invalidates++
    return next(e)
  })
  on('state.set', (_: any, e: any, next: any) => {
    seen.writes.push(String(e.key))
    return next(e)
  })
  const reset = () => {
    seen.invalidates = 0
    seen.writes = []
  }
  return { seen, reset }
}

const end = ($: any, agentId: string) => $.turn.complete({ turnId: `t-${agentId}`, agentId, answer: '', durationMs: 1, isAborted: false, reason: 'answer' })

// An agent's row on the terminal, as laid out.
const rowOf = async (ui: any, id: string) => laid(keyed(await ui.drawn(), `a-${id}`)).trimEnd()

test('the refresh is 5 seconds unless set, and held to 1 to 60', () => {
  expect(refreshEvery(undefined)).toBe(5000)
  expect(refreshEvery('10')).toBe(5000)
  expect(refreshEvery(Number.NaN)).toBe(5000)
  expect(refreshEvery(10)).toBe(10_000)
  expect(refreshEvery(2.5)).toBe(2500)
  expect(refreshEvery(0)).toBe(1000)
  expect(refreshEvery(-3)).toBe(1000)
  expect(refreshEvery(600)).toBe(60_000)
  // The time drawn is the true one rounded down to it.
  expect(shownTime(10_007_400, 5000)).toBe(10_005_000)
  expect(shownTime(10_005_000, 5000)).toBe(10_005_000)
  expect(shownTime(10_007_400, 1000)).toBe(10_007_000)
})

// An agent no spawn named that ended keeps the poller asking the list, so it is forgotten once it
// has been silent a minute. Until then the poller draws nothing, and writes nothing, for it.
test('with only ended agents, a minute of ticks draws nothing again and writes nothing', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on)
  const { seen, reset } = watch(on)
  await start($)
  await spawnReal($, 'done-one')
  await stepReal($, 'done-one')
  await end($, 'done-one')
  // A loop no spawn named: an engine fork, or a workflow agent started again.
  await stepReal($, 'fork')
  await end($, 'fork')
  const band = await $.ui.mount(bandOn('terminal'))
  const pane = await $.ui.mount(paneOn('terminal'))
  await clock.settle()
  reset()
  await clock.advance(MINUTE)
  expect(seen.invalidates).toBe(0)
  expect(seen.writes).toEqual([])
  // Past its minute of silence the fork is forgotten: one write, once, and no more.
  await clock.advance(5 * SECOND)
  expect(seen.writes).toEqual(['cards'])
  expect(seen.invalidates).toBe(0)
  await band.unmount()
  await pane.unmount()
})

for (const [every, times] of [[undefined, 12], [10, 6], [1, 60]] as const) {
  test(`with one agent running and a refresh of ${every ?? 'the default'}, a minute of ticks draws ${times} times`, { timeoutMs: 30_000, options: every === undefined ? {} : { refreshSeconds: every } }, async ($, on) => {
    const { clock } = engine(on)
    const { seen, reset } = watch(on)
    await start($)
    // On a step of every refresh, so each one moves the time drawn.
    await clock.set(Math.ceil(clock.now() / MINUTE) * MINUTE)
    await spawnReal($, 'a1')
    const pane = await $.ui.mount(paneOn('terminal'))
    await clock.settle()
    reset()
    await clock.advance(MINUTE)
    expect(seen.invalidates).toBe(times)
    expect(seen.writes).toEqual([])
    await pane.unmount()
  })
}

// Past the first minute every time is told in minutes, so a refresh that changes none of them
// draws nothing.
test('an agent running past an hour is drawn again once a minute, not at every refresh', { timeoutMs: 30_000 }, async ($, on) => {
  const { clock } = engine(on, () => [{ id: 'a1', status: 'running', description: 'a1', type: 'general-purpose' }])
  const { seen, reset } = watch(on)
  await clock.set(Math.ceil(clock.now() / MINUTE) * MINUTE)
  await spawnReal($, 'a1')
  // No session yet, so nothing ticks while the hour passes.
  await clock.advance(HOUR)
  await start($)
  const pane = await $.ui.mount(paneOn('terminal'))
  await clock.advance(2 * SECOND)
  reset()
  await clock.advance(5 * MINUTE)
  expect(seen.invalidates).toBe(5)
  expect(seen.writes).toEqual([])
  await pane.unmount()
})

test('an event between two refreshes is drawn at once, and tells the time the last refresh told', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await clock.set(Math.ceil(clock.now() / MINUTE) * MINUTE)
  await spawnReal($, 'a1')
  const pane = await $.ui.mount(paneOn('terminal'))
  await clock.advance(8 * SECOND)
  expect(await rowOf(pane, 'a1')).toMatch(/ 0(?: tok)? +5s$/)
  // Its first response, three seconds after the refresh: its tokens show, and its time stays.
  await stepReal($, 'a1')
  expect(await rowOf(pane, 'a1')).toMatch(/ 110(?: tok)? +5s$/)
  await clock.advance(2 * SECOND)
  expect(await rowOf(pane, 'a1')).toMatch(/ 110(?: tok)? +10s$/)
  await pane.unmount()
})

// The pictures tell no time, so no refresh changes them: across a step of any half-minute clock
// and past the refresh after it, the hologram and the band's picture are drawn the same, byte for byte.
test('across refreshes the hologram and the band\'s picture are drawn the same, byte for byte', { options: { refreshSeconds: 7, bandPicture: true } }, async ($, on) => {
  const { clock } = engine(on)
  let step = Math.ceil(clock.now() / 30_000) * 30_000 + 30_000
  while (Math.floor((step - SECOND) / 7000) !== Math.floor((step + SECOND) / 7000)) step += 30_000
  await clock.set(step - 25 * SECOND)
  await spawnReal($, 'a1')
  await spawnReal($, 'a2')
  await stepReal($, 'a2')
  // No session is started: nothing ticks, and each picture is drawn when asked for.
  const pane = await $.ui.mount(paneOn('desktop'))
  const band = await $.ui.mount(bandOn('desktop'))
  const pictures = async () => {
    await pane.redraw(paneOn('desktop').props)
    await band.redraw(bandOn('desktop').props)
    return [(await paneLayers(pane)).joined, String((await band.find({ type: 'Svg' }))?.props?.source)]
  }
  await clock.set(step - SECOND)
  const before = await pictures()
  expect(before[0]).toContain('<title>a1 · ')
  expect(before[1]).toContain('<g class="bar"')
  await clock.set(step + SECOND)
  expect(await pictures()).toEqual(before)
  // The next refresh, and the one after it: the rows tell the new time, the pictures nothing new.
  for (const k of [1, 2]) {
    await clock.set(Math.ceil((step + SECOND) / 7000) * 7000 + (k - 1) * 7000)
    expect(await pictures(), `refresh ${k}`).toEqual(before)
  }
  await band.unmount()
  await pane.unmount()
})

// No tip tells an age, so on Desktop the clock draws again only when a row's time does: once a
// minute here, where a time told by a half-minute clock of its own would draw twice.
test('on Desktop the clock draws again only for what the rows tell, once a minute past the first', { timeoutMs: 30_000, options: { refreshSeconds: 10, quietMinutes: 30, bandPicture: true } }, async ($, on) => {
  const { clock } = engine(on)
  const { seen, reset } = watch(on)
  await start($, 'desktop')
  // Ten seconds past a minute, so a half-minute clock would step twenty seconds after a row's minute does.
  await clock.set(Math.ceil(clock.now() / MINUTE) * MINUTE + 10 * SECOND)
  await spawnReal($, 'a1')
  await stepReal($, 'a1')
  await $.tool.call({ tool: 'Bash', command: 'sleep 9', description: 'job-1', run_in_background: true })
  const pane = await $.ui.mount(paneOn('desktop'))
  const band = await $.ui.mount(bandOn('desktop'))
  await clock.advance(2 * MINUTE)
  await clock.settle()
  reset()
  await clock.advance(5 * MINUTE)
  expect(seen.invalidates).toBe(5)
  expect(seen.writes).toEqual([])
  await band.unmount()
  await pane.unmount()
})

// The band's figures go down on time, by the clock alone: one draw at the turn, and the open
// button alone after it. The terminal mends the row it turns into with one draw more.
for (const surface of ['desktop', 'terminal'] as const) {
  test(`with every agent ended, the band turns to its open button on time, and is drawn again only then [${surface}]`, { timeoutMs: 30_000, options: { hideAfterMinutes: 1 } }, async ($, on) => {
    const { clock } = engine(on)
    const { seen, reset } = watch(on)
    await start($)
    await spawnReal($, 'a1')
    await stepReal($, 'a1')
    await end($, 'a1')
    const band = await $.ui.mount(bandOn(surface))
    await clock.settle()
    reset()
    await clock.advance(50 * SECOND)
    expect(seen.invalidates).toBe(0)
    expect(await band.find({ key: 'skyggn-band' })).toBeDefined()
    await clock.advance(20 * SECOND)
    expect(seen.invalidates).toBe(surface === 'terminal' ? 2 : 1)
    expect(await band.find({ key: 'skyggn-band' })).toBeUndefined()
    expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
    reset()
    await clock.advance(MINUTE)
    expect(seen.invalidates).toBe(0)
    await band.unmount()
  })
}

// Whether an agent is quiet goes by the true clock: it turns at once, between two refreshes,
// and its age is held to what it takes to be quiet until the refresh tells more.
test('with a minute\'s refresh a quiet agent is named at once, and drawn again only for it', { timeoutMs: 30_000, options: { quietMinutes: 0.1, refreshSeconds: 60 } }, async ($, on) => {
  const { clock } = engine(on)
  const { seen, reset } = watch(on)
  await start($)
  await clock.set(Math.ceil(clock.now() / MINUTE) * MINUTE)
  await spawnReal($, 'slow')
  const band = await $.ui.mount(bandOn('terminal'))
  await clock.settle()
  reset()
  await clock.advance(5 * SECOND)
  expect(await band.find({ key: 'skyggn-need' })).toBeUndefined()
  await clock.advance(2 * SECOND)
  expect((await band.find({ key: 'skyggn-need' }))?.props?.label).toBe('◌ slow quiet 6s')
  await clock.advance(20 * SECOND)
  expect(seen.invalidates).toBe(1)
  await band.unmount()
})

// ---------- what gathers in a thread ----------

type Count = { minutes: number; turns: number }

// A session whose state the test holds: what the atom `gathered` was set to, in order, and how often the cards were read,
// which every draw of the pane and of the band does. `kept` is what an earlier load of the mod left in the state, since the
// kit loads the mod once a test. With `isHeld` the start waits for the store until `release`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function gathering($: any, on: any, { kept, isHeld = false }: { kept?: Count; isHeld?: boolean } = {}) {
  const seen = { counts: [] as Count[], cardReads: 0, invalidates: 0 }
  const beneath = new Map<string, (_: any, e: any) => any>()
  const state = resettable((name: string, answer: (_: any, e: any) => any) => beneath.set(name, answer))
  on('state.set', (_: any, e: any) => {
    if (e.key === 'gathered') seen.counts.push(e.value)
    return beneath.get('state.set')!(_, e)
  })
  on('state.get', (_: any, e: any) => {
    if (e.key === 'cards') seen.cardReads++
    return beneath.get('state.get')!(_, e)
  })
  on('ui.invalidate', (_: any, e: any, next: any) => {
    seen.invalidates++
    return next(e)
  })
  const put = (value: Count) => beneath.get('state.set')!(undefined, { plugin: 'skyggn', key: 'gathered', value })
  if (kept) put(kept)
  // How far the machine's clock ran on while it slept, when no timer ran: added to what the harness's clock answers.
  let asleep = 0
  const { clock } = engine((name: string, ...rest: any[]) => {
    if (name !== 'clock.now') return on(name, ...rest)
    const answer = rest.pop()
    return on(name, ...rest, async (...asked: unknown[]) => ({ value: (await answer(...asked)).value + asleep }))
  })
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  let release = () => {}
  if (isHeld) {
    const open = new Promise<void>(resolve => { release = resolve })
    on('store.get', async () => {
      await open
      return { value: undefined }
    })
    on('store.set', () => ({ value: undefined }))
  } else store(on)
  const started = start($)
  if (!isHeld) await started
  return {
    seen, started, put,
    release: () => release(),
    count: () => state.valueOf('gathered') as Count | undefined,
    tick: () => clock.advance(SECOND),
    open: (minutes: number) => clock.advance(minutes * MINUTE),
    sleep: (ms: number) => {
      asleep += ms
    },
    clear: () => {
      id = 'T2'
      state.reset()
    },
  }
}
// One turn of the main loop: a request, unless `isEmpty`, and its end.
async function turn($: any, reason = 'answer', isEmpty = false) {
  if (!isEmpty) for await (const _ of $.turn.step({ turnId: 'main', index: 0, model: 'claude-opus-5-5', messageCount: 3 })) void _
  await $.turn.complete({ turnId: 'main', answer: '', durationMs: 1, isAborted: reason === 'aborted', reason })
}

test('the hours and the turns pass a reload', { timeoutMs: 30_000 }, async ($, on) => {
  const w = await gathering($, on, { kept: { minutes: 130, turns: 12 } })
  await w.tick()
  // What was kept is read, and nothing is written for it.
  expect(w.seen.counts).toEqual([])
  await turn($)
  await w.tick()
  expect(w.count()).toEqual({ minutes: 130, turns: 13 })
  // The next quarter of an hour is reached from what was kept.
  await w.open(5)
  expect(w.count()).toEqual({ minutes: 135, turns: 13 })
  expect(w.seen.counts.length).toBe(2)
})

test('a load whose first tick comes before the rest of its start keeps the hours and the turns', async ($, on) => {
  const w = await gathering($, on, { kept: { minutes: 130, turns: 12 }, isHeld: true })
  // A turn has ended by that tick, so this load has something of its own to write.
  await turn($)
  await w.tick()
  expect(w.count()).toEqual({ minutes: 130, turns: 12 })
  w.release()
  await w.started
  await turn($)
  await w.tick()
  expect(w.seen.counts).toEqual([{ minutes: 130, turns: 13 }])
})

test('the hours and the turns pass a /clear', { timeoutMs: 30_000 }, async ($, on) => {
  const w = await gathering($, on)
  await w.tick()
  for (let i = 0; i < 3; i++) await turn($)
  await w.open(16)
  expect(w.count()).toEqual({ minutes: 15, turns: 3 })
  w.clear()
  expect(w.count()).toBeUndefined()
  await w.tick()
  // Whole again at the next tick, with the minutes since the last quarter of an hour, too.
  expect(w.count()).toEqual({ minutes: 16, turns: 3 })
  await turn($)
  await w.tick()
  expect(w.count()).toEqual({ minutes: 16, turns: 4 })
})

test('a write never lowers what is kept, whoever wrote it', async ($, on) => {
  const w = await gathering($, on)
  await w.tick()
  // More hours stand there than this load knows of, and it has a turn of its own to write.
  await w.put({ minutes: 130, turns: 0 })
  await turn($)
  await w.tick()
  expect(w.count()).toEqual({ minutes: 130, turns: 1 })
})

test('a new session starts at nothing', async ($, on) => {
  const w = await gathering($, on)
  for (let i = 0; i < 5; i++) await w.tick()
  expect(w.seen.counts).toEqual([])
  await turn($)
  await w.tick()
  expect(w.seen.counts).toEqual([{ minutes: 0, turns: 1 }])
})

test('a gap of over a minute adds nothing', { timeoutMs: 30_000 }, async ($, on) => {
  const w = await gathering($, on)
  await w.tick()
  await w.open(14)
  // The machine sleeps for an hour, and then for a second more than a minute.
  for (const ms of [HOUR, MINUTE]) {
    w.sleep(ms)
    await w.tick()
  }
  expect(w.seen.counts).toEqual([])
  await w.open(1)
  expect(w.seen.counts).toEqual([{ minutes: 15, turns: 0 }])
})

test('a thread in which skyggn is turned off goes on counting its hours and its turns', { timeoutMs: 30_000 }, async ($, on) => {
  const w = await gathering($, on)
  await w.tick()
  for (let i = 0; i < 3; i++) await turn($)
  await w.tick()
  expect(w.count()).toEqual({ minutes: 0, turns: 3 })
  await command($, 'skyggn', 'off')
  await w.tick()
  for (let i = 0; i < 6; i++) await turn($)
  await w.open(31)
  // The thread was open all the while, so it is whole when skyggn is turned on again.
  expect(w.count()).toEqual({ minutes: 30, turns: 9 })
  await command($, 'skyggn', 'on')
  await w.tick()
  expect(w.count()).toEqual({ minutes: 30, turns: 9 })
})

test('a turn that was stopped counts, an agent\'s does not', async ($, on) => {
  const w = await gathering($, on)
  await turn($, 'aborted')
  await w.tick()
  expect(w.count()).toEqual({ minutes: 0, turns: 1 })
  await spawnReal($, 'a1')
  await stepReal($, 'a1')
  await end($, 'a1')
  await w.tick()
  // Nor does an end that no request came before.
  await turn($, 'answer', true)
  await w.tick()
  expect(w.seen.counts.length).toBe(1)
  await turn($)
  await w.tick()
  expect(w.count()).toEqual({ minutes: 0, turns: 2 })
})

test('several ticks before the rest of a start lower nothing of a count near its end, and what comes after goes on from it', async ($, on) => {
  const w = await gathering($, on, { kept: { minutes: 460, turns: 91 }, isHeld: true })
  await turn($)
  for (let i = 0; i < 3; i++) await w.tick()
  expect(w.seen.counts).toEqual([])
  w.release()
  await w.started
  await w.tick()
  expect(w.count()).toEqual({ minutes: 460, turns: 91 })
  // The one turn of this load is among the 91 that were kept.
  for (let i = 0; i < 2; i++) await turn($)
  await w.tick()
  expect(w.seen.counts).toEqual([{ minutes: 460, turns: 93 }])
})

test('a machine that slept three times in the middle of a quarter of an hour adds none of it; a tick that came late counts, and a clock set back adds and takes nothing', { timeoutMs: 30_000 }, async ($, on) => {
  const w = await gathering($, on)
  await w.tick()
  for (let i = 0; i < 3; i++) {
    await w.open(4)
    w.sleep(8 * HOUR)
    await w.tick()
  }
  expect(w.seen.counts).toEqual([])
  // Four times fifty seconds with no tick between: a busy machine is not one that slept. With the twelve minutes, over 15.
  for (let i = 0; i < 4; i++) {
    w.sleep(50 * SECOND)
    await w.tick()
  }
  expect(w.seen.counts).toEqual([{ minutes: 15, turns: 0 }])
  w.sleep(-HOUR)
  await w.tick()
  await w.open(1)
  expect(w.seen.counts.length).toBe(1)
  // Reached: it goes on counting from there, and the next quarter is whole at its time.
  await w.open(15)
  expect(w.seen.counts.at(-1)).toEqual({ minutes: 30, turns: 0 })
})

test('agents that end add no turn, one that ends amid a main turn among them', async ($, on) => {
  const w = await gathering($, on)
  await w.tick()
  for (const id of ['a1', 'a2', 'a3', 'a4']) {
    await spawnReal($, id)
    await stepReal($, id)
  }
  for await (const _ of $.turn.step({ turnId: 'main', index: 0, model: 'claude-opus-5-5', messageCount: 3 })) void _
  for (const id of ['a1', 'a2', 'a3']) await end($, id)
  await w.tick()
  expect(w.seen.counts).toEqual([])
  await turn($, 'aborted', true)
  await end($, 'a4')
  await turn($, 'answer', true)
  await w.tick()
  expect(w.seen.counts).toEqual([{ minutes: 0, turns: 1 }])
})

test('a turn that ends between a /clear and the next tick is kept, with all before it, and so once more at a second one', async ($, on) => {
  const w = await gathering($, on)
  await w.tick()
  for (let i = 0; i < 8; i++) await turn($)
  await w.tick()
  w.clear()
  await turn($)
  await w.tick()
  expect(w.count()).toEqual({ minutes: 0, turns: 9 })
  w.clear()
  expect(w.count()).toBeUndefined()
  await w.tick()
  expect(w.count()).toEqual({ minutes: 0, turns: 9 })
})

test('the hours and the turns have 31 steps at the most, so the number a layer is told stays under 1,024', () => {
  const told = (minutes: number, turns: number) => packedOf({ minutes, turns })
  // A step of the hours is 15 minutes, one of the turns three turns: the 31st step of each, and what would be the 32nd.
  expect([told(464, 0), told(465, 0), told(480, 0)]).toEqual([30 * 32, 31 * 32, 31 * 32])
  expect([told(0, 92), told(0, 93), told(0, 96)]).toEqual([30, 31, 31])
  expect([told(465, 93), told(480, 96), told(6000, 1000)]).toEqual([1023, 1023, 1023])
})

test('the write draws neither the pane nor the band', async ($, on) => {
  const w = await gathering($, on)
  const pane = await $.ui.mount(paneOn('terminal'))
  const band = await $.ui.mount(bandOn('terminal'))
  const ticked = async () => {
    const before = w.seen.cardReads
    await w.tick()
    for (const drawn of [pane, band]) await drawn.drawn()
    return w.seen.cardReads - before
  }
  await ticked()
  const idle = await ticked()
  await turn($)
  for (const drawn of [pane, band]) await drawn.drawn()
  const drawn = w.seen.invalidates
  expect(w.seen.counts).toEqual([])
  expect(await ticked()).toBe(idle)
  // Reached: that tick wrote it.
  expect(w.seen.counts).toEqual([{ minutes: 0, turns: 1 }])
  expect(w.seen.invalidates).toBe(drawn)
  for (const each of [pane, band]) await each.unmount()
})
