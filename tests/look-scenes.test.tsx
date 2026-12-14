// The four ideas the backdrop draws (rivers, aurora, plumb, eitr), each as the mod hands it to the app: one drawing
// for both modes, in the idea's own palette pair, at the stronger of a palette's of the kit and its own, or in two
// picked hues, its labels where the place says and as many copies as are asked.
// What is held here, read from the drawing itself: every case, place and copies drawn and mounted; the copies a window
// shows; the motion rule; the colors; the reset as the word handed in; a level not told; another kind of window;
// nonsense in the telling; the size; and the lines `SKYGGN-SVG backdrop-…` that a picture of each idea is made from.
//
// The drawing is handed to the kit's `Backdrop` by this file's own `ui.render` hook, for another plugin's scene, so the
// mod's own answer to its own backdrop is never the one checked here. 2.1.330's kit holds each drawing to the rules the
// engine holds a Backdrop to and refuses what breaks one; 2.1.318's kit checks only its length.
import { expect, test } from 'claude-code/testing'

import { AUTO_COPIES, COPIES, IDEAS, drawIdea, drawIdeaMode } from '../mod/hooks/look'
import type { Idea, Picks } from '../mod/hooks/look'
import * as aurora from '../mod/hooks/look/aurora'
import * as eitr from '../mod/hooks/look/eitr'
import { HUE_NAMES, HUES, custom, hexOf, inGamut, lchOf, strengthOf, stronger } from '../mod/hooks/look/hue'
import type { Hue } from '../mod/hooks/look/hue'
import { both, PALETTES } from '../mod/hooks/look/kit'
import type { Copies, Data, Detail, Knobs, Palette, Place, SceneModule, UsageWindow } from '../mod/hooks/look/kit'
import * as plumb from '../mod/hooks/look/open'
import { PLACES, placed } from '../mod/hooks/look/place'
import * as rivers from '../mod/hooks/look/rivers'

// The runner has it, the mod's types don't: a mod has no console.
declare const console: { log: (line: string) => void }

/** The plugin the drawings are mounted for here: not the mod, so its own Backdrop hook leaves them to this file's. */
const OWNER = 'skyggn-scenes'
/**
 * A Backdrop's props as both builds' kits take them: 2.1.330 names the scene `scene`, 2.1.318 names it `id`. Both are
 * given, held in a value of its own so that each build's type takes the field it knows and passes over the other.
 */
function backdropProps(scene: Idea) {
  const props = { scene, id: scene, plugin: OWNER, glass: { blur: 14, opacity: 0.55 } }

  return props
}
/** The longest Svg source the engine takes. */
const LIMIT = 131_072
const MODULES: Record<Idea, SceneModule> = { rivers, aurora, plumb, eitr }
const MODES = ['dark', 'light'] as const

/** A week told, with its reset as the word handed in. */
const week = (used: number, resetsWord = 'resets Thu'): UsageWindow => ({ kind: 'seven_day', used, resetsWord })
/** What a backdrop is handed: the context (absent when not told) and the usage windows told. */
const told = (context: number | undefined, windows: UsageWindow[]): Data => ({ ...(context === undefined ? {} : { context }), parts: [], windows, agents: [], workflows: 0, history: [] })

/** The levels every idea is drawn at: low, mid and high, nothing told, no week, and a window of another kind alone. */
const LEVELS: [string, Data][] = [
  ['low', told(15, [week(10)])],
  ['mid', told(50, [week(50)])],
  ['high', told(85, [week(90)])],
  ['untold', told(undefined, [])],
  ['noweek', told(50, [])],
  ['fivehour', told(50, [{ kind: 'five_hour', used: 40, resetsWord: 'resets 14:30' }])],
]

/** Every place and every copies value, as a person can pick them. */
const PICKS: Picks[] = PLACES.flatMap(place => COPIES.map((copies): Picks => ({ place, copies })))

/** The words of every `<text>`, its tspans joined. */
const textsOf = (svg: string) => [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map(found => (found[1] ?? '').replace(/<[^>]*>/g, ''))

/** One mode's part of a drawing for both modes: the dark root, or the light one (whose names read skl-). */
function modeOf(whole: string, mode: (typeof MODES)[number]): string {
  const light = whole.indexOf('<svg class="sk-mode-light"')

  return mode === 'dark' ? whole.slice(0, light) : whole.slice(light)
}

// ------------------------------------------------------------------------------------------------------------------
// Copies in a window, read from the drawing alone. A copy of a figure is a text that writes it (`50%`, `ctx 50%`,
// `week 50%`). It is shown in a window of w by h CSS pixels unless something over it hides it there: a class a width
// rule of the drawing hides (`@media (max-width|min-width: Npx){.a,.b{display:none}}`), one of rivers' masks for a
// way of standing (`sk-rv-tall-…`, `-mid-…`, `-wide-…`, shown below a shape of 1.57, from 1.57 to 1.95, and from 1.95,
// as rivers sets them), or one of plumb's gates (`sk-gate-<from edge><side kept><pixels>-<fade>`, which keeps one side
// of a line that many pixels in from an edge, taken at the middle of the copy's box). A mask of any other name over a
// figure fails the count, so that a new way of hiding a copy is taught here rather than counted as shown.

type Opened = { name: string; attrs: string }
const attrOf = (attrs: string, key: string) => new RegExp(` ${key}="([^"]*)"`).exec(attrs)?.[1]

function isShown(stack: Opened[], hidden: Set<string>, w: number, h: number): boolean {
  // Where the copy stands across: the middle of the first box in shares of the window, moved by the pixels its groups move.
  let middle: number | undefined
  let moved = 0

  for (const { name, attrs } of stack) {
    const [x, width] = [attrOf(attrs, 'x'), attrOf(attrs, 'width')]
    if (name === 'svg' && middle === undefined && x?.endsWith('%') && width?.endsWith('%')) middle = ((parseFloat(x) + parseFloat(width) / 2) / 100) * w
    const by = /^translate\(([-\d.]+)/.exec(attrOf(attrs, 'transform') ?? '')
    if (by) moved += Number(by[1])
  }
  const across = (middle ?? 0) + moved

  for (const { attrs } of stack) {
    if ((attrOf(attrs, 'class') ?? '').split(' ').some(name => hidden.has(name))) return false
    const mask = /url\(#([^)]+)\)/.exec(attrOf(attrs, 'mask') ?? '')?.[1]
    if (mask === undefined) continue
    const way = /^skl?-rv-(tall|mid|wide)-/.exec(mask)?.[1]
    const gate = /^skl?-gate-([lr])([lr])(\d+)-(\d+)$/.exec(mask)
    if (way !== undefined) {
      if (way !== (w / h < 1.57 ? 'tall' : w / h < 1.95 ? 'mid' : 'wide')) return false
    } else if (gate) {
      const [at, fade] = [Number(gate[3]), Number(gate[4])]
      const line = gate[1] === 'l' ? at + fade / 2 : w - at - fade / 2
      if (gate[2] === 'l' ? across >= line : across <= line) return false
    } else throw new Error(`a figure under the mask ${mask}, which the count cannot read`)
  }

  return true
}

/** How many copies of a figure a window of w by h CSS pixels shows. */
function copiesShown(svg: string, figure: string, w: number, h: number): number {
  const hidden = new Set<string>()

  for (const rule of svg.matchAll(/@media \((max|min)-width: (\d+)px\)\{([^{}]+)\{display:none\}\}/g)) {
    const at = Number(rule[2])
    if (rule[1] === 'max' ? w <= at : w >= at) for (const name of (rule[3] ?? '').split(',')) hidden.add(name.trim().replace(/^\./, ''))
  }
  const words = [figure, `ctx ${figure}`, `week ${figure}`]
  const stack: Opened[] = []
  let count = 0

  for (const token of svg.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    const [, closing, name = '', attrs = '', selfClosed, text] = token
    if (text !== undefined) {
      const isFigure = words.includes(text.trim()) && !stack.some(opened => ['mask', 'defs', 'style'].includes(opened.name))
      if (isFigure && isShown(stack, hidden, w, h)) count++
      continue
    }
    if (closing) stack.pop()
    else if (!selfClosed && !attrs.endsWith('/')) stack.push({ name, attrs })
  }

  return count
}

/** The windows copies are counted in: the wide one every copy has room in, and a laptop's. */
const WIDE = { w: 2792, h: 1382 }
const LAPTOP = { w: 1440, h: 900 }
/** The look library's small and narrow windows (`WINDOWS` in scripts/lib/look.mjs), in CSS pixels. */
const SMALL = { w: 1152, h: 720 }
const NARROW = { w: 1014.4, h: 1242.4 }

// ------------------------------------------------------------------------------------------------------------------
// The motion rule, read from one mode of a drawing: every class a CSS rule animates, every element carrying one, and
// the reduced-motion rule. Each element that animates must carry a class the reduced-motion rule stops, and that rule
// must come after every animation rule (same weight: the later wins). An animation the rule cannot reach (on an id, an
// element name, a style attribute, or SMIL) is a fault of its own.

function motionOf(svg: string): { animated: string[]; faults: string[] } {
  const css = [...svg.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(found => found[1] ?? '').join('\n')
  const animated = new Set<string>()
  const faults: string[] = []
  let lastMove = -1

  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const moves = (rule[2] ?? '').split(';').some(line => /^\s*animation(-name)?\s*:/.test(line) && !/:\s*none\s*$/.test(line))
    if (!moves) continue
    lastMove = Math.max(lastMove, rule.index ?? 0)
    for (const part of (rule[1] ?? '').split(',')) {
      const selector = part.trim()
      if (/^\.[\w-]+$/.test(selector)) animated.add(selector.slice(1))
      else faults.push(`an animation on "${selector}", which is no class the rule can stop`)
    }
  }
  const stops = [...css.matchAll(/@media \(prefers-reduced-motion: ?reduce\)\{([^{}]+)\{animation: ?none;?\}\}/g)]
  const stopped = new Set(stops.flatMap(found => (found[1] ?? '').split(',').map(part => part.trim().replace(/^\./, ''))))
  const elements = [...svg.matchAll(/<([a-zA-Z]+)\b[^>]*\sclass="([^"]*)"/g)].map(found => ({ name: found[1] ?? '', classes: (found[2] ?? '').split(' ') }))
  const moving = elements.filter(element => element.classes.some(name => animated.has(name)))

  if (moving.length > 0 && stops.length !== 1) faults.push(`${stops.length} reduced-motion rules where one is wanted`)
  if (moving.length > 0 && stops.length > 0 && (stops[0]?.index ?? 0) < lastMove) faults.push('the reduced-motion rule comes before an animation rule')
  for (const element of moving) if (!element.classes.some(name => stopped.has(name))) faults.push(`a ${element.name} of class "${element.classes.join(' ')}" moves and the reduced-motion rule does not stop it`)
  if (/<(animate|animateTransform|animateMotion|set)\b/.test(svg)) faults.push('SMIL animation')
  if (/\sstyle="[^"]*animation/.test(svg)) faults.push('an animation in a style attribute')

  return { animated: moving.map(element => element.classes.join(' ')), faults }
}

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
const colorsOf = (svg: string) =>
  (svg.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) ?? []).map(hex => (hex.length === 4 ? `#${[...hex.slice(1)].map(c => c + c).join('')}` : hex).toLowerCase())
/** The colors that may stay put with the pair turned, in any idea: black and white. */
const STILL = new Set(['#000000', '#ffffff'])
/** The levels of rivers' mask, by night and by day: they may stay put in rivers alone. */
const MASK = new Set(['#7a7a7a', '#999999'])

// ------------------------------------------------------------------------------------------------------------------

for (const idea of IDEAS) {
  test(`${idea} at low, mid, high, nothing told, no week and a five-hour window alone, at every place and copies, both modes: the same drawing twice, no NaN, every figure told written`, { timeoutMs: 30_000 }, () => {
    const faults: string[] = []

    for (const [label, data] of LEVELS) {
      for (const picks of PICKS) {
        const where = `${label} ${picks.place} ${picks.copies}`
        const whole = drawIdea(idea, data, picks)

        if (whole !== drawIdea(idea, data, picks)) faults.push(`${where} drawn twice differs`)
        if (!whole.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') || !whole.includes('class="sk-mode-dark"') || !whole.includes('class="sk-mode-light"')) faults.push(`${where} not one drawing for both modes`)
        if (/NaN|undefined|Infinity/.test(whole)) faults.push(`${where} writes NaN, undefined or Infinity`)
        const ids = [...whole.matchAll(/ id="([^"]+)"/g)].map(found => found[1] ?? '')
        if (new Set(ids).size !== ids.length) faults.push(`${where} an id drawn twice (the two modes share one?)`)
        for (const mode of MODES) {
          const words = textsOf(modeOf(whole, mode)).join(' | ')
          const context = data.context === undefined ? undefined : `${data.context}%`
          const seven = data.windows.find(w => w.kind === 'seven_day')
          if (context !== undefined && !words.includes(context)) faults.push(`${where} ${mode}: no context figure ${context}`)
          if (seven && !words.includes(`${seven.used}%`)) faults.push(`${where} ${mode}: no week figure ${seven.used}%`)
          if (seven && !words.includes('resets Thu')) faults.push(`${where} ${mode}: no reset word`)
        }
      }
    }
    expect(faults).toEqual([])
  })
}

// Each idea in each palette of the kit, as the look fold's colors at palette draws it.
const NAMES = Object.keys(PALETTES)
const ATTRS = /\s(fill|stroke|stop-color|flood-color|lighting-color|color)="([^"]*)"/g
const FORM = /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|none|url\(#[\w-]+\))$/

for (const idea of IDEAS) {
  test(`${idea} in each of the seven palettes, at every level (and one near full), place and copies, whole and in each mode: the scene drawn in the stronger of that palette's pair and its own, the same drawing twice, nothing unwritten, every color attribute a color, and every drawing under 100,000 characters`, { timeoutMs: 240_000 }, () => {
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
    expect([...faults]).toEqual([])
    expect(largest).toBeLessThan(LIMIT)
  })
}

// Every color a role of a pair names, its states, families and parts too.
const hexesOf = (p: Palette): Set<string> =>
  new Set([p.ground, p.deep, p.ink, p.cool, p.warm, p.near, p.alarm, p.workflow, ...Object.values(p.states), ...Object.values(p.families), ...Object.values(p.parts)].map(hex => hex.toLowerCase()))

test('every color an idea draws in a palette moves with that palette, in either mode, and none of the idea\'s own colors is drawn there unless the palette holds it', { timeoutMs: 240_000 }, () => {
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

test('copies counted in the wide window (2792 by 1382): each figure shows once or more and never more than asked, the more numerous as many as asked; auto is the idea\'s own count at its own place and three at a shared one', () => {
  const data = told(37, [week(64)])
  const counts: string[] = []
  const wanted: string[] = []

  for (const idea of IDEAS) {
    for (const place of PLACES) {
      for (const copies of COPIES) {
        const asked = copies === 'auto' ? (place === 'own' ? AUTO_COPIES[idea] : 3) : copies
        for (const mode of MODES) {
          const svg = drawIdeaMode(idea, data, { place, copies }, mode)
          const [context, seven] = [copiesShown(svg, '37%', WIDE.w, WIDE.h), copiesShown(svg, '64%', WIDE.w, WIDE.h)]
          const fits = context >= 1 && seven >= 1 && context <= asked && seven <= asked && Math.max(context, seven) === asked

          counts.push(`${idea} ${place} ${copies} ${mode}: ${fits ? `as asked (${asked})` : `context ${context}, week ${seven}`}`)
          wanted.push(`${idea} ${place} ${copies} ${mode}: as asked (${asked})`)
        }
      }
    }
  }
  expect(counts).toEqual(wanted)
})

test('auto draws exactly what the idea\'s own count draws at its own place (rivers 2, aurora 3, plumb 2, eitr 3), and what three draw at a shared place', { timeoutMs: 30_000 }, () => {
  const asCopies = (count: number): Copies => (count === 1 ? 1 : count === 2 ? 2 : 3)

  for (const idea of IDEAS) {
    for (const place of PLACES) {
      const count = asCopies(place === 'own' ? AUTO_COPIES[idea] : 3)
      for (const [label, data] of LEVELS) expect(`${idea} ${place} ${label} ${drawIdea(idea, data, { place, copies: 'auto' }) === drawIdea(idea, data, { place, copies: count })}`).toBe(`${idea} ${place} ${label} true`)
    }
  }
})

test('plumb shows the same copies for 3 as for 2 in a laptop window (1440 by 900), and a third copy of each figure in the wide window', () => {
  const data = told(37, [week(64)])
  const shown = (copies: Copies, window: { w: number; h: number }) =>
    MODES.map(mode => {
      const svg = drawIdeaMode('plumb', data, { place: 'own', copies }, mode)

      return `${copiesShown(svg, '37%', window.w, window.h)}/${copiesShown(svg, '64%', window.w, window.h)}`
    }).join(' ')

  expect(shown(3, LAPTOP)).toBe(shown(2, LAPTOP))
  expect([shown(2, WIDE), shown(3, WIDE)]).toEqual(['2/2 2/2', '3/3 3/3'])
})

test('one copy asked is one copy of the context in every window: the wide one, the small one and the narrow one, at every place, in both modes, and the week shows', () => {
  const data = told(37, [week(64)])
  const counts: string[] = []
  const wanted: string[] = []

  for (const idea of IDEAS) {
    for (const place of PLACES) {
      for (const mode of MODES) {
        const svg = drawIdeaMode(idea, data, { place, copies: 1 }, mode)
        for (const [name, window] of [['wide', WIDE], ['small', SMALL], ['narrow', NARROW]] as const) {
          const [context, seven] = [copiesShown(svg, '37%', window.w, window.h), copiesShown(svg, '64%', window.w, window.h)]

          counts.push(`${idea} ${place} ${mode} ${name}: context ${context}, week ${seven >= 1 ? 'shown' : 'not shown'}`)
          wanted.push(`${idea} ${place} ${mode} ${name}: context 1, week shown`)
        }
      }
    }
  }
  expect(counts).toEqual(wanted)
})

test('the motion rule: every element a drawing animates, found from its own style, is stopped by one prefers-reduced-motion: reduce rule, in both modes; rivers animates nothing, and aurora, plumb and eitr move', { timeoutMs: 30_000 }, () => {
  const faults: string[] = []
  const moves: string[] = []

  for (const idea of IDEAS) {
    let movesAny = false

    for (const [label, data] of LEVELS) {
      for (const picks of PICKS) {
        const whole = drawIdea(idea, data, picks)
        for (const mode of MODES) {
          const { animated, faults: found } = motionOf(modeOf(whole, mode))
          if (animated.length > 0) movesAny = true
          faults.push(...found.map(fault => `${idea} ${label} ${picks.place} ${picks.copies} ${mode}: ${fault}`))
        }
      }
    }
    moves.push(`${idea} ${movesAny ? 'moves' : 'is still'}`)
  }
  expect(faults).toEqual([])
  expect(moves).toEqual(['rivers is still', 'aurora moves', 'plumb moves', 'eitr moves'])
})

// A palette's pair is handed to an idea at the stronger of the two: what `stronger` gives each idea, in each mode and
// palette, `cool / warm`, `=` where it is the palette's own, `near` where `near` follows the new `warm`.
const STRONGER = [
  '== dark',
  'rivers | grid =/= | paper =/= | warm #c8976d/#60a478 | lit =/#c18259 | hologram #cb8da6/= | ember =/= | mono =/=',
  'aurora | grid #12eefe/#c19306 near | paper =/= | warm #fe930d/#02b968 | lit #1dd6fe/#ea7708 | hologram #fd75b3/#d68611 | ember #fea405/#ff560d near | mono =/=',
  'plumb | grid =/= | paper =/= | warm #f0b079/#6bd995 | lit =/#fe9e5c | hologram #f4a4c4/= | ember =/= | mono =/=',
  'eitr | grid =/= | paper =/= | warm #b99a81/#63c689 | lit =/#ee965a | hologram #bb94a3/= | ember =/= | mono =/=',
  '== light',
  'rivers | grid =/= | paper =/= | warm #72492f/#62a477 | lit =/#c57e65 | hologram =/= | ember =/= | mono =/=',
  'aurora | grid =/= | paper =/= | warm #95552b/#078849 | lit =/#bb4816 | hologram #725998/#a55e00 | ember =/= | mono =/=',
  'plumb | grid =/= | paper =/= | warm #915124/#2b8f54 | lit =/#b75c39 | hologram #6e5495/= | ember =/= | mono =/=',
  'eitr | grid =/= | paper =/= | warm #6f4b35/#438158 | lit =/#9f5e47 | hologram =/= | ember =/= | mono =/=',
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

// The two hued pairs the drawings below are checked in, besides the seven palettes.
const CUSTOM_PAIRS: [Hue, Hue][] = [['sky', 'rose'], ['violet', 'gold']]

test('a drawing in a palette holds no color of the idea\'s own cool, warm or near; a drawing in two picked hues none of its own cool or warm: every idea, at low, mid and high, every place and copies, whole', { timeoutMs: 60_000 }, () => {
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
  expect(pairs).toBe(4 * 56)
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

test('every color an idea draws moves with its own pair, in either mode: drawn with its pair turned, none stays put but black, white and rivers\' two mask grays, and none is written another way', { timeoutMs: 60_000 }, () => {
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

test('the reset is the word handed in, as it stands: the same drawing whatever resetsIn says, no reset with no word, and its letters escaped', { timeoutMs: 60_000 }, () => {
  const faults: string[] = []

  for (const idea of IDEAS) {
    for (const picks of PICKS) {
      const where = `${idea} ${picks.place} ${picks.copies}`
      const handed = drawIdea(idea, told(50, [week(64)]), picks)
      for (const resetsIn of [1, 100, 4300, 10_000, -5, Number.NaN]) {
        if (drawIdea(idea, told(50, [{ ...week(64), resetsIn }]), picks) !== handed) faults.push(`${where}: resetsIn ${resetsIn} changes the drawing`)
      }
      const bare = drawIdea(idea, told(50, [{ kind: 'seven_day', used: 64 }]), picks)
      if (drawIdea(idea, told(50, [{ kind: 'seven_day', used: 64, resetsIn: 4300 }]), picks) !== bare) faults.push(`${where}: resetsIn with no word draws something`)
      if (drawIdea(idea, told(50, [week(64, '')]), picks) !== bare) faults.push(`${where}: an empty word draws something`)
      const words = textsOf(bare).join(' | ')
      if (/reset|left|\d+[dhm]\b|\bin \d/.test(words)) faults.push(`${where}: with no word it writes ${words}`)
      // The words the mod hands in: a clock time, a weekday or a date after the word resets (the date the longest, at
      // thirteen characters), and a longer one. Each line that names the reset is the word as it stands: alone, or at
      // plumb's own place after the week's word (`week · resets Thu`).
      for (const word of ['resets Thu', 'resets 14:30', 'resets Dec 12', 'resets Wed 23:59']) {
        const mode = modeOf(drawIdea(idea, told(50, [week(64, word)]), picks), 'dark')
        const lines = textsOf(mode).filter(text => text.includes('reset'))
        const allowed = [word, ...(idea === 'plumb' && picks.place === 'own' ? [`week · ${word}`] : [])]
        if (lines.length === 0) faults.push(`${where}: "${word}" not written`)
        for (const line of lines) if (!allowed.includes(line)) faults.push(`${where}: the reset line "${line}" is not the word "${word}" as it stands`)
        if (/\b\d+d\b|\d+h\d*\b|\bleft\b/.test(textsOf(mode).join(' | '))) faults.push(`${where}: a countdown beside "${word}"`)
      }
      const odd = drawIdea(idea, told(50, [week(64, 'resets <Thu> & "soon"\u0007')]), picks)
      if (odd.includes('\u0007') || /&(?!amp;|lt;|gt;|quot;|apos;)/.test(odd) || /<(?![a-zA-Z/])/.test(odd)) faults.push(`${where}: the word is not escaped`)
      if (!odd.includes('resets &lt;Thu&gt; &amp; &quot;soon&quot; ')) faults.push(`${where}: the odd word is not written`)
    }
  }
  expect(faults).toEqual([])
})

test('a copy by the prompt is drawn at one size, its week and its context alike (to the rounding of a box\'s height), with each reset word the mod hands in, the longest (resets Dec 12) among them, in a wide window and a laptop\'s', () => {
  const faults: string[] = []
  // Each part of a copy the shared layer lays by the prompt: the box it stands in (in shares of the window) and its
  // viewBox, whose top is 24 units over the frame for the week's part and 48 units down for the context's. (An idea's
  // own marks, which plumb keeps in label groups of its own, stand in other boxes.)
  const partsOf = (svg: string) =>
    [...svg.matchAll(/<g class="sk-label"[^>]*><svg( class="[^"]*")? x="([\d.]+)%" y="([\d.]+)%" width="([\d.]+)%" height="([\d.]+)%" viewBox="(0 (?:-24|48) [\d.]+ [\d.]+)"/g)].map(found => {
      const [, , x = '', , width = '', height = '', box = ''] = found
      const [, , w = 0, h = 0] = box.split(' ').map(Number)

      return { x, width: Number(width), height: Number(height), w, h }
    })

  for (const idea of IDEAS) {
    for (const copies of COPIES) {
      for (const word of ['resets Thu', 'resets 14:30', 'resets Dec 12', 'resets Wed 23:59']) {
        for (const [context, used] of [[50, 64], [100, 100]] as const) {
          const svg = drawIdeaMode(idea, told(context, [week(used, word)]), { place: 'foot', copies }, 'dark')
          const parts = partsOf(svg)
          const xs = [...new Set(parts.map(part => part.x))]
          if (parts.length !== 2 * xs.length) faults.push(`${idea} ${copies} ${word}: ${parts.length} parts for ${xs.length} copies`)
          for (const x of xs) {
            const [upper, lower] = parts.filter(part => part.x === x)
            if (!upper || !lower) continue
            if (upper.w !== lower.w) faults.push(`${idea} ${copies} ${word} at ${x}%: the week's part ${upper.w} units across, the context's ${lower.w}`)
            for (const window of [WIDE, LAPTOP]) {
              // `meet`: the scale is the smaller of the room across over the box's width and the room down over its
              // height. Each part's height is written to a tenth of a percent, so where the height sets the scale the
              // two parts can part by that rounding alone (the context's about 2% the larger): 3% is let pass, where a
              // long reset word shrinking the week's part alone took 9 to 14% off it.
              const scale = (part: typeof upper) => Math.min(((part.width / 100) * window.w) / part.w, ((part.height / 100) * window.h) / part.h)
              if (scale(upper) < scale(lower) * 0.97) faults.push(`${idea} ${copies} ${word} at ${x}% in ${window.w}: the week drawn at ${scale(upper).toFixed(3)}, the context at ${scale(lower).toFixed(3)}`)
            }
          }
        }
      }
    }
  }
  expect(faults).toEqual([])
})

/**
 * A drawing with every word and every label taken out: each text element, and each label group (class `sk-label`, or
 * `skl-label` in the light copy) with all it holds, so that what is left is the picture alone.
 */
function wordless(svg: string): string {
  const plain = svg.replace(/<text\b[^>]*>[\s\S]*?<\/text>/g, '')
  let kept = ''
  let depth = 0

  for (const token of plain.matchAll(/<(\/?)g\b([^>]*?)(\/?)>|<[^>]*>|[^<]+/g)) {
    const [whole, closing, attrs = '', selfClosed] = token
    const isG = whole.startsWith('<g') || whole.startsWith('</g')
    if (depth > 0) {
      if (isG && !selfClosed) depth += closing ? -1 : 1
      continue
    }
    if (isG && !closing && !selfClosed && /\bclass="skl?-label"/.test(attrs)) {
      depth = 1
      continue
    }
    kept += whole
  }

  return kept
}

test('a context not told (absent, NaN or infinite) draws no figure and no ctx word, and not as a context of 0, at every place, with the week or without', { timeoutMs: 30_000 }, () => {
  const faults: string[] = []

  for (const idea of IDEAS) {
    for (const picks of PICKS) {
      for (const windows of [[week(64)], []]) {
        const absent = drawIdea(idea, told(undefined, windows), picks)
        const words = textsOf(absent).join(' | ')
        const where = `${idea} ${picks.place} ${picks.copies} ${windows.length ? 'week' : 'nothing'}`

        if (/ctx/.test(words)) faults.push(`${where}: writes ctx`)
        if (words.replace(/64%/g, '').includes('%')) faults.push(`${where}: a figure not told: ${words}`)
        if (windows.length === 0 && /<text/.test(absent)) faults.push(`${where}: words with nothing told`)
        for (const context of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
          if (drawIdea(idea, told(context, windows), picks) !== absent) faults.push(`${where}: context ${context} draws otherwise than none`)
        }
        // Nor does it draw as a context of 0: with every word and label taken out of both, the picture untold and the
        // picture at 0 differ, so a level drawn as a shape (its lowest) is caught as well as one written.
        const zero = drawIdea(idea, told(0, windows), picks)
        if (wordless(absent) === wordless(zero)) faults.push(`${where}: draws as a context of 0`)
        // rivers untold has no cold water: no threads of current, and one polygon fewer than at 0 (its water's body).
        if (idea === 'rivers') {
          const count = (svg: string, name: string) => (svg.match(new RegExp(`<${name}\\b`, 'g')) ?? []).length
          if (count(absent, 'polyline') !== 0) faults.push(`${where}: rivers draws threads of current with no context`)
          if (count(absent, 'polygon') !== count(zero, 'polygon') - 2) faults.push(`${where}: rivers draws a body of cold water with no context`)
        }
      }
    }
  }
  expect(faults).toEqual([])
})

test('only a seven_day window with a level is the week: a five-hour window, a spend limit, an unknown kind or a week whose level is no number alone draws as no window, and before the week changes nothing', { timeoutMs: 30_000 }, () => {
  const faults: string[] = []
  const others: UsageWindow[] = [
    { kind: 'five_hour', used: 64, resetsWord: 'resets 14:30' },
    { kind: 'spend_limit', used: 112 },
    { kind: 'seven_day_opus', used: 64, resetsWord: 'resets Thu' },
    { kind: 'seven_day', used: Number.NaN, resetsWord: 'resets Thu' },
  ]

  for (const idea of IDEAS) {
    for (const picks of PICKS) {
      const none = drawIdea(idea, told(50, []), picks)
      const alone = drawIdea(idea, told(50, [week(64)]), picks)
      for (const other of others) {
        const where = `${idea} ${picks.place} ${picks.copies} ${other.kind} ${other.used}`
        if (drawIdea(idea, told(50, [other]), picks) !== none) faults.push(`${where}: drawn as a week`)
        if (drawIdea(idea, told(50, [other, week(64)]), picks) !== alone) faults.push(`${where}: changes the week beside it`)
      }
    }
  }
  expect(faults).toEqual([])
})

test('a drawing is total: a key that names no idea answers nothing, and absent picks, absent data, absent or null windows or a window that is no object draw as the idea untold there, never a throw', { timeoutMs: 30_000 }, () => {
  const faults: string[] = []
  // Called as the types do not allow, as a stored value or an option read unchecked would reach them.
  const call = (idea: unknown, data: unknown, picks: unknown, mode?: unknown): unknown => {
    try {
      return mode === undefined ? Reflect.apply(drawIdea, undefined, [idea, data, picks]) : Reflect.apply(drawIdeaMode, undefined, [idea, data, picks, mode])
    } catch (error) {
      return `threw ${String(error)}`
    }
  }
  const own: Picks = { place: 'own', copies: 'auto' }

  for (const key of ['frost', 'open', 'off', '', undefined, null, 3, 'toString', 'constructor', '__proto__', 'hasOwnProperty']) {
    for (const mode of [undefined, 'dark', 'light']) {
      const drawn = call(key, told(50, [week(64)]), own, mode)
      if (drawn !== '') faults.push(`${String(key)} ${String(mode)}: ${String(drawn).slice(0, 80)}`)
    }
  }
  for (const idea of IDEAS) {
    for (const mode of [undefined, 'dark', 'light']) {
      const say = (what: string, got: unknown, want: unknown) => {
        if (got !== want) faults.push(`${idea} ${String(mode)} ${what}: ${String(got).slice(0, 80)}`)
      }
      const drawnAs = (data: Data, picks: Picks) => (mode === undefined ? drawIdea(idea, data, picks) : drawIdeaMode(idea, data, picks, mode === 'light' ? 'light' : 'dark'))
      say('no picks', call(idea, told(50, [week(64)]), undefined, mode), drawnAs(told(50, [week(64)]), own))
      say('picks of nothing', call(idea, told(50, [week(64)]), {}, mode), drawnAs(told(50, [week(64)]), own))
      say('no data', call(idea, undefined, own, mode), drawnAs(told(undefined, []), own))
      say('null data', call(idea, null, own, mode), drawnAs(told(undefined, []), own))
      const { windows: _dropped, ...rest } = told(50, [])
      say('no windows', call(idea, rest, own, mode), drawnAs(told(50, []), own))
      say('null windows', call(idea, { ...rest, windows: null }, own, mode), drawnAs(told(50, []), own))
      say('windows not a list', call(idea, { ...rest, windows: 'seven_day' }, own, mode), drawnAs(told(50, []), own))
      for (const odd of [null, undefined, 7, 'seven_day', true]) {
        for (const place of PLACES) {
          const picks: Picks = { place, copies: 'auto' }
          say(`a window ${String(odd)} at ${place}`, call(idea, { ...rest, windows: [odd, week(64)] }, picks, mode), drawnAs(told(50, [week(64)]), picks))
        }
      }
    }
  }
  expect(faults).toEqual([])
})

test('nonsense in the telling throws nothing and writes no NaN: a NaN, a negative, a level over 100, an unknown kind, a control character, an unknown knob', { timeoutMs: 60_000 }, () => {
  const nonsense: Data[] = [
    told(Number.NaN, [{ kind: 'seven_day', used: Number.NaN, resetsWord: 'resets Thu' }]),
    told(-20, [week(-5)]),
    told(250, [week(180)]),
    told(100, [week(100)]),
    told(0, [week(0)]),
    told(0.4, [week(0.3)]),
    told(50, [{ kind: '', used: 50 }, { kind: 'seven_day', used: 1e9, resetsIn: -1, resetsWord: '\u0000\u001f' }, week(30)]),
    { context: 50, window: -1, buffer: Number.NaN, parts: [['system', Number.NaN], ['', -3]], windows: [week(50)], agents: [], workflows: -2, history: [Number.NaN, 1e9] },
  ]
  const faults: string[] = []

  for (const idea of IDEAS) {
    for (const data of nonsense) {
      for (const picks of PICKS) {
        const knobs: Knobs = { ...picks }
        Reflect.set(knobs, 'place', picks.place === 'own' ? 'beside' : picks.place)
        Reflect.set(knobs, 'copies', picks.copies === 'auto' ? 7 : picks.copies)
        for (const asked of [picks, knobs]) {
          try {
            const drawn = MODES.map(mode => placed(MODULES[idea])(data, { palette: MODULES[idea].meta.palette[mode], knobs: asked })).join('')
            if (/NaN|undefined|Infinity/.test(drawn)) faults.push(`${idea} ${JSON.stringify(data.windows)} ${JSON.stringify(asked)}: writes NaN`)
            if (drawn.includes('\u0000')) faults.push(`${idea}: a control character written`)
          } catch (error) {
            faults.push(`${idea} ${JSON.stringify(asked)}: threw ${String(error)}`)
          }
        }
      }
    }
  }
  expect(faults).toEqual([])
})

test('the largest case of every idea stays under the engine\'s 131,072 characters, with three copies, every place, the highest levels and a long reset word', { timeoutMs: 120_000 }, () => {
  let largest = { size: 0, at: '' }

  for (const idea of IDEAS) {
    for (const context of [undefined, 2, 50, 85, 96, 100]) {
      for (const used of [undefined, 1, 50, 90, 99, 100]) {
        for (const picks of PICKS) {
          const windows: UsageWindow[] = used === undefined ? [] : [{ kind: 'five_hour', used: 40, resetsWord: 'resets 14:30' }, week(used, 'resets Wed 23:59')]
          const size = drawIdea(idea, told(context, windows), picks).length
          if (size > largest.size) largest = { size, at: `${idea} ctx ${context} week ${used} ${picks.place} ${picks.copies}` }
        }
      }
    }
  }
  console.log(`the largest backdrop drawing: ${largest.size} characters (${largest.at})`)
  expect(largest.size).toBeLessThan(LIMIT)
})

for (const idea of IDEAS) {
  test(`${idea} mounts as a Backdrop the kit takes as drawn, at every level, place and copies (2.1.330's kit checks its content, 2.1.318's only its length)`, { timeoutMs: 60_000 }, async ($, on) => {
    let source = ''

    on('ui.render', { component: 'Backdrop' }, ($$, e, next) => {
      if (e.surface !== 'desktop' || e.props.plugin !== OWNER) return next(e)
      const { Svg } = $$.ui.resolve(e)

      return <Svg source={source} alt="backdrop" isInteractive />
    })
    const mounted = async () => {
      const ui = await $.ui.mount({ plugin: 'skyggn', surface: 'desktop', component: 'Backdrop', requestId: 'backdrop', props: backdropProps(idea) })
      const svg = await ui.find({ type: 'Svg' })

      await ui.unmount()

      return svg?.props.source
    }
    const cases: [string, Data, Picks][] = [
      ...LEVELS.flatMap(([label, data]) => PLACES.map((place): [string, Data, Picks] => [label, data, { place, copies: 'auto' }])),
      ...PICKS.filter(picks => picks.copies !== 'auto').map((picks): [string, Data, Picks] => ['mid', told(50, [week(50)]), picks]),
    ]
    const refused: string[] = []

    for (const [label, data, picks] of cases) {
      source = drawIdea(idea, data, picks)
      if ((await mounted()) !== source) refused.push(`${label} ${picks.place} ${picks.copies}`)
    }
    expect(refused).toEqual([])
  })
}

// ------------------------------------------------------------------------------------------------------------------
// Extra labels. The figures every one of them writes: a five-hour window beside the week, the window's size, its parts
// (four, so that the fourth is left out) and the room kept free at its top. Each detail is found in a drawing by the
// words it writes alone: the reset `resets Thu`, the five-hour reading `5h`, the tokens `270k of 1M`, the three largest
// parts by name and whole percent, and where it compacts.
const FIVE: UsageWindow = { kind: 'five_hour', used: 40, resetsWord: 'resets 14:30' }
const extrasTold = (context: number, used: number): Data => ({
  context,
  window: 1_000_000,
  buffer: 10,
  parts: [['messages', 12], ['tools', 8], ['memory', 4], ['skills', 3]],
  windows: [FIVE, week(used)],
  agents: [],
  workflows: 0,
  history: [],
})
const EXTRAS_TOLD = extrasTold(27, 60)
const ALL_DETAILS: Detail[] = ['reset', 'breakdown', 'tokens', 'compact', 'five']
const SAYS: Record<Detail, (line: string) => boolean> = {
  reset: line => line.includes('resets Thu'),
  breakdown: line => /^(messages 12%|tools 8%|memory 4%)$/.test(line),
  tokens: line => line === '270k of 1M',
  compact: line => line === 'compacts at 90%',
  five: line => /(^| )5h( |$)/.test(line),
}
/** The details a drawing writes, read from its dark half's texts, in the kit's order. */
const writes = (svg: string) => {
  const lines = textsOf(modeOf(svg, 'dark'))

  return ALL_DETAILS.filter(name => lines.some(SAYS[name]))
}
/** Every set of details a person can tick that the tests draw: none, each alone, and all five. */
const TICKS: Detail[][] = [[], ...ALL_DETAILS.map(name => [name]), ALL_DETAILS]
/** What each shared place has room for. */
const ROOM: Record<Exclude<Place, 'own'>, Detail[]> = { foot: ['reset', 'five'], top: ALL_DETAILS, split: ALL_DETAILS }

test('in the picture each idea writes exactly the ticked details its scene declares: rivers the reset and 5h, aurora the reset, plumb the reset, tokens, breakdown and compact, eitr the reset and 5h', () => {
  const faults: string[] = []
  expect(Object.fromEntries(IDEAS.map(idea => [idea, MODULES[idea].meta.details]))).toEqual({
    rivers: ['reset', 'five'],
    aurora: ['reset'],
    plumb: ['reset', 'breakdown', 'tokens', 'compact'],
    eitr: ['reset', 'five'],
  })
  for (const idea of IDEAS) {
    const declared = MODULES[idea].meta.details ?? []
    for (const ticked of TICKS) {
      const drawn = writes(drawIdea(idea, EXTRAS_TOLD, { place: 'own', copies: 'auto', details: ticked }))
      const wanted = ALL_DETAILS.filter(name => ticked.includes(name) && declared.includes(name))
      if (drawn.join() !== wanted.join()) faults.push(`${idea} ticked [${ticked.join()}]: writes [${drawn.join()}], not [${wanted.join()}]`)
    }
    // 5h is written only while a five-hour window is told.
    const noFive = writes(drawIdea(idea, { ...EXTRAS_TOLD, windows: [week(60)] }, { place: 'own', copies: 'auto', details: ALL_DETAILS }))
    if (noFive.includes('five')) faults.push(`${idea}: 5h with no five-hour window`)
  }
  expect(faults).toEqual([])
})

test('at the shared places: by the prompt the reset and 5h only; at the top all five ticked, the reset and 5h with the week and the rest under the context; at top and prompt the context\'s lines at the top and the week\'s at the foot, each once to a copy of its reading', { timeoutMs: 60_000 }, () => {
  const faults: string[] = []
  // A copy's parts, each the text it writes and the side it stands on: the foot's are moved up from the window's foot by
  // pixels, the top's are not moved down.
  const sidesOf = (svg: string) =>
    modeOf(svg, 'dark')
      .split('<g class="sk-label"')
      .slice(1)
      .map(part => ({ side: /^ transform="translate\([-\d.]+ -[\d.]+\)"/.test(part) ? 'foot' : 'top', lines: textsOf(part) }))
  const count = (parts: { side: string; lines: string[] }[], side: string, says: (line: string) => boolean) => parts.filter(each => each.side === side).flatMap(each => each.lines).filter(says).length
  const isContext = (line: string) => /(^| )ctx( |$)/.test(line)
  const isWeek = (line: string) => /(^| )week( |$)/.test(line)

  for (const idea of IDEAS) {
    for (const place of ['foot', 'top', 'split'] as const) {
      for (const copies of ['auto', 1, 3] as const) {
        for (const ticked of TICKS) {
          const where = `${idea} ${place} ${copies} [${ticked.join()}]`
          const svg = drawIdea(idea, EXTRAS_TOLD, { place, copies, details: ticked })
          const wanted = ALL_DETAILS.filter(name => ticked.includes(name) && ROOM[place].includes(name))
          const drawn = writes(svg)
          if (drawn.join() !== wanted.join()) faults.push(`${where}: writes [${drawn.join()}], not [${wanted.join()}]`)
          if (textsOf(svg).some(line => line.includes('skills'))) faults.push(`${where}: a fourth part written`)
          // Each line stands with its reading: the reset and 5h with the week, the rest under the context, one to each
          // copy of that reading; at top and prompt on that reading's side alone.
          const parts = sidesOf(svg)
          for (const name of wanted) {
            const withWeek = name === 'reset' || name === 'five'
            const sides = place === 'split' ? (withWeek ? ['foot'] : ['top']) : [place]
            for (const side of ['top', 'foot']) {
              const lines = name === 'breakdown' ? count(parts, side, line => line === 'messages 12%') : count(parts, side, SAYS[name])
              const copiesThere = count(parts, side, withWeek ? isWeek : isContext)
              const expected = sides.includes(side) ? copiesThere : 0
              if (lines !== expected) faults.push(`${where}: ${name} written ${lines} times at the ${side}, where ${expected} copies of its reading stand`)
            }
          }
        }
      }
      // The largest drawing with every detail stays under the engine's limit.
      const largest = drawIdea(idea, extrasTold(100, 100), { place, copies: 3, details: ALL_DETAILS })
      if (largest.length >= LIMIT) faults.push(`${idea} ${place}: ${largest.length} characters with every detail`)
    }
  }
  expect(faults).toEqual([])
})

test('the largest three parts are written largest first, whatever order they are told in: in plumb\'s picture and at the top and at top and prompt in every idea, in each copy', () => {
  const faults: string[] = []
  const shuffled: Data = { ...EXTRAS_TOLD, parts: [['tools', 8], ['skills', 3], ['memory', 4], ['messages', 12]] }
  const isPart = (line: string) => /^(messages|tools|memory|skills) \d+%$/.test(line)
  const cases: [Idea, Place][] = [['plumb', 'own'], ...IDEAS.flatMap(idea => (['top', 'split'] as const).map((place): [Idea, Place] => [idea, place]))]
  for (const [idea, place] of cases) {
    const lines = textsOf(modeOf(drawIdea(idea, shuffled, { place, copies: 'auto', details: ['breakdown'] }), 'dark')).filter(isPart)
    const copies = Array.from({ length: Math.ceil(lines.length / 3) }, (_, i) => lines.slice(3 * i, 3 * i + 3).join(', '))
    if (copies.length === 0 || copies.some(copy => copy !== 'messages 12%, tools 8%, memory 4%')) faults.push(`${idea} ${place}: ${copies.join(' | ')}`)
  }
  expect(faults).toEqual([])
})

test('the five-hour reading at a shared place is colored by its own level: the same with the week well or at its limit, and warmer once the five-hour window nears its own', () => {
  const faults: string[] = []
  const fiveColor = (svg: string) => /<text[^>]*fill="(#[0-9a-f]{6})"[^>]*><tspan[^>]*>\d+%<\/tspan><tspan[^>]*> 5h<\/tspan>/.exec(modeOf(svg, 'dark'))?.[1]
  const drawn = (idea: Idea, place: Place, five: number, used: number) => fiveColor(drawIdea(idea, { ...EXTRAS_TOLD, windows: [{ ...FIVE, used: five }, week(used)] }, { place, copies: 'auto', details: ['five'] }))
  for (const idea of IDEAS) {
    for (const place of ['foot', 'top', 'split'] as const) {
      const [well, weekNear, near] = [drawn(idea, place, 40, 10), drawn(idea, place, 40, 99), drawn(idea, place, 99, 10)]
      if (well === undefined) faults.push(`${idea} ${place}: no five-hour reading`)
      else if (weekNear !== well || near === well) faults.push(`${idea} ${place}: ${well} with the week well, ${weekNear} with it at its limit, ${near} with the five-hour window at its own`)
    }
  }
  expect(faults).toEqual([])
})

for (const idea of IDEAS) {
  test(`${idea} with every extra label ticked mounts as a Backdrop the kit takes as drawn, at low, mid and high, every place and copies (2.1.330's kit checks its content, 2.1.318's only its length)`, { timeoutMs: 60_000 }, async ($, on) => {
    let source = ''

    on('ui.render', { component: 'Backdrop' }, ($$, e, next) => {
      if (e.surface !== 'desktop' || e.props.plugin !== OWNER) return next(e)
      const { Svg } = $$.ui.resolve(e)

      return <Svg source={source} alt="backdrop" isInteractive />
    })
    const refused: string[] = []
    for (const [label, data] of [['low', extrasTold(15, 10)], ['mid', EXTRAS_TOLD], ['high', extrasTold(85, 90)]] as [string, Data][]) {
      for (const picks of PICKS) {
        source = drawIdea(idea, data, { ...picks, details: ALL_DETAILS })
        const ui = await $.ui.mount({ plugin: 'skyggn', surface: 'desktop', component: 'Backdrop', requestId: 'backdrop', props: backdropProps(idea) })
        const svg = await ui.find({ type: 'Svg' })
        await ui.unmount()
        if (svg?.props.source !== source) refused.push(`${label} ${picks.place} ${picks.copies}`)
      }
    }
    expect(refused).toEqual([])
  })
}

test('the details untold are the reset alone: the drawing of every idea, place and level is the one with the reset ticked, writes the reset and nothing more, and with none ticked writes no reset', { timeoutMs: 60_000 }, () => {
  const faults: string[] = []
  for (const idea of IDEAS) {
    for (const picks of PICKS) {
      const where = `${idea} ${picks.place} ${picks.copies}`
      for (const [label, data] of [...LEVELS, ['extras', EXTRAS_TOLD] as [string, Data]]) {
        if (drawIdea(idea, data, picks) !== drawIdea(idea, data, { ...picks, details: ['reset'] })) faults.push(`${where} ${label}: untold is not the reset alone`)
      }
      const untold = writes(drawIdea(idea, EXTRAS_TOLD, picks))
      if (untold.join() !== 'reset') faults.push(`${where}: untold writes [${untold.join()}]`)
      const none = drawIdea(idea, EXTRAS_TOLD, { ...picks, details: [] })
      if (textsOf(none).some(line => line.includes('reset'))) faults.push(`${where}: none ticked writes a reset`)
    }
  }
  expect(faults).toEqual([])
})

test('a drawing with every extra label ticked, by itself and at the top, in a palette holds no color of the idea\'s own cool, warm or near, and in two picked hues none of its own cool or warm: every idea, at low, mid and high', { timeoutMs: 60_000 }, () => {
  const faults = new Set<string>()
  const levels: [string, Data][] = [['low', extrasTold(15, 10)], ['mid', extrasTold(50, 50)], ['high', extrasTold(85, 90)]]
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
        for (const place of ['own', 'top'] as const) {
          drawings++
          for (const hex of colorsOf(drawIdea(idea, data, { place, copies: 'auto', details: ALL_DETAILS, pair }))) if (hexes.has(hex)) faults.add(`${idea} ${said} ${label} ${place}: ${hex} is its own`)
        }
      }
    }
  }
  expect(drawings).toBe(IDEAS.length * 9 * 3 * 2)
  expect([...faults]).toEqual([])
})

// The pictures of the backdrop: each idea in one mode alone, drawn pure (no engine), printed as
// `SKYGGN-SVG backdrop-<idea>-<case>-<mode> <json>`, the json an object { svg, mode, width, height }: the one-mode
// drawing, the app's mode it stands in, and the window it is to fill, in CSS pixels. That window is the look library's
// user window (`WINDOWS.user` in scripts/lib/look.mjs, 2792 by 1382 of its own pixels, 1.25 of them to a CSS pixel),
// the one it renders these pictures in; the look spec holds the two equal. mid is the context at 50% and the week at
// 50%; noweek the context at 50% and no window.
const PICTURE_WINDOW = { w: 2233.6, h: 1105.6 }
const PICTURES: [string, Data, (typeof MODES)[number]][] = [
  ['mid-dark', told(50, [week(50)]), 'dark'],
  ['mid-light', told(50, [week(50)]), 'light'],
  ['noweek-dark', told(50, []), 'dark'],
]
/** The pictures of an idea in other colors, each at mid: a palette at the stronger of the two, or two picked hues. */
const COLORED: [Idea, string, NonNullable<Picks['pair']>, (typeof MODES)[number]][] = [
  ['aurora', 'lit', { stronger: 'lit' }, 'dark'],
  ['eitr', 'warm', { stronger: 'warm' }, 'light'],
  ['aurora', 'custom', { custom: ['sky', 'rose'] }, 'dark'],
  ['plumb', 'custom', { custom: ['violet', 'gold'] }, 'light'],
]
/** The pictures of an idea with extra labels ticked, by night, its figures those the extra labels write: aurora with all five at the top, plumb in the picture with the four it carries there. */
const WITH_EXTRAS: [Idea, Place, Detail[]][] = [
  ['aurora', 'top', ['reset', 'breakdown', 'tokens', 'compact', 'five']],
  ['plumb', 'own', ['reset', 'breakdown', 'tokens', 'compact']],
]

test('the eighteen backdrop pictures are printed as SKYGGN-SVG lines: mid in dark and light and noweek in dark, for every idea; then aurora in lit by night, eitr in warm by day, aurora in sky and rose by night and plumb in violet and gold by day; then aurora with every extra label at the top and plumb with its four in the picture, by night', () => {
  const printed: string[] = []
  // Each line goes to the log the picture tool reads, and is kept to be checked here.
  const print = (line: string) => {
    printed.push(line)
    console.log(line)
  }

  for (const idea of IDEAS) {
    for (const [name, data, mode] of PICTURES) {
      const svg = drawIdeaMode(idea, data, { place: 'own', copies: 'auto' }, mode)
      print(`SKYGGN-SVG backdrop-${idea}-${name} ${JSON.stringify({ svg, mode, width: PICTURE_WINDOW.w, height: PICTURE_WINDOW.h })}`)
    }
  }
  for (const [idea, name, pair, mode] of COLORED) {
    const svg = drawIdeaMode(idea, told(50, [week(50)]), { place: 'own', copies: 'auto', pair }, mode)
    print(`SKYGGN-SVG backdrop-${idea}-${name}-${mode} ${JSON.stringify({ svg, mode, width: PICTURE_WINDOW.w, height: PICTURE_WINDOW.h })}`)
  }
  for (const [idea, place, details] of WITH_EXTRAS) {
    const svg = drawIdeaMode(idea, EXTRAS_TOLD, { place, copies: 'auto', details }, 'dark')
    print(`SKYGGN-SVG backdrop-${idea}-extras-dark ${JSON.stringify({ svg, mode: 'dark', width: PICTURE_WINDOW.w, height: PICTURE_WINDOW.h })}`)
  }
  const lines = printed.flatMap(line => {
    const found = /^SKYGGN-SVG (backdrop-\S+) (.+)$/.exec(line)
    return found ? [{ name: found[1] ?? '', json: found[2] ?? '' }] : []
  })

  expect(lines.map(line => line.name)).toEqual([
    'backdrop-rivers-mid-dark',
    'backdrop-rivers-mid-light',
    'backdrop-rivers-noweek-dark',
    'backdrop-aurora-mid-dark',
    'backdrop-aurora-mid-light',
    'backdrop-aurora-noweek-dark',
    'backdrop-plumb-mid-dark',
    'backdrop-plumb-mid-light',
    'backdrop-plumb-noweek-dark',
    'backdrop-eitr-mid-dark',
    'backdrop-eitr-mid-light',
    'backdrop-eitr-noweek-dark',
    'backdrop-aurora-lit-dark',
    'backdrop-eitr-warm-light',
    'backdrop-aurora-custom-dark',
    'backdrop-plumb-custom-light',
    'backdrop-aurora-extras-dark',
    'backdrop-plumb-extras-dark',
  ])
  for (const line of lines) {
    const picture: unknown = JSON.parse(line.json)
    const [idea = '', label = '', mode = ''] = line.name.replace(/^backdrop-/, '').split('-')
    const svg = typeof picture === 'object' && picture !== null && 'svg' in picture && typeof picture.svg === 'string' ? picture.svg : ''

    expect(picture).toEqual({ svg, mode, width: 2233.6, height: 1105.6 })
    expect(svg.startsWith('<svg ')).toBe(true)
    expect(svg).not.toContain('sk-mode-')
    // The drawing printed is the one the mod hands the app, that mode alone, in the colors its name says.
    const extras = label === 'extras' ? WITH_EXTRAS.find(([each]) => each === idea) : undefined
    const data = extras ? EXTRAS_TOLD : label === 'noweek' ? told(50, []) : told(50, [week(50)])
    const whole = IDEAS.find(each => each === idea)
    const pair = COLORED.find(([each, name, , drawn]) => each === idea && name === label && drawn === mode)?.[2]
    const picks: Picks = { place: extras ? extras[1] : 'own', copies: 'auto', ...(pair ? { pair } : {}), ...(extras ? { details: extras[2] } : {}) }
    expect(whole === undefined ? '' : modeOf(drawIdea(whole, data, picks), mode === 'light' ? 'light' : 'dark')).toContain(mode === 'light' ? svg.replace(/sk-/g, 'skl-').slice('<svg '.length) : svg.slice('<svg '.length))
    // Each colored picture is drawn in its pair, not in the idea's own.
    if (pair && whole) expect(`${line.name} ${svg === drawIdeaMode(whole, data, { place: 'own', copies: 'auto' }, mode === 'light' ? 'light' : 'dark')}`).toBe(`${line.name} false`)
    const words = textsOf(svg).join(' | ')
    if (extras) {
      // Each picture with extra labels writes every one it was drawn with, and is not the drawing with the reset alone.
      expect(`${line.name} ${writes(svg).join()}`).toBe(`${line.name} ${ALL_DETAILS.filter(name => extras[2].includes(name)).join()}`)
      expect(`${line.name} ${svg === drawIdeaMode(extras[0], EXTRAS_TOLD, { place: extras[1], copies: 'auto' }, 'dark')}`).toBe(`${line.name} false`)
    } else expect(`${line.name} ${words.includes('50%')} ${words.includes('resets Thu')}`).toBe(`${line.name} true ${label !== 'noweek'}`)
  }
})
