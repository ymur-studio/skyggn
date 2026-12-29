// The walkthrough runs the same steps in the pane. Run and Skip, the result, and a person's say.
import { expect, test } from 'claude-code/testing'

import { eyeChecks, LOOK_FOLD, STEPS, stepById, surfacesOf } from '../mod/hooks/scenarios'
import type { Act } from '../mod/hooks/scenarios'
import type { Walk } from '../mod/types'
import { bandOn, command, drive, engine, paneOn, start } from './harness'
import { paneLayers } from './picture-layers'

const NONE = STEPS.filter(s => s.needs === 'none')

async function skipTo(ui: any, id: string) {
  for (const s of STEPS) {
    if (s.id === id) return
    await ui.press({ key: 'w-skip' })
  }
}

// A press and a draw for every step skipped on the way: too many for a busy machine in a test's usual five seconds.
const LONG = { timeoutMs: 30_000 }

test('a step explains itself, then offers Run and Skip', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  await start($)
  const answer = await command($, 'skyggn-walkthrough', 'all')
  expect(answer.text).toMatch(new RegExp(`${STEPS.length} steps`))
  const ui = await $.ui.mount(paneOn('terminal'))
  const first = STEPS[0]!
  expect(await ui.find({ type: 'Text', text: new RegExp(`Step 1 of ${STEPS.length}`) })).toBeDefined()
  expect((await ui.find({ key: 'w-run' }))).toBeDefined()
  expect((await ui.find({ key: 'w-skip' }))).toBeDefined()
  expect(await ui.find({ type: 'Text', text: first.explain })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: `Run will: ${first.willDo}` })).toBeDefined()
  await ui.unmount()
})

test('Run shows the result and what to look for', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-walkthrough', 'all')
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'w-run' })
  const first = STEPS[0]!
  expect(await ui.find({ type: 'Text', text: `${first.check.length} of ${first.check.length} checks passed` })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: `Look for: ${first.lookFor}` })).toBeDefined()
  await ui.press({ key: 'w-next' })
  expect(await ui.find({ type: 'Text', text: /Step 2 of/ })).toBeDefined()
  await ui.unmount()
})

test('its own words cannot pass a check', LONG, async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-walkthrough', 'all')
  const ui = await $.ui.mount(paneOn('terminal'))
  await skipTo(ui, 'demo-off')
  await ui.press({ key: 'w-run' })
  // The card above mentions DEMO; the step still passes because only the drawing beneath is read.
  const step = stepById('demo-off')!
  expect(await ui.find({ type: 'Text', text: `${step.check.length} of ${step.check.length} checks passed` })).toBeDefined()
  await ui.unmount()
})

test('a step for eyes asks a person, and a fail is kept', LONG, async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-walkthrough', 'all')
  const ui = await $.ui.mount(paneOn('desktop'))
  await skipTo(ui, 'eyes-colors')
  await ui.press({ key: 'w-run' })
  expect(await ui.find({ key: 'w-pass' })).toBeDefined()
  expect(await ui.find({ key: 'w-fail' })).toBeDefined()
  expect(await ui.find({ key: 'w-next' })).toBeUndefined()
  await ui.press({ key: 'w-fail' })
  for (let i = STEPS.findIndex(s => s.id === 'eyes-colors') + 1; i < STEPS.length; i++) await ui.press({ key: 'w-skip' })
  expect(await ui.find({ type: 'Text', text: /0 passed · 1 failed/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /✕ eyes-colors: marked failed by you/ })).toBeDefined()
  await ui.unmount()
})

test('a step for real agents starts nothing and says how to do it by hand', LONG, async ($, on) => {
  const { world } = engine(on)
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  await command($, 'skyggn-walkthrough', 'all')
  const ui = await $.ui.mount(paneOn('terminal'))
  await skipTo(ui, 'real-stop')
  await ui.press({ key: 'w-run' })
  expect(await ui.find({ type: 'Text', text: /^By hand: / })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /costs tokens/ })).toBeDefined()
  expect(await ui.find({ key: 'demo-off' })).toBeUndefined()
  expect(world.spawns + world.steps).toBe(0)
  expect(world.tools).toEqual([])
  await ui.unmount()
})

test('a skipped step never counts as a pass', LONG, async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-walkthrough', 'all')
  const ui = await $.ui.mount(paneOn('terminal'))
  for (const _ of STEPS) await ui.press({ key: 'w-skip' })
  expect(await ui.find({ type: 'Text', text: new RegExp(`0 passed · 0 failed · ${STEPS.length} skipped`) })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'A skipped step did not pass.' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /– band-counts: skipped by you/ })).toBeDefined()
  await ui.unmount()
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`every step can be walked, and agrees with CI [${surface}]`, { timeoutMs: 30_000 }, async ($, on) => {
    const { world } = engine(on)
    await start($, surface)
    await command($, 'skyggn-walkthrough', 'all')
    const ui = await $.ui.mount(paneOn(surface))
    for (const step of STEPS) {
      await ui.press({ key: 'w-run' })
      if (step.needs === 'none') await ui.press({ key: 'w-next' })
      else await ui.press({ key: 'w-pass' })
    }
    const offSurface = NONE.filter(s => s.surfaces && !s.surfaces.includes(surface)).length
    const passed = STEPS.length - offSurface
    const summary = await ui.find({ type: 'Text', text: /^Walkthrough done/ })
    expect(summary?.text).toBe(`Walkthrough done: ${passed} passed · 0 failed · ${offSurface} skipped`)
    expect(world.tools).toEqual([])
    expect(world.sent).toEqual([])
    expect(world.spawns + world.steps).toBe(0)
    await ui.unmount()
  })
}

// The steps that judge the empty pane, judged as a fresh session gives it, after a clear of a real agent
// has made the pane say that something has run.
const EMPTY_STEPS = ['demo-off', 'demo-pick-off', 'empty-doors', 'empty-terminal', 'empty-desktop', 'empty-demo']
for (const surface of ['terminal', 'desktop'] as const) {
  test(`the empty pane's steps pass after a clear of a real agent, which the pane outside the walkthrough still tells [${surface}]`, LONG, async ($, on) => {
    engine(on)
    await start($, surface)
    await $.agent.spawn({
      prompt: 'do r1', description: 'r1', subagentType: 'general-purpose', tool_use_id: 'tu',
      provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false,
    })
    await $.turn.complete({ turnId: 't-r1', agentId: 'r1', answer: '', durationMs: 1, isAborted: false, reason: 'answer' })
    await command($, 'skyggn-clear')
    const ui = await $.ui.mount(paneOn(surface))
    // Something has run: no door of the empty pane's own.
    expect(await ui.find({ key: 'empty-demo' })).toBeUndefined()
    await command($, 'skyggn-walkthrough', 'all')
    const ran: string[] = []
    for (const step of STEPS) {
      if (!EMPTY_STEPS.includes(step.id) || !surfacesOf(step).includes(surface)) {
        await ui.press({ key: 'w-skip' })
        continue
      }
      await ui.press({ key: 'w-run' })
      expect(await ui.find({ type: 'Text', text: `${step.check.length} of ${step.check.length} checks passed` }), step.id).toBeDefined()
      ran.push(step.id)
      await ui.press({ key: 'w-next' })
    }
    expect(ran).toEqual(EMPTY_STEPS.filter(id => surfacesOf(stepById(id)!).includes(surface)))
    // Ended, the pane tells again that something has run.
    await command($, 'skyggn-walkthrough', 'off')
    await command($, 'skyggn-demo', 'off')
    expect(await ui.find({ key: 'empty-demo' })).toBeUndefined()
    await ui.unmount()
  })
}

// The walkthrough judges the pane it is in. A terminal of 110 columns docks it at 39 cells, and
// the mod draws no narrower than 30.
for (const width of [30, 39, 60, 100]) {
  test(`every step passes in a terminal pane ${width} cells wide`, { timeoutMs: 30_000 }, async ($, on) => {
    engine(on)
    await start($, 'terminal')
    await command($, 'skyggn-walkthrough', 'all')
    const pane = paneOn('terminal')
    const ui = await $.ui.mount({ ...pane, props: { ...pane.props, bodyColumns: width } })
    for (const step of STEPS) {
      await ui.press({ key: 'w-run' })
      await ui.press({ key: step.needs === 'none' ? 'w-next' : 'w-pass' })
    }
    const failed = (await ui.findAll({ type: 'Text', text: /^✕ / })).map((t: { text: string }) => t.text)
    expect(failed).toEqual([])
    const offSurface = NONE.filter(s => s.surfaces && !s.surfaces.includes('terminal')).length
    expect((await ui.find({ type: 'Text', text: /^Walkthrough done/ }))?.text).toBe(`Walkthrough done: ${STEPS.length - offSurface} passed · 0 failed · ${offSurface} skipped`)
    await ui.unmount()
  })
}

// The walkthrough judges the pane's doors to the tour, so they are drawn under its card. A press
// on one must not start the tour in the walkthrough's place.
test('while the walkthrough is on, the doors to the tour stay drawn and a press on one changes nothing', async ($, on) => {
  engine(on)
  // Where the walkthrough stands, as the mod last wrote it, and how often it wrote.
  const kept = { walk: undefined as Walk | undefined, writes: 0 }
  on('state.set', { plugin: 'skyggn', key: 'walk' }, (_: any, e: any, next: any) => {
    kept.writes++
    // A tagged value crosses as { shape, value }.
    kept.walk = e.value.value
    return next(e)
  })
  await start($)
  await command($, 'skyggn-walkthrough', 'all')
  const ui = await $.ui.mount(paneOn('terminal'))

  // The empty pane's door, under the first card.
  expect(await ui.find({ key: 'empty-tour' })).toBeDefined()
  await ui.press({ key: 'empty-tour' })
  expect(await ui.find({ type: 'Text', text: new RegExp(`^Step 1 of ${STEPS.length} · `) })).toBeDefined()
  expect(await ui.find({ key: 'w-run' })).toBeDefined()
  expect(await ui.find({ key: 'tour-next' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /DEMO/ })).toBeUndefined()
  expect(kept.writes).toBe(1)

  // The foot's door, under the second card: the first step's demo is still up.
  await ui.press({ key: 'w-run' })
  await ui.press({ key: 'w-next' })
  const before = { ...kept }
  expect(before.walk).toMatchObject({ active: true, mode: 'all', index: 1, stage: 'intro', results: { [STEPS[0]!.id]: { result: 'pass' } } })
  expect(await ui.find({ key: 'foot-tour' })).toBeDefined()
  await ui.press({ key: 'foot-tour' })
  expect(kept).toEqual(before)
  expect(await ui.find({ type: 'Text', text: new RegExp(`^Step 2 of ${STEPS.length} · `) })).toBeDefined()
  expect(await ui.find({ key: 'tour-next' })).toBeUndefined()

  // Ended, the same door starts the tour again.
  await command($, 'skyggn-walkthrough', 'off')
  await command($, 'skyggn-demo', 'mixed')
  await ui.press({ key: 'foot-tour' })
  expect(await ui.find({ key: 'tour-next' })).toBeDefined()
  await ui.unmount()
})

test('ending the walkthrough leaves no demo behind', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-walkthrough', 'all')
  const ui = await $.ui.mount(paneOn('terminal'))
  await ui.press({ key: 'w-run' })
  await command($, 'skyggn-walkthrough', 'off')
  expect(await ui.find({ key: 'w-quit' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /DEMO/ })).toBeUndefined()
  const band = await $.ui.mount(bandOn('terminal'))
  expect(await band.find({ key: 'skyggn-band' })).toBeUndefined()
  await band.unmount()
  await ui.unmount()
})

// What the Desktop picture draws of the fold's three picture rows: its dashed lines, its floor
// flowing, and the dashed lines' tip, which names what a pillar counts.
async function rowsDrawn(ui: any): Promise<{ levels: boolean; flows: boolean; count: 'all' | 'fresh' }> {
  const { floor = '', picture, hover = '' } = await paneLayers(ui, { layered: true })
  return { levels: picture.includes('<g class="levels">'), flows: floor.includes('class="grid flow"'), count: hover.includes('cache reads left out') ? 'fresh' : 'all' }
}
const AS_BUILT = { levels: true, flows: true, count: 'all' }

test('a step\'s demo draws the pane\'s picture with its built-in rows whatever the fold holds, and the presses are drawn again once it ends', { timeoutMs: 60_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const ui = await $.ui.mount(paneOn('desktop'))
  const pressed: Act[] = [{ do: 'switch', what: 'scale', on: false }, { do: 'switch', what: 'fresh', on: true }, { do: 'switch', what: 'motion', on: false }]
  await drive($, ui, { do: 'open', id: LOOK_FOLD })
  for (const act of pressed) await drive($, ui, act)
  await drive($, ui, { do: 'open', id: LOOK_FOLD })
  // A demo loaded by hand draws what the person pressed.
  await command($, 'skyggn-demo', 'mixed')
  const own = await rowsDrawn(ui)
  expect(own).toMatchObject({ levels: false, flows: false })
  await command($, 'skyggn-demo', 'off')

  // Each step that judges the floor or the dashed lines passes, every one of its checks.
  for (const id of ['hologram-motion-live', 'legend-desktop', 'hologram-readout']) {
    const step = stepById(id)!
    await command($, 'skyggn-walkthrough', 'all')
    await skipTo(ui, id)
    await ui.press({ key: 'w-run' })
    expect(await ui.find({ type: 'Text', text: `${step.check.length} of ${step.check.length} checks passed` }), id).toBeDefined()
    expect(await rowsDrawn(ui), id).toEqual(AS_BUILT)
    await command($, 'skyggn-walkthrough', 'off')
  }

  // A stop of the tour and an eye check draw it the same.
  await command($, 'skyggn-walkthrough', '')
  await ui.press({ key: 'tour-next' })
  expect(await rowsDrawn(ui)).toEqual(AS_BUILT)
  await command($, 'skyggn-walkthrough', 'off')
  await command($, 'skyggn-walkthrough', 'eyes')
  const motion = eyeChecks('desktop').findIndex(step => step.id === 'eyes-hologram-motion')
  expect(motion > 0).toBe(true)
  for (let i = 0; i < motion; i++) await ui.press({ key: 'eyes-skip' })
  expect(await ui.find({ type: 'Text', text: stepById('eyes-hologram-motion')!.lookFor })).toBeDefined()
  expect(await rowsDrawn(ui)).toEqual(AS_BUILT)
  await command($, 'skyggn-walkthrough', 'off')

  // The demo gone, a demo loaded by hand draws the presses again, and the fold still says them.
  await command($, 'skyggn-demo', 'mixed')
  expect(await rowsDrawn(ui)).toEqual(own)
  await drive($, ui, { do: 'open', id: LOOK_FOLD })
  for (const key of ['look-scale-off', 'look-fresh-on', 'look-motion-off']) expect((await ui.find({ key }))?.props?.dimColor, key).toBeUndefined()
  await ui.unmount()
})

test('an eye check runs with its own options: the band\'s picture is drawn for the checks that look at it, with the option off', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  const ui = await $.ui.mount(paneOn('desktop'))
  await command($, 'skyggn-walkthrough', 'eyes')
  const checks = eyeChecks('desktop')
  for (const id of ['eyes-band-picture', 'eyes-hover-press']) {
    const at = checks.findIndex(step => step.id === id)
    expect(at > 0, id).toBe(true)
    expect(checks[at]!.options?.bandPicture, id).toBe(true)
  }
  const first = checks.findIndex(step => step.id === 'eyes-band-picture')
  for (let i = 0; i < first; i++) await ui.press({ key: 'eyes-skip' })
  const band = await $.ui.mount(bandOn('desktop', 83))
  expect(await band.find({ type: 'Svg' }), 'the band\'s picture under eyes-band-picture').toBeDefined()
  await command($, 'skyggn-walkthrough', 'off')
  await band.unmount()
  await ui.unmount()
})
