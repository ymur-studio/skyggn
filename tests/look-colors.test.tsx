// The colors of the backdrop's seven ideas, read from the drawing itself: what
// `stronger` and `custom` hand each idea, none of the idea's own left in a palette or in two picked hues, the
// readability floors, and plumb's threads by day. (`look-turned` holds that each comes from the pair the idea is handed.)
import { expect, test } from 'claude-code/testing'

import { IDEAS, drawIdea, drawIdeaMode } from '../mod/hooks/look'
import type { Picks } from '../mod/hooks/look'
import { HUE_NAMES, HUES, custom, hexOf, inGamut, lchOf, strengthOf, stronger } from '../mod/hooks/look/hue'
import type { Hue } from '../mod/hooks/look/hue'
import { PALETTES } from '../mod/hooks/look/kit'
import type { Data, Palette } from '../mod/hooks/look/kit'
import * as plumb from '../mod/hooks/look/open'
import { CUSTOM_PAIRS, LEVELS, MODES, MODULES, NAMES, PICKS, colorsOf, told, week } from './look-told'

// A palette's pair is handed to an idea at the stronger of the two: what `stronger` gives each idea, in each mode and
// palette, `cool / warm`, `=` where it is the palette's own, `near` where `near` follows the new `warm`.
const STRONGER = [
  '== dark',
  'rivers | grid =/= | paper =/= | warm #c8976d/#60a478 | lit =/#c18259 | hologram #cb8da6/= | ember =/= | mono =/=',
  'aurora | grid #12eefe/#c19306 near | paper =/= | warm #fe930d/#02b968 | lit #1dd6fe/#ea7708 | hologram #fd75b3/#d68611 | ember #fea405/#ff560d near | mono =/=',
  'plumb | grid =/= | paper =/= | warm #f0b079/#6bd995 | lit =/#fe9e5c | hologram #f4a4c4/= | ember =/= | mono =/=',
  'eitr | grid =/= | paper =/= | warm #b99a81/#63c689 | lit =/#ee965a | hologram #bb94a3/= | ember =/= | mono =/=',
  'frost | grid =/#e3ad00 near | paper =/= | warm #f4a154/#50d387 | lit #20cbf0/#ff9244 | hologram #f991bd/#f8a02a | ember =/= | mono =/=',
  'fimbul | grid =/= | paper =/= | warm #cba483/#60c185 | lit =/#e89257 | hologram #ce9caf/= | ember =/= | mono =/=',
  'blek | grid =/= | paper =/= | warm #d89e6c/#60b880 | lit =/#db8d58 | hologram #dc93b0/= | ember =/= | mono =/=',
  '== light',
  'rivers | grid =/= | paper =/= | warm #72492f/#62a477 | lit =/#c57e65 | hologram =/= | ember =/= | mono =/=',
  'aurora | grid =/= | paper =/= | warm #95552b/#078849 | lit =/#bb4816 | hologram #725998/#a55e00 | ember =/= | mono =/=',
  'plumb | grid =/= | paper =/= | warm #915124/#2b8f54 | lit =/#b75c39 | hologram #6e5495/= | ember =/= | mono =/=',
  'eitr | grid =/= | paper =/= | warm #6f4b35/#438158 | lit =/#9f5e47 | hologram =/= | ember =/= | mono =/=',
  'frost | grid =/= | paper =/= | warm #804925/#088e4c | lit =/#ba542c | hologram #624c83/#ac6200 | ember =/= | mono =/=',
  'fimbul | grid =/= | paper =/= | warm #784d33/#3d8758 | lit =/#a95f43 | hologram #604f7a/= | ember =/= | mono =/=',
  'blek | grid =/= | paper =/= | warm #713a13/#287848 | lit =/#994e32 | hologram #543e74/= | ember =/= | mono =/=',
]
/** Every role of a palette but `cool`, `warm` and `near`, its states, families and parts as one string. */
const restOf = (p: Palette) => JSON.stringify({ ...p, cool: '', warm: '', near: '' })

test('stronger hands each idea, in each mode and palette, exactly its table; near follows warm only where the palette has them equal; every other role is the palette\'s', () => {
  const lines: string[] = []
  const faults: string[] = []
  for (const mode of MODES) {
    lines.push(`== ${mode}`)
    for (const idea of IDEAS) {
      const cells = NAMES.map(name => {
        const pal = PALETTES[name]![mode]
        const got = stronger(MODULES[idea].meta.palette, PALETTES[name]!)[mode]
        const cell = (role: 'cool' | 'warm') => (got[role] === pal[role] ? '=' : got[role])
        const follows = got.near !== pal.near
        if (follows && got.near !== got.warm) faults.push(`${idea} ${mode} ${name}: near moved, not to warm`)
        if (restOf(got) !== restOf(pal)) faults.push(`${idea} ${mode} ${name}: a role besides cool, warm and near is not the palette's`)
        return `${name} ${cell('cool')}/${cell('warm')}${follows ? ' near' : ''}`
      })
      lines.push(`${idea} | ${cells.join(' | ')}`)
    }
  }
  expect(lines).toEqual(STRONGER)
  expect(faults).toEqual([])
})

test('stronger is never less strong than the palette: each cool, warm and near it hands has an OKLCH chroma at least the palette\'s own, for every idea, mode and palette', () => {
  const below: string[] = []
  for (const idea of IDEAS) {
    for (const name of NAMES) {
      const pair = stronger(MODULES[idea].meta.palette, PALETTES[name]!)
      for (const mode of MODES) {
        for (const role of ['cool', 'warm', 'near'] as const) {
          const [got, own] = [lchOf(pair[mode][role]).C, lchOf(PALETTES[name]![mode][role]).C]
          if (got < own - 0.0005) below.push(`${idea} ${name} ${mode} ${role}: ${got.toFixed(3)} under ${own.toFixed(3)}`)
        }
      }
    }
  }
  expect(below).toEqual([])
})

test('a drawing in a palette holds no color of the idea\'s own cool, warm or near; a drawing in two picked hues none of its own cool or warm: every idea, at low, mid and high, every place and copies, whole', { timeoutMs: 240_000 }, () => {
  const faults = new Set<string>()
  const levels = LEVELS.filter(([label]) => ['low', 'mid', 'high'].includes(label))
  const pairs: [string, NonNullable<Picks['pair']>, ('cool' | 'warm' | 'near')[]][] = [
    ...NAMES.map((name): [string, NonNullable<Picks['pair']>, ('cool' | 'warm' | 'near')[]] => [name, { stronger: name }, ['cool', 'warm', 'near']]),
    ...CUSTOM_PAIRS.map(([context, week]): [string, NonNullable<Picks['pair']>, ('cool' | 'warm' | 'near')[]] => [`${context} and ${week}`, { custom: [context, week] }, ['cool', 'warm']]),
  ]
  let drawings = 0
  for (const idea of IDEAS) {
    const own = MODULES[idea].meta.palette
    for (const [said, pair, roles] of pairs) {
      const hexes = new Set(MODES.flatMap(mode => roles.map(role => own[mode][role].toLowerCase())))
      for (const [label, data] of levels) {
        for (const knobs of PICKS) {
          drawings++
          for (const hex of colorsOf(drawIdea(idea, data, { ...knobs, pair }))) if (hexes.has(hex)) faults.add(`${idea} ${said} ${label} ${knobs.place}: ${hex} is its own`)
        }
      }
    }
  }
  expect(drawings).toBe(IDEAS.length * 9 * 3 * PICKS.length)
  expect([...faults]).toEqual([])
})

// Far colors every role of an idea's own pair but cool and warm is put to, by night and by day.
const FAR = { dark: '#ff00fe', light: '#00fe01' } as const
const thousandths = (x: number) => Math.round(x * 1000) / 1000
/** A color inside sRGB of the same lightness and chroma to three decimals as `hex`, at a hue 30 degrees or more from its own. */
function sameStrength(hex: string): string | undefined {
  const c = lchOf(hex)
  for (let turn = 30; turn < 330; turn += 0.25) {
    const h = (c.h + turn) % 360
    if (!inGamut(c.L, c.C, h)) continue
    const found = hexOf(c.L, c.C, h)
    const k = lchOf(found)
    const gap = Math.min(Math.abs(k.h - c.h), 360 - Math.abs(k.h - c.h))
    if (thousandths(k.L) === thousandths(c.L) && thousandths(k.C) === thousandths(c.C) && gap >= 30) return found
  }
  return undefined
}

test('stronger reads of the idea\'s own pair only the strength of its cool and warm: every other role put to a far color, or cool and warm put to colors of the same strength at another hue, it hands the same pair, for every idea and palette', () => {
  const faults: string[] = []
  const missing: string[] = []
  for (const idea of IDEAS) {
    const own = MODULES[idea].meta.palette
    const far = structuredClone(own)
    const turned = structuredClone(own)
    for (const mode of MODES) {
      const fill = (o: Record<string, unknown>) => {
        for (const key of Object.keys(o)) {
          if (typeof o[key] === 'string') o[key] = FAR[mode]
          else if (o[key] && typeof o[key] === 'object') fill(o[key] as Record<string, unknown>)
        }
      }
      const { cool, warm } = own[mode]
      fill(far[mode] as unknown as Record<string, unknown>)
      far[mode].cool = cool
      far[mode].warm = warm
      for (const role of ['cool', 'warm'] as const) {
        const found = sameStrength(own[mode][role])
        if (found) turned[mode][role] = found
        else missing.push(`${idea} ${mode} ${role}`)
      }
    }
    for (const name of NAMES) {
      const before = JSON.stringify(stronger(own, PALETTES[name]!))
      if (JSON.stringify(stronger(far, PALETTES[name]!)) !== before) faults.push(`${idea} ${name}: another role of its own pair changed what it is handed`)
      if (JSON.stringify(stronger(turned, PALETTES[name]!)) !== before) faults.push(`${idea} ${name}: the hue of its own cool or warm changed what it is handed`)
    }
  }
  // Reached: a color of the same strength at another hue was found for every role.
  expect(missing).toEqual([])
  expect(faults).toEqual([])
})

test('every hue offered stands at least 30 degrees from each idea\'s near and alarm, by night and by day', () => {
  const close: string[] = []
  for (const idea of IDEAS) {
    for (const mode of MODES) {
      for (const role of ['near', 'alarm'] as const) {
        const h = lchOf(MODULES[idea].meta.palette[mode][role]).h
        for (const name of HUE_NAMES) {
          const gap = Math.min(Math.abs(HUES[name] - h), 360 - Math.abs(HUES[name] - h))
          if (gap < 30) close.push(`${name} is ${gap.toFixed(1)} degrees from ${idea}'s ${mode} ${role}`)
        }
      }
    }
  }
  expect(HUE_NAMES).toEqual(['rose', 'gold', 'lime', 'mint', 'teal', 'sky', 'indigo', 'violet'])
  expect(close).toEqual([])
})

/** The contrast of two colors, as WCAG reckons it. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number]
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

test('two picked hues read on the idea\'s ground at least 0.8 of its own cool and warm, or 4.5:1: every idea, both modes, every ordered pair of two hues', () => {
  const faint: string[] = []
  let pairs = 0
  for (const idea of IDEAS) {
    const own = MODULES[idea].meta.palette
    for (const context of HUE_NAMES) {
      for (const week of HUE_NAMES) {
        if (context === week) continue
        pairs++
        const pair = custom(own, context, week)
        for (const mode of MODES) {
          for (const role of ['cool', 'warm'] as const) {
            const [got, was] = [contrast(pair[mode][role], own[mode].ground), contrast(own[mode][role], own[mode].ground)]
            if (got < 4.5 && got < 0.8 * was) faint.push(`${idea} ${context} and ${week} ${mode} ${role}: ${got.toFixed(2)} against its own ${was.toFixed(2)}`)
          }
        }
      }
    }
  }
  expect(pairs).toBe(IDEAS.length * 56)
  expect(faint).toEqual([])
})

test('each color stronger changes reads on the palette\'s ground at least 0.85 of the idea\'s own on its own ground, or 4.5:1: every idea, mode and palette', () => {
  const faint: string[] = []
  let changed = 0
  for (const idea of IDEAS) {
    const own = MODULES[idea].meta.palette
    for (const name of NAMES) {
      const pair = stronger(own, PALETTES[name]!)
      for (const mode of MODES) {
        const pal = PALETTES[name]![mode]
        for (const role of ['cool', 'warm', 'near'] as const) {
          if (pair[mode][role] === pal[role]) continue
          changed++
          const [got, was] = [contrast(pair[mode][role], pal.ground), contrast(own[mode][role], own[mode].ground)]
          if (got < 4.5 && got < 0.85 * was) faint.push(`${idea} ${name} ${mode} ${role}: ${got.toFixed(2)} against its own ${was.toFixed(2)}`)
        }
      }
    }
  }
  // Reached: the table changes roles.
  expect(changed).toBeGreaterThan(30)
  expect(faint).toEqual([])
})

test('two picked hues re-hue every part the idea draws in its own cool or warm, and leave its other parts and roles its own', () => {
  const faults: string[] = []
  let moved = 0
  for (const idea of IDEAS) {
    const own = MODULES[idea].meta.palette
    for (const [context, week] of [...CUSTOM_PAIRS, ['mint', 'indigo'] as [Hue, Hue]]) {
      const pair = custom(own, context, week)
      for (const mode of MODES) {
        const [o, got] = [own[mode], pair[mode]]
        for (const [part, hex] of Object.entries(o.parts)) {
          const want = hex.toLowerCase() === o.cool.toLowerCase() ? got.cool : hex.toLowerCase() === o.warm.toLowerCase() ? got.warm : hex
          if (want !== hex) moved++
          if (got.parts[part] !== want) faults.push(`${idea} ${context} and ${week} ${mode}: the part ${part} is ${got.parts[part]}, not ${want}`)
        }
        if (JSON.stringify({ ...got, cool: '', warm: '', parts: {} }) !== JSON.stringify({ ...o, cool: '', warm: '', parts: {} })) faults.push(`${idea} ${context} and ${week} ${mode}: a role besides cool, warm and the parts moved`)
        if (strengthOf(got.cool).L === 0 || got.cool === o.cool || got.warm === o.warm) faults.push(`${idea} ${context} and ${week} ${mode}: cool or warm kept its own`)
      }
    }
  }
  // Reached: aurora's and plumb's parts are drawn in their own cool or warm.
  expect(moved).toBeGreaterThan(0)
  expect(faults).toEqual([])
})

// Plumb by day: a thread's steepest step from the paper is its color's largest channel difference from the ground
// (its reach) times its strength, the stop at the middle of its cross-section. The furthest thread of its own pair, at
// any week level, is the bound for every palette's; a thread that reaches no further than that keeps its own strength.
const THREAD = /<linearGradient id="sk-thr-(c|w)"[^>]*><stop[^>]*\/><stop[^>]*\/><stop[^>]*\/><stop offset="0.5" stop-color="(#[0-9a-f]{6})" stop-opacity="([\d.]+)"\/>/g
const reachOf = (color: string, ground: string) => Math.max(...[1, 3, 5].map(i => Math.abs(parseInt(color.slice(i, i + 2), 16) - parseInt(ground.slice(i, i + 2), 16))))
const threadsOf = (svg: string, ground: string) =>
  [...svg.matchAll(THREAD)].map(([, side, color, top]) => ({ side: side!, reach: reachOf(color!, ground), top: Number(top) }))

test('plumb by day in each of the seven palettes and every two picked hues: no thread steps further from the paper than the furthest of its own pair, at every week level; one that reaches no further keeps its own strength', { timeoutMs: 120_000 }, () => {
  const faults: string[] = []
  // every level by 1.25: the warm's heat steps by a twentieth, where its reach peaks among them
  const weeks = Array.from({ length: 81 }, (_, i) => i * 1.25)
  const levels = [50, 85].flatMap(context => weeks.map(used => ({ label: `context ${context} week ${used}`, data: told(context, [week(used)]) })))
  const threadsIn = (data: Data, pair?: NonNullable<Picks['pair']>) => {
    const picks: Picks = { place: 'own', copies: 'auto', ...(pair ? { pair } : {}) }
    const palette = pair && typeof pair === 'object' && 'stronger' in pair ? pair.stronger : undefined
    return threadsOf(drawIdeaMode('plumb', data, picks, 'light'), (palette ? PALETTES[palette]!.light : plumb.meta.palette.light).ground)
  }
  const pairs: [string, NonNullable<Picks['pair']>][] = [
    ...NAMES.map((name): [string, NonNullable<Picks['pair']>] => [name, { stronger: name }]),
    ...HUE_NAMES.flatMap(context => HUE_NAMES.filter(other => other !== context).map((week): [string, NonNullable<Picks['pair']>] => [`${context} and ${week}`, { custom: [context, week] }])),
  ]
  expect(pairs.length).toBe(7 + 56)
  const own = levels.flatMap(({ data }) => threadsIn(data))
  const ownTop = Math.max(...own.map(t => t.top))
  const reach = Math.max(...own.map(t => t.reach))
  // Reached: both threads are found at every level, all at one strength.
  expect(own.length).toBe(2 * levels.length)
  expect(own.every(t => t.top === ownTop)).toBe(true)

  for (const [name, pair] of pairs) {
    for (const { label, data } of levels) {
      const threads = threadsIn(data, pair)
      if (threads.length !== 2) faults.push(`${name} ${label}: ${threads.length} threads found`)
      for (const t of threads) {
        // the strength is written to two decimals: half the last one, times the reach, is the slack
        if (t.reach * t.top > reach * ownTop + t.reach * 0.005) faults.push(`${name} ${label}: the ${t.side} thread steps ${(t.reach * t.top).toFixed(1)} from the paper, past its own pair's ${(reach * ownTop).toFixed(1)}`)
        if (t.reach <= reach && t.top !== ownTop) faults.push(`${name} ${label}: the ${t.side} thread reaches ${t.reach}, within ${reach}, yet is drawn at ${t.top}, not ${ownTop}`)
      }
    }
  }
  // Their count and the first ten: over 63 pairs a fault can repeat at every level.
  expect(faults.length === 0 ? [] : [`${faults.length} faults`, ...faults.slice(0, 10)]).toEqual([])
})
