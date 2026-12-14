// The way in: a demo and the tour, one press from the pane. The tour is six stops set up on
// arrival, and nothing else. The checks for a person's eyes are the build's own, apart from it,
// and honest about what wasn't checked.
import { expect, mock, test } from 'claude-code/testing'

import { cells } from '../mod/hooks/register'
import { STEPS, TOUR, eyeChecks, readTree } from '../mod/hooks/scenarios'
import { BODY, bandOn, command, engine, keyed, laid, paneOn, spawnReal, stable, start } from './harness'
import type { World } from './harness'
import { paneLayers } from './picture-layers'

type Drawn = { type?: string; props?: Record<string, unknown>; children?: unknown[] }
type Surface = 'terminal' | 'desktop'

const SURFACES = ['terminal', 'desktop'] as const

const paneAt = (bodyColumns: number, surface: Surface = 'terminal') =>
  ({ plugin: 'skyggn', component: 'Pane', requestId: 'skyggn', surface, props: { ...BODY, bodyColumns, title: 'skyggn', placement: 'dock' } }) as const

// The session with the pane up, and the walkthrough command run with these arguments.
const walk_from = async ($: any, on: any, args: string, surface: Surface = 'desktop') => {
  const { world } = engine(on)
  await start($, surface)
  const answer = await command($, 'skyggn-walkthrough', args)
  const ui = await $.ui.mount(paneOn(surface))
  return { world, answer, ui }
}
const start_tour = ($: any, on: any, surface: Surface = 'desktop') => walk_from($, on, '', surface)

const keysOf = async (ui: any): Promise<string[]> => readTree(await ui.drawn()).keys
const textsOf = async (ui: any): Promise<string[]> => (await ui.findAll({ type: 'Text' })).map((t: { text: string }) => t.text)
const part = async (ui: any, key: string): Promise<Drawn | undefined> => keyed(await ui.drawn(), key) as Drawn | undefined
// The pane's lines, top to bottom, by key. A line with no key reads as ''.
const linesOf = async (ui: any): Promise<string[]> => ((((await ui.drawn()) as Drawn).children ?? []) as Drawn[]).map(el => String(el.props?.key ?? ''))
// The card a tour or a check draws above the pane: its lines, its buttons by key, and the row
// they share as the terminal lays it out.
const cardOf = async (ui: any) => {
  const card = await part(ui, 'walk')
  const lines = ((card?.children ?? []) as Drawn[]).filter(el => el.type === 'Text').map(laid)
  return { lines, keys: readTree(card).keys.filter(key => key !== 'walk' && !key.endsWith('-acts')), acts: laid(((card?.children ?? []) as Drawn[]).at(-1)) }
}

// Nothing a tour, a check or a door does may leave the mod.
function nothingLeft(world: World) {
  expect(world.tools).toEqual([])
  expect(world.stops).toEqual([])
  expect(world.sent).toEqual([])
  expect(world.views).toEqual([])
  expect(world.spawns + world.steps).toBe(0)
}

// ---------- the commands ----------

test('the same five commands: /skyggn opens the pane or turns it off here, /skyggn-walkthrough is the tour, /skyggn-grafana where records go', async ($, on) => {
  const specs: { name: string; description: string; argumentHint?: string }[] = []
  mock.clock(on, { now: 1_000_000 })
  on('command.register', (_: any, e: any) => {
    specs.push(e)
    return { value: { command: e.name } }
  })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  await start($)
  expect(specs.map(spec => spec.name)).toEqual(['skyggn', 'skyggn-clear', 'skyggn-demo', 'skyggn-walkthrough', 'skyggn-grafana'])
  const by = (name: string) => specs.find(spec => spec.name === name)
  expect(by('skyggn')).toMatchObject({ description: 'Open skyggn\'s pane, or turn it off in this thread', argumentHint: '[off|on|help]' })
  // It forgets ended tasks too, and says so.
  expect(by('skyggn-clear')?.description).toBe('Forget finished agents, workflows and ended tasks')
  expect(by('skyggn-walkthrough')).toMatchObject({ description: 'One-minute tour on fake agents. No model calls', argumentHint: '[eyes|all|off]' })
  // It answers at once, and takes nothing.
  expect(by('skyggn-grafana')).toMatchObject({ description: 'Where this session\'s records go, and whether they arrive', immediate: true })
  expect(by('skyggn-grafana')?.argumentHint).toBeUndefined()
  // The terminal has no hologram, so no command promises one.
  for (const spec of specs) expect(spec.description, spec.name).not.toMatch(/hologram/i)
})

// ---------- the tour ----------

test('the tour is the default, and its first stop is already set up', async ($, on) => {
  const { answer, ui } = await start_tour($, on)
  expect(answer.text).toMatch(/Tour started/)
  expect((await cardOf(ui)).lines[0]).toBe('1 of 6 · The band')
  // On this stop the band counts two failures before its open button. It names what needs you
  // only when that is one agent, so the card promises a button for it, and no name.
  expect((await cardOf(ui)).lines[1]).toBe('Above the prompt: what is live and done, and a button for what needs you.')
  const band = await $.ui.mount(bandOn('desktop'))
  expect((await band.find({ key: 'skyggn-need' }))?.props?.label).toBe('✕ 2 failed')
  expect((await band.find({ key: 'skyggn-open' }))?.props?.label).toBe('open')
  await band.unmount()
  expect(await ui.find({ type: 'Text', text: 'DEMO · fake agents' })).toBeDefined()
  expect(await ui.find({ key: 'ro-demo-run-audit' })).toBeDefined()
  // Next, and the way out: nothing to Run, and nowhere to go Back to yet. Next is the one
  // real button, marked as the one to press.
  expect((await cardOf(ui)).keys).toEqual(['tour-next', 'w-quit'])
  expect((await cardOf(ui)).acts).toBe('[ Next ]  end tour')
  expect(await part(ui, 'tour-next')).toMatchObject({ type: 'Button', props: { variant: 'primary', label: 'Next' } })
  expect((await part(ui, 'tour-next'))?.props?.plain).toBeUndefined()
  await ui.unmount()
})

test('the tour is six stops, and each stays to a sentence or two', () => {
  expect(TOUR).toHaveLength(6)
  expect(new Set(TOUR.map(stop => stop.id)).size).toBe(6)
  for (const stop of TOUR) {
    for (const say of [stop.say, stop.sayTerminal ?? '']) {
      expect(say.length <= 100, `${stop.id}: ${say.length}`).toBe(true)
      expect((say.match(/[.:] /g) ?? []).length <= 2, stop.id).toBe(true)
    }
    // Every stop sets itself up on a demo, so it has something to point at.
    expect(stop.run[0]).toMatchObject({ do: 'demo' })
  }
})

for (const surface of SURFACES) {
  test(`the tour counts to 6, ends with no eye card, and nothing leaves the mod [${surface}]`, { timeoutMs: 30_000 }, async ($, on) => {
    const { world, ui } = await start_tour($, on, surface)
    for (const [i, stop] of TOUR.entries()) {
      const card = await cardOf(ui)
      const title = (surface === 'terminal' && stop.titleTerminal) || stop.title
      expect(card.lines, stop.id).toEqual([`${i + 1} of 6 · ${title}`, (surface === 'terminal' && stop.sayTerminal) || stop.say])
      expect(card.keys, stop.id).toEqual(['tour-next', ...(i ? ['tour-back'] : []), 'w-quit'])
      expect(card.acts, stop.id).toBe(i ? '[ Next ]  Back  end tour' : '[ Next ]  end tour')
      // A stop is on fake agents, labeled so.
      expect(await ui.find({ type: 'Text', text: 'DEMO · fake agents' }), stop.id).toBeDefined()
      await ui.press({ key: 'tour-next' })
    }
    // The seventh card is the last: no check for the eyes follows it on any surface.
    const last = await cardOf(ui)
    expect(last.lines).toEqual(['Tour done'])
    expect(last.keys).toEqual(['tour-demo', 'w-quit'])
    expect(last.acts).toBe('[ see a demo ]  close')
    expect((await textsOf(ui)).filter(text => /Your check|looked good|not checked|Not checked/.test(text))).toEqual([])
    expect((await keysOf(ui)).filter(key => key.startsWith('eyes-'))).toEqual([])
    nothingLeft(world)
    expect(world.toasts).toEqual([])
    await ui.unmount()
  })
}

test('the last card stands over the person\'s own pane, and is the one door on it', { timeoutMs: 30_000 }, async ($, on) => {
  const { ui } = await start_tour($, on, 'terminal')
  for (const _ of TOUR) await ui.press({ key: 'tour-next' })
  // The demo is gone. On an empty pane the card's own buttons stand in for the pane's.
  expect(await linesOf(ui)).toEqual(['walk', ''])
  const [, pane] = (((await ui.drawn()) as Drawn).children ?? []) as Drawn[]
  expect(readTree(pane).keys).toEqual(['skyline', 'foot'])
  expect((await textsOf(ui)).filter(text => /DEMO/.test(text))).toEqual([])
  expect(await ui.find({ type: 'Text', text: 'No agents yet.' })).toBeDefined()
  expect(await part(ui, 'tour-demo')).toMatchObject({ type: 'Button', props: { variant: 'primary', label: 'see a demo' } })
  expect((await part(ui, 'tour-demo'))?.props?.plain).toBeUndefined()
  expect(await part(ui, 'w-quit')).toMatchObject({ type: 'Button', props: { plain: true, label: 'close' } })
  await ui.unmount()
})

test('see a demo, on the last card, ends the tour on the everything case', async ($, on) => {
  const { world, ui } = await start_tour($, on, 'terminal')
  for (const _ of TOUR) await ui.press({ key: 'tour-next' })
  await ui.press({ key: 'tour-demo' })
  expect(await part(ui, 'walk')).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'DEMO · fake agents' })).toBeDefined()
  expect((await ui.find({ key: 'demo-pick' }))?.props?.value).toBe('mixed')
  expect(await ui.find({ key: 'ro-demo-run-audit' })).toBeDefined()
  // The tour is one press away again, and so is every other case.
  expect(await ui.find({ key: 'foot-tour' })).toBeDefined()
  expect(await ui.find({ key: 'demo-next' })).toBeDefined()
  nothingLeft(world)
  await ui.unmount()
})

test('close, on the last card, leaves the pane as the tour found it', async ($, on) => {
  const { ui } = await start_tour($, on, 'terminal')
  for (const _ of TOUR) await ui.press({ key: 'tour-next' })
  await ui.press({ key: 'w-quit' })
  expect(await part(ui, 'walk')).toBeUndefined()
  expect((await textsOf(ui)).filter(text => /DEMO/.test(text))).toEqual([])
  expect(await ui.find({ key: 'empty-tour' })).toBeDefined()
  await ui.unmount()
})

test('during the tour the demo keeps its label, and every other door stands aside', async ($, on) => {
  const { ui } = await start_tour($, on)
  expect(await ui.find({ type: 'Text', text: 'DEMO · fake agents' })).toBeDefined()
  for (const key of ['demo-pick', 'demo-next', 'foot-tour', 'empty', 'empty-demo', 'empty-tour']) expect(await ui.find({ key }), key).toBeUndefined()
  // The foot is still there, with the legend's toggle and the version.
  expect(readTree(await part(ui, 'foot')).keys).toEqual(['foot', 'legend-toggle'])
  await ui.press({ key: 'w-quit' })
  expect(await ui.find({ key: 'demo-pick' })).toBeDefined()
  await ui.unmount()
})

test('Next and Back set each stop up', async ($, on) => {
  const { ui } = await start_tour($, on)
  await ui.press({ key: 'tour-next' })
  await ui.press({ key: 'tour-next' })
  expect((await cardOf(ui)).lines[0]).toBe('3 of 6 · Opening a row')
  expect(await ui.find({ key: 'ad-demo-plan' })).toBeDefined()
  await ui.press({ key: 'tour-back' })
  expect((await cardOf(ui)).lines[0]).toBe('2 of 6 · The hologram')
  expect(await ui.find({ key: 'ad-demo-plan' })).toBeUndefined()
  await ui.unmount()
})

test('Desktop is told about the hologram as it is drawn: hollow when finished, red if failed, and that hovering says more', async ($, on) => {
  const { ui } = await start_tour($, on, 'desktop')
  await ui.press({ key: 'tour-next' })
  const card = await cardOf(ui)
  expect(card.lines).toEqual(['2 of 6 · The hologram', 'A pillar per agent, hollow once finished, red if failed. Height is tokens, hover for details.'])
  // Two short sentences, and each thing they say is there to be seen under the card.
  expect(card.lines[1]?.split('. ')).toHaveLength(2)
  const { picture, hover = '' } = await paneLayers(ui, { layered: true })
  expect(hover.match(/class="pillar /g)).toHaveLength(10)
  // The finished ones are hollow and unlit, the failed ones red: each the color it says. A pillar's
  // state is in its tip, in the hover layer; its face is in the picture, the two drawn in one order.
  const states = [...hover.matchAll(/<g class="pillar depth-\d" id="pillar-\d+"><title>DEMO · [^<]*? · (running|quiet|done|failed|stopped|ended)(?: · spawned by [^<]*)?<\/title>/g)].map(m => m[1])
  const bodies = [...picture.matchAll(/<g class="body depth-\d">\s*<g opacity="[\d.]+">[^]*?<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+" fill="(#[0-9a-f]{6})" fill-opacity="([\d.]+)"[^>]*?( filter="url\(#glow\)")?\/>/g)]
  expect([states.length, bodies.length]).toEqual([10, 10])
  const faces = bodies.map((m, k) => ({ state: states[k], fill: m[1], opacity: Number(m[2]), lit: m[3] !== undefined }))
  for (const f of faces.filter(f => f.state === 'done')) expect(f.opacity < 0.05 && !f.lit, JSON.stringify(f)).toBe(true)
  for (const f of faces.filter(f => f.state !== 'done')) expect(f.opacity >= 0.18 && f.lit, JSON.stringify(f)).toBe(true)
  expect(faces.filter(f => f.state === 'failed').map(f => f.fill)).toEqual(['#ff6b81', '#ff6b81'])
  expect(faces.filter(f => f.state === 'done').length).toBe(3)
  // The ones named on a plate: each plate's tip, in the hover layer, over its name in the picture.
  expect([...hover.matchAll(/<g class="name-tip"><title>DEMO · ([^<]*?) · [^<]*? · (failed|quiet)(?: · spawned by [^<]*)?<\/title>/g)].map(m => `${m[1]} ${m[2]}`).sort()).toEqual(['Audit billing failed', 'Draft release notes quiet', 'Run test suite failed'])
  expect(picture.match(/<g class="name"><rect[^>]*\/><text[^>]*class="nm"/g)).toHaveLength(3)
  expect(hover).toContain('.pillar:hover .readout{display:inline}')
  await ui.unmount()
})

test('the fourth stop says where a failure, a spawned agent and a workflow\'s agents stand', async ($, on) => {
  const { ui } = await start_tour($, on, 'terminal')
  for (let i = 0; i < 3; i++) await ui.press({ key: 'tour-next' })
  expect((await cardOf(ui)).lines).toEqual(['4 of 6 · Agents and workflows', "A failure comes first. Spawned agents nest under their parent, a workflow's agents under its ⟁ row."])
  // As drawn beneath it: the workflow with a failure leads, opened on its agents, and a spawned agent stands under its parent.
  const rows = (await keysOf(ui)).filter(key => /^(ao|ro)-/.test(key))
  expect(rows.slice(0, 2)).toEqual(['ro-demo-run-audit', 'ao-demo-wf-2'])
  expect((await ui.find({ key: 'ao-demo-wf-1' }))?.props?.label).toBe('  ▸ Audit auth')
  expect((await ui.find({ key: 'ao-demo-schema' }))?.props?.label).toMatch(/^└ /)
  await ui.unmount()
})

test('the terminal is told about bars, not a hologram it cannot see', async ($, on) => {
  const { ui } = await start_tour($, on, 'terminal')
  await ui.press({ key: 'tour-next' })
  const card = await cardOf(ui)
  expect(card.lines[0]).toBe('2 of 6 · The bars')
  expect(card.lines[1]).toMatch(/^One bar per agent/)
  // The bars' colors, as the legend's key says them: the model's, the quiet one's and the failed one's, and dim once finished.
  expect(card.lines[1]).toMatch(/ color is model, quiet or failed; dim is finished\.$/)
  // No stop names a hologram where there is none.
  for (const stop of TOUR) expect(`${stop.titleTerminal ?? stop.title} ${stop.sayTerminal ?? stop.say}`, stop.id).not.toMatch(/hologram|pillar/i)
  await ui.unmount()
})

test('a stop\'s card fits the dock: its buttons on one row, its sentence in three lines', async ($, on) => {
  const { ui } = await start_tour($, on, 'terminal')
  for (const stop of TOUR) {
    const card = await cardOf(ui)
    expect(cells(card.acts) <= 39, card.acts).toBe(true)
    expect(cells(card.lines[0] ?? '') <= 39, stop.id).toBe(true)
    expect(Math.ceil(cells(card.lines[1] ?? '') / 39) <= 3, stop.id).toBe(true)
    await ui.press({ key: 'tour-next' })
  }
  await ui.unmount()
})

test('ending the tour leaves no demo behind', async ($, on) => {
  const { ui } = await start_tour($, on)
  await ui.press({ key: 'w-quit' })
  expect(await ui.find({ key: 'tour-next' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /DEMO/ })).toBeUndefined()
  await ui.unmount()
})

// A tour or an eye check stands on its demo. Ended by hand, the demo takes the card with it, so
// "on a demo, nothing is sent" never stands over real agents.
const ENDS = [
  ['end demo', (_: any, ui: any) => ui.press({ key: 'demo-off' })],
  ['/skyggn-demo off', ($: any) => command($, 'skyggn-demo', 'off')],
] as const

for (const surface of SURFACES) {
  for (const [how, end] of ENDS) {
    test(`${how} under the tour ends the tour too, and leaves the person's own pane [${surface}]`, async ($, on) => {
      const { world } = engine(on)
      await start($, surface)
      await spawnReal($, 'real-one')
      await command($, 'skyggn-walkthrough')
      const ui = await $.ui.mount(paneOn(surface))
      const at = TOUR.findIndex(stop => stop.id === 'tour-act')
      for (let i = 0; i < at; i++) await ui.press({ key: 'tour-next' })
      expect((await cardOf(ui)).lines[1]).toMatch(/Try them: on a demo, nothing is sent\.$/)
      expect(await ui.find({ key: 'ao-real-one' })).toBeUndefined()

      await end($, ui)
      // No card and no word of a demo over the real agent.
      expect(await part(ui, 'walk')).toBeUndefined()
      expect(await ui.find({ key: 'ao-real-one' })).toBeDefined()
      const seen = readTree(await ui.drawn())
      expect(seen.texts.filter(text => /DEMO|nothing is sent/.test(text))).toEqual([])
      expect(seen.svg.includes('DEMO')).toBe(false)
      // The tour is over, not hidden: the pane's doors are back, and off finds nothing on.
      expect(await ui.find({ key: 'foot-tour' })).toBeDefined()
      expect((await ui.find({ key: 'demo-pick' }))?.props?.value).toBe('off')
      expect((await command($, 'skyggn-walkthrough', 'off')).text).toBe('No tour or walkthrough was on.')
      expect([world.tools, world.stops, world.sent, world.views]).toEqual([[], [], [], []])
      await ui.unmount()
    })
  }
}

for (const [how, end] of ENDS) {
  test(`${how} under an eye check ends the checks too`, async ($, on) => {
    const { world, ui } = await walk_from($, on, 'eyes')
    expect((await cardOf(ui)).lines[0]).toMatch(/Your check: /)
    await end($, ui)
    expect(await part(ui, 'walk')).toBeUndefined()
    expect((await textsOf(ui)).filter(text => /DEMO/.test(text))).toEqual([])
    expect((await command($, 'skyggn-walkthrough', 'off')).text).toBe('No tour or walkthrough was on.')
    nothingLeft(world)
    await ui.unmount()
  })
}

test('the full walkthrough goes on when its demo is ended, by its banner or by command', async ($, on) => {
  const { ui } = await walk_from($, on, 'all', 'terminal')
  for (const [, end] of ENDS) {
    await command($, 'skyggn-demo', 'mixed')
    expect(await part(ui, 'demo-banner')).toBeDefined()
    await end($, ui)
    expect(await part(ui, 'demo-banner')).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: new RegExp(`^Step 1 of ${STEPS.length} · `) })).toBeDefined()
  }
  expect((await command($, 'skyggn-walkthrough', 'off')).text).toBe('Walkthrough ended.')
  await ui.unmount()
})

test('/skyggn-demo off on the last card, where no demo is left, changes nothing', async ($, on) => {
  const { ui } = await start_tour($, on, 'terminal')
  for (const _ of TOUR) await ui.press({ key: 'tour-next' })
  const before = JSON.stringify(stable(await ui.drawn()))
  await command($, 'skyggn-demo', 'off')
  expect((await cardOf(ui)).lines).toEqual(['Tour done'])
  expect(JSON.stringify(stable(await ui.drawn()))).toBe(before)
  await ui.unmount()
})

test('a tour left past its sixth stop by an earlier version reads as done', async ($, on) => {
  // An earlier version went on from the stops to its eye checks: stops 7 to 10.
  on('state.set', { plugin: 'skyggn', key: 'walk' }, (_: any, e: any, next: any) => {
    // A tagged value crosses as { shape, value }.
    const isTagged = typeof e.value?.shape === 'string' && 'value' in e.value
    const walk = isTagged ? e.value.value : e.value
    return next({ ...e, value: isTagged ? { ...e.value, value: { ...walk, index: 8 } } : { ...walk, index: 8 } })
  })
  const { ui } = await start_tour($, on)
  expect((await cardOf(ui)).lines).toEqual(['Tour done'])
  expect((await keysOf(ui)).filter(key => key.startsWith('eyes-'))).toEqual([])
  await ui.unmount()
})

// ---------- the doors ----------

for (const surface of SURFACES) {
  test(`the empty pane has two ways in, and the demo is the main one [${surface}]`, async ($, on) => {
    const { world } = engine(on)
    await start($, surface)
    const ui = await $.ui.mount(paneAt(39, surface))
    const row = await part(ui, 'empty')
    expect(row?.props).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap', columnGap: 2 })
    expect(laid(row)).toBe('[ see a demo ]  take the tour')
    expect(readTree(row).keys).toEqual(['empty', 'empty-demo', 'empty-tour'])
    // One main door: a real button, marked as the one to press. The other is plain beside it.
    expect(await part(ui, 'empty-demo')).toMatchObject({ type: 'Button', props: { variant: 'primary', label: 'see a demo' } })
    expect((await part(ui, 'empty-demo'))?.props?.plain).toBeUndefined()
    expect(await part(ui, 'empty-tour')).toMatchObject({ type: 'Button', props: { plain: true, label: 'take the tour' } })
    expect((await part(ui, 'empty-tour'))?.props?.variant).toBeUndefined()

    // The sentence the row stands in for is gone. The terminal, with no hologram to say there
    // are no agents, says it in three words above the row; Desktop's hologram says it once.
    const texts = await textsOf(ui)
    expect(texts.filter(text => /appear here|Subagents/.test(text))).toEqual([])
    expect(texts.filter(text => /No agents yet/.test(text))).toEqual(surface === 'terminal' ? ['No agents yet.'] : [])
    if (surface === 'terminal') expect(await linesOf(ui)).toEqual(['skyline', '', 'empty', 'look-head', 'foot'])
    else expect((await linesOf(ui)).slice(1)).toEqual(['empty', 'look-head', 'foot'])
    // The row is the door to the tour here, so the foot has none.
    expect(readTree(await part(ui, 'foot')).keys).toEqual(['foot', 'demo-tools', 'demo-pick'])
    nothingLeft(world)
    await ui.unmount()
  })

  test(`take the tour, on the empty pane, shows 1 of 6 [${surface}]`, async ($, on) => {
    const { world } = engine(on)
    await start($, surface)
    const ui = await $.ui.mount(paneOn(surface))
    await ui.press({ key: 'empty-tour' })
    expect((await cardOf(ui)).lines[0]).toBe('1 of 6 · The band')
    expect(await ui.find({ key: 'tour-next' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'DEMO · fake agents' })).toBeDefined()
    expect(await ui.find({ key: 'empty' })).toBeUndefined()
    // The pane is up already: the press opens nothing.
    expect(world.opens).toEqual([])
    nothingLeft(world)
    await ui.unmount()
  })
}

test('see a demo, on the empty pane, loads the everything case and calls nothing', async ($, on) => {
  const { world } = engine(on)
  await start($)
  const ui = await $.ui.mount(paneAt(39))
  await ui.press({ key: 'empty-demo' })
  expect(await ui.find({ type: 'Text', text: 'DEMO · fake agents' })).toBeDefined()
  expect((await ui.find({ key: 'demo-pick' }))?.props?.value).toBe('mixed')
  expect(await ui.find({ key: 'ro-demo-run-audit' })).toBeDefined()
  expect(await part(ui, 'empty')).toBeUndefined()
  nothingLeft(world)
  // Ended, the demo leaves the empty pane and its two doors as they were.
  await ui.press({ key: 'demo-off' })
  expect(laid(await part(ui, 'empty'))).toBe('[ see a demo ]  take the tour')
  await ui.unmount()
})

test('the two doors fit the narrowest pane on one row, and wrap whole below it', async ($, on) => {
  engine(on)
  await start($)
  const ui = await $.ui.mount(paneAt(30))
  const row = await part(ui, 'empty')
  expect(cells(laid(row)) <= 30, laid(row)).toBe(true)
  expect(row?.props?.flexWrap).toBe('wrap')
  await ui.unmount()
})

for (const surface of SURFACES) {
  test(`once there is something to list, the foot carries the tour and the doors are gone [${surface}]`, async ($, on) => {
    const { world } = engine(on)
    await start($, surface)
    const ui = await $.ui.mount(paneOn(surface))
    expect(await ui.find({ key: 'foot-tour' })).toBeUndefined()
    await spawnReal($, 'real-one')
    expect(await part(ui, 'empty')).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /No agents yet/ })).toBeUndefined()
    // In the terminal a press of the foot is a real button, in its brackets, and not dim. Elsewhere it is plain and dim.
    const tourProps = (await part(ui, 'foot-tour'))?.props ?? {}
    expect(tourProps.label).toBe('tour')
    expect([Boolean(tourProps.plain), Boolean(tourProps.dimColor)]).toEqual(surface === 'terminal' ? [false, false] : [true, true])
    expect(readTree(await part(ui, 'foot')).keys).toEqual(['foot', 'legend-toggle', 'foot-tour', 'demo-tools', 'demo-pick'])

    await ui.press({ key: 'foot-tour' })
    expect((await cardOf(ui)).lines[0]).toBe('1 of 6 · The band')
    // The real agent is hidden under the tour's demo, and back when the tour ends.
    expect(await ui.find({ key: 'ao-real-one' })).toBeUndefined()
    await ui.press({ key: 'w-quit' })
    expect(await ui.find({ key: 'ao-real-one' })).toBeDefined()
    // The one real agent was spawned by the test. The tour itself opened and called nothing.
    expect(world.opens).toEqual([])
    expect([world.tools, world.stops, world.sent, world.views]).toEqual([[], [], [], []])
    await ui.unmount()
  })
}

test('a task alone is something to list: no doors, and the terminal still says there are no agents', async ($, on) => {
  engine(on)
  await start($)
  const ui = await $.ui.mount(paneAt(39))
  await $.tool.call({ tool: 'Bash', command: 'sleep 9', description: 'job', run_in_background: true })
  expect(await part(ui, 'empty')).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'No agents yet.' })).toBeDefined()
  expect(await ui.find({ key: 'foot-tour' })).toBeDefined()
  await ui.unmount()
})

test('a demo emptied by hand is not the empty pane: it keeps its banner, and the tour stays in the foot', async ($, on) => {
  engine(on)
  await start($)
  await command($, 'skyggn-demo', 'finished')
  const ui = await $.ui.mount(paneAt(39))
  await ui.press({ key: 'done-clear' })
  // The clear's undo stands where the pane would say it has no agents.
  expect(await linesOf(ui)).toEqual(['demo-banner', 'skyline', 'undo-line', 'look-head', 'foot'])
  expect(await ui.find({ type: 'Text', text: /^No agents/ })).toBeUndefined()
  expect(readTree(await part(ui, 'foot')).keys).toEqual(['foot', 'foot-tour', 'demo-tools', 'demo-pick', 'demo-next'])
  await ui.unmount()
})

// ---------- the checks for a person's eyes ----------

test('the first eye check is the same on every surface, so a command can set it up unseen', () => {
  const [terminal, desktop] = SURFACES.map(surface => eyeChecks(surface))
  expect(terminal?.[0]?.id).toBe(desktop?.[0]?.id)
  expect(terminal?.[0]?.surfaces).toBeUndefined()
  // Each surface gets only the checks it can show: Desktop all of them, the terminal fewer.
  expect(desktop?.map(s => s.id).sort()).toEqual(STEPS.filter(s => s.needs === 'human-eyes').map(s => s.id).sort())
  expect((terminal?.length ?? 0) > 0 && (terminal?.length ?? 0) < (desktop?.length ?? 0)).toBe(true)
  for (const step of terminal ?? []) expect(step.surfaces ?? ['terminal'], step.id).toContain('terminal')
})

for (const surface of SURFACES) {
  test(`/skyggn-walkthrough eyes shows the check card, set up, and judges every check [${surface}]`, async ($, on) => {
    const { world, answer, ui } = await walk_from($, on, 'eyes', surface)
    const checks = eyeChecks(surface)
    expect(answer.text).toMatch(/Eye checks started/)
    const first = await cardOf(ui)
    expect(checks[0]?.id).toBe('eyes-colors')
    expect(first.lines).toEqual([`1 of ${checks.length} · Your check: ${checks[0]!.title}`, checks[0]!.lookFor])
    expect(first.keys).toEqual(['eyes-good', 'eyes-bad', 'eyes-again', 'eyes-skip', 'w-quit'])
    expect(first.acts).toBe('Looks good  Looks wrong  again  Skip  end checks')
    // Set up as the check asks: the mixed demo with its workflow opened, and no tour beside it.
    expect(await ui.find({ key: 'ao-demo-wf-1' })).toBeDefined()
    for (const key of ['tour-next', 'demo-pick', 'foot-tour']) expect(await ui.find({ key }), key).toBeUndefined()

    for (const [i, step] of checks.entries()) {
      expect((await cardOf(ui)).lines[0], step.id).toBe(`${i + 1} of ${checks.length} · Your check: ${step.title}`)
      await ui.press({ key: 'eyes-good' })
    }
    expect((await cardOf(ui)).lines).toEqual([`Checks done: ${checks.length} looked good · 0 looked wrong · 0 not checked`])
    expect((await cardOf(ui)).keys).toEqual(['eyes-restart', 'w-quit'])
    nothingLeft(world)
    await ui.unmount()
  })
}

for (const surface of SURFACES) {
  test(`the eye checks' last card stands over the person's own pane, with no demo left under it [${surface}]`, async ($, on) => {
    const { ui } = await walk_from($, on, 'eyes', surface)
    const checks = eyeChecks(surface)
    // Under the last check a demo is still up, labeled so.
    for (const _ of checks.slice(1)) await ui.press({ key: 'eyes-skip' })
    expect((await cardOf(ui)).lines[0]).toMatch(new RegExp(`^${checks.length} of ${checks.length} · `))
    expect((await textsOf(ui)).filter(text => /DEMO/.test(text)).length > 0).toBe(true)

    await ui.press({ key: 'eyes-skip' })
    expect((await cardOf(ui)).lines[0]).toMatch(/^Checks done: /)
    const seen = readTree(await ui.drawn())
    expect(seen.texts.filter(text => /DEMO/.test(text))).toEqual([])
    expect(seen.svg.includes('DEMO')).toBe(false)
    expect(seen.keys.filter(key => key.startsWith('demo-') && key !== 'demo-tools' && key !== 'demo-pick')).toEqual([])
    await ui.unmount()
  })
}

test('the eye checks keep what looked wrong, and a skip is not a pass', async ($, on) => {
  const { ui } = await walk_from($, on, 'eyes')
  const checks = eyeChecks('desktop')
  expect(checks.length >= 4).toBe(true)
  // The first looks wrong, the third looks good, and every other one is skipped.
  for (const [i] of checks.entries()) await ui.press({ key: i === 0 ? 'eyes-bad' : i === 2 ? 'eyes-good' : 'eyes-skip' })
  expect((await cardOf(ui)).lines).toEqual([
    `Checks done: 1 looked good · 1 looked wrong · ${checks.length - 2} not checked`,
    `✕ ${checks[0]!.title}`,
    'Tell Claude what you saw.',
    'Not checked is not a pass.',
  ])
  // Start over judges them all again, from the first.
  await ui.press({ key: 'eyes-restart' })
  expect((await cardOf(ui)).lines[0]).toBe(`1 of ${checks.length} · Your check: ${checks[0]!.title}`)
  for (const _ of checks) await ui.press({ key: 'eyes-skip' })
  expect((await cardOf(ui)).lines).toEqual([`Checks done: 0 looked good · 0 looked wrong · ${checks.length} not checked`, 'Not checked is not a pass.'])
  await ui.unmount()
})

test('again sets a check up once more', async ($, on) => {
  const { world, ui } = await walk_from($, on, 'eyes')
  const at = eyeChecks('desktop').findIndex(step => step.id === 'eyes-toast')
  for (let i = 0; i < at; i++) await ui.press({ key: 'eyes-skip' })
  expect((await cardOf(ui)).lines[0]).toMatch(/Your check: Toast shows$/)
  const before = world.toasts.length
  await ui.press({ key: 'eyes-again' })
  expect(world.toasts.length).toBe(before + 1)
  expect(world.toasts.every(toast => toast.startsWith('DEMO'))).toBe(true)
  // What the check asks the person to look for is what the toast says.
  expect((await cardOf(ui)).lines[1]).toBe('A toast starting with DEMO, saying nothing was sent.')
  expect(world.toasts.every(toast => /^DEMO: nothing was sent\./.test(toast))).toBe(true)
  await ui.unmount()
})

for (const [args, card, ended] of [['', /^1 of 6 · /, 'Tour ended.'], ['eyes', /Your check: /, 'Eye checks ended.'], ['all', /^Step 1 of /, 'Walkthrough ended.']] as const) {
  test(`off ends whichever is on: ${args || 'the tour'}`, async ($, on) => {
    const { ui } = await walk_from($, on, args, 'terminal')
    expect((await cardOf(ui)).lines[0]).toMatch(card)
    const answer = await command($, 'skyggn-walkthrough', 'off')
    expect(answer.text).toBe(ended)
    expect(await part(ui, 'walk')).toBeUndefined()
    expect((await textsOf(ui)).filter(text => /DEMO/.test(text))).toEqual([])
    // With nothing on, off says so and changes nothing.
    expect((await command($, 'skyggn-walkthrough', 'off')).text).toBe('No tour or walkthrough was on.')
    await ui.unmount()
  })
}

test('off with nothing on changes nothing: a demo the person started stays up', async ($, on) => {
  engine(on)
  const written: string[] = []
  const noting = (key: string) => (_: any, e: any, next: any) => {
    written.push(key)
    return next(e)
  }
  on('state.set', { plugin: 'skyggn', key: 'walk' }, noting('walk'))
  on('state.set', { plugin: 'skyggn', key: 'demo' }, noting('demo'))
  await start($)
  await command($, 'skyggn-demo', 'mixed')
  const ui = await $.ui.mount(paneOn('terminal'))
  const before = JSON.stringify(stable(await ui.drawn()))
  expect(written).toEqual(['demo'])

  const answer = await command($, 'skyggn-walkthrough', 'off')
  expect(answer.text).toBe('No tour or walkthrough was on.')
  // Nothing was written, and the demo is as it stood.
  expect(written).toEqual(['demo'])
  expect(await ui.find({ type: 'Text', text: 'DEMO · fake agents' })).toBeDefined()
  expect(JSON.stringify(stable(await ui.drawn()))).toBe(before)
  await ui.unmount()
})

test('all still runs every step', async ($, on) => {
  engine(on)
  await start($)
  const answer = await command($, 'skyggn-walkthrough', 'all')
  expect(answer.text).toMatch(new RegExp(`all ${STEPS.length} steps`))
  const ui = await $.ui.mount(paneOn('terminal'))
  expect(await ui.find({ key: 'w-run' })).toBeDefined()
  // The full walkthrough judges the pane as a person finds it, so the doors stay in it.
  expect(await part(ui, 'empty')).toBeDefined()
  await ui.unmount()
})
