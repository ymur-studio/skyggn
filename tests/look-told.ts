// What the look's drawing tests share (`look-scenes`, `look-palettes`, `look-palettes-blek`, `look-colors`,
// `look-turned`): the ideas' scene files, what a backdrop is told at each level, every place and copies a person can
// pick, the colors a drawing writes, and an idea held in each palette.
import { COPIES, drawIdea, drawIdeaMode } from '../mod/hooks/look'
import type { Idea, Picks } from '../mod/hooks/look'
import * as aurora from '../mod/hooks/look/aurora'
import * as blek from '../mod/hooks/look/blek'
import * as eitr from '../mod/hooks/look/eitr'
import * as fimbul from '../mod/hooks/look/fimbul'
import * as frost from '../mod/hooks/look/frost'
import { stronger } from '../mod/hooks/look/hue'
import type { Hue } from '../mod/hooks/look/hue'
import { both, PALETTES } from '../mod/hooks/look/kit'
import type { Data, SceneModule, UsageWindow } from '../mod/hooks/look/kit'
import * as plumb from '../mod/hooks/look/open'
import { placed, PLACES } from '../mod/hooks/look/place'
import * as rivers from '../mod/hooks/look/rivers'

/** The longest Svg source the engine takes. */
export const LIMIT = 131_072
export const MODULES: Record<Idea, SceneModule> = { rivers, aurora, plumb, eitr, frost, fimbul, blek }
export const MODES = ['dark', 'light'] as const

/** A week told, with its reset as the word handed in. */
export const week = (used: number, resetsWord = 'resets Thu'): UsageWindow => ({ kind: 'seven_day', used, resetsWord })
/** What a backdrop is handed: the context (absent when not told) and the usage windows told. */
export const told = (context: number | undefined, windows: UsageWindow[]): Data => ({ ...(context === undefined ? {} : { context }), parts: [], windows, agents: [], workflows: 0, history: [] })

/** The levels every idea is drawn at: low, mid and high, nothing told, no week, and a window of another kind alone. */
export const LEVELS: [string, Data][] = [
  ['low', told(15, [week(10)])],
  ['mid', told(50, [week(50)])],
  ['high', told(85, [week(90)])],
  ['untold', told(undefined, [])],
  ['noweek', told(50, [])],
  ['fivehour', told(50, [{ kind: 'five_hour', used: 40, resetsWord: 'resets 14:30' }])],
]

/** Every place and every copies value, as a person can pick them. */
export const PICKS: Picks[] = PLACES.flatMap(place => COPIES.map((copies): Picks => ({ place, copies })))

/** The seven palettes' names. */
export const NAMES = Object.keys(PALETTES)
/** The two hued pairs the drawings are checked in, besides the seven palettes. */
export const CUSTOM_PAIRS: [Hue, Hue][] = [['sky', 'rose'], ['violet', 'gold']]

/** Every color a drawing writes, each as `#` and six digits, its letters small. */
export const colorsOf = (svg: string) =>
  (svg.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) ?? []).map(hex => (hex.length === 4 ? `#${[...hex.slice(1)].map(c => c + c).join('')}` : hex).toLowerCase())

const ATTRS = /\s(fill|stroke|stop-color|flood-color|lighting-color|color)="([^"]*)"/g
const FORM = /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|none|url\(#[\w-]+\))$/

/** An idea in each palette of the kit, as the look fold's colors at palette draws it: every fault, and the largest drawing. */
export function inPalettes(idea: Idea): { faults: string[]; largest: number } {
  const faults = new Set<string>()
  let largest = 0
  const scene = placed(MODULES[idea])

  for (const name of NAMES) {
    const pair = stronger(MODULES[idea].meta.palette, PALETTES[name]!)
    for (const [label, data] of [...LEVELS, ['full', told(96, [week(99)])] as [string, Data]]) {
      for (const knobs of PICKS) {
        const picks: Picks = { ...knobs, pair: { stronger: name } }
        const where = `${idea} ${name} ${label} ${knobs.place} ${knobs.copies}`
        const drawings: [string, string][] = [['whole', drawIdea(idea, data, picks)], ...MODES.map((mode): [string, string] => [mode, drawIdeaMode(idea, data, picks, mode)])]
        if (drawings[0]![1] !== drawIdea(idea, data, picks)) faults.add(`${where}: drawn twice differs`)
        // At every level and pick, not one alone: the whole is both modes of the derived pair, each mode its half.
        if (drawings[0]![1] !== both(scene, data, { palette: pair.dark, knobs }, pair)) faults.add(`${where}: the whole is not both modes of ${name}'s pair`)
        for (const [i, mode] of MODES.entries()) if (drawings[i + 1]![1] !== scene(data, { palette: pair[mode], knobs })) faults.add(`${where} ${mode}: not ${name}'s ${mode} half`)
        for (const [part, svg] of drawings) {
          if (!svg.startsWith('<svg')) faults.add(`${where} ${part}: no drawing`)
          if (/NaN|undefined|Infinity/.test(svg)) faults.add(`${where} ${part}: writes NaN, undefined or Infinity`)
          for (const found of svg.matchAll(ATTRS)) if (!FORM.test(found[2] ?? '')) faults.add(`${where} ${part}: ${found[1]}="${found[2]}"`)
          if (/rgba?\(|hsla?\(/.test(svg)) faults.add(`${where} ${part}: a color written as a function`)
          largest = Math.max(largest, svg.length)
          if (svg.length >= 100_000) faults.add(`${where} ${part}: ${svg.length} characters`)
        }
      }
    }
  }
  return { faults: [...faults], largest }
}
