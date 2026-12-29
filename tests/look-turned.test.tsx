// Every color of a backdrop's drawing comes from the pair the idea is handed, a palette's or its own: read from the
// drawing itself, drawn once more with that pair turned. A file of its own for its length: the engine stops a test file
// after ten minutes.
import { expect, test } from 'claude-code/testing'

import { IDEAS } from '../mod/hooks/look'
import { PALETTES } from '../mod/hooks/look/kit'
import type { Data, Palette } from '../mod/hooks/look/kit'
import { placed } from '../mod/hooks/look/place'
import { LEVELS, MODES, MODULES, NAMES, PICKS, colorsOf, told, week } from './look-told'

// ------------------------------------------------------------------------------------------------------------------
// The colors. An idea draws every color from the pair it is handed: so drawn again with its pair turned a little
// (red up, green down), every color moves, save black, white and the two grays of rivers' mask (how much of the
// picture stays under a copy). A color that stays put came from somewhere else: a literal of another hue or gray.
// What this does not hold: a color mixed from the pair with a literal of another hue moves with the pair too, so it
// passes; only reading the code finds that.

const turn = (hex: string) =>
  `#${[1, 3, 5].map((at, i) => Math.max(0, Math.min(255, parseInt(hex.slice(at, at + 2), 16) + [6, -6, 0][i]!)).toString(16).padStart(2, '0')).join('')}`
function turned(p: Palette): Palette {
  const s = p.states
  const f = p.families

  return {
    ground: turn(p.ground),
    deep: turn(p.deep),
    ink: turn(p.ink),
    cool: turn(p.cool),
    warm: turn(p.warm),
    near: turn(p.near),
    alarm: turn(p.alarm),
    workflow: turn(p.workflow),
    states: { running: turn(s.running), quiet: turn(s.quiet), failed: turn(s.failed), done: turn(s.done), ended: turn(s.ended) },
    families: { opus: turn(f.opus), sonnet: turn(f.sonnet), haiku: turn(f.haiku), fable: turn(f.fable), other: turn(f.other) },
    parts: Object.fromEntries(Object.entries(p.parts).map(([name, color]) => [name, turn(color)])),
  }
}
/** The colors that may stay put with the pair turned, in any idea: black and white. */
const STILL = new Set(['#000000', '#ffffff'])
/** The levels of rivers' mask, by night and by day: they may stay put in rivers alone. */
const MASK = new Set(['#7a7a7a', '#999999'])

// Every color a role of a pair names, its states, families and parts too.
const hexesOf = (p: Palette): Set<string> =>
  new Set([p.ground, p.deep, p.ink, p.cool, p.warm, p.near, p.alarm, p.workflow, ...Object.values(p.states), ...Object.values(p.families), ...Object.values(p.parts)].map(hex => hex.toLowerCase()))

test('every color an idea draws in a palette moves with that palette, in either mode, and none of the idea\'s own colors is drawn there unless the palette holds it', { timeoutMs: 480_000 }, () => {
  const faults = new Set<string>()
  const levels: Data[] = [...LEVELS.map(([, data]) => data), told(70, [week(75)]), told(80, [week(83)]), told(96, [week(99)])]

  for (const idea of IDEAS) {
    const scene = placed(MODULES[idea])
    for (const mode of MODES) {
      const own = hexesOf(MODULES[idea].meta.palette[mode])
      for (const name of NAMES) {
        const pair = PALETTES[name]![mode]
        const held = hexesOf(pair)
        for (const data of levels) {
          for (const knobs of PICKS) {
            const [drawn, moved] = [scene(data, { palette: pair, knobs }), scene(data, { palette: turned(pair), knobs })]
            const [before, after] = [colorsOf(drawn), colorsOf(moved)]
            if (before.length !== after.length) faults.add(`${idea} ${name} ${mode} ${knobs.place}: a color came or went with the pair turned`)
            before.forEach((hex, i) => {
              if (hex === after[i] && !STILL.has(hex) && !(idea === 'rivers' && MASK.has(hex))) faults.add(`${idea} ${name} ${mode}: ${hex} stays put`)
              if (own.has(hex) && !held.has(hex) && !STILL.has(hex) && !(idea === 'rivers' && MASK.has(hex))) faults.add(`${idea} ${name} ${mode}: ${hex} is the idea's own color`)
            })
          }
        }
      }
    }
  }
  expect([...faults]).toEqual([])
})

test('every color an idea draws moves with its own pair, in either mode: drawn with its pair turned, none stays put but black, white and rivers\' two mask grays, and none is written another way', { timeoutMs: 240_000 }, () => {
  const faults = new Set<string>()
  const levels: Data[] = [...LEVELS.map(([, data]) => data), told(70, [week(75)]), told(80, [week(83)]), told(96, [week(99)])]

  for (const idea of IDEAS) {
    const scene = placed(MODULES[idea])
    for (const mode of MODES) {
      const pair = MODULES[idea].meta.palette[mode]
      for (const data of levels) {
        for (const knobs of PICKS) {
          const [own, moved] = [scene(data, { palette: pair, knobs }), scene(data, { palette: turned(pair), knobs })]
          const [before, after] = [colorsOf(own), colorsOf(moved)]
          if (before.length !== after.length) faults.add(`${idea} ${mode} ${knobs.place}: a color came or went with the pair turned`)
          before.forEach((hex, i) => {
            if (hex === after[i] && !STILL.has(hex) && !(idea === 'rivers' && MASK.has(hex))) faults.add(`${idea} ${mode}: ${hex} is not drawn from its pair`)
          })
          for (const found of own.matchAll(/\s(fill|stroke|stop-color|flood-color|lighting-color|color)="([^"]*)"/g)) {
            if (!/^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|none|url\(#[\w-]+\))$/.test(found[2] ?? '')) faults.add(`${idea} ${mode}: ${found[1]}="${found[2]}"`)
          }
          if (/rgba?\(|hsla?\(/.test(own)) faults.add(`${idea} ${mode}: a color written as a function`)
        }
      }
    }
  }
  expect([...faults]).toEqual([])
})
