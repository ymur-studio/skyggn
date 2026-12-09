// /skyggn off and the theme, on Claude Code 2.1.330 and later: off clears a theme of skyggn's in this
// thread, a pick's set still in flight at off is cleared when it answers, a resume kept off puts none
// back, on puts the thread's idea back where off took it or a start kept off put none back, and sets
// nothing over another mod's theme that off left, and the Backdrop hook passes on while off. The off reply names
// the backdrop only where that off cleared an idea of skyggn's. A reset of the state puts the thread's idea
// back at the poller's next tick, or, kept off, owes it to on, only where one of skyggn's stood or was owed, so
// nothing over another mod's theme; once the idea is set again, or another mod's backdrop is asked for, nothing
// is owed, and a set the engine refuses leaves what was owed, at a reset and at on. A theme call that does not
// answer holds no reply past its bound, and its answer counts when it comes. A reset into a conversation kept off clears an idea
// of skyggn's, as off does, and one into a conversation whose picks draw no idea clears it with nothing owed. The build gate runs
// this file only there; it type-checks on 2.1.318's types too: its theme fakes go through the untyped `on` of
// `themeFakes` alone.
import { expect, test } from 'claude-code/testing'

import { askedIds, backdropProps, command, engine, resettable, start, store } from './harness'

const KEY = 'look-picks-1'

// The theme's two calls, noted in order. With `isHeld`, the first set waits until the test lets it go,
// and says when it was reached. The next sets, as many as `counts.refused` holds, are refused; the next sets and
// clears, as many as `counts.lateSets` and `counts.lateClears` hold, answer only once the test calls `late`; `atClear`
// says when the first such clear was reached.
function themeFakes(on: any, isHeld = false) {
  const calls: string[] = []
  const counts = { refused: 0, lateSets: 0, lateClears: 0 }
  let late = () => {}
  const lateGate = new Promise<void>(resolve => {
    late = resolve
  })
  let release = () => {}
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  let reached = () => {}
  const atSet = new Promise<void>(resolve => {
    reached = resolve
  })
  let clearing = () => {}
  const atClear = new Promise<void>(resolve => {
    clearing = resolve
  })
  let isFirst = isHeld
  on('theme.set', async (_: any, e: any) => {
    calls.push(`set ${e.backdrop?.scene}`)
    if (isFirst) {
      isFirst = false
      reached()
      await held
    }
    if (counts.lateSets > 0) {
      counts.lateSets -= 1
      await lateGate
    }
    if (counts.refused > 0) {
      counts.refused -= 1
      throw new Error('refused')
    }
    return { value: { isDrawn: true } }
  })
  on('theme.clear', async () => {
    calls.push('clear')
    if (counts.lateClears > 0) {
      counts.lateClears -= 1
      clearing()
      await lateGate
    }
    return { value: { isDrawn: false } }
  })
  return { calls, release: () => release(), atSet, atClear, counts, late: () => late() }
}

// Whether skyggn's Backdrop draws its scene, or passes it on.
async function drawn($: any, scene: string, plugin = 'skyggn'): Promise<boolean> {
  const ui = await $.ui.mount({ plugin: 'skyggn', surface: 'desktop', component: 'Backdrop', requestId: 'backdrop', props: backdropProps(scene, plugin) })
  const svg = await ui.find({ type: 'Svg' })
  await ui.unmount()
  return svg !== undefined
}

// ---------- off and on with a backdrop set: skyggn's idea, or another mod's ----------

test('off clears the theme an idea of skyggn\'s set, and the Backdrop passes on; on sets the idea again and draws it', { options: { backdrop: 'aurora' }, timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  const theme = themeFakes(on)
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set aurora'])
  expect(await drawn($, 'aurora')).toBe(true)
  expect((await command($, 'skyggn', 'off')).text).toBe('off in this thread, its backdrop too. /skyggn on brings it back.')
  expect(theme.calls).toEqual(['set aurora', 'clear'])
  expect(await drawn($, 'aurora')).toBe(false)
  // Typed again, nothing more is sent.
  await command($, 'skyggn', 'off')
  expect(theme.calls).toEqual(['set aurora', 'clear'])
  await command($, 'skyggn', 'on')
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora'])
  expect(await drawn($, 'aurora')).toBe(true)
})

test('a resume of a thread kept off puts no theme back, and on puts its idea back', async ($, on) => {
  engine(on)
  store(on, { [KEY]: [['T1', { off: true, backdrop: 'plumb' }]] })
  askedIds(on, 'T1')
  const theme = themeFakes(on)
  await start($, 'desktop')
  expect(theme.calls).toEqual([])
  await command($, 'skyggn', 'on')
  expect(theme.calls).toEqual(['set plumb'])
})

test('off with no idea of skyggn\'s standing sends no clear, so another mod\'s backdrop stands', async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  const theme = themeFakes(on)
  await start($, 'desktop')
  // Another mod's Backdrop asked for: no idea of skyggn's stands from here.
  expect(await drawn($, 'its-own', 'other')).toBe(false)
  expect((await command($, 'skyggn', 'off')).text).toBe('off in this thread. /skyggn on brings it back.')
  expect(theme.calls).toEqual([])
})

// Off left another mod's backdrop standing; on must not then replace it with skyggn's.
test('off then on, with another mod\'s backdrop standing: off clears nothing, and on sets nothing over it', { options: { backdrop: 'aurora' } }, async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  const theme = themeFakes(on)
  await start($, 'desktop')
  // Presence first: the start set skyggn's idea.
  expect(theme.calls).toEqual(['set aurora'])
  // Another mod's theme set since: the engine asks for its Backdrop.
  expect(await drawn($, 'its-own', 'other')).toBe(false)
  await command($, 'skyggn', 'off')
  expect(theme.calls).toEqual(['set aurora'])
  await command($, 'skyggn', 'on')
  expect(theme.calls).toEqual(['set aurora'])
})

// The start's wait has a bound (acts.ts, 3 s): the usage may be asked before a slow read of the picks
// answers, but the backdrop is put back only once it has, so a thread kept off gets none.
test('a resume kept off whose read of the picks has no answer by its bound is given up, as a refused one is: the start puts its idea back, and the late answer changes nothing', { options: { backdrop: 'aurora' } }, async ($, on) => {
  const { clock } = engine(on)
  const held: Record<string, unknown> = { [KEY]: [['T1', { off: true }]] }
  let release = () => {}
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  let reached = () => {}
  const atGate = new Promise<void>(resolve => {
    reached = resolve
  })
  on('store.get', async (_: any, e: any) => {
    const value = held[e.key]
    if (e.key === KEY) {
      reached()
      await gate
    }
    return { value }
  })
  on('store.set', () => ({ value: undefined }))
  askedIds(on, 'T1')
  const theme = themeFakes(on)
  const started = start($, 'desktop')
  await atGate
  await clock.advance(2999)
  expect(theme.calls).toEqual([])
  await clock.advance(1)
  await started
  expect(theme.calls).toEqual(['set aurora'])
  release()
  await clock.settle()
  expect(theme.calls).toEqual(['set aurora'])
  expect(await drawn($, 'aurora')).toBe(true)
  expect((await command($, 'skyggn', 'on')).text).toBe('already on in this thread.')
})

// ---------- a set in flight ----------

test('off while the start\'s set is in flight: cleared when it answers, and on sets the idea again', { options: { backdrop: 'aurora' } }, async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  const theme = themeFakes(on, true)
  const started = start($, 'desktop')
  await theme.atSet
  await command($, 'skyggn', 'off')
  theme.release()
  await started
  expect(theme.calls).toEqual(['set aurora', 'clear'])
  await command($, 'skyggn', 'on')
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora'])
})

test('off then on, both while the start\'s set is in flight: no clear, and the idea stands', { options: { backdrop: 'aurora' } }, async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  const theme = themeFakes(on, true)
  const started = start($, 'desktop')
  await theme.atSet
  await command($, 'skyggn', 'off')
  await command($, 'skyggn', 'on')
  theme.release()
  await started
  expect(theme.calls.includes('clear')).toBe(false)
  expect(theme.calls.at(-1)).toBe('set aurora')
  expect(await drawn($, 'aurora')).toBe(true)
})

// What off took is put back once at on; a second off that took nothing owes nothing, so a second on sets nothing over another mod's backdrop.
test('off and on put aurora back; then another mod\'s backdrop, off and on again: nothing set over it', { options: { backdrop: 'aurora' } }, async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  const theme = themeFakes(on)
  await start($, 'desktop')
  await command($, 'skyggn', 'off')
  await command($, 'skyggn', 'on')
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora'])
  expect(await drawn($, 'its-own', 'other')).toBe(false)
  await command($, 'skyggn', 'off')
  await command($, 'skyggn', 'on')
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora'])
})

// A demo or the tour started while off puts back what off took, once.
for (const how of ['demo', 'walkthrough'] as const) {
  test(`off, then ${how} started: aurora put back once`, { options: { backdrop: 'aurora' } }, async ($, on) => {
    engine(on)
    store(on)
    askedIds(on)
    const theme = themeFakes(on)
    await start($, 'desktop')
    await command($, 'skyggn', 'off')
    if (how === 'demo') await command($, 'skyggn-demo', 'mixed')
    else await command($, 'skyggn-walkthrough', '')
    expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora'])
  })
}

// ---------- a reset of the state ----------

test('a reset of the state while on sets the thread\'s idea again at the next tick; one while off sets nothing, and on puts the idea back', { options: { backdrop: 'aurora' } }, async ($, on) => {
  const { clock } = engine(on)
  store(on)
  const state = resettable(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  const theme = themeFakes(on)
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set aurora'])
  id = 'T2'
  state.reset()
  await clock.advance(1000)
  expect(theme.calls).toEqual(['set aurora', 'set aurora'])
  expect(await drawn($, 'aurora')).toBe(true)
  await command($, 'skyggn', 'off')
  expect(theme.calls).toEqual(['set aurora', 'set aurora', 'clear'])
  id = 'T3'
  state.reset()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(theme.calls).toEqual(['set aurora', 'set aurora', 'clear'])
  expect(await drawn($, 'aurora')).toBe(false)
  expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
  expect(theme.calls).toEqual(['set aurora', 'set aurora', 'clear', 'set aurora'])
})

test('a reset of the state with another mod\'s backdrop standing sets nothing over it, off or on', { options: { backdrop: 'eitr' } }, async ($, on) => {
  const { clock } = engine(on)
  store(on)
  const state = resettable(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  const theme = themeFakes(on)
  await start($, 'desktop')
  // Presence first: the start set skyggn's idea.
  expect(theme.calls).toEqual(['set eitr'])
  // Another mod's theme set since: the engine asks for its Backdrop.
  expect(await drawn($, 'its-own', 'other')).toBe(false)
  id = 'T2'
  state.reset()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(theme.calls).toEqual(['set eitr'])
  // Off and a reset, then on: nothing was owed, so on sets nothing either.
  await command($, 'skyggn', 'off')
  id = 'T3'
  state.reset()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
  expect(theme.calls).toEqual(['set eitr'])
})

for (const way of ['on', 'a resume of a conversation kept on'] as const) {
  test(`another mod's backdrop asked for while off leaves nothing owed: ${way} sets nothing over it`, { options: { backdrop: 'aurora' } }, async ($, on) => {
    const { clock } = engine(on)
    store(on, { [KEY]: [['R1', { palette: 'warm' }]] })
    const state = resettable(on)
    let id = 'T1'
    on('session.id', () => ({ value: id }))
    const theme = themeFakes(on)
    await start($, 'desktop')
    await command($, 'skyggn', 'off')
    expect(theme.calls).toEqual(['set aurora', 'clear'])
    // Another mod's theme goes up while off: the engine asks for its Backdrop.
    expect(await drawn($, 'its-own', 'other')).toBe(false)
    if (way === 'on') {
      expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
    } else {
      id = 'R1'
      state.reset()
      for (let i = 0; i < 2; i++) await clock.advance(1000)
      expect(state.valueOf('chosen')).toEqual({ palette: 'warm' })
    }
    expect(theme.calls).toEqual(['set aurora', 'clear'])
  })
}

for (const way of ['a /clear', 'off and on'] as const) {
  test(`once a reset has put skyggn's idea back, nothing is owed: after another mod's backdrop, ${way} sets nothing over it`, { options: { backdrop: 'aurora' } }, async ($, on) => {
    const { clock } = engine(on)
    store(on, { [KEY]: [['R1', { palette: 'warm' }]] })
    const state = resettable(on)
    let id = 'T1'
    on('session.id', () => ({ value: id }))
    const theme = themeFakes(on)
    await start($, 'desktop')
    await command($, 'skyggn', 'off')
    // A resume of a conversation kept on puts back the idea off took.
    id = 'R1'
    state.reset()
    for (let i = 0; i < 2; i++) await clock.advance(1000)
    expect(state.valueOf('chosen')).toEqual({ palette: 'warm' })
    expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora'])
    expect(await drawn($, 'its-own', 'other')).toBe(false)
    if (way === 'a /clear') {
      id = 'T3'
      state.reset()
      for (let i = 0; i < 2; i++) await clock.advance(1000)
    } else {
      await command($, 'skyggn', 'off')
      await command($, 'skyggn', 'on')
    }
    expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora'])
  })
}

test('a reset into a resumed conversation kept off, with skyggn\'s idea standing, clears it as off does, and on sets it again', { options: { backdrop: 'aurora' } }, async ($, on) => {
  const { clock } = engine(on)
  store(on, { [KEY]: [['R1', { off: true }]] })
  const state = resettable(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  const theme = themeFakes(on)
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set aurora'])
  id = 'R1'
  state.reset()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ off: true })
  expect(theme.calls).toEqual(['set aurora', 'clear'])
  expect(await drawn($, 'aurora')).toBe(false)
  expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora'])
})

test('a reset into a resumed conversation whose picks draw no idea, with skyggn\'s idea standing, clears it with nothing owed: off names no backdrop, and on sets none', { options: { backdrop: 'aurora' } }, async ($, on) => {
  const { clock } = engine(on)
  store(on, { [KEY]: [['R1', { backdrop: 'off' }]] })
  const state = resettable(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  const theme = themeFakes(on)
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set aurora'])
  id = 'R1'
  state.reset()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ backdrop: 'off' })
  expect(theme.calls).toEqual(['set aurora', 'clear'])
  expect(await drawn($, 'aurora')).toBe(false)
  expect((await command($, 'skyggn', 'off')).text).toBe('off in this thread. /skyggn on brings it back.')
  expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
  expect(theme.calls).toEqual(['set aurora', 'clear'])
})

test('/skyggn off typed after a reset into a resumed conversation kept on, from a thread kept off, names the backdrop the turn put back and cleared', { options: { backdrop: 'aurora' } }, async ($, on) => {
  engine(on)
  store(on, { [KEY]: [['R1', { palette: 'warm' }]] })
  const state = resettable(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  const theme = themeFakes(on)
  await start($, 'desktop')
  expect((await command($, 'skyggn', 'off')).text).toBe('off in this thread, its backdrop too. /skyggn on brings it back.')
  expect(theme.calls).toEqual(['set aurora', 'clear'])
  id = 'R1'
  state.reset()
  // Typed before the poller's next tick: the turn loads that conversation's own first, which puts the idea back.
  expect((await command($, 'skyggn', 'off')).text).toBe('off in this thread, its backdrop too. /skyggn on brings it back.')
  expect(state.valueOf('chosen')).toEqual({ palette: 'warm', off: true })
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora', 'clear'])
})

test('a put-back at a reset whose set the engine refuses stays owed: off, then on, sets the idea', { options: { backdrop: 'aurora' } }, async ($, on) => {
  const { clock } = engine(on)
  store(on, { [KEY]: [['R1', { palette: 'warm' }]] })
  const state = resettable(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  const theme = themeFakes(on)
  await start($, 'desktop')
  await command($, 'skyggn', 'off')
  expect(theme.calls).toEqual(['set aurora', 'clear'])
  theme.counts.refused = 1
  id = 'R1'
  state.reset()
  for (let i = 0; i < 2; i++) await clock.advance(1000)
  expect(state.valueOf('chosen')).toEqual({ palette: 'warm' })
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora'])
  expect((await command($, 'skyggn', 'off')).text).toBe('off in this thread. /skyggn on brings it back.')
  expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora', 'set aurora'])
  expect(await drawn($, 'aurora')).toBe(true)
})

// ---------- a theme call that does not answer, or is refused, at a turn ----------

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

test('/skyggn off whose clear does not answer replies at the bound and names the backdrop; the clear counts from its send, so on sets the idea again', { options: { backdrop: 'aurora' } }, async ($, on) => {
  const { clock } = engine(on)
  store(on)
  askedIds(on)
  const theme = themeFakes(on)
  await start($, 'desktop')
  theme.counts.lateClears = 1
  expect(await timed(clock, command($, 'skyggn', 'off'))).toEqual({ text: 'off in this thread, its backdrop too. /skyggn on brings it back.', seconds: 3 })
  expect(theme.calls).toEqual(['set aurora', 'clear'])
  expect(await drawn($, 'aurora')).toBe(false)
  expect(await timed(clock, command($, 'skyggn', 'on'))).toEqual({ text: 'on again in this thread.', seconds: 0 })
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora'])
  theme.late()
  await clock.settle()
  expect(await drawn($, 'aurora')).toBe(true)
})

test('/skyggn on whose put-back set does not answer replies at the bound; the set that answers later counts as drawn, and off then clears it', { options: { backdrop: 'aurora' } }, async ($, on) => {
  const { clock } = engine(on)
  store(on)
  askedIds(on)
  const theme = themeFakes(on)
  await start($, 'desktop')
  await command($, 'skyggn', 'off')
  theme.counts.lateSets = 1
  expect(await timed(clock, command($, 'skyggn', 'on'))).toEqual({ text: 'on again in this thread.', seconds: 3 })
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora'])
  theme.late()
  await clock.settle()
  expect(await drawn($, 'aurora')).toBe(true)
  expect((await command($, 'skyggn', 'off')).text).toBe('off in this thread, its backdrop too. /skyggn on brings it back.')
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora', 'clear'])
})

test('a put-back at /skyggn on whose set the engine refuses stays owed: off, then on, sets the idea again', { options: { backdrop: 'aurora' } }, async ($, on) => {
  engine(on)
  store(on)
  askedIds(on)
  const theme = themeFakes(on)
  await start($, 'desktop')
  await command($, 'skyggn', 'off')
  theme.counts.refused = 1
  expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora'])
  expect((await command($, 'skyggn', 'off')).text).toBe('off in this thread. /skyggn on brings it back.')
  expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora', 'set aurora'])
  expect(await drawn($, 'aurora')).toBe(true)
})

test('/skyggn off typed after a /clear and before the poller\'s next tick, with skyggn\'s idea standing, names the backdrop the reset\'s load cleared for it', { options: { backdrop: 'aurora' } }, async ($, on) => {
  engine(on)
  const seen = store(on)
  const state = resettable(on)
  let id = 'T1'
  on('session.id', () => ({ value: id }))
  const theme = themeFakes(on)
  await start($, 'desktop')
  expect(theme.calls).toEqual(['set aurora'])
  id = 'T2'
  state.reset()
  // No tick has run: the turn loads the thread's picks first, its own off among them, which clears the idea.
  expect((await command($, 'skyggn', 'off')).text).toBe('off in this thread, its backdrop too. /skyggn on brings it back.')
  expect(state.valueOf('chosen')).toEqual({ off: true })
  expect(theme.calls).toEqual(['set aurora', 'clear'])
  expect(seen.held[KEY]).toEqual([['T2', { off: true }]])
  expect((await command($, 'skyggn', 'on')).text).toBe('on again in this thread.')
  expect(theme.calls).toEqual(['set aurora', 'clear', 'set aurora'])
})

// A turn's keeping that begins once a reset since its id was asked is loaded again writes the thread's picks as this
// load held them at that reset under that id, never the state as it reads it then, which is another conversation's.
for (const into of ['a resume of another conversation the store keeps', 'a /clear'] as const) {
  test(`/skyggn off typed in T1, and ${into} loaded again while the off's theme clear is out: T1 keeps its own picks with the off`, { options: { backdrop: 'aurora' } }, async ($, on) => {
    const { clock } = engine(on)
    const isResume = into.startsWith('a resume')
    const seen = store(on, { [KEY]: isResume ? [['C1', { palette: 'ember' }], ['T1', { palette: 'lit' }]] : [['T1', { palette: 'lit' }]] })
    const state = resettable(on)
    let id = 'T1'
    on('session.id', () => ({ value: id }))
    const theme = themeFakes(on)
    await start($, 'desktop')
    await clock.settle()
    expect(state.valueOf('chosen')).toEqual({ palette: 'lit' })
    theme.counts.lateClears = 1
    let reply = ''
    void command($, 'skyggn', 'off').then((r: any) => {
      reply = String(r.text)
    })
    await theme.atClear
    id = isResume ? 'C1' : 'T2'
    state.reset()
    for (let i = 0; i < 2; i++) await clock.advance(1000)
    await clock.settle()
    theme.late()
    await clock.settle()
    for (let i = 0; i < 4; i++) await clock.advance(1000)
    await clock.settle()
    expect(reply.startsWith('off in this thread')).toBe(true)
    expect(Object.fromEntries(seen.held[KEY] as [string, unknown][])).toEqual(isResume ? Object.fromEntries([['C1', { palette: 'ember' }], ['T1', { palette: 'lit', off: true }]]) : Object.fromEntries([['T1', { palette: 'lit', off: true }], ['T2', { palette: 'lit', off: true }]]))
  })
}

// A turn typed while a reset's picks are owed asks its id in the conversation that reset began, and is kept there: a
// later reset loaded again before its keeping begins takes it the same way.
for (const then of ['a /clear', 'a resume of another conversation the store keeps'] as const) {
  test(`/skyggn off typed after a /clear whose read of the picks the store refused, its theme clear out across that /clear's load and then ${then}: the first /clear's conversation keeps the off, written last`, { options: { backdrop: 'aurora' } }, async ($, on) => {
    const { clock } = engine(on)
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
    const state = resettable(on)
    let id = 'T1'
    on('session.id', () => ({ value: id }))
    const theme = themeFakes(on)
    await start($, 'desktop')
    await clock.settle()
    expect(state.valueOf('chosen')).toEqual({ palette: 'lit' })
    // The /clear, seen first by the turn, whose own read of the picks the store refuses: the reset stays owed.
    id = 'T2'
    state.reset()
    refusals = 1
    theme.counts.lateClears = 1
    let reply = ''
    void command($, 'skyggn', 'off').then((r: any) => {
      reply = String(r.text)
    })
    await theme.atClear
    // Each load at the poller's next tick, both within the clear's bound.
    await clock.advance(1000)
    await clock.settle()
    expect(held[KEY]).toEqual([['C1', { palette: 'ember' }], ['T1', { palette: 'lit' }], ['T2', { palette: 'lit', off: true }]])
    const isResume = then.startsWith('a resume')
    id = isResume ? 'C1' : 'T3'
    state.reset()
    await clock.advance(1000)
    await clock.settle()
    theme.late()
    await clock.settle()
    for (let i = 0; i < 4; i++) await clock.advance(1000)
    await clock.settle()
    expect(reply.startsWith('off in this thread')).toBe(true)
    expect(held[KEY]).toEqual(isResume ? [['C1', { palette: 'ember' }], ['T1', { palette: 'lit' }], ['T2', { palette: 'lit', off: true }]] : [['C1', { palette: 'ember' }], ['T1', { palette: 'lit' }], ['T3', { palette: 'lit', off: true }], ['T2', { palette: 'lit', off: true }]])
  })
}
