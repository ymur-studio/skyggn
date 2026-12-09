// Comparing a rendered hologram with its reference, and what counts as approved; and the backdrop's pictures, each a
// whole window of the stand-in app over one idea, read from their lines and drawn through the look library.
import { createHash } from 'node:crypto'

import { PNG } from 'pngjs'

import { APP, POINT, WINDOWS, appOver, renderPng, rootIn } from './look.mjs'

// The holograms' rule (and the stills'): a picture fails when more than PIXEL_TOLERANCE of its pixels differ from the
// reference by more than CHANNEL_TOLERANCE in a channel. A picture of the backdrop is judged by BACKDROP_PIXELS instead.
export const CHANNEL_TOLERANCE = 8
export const PIXEL_TOLERANCE = 0.001

// The backdrop's pictures' rule, the one place it is set: a picture of the backdrop fails when more than this many of
// its pixels differ from the reference by more than CHANNEL_TOLERANCE in a channel, whatever the picture's size. The
// share above would let about 964 pixels of a 1396 by 691 picture through, and a whole label changed is fewer.
// Measured on the twelve (every 50% and every Thu label of each, changed one at a time): one figure of one
// label (50% to 51% or 57%) moved 32 to 62 pixels by more than 8 in a channel; one letter of the reset word (Thu to
// Thy) 19 to 255, and the whole word (Thu to Mon) 78 to 320; the largest channel step in each was 87 or more (a label
// a size rule hides moves none, and is not seen in the picture either). The same
// line drawn twice, in one process, in two, and from the 2.1.318 and 2.1.330 builds' logs, gave the same bytes: 0
// pixels. So 4 is under a quarter of the smallest change measured (19), and above the 0 two renders differ by.
export const BACKDROP_PIXELS = 4

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

// Stills of a state no test can reach: a hologram the tests drew, with one style rule added.
export const STILLS = [
  // A pillar under the pointer: the mixed demo's first failure, Run test suite, with its readout
  // in the header's place. tests/hologram.test.tsx checks that this id is that pillar's.
  { name: 'mixed-hover', of: 'mixed', rule: '#pillar-5 .readout{display:inline}' },
]

// The hologram SVGs a test log holds, each printed by the tests as `SKYGGN-SVG <name> <json>`, the json a string. A
// line whose name starts `backdrop-` is a picture of the backdrop instead, its json an object: it is read by
// `backdropOf` into `{ name, backdrop }`, never parsed as a drawing.
export function svgsIn(log) {
  return [...log.matchAll(/^SKYGGN-SVG (\S+) (.+)$/gm)].map(m => (isBackdrop(m[1]) ? { name: m[1], backdrop: backdropOf(m[1], m[2]) } : { name: m[1], svg: JSON.parse(m[2]) }))
}

// A picture of the backdrop goes by its name's start alone: a name holding the word further in is a hologram's.
export const isBackdrop = name => name.startsWith('backdrop-')

// The backdrop's pictures are rendered at half the stage's pixels, as the look library's renderWindow renders a
// window: the 2234 by 1106 window (`user`) comes out 1396 by 691, where the stand-in app's words are still read.
export const BACKDROP_ZOOM = 0.5

// The largest window a backdrop line may name, in CSS pixels: half again the widest and the tallest window the look
// library names (WINDOWS: 2440 by 1242.4 CSS pixels at most), so 3660 by 1863.6. A window over it is a named failure,
// never a render: one of 40000 by 30000 was killed by a 1400M cap before it wrote any result. Measured (rivers,
// the heaviest idea, alone in a process): the largest window named 1.6 s and 295 MB; at the bound 4.0 s and
// 539 MB, a picture of 2288 by 1165; at twice the largest window 7.1 s and 801 MB, too near the cap among many.
const mostOf = side => Math.max(...Object.values(WINDOWS).map(L => L[side])) / POINT
export const BACKDROP_BOUND = { width: Math.round(1.5 * mostOf('w') * 100) / 100, height: Math.round(1.5 * mostOf('h') * 100) / 100 }

// What a backdrop line's json says, as `{ svg, mode, window }` (the window in the look library's stage pixels, POINT
// to a CSS pixel, with no sidebar, pane or dock), or `{ why }` when it is not the object the tests print: `{ svg,
// mode, width, height }`, the drawing of that one mode, the app's mode (dark or light) and the window in CSS pixels.
// The mode is the line's own: the renderer reads no color-scheme rule, so a mode not named is a fault, never dark by
// default. A name that ends in a mode must name the one the line draws. Its drawing's root must be one the look
// library reads (rootIn), and not close itself; its window must be within BACKDROP_BOUND.
export function backdropOf(name, json) {
  let picture

  try {
    picture = JSON.parse(json)
  } catch {
    return { why: 'its json does not parse' }
  }
  if (typeof picture !== 'object' || picture === null || Array.isArray(picture)) return { why: 'its json is not an object of svg, mode, width and height' }
  const { svg, mode, width, height } = picture

  if (typeof svg !== 'string' || !svg.trim().startsWith('<svg')) return { why: 'it holds no drawing: its svg is not a string that starts <svg' }
  if (!/^<svg[\s/>]/.test(svg.trim())) return { why: "the look library cannot read its drawing's root: it is not an svg element" }
  try {
    rootIn(svg, 1, 1)
  } catch (error) {
    return { why: `the look library cannot read its drawing's root: ${error.message}` }
  }
  if (/^<svg\b[^>]*\/>/.test(svg.trim())) return { why: "its drawing's root closes itself, so it holds nothing to draw" }
  if (mode === undefined) return { why: 'it names no mode: dark or light' }
  if (!(mode in APP)) return { why: `its mode ${JSON.stringify(mode)} is neither dark nor light` }
  const named = /-(dark|light)$/.exec(name)?.[1]

  if (named && named !== mode) return { why: `its name says ${named}, but it is drawn in ${mode}` }
  if (![width, height].every(side => typeof side === 'number' && Number.isFinite(side) && side > 0)) return { why: 'its window has no width and height in CSS pixels' }
  if (width > BACKDROP_BOUND.width || height > BACKDROP_BOUND.height) return { why: `its window of ${width} by ${height} CSS pixels is over the bound of ${BACKDROP_BOUND.width} by ${BACKDROP_BOUND.height}` }
  const stage = side => Math.round(side * POINT * 100) / 100

  return { svg, mode, window: { w: stage(width), h: stage(height), sidebar: 0, docks: false, pane: 0 } }
}

// A picture of the backdrop as a PNG: the stand-in app (its words, its prompt box) laid over the idea in the line's
// window and mode, by the look library's appOver, so a person approving sees the idea as it stands behind the text.
export function renderBackdrop({ svg, mode, window }) {
  return renderPng(appOver(svg, window, undefined, mode), window.w * BACKDROP_ZOOM, APP[mode].page)
}

// What one line of the log is drawn as: `{ rendered }`, or `{ why }` for a backdrop line that could not be read or
// drawn. A backdrop line goes to renderBackdrop, every other line to `render`, the hologram's renderer. A drawing the
// renderer cannot read (it does not parse) fails under its line's name, never a throw that leaves no result.
export function drawLine(line, render) {
  if (!isBackdrop(line.name)) return { rendered: render(line.svg) }
  if (line.backdrop.why) return { why: line.backdrop.why }
  try {
    return { rendered: renderBackdrop(line.backdrop) }
  } catch (error) {
    return { why: `its drawing could not be drawn: ${error.message}` }
  }
}

// The lines to draw, one a name: a hologram's name printed twice is drawn from its last line (the older rule); a
// backdrop name printed more than once is drawn from none, and fails, since a second line could hide a bad one.
export function linesToDraw(svgs) {
  const count = new Map()

  for (const { name } of svgs) count.set(name, (count.get(name) ?? 0) + 1)
  const twice = [...count].filter(([name, n]) => isBackdrop(name) && n > 1)
  const lines = [...new Map(svgs.filter(({ name }) => !(isBackdrop(name) && count.get(name) > 1)).map(line => [line.name, line])).values()]

  return { lines, failed: twice.map(([name, n]) => ({ name, status: 'failed', why: `its line is printed ${n} times in the test log: a backdrop picture is drawn from one` })) }
}

// How the check ends when the test log holds no hologram at all: failed, never a run that had
// nothing to compare. Undefined when it holds some.
export function emptyLog(svgs) {
  return svgs.length === 0 ? { status: 'failed', why: 'the test log held no hologram SVGs' } : undefined
}

// A still whose rule changes nothing in the image it is added to fails, whatever its reference
// says: it would pass for the state it is meant to show. Undefined when the rule does change
// the image, and the still can be judged like any other.
export function idleStill({ name, of, rendered, base }) {
  return diffShare(rendered, base) === 0 ? { name, status: 'failed', why: `its rule changed nothing in the ${of} hologram` } : undefined
}

// The references on file and the approved names that no drawing was held against. Each fails:
// a hologram or a backdrop picture that is no longer drawn would otherwise drop out of the check unseen.
export function undrawn(images, references, approvedNames) {
  const judged = new Set(images.map(image => image.name))
  const kind = name => (isBackdrop(name) ? 'backdrop picture' : 'hologram')
  return [...new Set([...references, ...approvedNames])]
    .filter(name => !judged.has(name))
    .map(name => ({ name, status: 'failed', why: references.includes(name) ? `no ${kind(name)} was drawn for this reference` : `approved, but no ${kind(name)} was drawn under this name` }))
}

// The drawing with the rule as the last of its style block, where it outranks its equals.
// Undefined when the drawing has no style block to take it.
export function withRule(svg, rule) {
  const end = svg.indexOf('</style>')
  return end < 0 ? undefined : `${svg.slice(0, end)}${rule}\n${svg.slice(end)}`
}

// How many pixels differ by more than a rounding error, of how many; undefined when the sizes differ.
export function diffCount(aBytes, bBytes) {
  const a = PNG.sync.read(Buffer.from(aBytes))
  const b = PNG.sync.read(Buffer.from(bBytes))
  if (a.width !== b.width || a.height !== b.height) return undefined
  let off = 0
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 4; c++) {
      if (Math.abs(a.data[i + c] - b.data[i + c]) > CHANNEL_TOLERANCE) {
        off++
        break
      }
    }
  }
  return { off, of: a.width * a.height }
}

// The share of pixels that differ by more than a rounding error.
export function diffShare(aBytes, bBytes) {
  const count = diffCount(aBytes, bBytes)
  return count ? count.off / count.of : 1
}

// Why a render does not match its reference under the rule for its name, or undefined when it does: a picture of
// the backdrop by BACKDROP_PIXELS, every other picture by PIXEL_TOLERANCE.
export function mismatch(name, rendered, reference) {
  if (isBackdrop(name)) {
    const count = diffCount(rendered, reference)
    if (!count) return 'its size differs from the reference'
    return count.off > BACKDROP_PIXELS ? `${count.off} pixels differ from the reference, where a backdrop picture allows ${BACKDROP_PIXELS}` : undefined
  }
  const share = diffShare(rendered, reference)
  return share > PIXEL_TOLERANCE ? `${(share * 100).toFixed(2)}% of pixels differ from the reference` : undefined
}

// Whether --update writes a render as the reference: when there is none, or the render does not match it under its own
// rule. A reference the render already matches is left alone, so its approval still holds.
export const updates = ({ name, rendered, reference }) => !reference || mismatch(name, rendered, reference) !== undefined

// One image's standing. Only 'passed' is a pass: an image nobody approved proves nothing.
export function judgeImage({ name, rendered, reference, approvedHash }) {
  if (!reference) return { name, status: 'failed', why: 'no reference image' }
  const why = mismatch(name, rendered, reference)
  if (why) return { name, status: 'failed', why }
  if (!approvedHash) return { name, status: 'skipped', why: 'reference not approved yet' }
  if (approvedHash !== sha256(reference)) return { name, status: 'skipped', why: 'reference changed since it was approved' }
  return { name, status: 'passed', why: '' }
}
