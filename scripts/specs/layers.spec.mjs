// No Svg the pane or the band draws carries a key of its own. A picture's Svg is the only child of
// a keyed Box, which keeps its place; the drawn tree keeps no Svg's key, so no test of the mod can
// see one, and the text of the two files is the one place to hold it. In `mod/hooks/pane.tsx` and
// `mod/hooks/band.tsx` the picture is drawn between the line comments `// LAYERS-BEGIN` and
// `// LAYERS-END`, each once: every `<Svg` element of either file stands there, with no `key`
// attribute and no spread (`{...props}` could carry one), at least four in the pane (the three
// layers and the joined picture) and one in the band (its strip). Each element is read from `<Svg`
// to its own end, `/>` or `>`, counting braces and walking over strings, templates and comments,
// so a `>` or `=>` inside an attribute ends nothing. The look fold's rows, `mod/hooks/fold.tsx`,
// draw no picture, so no `<Svg` element stands in that file at all. Pure: it reads three files and
// runs nothing.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { codeOf } from '../lib/code.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const BEGIN = '// LAYERS-BEGIN'
const END = '// LAYERS-END'
// The files that draw a picture, and how many Svgs each draws between its markers at least.
const FILES = { 'hooks/pane.tsx': 4, 'hooks/band.tsx': 1 }

const count = (text, word) => text.split(word).length - 1

// Each `<Svg` element of a file's text, as written: where it starts and ends, what it holds at its
// own level (the text inside its braces, strings, templates and comments left out), and whether a
// brace at that level opens a spread. An `<Svg` in a comment is none (`codeOf` blanks comments). From
// `<Svg` the element is walked to the first `/>` or `>` outside every brace, string, template and
// comment: a string ends at its own quote, a template at its own backtick past each `${…}`, a comment
// at its line's end or at `*/`.
export function svgElements(text) {
  const blanked = codeOf(text)
  const out = []
  for (const m of text.matchAll(/<Svg(?=[\s/>])/g)) {
    if (blanked.slice(m.index, m.index + 4) !== '<Svg') continue
    let depth = 0
    let own = ''
    let isSpread = false
    // the depth of braces each open template's `${` started at
    const templates = []
    let i = m.index + m[0].length
    const skipQuoted = q => {
      let j = i + 1
      while (j < text.length && text[j] !== q) j += text[j] === '\\' ? 2 : 1
      i = j
    }
    // from just past a backtick, or the } closing a `${`, to its closing backtick or next `${`
    const inTemplate = () => {
      let j = i
      while (j < text.length && text[j] !== '`' && !(text[j] === '$' && text[j + 1] === '{')) j += text[j] === '\\' ? 2 : 1
      if (text[j] === '$') { templates.push(depth); depth += 1; i = j + 1 } else i = j
    }
    for (; i < text.length; i++) {
      const c = text[i]
      if (c === '"' || c === "'") { if (depth === 0) own += `${c}${c}`; skipQuoted(c) }
      else if (c === '`') { i += 1; inTemplate() }
      else if (c === '/' && text[i + 1] === '/') { const nl = text.indexOf('\n', i); i = nl < 0 ? text.length : nl - 1 }
      else if (c === '/' && text[i + 1] === '*') { const close = text.indexOf('*/', i + 2); i = close < 0 ? text.length : close + 1 }
      else if (c === '{') {
        if (depth === 0 && /^\{\s*\.\.\./.test(text.slice(i, i + 64))) isSpread = true
        depth += 1
      } else if (c === '}') {
        depth -= 1
        if (templates.length && templates[templates.length - 1] === depth) { templates.pop(); i += 1; inTemplate() }
      } else if (depth === 0 && (c === '>' || (c === '/' && text[i + 1] === '>'))) break
      else if (depth === 0) own += c
    }
    out.push({ at: m.index, end: i, own, isSpread })
  }
  return out
}

// What is wrong with one file's text: its markers, an Svg outside them, too few inside them, and
// each Svg's key or spread, by the line it starts on.
export function svgFaults(text, file, least) {
  const faults = []
  const begins = count(text, BEGIN)
  const ends = count(text, END)
  if (begins !== 1) faults.push(`${file}: ${BEGIN} stands ${begins} times, not once`)
  if (ends !== 1) faults.push(`${file}: ${END} stands ${ends} times, not once`)
  const from = text.indexOf(BEGIN)
  const to = text.indexOf(END)
  if (begins === 1 && ends === 1 && to < from) faults.push(`${file}: ${END} stands before ${BEGIN}`)
  if (faults.length) return faults
  const lineOf = at => text.slice(0, at).split('\n').length
  const svgs = svgElements(text)
  const inside = svgs.filter(svg => svg.at > from && svg.end < to)
  for (const svg of svgs) {
    const where = `${file}:${lineOf(svg.at)}`
    if (!inside.includes(svg)) faults.push(`${where}: an Svg outside ${BEGIN} and ${END}`)
    if (/(?:^|[\s"'}])key\s*=/.test(svg.own)) faults.push(`${where}: an Svg with a key of its own`)
    if (svg.isSpread) faults.push(`${where}: an Svg with a spread, which could carry a key`)
  }
  if (inside.length < least) faults.push(`${file}: ${inside.length} Svgs between the markers, fewer than ${least}`)
  return faults
}

test('no Svg the pane or the band draws carries a key, each between its file\'s markers', () => {
  for (const [file, least] of Object.entries(FILES)) {
    assert.deepEqual(svgFaults(readFileSync(join(ROOT, 'mod', file), 'utf8'), file, least), [], file)
  }
})

test('the look fold draws no Svg', () => {
  const text = readFileSync(join(ROOT, 'mod/hooks/fold.tsx'), 'utf8')
  assert.deepEqual(svgElements(text).map(svg => `hooks/fold.tsx:${text.slice(0, svg.at).split('\n').length}`), [])
})

// A stretch of a file as the pane draws its layers, with one Svg's attributes in its place.
const drawn = (attrs, extra = '') => `const a = 1
// LAYERS-BEGIN
${extra}
const floor = <Box key="holo-box-floor"><Svg alt={FLOOR_ALT} source={floorOf(x)} width={FILL_WIDTH} isInteractive /></Box>
const one = <Box key="holo-box-picture">
  <Svg ${attrs} />
</Box>
// LAYERS-END
const b = 2
`
const faultsOf = (attrs, extra) => svgFaults(drawn(attrs, extra), 'f.tsx', 2)

test('a key on an Svg is caught wherever it stands in the element, and a spread too', () => {
  const planted = {
    'a key on the same line': 'key="layer" alt={HOLOGRAM_ALT} source={s}',
    'a key on a later line': 'alt={HOLOGRAM_ALT}\n    source={s}\n    key={`layer-${n}`}',
    'a key after an attribute holding =>': 'source={xs.map(l => l.s).join("")} key="k" alt="a"',
    'a key after an attribute holding > in a string': 'alt="a > b" key="k" source={s}',
    'a key after a > in a template': 'source={`<svg>${s}</svg>`} key="k" alt="a"',
  }
  for (const [what, attrs] of Object.entries(planted)) {
    const faults = faultsOf(attrs)
    assert.equal(faults.length, 1, `${what}: ${faults.join('; ')}`)
    assert.match(faults[0], /an Svg with a key of its own$/, what)
  }
  for (const attrs of ['{...props}', 'alt="a" {...{ key }} source={s}', 'alt="a" { ...layer } source={s}']) {
    assert.deepEqual(faultsOf(attrs).map(f => f.replace(/^[^ ]* /, '')), ['an Svg with a spread, which could carry a key'], attrs)
  }
})

test('a marker lost, written twice or out of order, and an Svg outside the markers, are caught', () => {
  const good = drawn('alt="a" source={s}')
  assert.deepEqual(svgFaults(good.replace('// LAYERS-END\n', ''), 'f.tsx', 2), ['f.tsx: // LAYERS-END stands 0 times, not once'])
  assert.deepEqual(svgFaults(good.replace('// LAYERS-BEGIN\n', ''), 'f.tsx', 2), ['f.tsx: // LAYERS-BEGIN stands 0 times, not once'])
  assert.deepEqual(svgFaults(`${good}// LAYERS-BEGIN\n`, 'f.tsx', 2), ['f.tsx: // LAYERS-BEGIN stands 2 times, not once'])
  assert.deepEqual(svgFaults(good.replace('// LAYERS-BEGIN', '// LAYERS-X').replace('// LAYERS-END', '// LAYERS-BEGIN').replace('// LAYERS-X', '// LAYERS-END'), 'f.tsx', 2), ['f.tsx: // LAYERS-END stands before // LAYERS-BEGIN'])
  // The floor's Svg moved out from between the markers.
  const moved = good.replace(/const floor = .*\n/, '').replace('const b = 2', 'const floor = <Box key="holo-box-floor"><Svg alt={FLOOR_ALT} source={f} /></Box>')
  assert.deepEqual(svgFaults(moved, 'f.tsx', 2), ['f.tsx:8: an Svg outside // LAYERS-BEGIN and // LAYERS-END', 'f.tsx: 1 Svgs between the markers, fewer than 2'])
})

test('a keyed Box, the word key in a comment or a string, and an Svg elsewhere in the tree are no fault', () => {
  assert.deepEqual(faultsOf('alt="key" source={s}'), [])
  assert.deepEqual(faultsOf('alt={`key=${k}`} source={s.key}', '// each Svg takes no key="…" of its own\nconst note = "key=1"'), [])
  assert.deepEqual(faultsOf('alt="a"\n    // key="not one"\n    source={s}'), [])
  // The backdrop draws its own Svg in its own file, which this does not read.
  assert.equal(Object.keys(FILES).some(file => file.includes('backdrop')), false)
})
