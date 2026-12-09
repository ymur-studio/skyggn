import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { PNG } from 'pngjs'

import { BACKDROP_BOUND, BACKDROP_PIXELS, BACKDROP_ZOOM, PIXEL_TOLERANCE, STILLS, backdropOf, diffCount, diffShare, drawLine, emptyLog, idleStill, isBackdrop, judgeImage, linesToDraw, sha256, svgsIn, undrawn, updates, withRule } from '../lib/visual.mjs'

const REFS = join(dirname(fileURLToPath(import.meta.url)), '../../tests/visual/references')

function image(paint, size = 100) {
  const png = new PNG({ width: size, height: size })
  for (let i = 0; i < size * size; i++) {
    const [r, g, b] = paint(i)
    png.data.set([r, g, b, 255], i * 4)
  }
  return PNG.sync.write(png)
}

const flat = image(() => [10, 20, 30])
const nudged = image(() => [12, 21, 29])
const changed = image(i => (i < 1000 ? [255, 0, 0] : [10, 20, 30]))

test('identical images and rounding noise count as equal', () => {
  assert.equal(diffShare(flat, flat), 0)
  assert.equal(diffShare(flat, nudged), 0)
})

test('a real change and a size change are seen', () => {
  assert.equal(diffShare(flat, changed), 0.1)
  assert.equal(diffShare(flat, image(() => [10, 20, 30], 50)), 1)
})

test('only a matching, approved reference passes', () => {
  const hash = sha256(flat)
  const judge = (rendered, reference, approvedHash) => judgeImage({ name: 'x', rendered, reference, approvedHash }).status
  assert.equal(judge(flat, flat, hash), 'passed')
  assert.equal(judge(flat, flat, undefined), 'skipped')
  assert.equal(judge(flat, undefined, hash), 'failed')
  assert.equal(judge(changed, flat, hash), 'failed')
})

test('a reference swapped after approval is not trusted', () => {
  assert.equal(judgeImage({ name: 'x', rendered: changed, reference: changed, approvedHash: sha256(flat) }).status, 'skipped')
})

const styled = '<svg><defs><style>\n.a{fill:red}\n.b{display:none}\n</style></defs><g id="one"><g class="b"/></g></svg>'

test('a rule is added as the last of the style block, and nothing else changes', () => {
  const out = withRule(styled, '#one .b{display:inline}')
  assert.equal(out, '<svg><defs><style>\n.a{fill:red}\n.b{display:none}\n#one .b{display:inline}\n</style></defs><g id="one"><g class="b"/></g></svg>')
  assert.equal(out.replace('#one .b{display:inline}\n', ''), styled)
})

test('a drawing with no style block takes no rule', () => {
  assert.equal(withRule('<svg><rect/></svg>', '.a{fill:red}'), undefined)
})

test('a test log\'s holograms are read by name, and a log with none fails the check before it draws', () => {
  const log = ['(pass) snapshot pane-empty-terminal [1.00ms]', 'SKYGGN-SVG empty "<svg/>"', 'SKYGGN-SNAPSHOT x "y"', 'SKYGGN-SVG mixed "<svg id=\\"m\\"/>"', ' 2 pass'].join('\n')
  assert.deepEqual(svgsIn(log), [{ name: 'empty', svg: '<svg/>' }, { name: 'mixed', svg: '<svg id="m"/>' }])
  assert.equal(emptyLog(svgsIn(log)), undefined)
  // Tests that drew nothing are a failure of the check, never a run in which nothing differed.
  assert.deepEqual(svgsIn('(pass) a test [1.00ms]\n 1 pass\n'), [])
  assert.deepEqual(emptyLog([]), { status: 'failed', why: 'the test log held no hologram SVGs' })
})

test('a still whose rule changed nothing fails, whatever its reference says', () => {
  // Drawn from an image it does not differ from, it would pass for the state it is meant to show.
  assert.deepEqual(idleStill({ name: 'mixed-hover', of: 'mixed', rendered: flat, base: flat }), { name: 'mixed-hover', status: 'failed', why: 'its rule changed nothing in the mixed hologram' })
  assert.equal(idleStill({ name: 'mixed-hover', of: 'mixed', rendered: nudged, base: flat })?.status, 'failed')
  // One the rule did change is left to be judged like any other image.
  assert.equal(idleStill({ name: 'mixed-hover', of: 'mixed', rendered: changed, base: flat }), undefined)
})

test('a reference or an approved name that no drawing was held against fails', () => {
  const images = [{ name: 'mixed', status: 'passed', why: '' }, { name: 'mixed-hover', status: 'skipped', why: 'reference not approved yet' }]
  assert.deepEqual(undrawn(images, ['mixed', 'mixed-hover'], ['mixed']), [])
  // A hologram the tests do not print: its reference is on file, and nothing was compared with it.
  assert.deepEqual(undrawn(images, ['mixed', 'mixed-hover', 'crowd'], ['mixed']), [{ name: 'crowd', status: 'failed', why: 'no hologram was drawn for this reference' }])
  // A name someone approved, with neither a drawing nor a reference left.
  assert.deepEqual(undrawn(images, ['mixed', 'mixed-hover'], ['mixed', 'quiet']), [{ name: 'quiet', status: 'failed', why: 'approved, but no hologram was drawn under this name' }])
  // Named once, though it is both on file and approved.
  assert.deepEqual(undrawn([], ['empty'], ['empty']).map(image => image.name), ['empty'])
})

test('each listed still is one rule added to another image', () => {
  assert.ok(STILLS.some(s => s.name === 'mixed-hover'))
  assert.equal(new Set(STILLS.map(s => s.name)).size, STILLS.length)
  for (const { name, of, rule } of STILLS) {
    assert.match(name, /^[a-z0-9-]+$/)
    assert.notEqual(of, name)
    assert.ok(!STILLS.some(s => s.name === of), `${name} is drawn from ${of}, itself a still`)
    assert.match(rule, /^[^{}]+\{[^{}]+\}$/, `${name} adds more or less than one rule`)
  }
})

// The backdrop's pictures. A line as the tests print it: the drawing of one mode, the mode, the window in CSS pixels.
// The scene here is a red square in the window's top left corner, clear of the stand-in app's words and prompt box.
const SCENE = '<svg xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="200" height="200" fill="#ff0000"/></svg>'
const backdropLine = (name, picture) => `SKYGGN-SVG ${name} ${JSON.stringify(picture)}`
const pixel = (png, x, y) => {
  const { width, data } = PNG.sync.read(png)
  return [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)]
}

test('a backdrop line is read from the log and drawn as a whole window of the stand-in app over its scene, in its own mode and window', () => {
  const log = [
    '(pass) the backdrop pictures [1.00ms]',
    backdropLine('backdrop-test-mid-light', { svg: SCENE, mode: 'light', width: 1200, height: 800 }),
    backdropLine('backdrop-test-mid-dark', { svg: SCENE, mode: 'dark', width: 2233.6, height: 1105.6 }),
  ].join('\n')
  const lines = svgsIn(log)
  assert.deepEqual(lines.map(line => line.name), ['backdrop-test-mid-light', 'backdrop-test-mid-dark'])
  assert.equal(emptyLog(lines), undefined)
  const notHologram = () => assert.fail('a backdrop line went to the hologram\'s renderer')
  const [light, dark] = lines.map(line => drawLine(line, notHologram).rendered)

  // The window is the line's: 1200 by 800 CSS pixels is 1500 by 1000 of the stage's, drawn at half of that.
  const lightSize = PNG.sync.read(light)
  assert.deepEqual([lightSize.width, lightSize.height], [1500 * BACKDROP_ZOOM, 1000 * BACKDROP_ZOOM])
  const darkSize = PNG.sync.read(dark)
  assert.deepEqual([darkSize.width, darkSize.height], [1396, 691])
  // The scene is drawn: its red square in the corner, 100 CSS pixels in.
  for (const [png, scale] of [[light, 1.25 * BACKDROP_ZOOM], [dark, 1.25 * BACKDROP_ZOOM]]) {
    const [r, g, b] = pixel(png, Math.round(100 * scale), Math.round(100 * scale))
    assert.ok(r > 200 && g < 40 && b < 40, `the scene's red square is not drawn: ${[r, g, b]}`)
  }
  // Each in its own mode: the light page is white where the scene draws nothing, the dark page black.
  assert.ok(pixel(light, lightSize.width - 4, 4).every(channel => channel > 240), 'the light picture is not on the light page')
  assert.ok(pixel(dark, darkSize.width - 4, 4).every(channel => channel < 16), 'the dark picture is not on the dark page')
  // And the stand-in app over it: its words, in the mode's color, in the middle column.
  const words = (png, isWord) => {
    const { width, height, data } = PNG.sync.read(png)
    let found = 0
    for (let y = 0; y < height / 4; y++) for (let x = Math.round(width * 0.35); x < width * 0.6; x++) if (isWord(data[(y * width + x) * 4])) found++
    return found
  }
  assert.ok(words(light, red => red < 100) > 200, 'no dark words drawn over the light picture')
  assert.ok(words(dark, red => red > 150) > 200, 'no light words drawn over the dark picture')
})

test('a backdrop line and a hologram\'s line in one log each go their own way, and a name holding backdrop further in is a hologram\'s', () => {
  const log = [
    'SKYGGN-SVG mixed "<svg id=\\"m\\"/>"',
    backdropLine('backdrop-test-mid-dark', { svg: SCENE, mode: 'dark', width: 400, height: 320 }),
    'SKYGGN-SVG band-backdrop-mid "<svg id=\\"b\\"/>"',
    'SKYGGN-SVG backdrop "<svg id=\\"plain\\"/>"',
  ].join('\n')
  const lines = svgsIn(log)
  assert.deepEqual(lines.filter(line => !isBackdrop(line.name)), [
    { name: 'mixed', svg: '<svg id="m"/>' },
    { name: 'band-backdrop-mid', svg: '<svg id="b"/>' },
    { name: 'backdrop', svg: '<svg id="plain"/>' },
  ])
  const hologram = []
  const drawn = lines.map(line => drawLine(line, svg => {
    hologram.push(svg)
    return `hologram ${svg}`
  }).rendered)
  assert.deepEqual(hologram, ['<svg id="m"/>', '<svg id="b"/>', '<svg id="plain"/>'])
  assert.equal(drawn[0], 'hologram <svg id="m"/>')
  assert.ok(Buffer.isBuffer(drawn[1]), 'the backdrop line was not drawn by the backdrop renderer')
  assert.deepEqual([PNG.sync.read(drawn[1]).width, PNG.sync.read(drawn[1]).height], [250, 200])
})

test('a backdrop line that is not the object the tests print fails under its name, and is never drawn', () => {
  const read = (name, json) => svgsIn(`SKYGGN-SVG ${name} ${json}`)[0]
  const why = (json, name = 'backdrop-test-mid-dark') => drawLine(read(name, json), () => assert.fail('drawn as a hologram')).why
  const good = { svg: SCENE, mode: 'dark', width: 400, height: 300 }
  assert.equal(why('{"svg":'), 'its json does not parse')
  assert.equal(why(JSON.stringify(SCENE)), 'its json is not an object of svg, mode, width and height')
  assert.equal(why('null'), 'its json is not an object of svg, mode, width and height')
  assert.equal(why('[1]'), 'its json is not an object of svg, mode, width and height')
  assert.equal(why(JSON.stringify({ ...good, svg: undefined })), 'it holds no drawing: its svg is not a string that starts <svg')
  assert.equal(why(JSON.stringify({ ...good, svg: '<rect/>' })), 'it holds no drawing: its svg is not a string that starts <svg')
  assert.equal(why(JSON.stringify({ ...good, mode: undefined })), 'it names no mode: dark or light')
  assert.equal(why(JSON.stringify({ ...good, mode: 'dim' })), 'its mode "dim" is neither dark nor light')
  assert.equal(why(JSON.stringify({ ...good, mode: 'light' })), 'its name says dark, but it is drawn in light')
  assert.equal(why(JSON.stringify({ ...good, height: undefined })), 'its window has no width and height in CSS pixels')
  assert.equal(why(JSON.stringify({ ...good, width: 0 })), 'its window has no width and height in CSS pixels')
  assert.equal(why(JSON.stringify({ ...good, width: '400' })), 'its window has no width and height in CSS pixels')
  // A name that ends in no mode takes the mode its line names.
  assert.equal(why(JSON.stringify({ ...good, mode: 'light' }), 'backdrop-test-mid'), undefined)
  assert.deepEqual(backdropOf('backdrop-x-dark', JSON.stringify(good)), { svg: SCENE, mode: 'dark', window: { w: 500, h: 375, sidebar: 0, docks: false, pane: 0 } })
})

// The eighteen backdrop pictures a person approves: each idea at mid in dark and light and with no week in dark, in its
// own colors; aurora in lit and eitr in warm, aurora and plumb in picked hues; aurora and plumb with the extra labels.
const TWELVE = ['rivers', 'aurora', 'plumb', 'eitr'].flatMap(idea => ['mid-dark', 'mid-light', 'noweek-dark'].map(name => `backdrop-${idea}-${name}`))
const EIGHTEEN = [...TWELVE, 'backdrop-aurora-lit-dark', 'backdrop-eitr-warm-light', 'backdrop-aurora-custom-dark', 'backdrop-plumb-custom-light', 'backdrop-aurora-extras-dark', 'backdrop-plumb-extras-dark']

test('the eighteen backdrop references are on file, and a log that lacks any of their lines fails the check', () => {
  const references = readdirSync(REFS).filter(file => file.endsWith('.png')).map(file => file.slice(0, -'.png'.length))
  assert.deepEqual(references.filter(isBackdrop).sort(), [...EIGHTEEN].sort())
  for (const missing of EIGHTEEN) {
    // What the tool judged from a log with every line but one: the rest drew, that one did not.
    const images = references.filter(name => name !== missing).map(name => ({ name, status: 'skipped', why: 'reference not approved yet' }))
    assert.deepEqual(undrawn(images, references, []), [{ name: missing, status: 'failed', why: 'no backdrop picture was drawn for this reference' }])
  }
  // A backdrop line that could not be read stands in the images as failed under its name, so it is not named twice.
  const images = references.map(name => ({ name, status: name === TWELVE[0] ? 'failed' : 'passed', why: '' }))
  assert.deepEqual(undrawn(images, references, [TWELVE[0]]), [])
  // Approved, with its line gone and its reference too.
  assert.deepEqual(undrawn([], [], [TWELVE[1]]), [{ name: TWELVE[1], status: 'failed', why: 'approved, but no backdrop picture was drawn under this name' }])
})

test('the README\'s picture is its reference, pixel for pixel', () => {
  const pixels = file => PNG.sync.read(readFileSync(file))
  const shown = pixels(join(REFS, '../../../docs/images/mixed.png'))
  const reference = pixels(join(REFS, 'mixed.png'))
  assert.deepEqual([shown.width, shown.height], [reference.width, reference.height])
  assert.ok(shown.data.equals(reference.data), 'docs/images/mixed.png differs from tests/visual/references/mixed.png')
})

// A backdrop picture is judged by BACKDROP_PIXELS: its figures and its reset word are what it is for.
const labeled = text => `<svg xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="200" height="200" fill="#ff0000"/><text x="24" y="300" font-family="monospace" font-size="14" fill="#77ffc6">${text}</text></svg>`
const drawLabeled = text => drawLine(svgsIn(backdropLine('backdrop-test-mid-dark', { svg: labeled(text), mode: 'dark', width: 1200, height: 800 }))[0], () => assert.fail('drawn as a hologram')).rendered

test('a backdrop picture with one figure of one label changed fails, where the holograms\' share would let it through', () => {
  const reference = drawLabeled('ctx 50%')
  for (const text of ['ctx 51%', 'ctx 57%']) {
    const rendered = drawLabeled(text)
    // Under the share the older pictures are judged by, this change would pass: it is under 0.1% of the picture.
    assert.ok(diffShare(rendered, reference) <= PIXEL_TOLERANCE, `${text} is not under the older share`)
    const { off } = diffCount(rendered, reference)
    assert.ok(off > BACKDROP_PIXELS, `${text} moves only ${off} pixels`)
    assert.deepEqual(judgeImage({ name: 'backdrop-test-mid-dark', rendered, reference, approvedHash: sha256(reference) }), {
      name: 'backdrop-test-mid-dark',
      status: 'failed',
      why: `${off} pixels differ from the reference, where a backdrop picture allows ${BACKDROP_PIXELS}`,
    })
  }
  // One letter of the reset word, the same.
  const thu = drawLabeled('resets Thu')
  assert.equal(judgeImage({ name: 'backdrop-test-mid-dark', rendered: drawLabeled('resets Thy'), reference: thu, approvedHash: sha256(thu) }).status, 'failed')
  // The same line drawn twice passes: approved it is a pass, unapproved a skip.
  const again = drawLabeled('ctx 50%')
  assert.deepEqual(judgeImage({ name: 'backdrop-test-mid-dark', rendered: again, reference, approvedHash: sha256(reference) }), { name: 'backdrop-test-mid-dark', status: 'passed', why: '' })
  assert.equal(judgeImage({ name: 'backdrop-test-mid-dark', rendered: again, reference, approvedHash: undefined }).status, 'skipped')
  // A size changed is said so.
  assert.equal(judgeImage({ name: 'backdrop-test-mid-dark', rendered: flat, reference, approvedHash: sha256(reference) }).why, 'its size differs from the reference')
})

test('an older picture changed within its share still passes, and the same change fails under a backdrop name', () => {
  // 10 of 10,000 pixels changed: 0.1%, the older pictures' share, and over BACKDROP_PIXELS.
  const within = image(i => (i < 10 ? [255, 0, 0] : [10, 20, 30]))
  // Four pixels: the rule's margin, under a quarter of the fewest a one-letter change to a label moved in the twelve (19).
  const few = image(i => (i < 4 ? [255, 0, 0] : [10, 20, 30]))
  for (const name of ['empty', 'mixed', 'mixed-hover', 'band-backdrop-mid', 'backdrop']) {
    assert.deepEqual(judgeImage({ name, rendered: within, reference: flat, approvedHash: sha256(flat) }), { name, status: 'passed', why: '' })
    assert.equal(judgeImage({ name, rendered: changed, reference: flat, approvedHash: sha256(flat) }).why, '10.00% of pixels differ from the reference')
  }
  assert.equal(judgeImage({ name: 'backdrop-x-dark', rendered: within, reference: flat, approvedHash: sha256(flat) }).why, `10 pixels differ from the reference, where a backdrop picture allows ${BACKDROP_PIXELS}`)
  // As many as four is still a match.
  assert.equal(judgeImage({ name: 'backdrop-x-dark', rendered: few, reference: flat, approvedHash: sha256(flat) }).status, 'passed')
  // And five is not.
  assert.equal(judgeImage({ name: 'backdrop-x-dark', rendered: image(i => (i < 5 ? [255, 0, 0] : [10, 20, 30])), reference: flat, approvedHash: sha256(flat) }).why, '5 pixels differ from the reference, where a backdrop picture allows 4')
  assert.equal(judgeImage({ name: 'backdrop-x-dark', rendered: nudged, reference: flat, approvedHash: sha256(flat) }).status, 'passed')
})

test('a backdrop drawing the renderer cannot read fails under its name, never a throw', () => {
  const line = svg => svgsIn(backdropLine('backdrop-test-mid-dark', { svg, mode: 'dark', width: 400, height: 320 }))[0]
  const why = svg => drawLine(line(svg), () => assert.fail('drawn as a hologram')).why
  const NS = 'xmlns="http://www.w3.org/2000/svg"'
  // Not parsing.
  assert.match(why(`<svg ${NS}><g></svg>`), /^its drawing could not be drawn: SVG data parsing failed/)
  // A root the look library cannot read.
  assert.equal(why('<svgx>'), "the look library cannot read its drawing's root: it is not an svg element")
  assert.equal(why(`<svg-x ${NS}></svg-x>`), "the look library cannot read its drawing's root: it is not an svg element")
  assert.equal(why(`<svg ${NS}`), "the look library cannot read its drawing's root: a scene starts with <svg ...>")
  // A root that closes itself.
  for (const svg of ['<svg/>', `<svg ${NS}/>`, `<svg ${NS} />`]) assert.equal(why(svg), "its drawing's root closes itself, so it holds nothing to draw", svg)
  // Drawings of the same shape that are read and drawn: a child that closes itself, slashes in the root's attributes,
  // the root's attributes over two lines.
  for (const svg of [`<svg ${NS}><rect width="10" height="10"/></svg>`, `<svg ${NS} data-path="a/b"><g/></svg>`, `<svg\n  ${NS}><g/></svg>`, `  <svg ${NS}></svg>`]) {
    const drawn = drawLine(line(svg), () => assert.fail('drawn as a hologram'))
    assert.equal(drawn.why, undefined, svg)
    assert.ok(Buffer.isBuffer(drawn.rendered), svg)
  }
})

test('a backdrop line\'s window over the bound is a named failure, never drawn', () => {
  // Half again the widest and the tallest window the look library names (3050 by 1553 of the stage's pixels).
  assert.deepEqual(BACKDROP_BOUND, { width: 3660, height: 1863.6 })
  const read = (width, height) => backdropOf('backdrop-x-dark', JSON.stringify({ svg: SCENE, mode: 'dark', width, height }))
  assert.equal(read(40000, 30000).why, 'its window of 40000 by 30000 CSS pixels is over the bound of 3660 by 1863.6')
  assert.equal(read(3660.5, 800).why, 'its window of 3660.5 by 800 CSS pixels is over the bound of 3660 by 1863.6')
  assert.equal(read(800, 1864).why, 'its window of 800 by 1864 CSS pixels is over the bound of 3660 by 1863.6')
  // At the bound, the largest window the look library names, and the `user` window, are read.
  assert.equal(read(3660, 1863.6).why, undefined)
  assert.equal(read(3050 / 1.25, 1553 / 1.25).why, undefined)
  assert.deepEqual(read(2233.6, 1105.6).window, { w: 2792, h: 1382, sidebar: 0, docks: false, pane: 0 })
})

test('a backdrop name printed twice fails, where a hologram\'s name printed twice is drawn from its last line', () => {
  const good = { svg: SCENE, mode: 'dark', width: 400, height: 320 }
  const log = [
    'SKYGGN-SVG mixed "<svg id=\\"first\\"/>"',
    backdropLine('backdrop-test-mid-dark', { ...good, svg: '<svg/>' }),
    backdropLine('backdrop-test-noweek-dark', good),
    'SKYGGN-SVG mixed "<svg id=\\"last\\"/>"',
    backdropLine('backdrop-test-mid-dark', good),
    backdropLine('backdrop-test-mid-dark', good),
  ].join('\n')
  const { lines, failed } = linesToDraw(svgsIn(log))
  assert.deepEqual(lines.map(line => line.name), ['mixed', 'backdrop-test-noweek-dark'])
  assert.equal(lines[0].svg, '<svg id="last"/>')
  assert.deepEqual(failed, [{ name: 'backdrop-test-mid-dark', status: 'failed', why: 'its line is printed 3 times in the test log: a backdrop picture is drawn from one' }])
  // A log with each name once draws every line.
  const once = svgsIn([backdropLine('backdrop-test-mid-dark', good), backdropLine('backdrop-test-mid-light', { ...good, mode: 'light' }), 'SKYGGN-SVG empty "<svg/>"'].join('\n'))
  assert.deepEqual(linesToDraw(once), { lines: once, failed: [] })
  // And the failure stands for its name: undrawn does not name it twice.
  assert.deepEqual(undrawn(failed, ['backdrop-test-mid-dark'], []), [])
})

test('--update writes a render only where there is no reference or it does not match its reference by its rule', () => {
  const within = image(i => (i < 10 ? [255, 0, 0] : [10, 20, 30]))
  // A hologram drawn with small differences, as empty is: left alone, so its approval holds.
  assert.equal(updates({ name: 'empty', rendered: nudged, reference: flat }), false)
  assert.equal(updates({ name: 'empty', rendered: within, reference: flat }), false)
  assert.equal(updates({ name: 'empty', rendered: flat, reference: flat }), false)
  // Really changed, or new: written.
  assert.equal(updates({ name: 'empty', rendered: changed, reference: flat }), true)
  assert.equal(updates({ name: 'empty', rendered: flat, reference: undefined }), true)
  // A backdrop picture by its own rule.
  assert.equal(updates({ name: 'backdrop-x-dark', rendered: flat, reference: flat }), false)
  assert.equal(updates({ name: 'backdrop-x-dark', rendered: within, reference: flat }), true)
  assert.equal(updates({ name: 'backdrop-x-dark', rendered: flat, reference: undefined }), true)
})
