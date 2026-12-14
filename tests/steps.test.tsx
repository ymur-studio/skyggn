// Every step that needs nothing runs here, on each surface it means something on. The test
// names are what scripts/ci.sh counts, so a step only reads as validated if its test passed.
import { expect, test } from 'claude-code/testing'

import { DONE_GROUP, SCENARIOS, STEPS, demoTasks, eyeChecks, judge, readTree, scenarioById, stepById, surfacesOf, uiAct } from '../mod/hooks/scenarios'
import type { Act, Check } from '../mod/hooks/scenarios'
import { bandOn, command, drive, engine, keyed, paneOn, readings, start } from './harness'

for (const step of STEPS.filter(s => s.needs === 'none')) {
  for (const surface of surfacesOf(step)) {
    test(`step ${step.id} [${surface}]`, { options: step.options ?? {} }, async ($, on) => {
      const { world } = engine(on)
      await start($, surface)
      const pane = await $.ui.mount(paneOn(surface))
      const band = await $.ui.mount(bandOn(surface))
      for (const act of step.run) await drive($, pane, act, band)

      const seen = await readings(pane, band)
      expect(judge(step.check, seen.pane, seen.band, surface).filter(v => !v.ok)).toEqual([])

      // Nothing a step does may leave the mod, on any step.
      expect(world.stops).toEqual([])
      expect(world.sent).toEqual([])
      expect(world.views).toEqual([])
      expect(world.spawns).toBe(0)
      expect(world.steps).toBe(0)
      await pane.unmount()
      await band.unmount()
    })
  }
}

// A step whose checks all hold with nothing done says nothing of what it ran. Only the steps
// that end on the empty pane may: there, the pane as a session finds it is what they expect.
const ENDS_EMPTY = ['demo-off', 'demo-pick-off', 'empty-doors', 'empty-terminal', 'empty-desktop']

for (const surface of ['terminal', 'desktop'] as const) {
  test(`no step passes on a pane where nothing was done, but the ones that end on the empty pane [${surface}]`, async ($, on) => {
    engine(on)
    await start($, surface)
    const pane = await $.ui.mount(paneOn(surface))
    const band = await $.ui.mount(bandOn(surface))
    const seen = await readings(pane, band)
    const here = STEPS.filter(s => s.needs === 'none' && surfacesOf(s).includes(surface))
    const passed = here.filter(s => judge(s.check, seen.pane, seen.band, surface).every(v => v.ok)).map(s => s.id)
    expect(passed).toEqual(ENDS_EMPTY.filter(id => here.some(s => s.id === id)))
    await pane.unmount()
    await band.unmount()
  })
}

test('an act on a question or on the finished group presses a key the pane draws', async ($, on) => {
  const { world } = engine(on)
  await start($)
  const pane = await $.ui.mount(paneOn('terminal'))
  const keys = async () => readTree(await pane.drawn()).keys
  // A stop's question is keyed by what it asks about, an agent, a workflow or a task, and so is its cancel.
  const asks: [string, Act[], Act, string][] = [
    ['nested', [{ do: 'open', id: 'demo-plan' }, { do: 'ask-stop', id: 'demo-plan' }], { do: 'cancel-stop', id: 'demo-plan' }, 'an-demo-plan'],
    ['workflow', [{ do: 'open', id: 'demo-run-audit' }, { do: 'ask-stop-all', id: 'demo-run-audit' }], { do: 'cancel-stop', id: 'demo-run-audit' }, 'rn-demo-run-audit'],
    ['workflow', [{ do: 'open', id: 'demo-run-audit' }, { do: 'open', id: 'demo-wf-3' }, { do: 'ask-stop-all-from', id: 'demo-wf-3' }], { do: 'cancel-stop', id: 'demo-wf-3' }, 'an-demo-wf-3'],
    ['background', [{ do: 'ask-stop-task', id: 'demo-task-dev' }], { do: 'cancel-stop', id: 'demo-task-dev' }, 'tn-demo-task-dev'],
  ]
  for (const [scenario, ask, cancel, key] of asks) {
    await drive($, pane, { do: 'demo', scenario })
    for (const act of ask) await drive($, pane, act)
    expect(uiAct(cancel), key).toEqual({ press: key })
    expect(await keys(), key).toContain(key)
    await drive($, pane, cancel)
    expect(await keys(), key).not.toContain(key)
  }

  // The yes of a workflow's question asked on an agent's row is that agent's, and stops the workflow.
  await drive($, pane, { do: 'demo', scenario: 'workflow' })
  for (const act of [{ do: 'open', id: 'demo-run-audit' }, { do: 'open', id: 'demo-wf-3' }, { do: 'ask-stop-all-from', id: 'demo-wf-3' }, { do: 'confirm-stop-all-from', id: 'demo-wf-3' }] as Act[]) await drive($, pane, act)
  expect(uiAct({ do: 'confirm-stop-all-from', id: 'demo-wf-3' })).toEqual({ press: 'ay-demo-wf-3' })
  expect(await pane.find({ type: 'Text', text: '4/4 ✕1' })).toBeDefined()
  expect(await keys()).not.toContain('ay-demo-wf-3')

  // The finished group folds like a row, under a key of its own.
  await drive($, pane, { do: 'demo', scenario: 'failed' })
  expect(uiAct({ do: 'open', id: DONE_GROUP })).toEqual({ press: 'done-toggle' })
  expect(await keys()).not.toContain('ao-demo-lint')
  await drive($, pane, { do: 'open', id: DONE_GROUP })
  expect(await keys()).toContain('ao-demo-lint')
  await drive($, pane, { do: 'open', id: DONE_GROUP })
  expect(await keys()).not.toContain('ao-demo-lint')

  expect([world.tools, world.stops, world.sent, world.views]).toEqual([[], [], [], []])
  await pane.unmount()
})

test('the list is well formed', () => {
  const ids = STEPS.map(s => s.id)
  expect(new Set(ids).size).toBe(ids.length)
  for (const s of STEPS) {
    expect(s.explain.length > 0 && s.willDo.length > 0 && s.lookFor.length > 0, s.id).toBe(true)
    if (s.needs === 'none') expect(s.check.length > 0, `${s.id} needs a check`).toBe(true)
    else expect(Boolean(s.why), `${s.id} needs a why`).toBe(true)
    if (s.needs === 'real-agents') expect(Boolean(s.byHand), `${s.id} needs byHand`).toBe(true)
    for (const act of s.run) {
      if (act.do === 'demo') expect(scenarioById(act.scenario), `${s.id}: ${act.scenario}`).toBeDefined()
      expect(uiAct(act)).toBeDefined()
    }
  }
})

test('the walkthrough has 133 steps: 101 a machine runs, 22 for a person\'s eyes, 10 with real agents', () => {
  const count = (need: string) => STEPS.filter(s => s.needs === need).length
  expect(STEPS.length).toBe(133)
  expect([count('none'), count('human-eyes'), count('real-agents')]).toEqual([101, 22, 10])
  // Off and on again are for a person's eyes on both surfaces, with the look fold on Desktop, where its
  // turn off here stands.
  expect(stepById('eyes-off')?.surfaces).toBeUndefined()
  expect(stepById('eyes-off')?.lookFold).toBe(true)
  // The open button alone, and make default, are for a person's eyes on Desktop, each with the look fold.
  expect(stepById('eyes-open-button-idle')?.surfaces).toEqual(['desktop'])
  expect(stepById('eyes-open-button-idle')?.lookFold).toBe(true)
  expect(stepById('eyes-backdrop-make-default')?.surfaces).toEqual(['desktop'])
  expect(stepById('eyes-backdrop-make-default')?.lookFold).toBe(true)
  expect(stepById('eyes-backdrop-extras')?.surfaces).toEqual(['desktop'])
  expect(stepById('eyes-backdrop-extras')?.lookFold).toBe(true)
})

// The eye check of off: its run loads the demo alone and picks nothing in the look fold,
// whose picks are the person's; the backdrop is for the person to pick on Desktop, as the backdrop steps ask,
// and every word of it stands in the half for Desktop, so the half a terminal reads asks nothing of one. It
// ends with off picked, as those steps do, and says the backdrop needs 2.1.330.
test('the eye check of off: a run that picks nothing, its backdrop words Desktop\'s alone, and off picked at the end', () => {
  const step = stepById('eyes-off')!
  expect(step.run).toEqual([{ do: 'demo', scenario: 'mixed' }])
  expect(step.willDo).toBe('Loads the mixed demo.')
  expect(step.explain).toBe('/skyggn off hides skyggn in this thread: its row above the prompt and its backdrop go, and an open pane shows only the way back. /skyggn on brings it back. The backdrop needs Claude Code 2.1.330 or later.')
  const [terminal = '', desktop = '', ...more] = step.lookFor.split('On Desktop, ')
  expect(more).toEqual([])
  expect(terminal).toBe('Type /skyggn off: the row above the prompt goes, and the pane shows only skyggn is off in this thread and turn on. Press turn on: the demo and this check come back. ')
  expect(terminal).not.toMatch(/backdrop|aurora|▸ look|turn off here/)
  expect(desktop).toBe('open ▸ look and pick aurora in backdrop, then type /skyggn off: aurora goes with the row, and comes back at turn on. With ▸ look open, press turn off here at its foot: both go again, and turn on brings them back. Then pick off in backdrop: the app looks as it did before.')
})

// The open button's eye step, followed as its words say: the row above the prompt is the open
// button alone, and its press shows the look fold open in the pane, under the step's own card.
test('at the open button\'s eye check on Desktop, a press of open shows the look fold open under the check', { timeoutMs: 60_000 }, async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-walkthrough', 'eyes')
  const pane = await $.ui.mount(paneOn('desktop'))
  for (const step of eyeChecks('desktop')) {
    if (step.id === 'eyes-open-button-idle') break
    await pane.press({ key: 'eyes-skip' })
  }
  expect(stepById('eyes-open-button-idle')?.lookFor).toContain('Press open: the pane opens with its look fold open.')
  const band = await $.ui.mount(bandOn('desktop', 100))
  expect(await band.find({ key: 'skyggn-idle' })).toBeDefined()
  expect(await pane.find({ key: 'look-config' })).toBeUndefined()
  await band.press({ key: 'skyggn-open' })
  const tree = await pane.drawn()
  expect(keyed(tree, 'eyes-good')).toBeDefined()
  expect(keyed(tree, 'look-config')).toBeDefined()
  await band.unmount()
  await pane.unmount()
})

test('the long tool step says why a machine cannot run it in two short sentences, and nothing of the past', () => {
  const why = stepById('real-long-tool')?.why ?? ''
  const sentences = why.split(/(?<=\.) /)
  expect(sentences).toHaveLength(2)
  for (const sentence of sentences) expect(sentence.length <= 90, sentence).toBe(true)
  expect(why).not.toMatch(/\b(once|was|were|used to)\b/)
})

test('the list covers everything asked for', () => {
  const ids = STEPS.map(s => s.id).join(' ')
  for (const topic of ['band', 'hologram', 'row', 'tree', 'fail-', 'reveal', 'filter', 'sort', 'message', 'stop-', 'stop-all', 'clear', 'settings', 'empty-', 'foot-tour', 'demo-next']) {
    expect(ids.includes(topic), topic).toBe(true)
  }
  const statuses = SCENARIOS.flatMap(s => s.agents)
  expect(statuses.some(a => a.status === 'failed')).toBe(true)
  expect(statuses.some(a => a.quiet)).toBe(true)
  expect(statuses.some(a => a.parent)).toBe(true)
  expect(statuses.some(a => a.run)).toBe(true)
})

test('every fake id is marked as fake', () => {
  for (const s of SCENARIOS) {
    for (const a of s.agents) expect(a.id.startsWith('demo-'), a.id).toBe(true)
    for (const r of s.runs) expect(r.id.startsWith('demo-') && r.taskId.startsWith('demo-'), r.id).toBe(true)
    for (const t of s.tasks ?? []) expect(t.id.startsWith('demo-'), t.id).toBe(true)
  }
})

test('a check that fails says so', () => {
  const tree = { type: 'Box', children: [{ type: 'Text', children: ['5 live'] }, { type: 'Button', props: { key: 'b', label: 'go' } }] }
  const seen = readTree(tree)
  expect(judge([{ see: '^5 live$' }, { key: 'b' }, { hide: 'nope' }], seen, null).every(v => v.ok)).toBe(true)
  expect(judge([{ see: 'nope' }], seen, null)[0]?.ok).toBe(false)
  expect(judge([{ noKey: 'b' }], seen, null)[0]?.ok).toBe(false)
  expect(judge([{ hide: 'live' }], seen, null)[0]?.ok).toBe(false)
  expect(judge([{ order: ['b', 'missing'] }], seen, null)[0]?.ok).toBe(false)
  expect(judge([{ noKeyTwice: true }], seen, null)[0]?.ok).toBe(true)
  expect(judge([{ noKeyTwice: true }], readTree([tree, tree]), null)[0]).toEqual({ label: 'no key drawn twice: b', ok: false })
  expect(judge([{ noBand: true }], seen, seen)[0]).toEqual({ label: 'the band\'s figures down', ok: false })
  expect(judge([{ noBand: true }], seen, null)[0]).toEqual({ label: 'the band\'s figures down', ok: true })
})

test('a check named for one surface is judged there, and not at all on another', () => {
  const seen = readTree({ type: 'Box', children: [{ type: 'Text', children: ['2/4 ✕1'] }] })
  const checks: Check[] = [{ see: '^2/4 ✕1$', on: 'terminal' }, { see: '^2 of 4 · 1 failed$', on: 'desktop' }, { hide: 'nope' }]
  expect(judge(checks, seen, null, 'terminal').map(v => [v.label, v.ok])).toEqual([['shows /^2/4 ✕1$/ in pane', true], ['does not show /nope/ in pane', true]])
  expect(judge(checks, seen, null, 'desktop').map(v => v.ok)).toEqual([false, true])
  // Not told the surface, every check is judged: none is passed over unseen.
  expect(judge(checks, seen, null).map(v => v.ok)).toEqual([true, false, true])
})

// A person checking by eye is asked to see only what the check's run draws. A demo stands still, so a
// check that only loads demos asks for no step; one whose demos hold no background task asks for no
// chip; and no step names motion the pictures do not draw.
test('an eye check asks a person to see only what its run draws', () => {
  for (const step of STEPS.filter(s => s.needs === 'human-eyes')) {
    const demos = step.run.flatMap(act => (act.do === 'demo' ? [act.scenario] : []))
    const onlyDemos = demos.length > 0 && demos.length === step.run.length && step.byHand === undefined
    if (!onlyDemos) continue
    expect(`${step.explain} ${step.lookFor}`, step.id).not.toMatch(/\ba step\b|\bgrows (a|its) pillar\b/i)
    // What a person is asked to see: no step, and no pillar that grows or rises, where no agent works.
    expect(step.lookFor, step.id).not.toMatch(/\bsteps?\b|\bpillars?\b[^.]*\b(grows?|grown|rises?|risen)\b/i)
    const tasks = demos.reduce((n, id) => n + Object.keys(demoTasks(scenarioById(id)!, 0)).length, 0)
    if (tasks === 0) expect(step.lookFor, step.id).not.toMatch(/\bchips?\b/i)
  }
  for (const step of STEPS) expect(`${step.explain} ${step.willDo} ${step.lookFor}`, step.id).not.toMatch(/\b(pulses?|sparks?)\b/i)
})
