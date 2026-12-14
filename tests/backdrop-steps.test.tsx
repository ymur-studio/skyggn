// The walkthrough's backdrop steps and the theme, on Claude Code 2.1.330 and later: the kit before it has no theme to
// fake, so this file is left out there. It type-checks on 2.1.318's types too: its theme fakes go through the untyped `on` of
// `themeFakes` alone, and it names no type of the engine's. What it holds: no backdrop step's run, walked or run
// alone, on either surface or under the eye checks, sets or clears a theme or reaches the store; under the eye checks
// on Desktop, a pick in the fold those steps draw is the person's own, and sets, writes and keeps as anywhere.
import { expect, test } from 'claude-code/testing'

import { eyeChecks, LOOK_FOLD, STEPS } from '../mod/hooks/scenarios'
import { askedIds, command, drive, engine, keyed, laid, paneOn, start, store } from './harness'

const KEY = 'look-picks-1'
const NEW = STEPS.filter(s => s.id.startsWith('eyes-backdrop-'))
const LONG = { timeoutMs: 60_000 }

// The theme as the engine answers it with no app attached, noting each call.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function themeFakes(on: any) {
  const calls: string[] = []
  on('theme.set', (_: unknown, e: { backdrop?: { scene?: string } }) => {
    calls.push(`set ${e.backdrop?.scene}`)
    return { value: { isDrawn: false, reason: 'no attached desktop or mobile client draws themes yet' } }
  })
  on('theme.clear', () => {
    calls.push('clear')
    return { value: { isDrawn: false, reason: 'the theme is cleared' } }
  })
  return calls
}

test('the steps that draw the fold under the eye checks are the open button\'s, the nine backdrop steps and the off step', () => {
  expect(NEW.length).toBe(9)
  expect(STEPS.filter(s => s.lookFold).map(s => s.id)).toEqual(['eyes-open-button-idle', ...NEW.map(s => s.id), 'eyes-off'])
})

for (const surface of ['terminal', 'desktop'] as const) {
  for (const option of [{}, { backdrop: 'aurora' }] as Record<string, string>[]) {
    test(`no theme or store call from a backdrop step's run, walked and alone [${surface}] ${JSON.stringify(option)}`, { ...LONG, options: option }, async ($, on) => {
      engine(on)
      const calls = themeFakes(on)
      const seen = store(on)
      askedIds(on)
      await start($, surface)
      const atStart = [...calls]
      const gets = seen.gets.length
      await command($, 'skyggn-walkthrough', 'all')
      const ui = await $.ui.mount(paneOn(surface))
      for (const s of STEPS) {
        if (!s.id.startsWith('eyes-backdrop-')) {
          await ui.press({ key: 'w-skip' })
          continue
        }
        await ui.press({ key: 'w-run' })
        await ui.press({ key: 'w-pass' })
      }
      for (const s of NEW) for (const act of s.run) await drive($, ui, act)
      expect(calls).toEqual(atStart)
      expect(seen.gets.length).toBe(gets)
      expect(seen.sets).toEqual([])
      // Presence: the start with the option naming an idea set it once, through the same fake.
      expect(atStart).toEqual('backdrop' in option ? ['set aurora'] : [])
      await ui.unmount()
    })
  }
}

test('no theme or store call under the eye checks, each backdrop step set up twice [desktop]', LONG, async ($, on) => {
  engine(on)
  const calls = themeFakes(on)
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  const gets = seen.gets.length
  await command($, 'skyggn-walkthrough', 'eyes')
  const ui = await $.ui.mount(paneOn('desktop'))
  for (const s of eyeChecks('desktop')) {
    if (s.id.startsWith('eyes-backdrop-')) await ui.press({ key: 'eyes-again' })
    await ui.press({ key: 'eyes-good' })
  }
  expect(calls).toEqual([])
  expect(seen.gets.length).toBe(gets)
  expect(seen.sets).toEqual([])
  await ui.unmount()
})

test('under an eye check that draws the fold, a pick there is the person\'s own: it sets, writes and keeps', LONG, async ($, on) => {
  engine(on)
  const calls = themeFakes(on)
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  await command($, 'skyggn-walkthrough', 'eyes')
  const ui = await $.ui.mount(paneOn('desktop'))
  for (const s of eyeChecks('desktop')) {
    if (s.lookFold) break
    await ui.press({ key: 'eyes-skip' })
  }
  expect(await ui.find({ key: 'eyes-good' })).toBeDefined()
  await drive($, ui, { do: 'open', id: LOOK_FOLD })
  // The open is no pick: nothing set, nothing kept.
  expect(calls).toEqual([])
  expect(seen.sets).toEqual([])
  await drive($, ui, { do: 'backdrop', scene: 'rivers' })
  expect(calls).toEqual(['set rivers'])
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'rivers' }]])
  const menu = keyed(await ui.drawn(), 'look-idea') as { props: { value: string } } | undefined
  expect(menu?.props.value).toBe('rivers')
  await drive($, ui, { do: 'backdrop', scene: 'off' })
  expect(calls).toEqual(['set rivers', 'clear'])
  expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'off' }]])
  // The card is still the same check's.
  expect(await ui.find({ key: 'eyes-good' })).toBeDefined()
  await ui.unmount()
})

// The eye check of off, followed as its words say, in their order. Its run
// sets no theme and reaches no store; on Desktop the person picks aurora in ▸ look, and the backdrop then goes at
// /skyggn off, comes back at turn on, goes at turn off here, comes back at turn on, and goes at pick off. With an
// idea in the options the start's set is the one call before the check.
for (const option of [{}, { backdrop: 'aurora' }] as Record<string, string>[]) {
  test(`the eye check of off on Desktop, followed as its words say ${JSON.stringify(option)}`, { ...LONG, options: option }, async ($, on) => {
    engine(on)
    const calls = themeFakes(on)
    const seen = store(on)
    askedIds(on)
    await start($, 'desktop')
    const atStart = [...calls]
    expect(atStart).toEqual('backdrop' in option ? ['set aurora'] : [])
    await command($, 'skyggn-walkthrough', 'eyes')
    const ui = await $.ui.mount(paneOn('desktop'))
    for (const s of eyeChecks('desktop')) {
      if (s.id === 'eyes-off') break
      await ui.press({ key: 'eyes-skip' })
    }
    const card = () => ui.drawn().then((tree: unknown) => JSON.stringify(tree).includes('Off in this thread, and on again'))
    expect(await card()).toBe(true)
    // Reached with no call of the run's: no theme, no store write.
    expect(calls).toEqual(atStart)
    expect(seen.sets).toEqual([])
    // Open ▸ look and pick aurora in backdrop.
    expect(keyed(await ui.drawn(), 'look-idea')).toBeUndefined()
    await drive($, ui, { do: 'open', id: LOOK_FOLD })
    await drive($, ui, { do: 'backdrop', scene: 'aurora' })
    expect(calls).toEqual([...atStart, 'set aurora'])
    // /skyggn off: it goes with the row. Turn on: it comes back, and so does the check.
    await command($, 'skyggn', 'off')
    expect(calls).toEqual([...atStart, 'set aurora', 'clear'])
    expect(await card()).toBe(false)
    await ui.press({ key: 'skyggn-on' })
    expect(calls).toEqual([...atStart, 'set aurora', 'clear', 'set aurora'])
    expect(await card()).toBe(true)
    // With ▸ look open, turn off here at its foot: both go again, and turn on brings them back.
    expect(keyed(await ui.drawn(), 'look-turn-off-press')).toBeDefined()
    await ui.press({ key: 'look-turn-off-press' })
    expect(calls).toEqual([...atStart, 'set aurora', 'clear', 'set aurora', 'clear'])
    expect(await card()).toBe(false)
    await ui.press({ key: 'skyggn-on' })
    expect(calls).toEqual([...atStart, 'set aurora', 'clear', 'set aurora', 'clear', 'set aurora'])
    expect(await card()).toBe(true)
    // Then pick off in backdrop: nothing of skyggn's stands behind the conversation, and the thread keeps off.
    await drive($, ui, { do: 'backdrop', scene: 'off' })
    expect(calls).toEqual([...atStart, 'set aurora', 'clear', 'set aurora', 'clear', 'set aurora', 'clear'])
    expect(seen.held[KEY]).toEqual([['T1', { backdrop: 'off' }]])
    await ui.unmount()
  })
}

// The terminal's half of the same check: reached and followed with no theme call and no backdrop menu drawn.
test('the eye check of off in the terminal asks nothing of a backdrop: no theme call, no backdrop menu', LONG, async ($, on) => {
  engine(on)
  const calls = themeFakes(on)
  store(on)
  askedIds(on)
  await start($, 'terminal')
  await command($, 'skyggn-walkthrough', 'eyes')
  const ui = await $.ui.mount(paneOn('terminal'))
  for (const s of eyeChecks('terminal')) {
    if (s.id === 'eyes-off') break
    await ui.press({ key: 'eyes-skip' })
  }
  expect(JSON.stringify(await ui.drawn())).toContain('Off in this thread, and on again')
  expect(keyed(await ui.drawn(), 'look-idea')).toBeUndefined()
  await command($, 'skyggn', 'off')
  await ui.press({ key: 'skyggn-on' })
  expect(calls).toEqual([])
  await ui.unmount()
})

// Presence: a press of an idea in the fold outside the walkthrough reaches the same fake, once.
test('presence: a pick in the fold is counted [desktop]', async ($, on) => {
  engine(on)
  const calls = themeFakes(on)
  store(on)
  askedIds(on)
  await start($, 'desktop')
  const ui = await $.ui.mount(paneOn('desktop'))
  await ui.press({ key: 'look-fold' })
  await drive($, ui, { do: 'backdrop', scene: 'rivers' })
  await drive($, ui, { do: 'backdrop', scene: 'off' })
  expect(calls).toEqual(['set rivers', 'clear'])
  await ui.unmount()
})

// The colors step tells a person, in the words the fold draws, to press backdrop colors to a palette in dark mode and
// then in light, to custom and a dot in each of its two rows, to as pane and another of pane colors, and back to its
// own: the rows' labels, the options and the dot rows' names are read off the fold drawn under that step's eye check, so
// the step and the menus cannot drift apart.
test('the colors step is Desktop\'s alone, draws the fold, and names the fold\'s own words for backdrop colors, a palette, custom and its two dot rows, its own, as pane, pane colors, and both modes', LONG, async ($, on) => {
  engine(on)
  themeFakes(on)
  store(on)
  askedIds(on)
  const step = STEPS.find(s => s.id === 'eyes-backdrop-colors')!
  expect(step && { needs: step.needs, surfaces: step.surfaces, lookFold: step.lookFold }).toEqual({ needs: 'human-eyes', surfaces: ['desktop'], lookFold: true })
  await start($, 'desktop')
  await command($, 'skyggn-walkthrough', 'eyes')
  const ui = await $.ui.mount(paneOn('desktop'))
  for (const s of eyeChecks('desktop')) {
    if (s.id === step.id) break
    await ui.press({ key: 'eyes-skip' })
  }
  // The fold's head as a person sees it shut, then the fold opened and an idea picked.
  const head = laid(keyed(await ui.drawn(), 'look-head'))
  await drive($, ui, { do: 'open', id: LOOK_FOLD })
  await drive($, ui, { do: 'backdrop', scene: 'aurora' })
  const tree = await ui.drawn()
  const row = keyed(tree, 'look-tint-pick') as { props: { label: string; options: { value: string; label?: string }[] } }
  const panes = keyed(tree, 'look-palette') as { props: { label: string } }
  const word = (value: string) => row.props.options.find(o => o.value === value)
  const [own, asPane, lit, custom] = [word('own'), word('palette'), word('lit'), word('custom')].map(o => o?.label ?? o?.value)
  // Reached: the fold is drawn under the step's check, with its colors rows.
  expect([head.trim(), row.props.label, own, asPane, lit, custom, panes.props.label]).toEqual(['▸ look', 'backdrop colors', 'its own', 'as pane', 'lit', 'custom', 'pane colors'])
  // At custom, the two dot rows by the names the fold draws.
  await drive($, ui, { do: 'colors', value: 'custom' })
  const dots = await ui.drawn()
  const names = ['look-hue-context', 'look-hue-week'].map(key => laid((keyed(dots, key) as { children: unknown[] }).children[0]).trim())
  expect(names).toEqual(['context color', 'week color'])
  for (const said of [head.trim(), `press ${row.props.label} to ${lit}, in dark mode, then in light`, `press ${row.props.label} to ${custom}`, `a dot in ${names[0]} and one in ${names[1]}`, 'swaps them', `press ${row.props.label} to ${asPane}`, `pick another of ${panes.props.label}`, `${row.props.label} back to ${own}`]) {
    expect(step.lookFor.includes(said), `the step does not say "${said}"`).toBe(true)
  }
  expect(step.explain.includes('dark mode') && step.explain.includes('light mode'), 'the step\'s explain names no mode').toBe(true)
  await ui.unmount()
})
