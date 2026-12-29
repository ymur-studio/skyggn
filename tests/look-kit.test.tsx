// The look's kit: the palettes and their roles, the words a scene writes, the heat every idea warms by, numbers and
// words the engine takes, the two knobs a person turns and the values the others keep, the ideas, places and copies
// offered, the details each place has room for, the one drawing for both modes, and the shared places laid over an
// idea. Pure functions, so these run alike on 2.1.318 and 2.1.330. (`look-scenes`, `look-palettes`, `look-colors`
// and `look-turned` draw the ideas themselves; `scripts/specs/look.spec.mjs` lints and measures them.)
import { expect, test } from 'claude-code/testing'

import { AUTO_COPIES, COPIES, IDEAS, drawIdea, drawIdeaMode, isCopies, isIdea, nameOf } from '../mod/hooks/look'
import type { Picks } from '../mod/hooks/look'
import * as aurora from '../mod/hooks/look/aurora'
import * as blek from '../mod/hooks/look/blek'
import * as eitr from '../mod/hooks/look/eitr'
import * as fimbul from '../mod/hooks/look/fimbul'
import * as frost from '../mod/hooks/look/frost'
import { custom, stronger } from '../mod/hooks/look/hue'
import { CASES, DETAILS, FIXED_KNOBS, PALETTES, both, compactAt, esc, heat, heated, isBufferTold, isLight, knobsOf, n, op, percentWord, tokensWord, windowName } from '../mod/hooks/look/kit'
import type { Data, Knobs, Options, Palette, SceneModule } from '../mod/hooks/look/kit'
import * as plumb from '../mod/hooks/look/open'
import { PLACES, fits, isPlace, placed } from '../mod/hooks/look/place'
import * as rivers from '../mod/hooks/look/rivers'

const ROLES: (keyof Palette)[] = ['ground', 'deep', 'ink', 'cool', 'warm', 'near', 'alarm', 'workflow']
const HEX = /(^| )#[0-9a-f]{6}$/
/** Each idea's scene file, by the key the ideas are offered under. */
const SCENES: [string, SceneModule][] = [['rivers', rivers], ['aurora', aurora], ['plumb', plumb], ['eitr', eitr], ['frost', frost], ['fimbul', fimbul], ['blek', blek]]
const MID: Data = { context: 50, parts: [], windows: [{ kind: 'seven_day', used: 50, resetsWord: 'resets Thu' }], agents: [], workflows: 0, history: [] }

test('seven palettes, grid first, each in both modes with every role a color', () => {
  expect(Object.keys(PALETTES)).toEqual(['grid', 'paper', 'warm', 'lit', 'hologram', 'ember', 'mono'])
  for (const [name, pair] of Object.entries(PALETTES)) {
    for (const mode of ['dark', 'light'] as const) {
      const palette = pair[mode]

      for (const role of ROLES) expect(`${name}.${mode}.${role} ${String(palette[role])}`).toMatch(HEX)
      for (const state of ['running', 'quiet', 'failed', 'done', 'ended'] as const) expect(palette.states[state]).toMatch(HEX)
      for (const family of ['opus', 'sonnet', 'haiku', 'fable', 'other'] as const) expect(palette.families[family]).toMatch(HEX)
      for (const part of ['system', 'tools', 'memory', 'skills', 'mcp', 'messages', 'context']) expect(palette.parts[part]).toMatch(HEX)
      // The dark half is drawn on a dark ground and the light half on a light one.
      expect(`${name}.${mode} ${isLight(palette) ? 'light' : 'dark'}`).toBe(`${name}.${mode} ${mode}`)
    }
  }
  // grid is skyggn's own colors: the hologram's running cyan, failed red and ground.
  expect(PALETTES.grid!.dark.states.running).toBe('#5ef2ff')
  expect(PALETTES.grid!.dark.states.failed).toBe('#ff6b81')
})

test('each idea has its own palette pair, dark by night and light by day, with every role a color and none of the seven', () => {
  const seven = new Set(Object.values(PALETTES).flatMap(pair => [pair.dark, pair.light]))

  for (const [key, scene] of SCENES) {
    for (const mode of ['dark', 'light'] as const) {
      const palette = scene.meta.palette[mode]

      for (const role of ROLES) expect(`${key}.${mode}.${role} ${String(palette[role])}`).toMatch(HEX)
      expect(`${key}.${mode} ${isLight(palette) ? 'light' : 'dark'}`).toBe(`${key}.${mode} ${mode}`)
      expect(seven.has(palette)).toBe(false)
    }
  }
})

test('a usage window is named short, and a sliver is written as <1%', () => {
  expect(['five_hour', 'seven_day', 'spend_limit', 'seven_day_opus'].map(windowName)).toEqual(['5h', '7d', 'spend', 'seven '])
  expect([0, 0.4, 0.99, 1, 41.5, 112, Number.NaN].map(percentWord)).toEqual(['0%', '<1%', '<1%', '1%', '42%', '112%', ''])
})

test('a count of tokens is written in its fewest characters, in the next unit once it rounds to a thousand of one: 1k, never 1000; 1M, never 1000k', () => {
  const counts = [0, 999.4, 999.6, 1000, 54_000, 270_000, 999_499, 999_500, 999_999, 1_000_000, 1_049_999, 1_500_000, 2_000_000]
  expect(counts.map(tokensWord)).toEqual(['0', '999', '1k', '1k', '54k', '270k', '999k', '1M', '1M', '1M', '1M', '1.5M', '2M'])
})

test('where the conversation compacts is 100 less the room told kept free, and 3.3 less with none told, for the heat; it is told only as a figure', () => {
  expect(compactAt({ ...MID, buffer: 16.5 })).toBe(83.5)
  expect(compactAt(MID)).toBe(96.7)
  expect([16.5, 0, undefined, Number.NaN].map(buffer => isBufferTold({ ...MID, buffer }))).toEqual([true, true, false, false])
})

test('heat starts at 70% of the way to a limit and is full at 95%, so every idea warms at the same moments', () => {
  expect(heat(undefined)).toBe(0)
  expect(heat(70)).toBe(0)
  expect(Math.round(heat(82.5) * 100)).toBe(50)
  expect(heat(95)).toBe(1)
  expect(heat(130)).toBe(1)
  expect(heat(48.35, 96.7)).toBe(0)
  expect(compactAt(CASES.calm!)).toBe(96.7)
  expect(compactAt(CASES.fresh!)).toBe(96.7)
  const grid = PALETTES.grid!.dark

  // The context window stays cool through half its heat, then goes by a neutral to the near color and to alarm.
  expect(heated(grid, grid.cool, 0.5)).toBe(grid.cool)
  expect(heated(grid, grid.cool, 1)).toBe(grid.alarm)
  // A usage window, warm already, reaches the near color half way to alarm (paper keeps the two apart).
  const paper = PALETTES.paper!.dark

  expect(heated(paper, paper.warm, 0.75)).toBe(paper.near)
  expect(heated(paper, paper.warm, 0.5)).toBe(paper.warm)
  // Just past half its heat each color has started on its way, worked out here from the neutral and the near color:
  // a cool one toward a neutral as light as the ink (a fifth and two fifths of the way there at 0.55 and 0.6, all of it
  // at 0.625), a warm one straight toward near (a fifth and two fifths of the way at 0.55 and 0.6).
  const rgbOf = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16))
  const toward = (from: string, to: string, share: number) => {
    const [a, b] = [rgbOf(from), rgbOf(to)]

    return `#${a.map((value, i) => Math.round(value + ((b[i] ?? 0) - value) * share).toString(16).padStart(2, '0')).join('')}`
  }
  const neutralOf = (ink: string) => {
    const [r = 0, g = 0, b = 0] = rgbOf(ink)
    const gray = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b).toString(16).padStart(2, '0')

    return `#${gray}${gray}${gray}`
  }

  // Palettes whose cool, warm and near colors are three (in grid the warm is the near, in paper the cool is).
  for (const palette of [PALETTES.lit!.dark, PALETTES.lit!.light, PALETTES.hologram!.dark, PALETTES.hologram!.light]) {
    const neutral = neutralOf(palette.ink)

    expect(new Set([palette.cool, palette.warm, palette.near]).size).toBe(3)

    expect([0.55, 0.6, 0.625].map(at => heated(palette, palette.cool, at))).toEqual([0.55, 0.6, 0.625].map(at => toward(palette.cool, neutral, (at - 0.5) * 8)))
    expect([0.55, 0.6].map(at => heated(palette, palette.warm, at))).toEqual([0.55, 0.6].map(at => toward(palette.warm, palette.near, (at - 0.5) * 4)))
    // Either side of the second threshold, 0.625: at 0.61 a cool color is still on its way to the neutral (0.88 of
    // the way, not there yet), at 0.7 it is on from the neutral toward near (0.6 of the way).
    expect(heated(palette, palette.cool, 0.61)).toBe(toward(palette.cool, neutral, (0.61 - 0.5) * 8))
    expect(heated(palette, palette.cool, 0.61) === neutral).toBe(false)
    expect(heated(palette, palette.cool, 0.7)).toBe(toward(neutral, palette.near, (0.7 - 0.625) * 8))
    // And none of them is still the color it set out from.
    expect([0.55, 0.6].flatMap(at => [heated(palette, palette.cool, at) === palette.cool, heated(palette, palette.warm, at) === palette.warm])).toEqual([false, false, false, false])
  }
  // Just past the second threshold, at 0.63, a cool color has left the neutral toward near (0.04 of the way), so a
  // later threshold shows. Seen only where near stands far from the neutral: in lit and hologram the step rounds away.
  for (const palette of [PALETTES.grid!.dark, PALETTES.grid!.light, PALETTES.ember!.dark, PALETTES.ember!.light, PALETTES.mono!.dark, PALETTES.mono!.light]) {
    const neutral = neutralOf(palette.ink)

    expect(new Set([palette.cool, palette.near]).size).toBe(2)
    expect(heated(palette, palette.cool, 0.63)).toBe(toward(neutral, palette.near, (0.63 - 0.625) * 8))
    expect(heated(palette, palette.cool, 0.63) === neutral).toBe(false)
  }
})

test('numbers and words are written so the engine takes them', () => {
  expect([n(1.26), n(-0.04), n(Number.NaN), n(Number.POSITIVE_INFINITY)]).toEqual(['1.3', '0', '0', '0'])
  expect([op(0.123), op(-1), op(2), op(Number.NaN)]).toEqual(['0.12', '0', '1', '0'])
  expect(esc('a<b>&"c"\u0007')).toBe('a&lt;b&gt;&amp;&quot;c&quot; ')
})

test('the seven ideas are offered in one order, rivers first, each named by its own scene', () => {
  expect([...IDEAS]).toEqual(['rivers', 'aurora', 'plumb', 'eitr', 'frost', 'fimbul', 'blek'])
  expect(IDEAS.filter(idea => !isIdea(idea))).toEqual([])
  // plumb's file keeps the name it was first drawn under; the word offered is plumb.
  for (const word of ['off', 'open', 'moss', 'orbit', 'rails', 'Rivers', '', undefined, 3]) expect(`${String(word)} ${isIdea(word)}`).toBe(`${String(word)} false`)
  for (const [key, scene] of SCENES) {
    expect(scene.meta.key).toBe(key)
    expect(isIdea(key) ? nameOf(key) : '').toBe(scene.meta.name)
  }
})

test('the copies offered are auto, 1, 2 and 3, and auto is each idea\'s own count: rivers 2, aurora 3, plumb 2, eitr 3, frost 3, fimbul 3, blek 3', () => {
  expect([...COPIES]).toEqual(['auto', 1, 2, 3])
  for (const value of COPIES) expect(isCopies(value)).toBe(true)
  for (const value of [0, 4, 6, '1', 'two', undefined, Number.NaN]) expect(`${String(value)} ${isCopies(value)}`).toBe(`${String(value)} false`)
  expect(AUTO_COPIES).toEqual({ rivers: 2, aurora: 3, plumb: 2, eitr: 3, frost: 3, fimbul: 3, blek: 3 })
})

test('the places are the idea\'s own, by the prompt, at the top, and top and prompt; nothing else is one', () => {
  expect([...PLACES]).toEqual(['own', 'foot', 'top', 'split'])
  for (const place of PLACES) expect(isPlace(place)).toBe(true)
  for (const word of ['edges', 'beside', 'prompt', 'Own', '', undefined]) expect(`${String(word)} ${isPlace(word)}`).toBe(`${String(word)} false`)
})

test('the two knobs read as they are told, anything unknown as its default, and the idea writes its own labels only at its own place', () => {
  const palette = PALETTES.grid!.dark
  const read = (knobs?: Knobs) => knobsOf(knobs === undefined ? { palette } : { palette, knobs })

  expect(read()).toEqual({ place: 'own', copies: 'auto', labels: 'words', details: ['reset'] })
  expect(read({ place: 'foot', copies: 1 })).toEqual({ place: 'foot', copies: 1, labels: 'off', details: ['reset'] })
  expect(read({ place: 'top', copies: 2 })).toEqual({ place: 'top', copies: 2, labels: 'off', details: ['reset'] })
  expect(read({ place: 'split', copies: 3 })).toEqual({ place: 'split', copies: 3, labels: 'off', details: ['reset'] })
  // A value no type allows, as a stored pick can hold one: each reads as its default.
  for (const [place, copies] of [['edges', 6], ['beside', 0], ['', Number.NaN], [7, '2']] as const) {
    const knobs: Knobs = {}

    Reflect.set(knobs, 'place', place)
    Reflect.set(knobs, 'copies', copies)
    expect(read(knobs)).toEqual({ place: 'own', copies: 'auto', labels: 'words', details: ['reset'] })
  }
  // The knobs a person does not turn keep the values every idea was drawn and checked at.
  expect(FIXED_KNOBS).toEqual({ intensity: 1, width: 1, size: 1, spacing: 1, opacity: 1 })
})

test('the details read as a list of the kit\'s names in the kit\'s order: an unknown name dropped alone, a name twice once, none told the reset alone, an empty list none', () => {
  const palette = PALETTES.grid!.dark
  const details = (value: unknown) => {
    const knobs: Knobs = {}

    Reflect.set(knobs, 'details', value)
    return knobsOf({ palette, knobs }).details
  }

  expect(DETAILS).toEqual(['reset', 'breakdown', 'tokens', 'compact', 'five'])
  expect(details(['reset', 'breakdown', 'tokens', 'compact', 'five'])).toEqual(['reset', 'breakdown', 'tokens', 'compact', 'five'])
  expect(details(['five', 'compact', 'tokens', 'breakdown', 'reset'])).toEqual(['reset', 'breakdown', 'tokens', 'compact', 'five'])
  expect(details(['tokens', 'cost', 'reset'])).toEqual(['reset', 'tokens'])
  expect(details(['five', 'five'])).toEqual(['five'])
  expect(details([])).toEqual([])
  expect(knobsOf({ palette }).details).toEqual(['reset'])
  for (const value of [undefined, 'reset', 3, null, {}]) expect(`${String(value)} ${JSON.stringify(details(value))}`).toBe(`${String(value)} ["reset"]`)
})

test('each idea draws what the details say: with none, no idea at any place writes its reset; with the reset alone, every idea writes it in the picture', () => {
  for (const idea of IDEAS) {
    for (const place of PLACES) {
      const none = drawIdea(idea, MID, { place, copies: 'auto', details: [] })

      expect(`${idea} ${place} ${none.includes('resets Thu')}`).toBe(`${idea} ${place} false`)
    }
    const reset = drawIdea(idea, MID, { place: 'own', copies: 'auto', details: ['reset'] })
    expect(`${idea} own ${reset.includes('resets Thu')}`).toBe(`${idea} own true`)
  }
})

test('one drawing holds both modes, the dark shown unless the app is light, the light copy\'s names its own', () => {
  const scene = (data: Data, options: Options) => `<svg viewBox="0 0 10 10"><g class="sk-a" id="sk-b" fill="${options.palette.ground}"/></svg>`
  const pair = PALETTES.paper!
  const drawn = both(scene, MID, { palette: pair.dark }, pair)

  expect(drawn).toBe(
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">' +
      '<style>.sk-mode-light{display:none}@media (prefers-color-scheme: light){.sk-mode-dark{display:none}.sk-mode-light{display:inline}}</style>' +
      `<svg class="sk-mode-dark" viewBox="0 0 10 10"><g class="sk-a" id="sk-b" fill="${pair.dark.ground}"/></svg>` +
      `<svg class="sk-mode-light" viewBox="0 0 10 10"><g class="skl-a" id="skl-b" fill="${pair.light.ground}"/></svg></svg>`,
  )
})

test('an idea at its own place is its scene untouched, or, where it names a shared place as its own, what it is at that place; at a shared place the labels are laid in its root as flat sk-label groups', () => {
  for (const [key, scene] of SCENES) {
    const palette = scene.meta.palette.dark
    const home = scene.meta.ownPlace
    const own = home === undefined ? scene.draw(MID, { palette, knobs: { place: 'own', copies: 'auto' } }) : placed(scene)(MID, { palette, knobs: { place: home, copies: 'auto' } })

    expect(`${key} ${placed(scene)(MID, { palette, knobs: { place: 'own', copies: 'auto' } }) === own}`).toBe(`${key} true`)
    expect(`${key} ${placed(scene)(MID, { palette }) === own}`).toBe(`${key} true`)
    for (const place of ['foot', 'top', 'split'] as const) {
      const bare = scene.draw(MID, { palette, knobs: { place, copies: 'auto' } })
      const laid = placed(scene)(MID, { palette, knobs: { place, copies: 'auto' } })
      const end = bare.lastIndexOf('</svg>')

      // The idea's own drawing, with the layer inserted before its root closes.
      expect(`${key} ${place} ${laid.startsWith(bare.slice(0, end)) && laid.endsWith('</svg>')}`).toBe(`${key} ${place} true`)
      expect(`${key} ${place} ${laid.slice(end).includes('<g class="sk-label"')}`).toBe(`${key} ${place} true`)
    }
  }
})

test('an idea that names a shared place as its own has its labels there at its own place, is told that place, and has them where another place is picked; frost and blek name the foot, the other ideas none', () => {
  const palette = PALETTES.grid!.dark
  // A made-up idea that writes the knobs it is told into its drawing, and no label of its own.
  const made = (ownPlace?: 'foot' | 'top' | 'split'): SceneModule => ({
    meta: { key: 'made', name: 'Made up', palette: PALETTES.grid!, ...(ownPlace ? { ownPlace } : {}) },
    draw: (_data, options) => `<svg viewBox="0 0 10 10"><g id="sk-told">${knobsOf(options).place} ${knobsOf(options).labels} ${knobsOf(options).copies} ${knobsOf(options).details.join()}</g></svg>`,
  })
  const drawn = (mod: SceneModule, knobs?: Knobs) => placed(mod)(MID, { palette, ...(knobs ? { knobs } : {}) })

  for (const home of ['foot', 'top', 'split'] as const) {
    // At its own place it is told the one it names, with the other knobs as they were, and the labels stand there.
    const own = drawn(made(home), { place: 'own', copies: 2, details: ['five'] })

    expect(own).toContain(`<g id="sk-told">${home} off 2 five</g>`)
    expect(own).toContain('<g class="sk-label"')
    expect(own).toBe(drawn(made(home), { place: home, copies: 2, details: ['five'] }))
    // No knobs at all is its own place too.
    expect(drawn(made(home))).toBe(drawn(made(), { place: home }))
    // Another place picked is that place.
    for (const place of ['foot', 'top', 'split'] as const) expect(drawn(made(home), { place, copies: 1 })).toBe(drawn(made(), { place, copies: 1 }))
  }
  // An idea that names none keeps its own place, its drawing untouched.
  expect(drawn(made(), { place: 'own' })).toBe('<svg viewBox="0 0 10 10"><g id="sk-told">own words auto reset</g></svg>')
  expect(SCENES.map(([key, scene]) => `${key} ${scene.meta.ownPlace ?? 'none'}`)).toEqual(['rivers none', 'aurora none', 'plumb none', 'eitr none', 'frost foot', 'fimbul none', 'blek foot'])
})

test('an idea\'s drawing is both modes of its own pair, and one mode alone is that mode as it stands inside it', () => {
  const picks: Picks = { place: 'split', copies: 2 }

  for (const [key, scene] of SCENES) {
    if (!isIdea(key)) continue
    const pair = scene.meta.palette
    const whole = drawIdea(key, MID, picks)

    expect(whole).toBe(both(placed(scene), MID, { palette: pair.dark, knobs: picks }, pair))
    expect(drawIdeaMode(key, MID, picks, 'dark')).toBe(placed(scene)(MID, { palette: pair.dark, knobs: picks }))
    expect(drawIdeaMode(key, MID, picks, 'light')).toBe(placed(scene)(MID, { palette: pair.light, knobs: picks }))
    expect(whole).toContain(drawIdeaMode(key, MID, picks, 'dark').replace('<svg ', '<svg class="sk-mode-dark" '))
  }
})

test('an idea drawn in a palette is both modes of the stronger of that palette\'s pair and its own, by role, for every idea and every palette', { timeoutMs: 30_000 }, () => {
  const picks: Picks = { place: 'split', copies: 2 }

  for (const [key, scene] of SCENES) {
    if (!isIdea(key)) continue
    const own = drawIdea(key, MID, picks)
    for (const name of Object.keys(PALETTES)) {
      const pair = stronger(scene.meta.palette, PALETTES[name]!)
      const asked: Picks = { ...picks, pair: { stronger: name } }
      const whole = drawIdea(key, MID, asked)

      expect(`${key} ${name} ${whole === both(placed(scene), MID, { palette: pair.dark, knobs: picks }, pair)}`).toBe(`${key} ${name} true`)
      expect(`${key} ${name} dark ${drawIdeaMode(key, MID, asked, 'dark') === placed(scene)(MID, { palette: pair.dark, knobs: picks })}`).toBe(`${key} ${name} dark true`)
      expect(`${key} ${name} light ${drawIdeaMode(key, MID, asked, 'light') === placed(scene)(MID, { palette: pair.light, knobs: picks })}`).toBe(`${key} ${name} light true`)
      // Not the idea's own colors.
      expect(`${key} ${name} differs from its own ${whole !== own}`).toBe(`${key} ${name} differs from its own true`)
    }
  }
})

test('an idea drawn in two picked hues is both modes of its custom pair, for every idea', () => {
  const picks: Picks = { place: 'own', copies: 'auto' }

  for (const [key, scene] of SCENES) {
    if (!isIdea(key)) continue
    const pair = custom(scene.meta.palette, 'sky', 'rose')
    const asked: Picks = { ...picks, pair: { custom: ['sky', 'rose'] } }
    expect(`${key} ${drawIdea(key, MID, asked) === both(placed(scene), MID, { palette: pair.dark, knobs: picks }, pair)}`).toBe(`${key} true`)
    expect(`${key} dark ${drawIdeaMode(key, MID, asked, 'dark') === placed(scene)(MID, { palette: pair.dark, knobs: picks })}`).toBe(`${key} dark true`)
  }
})

test('a pair naming no palette of the kit, or a hue not of the eight, is the idea\'s own pair, and nothing throws', { timeoutMs: 120_000 }, () => {
  const picks: Picks = { place: 'own', copies: 'auto' }
  const odd: unknown[] = ['own', undefined, '', 'Grid', ' grid', 'grid ', 'moss', 'constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf', 3, null, true, {}]

  for (const key of IDEAS) {
    const own = drawIdea(key, MID, picks)
    const dark = drawIdeaMode(key, MID, picks, 'dark')
    const light = drawIdeaMode(key, MID, picks, 'light')
    const pairs: unknown[] = [...odd, ...odd.map(name => ({ stronger: name })), ...odd.map(name => ({ custom: [name, 'rose'] })), ...odd.map(name => ({ custom: ['sky', name] })), { custom: 'sky' }, { custom: ['sky'] }, { custom: ['sky', 'rose', 'gold'] }]
    for (const pair of pairs) {
      const asked = { ...picks, pair } as Picks
      const said = `${key} ${JSON.stringify(pair) ?? 'undefined'}`
      let whole = ''
      let modes: string[] = []
      try {
        whole = drawIdea(key, MID, asked)
        modes = [drawIdeaMode(key, MID, asked, 'dark'), drawIdeaMode(key, MID, asked, 'light')]
      } catch (error) {
        whole = `threw ${String(error)}`
      }
      expect(`${said} ${whole === own}`).toBe(`${said} true`)
      expect(`${said} modes ${modes[0] === dark && modes[1] === light}`).toBe(`${said} modes true`)
    }
    // Presence: the same picks with a name the kit has are not the idea's own.
    expect(`${key} hologram ${drawIdea(key, MID, { ...picks, pair: { stronger: 'hologram' } }) !== own}`).toBe(`${key} hologram true`)
    expect(`${key} sky rose ${drawIdea(key, MID, { ...picks, pair: { custom: ['sky', 'rose'] } }) !== own}`).toBe(`${key} sky rose true`)
  }
})
