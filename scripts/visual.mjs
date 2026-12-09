#!/usr/bin/env node
// Layer 2 of the visual checks: the hologram SVGs rendered to PNG and compared with references.
// A few more stills are drawn from those with one style rule added: see STILLS in lib/visual.mjs.
// A line named backdrop-... is a picture of the backdrop instead: a whole window of the stand-in app over one idea, in
// the line's own window and mode (renderBackdrop in lib/visual.mjs, through the look library), judged by a rule of its
// own (BACKDROP_PIXELS) where the rest are judged by a share of their pixels.
//
//   node scripts/visual.mjs <test log>                 compare, and write .ci/visual.json
//   node scripts/visual.mjs <test log> --update        write renders as references (unapproved), where they do not
//                                                     already match the reference on file by its rule
//   node scripts/visual.mjs --approve <name>...        record what you looked at and approved
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { Resvg } from '@resvg/resvg-js'

import { settle } from './lib/look.mjs'
import { STILLS, drawLine, emptyLog, idleStill, isBackdrop, judgeImage, linesToDraw, sha256, svgsIn, undrawn, updates, withRule } from './lib/visual.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const REFS = join(ROOT, 'tests/visual/references')
const APPROVED = join(ROOT, 'tests/visual/approved.json')
const OUT = join(ROOT, '.ci')
const FONTS = ['/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf']

const approved = existsSync(APPROVED) ? JSON.parse(readFileSync(APPROVED, 'utf8')) : {}
const args = process.argv.slice(2)
mkdirSync(OUT, { recursive: true })

if (args[0] === '--approve') {
  for (const name of args.slice(1)) {
    approved[name] = sha256(readFileSync(join(REFS, `${name}.png`)))
    console.log(`approved ${name}`)
  }
  writeFileSync(APPROVED, `${JSON.stringify(approved, null, 2)}\n`)
  process.exit(0)
}

function finish(images, status, why) {
  writeFileSync(join(OUT, 'visual.json'), JSON.stringify({ status, why, images }, null, 2))
  for (const i of images) console.log(`${i.status.padEnd(8)} ${i.name}${i.why ? `: ${i.why}` : ''}`)
  process.exit(images.some(i => i.status === 'failed') || status === 'failed' ? 1 : 0)
}

const missingFont = FONTS.find(f => !existsSync(f))
if (missingFont) finish([], 'skipped', `${missingFont} is not installed, so renders would not match`)

const svgs = svgsIn(readFileSync(args[0], 'utf8'))
const empty = emptyLog(svgs)
if (empty) finish([], empty.status, empty.why)

const render = svg => new Resvg(svg, {
  background: '#050b14',
  font: { loadSystemFonts: false, fontFiles: FONTS, defaultFontFamily: 'DejaVu Sans Mono', monospaceFamily: 'DejaVu Sans Mono' },
  fitTo: { mode: 'zoom', value: 2 },
}).render().asPng()

function judged(name, rendered) {
  const refPath = join(REFS, `${name}.png`)
  let reference = existsSync(refPath) ? readFileSync(refPath) : undefined
  if (args.includes('--update') && updates({ name, rendered, reference })) {
    mkdirSync(REFS, { recursive: true })
    writeFileSync(refPath, rendered)
    reference = rendered
  }
  const result = judgeImage({ name, rendered, reference, approvedHash: approved[name] })
  if (result.status === 'failed') writeFileSync(join(OUT, `${name}.actual.png`), rendered)
  return result
}

// One line a name (linesToDraw): a hologram's last if its name is printed twice, a backdrop name printed twice fails.
// A backdrop line that could not be read or drawn fails under its name; its pixels live outside the JS heap, so the
// loop settles after each.
const drawn = new Map()
const { lines, failed: twice } = linesToDraw(svgs)
const images = [...twice]
for (const line of lines) {
  const { rendered, why } = drawLine(line, render)
  if (why) {
    images.push({ name: line.name, status: 'failed', why })
    continue
  }
  drawn.set(line.name, { svg: line.svg, rendered })
  images.push(judged(line.name, rendered))
  if (isBackdrop(line.name)) await settle()
}

// A still with a rule added is judged like any other image, unless its rule changes nothing.
for (const { name, of, rule } of STILLS) {
  const base = drawn.get(of)
  const svg = base && withRule(base.svg, rule)
  if (!svg) {
    images.push({ name, status: 'failed', why: base ? `the ${of} hologram has no style block for its rule` : `the test log held no ${of} hologram to draw it from` })
    continue
  }
  const rendered = render(svg)
  images.push(idleStill({ name, of, rendered, base: base.rendered }) ?? judged(name, rendered))
}

// Every reference on file and every approved name must have been drawn and judged above.
const references = existsSync(REFS) ? readdirSync(REFS).filter(file => file.endsWith('.png')).map(file => file.slice(0, -'.png'.length)) : []
images.push(...undrawn(images, references, Object.keys(approved)))
finish(images, 'ran', '')
