// The backdrop's ideas held by their source. CI does not check that an idea stays soft behind the text: that is
// for a person's eye in the app, and no check in this repo measures it.
//
// What this holds: every drawing of every idea (each case, place and copies value, both modes in one drawing and each
// mode alone) is clean by the lint (each thing the 2.1.330 engine refuses, by its own words, and the stage's stricter
// rules, no overflow among them) and under its size budget; the lint itself, the reader of a drawing's own width
// rules (every other @media rule but motion and the color scheme counted as unread), and the picture of a whole
// window; that the pool under the labels of a drawing without labels reaches past each quiet word, by its own numbers;
// that each idea's `levels` gives the shares its drawing draws;
// that a look folder that is not there, or a scene that does not load, fails and only a Node with no type
// stripping skips; and that mod/hooks/look stays pure, keeps its order (the kit under the shared places under the
// ideas under the index) and says nothing of where it came from. Every drawing with every extra label ticked is in
// slow/look-extras.spec.mjs.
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
  boxIn,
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

test('a drawing without labels is clean, and shows a word only in the one group that is hidden', needs, () => {
  const { index } = look
  const bare = (idea, data, picks) => index.drawIdea(idea, data, { place: 'own', copies: 'auto', ...picks, withoutLabels: true })

  for (const idea of index.IDEAS) {
    for (const [name, data] of Object.entries(casesOf(look.kit))) {
      const isTold = Number.isFinite(data.context) || data.windows?.some(each => each.kind === 'seven_day' && Number.isFinite(each.used)) === true

      assert.deepEqual(lintScene(bare(idea, data), SCENE_BUDGET), [], `${idea} ${name}`)
      for (const mode of ['dark', 'light']) {
        // The group is the last thing in the drawing.
        const [shown, ...hidden] = index.drawIdeaMode(idea, data, { place: 'own', copies: 'auto', withoutLabels: true }, mode).split('<style>.sk-asked{display:none}')

        assert.equal(hidden.length, isTold ? 1 : 0, `the hidden group of ${idea} ${name} ${mode}`)
        assert.doesNotMatch(shown, /<text/, `a word outside it in ${idea} ${name} ${mode}`)
        // The two squares are there with the group and never without it, and the rule that shows the group takes them out.
        assert.equal(shown.match(/<g class="sk-dyes">(?:<rect [^>]*\/>){2}<\/g>$/g)?.length ?? 0, isTold ? 1 : 0, `the squares of ${idea} ${name} ${mode}`)
        if (isTold) assert.match(hidden[0], /^@media [^{]*\{\.sk-asked\{display:inline\}\.sk-dyes\{display:none\}\}<\/style><g class="sk-asked">.*<text.*<\/g><\/svg>$/s, `${idea} ${name} ${mode}`)
      }
    }
    // By five from 5 to 90, and as told outside; neither the place, a reset word nor a ticked label changes it.
    const at = (context, used, more = {}, picks = {}) => bare(idea, { ...levelsOf().mid, context, windows: [{ kind: 'seven_day', used, ...more }] }, picks)

    assert.equal(at(43, 47), at(47, 43, { resetsWord: 'resets Thu' }, { place: 'top', details: ['reset', 'five'] }), idea)
    assert.equal(at(43, 47), at(45, 45), `the sign for about at the step itself in ${idea}`)
    for (const [one, other] of [[47, 48], [90, 91], [91, 92], [0, 1], [4, 5]]) assert.notEqual(at(one, 50), at(other, 50), `${idea} from ${one} to ${other}`)
    assert.ok(at(50, 97).includes('>~50%') && at(50, 97).includes('>97%'), `the sign for about in ${idea}`)
  }
})

// The pool's share of the ground at points 8 pixels off each quiet word's ink, reckoned from the drawing's own numbers. How the
// word then reads over the picture is seen only where the drawing is played.
test('the labels of a drawing without labels have one pool a copy, which reaches 8 pixels past each quiet word', needs, () => {
  const { index } = look
  const ATTRIBUTES = /<g class="sk-label" transform="translate\((\S+) (\S+)\)"><svg(?: class="([\w-]+)")? x="([\d.]+)%" y="([\d.]+)%" width="([\d.]+)%" height="([\d.]+)%" viewBox="(\S+) (\S+) (\S+) (\S+)" preserveAspectRatio="x(Min|Max)Y(Min|Mid|Max) meet">(.*?)<\/svg><\/g>/g
  const told = { both: levelsOf().mid, week: { ...levelsOf().mid, context: undefined }, context: { ...levelsOf().mid, windows: [] } }
  let words = 0
  for (const mode of ['dark', 'light']) for (const [name, data] of Object.entries(told)) for (const [W, H] of [[700, 900], [960, 1080], [2234, 1106]]) {
    const svg = index.drawIdeaMode('eitr', data, { place: 'own', copies: 'auto', withoutLabels: true }, mode)
    const hidden = svg.slice(svg.indexOf('<g class="sk-asked">'))
    const stops = [...hidden.matchAll(/<stop offset="([\d.]+)" stop-color="#[0-9a-f]{6}" stop-opacity="([\d.]+)"\/>/g)].map(found => found.slice(1).map(Number))
    // Each box as the window has it: `at` gives a point of its own units in CSS pixels.
    const boxes = [...hidden.matchAll(ATTRIBUTES)].map(([, dx, dy, middle, x, y, wide, tall, left, top, across, down, sideX, sideY, inside]) => {
      const [w, h] = [(wide / 100) * W, (tall / 100) * H]
      const scale = Math.min(w / across, h / down)
      const [spareX, spareY] = [w - across * scale, h - down * scale]
      const x0 = (x / 100) * W + Number(dx) + (sideX === 'Max' ? spareX : 0)
      const y0 = (y / 100) * H + Number(dy) + { Min: 0, Mid: spareY / 2, Max: spareY }[sideY]
      return { inside, middle, scale, from: (x / 100) * W + Number(dx), to: (x / 100) * W + Number(dx) + w, at: (u, v) => [x0 + (u - left) * scale, y0 + (v - top) * scale] }
    })
    assert.equal(boxes.length, hidden.split('<g class="sk-label"').length - 1, 'a box that is not read')
    const pools = boxes.filter(box => box.inside.includes('<ellipse'))
    assert.equal(pools.length, 3, `the pools, ${name}`)
    for (const box of pools) assert.match(box.inside, /^<ellipse [^>]*fill="url\(#sk-place-pool\)"\/>$/)
    let pool
    for (const box of boxes) {
      if (pools.includes(box)) {
        const [cx, cy, rx, ry] = /cx="(\S+)" cy="(\S+)" rx="(\S+)" ry="(\S+)"/.exec(box.inside).slice(1).map(Number)
        const [x, y] = box.at(cx, cy)
        if (box.middle === undefined) assert.ok(box.from > -0.1 && box.to < W + 0.1, `a pool's box from ${box.from} to ${box.to} in ${W}`)
        pool = (u, v) => {
          const far = Math.hypot((u - x) / (rx * box.scale), (v - y) / (ry * box.scale))
          const next = stops.findIndex(([offset]) => offset >= far)
          if (next < 1) return next < 0 ? 0 : stops[0][1]
          const [[from, a], [to, b]] = stops.slice(next - 1, next + 1)
          return a + ((b - a) * (far - from)) / (to - from)
        }
        continue
      }
      const [, x, baseline, figure, size, word] = /<text x="(\S+)" y="(\S+)"[^>]*><tspan [^>]*font-size="15.5">([^<]+)<\/tspan><tspan font-size="(\d+)"[^>]*> (\w+)<\/tspan>/.exec(box.inside)
      // A monospace letter is 0.6 of its size wide; the quiet word stands a letter after the figure.
      const start = Number(x) + 0.6 * (15.5 * figure.length + Number(size))
      const end = start + 0.6 * size * word.length
      const off = 8 / box.scale
      for (const [u, v] of [[(start + end) / 2, baseline - 0.76 * size - off], [(start + end) / 2, Number(baseline) + off], [end + off, baseline - 0.36 * size]]) {
        const share = pool(...box.at(u, v))
        assert.ok(share > 0.3, `${share.toFixed(2)} of the ground by "${word}", ${name}, ${mode}, in ${W} by ${H}`)
      }
      words++
    }
  }
  assert.equal(words, 2 * 3 * (6 + 3 + 3))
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
  // Each form the ideas write, in a drawing of their own: the whole width it starts to hide at, and one CSS pixel the other side.
  const edges = [
    ['aurora own: its middle copies, max-width', draw('aurora', 'own', 'auto'), 'sk-place-auroragap', 2199, 2200],
    ['eitr own: its gap copy, max-width', draw('eitr', 'own', 'auto'), 'sk-eitr-gap', 2199, 2200],
    ['eitr own: its left copy, min-width', draw('eitr', 'own', 'auto'), 'sk-eitr-left', 2000, 1999],
    ['frost own: its wide fades, max-width', draw('frost', 'own', 'auto'), 'sk-frost-wide', 2199, 2200],
    ['frost own: its slim fades, min-width', draw('frost', 'own', 'auto'), 'sk-frost-slim', 2200, 2199],
    ['fimbul own: its gap copies, max-width', draw('fimbul', 'own', 'auto'), 'sk-fimbul-gap', 2199, 2200],
    ['fimbul own: its left copy, min-width', draw('fimbul', 'own', 'auto'), 'sk-fimbul-left', 2200, 2199],
    ['the foot place: its middle copy, max-width', draw('rivers', 'foot', 'auto'), 'sk-place-mid', 1519, 1520],
    ['the foot place, one copy: its stand-in, min-width', draw('rivers', 'foot', 1), 'sk-place-mid-instead', 1520, 1519],
    ['the top place: its wide copy, max-width', draw('plumb', 'top', 'auto'), 'sk-place-wide', 2199, 2200],
    ['the top place, one copy: its stand-in, min-width', draw('eitr', 'top', 1), 'sk-place-wide-instead', 2200, 2199],
    ['blek: its widest paints, max-width', draw('blek', 'own', 'auto'), 'sk-blek-wide', 2199, 2200],
    ['blek: its middle paints, max-width', draw('blek', 'own', 'auto'), 'sk-blek-mid', 1599, 1600],
    ['blek: its middle paints, min-width', draw('blek', 'own', 'auto'), 'sk-blek-mid', 2200, 2199],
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

test('no window width lies between two rules: half a pixel and three hundredths of one under each width a drawing parts at, the forms that stand are those a whole pixel under it', needs, () => {
  const { index, place: places } = look
  const mid = levelsOf().mid
  // The rules of the drawing's own text a window `w` CSS pixels wide meets. A rule may name more conditions with a comma
  // between: one is enough, and one about the color scheme or motion alone says nothing of a width.
  const blocks = svg => [...svg.matchAll(/@media ([^{]+)\{((?:[^{}]+\{[^{}]*\})+)\}/g)].map(([, when, rules]) => ({ rules, any: when.split(',').map(each => [...each.matchAll(/\((min|max)-width: ?([\d.]+)px\)/g)]).filter(each => each.length > 0) }))
  const metAt = (all, w) => all.filter(({ any }) => any.some(each => each.every(([, bound, at]) => (bound === 'min' ? w >= Number(at) : w <= Number(at))))).map(({ rules }) => rules)
  // The width a drawing parts at: the first whole pixel past what a max-width takes, and where a min-width starts.
  const partsAt = all => [...new Set(all.flatMap(({ any }) => any.flat()).map(([, bound, at]) => (bound === 'min' ? Number(at) : Math.floor(Number(at)) + 1)))]
  const [faults, met] = [[], new Set()]

  for (const idea of index.IDEAS) for (const place of places.PLACES) for (const copies of index.COPIES) for (const withoutLabels of [false, true]) {
    const all = blocks(index.drawIdea(idea, mid, { place, copies, ...(withoutLabels ? { withoutLabels } : {}) }))

    for (const width of partsAt(all)) {
      met.add(width)
      const whole = metAt(all, width - 1)

      for (const under of [0.5, 0.03]) {
        const part = metAt(all, width - under)

        if (part.join() !== whole.join()) faults.push(`${idea} ${place} ${copies}${withoutLabels ? ' without labels' : ''} at ${width - under}: ${whole.filter(rule => !part.includes(rule)).join(' ')} is not met there`)
      }
    }
  }
  assert.deepEqual([...faults.slice(0, 20)], [], `${faults.length} faults`)
  // Every width the drawings and the shared places part at was met above: the check read the rules.
  assert.deepEqual([...met].sort((a, b) => a - b), [980, 1400, 1520, 1600, 2000, 2200])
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

// How each idea's two levels are measured in its drawing at its own place (`read`: a level it does not draw is absent),
// and what that measure is where a share is drawn (`at`).
const numbers = text => (text.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length
// The spots a path of blek runs through: it is written `Mx y`, then curves as steps from the spot before, `qdx dy dx dy`.
const spotsOf = d => {
  const [x0, y0, ...steps] = numbers(d)
  const spots = [[x0, y0]]

  for (let i = 0; i + 3 < steps.length; i += 4) spots.push([spots.at(-1)[0] + steps[i + 2], spots.at(-1)[1] + steps[i + 3]])

  return spots
}
const MEASURES = {
  // The water's width against its bed's, past the first third of the window, where the beds have their full width. The
  // amber water narrows as the week is spent, and from 0.55 on gathers in pools up to 1.6 times as wide: their widest.
  rivers: {
    read: svg => {
      const groups = [...svg.matchAll(/<g filter="url\(#sk-(?:soft|wash)\)">(.*?)<\/g>/g)].map(([, inner]) => [...inner.matchAll(/points="([^"]+)"/g)].map(([, points]) => numbers(points)))
      const [, beds, ...waters] = groups
      // A body is its upper bank from left to right, then its lower bank back: x, y, x, y. An amber body holds twice as
      // many points as its bed.
      const widths = points => {
        const many = points.length / 4
        const all = Array.from({ length: many }, (_, i) => ({ x: points[2 * i], width: points[points.length - 1 - 2 * i] - points[2 * i + 1] }))

        return all.filter(({ x }, i) => x > 300 && (many === 85 || i % 2 === 0)).map(({ width }) => width)
      }
      const cold = waters.find(([body]) => body.length === 340)
      const amber = waters.find(([body]) => body.length === 676)

      return {
        ...(cold ? { context: mean(widths(cold[0])) / mean(widths(beds[0])) } : {}),
        ...(amber ? { week: mean(widths(amber[0]).sort((a, b) => b - a).slice(0, 20)) / mean(widths(beds[1])) } : {}),
      }
    },
    at: {
      context: share => 0.1 + 0.9 * share,
      week: share => {
        const t = Math.max(0, Math.min(1, (share - 0.55) / 0.45))

        return (0.1 + 0.9 * (1 - share)) * (1 + 0.6 * t * t * (3 - 2 * t))
      },
    },
  },
  // Each curtain's edge by the left side of the window, against its own notches there at a quarter and three quarters.
  aurora: {
    read: svg => {
      const notches = [...svg.matchAll(/<path d="M0,(-?[\d.]+)H(?:9|15)M/g)].map(([, y]) => Number(y))
      const measure = id => {
        const edge = svg.match(new RegExp(`<path id="sk-${id}-edge" d="([^"]+)"`))
        if (!edge) return undefined
        const [quarter, , threeQuarters] = notches.splice(0, 3)
        const points = numbers(edge[1])
        const next = points.findIndex((x, i) => i % 2 === 0 && x > 5)
        const [x0, y0, x1, y1] = points.slice(next - 2, next + 2)

        return 0.25 + (0.5 * (y0 + ((y1 - y0) * (5 - x0)) / (x1 - x0) - quarter)) / (threeQuarters - quarter)
      }
      const context = measure('ctx')
      const week = measure('week')

      return { ...(context === undefined ? {} : { context }), ...(week === undefined ? {} : { week }) }
    },
    at: { context: share => share, week: share => share },
  },
  // The lit length of the thread at the left corner and of the pole at the right one, in percent of the height.
  plumb: {
    read: svg => {
      const lit = (x, id) => svg.match(new RegExp(`<svg x="${x}%" y="[\\d.]+%" width="6%" height="([\\d.]+)%"[^>]*><rect[^>]*fill="url\\(#sk-thr-${id}\\)"`))?.[1]
      const [context, week] = [lit(-1, 'c'), lit(95, 'w')]

      return { ...(context === undefined ? {} : { context: Number(context) }), ...(week === undefined ? {} : { week: Number(week) }) }
    },
    at: { context: share => 4 + 87 * share, week: share => 4 + 87 * share },
  },
  // How high the pool stands, whose light starts 24 units over its surface, and how far the full-length thread at 66.4%
  // of the width hangs down: its tip, the mean of the outlines laid one inside the next. In thousandths of the height.
  eitr: {
    read: svg => {
      const pool = svg.match(/<linearGradient id="sk-pool-g" gradientUnits="userSpaceOnUse" x1="0" y1="(-?[\d.]+)"/)
      const thread = svg.match(/<svg x="16\.4%" y="0"[^>]*>(.*?)<\/svg>/)
      const tips = thread ? [...thread[1].matchAll(/ d="([^"]+)"/g)].map(([, d]) => Math.max(...numbers(d).filter((_, i) => i % 2 === 1))) : []

      return { ...(pool ? { context: 1000 - (Number(pool[1]) + 24) } : {}), ...(tips.length ? { week: mean(tips) } : {}) }
    },
    at: { context: share => 60 + 440 * share, week: share => 60 + 440 * share },
  },
  // Where the shelf's top stands at the window's left edge, and the first point of the fire's crest, at the inner end of
  // its lean. In thousandths of the height, from the top.
  frost: {
    read: svg => {
      const shapeOf = side => svg.match(new RegExp(`<g id="sk-${side}-shape">(.*?)</g>`))?.[1] ?? ''
      const shelf = shapeOf('l').match(/ d="M-60 1060L-60 (-?[\d.]+)L/)
      const crest = shapeOf('r').match(/ d="M480 (-?[\d.]+)Q/)

      return { ...(shelf ? { context: Number(shelf[1]) } : {}), ...(crest ? { week: Number(crest[1]) } : {}) }
    },
    at: { context: share => 906.6 - 835 * share, week: share => 957.5 - 835 * share },
  },
  // How deep the snow lies, whose light starts 40 units over its level, and how high over the window's foot the last glow
  // of the full pillar at 7% of the width reaches: a little past the reading, which is counted up from the ridge at 465.
  // In thousandths of the height.
  fimbul: {
    read: svg => {
      const snow = svg.match(/<linearGradient id="sk-snow-g" gradientUnits="userSpaceOnUse" x1="0" y1="(-?[\d.]+)"/)
      const pillar = svg.match(/<svg x="-43%"[^>]*>((?:<ellipse [^>]*fill="url\(#sk-fire-glow\)"[^>]*>)+)<\/svg>/)
      const [cy, ry] = pillar ? [...pillar[1].matchAll(/ cy="(-?[\d.]+)"[^>]* ry="([\d.]+)"/g)].at(-1).slice(1).map(Number) : []

      return { ...(snow ? { context: 1000 - (Number(snow[1]) + 40) } : {}), ...(pillar ? { week: 1000 - (cy - ry) } : {}) }
    },
    at: { context: share => 50 + 320 * share, week: share => 465 + 1.06 * (50 + 320 * share) },
  },
  // How far down the core of each ink's front lies, in units of 800: the mean over the outer fifth of the window. The
  // water's slow lean there puts it a few units off the ink's depth, on each side by its own measure.
  blek: {
    read: svg => {
      const down = side => {
        const core = svg.match(new RegExp(`<path id="sk-blek-${side}-front-0" d="([^"]+)"`))
        const spots = core ? spotsOf(core[1]).filter(([x]) => Math.min(x, 1600 - x) >= 0 && Math.min(x, 1600 - x) <= 320) : []

        return spots.length ? mean(spots.map(([, y]) => y)) : undefined
      }
      const [context, week] = [down('left'), down('right')]

      return { ...(context === undefined ? {} : { context }), ...(week === undefined ? {} : { week }) }
    },
    at: { context: share => 36.2 + 632 * share, week: share => 30.1 + 632 * share },
  },
}
// What is wrong between the shares told and the drawing: a level told and not drawn, drawn and not told, no share of 0 to
// 1, or a measure further from the share's own than half of what one whole percent moves it.
const apartFrom = (idea, shares, svg) => {
  const { read, at } = MEASURES[idea]
  const drawn = read(svg)

  return ['context', 'week'].flatMap(level => {
    const [share, measured] = [shares[level], drawn[level]]
    if (level in shares !== level in drawn) return [`${level}: ${level in shares ? 'told and not drawn' : 'drawn and not told'}`]
    if (!(level in shares)) return []
    if (!(share >= 0 && share <= 1)) return [`${level}: ${share} is no share`]
    const off = (measured - at[level](share)) / ((at[level](share + 0.01) - at[level](share - 0.01)) / 2)

    return Math.abs(off) < 0.5 ? [] : [`${level}: told ${share}, drawn ${off.toFixed(2)} percent past it`]
  })
}

test('each idea\'s levels are the shares its drawing draws, measured in the drawing: every whole percent, a fraction, past both ends, the room kept free told or not, and a level not told', needs, () => {
  const { index, scenes } = look
  const told = (context, used, buffer) => ({ context, buffer, parts: [], windows: used === undefined ? [] : [{ kind: 'seven_day', used }], agents: [], workflows: 0, history: [] })
  const values = [...Array.from({ length: 101 }, (_, i) => i), 0.5, 33.3, -5, 130]
  const cases = [
    ...values.flatMap(value => [undefined, 16.5].map(buffer => told(value, 100 - value, buffer))),
    told(40, undefined),
    told(undefined, 40),
    ...Object.values(levelsOf()),
  ]
  const faults = []

  assert.deepEqual(Object.keys(MEASURES), [...index.IDEAS])
  for (const idea of index.IDEAS) {
    for (const data of cases) {
      for (const mode of ['dark', 'light']) {
        const svg = index.drawIdeaMode(idea, data, { place: 'own', copies: 'auto' }, mode)

        for (const fault of apartFrom(idea, scenes[idea].levels(data), svg)) faults.push(`${idea} ${mode} at context ${data.context}, week ${data.windows.find(found => found.kind === 'seven_day')?.used}: ${fault}`)
      }
    }
  }
  assert.deepEqual(faults.slice(0, 12), [], `${faults.length} faults`)
  // plumb brings a share back to its percent whole: 55 comes back as 55, and a hair over it would lay the lit pole at 48.1.
  assert.ok(index.drawIdeaMode('plumb', told(40, 55), { place: 'own', copies: 'auto' }, 'dark').includes('<svg x="95%" y="48.2%" width="6%"'), 'plumb at a week of 55')
})

test('fimbul: the fires stand on the far ridge, so a week has one height at every context and with none told, and another week another', needs, () => {
  const { index } = look
  const heightOf = (context, used, mode) => {
    const data = { ...(context === undefined ? {} : { context }), parts: [], windows: [{ kind: 'seven_day', used }], agents: [], workflows: 0, history: [] }

    return MEASURES.fimbul.read(index.drawIdeaMode('fimbul', data, { place: 'own', copies: 'auto' }, mode)).week
  }
  for (const mode of ['dark', 'light']) {
    const heights = [0, 15, 50, 85, 100, undefined].map(context => heightOf(context, 50, mode))
    assert.ok(Number.isFinite(heights[0]), `${mode}: a height is read`)
    assert.deepEqual([...new Set(heights)], [heights[0]], `${mode}: a week of 50 at contexts of 0, 15, 50, 85, 100 and none`)
    assert.notEqual(heightOf(50, 51, mode), heights[0], `${mode}: a week of 51`)
  }
})

test('blek: its lines and its front\'s core are gone where the words begin, and its glow nearly; its context has no warm color; its front lies near its level', needs, () => {
  const { index } = look
  const sized = (w, h, panels = 'user') => ({ ...WINDOWS[panels], w: w * POINT, h: h * POINT })
  const windows = {
    ...WINDOWS,
    ...Object.fromEntries([[960, 1080], [1200, 800], [1240, 800, 'sidebar'], [1600, 1040], [1600, 1040, 'sidebar'], [1700, 1000, 'pane'], [1512, 982, 'pane'], [1440, 900, 'pane'], [1366, 768, 'pane'], [2200, 1100, 'pane'], [2200, 1100, 'sidebar'], [1432, 900, 'pane'], [1432, 900, 'sidebar']].map(each => [each.join(' '), sized(...each)])),
  }
  const at = (level, mode = 'dark') => index.drawIdeaMode('blek', { context: level * 0.967, buffer: 3.3, parts: [], windows: [{ kind: 'seven_day', used: level }], agents: [], workflows: 0, history: [] }, { place: 'own', copies: 'auto' }, mode)
  const svg = at(90)
  // A paint as the share of the width from its own side to its strength there.
  const paints = Object.fromEntries([...svg.matchAll(/<linearGradient id="([^"]+)"[^>]*>(.*?)<\/linearGradient>/g)].map(([, id, stops]) => [id, [...stops.matchAll(/offset="([\d.]+)"[^>]*stop-opacity="([\d.]+)"/g)].map(([, share, strength]) => [Number(share), Number(strength)])]))
  const strengthOf = (paint, share) => {
    const next = paint.findIndex(([from]) => from >= share)
    if (next < 0) return paint.at(-1)[1]
    if (next === 0) return paint[0][1]
    const [[a, from], [b, to]] = [paint[next - 1], paint[next]]

    return from + ((to - from) * (share - a)) / (b - a)
  }
  const isShown = (names, hidden) => names.split(' ').every(name => !new RegExp(`\\.${name}(?![\\w-])`).test(hidden))
  const lined = new Set()
  const faults = []

  for (const [name, L] of Object.entries(windows)) {
    const hidden = hiddenIn(svg, L)
    const [from, to] = boxIn(L)
    const begin = { left: from / L.w, right: 1 - to / L.w }
    const glows = [...svg.matchAll(/<path class="([^"]*sk-blek-glow[^"]*)"[^>]*stroke="url\(#(sk-blek-(left|right)-[^)]+)\)"/g)].filter(([, names]) => isShown(names, hidden))

    // A side has a glow where it has lines, and none where it has none. A window under 1600 has neither.
    const fronts = []
    for (const [, , id, side] of glows) if (strengthOf(paints[id], begin[side]) > 0.1) faults.push(`${name} ${side}: the glow at ${strengthOf(paints[id], begin[side]).toFixed(2)} where the words begin`)
    for (const [, names, inner] of svg.matchAll(/<g class="([^"]*sk-blek-lines[^"]*)"[^>]*>(.*?)<\/g>/g)) {
      if (!isShown(names, hidden)) continue
      for (const [, id, side] of inner.matchAll(/stroke="url\(#(sk-blek-(left|right)-[^)]+)\)"/g)) {
        lined.add(`${name} ${side}`)
        if (strengthOf(paints[id], begin[side]) > 0.02) faults.push(`${name} ${side}: ${id} where the words begin`)
      }
      const [, side] = inner.match(/id="sk-blek-(left|right)-front-/)
      fronts.push(side)
      const drawn = inner.match(/<path /g).length
      if (L.w / POINT < 1600 || drawn < 9) faults.push(`${name} ${side}: ${drawn} lines, the front among them`)
    }
    assert.deepEqual(glows.map(([, , , side]) => side), fronts, `${name}: one glow for each side with lines`)
  }
  assert.deepEqual(faults, [])
  // Presence: a wide window and one of 1600 have their lines on both sides.
  for (const each of ['user left', 'user right', '1600 1040 left', '1600 1040 right']) assert.ok(lined.has(each), each)

  for (let level = 0; level <= 100; level += 5) {
    for (const mode of ['dark', 'light']) {
      const drawn = at(level, mode)
      const colors = [...drawn.matchAll(/<linearGradient id="sk-blek-left[^>]*>(.*?)<\/linearGradient>/g)].flatMap(([, stops]) => [...stops.matchAll(/stop-color="#(..)..(..)"/g)])

      assert.ok(colors.length > 0 && colors.every(([, red, blue]) => parseInt(blue, 16) > parseInt(red, 16)), `${level} ${mode}: a warm color on the context's side`)
      // The first wash of each ink ends at its front; each over its own half of the window.
      for (const side of ['left', 'right']) {
        const [, edge] = drawn.match(new RegExp(`<path d="([^"L]+)L[^"]*" fill="url\\(#sk-blek-${side}-wash-0\\)"`))
        const off = spotsOf(edge).filter(([x]) => x >= (side === 'left' ? 0 : 800) && x <= (side === 'left' ? 800 : 1600)).map(([, y]) => y / 8 - (4 + 0.79 * level))

        assert.ok(Math.max(...off.map(Math.abs)) < 5 && Math.abs(mean(off)) < 1, `${level} ${side}: the front lies from ${Math.min(...off).toFixed(1)} to ${Math.max(...off).toFixed(1)} percent of the height off its level, ${mean(off).toFixed(1)} in the mean`)
      }
    }
  }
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
  // The kit imports nothing, and each idea, and each other file but the index, only the kit.
  assert.deepEqual(importsOf(readFileSync(join(LOOK, 'kit.ts'), 'utf8')), [])
  for (const file of files.filter(name => name !== 'index.ts' && name !== 'kit.ts')) assert.deepEqual([...new Set(importsOf(readFileSync(join(LOOK, file), 'utf8')))], ["'./kit'"], file)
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
