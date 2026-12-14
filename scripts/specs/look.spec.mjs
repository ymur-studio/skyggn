// The backdrop's ideas held by their source. CI does not check that an idea stays soft behind the text: that is
// for a person's eye in the app, and no check in this repo measures it.
//
// What this holds: every drawing of every idea (each case, place and copies value, both modes in one drawing and each
// mode alone) is clean by the lint (each thing the 2.1.330 engine refuses, by its own words, and the stage's stricter
// rules, no overflow among them) and under its size budget, and so is each with every extra label ticked and its
// figures at their longest; the lint itself, the reader of a drawing's own width
// rules (every other @media rule but motion and the color scheme counted as unread), and the picture of a whole
// window; that the pictures the tests print name the window this library renders them in; that a look folder that
// is not there, or a scene that does not load, fails and only a Node with no type stripping skips; and that
// mod/hooks/look stays pure, keeps its order (the kit under the shared places under the ideas under the index) and
// says nothing of where it came from.
// The whole file runs in seconds; it must stay under four minutes of its own processor time.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  APP,
  ENGINE_REFUSALS,
  POINT,
  SCENE_BUDGET,
  SOURCE_LIMIT,
  WINDOWS,
  appOver,
  casesOf,
  drawingsOf,
  hiddenIn,
  importsOf,
  impurities,
  layerFaults,
  levelsOf,
  lintScene,
  loadLook,
  overflowsIn,
  renderWindow,
  rootIn,
  settle,
} from '../lib/look.mjs'

const started = process.cpuUsage()
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const LOOK = join(ROOT, 'mod/hooks/look')
const look = await loadLook(LOOK)
// A machine whose Node cannot load the scenes says so, and every test that needs them shows as skipped with why.
const needs = look.skipped ? { skip: look.skipped } : {}

if (look.skipped) console.log(`look spec: SKIPPED the scenes: ${look.skipped}`)

const plain = body => `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">${body}</svg>`
const ground = plain('<rect width="100%" height="100%" fill="#050b14"/>')
const faultsOf = svg => lintScene(svg).join('; ')
// A window of a width and height in the app's CSS pixels.
const css = (w, h = 1100) => ({ w: w * POINT, h: h * POINT, sidebar: 0, docks: false, pane: 0 })
// A media rule about motion or the color scheme alone, which is never a width rule.
const MOTION_OR_SCHEME = /^\s*\(\s*prefers-(reduced-motion|color-scheme)\s*:[^)]*\)\s*$/
// How many @media rules a drawing writes that are not about motion or the color scheme, and how many of those
// `hiddenIn` reads in some window.
const mediaOf = svg => {
  const all = [...svg.matchAll(/@media\b([^{]*)\{/g)].filter(found => !MOTION_OR_SCHEME.test(found[1])).length
  const read = (hiddenIn(svg, css(1, 1)) + hiddenIn(svg, css(100_000, 100_000))).split('{display:none}').filter(Boolean).length

  return { all, read }
}

test('each thing the 2.1.330 engine refuses is named in its own words, and valid things of the same shape pass', () => {
  assert.deepEqual(lintScene(ground), [])
  const refused = [
    [plain('<image href="#sk-a"/>'), 'holds <image>'],
    [plain('<rect fill="url(data:x)"/>'), 'holds a data: URL'],
    [plain('<rect fill="url(other.svg#a)"/>'), 'holds a url() that is not a local #fragment'],
    [plain('<rect fill="url(http://x)"/>'), 'holds a url() that is not a local #fragment'],
    [plain('<foreignObject width="1" height="1"/>'), 'holds <foreignObject>'],
    [plain('<style>.sk-a{content:"\\2014"}</style>'), 'holds a backslash where CSS could read it'],
    [plain('<style>@font-face{font-family:sk-x}</style>'), 'holds @font-face'],
    [plain('<text>&#65;</text>'), 'holds a character reference other than'],
    [plain('<text>&nbsp;</text>'), 'holds a character reference other than'],
    [plain('<text>a & b</text>'), 'holds a character reference other than'],
    [plain(`<text>${'x'.repeat(SOURCE_LIMIT)}</text>`), 'Svg source longer than 131072 characters'],
  ]

  for (const [svg, words] of refused) assert.ok(lintScene(svg).some(fault => fault.startsWith(words)), `${words}: ${faultsOf(svg).slice(0, 300)}`)
  // Every refusal the engine names is planted above.
  for (const rule of ENGINE_REFUSALS) assert.ok(refused.some(([, words]) => rule.words.startsWith(words)), `no planted fault for: ${rule.words}`)
  // The same shapes, valid: a local fragment, the five references, the width rules the ideas write, motion held still.
  const valid = [
    plain('<defs><linearGradient id="sk-g"><stop offset="0" stop-color="#000000"/></linearGradient></defs><rect fill="url(#sk-g)"/>'),
    plain('<rect fill="url(\'#sk-g\')"/><rect fill="url( #sk-g)"/><use href="#sk-g"/>'),
    plain('<text>&amp; &lt; &gt; &quot; &apos;</text>'),
    plain('<style>@media (min-width: 2000px){.sk-eitr-left{display:none}}@media (max-width: 2199px){.sk-a,.sk-b{display:none}}</style>'),
    plain('<style>.sk-a{animation:sk-b 9s infinite}@media (prefers-reduced-motion: reduce){.sk-move{animation:none}}</style>'),
    plain('<text>image foreignObject font-face data overflow</text>'),
    plain('<path d="M1.23456 2"/>'),
  ]

  for (const svg of valid) assert.deepEqual(lintScene(svg), [], svg)
})

test('the stage\'s stricter rules are each named', () => {
  const cases = [
    ['<svg><rect/></svg>', 'must start with'],
    [plain('<style>@import x;</style>'), '@import'],
    [plain('<use href="other.svg#a"/>'), 'a <use> of another file'],
    [plain('<animate attributeName="href"/>'), 'SMIL on an href'],
    [plain('<text>a\\b</text>'), 'backslash'],
    [plain('<!-- note --><rect/>'), 'comment'],
    [plain('<style>/* note */</style>'), 'CSS comment'],
    [plain('<text>\u0001</text>'), 'control character'],
    [plain('<g id="sky"/>'), 'no hyphen'],
    [plain('<rect fill=""/>'), 'empty value'],
    [plain('<rect width="NaN"/>'), 'NaN'],
    [plain('<text>1 < 2</text>'), 'starts no tag'],
    [plain('<rect x="1.23456"/>'), 'four or more decimals'],
    [plain('<style>.a{animation:b 1s infinite}</style>'), 'faster than 2 s'],
    [plain('<script>x</script>'), '<script>'],
  ]

  for (const [svg, words] of cases) assert.ok(lintScene(svg).some(fault => fault.includes(words)), `${words}: ${faultsOf(svg)}`)
})

test('no overflow, by the stage\'s own rule: the attribute with any value, or the property in a style', () => {
  const spilled = [
    [plain('<svg x="0" y="0" width="10" height="10" overflow="visible"><rect/></svg>'), 1],
    [plain("<svg overflow='hidden'><rect/></svg>"), 1],
    [plain('<g overflow = "auto"/>'), 1],
    [plain('<g style="overflow:visible"/>'), 1],
    [plain('<g style="fill:#000000; overflow-x: hidden"/>'), 1],
    [plain('<style>.sk-a{overflow-y:auto}.sk-b{overflow:clip}</style>'), 2],
    [plain('<svg overflow="visible" style="overflow:visible"/>'), 2],
  ]

  for (const [svg, count] of spilled) {
    assert.equal(overflowsIn(svg), count, svg)
    assert.ok(lintScene(svg).some(fault => fault.startsWith(`holds overflow ${count} time`)), `${svg}: ${faultsOf(svg)}`)
  }
  // The word in a text, text-overflow, and a class or id that holds the word are not it.
  const clean = [
    plain('<text>overflow: none here</text>'),
    plain('<style>.sk-a{text-overflow:ellipsis}.sk-overflow{fill:#000000}</style>'),
    plain('<g class="sk-overflow-x" id="sk-overflow"/>'),
  ]

  for (const svg of clean) {
    assert.equal(overflowsIn(svg), 0, svg)
    assert.deepEqual(lintScene(svg), [], svg)
  }
})

test('every drawing of every idea lints clean and keeps under its size budget, set from the largest measured', needs, () => {
  const { index, place, kit } = look
  const cases = casesOf(kit)
  const seen = { idea: new Set(), name: new Set(), place: new Set(), copies: new Set(), mode: new Set() }
  const faults = []
  let count = 0
  let largest = { length: 0, label: '' }

  for (const drawing of drawingsOf(look, cases)) {
    count++
    for (const key of Object.keys(seen)) seen[key].add(drawing[key])
    const label = `${drawing.idea} ${drawing.name} ${drawing.place} copies ${drawing.copies} ${drawing.mode}`

    for (const fault of lintScene(drawing.svg, SCENE_BUDGET)) faults.push(`${label}: ${fault}`)
    if (drawing.svg.length > largest.length) largest = { length: drawing.svg.length, label }
  }
  assert.deepEqual(faults.slice(0, 20), [], `${faults.length} faults`)
  // The matrix is whole: every idea, case, place, copies value and mode, each with each.
  assert.deepEqual([...seen.idea], [...index.IDEAS])
  assert.deepEqual([...seen.name], Object.keys(cases))
  assert.deepEqual([...seen.place], [...place.PLACES])
  assert.deepEqual([...seen.copies], [...index.COPIES])
  assert.deepEqual([...seen.mode], ['both', 'dark', 'light'])
  assert.equal(count, index.IDEAS.length * Object.keys(cases).length * place.PLACES.length * index.COPIES.length * 3)
  assert.ok(Object.keys(cases).length >= Object.keys(kit.CASES).length + Object.keys(levelsOf()).length)
  // The budget is under the engine's limit and set from the measure: a budget far over the largest drawing guards nothing.
  assert.ok(SCENE_BUDGET < SOURCE_LIMIT)
  assert.ok(largest.length <= SCENE_BUDGET && largest.length > SCENE_BUDGET * 0.8, `the largest drawing is ${largest.length} (${largest.label}); set the budget from it`)
  console.log(`look spec: ${count} drawings lint clean; the largest is ${largest.length} characters (${largest.label}), the budget ${SCENE_BUDGET}`)
})

test('with every extra label ticked and its figures at their longest, every drawing lints clean and keeps under the same budget', needs, () => {
  const { index, place, kit } = look
  const ALL = ['reset', 'five', 'tokens', 'breakdown', 'compact']
  // The longest an extra label can write: part names cut to the frame, a share under 1%, three windows told (the
  // five-hour, the week and another kind), the longest reset word, a window of 1M and room kept free.
  const longest = (context, used, five) => ({
    context,
    window: 1_000_000,
    buffer: 16.5,
    parts: [['mcp-server-tool', 33.3], ['someverylongnm', 22.2], ['agents', 11.1], ['skills', 0.5]],
    windows: [
      ...(five === undefined ? [] : [{ kind: 'five_hour', used: five, resetsWord: 'resets Wed 23:59' }]),
      { kind: 'seven_day', used, resetsWord: 'resets Wed 23:59' },
      { kind: 'seven_day_opus', used: 50, resetsWord: 'resets Dec 12' },
    ],
    agents: [],
    workflows: 0,
    history: [],
  })
  const CONTEXTS = [0, 0.4, 15, 40, 60, 85, 96.7, 99.9, 130]
  const WEEKS = [0, 10, 50, 85, 90, 99, 130]
  const FIVES = [undefined, 10, 85]
  const PAIRS = [...Object.keys(kit.PALETTES).map(name => ({ stronger: name })), ...[['indigo', 'rose'], ['sky', 'rose'], ['violet', 'gold'], ['gold', 'violet']].map(hues => ({ custom: hues }))]
  // The idea's own pair at every level, each other pair at three.
  const told = [
    ...CONTEXTS.flatMap(context => WEEKS.flatMap(used => FIVES.map(five => ['own', [context, used, five]]))),
    ...PAIRS.flatMap(pair => [[40, 85, 10], [99.9, 99, 85], [0.4, 0, undefined]].map(level => [pair, level])),
  ]
  const faults = []
  let count = 0
  let largest = { length: 0, label: '' }

  for (const idea of index.IDEAS) {
    for (const at of place.PLACES) {
      for (const copies of index.COPIES) {
        for (const [pair, [context, used, five]] of told) {
          const svg = index.drawIdea(idea, longest(context, used, five), { place: at, copies, details: ALL, pair })
          const label = `${idea} ${at} copies ${copies} ${JSON.stringify(pair)} context ${context} week ${used} five-hour ${five}`
          count++
          for (const fault of lintScene(svg, SCENE_BUDGET)) faults.push(`${label}: ${fault}`)
          if (svg.length > largest.length) largest = { length: svg.length, label }
        }
      }
    }
  }
  assert.deepEqual(faults.slice(0, 20), [], `${faults.length} faults`)
  assert.equal(count, index.IDEAS.length * place.PLACES.length * index.COPIES.length * told.length)
  // Reached: the extra labels were drawn, so the largest is past the largest with the reset alone.
  assert.ok(largest.length > 95_000, `the largest drawing with every extra label is ${largest.length} (${largest.label})`)
  console.log(`look spec: ${count} drawings with every extra label lint clean; the largest is ${largest.length} characters (${largest.label}), the budget ${SCENE_BUDGET}`)
})

test('a drawing over the budget is refused, and one at it is not', needs, () => {
  const { index } = look
  const drawn = index.drawIdea('eitr', levelsOf().mid, { place: 'own', copies: 'auto' })
  const at = drawn.replace('</svg>', `<g class="sk-pad">${'x'.repeat(SCENE_BUDGET - drawn.length - '<g class="sk-pad"></g>'.length)}</g></svg>`)

  assert.equal(at.length, SCENE_BUDGET)
  assert.deepEqual(lintScene(at, SCENE_BUDGET), [])
  assert.ok(lintScene(`${at.slice(0, -6)}x</svg>`, SCENE_BUDGET).some(fault => fault.startsWith(`too long: ${SCENE_BUDGET + 1} characters`)))
})

test('the width rules are read in every form they are written: max-width, min-width, height, joined, several classes', () => {
  const rules = plain(
    '<style>@media (max-width: 1999px){.sk-a{display:none}}@media (min-width: 2000px){.sk-b{display:none}}' +
      '@media (max-height: 799px){.sk-c,.skl-c{display:none}}@media (min-height: 1200px){.sk-d{display:none}}' +
      '@media (min-width: 1400px) and (max-width: 2199px){.sk-e{display:none}}' +
      '@media (prefers-reduced-motion: reduce){.sk-move{animation:none}}@media (prefers-color-scheme: light){.sk-mode-dark{display:none}.sk-mode-light{display:inline}}</style>',
  )
  const hidden = (w, h) => hiddenIn(rules, css(w, h))

  assert.equal(hidden(2000, 1000), '.sk-b{display:none}.sk-e{display:none}')
  assert.equal(hidden(1999, 1000), '.sk-a{display:none}.sk-e{display:none}')
  assert.equal(hidden(1399, 799), '.sk-a{display:none}.sk-c,.skl-c{display:none}')
  assert.equal(hidden(2200, 1200), '.sk-b{display:none}.sk-d{display:none}')
  assert.equal(hidden(2199, 800), '.sk-b{display:none}.sk-e{display:none}')
  // The motion and color-scheme rules are never read as a width rule.
  for (const w of [800, 1600, 3000]) assert.doesNotMatch(hidden(w, 1000), /sk-move|sk-mode/)
  // The count of rules the drawings are checked by: a rule with a media type before its conditions is counted and not
  // read, so it fails that check; the motion and color-scheme rules are not counted; a width rule is counted and read.
  const counted = [
    ['<style>@media screen and (max-width: 1399px){.sk-a{display:none}}</style>', { all: 1, read: 0 }],
    ['<style>@media only screen and (min-width: 2000px){.sk-a{display:none}}</style>', { all: 1, read: 0 }],
    ['<style>@media print{.sk-a{display:none}}</style>', { all: 1, read: 0 }],
    ['<style>@media (prefers-reduced-motion: reduce){.sk-move{animation:none}}</style>', { all: 0, read: 0 }],
    ['<style>@media (prefers-color-scheme: light){.sk-mode-dark{display:none}.sk-mode-light{display:inline}}</style>', { all: 0, read: 0 }],
    ['<style>@media (max-width: 1399px){.sk-a{display:none}}@media (min-width:2000px){.sk-b,.sk-c{display:none}}</style>', { all: 2, read: 2 }],
  ]

  for (const [style, wanted] of counted) assert.deepEqual(mediaOf(plain(style)), wanted, style)
})

test('the width rules the ideas and the shared places write are read at their own edges', needs, () => {
  const { index } = look
  const mid = levelsOf().mid
  const draw = (idea, place, copies) => index.drawIdea(idea, mid, { place, copies })
  // Each form the ideas write, in a drawing of their own: where it starts to hide, and one CSS pixel the other side.
  const edges = [
    ['aurora own: its middle copies, max-width', draw('aurora', 'own', 'auto'), 'sk-place-auroragap', 2199, 2200],
    ['eitr own: its gap copy, max-width', draw('eitr', 'own', 'auto'), 'sk-eitr-gap', 2199, 2200],
    ['eitr own: its left copy, min-width', draw('eitr', 'own', 'auto'), 'sk-eitr-left', 2000, 1999],
    ['the foot place: its middle copy, max-width', draw('rivers', 'foot', 'auto'), 'sk-place-mid', 1519, 1520],
    ['the foot place, one copy: its stand-in, min-width', draw('rivers', 'foot', 1), 'sk-place-mid-instead', 1520, 1519],
    ['the top place: its wide copy, max-width', draw('plumb', 'top', 'auto'), 'sk-place-wide', 2199, 2200],
    ['the top place, one copy: its stand-in, min-width', draw('eitr', 'top', 1), 'sk-place-wide-instead', 2200, 2199],
  ]
  const named = (rules, name) => new RegExp(`\\.${name}(?![\\w-])`).test(rules)

  for (const [what, svg, name, hides, shows] of edges) {
    assert.ok(svg.includes(`.${name}{display:none}`), `${what}: the drawing holds no rule for ${name}`)
    assert.ok(named(hiddenIn(svg, css(hides)), name), `${what}: not hidden at ${hides}`)
    assert.ok(!named(hiddenIn(svg, css(shows)), name), `${what}: hidden at ${shows}`)
    // The light copy, renamed, is read alike.
    assert.ok(named(hiddenIn(svg, css(hides)), name.replace(/^sk-/, 'skl-')), `${what}: the light copy is not hidden at ${hides}`)
  }
  // Every @media rule any idea writes at any place and copies value, in whatever form (a media type such as `screen`
  // before its conditions too), is either a width rule read here, or about the color scheme or motion alone: a new
  // form would be missed by the pictures, so it fails here first.
  const unread = new Set()

  for (const drawing of drawingsOf(look, { mid, noweek: levelsOf().noweek })) {
    const { all, read } = mediaOf(drawing.svg)

    if (read !== all) unread.add(`${drawing.idea} ${drawing.place} ${drawing.copies} ${drawing.mode}: ${all} rules, ${read} read`)
  }
  assert.deepEqual([...unread], [])
})

test('each idea at mid draws a picture of a whole window in each mode, not blank and not like another idea', { ...needs, timeout: 120_000 }, async () => {
  const { index } = look
  const L = WINDOWS.user
  const prints = new Map()

  for (const mode of ['dark', 'light']) {
    for (const idea of index.IDEAS) {
      const shot = renderWindow(index.drawIdeaMode(idea, levelsOf().mid, { place: 'own', copies: 'auto' }, mode), L, mode)
      const { pixels } = shot

      assert.equal(shot.width, Math.round(L.w / 2))
      // Not blank: the picture holds many colors, and much of it is off the plain page.
      const colors = new Set()
      let off = 0
      const page = mode === 'dark' ? 0 : 255

      for (let i = 0; i < pixels.length; i += 4 * 7) {
        colors.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2])
        if (Math.abs(pixels[i] - page) + Math.abs(pixels[i + 1] - page) + Math.abs(pixels[i + 2] - page) > 12) off++
      }
      assert.ok(colors.size > 50, `${idea} ${mode}: ${colors.size} colors`)
      assert.ok(off > pixels.length / 4 / 7 / 10, `${idea} ${mode}: ${off} sampled pixels off the page`)
      prints.set(`${idea} ${mode}`, createHash('sha256').update(pixels).digest('hex'))
      await settle()
    }
  }
  assert.equal(new Set(prints.values()).size, prints.size, JSON.stringify([...prints]))
  // The stand-in app laid over a scene draws too, and the root is given the window in CSS pixels.
  const over = appOver(ground, L, undefined, 'light')

  assert.ok(over.includes(APP.light.page) && over.includes('Type / for commands'))
  assert.ok(rootIn(ground, 2792, 1382).startsWith('<svg xmlns="http://www.w3.org/2000/svg" x="0" y="0" width="2792" height="1382" viewBox="0 0 2233.6 1105.6">'))
  assert.ok(rootIn('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect/></svg>', 20, 20).endsWith('viewBox="0 0 10 10" x="0" y="0" width="20" height="20"><rect/></svg>'))
})

test('the backdrop pictures the tests print name the window this library renders them in: the 2234 by 1106 window (`user`), in CSS pixels', () => {
  const source = readFileSync(join(ROOT, 'tests/look-scenes.test.tsx'), 'utf8')
  const found = /const PICTURE_WINDOW = \{ w: ([\d.]+), h: ([\d.]+) \}/.exec(source)

  assert.ok(found, 'tests/look-scenes.test.tsx names no PICTURE_WINDOW')
  assert.deepEqual({ w: Number(found[1]), h: Number(found[2]) }, { w: WINDOWS.user.w / POINT, h: WINDOWS.user.h / POINT })
  // Turned back into the stage's pixels, it is `WINDOWS.user` itself.
  assert.deepEqual([Number(found[1]) * POINT, Number(found[2]) * POINT], [WINDOWS.user.w, WINDOWS.user.h])
})

test('the look is pure: nothing imported from outside it, no engine, no clock; and it says nothing of where it came from', () => {
  const files = readdirSync(LOOK)

  assert.ok(files.includes('index.ts') && files.includes('kit.ts') && files.includes('place.ts'))
  for (const file of files) {
    const source = readFileSync(join(LOOK, file), 'utf8')

    assert.deepEqual(impurities(source), [], file)
    // The order: the kit under the shared places under the ideas under the index.
    assert.deepEqual(layerFaults(file, source), [], file)
  }
  assert.deepEqual(importsOf(readFileSync(join(LOOK, 'kit.ts'), 'utf8')), [])
  for (const file of files.filter(name => name !== 'index.ts' && name !== 'kit.ts')) assert.deepEqual([...new Set(importsOf(readFileSync(join(LOOK, file), 'utf8')))], ["'./kit'"], file)
  // The reader finds the imports there are: index takes the kit, the hues, place and the four scenes.
  assert.deepEqual(importsOf(readFileSync(join(LOOK, 'index.ts'), 'utf8')).sort(), ["'./aurora'", "'./eitr'", "'./hue'", "'./hue'", "'./kit'", "'./kit'", "'./open'", "'./place'", "'./rivers'"])
  // Each refusal, planted in a made-up source, and valid code of the same shape.
  const refused = [
    ["import { x } from '../state'", 'imports'],
    ["import type { View } from '../../types'", 'imports'],
    ["import { atom } from 'claude-code'", 'the engine'],
    ['import "./kit"', 'imports'],
    ["export { esc } from 'node:path'", 'imports'],
    ['const now = Date.now()', 'a clock'],
    ['const at = performance.now()', 'a clock'],
    ['const pick = Math.random()', 'chance'],
    ['const all = $.session', 'the engine'],
    ["const m = await import('./kit')", 'a dynamic import'],
    ['console.log(1)', 'the console'],
    ['// as the reviewer asked', 'reviewer'],
    ['// the user\'s window', "the user's"],
    ['// from the house rules', 'house'],
    ['// drawn in round 3', 'round and a number'],
    ['// judged by eye', 'judge'],
    ['// a probe showed it', 'probe'],
    ['// added in G22', 'a stage name'],
    ['// added in g22', 'a stage name'],
    ['// built by Track A', 'a track name'],
    ['// since round two', 'round and a number'],
    ['// by the houses rules', 'house'],
    ["export const SPAN = 1; import { UNDO_MS } from '../defaults'", 'imports'],
    ["export const SPAN = 1; import '../defaults'", 'imports'],
    ["const x = 1 // see import { y } from '../state'", 'imports'],
    ["export {\n  esc,\n} from '../kit'", 'imports'],
  ]

  for (const [source, words] of refused) assert.ok(impurities(source).some(fault => fault.includes(words)), `${source}: ${impurities(source).join('; ')}`)
  const valid = [
    "import { esc } from './kit'\nimport type { Data } from './kit'\nexport { placed } from './place'",
    '// a lighthouse on a household ground; the warehouse',
    '// a round of copies; the ground is around it',
    "const meta = { key: 'rivers', name: 'rivers' }\nexport const word = 'from'",
    "export function draw(data: Data, options: Options): string { return 'x' }",
    '// the update goes in a group (no date, no clock)',
  ]

  for (const source of valid) assert.deepEqual(impurities(source), [], source)
  // More valid code of the shapes the readers take: an import over several lines, a type import, a `from` closing a
  // string or inside a word, the words household and lighthouse, a round of something.
  const alsoValid = [
    "import {\n  esc,\n  heat,\n} from './kit'\nimport type {\n  Data,\n} from './kit'",
    "const q = 'it came from' + 'x'\nconst wherefrom = 1\nconst imported = 'import'",
    "const key = 'from' in at ? 1 : 0",
    '// the household ground; the lighthouses; the rounded corners',
    '// a g-string? no: the grid at 2 g',
  ]

  for (const source of alsoValid) assert.deepEqual(impurities(source), [], source)
  // The order, planted: a file that imports out of its layer is refused, and each layer's own imports pass.
  const outOfLayer = [
    ['rivers.ts', "import { placed } from './place'"],
    ['eitr.ts', "import { drawIdea } from './index'"],
    ['aurora.ts', "import * as rivers from './rivers'"],
    ['open.ts', "export const SPAN = 1; import { PLACES } from './place'"],
    ['place.ts', "import * as eitr from './eitr'"],
    ['place.ts', "import { IDEAS } from './index'"],
    ['kit.ts', "import { PLACES } from './place'"],
    ['kit.ts', "import type { Idea } from './index'"],
  ]

  for (const [file, source] of outOfLayer) assert.ok(layerFaults(file, source).length > 0, `${file}: ${source}`)
  const inLayer = [
    ['rivers.ts', "import {\n  esc,\n  heat,\n} from './kit'\nimport type { Data } from './kit'"],
    ['place.ts', "import { clamp } from './kit'"],
    ['kit.ts', '// nothing imported; a word from the kit'],
    ['index.ts', "import { both } from './kit'\nimport { placed } from './place'\nimport * as eitr from './eitr'\nexport { PLACES } from './place'"],
  ]

  for (const [file, source] of inLayer) assert.deepEqual(layerFaults(file, source), [], `${file}: ${source}`)
})

test('a look folder that is not there, or a scene that does not load, fails; only a Node with no type stripping skips', async () => {
  // a folder that is not there throws, naming it, with Node's own stripping and with none
  for (const strip of [undefined, null]) await assert.rejects(loadLook(join(ROOT, 'mod/hooks/look-gone'), { strip }), /ENOENT.*mod\/hooks\/look-gone/, String(strip))
  // a stripping that throws, as one would on a scene of syntax that cannot be erased: fails, naming the folder and why
  const refuse = () => { throw new Error('made-up: syntax that cannot be erased') }
  await assert.rejects(loadLook(LOOK, { strip: refuse }), /^Error: the scenes in .*mod\/hooks\/look did not load in Node v[\d.]+: made-up: syntax that cannot be erased$/)
  // a Node with no stripping: skipped, with why
  for (const strip of [0, null, 'stripTypeScriptTypes']) {
    assert.deepEqual(await loadLook(LOOK, { strip }), { skipped: `Node ${process.version} has no module.stripTypeScriptTypes (22.13 or later has it), so the scenes cannot be loaded` }, String(strip))
  }
  // valid: Node's own stripping, where this Node has it, loads the real folder
  if (!look.skipped) assert.equal(typeof (await loadLook(LOOK)).index.isIdea, 'function')
})

test('the whole spec keeps under four minutes', () => {
  // its own processor time, so other programs on a busy processor do not count against it
  const { user, system } = process.cpuUsage(started)
  const seconds = (user + system) / 1e6

  console.log(`look spec: ${seconds.toFixed(1)} s of processor time from load to its last test`)
  assert.ok(seconds < 240, `the spec took ${seconds.toFixed(1)} s of processor time, over four minutes`)
})
