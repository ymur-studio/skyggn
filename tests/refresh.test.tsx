// How often the band and the pane are drawn again by the clock alone: at the refresh, only where
// something drawn has changed, and never while nothing runs. Events still draw at once, and tell
// the time the last refresh told.
import { expect, test } from 'claude-code/testing'

import { refreshEvery, shownTime } from '../mod/hooks/register'
import { bandOn, engine, keyed, laid, paneOn, spawnReal, start, stepReal } from './harness'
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
