// The backdrop's ideas, loaded into Node and checked by their source: mod/hooks/look/ with its types taken out, every
// drawing linted against what the engine refuses in a Backdrop (and what the scenes promise besides), and a window of
// the app drawn with a scene behind it, dark or light, for a picture a person looks at.
//
// Whether an idea stays soft behind the text is for a person's eye: no check in this repo measures it.
//
// Every window is in the stage's pixels, POINT of them to one of the app's CSS pixels; a scene's root with no viewBox of its own gets the window in CSS pixels, which are its units in the app.
//
// Memory: a picture's pixels live outside the JS heap and are given back only when collected, so a caller that draws
// many awaits `settle` after each, and the tool draws one idea per process, one process at a time.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import * as nodeModule from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { Resvg } from '@resvg/resvg-js'

export const FONT_DIR = '/usr/share/fonts/truetype/dejavu/'
export const FONT_FILES = ['DejaVuSansMono.ttf', 'DejaVuSansMono-Bold.ttf', 'DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'].map(name => FONT_DIR + name)
const FONTS = { loadSystemFonts: false, fontFiles: FONT_FILES, defaultFontFamily: 'DejaVu Sans', sansSerifFamily: 'DejaVu Sans', monospaceFamily: 'DejaVu Sans Mono' }

/** The engine's limit on an Svg's source. */
export const SOURCE_LIMIT = 131_072
/**
 * The size every drawing of an idea keeps under, in characters. It must stay over the largest drawing of any idea,
 * case, place, copies value and mode, both with the reset alone (the extra labels as they start) and with every extra
 * label ticked and its figures at their longest (part names cut to the frame, three windows, the reset word
 * `resets Wed 23:59`, room kept free told); and well under SOURCE_LIMIT, so that the engine never refuses a scene for
 * its length. Measured with both modes in one drawing, the largest has about 91,000 characters with the reset alone and
 * about 98,200 with every extra label. So the budget leaves about a tenth over the first and under a fiftieth over the
 * second, and the engine's limit is a third again above it. scripts/look.mjs prints the largest drawing beside the
 * budget.
 */
export const SCENE_BUDGET = 100_000

/** The stage's pixels to one of the app's CSS pixels: one CSS pixel is POINT of them. */
export const POINT = 1.25

const collect = () => (typeof globalThis.gc === 'function' ? globalThis.gc() : undefined)

/**
 * Collects, then lets the event loop turn once so the renderer's finalizers run: they free its native buffers only
 * after a collection, on a later turn, so a loop that never yields keeps every picture it ever made. Await it after
 * each picture.
 */
export async function settle() {
  collect()
  await new Promise(resolve => setImmediate(resolve))
}

/**
 * Loads mod/hooks/look/ as the mod ships it: each `.ts` file with its types taken out by Node itself (a scene keeps to
 * syntax that can simply be erased), imported from a scratch folder that is removed at once. Answers
 * `{ kit, place, index, scenes }` (`scenes`: each scene file by the key its `meta` names), or `{ skipped }` when this
 * Node has no `module.stripTypeScriptTypes`: the one reason it skips. A folder that is not there throws, whatever the
 * Node; a scene that does not load throws, naming the folder. `strip` stands in for Node's own, for the spec.
 */
export async function loadLook(lookDir, { strip = nodeModule.stripTypeScriptTypes } = {}) {
  const files = readdirSync(lookDir).filter(name => name.endsWith('.ts'))
  if (typeof strip !== 'function') return { skipped: `Node ${process.version} has no module.stripTypeScriptTypes (22.13 or later has it), so the scenes cannot be loaded` }
  const scratch = mkdtempSync(join(tmpdir(), 'skyggn-look-'))
  const warn = process.emitWarning

  try {
    // Node warns once that the stripping is experimental: said by this tool's own words instead.
    process.emitWarning = () => {}
    for (const file of files) {
      const js = strip(readFileSync(join(lookDir, file), 'utf8'))

      writeFileSync(join(scratch, file.replace(/\.ts$/, '.mjs')), js.replace(/from '(\.\/[^']+)'/g, "from '$1.mjs'"))
    }
    const kit = await import(pathToFileURL(join(scratch, 'kit.mjs')).href)
    const place = await import(pathToFileURL(join(scratch, 'place.mjs')).href)
    const index = await import(pathToFileURL(join(scratch, 'index.mjs')).href)
    const scenes = {}
    for (const file of files) {
      const module = await import(pathToFileURL(join(scratch, file.replace(/\.ts$/, '.mjs'))).href)

      if (module.meta?.key) scenes[module.meta.key] = module
    }

    return { kit, place, index, scenes }
  } catch (error) {
    throw new Error(`the scenes in ${lookDir} did not load in Node ${process.version}: ${String(error?.message ?? error)}`)
  } finally {
    process.emitWarning = warn
    rmSync(scratch, { recursive: true, force: true })
  }
}

/**
 * What 2.1.330's kit refuses in a Backdrop's Svg, each with the engine's own words, which a drawing holding
 * each one shows when mounted in a build's kit; 2.1.318's kit checks the length alone. Some are read wider
 * here than the engine reads them: a backslash anywhere, not only in a style or a tag.
 */
export const ENGINE_REFUSALS = [
  { words: 'holds <image>', test: s => /<\s*image\b/i.test(s) },
  { words: 'holds a data: URL', test: s => /data:/i.test(s) },
  { words: 'holds a url() that is not a local #fragment', test: s => /url\((?!\s*["']?#)/i.test(s) },
  { words: 'holds <foreignObject>', test: s => /<\s*foreignObject\b/i.test(s) },
  { words: 'holds a backslash where CSS could read it, in <style> or a tag', test: s => s.includes('\\') },
  { words: 'holds @font-face', test: s => /@font-face/i.test(s) },
  { words: 'holds a character reference other than &amp; &lt; &gt; &quot; &apos;', test: s => /&(?!amp;|lt;|gt;|quot;|apos;)/.test(s) },
]

// Every `overflow` a drawing holds: the attribute (any value), or the property
// `overflow`, `overflow-x` or `overflow-y` in a style attribute or a <style>. Words in a text that say overflow, and
// `text-overflow`, are not it. The app draws nothing outside a nested svg's own box whatever overflow says, while
// Chrome and resvg honor it, so a drawing that relies on it shows in a picture what the app never draws.
const OVERFLOW_ATTRIBUTE = /\s+overflow\s*=\s*(?:"[^"]*"|'[^']*')/gi
const OVERFLOW_PROPERTY = /(?<![\w-])overflow(?:-[xy])?\s*:\s*[^;"'}]*;?/gi
const STYLED = /(\sstyle\s*=\s*")([^"]*)(")|(\sstyle\s*=\s*')([^']*)(')|(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi
const stylesIn = svg => [...svg.matchAll(STYLED)].map(found => found[2] ?? found[5] ?? found[8])

/** How many times a drawing holds `overflow`, by the stage's rule. */
export const overflowsIn = svg => (String(svg).match(OVERFLOW_ATTRIBUTE) ?? []).length + stylesIn(String(svg)).reduce((sum, style) => sum + (style.match(OVERFLOW_PROPERTY) ?? []).length, 0)

/**
 * A drawing's faults, none for a clean one: first what the engine refuses (`ENGINE_REFUSALS` and the length), then the
 * stage's own rules, stricter than the engine (no overflow, nothing a stricter reader could drop: comments, ids
 * without a hyphen, rounded numbers, slow motion, nothing left unescaped).
 */
export function lintScene(svg, limit = SOURCE_LIMIT) {
  const s = String(svg)
  const faults = ENGINE_REFUSALS.filter(rule => rule.test(s)).map(rule => rule.words)
  const say = (isFault, text) => {
    if (isFault) faults.push(text)
  }

  say(s.length > SOURCE_LIMIT, `Svg source longer than ${SOURCE_LIMIT} characters: ${s.length}`)
  say(limit < SOURCE_LIMIT && s.length > limit, `too long: ${s.length} characters (${limit} at most)`)
  const spills = overflowsIn(s)

  say(spills > 0, `holds overflow ${spills} time${spills === 1 ? '' : 's'}: the app draws nothing outside a nested svg's own box, whatever overflow says`)
  say(!/^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(s.trim()), 'must start with <svg xmlns="http://www.w3.org/2000/svg" ...>')
  say(/<\s*(feImage|script|iframe|use\b[^>]*href="(?!#))/i.test(s), 'holds <feImage>, <script>, <iframe> or a <use> of another file')
  say(/base64/i.test(s), 'holds base64')
  say(/@import|image-set\(|src\(|cross-fade\(/i.test(s), 'holds @import, image-set(), src() or cross-fade()')
  say(/\bhref\s*=\s*"(?!#)/i.test(s), 'holds an href that is not a local #fragment')
  say(/attributeName\s*=\s*"(xlink:)?href"/i.test(s), 'holds SMIL on an href')
  say(/<!--|<!\[CDATA\[|<!DOCTYPE|<!ENTITY|<\?/i.test(s), 'holds a comment, CDATA, DOCTYPE, ENTITY or <?')
  say(/\/\*/.test(s), 'holds a CSS comment')
  say(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s), 'holds a control character')
  for (const id of s.matchAll(/\bid="([^"]*)"/g)) say(!id[1].includes('-'), `id "${id[1]}" has no hyphen (the app can drop such an id without a word)`)
  say(/<style[^>]*>[^<]*<(?!\/style>)/i.test(s), 'holds an element inside <style>')
  say(/\s[a-zA-Z-]+=""/.test(s), 'holds an attribute with an empty value')
  say(/NaN|undefined|Infinity/.test(s), 'holds NaN, undefined or Infinity')
  say(/<(?![a-zA-Z/])/.test(s), 'holds a < that starts no tag (words must be escaped)')
  say(/="[^"]*\d\.\d{4,}[^"]*"/.test(s.replace(/ d="[^"]*"/g, '')), 'holds a number with four or more decimals outside a path')
  const fast = [...s.matchAll(/(?:animation|dur)[^;"}]*?(\d*\.?\d+)(ms|s)\b/g)].filter(found => (found[2] === 'ms' ? Number(found[1]) / 1000 : Number(found[1])) < 2)

  say(fast.length > 0, 'animates faster than 2 s a cycle (a scene that flashes is held still)')

  return faults
}

// What no file of mod/hooks/look may say, in code, a string or a comment: where a scene came from and who looked at it,
// as words a person reading the mod later cannot place (a whole word, or its plural: `house` inside a longer word is
// not it), a round named by its number in figures or in words, and the name of a build stage (in either case) or track.
const UNSAID = [
  ['brainstorm', /brainstorm/i],
  ['round and a number', /\bround[ -]?(\d|one|two|three|four|five|six|seven|eight|nine|ten)\b/i],
  ['judge', /\bjudg/i],
  ['probe', /\bprobe/i],
  ['studio', /\bstudio/i],
  ['house', /\bhouses?\b/i],
  ['ruler', /\bruler\b/i],
  ['this user', /\bthis user\b/i],
  ["the user's", /\bthe user's/i],
  ['reviewer', /\breviewer/i],
  ['a stage name', /\bG\d{1,3}\b/i],
  ['a track name', /\btrack [A-D]\b/i],
]
// What keeps a scene from being pure: a clock, chance, the engine's object, the network, the console, a process.
const IMPURE = [
  ['a clock', /\bDate\b|\bperformance\.|\bsetTimeout\b|\bsetInterval\b/],
  ['chance', /Math\.random/],
  ['the engine', /\$\.|['"]claude-code['"]/],
  ['the network', /\bfetch\(/],
  ['the console', /\bconsole\./],
  ['a process', /\bprocess\./],
  ['a dynamic import or require', /\bimport\s*\(|\brequire\s*\(/],
]

/**
 * What keeps one file of mod/hooks/look from being pure, or says what it must not: each fault in words, none when clean.
 * Every module it names (an import, an export from, a bare import) must be a file beside it: `./name`, in single quotes.
 */
export function impurities(source) {
  const faults = []

  for (const [what, pattern] of IMPURE) if (pattern.test(source)) faults.push(`uses ${what}`)
  for (const [what, pattern] of UNSAID) if (pattern.test(source)) faults.push(`says ${what}`)
  for (const found of importsOf(source)) {
    if (!/^'\.\/[a-z]+'$/.test(found)) faults.push(`imports ${found}, from outside hooks/look or not as './name'`)
  }

  return faults
}

/**
 * Every module a source names, with its quotes, in the order they stand: each `from` followed by a quoted name (an
 * import, a type import, an export from, over one line or several), and each `import` followed straight by one (a bare
 * import), wherever it stands: at a line's start, after a semicolon, or in a comment. A `from` or `import` inside a
 * word, or closing a string (`'from'`, `'came from' + 'x'`), is not one.
 */
export function importsOf(source) {
  const named = /(?<![\w$.'"`])(?:from|import)\s*(['"][^'"\s][^'"\n]*['"])/g

  return [...String(source).matchAll(named)].map(found => found[1])
}

// The order the files of mod/hooks/look stand in: the kit under the shared places under the ideas under the index. The
// kit imports nothing; the shared places and every idea import only the kit; the index takes any of them.
const LAYER = { kit: [], place: ["'./kit'"], index: undefined }

/**
 * What breaks that order in one file of mod/hooks/look, named by its file name (`kit.ts`, `place.ts`, `index.ts`, or an
 * idea's): each module it names that its layer may not take, in words; none when it keeps to its layer.
 */
export function layerFaults(file, source) {
  const name = String(file).replace(/\.ts$/, '')
  const allowed = name in LAYER ? LAYER[name] : ["'./kit'"]

  if (allowed === undefined) return []

  return importsOf(source)
    .filter(found => !allowed.includes(found.replace(/"/g, "'")))
    .map(found => `${file} imports ${found}, which its layer may not take (${allowed.length ? `only ${allowed.join(', ')}` : 'nothing'})`)
}

/**
 * The levels every idea is drawn at besides the kit's own cases: low, mid and high, each figure not told, a window of
 * another kind, numbers that are not numbers, and a reset word with every character that must be escaped. Each week
 * carries the reset as a fixed word, as the mod hands it in.
 */
export function levelsOf() {
  const week = (used, resetsWord = 'resets Thu') => ({ kind: 'seven_day', used, resetsWord })
  const base = { parts: [], buffer: 3.3, agents: [], workflows: 0, history: [] }

  return {
    low: { ...base, context: 15, windows: [week(10)] },
    mid: { ...base, context: 50, windows: [week(50)] },
    high: { ...base, context: 85, windows: [{ kind: 'five_hour', used: 64, resetsWord: 'resets 14:30' }, week(90, 'resets Wed 23:59')] },
    noweek: { ...base, context: 50, windows: [] },
    nocontext: { ...base, windows: [week(50)] },
    untold: { ...base, windows: [] },
    five: { ...base, context: 50, windows: [{ kind: 'five_hour', used: 40, resetsWord: 'resets 14:30' }] },
    spend: { ...base, context: 50, windows: [{ kind: 'spend_limit', used: 112 }, { kind: 'some_new_kind', used: 30 }] },
    nonnumber: { ...base, context: Number.NaN, windows: [{ kind: 'seven_day', used: Number.POSITIVE_INFINITY, resetsWord: 'resets Thu' }] },
    noword: { ...base, context: 50, windows: [{ kind: 'seven_day', used: 50 }] },
    escaped: { ...base, context: 50, windows: [week(50, 'resets <Thu> & "Fri" \'x\'')] },
  }
}

/**
 * Every case an idea is drawn in: the kit's own cases (each week given a reset word) and `levelsOf`. Answers a map of
 * name to data; a kit case keeps its name, a level's name says what it is.
 */
export function casesOf(kit) {
  const worded = data => ({ ...data, windows: data.windows.map(found => (found.kind === 'seven_day' ? { ...found, resetsWord: 'resets Thu' } : found)) })

  return { ...Object.fromEntries(Object.entries(kit.CASES).map(([name, data]) => [name, worded(data)])), ...levelsOf() }
}

/**
 * Every drawing of the matrix, one at a time: each idea, case, place and copies value, as the mod hands it over (both
 * modes in one drawing, `mode` 'both') and each mode alone (`dark`, `light`). Yields `{ idea, name, place, copies,
 * mode, svg }`.
 */
export function* drawingsOf(look, cases = casesOf(look.kit)) {
  const { index, place: places } = look

  for (const idea of index.IDEAS) {
    for (const [name, data] of Object.entries(cases)) {
      for (const place of places.PLACES) {
        for (const copies of index.COPIES) {
          const picks = { place, copies }

          yield { idea, name, place, copies, mode: 'both', svg: index.drawIdea(idea, data, picks) }
          for (const mode of ['dark', 'light']) yield { idea, name, place, copies, mode, svg: index.drawIdeaMode(idea, data, picks, mode) }
        }
      }
    }
  }
}

/**
 * The windows of the stand-in app, in the stage's pixels (POINT to a CSS pixel). `sidebar` is the sidebar's width when
 * there is one (0: shut); `docks` says whether it pushes the column (docked) or is laid over the window. `pane` is an
 * open pane's width (0: shut). `user` is the reference window, 2234 by 1106 CSS pixels: the ideas are laid out for it,
 * the backdrop's pictures are rendered in it, and the rest are the other shapes a window takes.
 */
export const WINDOWS = {
  user: { w: 2792, h: 1382, sidebar: 0, docks: false, pane: 0 },
  sidebar: { w: 2792, h: 1382, sidebar: 421, docks: true, pane: 0 },
  pane: { w: 2792, h: 1382, sidebar: 0, docks: false, pane: 648 },
  both: { w: 2792, h: 1382, sidebar: 421, docks: true, pane: 648 },
  small: { w: 1440, h: 900, sidebar: 0, docks: false, pane: 0 },
  narrow: { w: 1268, h: 1553, sidebar: 0, docks: false, pane: 0 },
  wide: { w: 3050, h: 1553, sidebar: 421, docks: false, pane: 523 },
  'mid-sidebar': { w: 2000, h: 1300, sidebar: 421, docks: true, pane: 0 },
  'mid-pane': { w: 2000, h: 1300, sidebar: 0, docks: false, pane: 648 },
  'mid-both': { w: 2000, h: 1300, sidebar: 421, docks: true, pane: 648 },
  short: { w: 2792, h: 1153, sidebar: 0, docks: false, pane: 0 },
  'app-pane': { w: 2500, h: 1415, sidebar: 0, docks: false, pane: 600 },
  'app-pane-2400': { w: 3000, h: 1379, sidebar: 0, docks: false, pane: 672 },
}

/** The stand-in app in each mode: its page, its text, its sidebar, its frosted pane, its prompt box. */
export const APP = {
  dark: { page: '#000000', text: '#e8e6e3', dim: '#cfcfcf', side: '#262624', pane: '#04070d', box: '#0a0d12', edge: '#3a4350' },
  light: { page: '#ffffff', text: '#1b1d1c', dim: '#5c605e', side: '#e9eae7', pane: '#f4f4f2', box: '#ffffff', edge: '#c9cdca' },
}

/** The prompt box's width in the stage's pixels, as the app draws it in the `user` window. */
export const PROMPT_BOX = 962

/**
 * Where the prompt box lies in a window: its middle is the window's middle plus half a docked sidebar less half an open
 * pane. In a window with less room than the box, the app narrows it: here to the room less 32 a side (a guess).
 */
export function boxIn(L, column = PROMPT_BOX) {
  const pushed = L.docks ? L.sidebar : 0
  const width = Math.min(column, L.w - pushed - L.pane - 64)
  const middle = L.w / 2 + pushed / 2 - L.pane / 2

  return [middle - width / 2, middle + width / 2]
}

/**
 * The scene's root given the window's box (`w` by `h` stage pixels). A root with no viewBox of its own gets the window
 * in CSS pixels as its viewBox, so what it draws in its own units stands where it stands in the app.
 */
export function rootIn(scene, w, h) {
  const source = String(scene).trim()
  const head = /^<svg\b([^>]*)>/.exec(source)

  if (!head) throw new Error('a scene starts with <svg ...>')
  const attributes = head[1].replace(/\s(width|height|x|y)="[^"]*"/g, '')
  const box = /\sviewBox=/.test(attributes) ? '' : ` viewBox="0 0 ${Math.round((w / POINT) * 10) / 10} ${Math.round((h / POINT) * 10) / 10}"`

  return `<svg${attributes} x="0" y="0" width="${w}" height="${h}"${box}>${source.slice(head[0].length)}`
}

// A rule a scene writes to leave a thing out of some windows: `@media (<condition>)[ and (<condition>)...]` around
// `.a{display:none}` or `.a,.b{display:none}`, each condition a min-width, max-width, min-height or max-height in px.
// Any other @media rule (the color scheme, reduced motion) is not one, and is left to the renderer, which reads none.
const SIZE_RULE = /@media\s*((?:\(\s*(?:min|max)-(?:width|height)\s*:\s*[\d.]+px\s*\)\s*(?:and\s*)?)+)\{\s*((?:\.[\w-]+\s*,?\s*)+)\{\s*display\s*:\s*none\s*;?\s*\}\s*\}/g
const CONDITION = /\(\s*(min|max)-(width|height)\s*:\s*([\d.]+)px\s*\)/g

/**
 * The scene's own size rules, as the app applies them, for a window `L` in the stage's pixels (its CSS size is
 * `L.w / POINT` by `L.h / POINT`): the renderer reads no `@media`, so for each rule whose every condition the window
 * meets, a plain rule hiding those classes is answered. Empty when none applies.
 */
export const hiddenIn = (scene, L) =>
  [...String(scene).matchAll(SIZE_RULE)]
    .filter(([, conditions]) =>
      [...conditions.matchAll(CONDITION)].every(([, bound, side, value]) => {
        const size = (side === 'width' ? L.w : L.h) / POINT

        return bound === 'min' ? size >= Number(value) : size <= Number(value)
      }),
    )
    .map(([, , selectors]) => `${selectors.replace(/\s+/g, '').replace(/,$/, '')}{display:none}`)
    .join('')
const rulesFor = (scene, L) => (hiddenIn(scene, L) ? `<style>${hiddenIn(scene, L)}</style>` : '')

/** The scene alone in one window on the mode's page, its own size rules applied, rendered at half size: `{ pixels, width, height }`. */
export function renderWindow(scene, L, mode = 'dark') {
  const page = APP[mode].page
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${L.w}" height="${L.h}" viewBox="0 0 ${L.w} ${L.h}"><rect width="${L.w}" height="${L.h}" fill="${page}"/>${rulesFor(scene, L)}${rootIn(scene, L.w, L.h)}</svg>`
  const shot = new Resvg(svg, { background: page, font: FONTS, fitTo: { mode: 'width', value: Math.round(L.w / 2) } }).render()

  return { pixels: shot.pixels, width: shot.width, height: shot.height, png: () => shot.asPng() }
}

// The stand-in words, wrapped inside the prompt box as the app wraps its text (20 of the app's points in on the left,
// 15 on the right), at DejaVu Sans's advance widths in its own 2048 to the em; anything else as wide as a capital.
const WORDS = [
  'The scene stands behind the conversation, and the conversation stays',
  'readable: what lies under these lines is ground and nothing else.',
  '',
  'What the window shows',
  '  - The sidebar hides the backdrop. It is close to opaque.',
  '  - The conversation column has no panel. Text sits on the scene.',
  '  - The right pane dims the scene.',
  '  - The clear places are the margins beside the text.',
  '',
]
const ADVANCE = { ' ': 651, '!': 821, "'": 563, '(': 799, ')': 799, ',': 651, '-': 739, '.': 651, '/': 690, ':': 690, a: 1255, b: 1300, c: 1126, d: 1300, e: 1260, f: 721, g: 1300, h: 1298, i: 569, j: 569, k: 1186, l: 569, m: 1995, n: 1298, o: 1253, p: 1300, q: 1300, r: 842, s: 1067, t: 803, u: 1298, v: 1212, w: 1675, x: 1212, y: 1212, z: 1075, I: 604, T: 1251, W: 2025 }
const widthOf = (line, size) => ([...line].reduce((sum, ch) => sum + (ADVANCE[ch] ?? (/[0-9]/.test(ch) ? 1303 : 1450)), 0) / 2048) * size * 1.05
const escapeText = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;')

/** The stand-in lines wrapped to a width: paragraphs joined, then wrapped; a list item's later lines hang under its words. */
export function wrapped(width, size) {
  const blocks = []
  const isOwn = line => line === '' || /^\s/.test(line) || /^What /.test(line)

  for (const line of WORDS) {
    const last = blocks[blocks.length - 1]

    if (!isOwn(line) && last !== undefined && !isOwn(last)) blocks[blocks.length - 1] = `${last} ${line}`
    else blocks.push(line)
  }
  const lines = []

  for (const block of blocks) {
    const indent = /^\s*(- )?/.exec(block)[0]
    const hang = ' '.repeat(indent.length)
    let now = ''

    for (const word of block.slice(indent.length).split(/\s+/).filter(Boolean)) {
      const next = now === '' ? indent + word : `${now} ${word}`

      if (now !== '' && widthOf(next, size) > width) {
        lines.push(now)
        now = hang + word
      } else now = next
    }
    lines.push(now.replace(/\s+$/, ''))
  }

  return lines
}

/** The stand-in app over a scene in one window, as one SVG the window's size: the words inside the box, the panels and the prompt box. */
export function appOver(scene, L, box = boxIn(L), mode = 'dark', scale = POINT) {
  const app = APP[mode]
  const [x0, x1] = box
  const size = Math.round(13 * scale * 10) / 10
  const lead = Math.round(size * 1.55)
  const lines = wrapped(x1 - x0 - 35 * scale, size)
  let words = ''

  for (let i = 0, y = 2 * lead; y < L.h - 170; i++, y += lead) {
    const line = lines[i % lines.length]

    if (line) words += `<text x="${Math.round(x0 + 20 * scale)}" y="${y}" font-family="DejaVu Sans" font-size="${size}" fill="${app.text}" xml:space="preserve"${/^What /.test(line) ? ' font-weight="bold"' : ''}>${escapeText(line)}</text>`
  }
  const pane = L.pane ? `<rect x="${L.w - L.pane}" y="0" width="${L.pane}" height="${L.h}" fill="${app.pane}" fill-opacity="0.74"/><text x="${L.w - L.pane + 16}" y="46" font-family="DejaVu Sans" font-size="${size}" fill="${app.dim}">Background tasks</text>` : ''
  const side = !L.sidebar
    ? ''
    : `<rect x="0" y="0" width="${L.sidebar}" height="${L.h}" fill="${app.side}" fill-opacity="0.985"/>` +
      ['+ New', 'Search', 'Artifacts', 'Plugins', 'More'].map((text, i) => `<text x="28" y="${60 + i * lead}" font-family="DejaVu Sans" font-size="${size}" fill="${app.dim}">${text}</text>`).join('')
  const prompt =
    `<rect x="${x0}" y="${L.h - 160}" width="${x1 - x0}" height="52" rx="8" fill="${app.box}" fill-opacity="0.7" stroke="${app.edge}" stroke-width="1.5"/>` +
    `<rect x="${x0}" y="${L.h - 96}" width="${x1 - x0}" height="72" rx="12" fill="${app.box}" fill-opacity="0.9" stroke="${app.edge}" stroke-width="1.5"/>` +
    `<text x="${Math.round(x0 + 20 * scale)}" y="${L.h - 52}" font-family="DejaVu Sans" font-size="${size}" fill="#8a8a8a">Type / for commands</text>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${L.w}" height="${L.h}" viewBox="0 0 ${L.w} ${L.h}"><rect width="${L.w}" height="${L.h}" fill="${app.page}"/>${rulesFor(scene, L)}${rootIn(scene, L.w, L.h)}${pane}${side}${words}${prompt}</svg>`
}

/** An SVG rendered to a PNG at a width, with the fonts the reference images use; the picture is collected after. */
export function renderPng(svg, width, background = '#000000') {
  const png = new Resvg(svg, { background, font: FONTS, fitTo: { mode: 'width', value: Math.round(width) } }).render().asPng()

  collect()

  return png
}

/**
 * PNG files laid out as one labeled sheet. A cell is `{ label, file }`; a cell `{ heading }` starts a row with a
 * heading across the sheet. Each picture is fitted to 1000 by 495 (the shape of the 2234 by 1106 window, `user`).
 */
export function sheetPng(title, columns, cells) {
  const [TW, TH, GAP, PAD, HEAD, CAP] = [1000, 495, 16, 24, 34, 26]
  let y = PAD + 44
  let column = 0
  let body = `<text x="${PAD}" y="${PAD + 22}" font-family="DejaVu Sans" font-size="24" font-weight="bold" fill="#e8e6e3">${escapeText(title)}</text>`

  for (const cell of cells) {
    if (cell.heading !== undefined) {
      if (column) {
        y += TH + CAP + GAP
        column = 0
      }
      body += `<text x="${PAD}" y="${y + 22}" font-family="DejaVu Sans" font-size="19" font-weight="bold" fill="#9fe9f5">${escapeText(cell.heading)}</text>`
      y += HEAD
      continue
    }
    const x = PAD + column * (TW + GAP)

    body +=
      `<image x="${x}" y="${y}" width="${TW}" height="${TH}" href="data:image/png;base64,${readFileSync(cell.file).toString('base64')}"/>` +
      `<rect x="${x}" y="${y}" width="${TW}" height="${TH}" fill="none" stroke="#2b3a45" stroke-width="1"/>` +
      `<text x="${x + 4}" y="${y + TH + 18}" font-family="DejaVu Sans" font-size="15" fill="#b8c4cc">${escapeText(cell.label)}</text>`
    if (++column === columns) {
      column = 0
      y += TH + CAP + GAP
    }
  }
  if (column) y += TH + CAP + GAP
  const W = PAD * 2 + columns * TW + (columns - 1) * GAP

  return renderPng(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${y + PAD}" viewBox="0 0 ${W} ${y + PAD}"><rect width="${W}" height="${y + PAD}" fill="#14171a"/>${body}</svg>`, W, '#14171a')
}
