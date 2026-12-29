// The walkthrough's backdrop steps and the theme, on Claude Code 2.1.330 and later: the kit before it has no theme to
// fake, so this file is left out there. It type-checks on 2.1.318's types too: its theme fakes go through the untyped `on` of
// `themeFakes` alone, and it names no type of the engine's. What it holds: no backdrop step's run, walked or run
// alone, on either surface or under the eye checks, sets or clears a theme or reaches the store; under the eye checks
// on Desktop, a pick in the fold those steps draw is the person's own, and sets, writes and keeps as anywhere. And the
// eye checks of the layers tell a person of every idea there is under the pointer, of the figures at the pointer, of the
// small layers, and of every row and every pick the fold has for a layer; and followed as their words say, press by press
// in the fold, they leave every pick but the idea as it was.
import { expect, test } from 'claude-code/testing'

import { DWELL_OPTIONS, LABEL_OPTIONS, LAYER_OPTIONS, LIFE_OPTIONS, LOOK_WORDS } from '../mod/hooks/legend'
import { IDEAS } from '../mod/hooks/look'
import { limits } from '../mod/hooks/options'
import { inForce } from '../mod/hooks/palette'
import { eyeChecks, LOOK_FOLD, STEPS } from '../mod/hooks/scenarios'
import type { Act } from '../mod/hooks/scenarios'
import { askedIds, command, drive, engine, gathersAt, hasFigures, keyed, laid, paneOn, secondAt, SMALL_SHADES, start, store } from './harness'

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

test('the steps that draw the fold under the eye checks are the open button\'s, the twelve backdrop steps and the off step', () => {
  expect(NEW.length).toBe(12)
  expect(STEPS.filter(s => s.lookFold).map(s => s.id)).toEqual(['eyes-open-button-idle', ...NEW.map(s => s.id), 'eyes-off'])
})

// What an eye check asks a person to look for, and a pick of the layer as its menu says it.
const lookForOf = (id: string) => STEPS.find(s => s.id === id)!.lookFor
const layerWord = (pick: string) => LAYER_OPTIONS.map(({ value, label }) => [value, label ?? value]).find(([value]) => value === pick)![1]!
// Whether each part stands in a text, after the one before it.
const inOrder = (text: string, parts: string[]) => {
  const places = parts.map(part => text.indexOf(part))
  return places.map((at, i) => at > (places[i - 1] ?? -1))
}

test('the eye check of the pointer names each idea in what it asks a person to look for', () => {
  const words = lookForOf('eyes-backdrop-pointer').split(/\W+/)
  expect(IDEAS.filter(idea => !words.includes(idea)), 'the ideas it does not name').toEqual([])
})

// It asks for the figures at the pointer in the fold's own words, over an idea they play over, and then for the labels
// back in the picture.
test('the eye check of the figures asks for them at the pointer over an idea they play over, in the words of the labels\' menu', () => {
  const lookFor = lookForOf('eyes-backdrop-figures')
  const word = (pick: string) => LABEL_OPTIONS.find(({ value }) => value === pick)!.label
  const asked = new RegExp(`Pick (\\w+) and ${word('pointer')} in ${LOOK_WORDS.labels}, and rest the pointer`).exec(lookFor)
  expect(IDEAS.filter(idea => idea === asked?.[1] && hasFigures(idea))).toHaveLength(1)
  expect(lookFor.slice(asked?.index).includes(`Pick ${word('own')} again in ${LOOK_WORDS.labels}.`)).toBe(true)
})

// The two second layers that bring the figures: the one at the pointer while the labels are picked there, and the one a
// person picks by its name only once they are not, since the fold has no row of the layer over its idea till then.
test('the eye check of the figures asks for each idea\'s second layer, the one picked by its name once the labels are back in the picture', () => {
  const back = `Pick ${LABEL_OPTIONS.find(({ value }) => value === 'own')!.label} again in ${LOOK_WORDS.labels}.`
  const parts = [
    ...IDEAS.filter(idea => secondAt(idea)).map(idea => `Pick ${idea}, and rest the pointer`),
    back,
    ...IDEAS.filter(idea => gathersAt(idea, 'gather')).map(idea => `pick ${idea}, and ${layerWord('gather')} in the ${LOOK_WORDS.layer} menu`),
    `Pick ${layerWord('own')} again in the ${LOOK_WORDS.layer} menu.`,
  ]
  expect(parts.length).toBe(4)
  expect(inOrder(lookForOf('eyes-backdrop-figures'), parts), 'the words it does not say, or not in this order').toEqual(parts.map(() => true))
})

// It asks for the small layers in the words of the layer's menu, each over an idea it plays over: a ring and snowfall over
// the idea it begins with, and a breath over every idea it names beside it.
test('the eye check of the small layers asks for a ring at a press and for snowfall in the words of the layer\'s menu, over an idea they play over, and names a breath and the ideas it plays over for the next turn', () => {
  const lookFor = lookForOf('eyes-backdrop-small')
  const idea = IDEAS.find(each => lookFor.includes(`, pick ${each} and `))!
  const breath = `How ${layerWord('breath')} in the ${LOOK_WORDS.layer} menu looks, over ${SMALL_SHADES.breath.over.join(' or ')}, is for the next turn you send.`
  const parts = [`, pick ${idea} and ${layerWord('ring')} in the ${LOOK_WORDS.layer} menu`, `Pick ${layerWord('snowfall')} there and turn ${LOOK_WORDS.idle} on`, `Pick ${layerWord('own')} again.`, breath]
  expect(inOrder(lookFor, parts), 'the words it does not say, or not in this order').toEqual(parts.map(() => true))
  expect([SMALL_SHADES.ring, SMALL_SHADES.snowfall].map(({ over }) => over.includes(idea))).toEqual([true, true])
})

// With the labels at the pointer the fold has no row of the layer over most ideas, so an eye check that begins with that
// row says first where the labels have to stand.
test('the eye checks that begin with the layer\'s menu ask for the labels anywhere but at the pointer first', () => {
  const first = `With ${LOOK_WORDS.labels} anywhere but ${LABEL_OPTIONS.find(({ value }) => value === 'pointer')!.label}`
  for (const name of ['motion', 'pointer', 'small']) expect(lookForOf(`eyes-backdrop-${name}`).startsWith(first), name).toBe(true)
})

// The presses an eye check asks for, in the order of its words, each as the act of the row or the menu it names. A
// sentence that begins with How is for a later turn, and asks for no press.
function actsOf(lookFor: string): Act[] {
  const now = lookFor.split(/(?<=\.) /).filter(sentence => !sentence.startsWith('How ')).join(' ')
  const { layer, life, idle, labels, dwell } = LOOK_WORDS
  const valueOf = (options: { value: string; label?: string }[], word: string) => options.find(each => (each.label ?? each.value) === word)!.value
  const anyOf = (options: { value: string; label?: string }[]) => options.map(each => (each.label ?? each.value).replaceAll('.', '\\.')).join('|')
  const asked: [string, (word: string) => Act][] = [
    [`[Pp]ick (${IDEAS.join('|')})\\b`, scene => ({ do: 'backdrop', scene })],
    [`Pick (${anyOf(LAYER_OPTIONS)}) (?:again|there)\\b`, word => ({ do: 'layer', value: valueOf(LAYER_OPTIONS, word) })],
    [`\\b(${anyOf(LAYER_OPTIONS)}) in the ${layer} menu`, word => ({ do: 'layer', value: valueOf(LAYER_OPTIONS, word) })],
    [`(?:Pick (${anyOf(LIFE_OPTIONS)}) in ${life}|Set ${life} back to (${anyOf(LIFE_OPTIONS)}))\\b`, value => ({ do: 'life', value })],
    [`\\b(${anyOf(LABEL_OPTIONS)})(?: again)? in ${labels}\\b`, word => ({ do: 'labels', place: valueOf(LABEL_OPTIONS, word) })],
    [`(?:Pick (${anyOf(DWELL_OPTIONS)}) in ${dwell}|Set ${dwell} back to (${anyOf(DWELL_OPTIONS)}))\\b`, value => ({ do: 'dwell', value })],
    // `Turn it off:` is keep moving's too; `Turn it off again` is the system's reduce motion.
    [`\\b(turn ${idle} on|${idle} to off|Turn it off:)`, words => ({ do: 'switch', what: 'idle', on: words.endsWith(' on') })],
  ]
  return asked
    .flatMap(([words, act]) => [...now.matchAll(new RegExp(words, 'g'))].map(found => ({ at: found.index, act: act(found.slice(1).find(word => word !== undefined)!) })))
    .sort((a, b) => a.at - b.at)
    .map(({ act }) => act)
}

// The eye checks of the layers, each followed from its first word to its last in a thread that has picked nothing: every
// press it asks for is there to be made, and at its end every pick but the idea is what it was.
test('an eye check of a layer puts back every pick it asks for but the idea, and each row it names is there', LONG, async ($, on) => {
  engine(on)
  themeFakes(on)
  const seen = store(on)
  askedIds(on)
  await start($, 'desktop')
  await command($, 'skyggn-walkthrough', 'eyes')
  const ui = await $.ui.mount(paneOn('desktop'))
  // The two hues go with the idea: each starts at its own nearest.
  const picks = (): Record<string, unknown> => {
    const { backdrop: _idea, context: _context, week: _week, ...rest } = inForce((seen.held[KEY] as [string, unknown][] | undefined)?.find(([id]) => id === 'T1')?.[1], undefined, limits)
    return rest
  }
  const moved: Record<string, string[]> = {}
  let isOpen = false
  for (const s of eyeChecks('desktop')) {
    if (['motion', 'pointer', 'figures', 'small'].some(name => s.id === `eyes-backdrop-${name}`)) {
      if (!isOpen) await drive($, ui, { do: 'open', id: LOOK_FOLD })
      isOpen = true
      const before = picks()
      const others = new Set<string>()
      for (const act of actsOf(s.lookFor)) {
        await drive($, ui, act)
        const now = picks()
        for (const key of Object.keys(now)) if (JSON.stringify(now[key]) !== JSON.stringify(before[key])) others.add(key)
      }
      moved[s.id] = [...others].sort()
      expect(picks(), s.id).toEqual(before)
    }
    await ui.press({ key: 'eyes-good' })
  }
  // On the way each of these stood at another pick. A press asked for in words this test does not know is missing here.
  expect(moved).toEqual({
    'eyes-backdrop-motion': ['idle', 'layer', 'life'],
    'eyes-backdrop-pointer': [],
    'eyes-backdrop-figures': ['dwell', 'labels', 'layer'],
    'eyes-backdrop-small': ['idle', 'layer'],
  })
  await ui.unmount()
})

// The rows and the picks in the form the texts use. The picks whose names are common words are asked for with their menu.
test('the eye checks of the layers ask for every row the fold has for one, and for every pick of the layer\'s menu', () => {
  const said = ['motion', 'pointer', 'figures', 'small'].map(name => lookForOf(`eyes-backdrop-${name}`)).join('\n')
  const rows = [`in the ${LOOK_WORDS.layer} menu`, `in ${LOOK_WORDS.life}`, `${LOOK_WORDS.idle} on`, `in ${LOOK_WORDS.dwell}`]
  const picks = LAYER_OPTIONS.map(({ value }) => (value === 'own' || value === 'off' ? `${layerWord(value)} in the ${LOOK_WORDS.layer} menu` : layerWord(value)))
  expect([...rows, ...picks].filter(words => !said.includes(words)), 'the words no eye check says').toEqual([])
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
