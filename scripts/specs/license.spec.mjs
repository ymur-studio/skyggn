// The license, file by file:
// - LICENSE: its sha256 is the digest written below, that of the Apache-2.0 text (LICENSE-2.0.txt, with its
//   leading blank line); NOTICE starts with skyggn and its copyright line.
// - .claude-plugin/plugin.json: Apache-2.0, the public author, and the repository as its homepage and repository.
// - package.json: the name skyggn, Apache-2.0, private, the repository, and the Node floor.
// - package-lock.json: its root's name and Apache-2.0, and package.json's engines and devDependencies. A lock
//   names no author and no repository, so none is asked of it.
// - Every manifest (any plugin.json or package.json, nested ones and the fixture's too, and the lock's root): no
//   license but Apache-2.0 under `license` or the key's British spelling, no `licenses` list in either spelling, and
//   no person but the public author under `author`, `contributors` or `maintainers`.
// - Every text file: no other license named by one of the ids or grant words in OTHER_LICENSES below, in any case, its
//   entities decoded, but where LICENSE_ALLOWED says why. The list is what this spec reads: a license named another way
//   passes it, and so does an id with a character put inside it (a zero-width one) or a letter in another form (a
//   full-width one). A text file is UTF-8, or UTF-16 or UTF-32 with its byte-order mark; a file holding a zero byte
//   without such a mark is not read.
// - README.md: its last section, License, links LICENSE and NOTICE and names Apache-2.0, outside an HTML comment or
//   block, a fenced or indented code block and inline code (readmeProse says how each is told).
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')

// The sha256 of the Apache-2.0 text, LICENSE-2.0.txt with its leading blank line: what LICENSE's bytes are held to.
export const LICENSE_SHA256 = 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30'
const SPDX = 'Apache-2.0'
const REPO = 'https://github.com/ymur-studio/skyggn'
const AUTHOR = { name: 'ymur-dev', url: 'https://github.com/ymur-dev' }
const NODE = '>=22.18'
// Every other license this spec reads, by its id or the words of its grant, in any case, its edges any letter or digit
// (so `_` emphasis is an edge). Every entity is decoded first, as a browser shows it (decoded below), so a space or a
// letter written as an entity is read as one. The words of a name or grant are apart by spaces, a line break, the marks
// Markdown and comments put between words (`* _ / # >`, and `;` at a line's start), any hyphen or dash (H below), an
// inline HTML tag or comment, any format character (Unicode's Cf: a soft hyphen, a zero-width or a direction mark), or
// a string's end joined to the next string's start (by `+`, or by nothing as Python's adjacent strings). Each is
// spelled from parts, so this file does not name one as a word: a plant here builds its words from `part`. An id is
// read in its SPDX form, spaced, and with its long name or a `v` before its version. The tool's name with three
// letters is read only with a clause count (before or after it, in digits or words, zero to four), as a license's id
// (a zero before it), with license after it, or with style or one of new, simplified, modified, revised, original
// beside it when license follows or its sentence ends there (END below): before another word (a sed, a style of
// options) it names a tool. A name that is also a program's or a protocol's is read only with license (licenses,
// licensed) after it, not licensing. The id that is also a word for a shape is read in its own case, or in any case
// with a hyphen, a version or one of its licenses' names after it; the id that is also a word for a band is read
// before a version only with its capital letter.
const part = (...a) => a.join('')
// A license's noun in its British spelling (a `c` for the `s` after `licen`, in any case), for the plants and
// keys that hold this spec to both spellings.
const uk = s => s.replace(/(icen)s(es?)(?![a-z])/gi, (_, a, b) => `${a}${a === 'ICEN' ? 'C' : 'c'}${b}`)
const OTHER = part('M', 'IT')
const L = 'licen[cs](?:e[ds]?|ing)'
const LN = 'licen[cs]e[ds]?'
const LU = 'licen[cs]e'
// A word in any case, spelled as a class of each letter, for a pattern read in its own case.
const ci = w => [...w].map(c => (/[a-z]/i.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c)).join('')
// Every hyphen and dash: Unicode's dash punctuation (Pd, which holds ASCII's), and U+2212 minus.
const H = String.raw`[\p{Pd}\u2212]`
const S = String.raw`(?:[\s*_/#>\p{Cf}]|${H}|(?<=(?:^|\n)[ \t]*;*);|<!--(?:(?!-->)[^\n])*-->|<\/?[A-Za-z][\w\-]*(?:\s[^<>\n]*)?\/?>|['"` + '`' + String.raw`]\s*\+?\s*['"` + '`' + String.raw`])+`
// A run of hyphens, dashes, spaces (one line break at most among them) and format characters: what joins a count and
// Clause, CC and BY, and Artistic and its version.
const HSC = String.raw`(?:${H}|[^\S\n]|\p{Cf})`
const HS = String.raw`(?:${HSC}+(?:\n${HSC}*)?|\n${HSC}*)`
const W = (...words) => words.join(S)
const ID = id => `(?<![A-Za-z0-9])${id}(?![A-Za-z0-9])`
const BSD = part('B', 'SD')
const COUNT = `(?:\\d|zero|one|two|three|four)`
// Where a sentence ends after a name, by the kind of file (KIND below): Markdown ('md'), code with block comments
// ('block') or any other ('plain'). Markdown's marks and a note in parentheses skipped, then a mark that ends a sentence
// or closes a part of one (. ; : ! ?, a closing parenthesis or bracket, a table's |, a tag's <, a block comment's */, an
// HTML comment's -->), a closing quote not followed by a word, an em dash, any dash with a space on each side, the
// text's end, a Markdown heading's closing #s, or a line's end whose next line does not carry the sentence on. A next
// line carries it on when it holds a word after the same comment mark as this line's (after none in prose) and starts
// no numbered list item (a bullet's mark is no word, so a bullet line never carries it). In Markdown, # starts a
// heading, whose line's end ends it, and * a list item, so neither is a comment's mark there, and a backtick opens
// inline code, not a quote. * is a comment's mark only in code with block comments; in any other file a line that
// starts with it is a list item, as in Markdown. A < that opens a tag for inline code (code, kbd, samp, tt, var) ends
// nothing, as a backtick in Markdown ends nothing.
const END = kind => {
  const md = kind === 'md'
  const marks = md ? String.raw`\/\/+|;+|--|>` : kind === 'block' ? String.raw`\/\/+|#+|;+|--|\*|>` : String.raw`\/\/+|#+|;+|--|>`
  const skip = '[*_`~]*'
  const quote = md ? `['"\\p{Pf}]` : `['"\`\\p{Pf}]`
  const item = String.raw`\d{1,9}[.)](?:[ \t\r\n]|$)`
  const heading = md ? String.raw`(?<=(?:^|\n) {0,3}#{1,6}[ \t][^\n]*)\r?\n|` : ''
  const closed = md ? String.raw`|(?<=(?:^|\n) {0,3}#{1,6}[ \t][^\n]*)[ \t]+#+[ \t]*(?:\r?\n|$)` : ''
  return String.raw`(?<=(?:^|\n)[ \t]*(?<mark>${marks})?[^\n]*?)(?=${skip}(?:[ \t]*\([^()\n]*\))?${skip}(?:${quote}(?![ \t]*[\p{L}\p{N}])|[ \t]*(?:[.;:!?|\p{Pe}\u2014\u2015\u2e3a\u2e3b]|\*\/|-->|<(?!(?:code|kbd|samp|tt|var)[\s>])|$|${heading}\r?\n(?![ \t]*\k<mark>[ \t]*(?!${item})${skip}[A-Za-z0-9]))|[ \t]+${H}+(?:[ \t]|$|\r?\n)${closed}))`
}
// The list, each id or name its own pattern, in the order they are tried at one place: run one by one, which is far
// quicker than one pattern of them all, and gives the same hits (othersIn). A pattern read in its own case says so.
// One list for each kind of file, as their sentences end apart (END).
const own = src => ({ src, flags: 'gu' })
const listOf = kind => {
  // license after, or the sentence's end: what makes a tool's name a license's
  const AS_LICENSE = `(?:${S}${L}|${END(kind)})`
  return [
  ID(OTHER), ID(part('I', 'SC')), ID(`0${BSD}`), ID(`${BSD}(?:(?:${HS})?${COUNT}(?:${HS})?${part('Cla', 'use')}|${S}${L}|${S}style${AS_LICENSE})`),
  ID(`${COUNT}(?:${HS})?${part('cla', 'use')}${S}${BSD}`), ID(`(?:new|simplified|modified|revised|original)${S}${BSD}${AS_LICENSE}`),
  ID(`[LA]?${part('G', 'PL')}(?:v?\\d)?`), ID(`${part('M', 'PL')}(?:v?\\d)?`), ID(`${part('E', 'PL')}(?:v?\\d)?`),
  ID(part('Un', LU)), ID(part('C', 'C0')), ID(`${part('C', 'C')}${HS}BY`), ID(part('WTF', 'PL')),
  ID(`${part('Apa', 'che')}(?:${S}Software)?(?:${S}${L})?,?(?:${S}Version)?${S}v?1\\.[01](?!\\.\\d)`), ID(`${part('Art', 'istic')}(?:${HS}v?\\d|${S}${L})`), ID(`${part('B', 'SL')}${S}v?1\\.[01]`),
  ID(`${part('EU', 'PL')}(?:${H}?v?\\d(?:\\.\\d)?)?`), ID(`${part('SS', 'PL')}(?:${H}?v?\\d(?:\\.\\d)?)?`), ID(`${part('BU', 'SL')}(?:${H}?v?\\d(?:\\.\\d)?)?`), ID(`${part('CD', 'DL')}(?:${H}?v?\\d(?:\\.\\d)?)?`),
  ID(`${part('OF', 'L')}${S}v?1\\.[01]`), ID(W('SIL', part('OF', 'L'))), own(ID(`E${ci(part('las', 'tic'))}${S}v?2\\.0`)), ID(part('EL', 'v2')),
  ID(W(`(?:${part('Exp', 'at')}|${part('zl', 'ib')}|X11|${part('Elas', 'tic')}|${part('Free', 'BSD')})`, LN)),
  own(ID(W(`${part('Poly', 'Form')}[\\w ]*`, `${ci('licen')}[cCsS]${ci('e')}[dDsS]?`))), own(ID(part('Poly', 'Form'))),
  ID(`${part('Poly', 'form')}${S}(?:Small|Noncommercial|Shield|Perimeter|Strict|Internal|Free${S}Trial|\\d)`),
  ID(W(part('Com', 'mons'), part('Cla', 'use'))), ID(W('(?:Business|Server' + S + 'Side)', '(?:Public|Source)', L)), ID(W('Open', 'Font', L)),
  ID(W('(?:GNU' + S + ')?(?:(?:Lesser|Library|Affero)' + S + ')?General', 'Public', L)), ID(W('(?:Mozilla|Eclipse)', 'Public', L)),
  ID(W('European', 'Union', 'Public', L)), ID(W('Common', 'Development', 'and', 'Distribution', L)),
  ID(W('Creative', 'Commons')), ID(W('Boost', 'Software', L)), ID(W('public', 'domain')),
  ID(`SPDX${H}${LU}${H}Identifier`), ID(W('Permission', 'is', 'hereby', 'granted')), ID(W('Redistribution', 'and', 'use')),
  ].map(p => (typeof p === 'string' ? new RegExp(p, 'giu') : new RegExp(p.src, p.flags)))
}
export const OTHER_LICENSES = listOf('block')
export const OTHER_LICENSES_MD = listOf('md')
export const OTHER_LICENSES_PLAIN = listOf('plain')
const MARKDOWN = /\.(?:md|markdown|mdx)$/i
// Code whose comments may be block comments, each line of one starting with *.
const BLOCK_COMMENTS = /\.(?:[cm]?[jt]sx?|go|css|scss|less|java|kt|swift|rs|c|h|cc|cpp|hpp|jsonc)$/i
const listFor = f => (MARKDOWN.test(f) ? OTHER_LICENSES_MD : BLOCK_COMMENTS.test(f) ? OTHER_LICENSES : OTHER_LICENSES_PLAIN)
// Every hit of the list in a text, as one pattern of them all joined by `|` would find them: at each place the first
// pattern of the list that matches there, then on from its end. Each pattern's next match is kept until the search
// passes it.
export function othersIn(text, list = OTHER_LICENSES) {
  const next = list.map(() => undefined)
  const out = []
  for (let at = 0; ;) {
    let best = null
    list.forEach((re, k) => {
      if (next[k] === undefined || (next[k] !== null && next[k].index < at)) { re.lastIndex = at; next[k] = re.exec(text) }
      if (next[k] !== null && (best === null || next[k].index < best.index)) best = next[k]
    })
    if (best === null) return out
    out.push(best)
    at = best.index + best[0].length
  }
}
// A text with every entity decoded as a browser decodes it: each numeric one (`&#...;` or `&#x...;`, the `;` optional;
// 0x80 to 0x9F as Windows-1252, 0 and what is no code point as U+FFFD), and each named one that stands for a space, a
// format character, a hyphen or dash, or ASCII punctuation, with its `;` or with none before a character that is no
// letter or digit; a run of letters and digits after `&` that is none of them is read, as a browser reads it, as the
// longest of LEGACY's that starts it, the rest left as text, but for one of HTML5's full names with its `;` (FULL),
// which a browser reads whole and is left as text here (a named one for a letter stands for none of A to Z, which
// the ids are spelled in). A line break decoded is a space, so no line moves. `from[i]` is the place in the text of
// the decoded text's i-th unit, and `from[length]` the text's length; `from` is null when nothing was decoded.
const ENTITIES = { AMP: '&', ApplyFunction: '\u2061', DiacriticalGrave: '`', GT: '>', Hat: '^', InvisibleComma: '\u2063', InvisibleTimes: '\u2062', LT: '<', MediumSpace: '\u205f', NegativeMediumSpace: '\u200b', NegativeThickSpace: '\u200b', NegativeThinSpace: '\u200b', NegativeVeryThinSpace: '\u200b', NewLine: '\n', NoBreak: '\u2060', NonBreakingSpace: '\u00a0', QUOT: '"', Tab: '\t', ThickSpace: '\u205f\u200a', ThinSpace: '\u2009', UnderBar: '_', VerticalLine: '|', VeryThinSpace: '\u200a', ZeroWidthSpace: '\u200b', af: '\u2061', amp: '&', apos: "'", ast: '*', bsol: '\\', colon: ':', comma: ',', commat: '@', dash: '\u2010', dollar: '$', emsp: '\u2003', emsp13: '\u2004', emsp14: '\u2005', ensp: '\u2002', equals: '=', excl: '!', grave: '`', gt: '>', hairsp: '\u200a', horbar: '\u2015', hyphen: '\u2010', ic: '\u2063', it: '\u2062', lbrace: '{', lbrack: '[', lcub: '{', lowbar: '_', lpar: '(', lrm: '\u200e', lsqb: '[', lt: '<', mdash: '\u2014', midast: '*', minus: '\u2212', nbsp: '\u00a0', ndash: '\u2013', num: '#', numsp: '\u2007', percnt: '%', period: '.', plus: '+', puncsp: '\u2008', quest: '?', quot: '"', rbrace: '}', rbrack: ']', rcub: '}', rlm: '\u200f', rpar: ')', rsqb: ']', semi: ';', shy: '\u00ad', sol: '/', thinsp: '\u2009', verbar: '|', vert: '|', zwj: '\u200d', zwnj: '\u200c' }
// the names a browser decodes with no `;` before a letter or digit too, the longest first
const LEGACY = ['nbsp', 'QUOT', 'quot', 'AMP', 'amp', 'shy', 'GT', 'gt', 'LT', 'lt']
// HTML5's full names that start with one of LEGACY's: with their `;` a browser reads each whole, as a symbol, so no
// legacy prefix is taken from them, and they are left as text
const FULL = new Set(['gtcc', 'gtcir', 'gtdot', 'gtlPar', 'gtquest', 'gtrapprox', 'gtrarr', 'gtrdot', 'gtreqless', 'gtreqqless', 'gtrless', 'gtrsim', 'ltcc', 'ltcir', 'ltdot', 'lthree', 'ltimes', 'ltlarr', 'ltquest', 'ltrPar', 'ltri', 'ltrie', 'ltrif'])
const CP1252 = new TextDecoder('windows-1252')
const entityOf = ([, hex, dec, name]) => {
  if (name !== undefined) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : null
  const n = parseInt(hex ?? dec, hex !== undefined ? 16 : 10)
  if (n >= 0x80 && n <= 0x9f) return CP1252.decode(Uint8Array.of(n))
  return n === 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff) ? '\ufffd' : String.fromCodePoint(n)
}
export function decoded(text) {
  if (!text.includes('&')) return { text, from: null }
  const pieces = []
  for (const m of text.matchAll(/&(?:#(?:[xX]([0-9a-fA-F]+)|(\d+));?|([A-Za-z][A-Za-z0-9]*);?)/g)) {
    let [c, n] = [entityOf(m), m[0].length]
    const legacy = c === null && m[3] !== undefined && !(m[0].endsWith(';') && FULL.has(m[3])) && LEGACY.find(k => m[3].startsWith(k))
    if (legacy) [c, n] = [ENTITIES[legacy], legacy.length + 1]
    if (c !== null) pieces.push([m.index, n, c.replace(/\n/g, ' ')])
  }
  if (!pieces.length) return { text, from: null }
  let out = ''
  let at = 0
  for (const [i, n, c] of pieces) { out += text.slice(at, i) + c; at = i + n }
  out += text.slice(at)
  const from = new Int32Array(out.length + 1)
  let d = 0
  at = 0
  for (const [i, n, c] of pieces) {
    for (; at < i; at++) from[d++] = at
    for (let k = 0; k < c.length; k++) from[d++] = i
    at = i + n
  }
  for (; at <= text.length; at++) from[d++] = at
  return { text: out, from }
}
// The places another license is named in its present sense, each by its file and a fragment of one line (blanked
// before the line is read), or by a pattern of whole lines, with why. An entry that allows no hit fails the spec.
// LICENSE and docs/grafana.md's Alloy line need none: they name only Apache-2.0.
export const LICENSE_ALLOWED = [
  { file: 'NOTICE', phrase: `Loki and Tempo under ${part('A', 'G', 'PL')}-3.0`, why: "the stack's programs' own license: skyggn downloads them and includes none" },
  { file: 'mod/NOTICE', phrase: `Loki and Tempo under ${part('A', 'G', 'PL')}-3.0`, why: "NOTICE's copy in the mod's own folder, byte for byte (plugin-folder.spec.mjs): the stack's programs' own license" },
  { file: 'package-lock.json', lines: /^\s*"license": "[^"]*",?$/, why: "each package's own license field: the root's is held to Apache-2.0 above, the rest are the dev packages' own" },
]

// Every file of a tree, as bytes: not node_modules, .git, .ci or the engine's types. A session writes those types in
// .claude-plugin/types, and in mod/.claude-plugin/types when it loads mod/ alone.
const SKIP = new Set(['node_modules', '.git', '.ci'])
const TYPES = new Set(['.claude-plugin/types', 'mod/.claude-plugin/types'])
function treeFiles(root = ROOT) {
  const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = join(dir, e.name)
    const rel = relative(root, p)
    if (SKIP.has(e.name) || TYPES.has(rel) || e.isSymbolicLink()) return []
    return e.isDirectory() ? walk(p) : [rel]
  })
  return new Map(walk(root).map(f => [f, readFileSync(join(root, f))]))
}

// A file's text: UTF-16 or UTF-32 by its byte-order mark, else UTF-8; null for other bytes that hold a zero.
export function textOf(bytes) {
  const [a, b, c, d] = bytes
  const units = (n, at) => Array.from({ length: Math.floor((bytes.length - at) / n) }, (_, i) => at + i * n)
  if (a === 0xff && b === 0xfe && c === 0 && d === 0) return units(4, 4).map(i => String.fromCodePoint(bytes.readUInt32LE(i) % 0x110000)).join('')
  if (a === 0 && b === 0 && c === 0xfe && d === 0xff) return units(4, 4).map(i => String.fromCodePoint(bytes.readUInt32BE(i) % 0x110000)).join('')
  if (a === 0xff && b === 0xfe) return bytes.subarray(2, 2 + 2 * Math.floor((bytes.length - 2) / 2)).toString('utf16le')
  if (a === 0xfe && b === 0xff) return Buffer.from(bytes.subarray(2, 2 + 2 * Math.floor((bytes.length - 2) / 2))).swap16().toString('utf16le')
  return bytes.includes(0) ? null : bytes.toString('utf8')
}

const json = (files, f) => {
  try { return JSON.parse(files.get(f).toString('utf8')) } catch { return null }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// A manifest: any plugin.json or package.json, at any depth.
const MANIFEST = /(?:^|\/)(?:plugin|package)\.json$/
const ROOTS = ['.claude-plugin/plugin.json', 'package.json']
// The public author, as an object (its name, and its url if any) or as npm's one-string form.
const isAuthor = p => typeof p === 'string'
  ? p === AUTHOR.name || p === `${AUTHOR.name} (${AUTHOR.url})`
  : !!p && typeof p === 'object' && !Array.isArray(p) && p.name === AUTHOR.name && Object.keys(p).every(k => k === 'name' || (k === 'url' && p.url === AUTHOR.url))
// What one manifest names wrong of licenses and people: a key is absent, or holds Apache-2.0 or the public author.
export function manifestWrong(f, m) {
  if (!m || typeof m !== 'object') return ROOTS.includes(f) || f === 'package-lock.json' ? [] : [`${f}: not read`]
  const out = []
  // the lock's root license is held above, by its own line
  for (const k of f === 'package-lock.json' ? ['license'] : ['license', uk('license')]) if (k in m && m[k] !== SPDX) out.push(`${f}: ${k} ${JSON.stringify(m[k])}`)
  for (const k of ['licenses', uk('licenses')]) if (k in m) out.push(`${f}: ${k}`)
  if ('author' in m && !isAuthor(m.author)) out.push(`${f}: author ${JSON.stringify(m.author)}`)
  for (const k of ['contributors', 'maintainers']) if (k in m && !(Array.isArray(m[k]) && m[k].every(isAuthor))) out.push(`${f}: ${k} ${JSON.stringify(m[k])}`)
  return out
}

// What a file's text names of another license: one hit each, `<file>:<line>: another license: <words>`, said at the
// line it starts on, with each allowed fragment of its file blanked and each allowed line left out first.
export function namedWrong(f, text, allowed = LICENSE_ALLOWED) {
  const own = allowed.filter(a => a.file === f)
  const lines = text.split('\n').map(l => own.some(a => a.lines?.test(l)) ? '' : own.reduce((x, a) => (a.phrase ? x.split(a.phrase).join(' '.repeat(a.phrase.length)) : x), l))
  const read = lines.join('\n')
  // read decoded; each hit said in the text's own spelling, at its line
  const { text: shown, from } = decoded(read)
  const at = i => (from ? from[i] : i)
  return othersIn(shown, listFor(f)).map(m => `${f}:${read.slice(0, at(m.index)).split('\n').length}: another license: ${read.slice(at(m.index), at(m.index + m[0].length)).replace(/\s+/g, ' ')}`)
}

// The allow-list's own faults: an entry whose file is not there, whose fragment is not in it, that allows no hit
// the file would have without it, or whose why is too short to say a sense.
export function licenseAllowedWrong(files, allowed = LICENSE_ALLOWED) {
  return allowed.flatMap(a => {
    const where = `${a.file}: ${a.phrase ?? a.lines}`
    const text = files.get(a.file)?.toString('utf8')
    if (text === undefined) return [`${where}: no such file`]
    if (a.phrase && !text.includes(a.phrase)) return [`${where}: not in the file`]
    if (namedWrong(a.file, text, allowed.filter(b => b !== a)).length <= namedWrong(a.file, text, allowed).length) return [`${where}: allows nothing`]
    if (!a.why || a.why.length < 10) return [`${where}: no why`]
    return []
  })
}

// Markdown with what is not prose taken out: HTML comments; fenced blocks (``` or ~~~, to a close at most three
// columns past the margin the fence opened at, or to the end); HTML blocks, in whose lines Markdown is not read (<pre>,
// <script>, <style> or <textarea> to its close tag, a block tag such as <div> or <p>, or a lone open or close tag after
// a blank line, to the next blank line); indented code blocks (four spaces or a tab past the margin, after a blank
// line), whose margin in a list item is its text's column, so a list item's paragraph indented under it is prose; and
// inline code, its backticks paired within one paragraph (a blank line or a heading ends it) and only with a run of
// the same length. A list item ends at a line left of its margin, unless that line carries on the item's paragraph (no
// blank line before it, and no heading, fence, rule, quote, HTML block or list item that would end a paragraph); a
// fence inside the item ends with it.
const RAW = /^ {0,3}<(pre|script|style|textarea)(?=[\s>]|$)/i
const BLOCK = /^ {0,3}<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?=[\s/>]|$)/i
const LONE_TAG = /^ {0,3}(?:<[A-Za-z][\w-]*(?:\s[^<>]*)?\/?>|<\/[A-Za-z][\w-]*\s*>)\s*$/
const RULE = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/
// what ends a paragraph, so a line left of a list item's margin is no lazy line of it
const ENDS_PARAGRAPH = l => /^ {0,3}(?:#{1,6}(?:[ \t]|$)|`{3,}|~{3,}|>|(?:[-+*]|\d{1,9}[.)])(?:[ \t]|$))/.test(l) || RULE.test(l) || RAW.test(l) || BLOCK.test(l)
export function readmeProse(text) {
  const lines = text.replace(/<!--[\s\S]*?(?:-->|$)/g, '').split('\n')
  const width = l => [...l.match(/^[ \t]*/)[0]].reduce((n, c) => (c === '\t' ? n + 4 - (n % 4) : n + 1), 0)
  let fence = null
  let raw = null
  let html = false
  let indented = false
  let item = null
  let para = false
  let blank = true
  const kept = lines.map(l => {
    const was = blank
    blank = l.trim() === ''
    if (raw) { if (raw.test(l)) raw = null; return '' }
    if (html) { html = !blank; return '' }
    const at = blank ? 0 : width(l)
    if (fence) {
      if (blank || at >= fence.margin) {
        if (at - fence.margin <= 3 && new RegExp(`^[ \\t]*${fence.mark[0]}{${fence.mark.length},}\\s*$`).test(l)) fence = null
        return ''
      }
      // left of the margin it opened at: the list item ends, and the fence in it
      fence = null
      item = null
    }
    if (blank) { para = false; return l }
    // a list item's margin: the column its text starts at; a line under it at that margin or past it is inside it,
    // and a line left of it ends it but a lazy line of its paragraph
    if (item !== null && at < item && (was || !para || ENDS_PARAGRAPH(l))) item = null
    const margin = item !== null && at >= item ? item : 0
    if (at - margin >= 4 && (indented || was)) { indented = true; para = false; return '' }
    indented = false
    para = true
    if (at - margin > 3) return l
    const open = l.trimStart().match(/^(`{3,}|~{3,})/)
    if (open) { fence = { mark: open[1], margin }; para = false; return '' }
    const rawOpen = l.trimStart().match(RAW)
    if (rawOpen) { if (!new RegExp(`</${rawOpen[1]}>`, 'i').test(l)) raw = new RegExp(`</${rawOpen[1]}>`, 'i'); para = false; return '' }
    if (BLOCK.test(l.trimStart()) || (was && LONE_TAG.test(l.trimStart()))) { html = true; para = false; return '' }
    if (/^#{1,6}(?:[ \t]|$)/.test(l.trimStart()) || RULE.test(l.trimStart())) { para = false; return l }
    const li = l.match(/^([ \t]*)([-+*]|\d{1,9}[.)])( {1,4}|\t)(?=\S)/)
    if (li) item = width(li[1]) + li[2].length + width(li[3])
    return l
  })
  return kept.join('\n').replace(/(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n|\n {0,3}#{1,6}(?:[ \t\n]|$))[\s\S])*?(?<!`)\1(?!`)/g, '')
}

// namedWrong's hits for a file's bytes under its path, kept by the bytes: a plant's Map holds the tree's own bytes but
// for the file it changed, so it reads that file alone again.
const HITS = new WeakMap()
const namedOf = (f, bytes) => {
  if (!HITS.has(bytes)) HITS.set(bytes, new Map())
  const kept = HITS.get(bytes)
  if (!kept.has(f)) { const text = textOf(bytes); kept.set(f, text === null ? [] : namedWrong(f, text)) }
  return kept.get(f)
}

// What is wrong with the license across the files given (a Map of path to bytes): one line each.
export function licenseWrong(files) {
  const out = []
  const license = files.get('LICENSE')
  if (!license) out.push('LICENSE: missing')
  else {
    const sum = createHash('sha256').update(license).digest('hex')
    if (sum !== LICENSE_SHA256) out.push(`LICENSE: sha256 ${sum}, not ${LICENSE_SHA256}`)
  }
  const notice = files.get('NOTICE')?.toString('utf8')
  if (!notice) out.push('NOTICE: missing')
  else if (!notice.startsWith('skyggn\nCopyright 2026 The skyggn Authors\n')) out.push('NOTICE: does not start with skyggn and its copyright line')

  const plugin = json(files, '.claude-plugin/plugin.json')
  if (!plugin) out.push('.claude-plugin/plugin.json: not read')
  else {
    if (plugin.license !== SPDX) out.push(`.claude-plugin/plugin.json: license ${JSON.stringify(plugin.license)}`)
    if (!same(plugin.author, AUTHOR)) out.push(`.claude-plugin/plugin.json: author ${JSON.stringify(plugin.author)}`)
    for (const k of ['homepage', 'repository']) if (plugin[k] !== REPO) out.push(`.claude-plugin/plugin.json: ${k} ${JSON.stringify(plugin[k])}`)
  }
  const pkg = json(files, 'package.json')
  if (!pkg) out.push('package.json: not read')
  else {
    if (pkg.name !== 'skyggn') out.push(`package.json: name ${JSON.stringify(pkg.name)}`)
    if (pkg.private !== true) out.push(`package.json: private ${JSON.stringify(pkg.private)}, not true`)
    if (pkg.license !== SPDX) out.push(`package.json: license ${JSON.stringify(pkg.license)}`)
    if (pkg.repository?.url !== `${REPO}.git`) out.push(`package.json: repository ${JSON.stringify(pkg.repository)}`)
    if (pkg.engines?.node !== NODE) out.push(`package.json: engines ${JSON.stringify(pkg.engines)}`)
  }
  const lock = json(files, 'package-lock.json')
  if (!lock) out.push('package-lock.json: not read')
  else {
    const root = lock.packages?.[''] ?? {}
    if (lock.name !== 'skyggn' || root.name !== 'skyggn') out.push(`package-lock.json: name ${JSON.stringify(lock.name)}, its root's ${JSON.stringify(root.name)}`)
    if (root.license !== SPDX) out.push(`package-lock.json: its root's license ${JSON.stringify(root.license)}`)
    if (pkg && !same(root.engines, pkg.engines)) out.push('package-lock.json: its root\'s engines are not package.json\'s')
    if (pkg && !same(root.devDependencies, pkg.devDependencies)) out.push('package-lock.json: its root\'s devDependencies are not package.json\'s')
  }

  // every manifest, and the lock's root: no license but this one, and no person but the public author
  const manifests = [...files.keys()].filter(f => MANIFEST.test(f)).map(f => [f, json(files, f)])
  if (lock) manifests.push(['package-lock.json', lock.packages?.[''] ?? {}])
  for (const [f, m] of manifests) out.push(...manifestWrong(f, m))

  for (const [f, bytes] of files) out.push(...namedOf(f, bytes))

  // the README read with its HTML comments and blocks, fenced and indented code blocks and inline code taken out, so a
  // link kept only in one of them is not a link
  const readme = readmeProse(files.get('README.md')?.toString('utf8') ?? '')
  const at = readme.search(/^## License$/m)
  const section = at < 0 ? '' : readme.slice(at)
  if (at < 0) out.push('README.md: no ## License section')
  else if (/^## /m.test(section.slice(3))) out.push('README.md: ## License is not its last section')
  for (const link of ['[LICENSE](LICENSE)', '[NOTICE](NOTICE)', SPDX]) if (at >= 0 && !section.includes(link)) out.push(`README.md: ## License does not hold ${link}`)
  return [...new Set(out)]
}

const FILES = treeFiles()
const BASE = licenseWrong(FILES)
// A plant's lines are those it adds to the tree's own, so a fault in the tree fails only the test
// of its kind, not every plant below.
// Each line of the tree's own goes to one test by its kind, and a line of no other kind to the
// manifests-and-words test, so none is left unasked.
const kind = l => /^(LICENSE|NOTICE): /.test(l) ? 'license' : /^README\.md: /.test(l) ? 'readme'
  : /^(\.claude-plugin\/plugin\.json|package\.json|package-lock\.json): /.test(l) ? 'manifest' : 'others'
const ofKind = k => BASE.filter(l => kind(l) === k)
const added = lines => lines.filter(l => !BASE.includes(l))
const plant = (file, from, to) => {
  const files = new Map(FILES)
  const text = files.get(file).toString('utf8')
  assert.ok(text.includes(from), `${file} holds ${from}`)
  files.set(file, Buffer.from(text.replace(from, to)))
  return added(licenseWrong(files))
}
// A manifest edited as JSON: parsed, changed by `fn`, and written back in the file's own indent, so where a key sits
// in the tree's text (a key put after it, a key of the same name twice) never masks a fault. A key `put` adds goes
// last in its object; the lock's root is its `packages['']`. `lineIn` is the line a text holds a fragment at.
const edited = (file, fn) => {
  const text = FILES.get(file).toString('utf8')
  const m = JSON.parse(text)
  fn(m)
  return JSON.stringify(m, null, text.match(/\n([ \t]+)"/)?.[1] ?? 2) + (text.endsWith('\n') ? '\n' : '')
}
const withText = (file, text) => added(licenseWrong(new Map(FILES).set(file, Buffer.from(text))))
const edit = (file, fn) => withText(file, edited(file, fn))
const put = (o, keys) => { for (const [k, v] of Object.entries(keys)) { delete o[k]; o[k] = v } }
const atEnd = (file, keys) => edit(file, m => put(file === 'package-lock.json' ? m.packages[''] : m, JSON.parse(`{${keys}}`)))
const lineIn = (text, s) => text.split('\n').findIndex(l => l.includes(s)) + 1
const without = file => { const files = new Map(FILES); files.delete(file); return added(licenseWrong(files)) }

test('LICENSE is the Apache-2.0 text byte for byte, and NOTICE stands beside it', () => {
  assert.deepEqual(ofKind('license'), [])
  // planted: one byte changed, the leading blank line dropped, either file gone
  const license = FILES.get('LICENSE').toString('utf8')
  const changed = sum => [`LICENSE: sha256 ${sum}, not ${LICENSE_SHA256}`]
  const sumOf = t => createHash('sha256').update(t).digest('hex')
  const oneByte = license.replace('Version 2.0', 'Version 2.1')
  assert.deepEqual(plant('LICENSE', 'Version 2.0', 'Version 2.1'), changed(sumOf(oneByte)))
  assert.deepEqual(plant('LICENSE', '\n', ''), changed(sumOf(license.slice(1))))
  assert.deepEqual(without('LICENSE'), ['LICENSE: missing'])
  assert.deepEqual(without('NOTICE'), ['NOTICE: missing'])
  assert.deepEqual(plant('NOTICE', 'The skyggn Authors', 'skyggn\'s author'), ['NOTICE: does not start with skyggn and its copyright line'])
})

test('plugin.json says Apache-2.0, the public author and the repository; package.json Apache-2.0, private and the repository; the lock\'s root Apache-2.0 and package.json\'s engines and devDependencies', () => {
  const plugin = '.claude-plugin/plugin.json'
  assert.deepEqual(ofKind('manifest'), [])
  const other = edited(plugin, m => { m.license = OTHER })
  assert.deepEqual(withText(plugin, other), [`${plugin}: license "${OTHER}"`, `${plugin}:${lineIn(other, `"license": "${OTHER}"`)}: another license: ${OTHER}`])
  assert.deepEqual(edit(plugin, m => { m.author.name = 'A Person' }), [`${plugin}: author {"name":"A Person","url":"https://github.com/ymur-dev"}`])
  assert.deepEqual(edit(plugin, m => { m.homepage = `${REPO}s` }), [`${plugin}: homepage "${REPO}s"`])
  assert.deepEqual(edit('package.json', m => { m.private = false }), ['package.json: private false, not true'])
  assert.deepEqual(edit('package.json', m => { m.private = 'true' }), ['package.json: private "true", not true'])
  assert.deepEqual(edit('package.json', m => { delete m.name }), ['package.json: name undefined'])
  assert.deepEqual(edit('package.json', m => { m.engines.node = '>=22' }), ['package.json: engines {"node":">=22"}', 'package-lock.json: its root\'s engines are not package.json\'s'])
  assert.deepEqual(edit('package-lock.json', m => { delete m.packages[''].license }), ['package-lock.json: its root\'s license undefined'])
  assert.deepEqual(edit('package-lock.json', m => { delete m.packages[''].name }), ['package-lock.json: name "skyggn", its root\'s undefined'])
  assert.deepEqual(edit('package.json', m => { m.devDependencies.typescript = '^7.0.3' }), ['package-lock.json: its root\'s devDependencies are not package.json\'s'])
  // planted: a person beside or in place of the public author, in each field of each manifest and in the lock's root
  const pat = '"Pat Example"'
  assert.deepEqual(atEnd('package.json', `"author": ${pat}`), [`package.json: author ${pat}`])
  assert.deepEqual(atEnd('package.json', `"author": { "name": ${pat}, "email": "pat@example.com" }`), [`package.json: author {"name":${pat},"email":"pat@example.com"}`])
  assert.deepEqual(atEnd('package.json', `"contributors": [${pat}]`), [`package.json: contributors [${pat}]`])
  assert.deepEqual(atEnd('package.json', `"maintainers": [{ "name": ${pat} }]`), [`package.json: maintainers [{"name":${pat}}]`])
  assert.deepEqual(atEnd(plugin, `"contributors": [{ "name": ${pat} }]`), [`${plugin}: contributors [{"name":${pat}}]`])
  assert.deepEqual(atEnd(plugin, `"maintainers": ${pat}`), [`${plugin}: maintainers ${pat}`])
  assert.deepEqual(atEnd(plugin, `"contributors": [{ "name": "ymur-dev" }, { "name": ${pat} }]`), [`${plugin}: contributors [{"name":"ymur-dev"},{"name":${pat}}]`])
  assert.deepEqual(atEnd('package-lock.json', `"author": ${pat}`), [`package-lock.json: author ${pat}`])
  // planted: the public name with a person's address, or with another url, in each field and form
  const email = '"pat@example.com"'
  for (const who of [`{ "name": "ymur-dev", "email": ${email} }`, '{ "name": "ymur-dev", "url": "https://example.com/pat" }', '{ "name": "ymur-dev", "url": "https://github.com/ymur-dev", "email": "pat@example.com" }', '"ymur-dev <pat@example.com>"', '"ymur-dev <pat@example.com> (https://github.com/ymur-dev)"', '"ymur-dev (https://example.com/pat)"']) {
    const said = JSON.stringify(JSON.parse(who))
    assert.deepEqual(atEnd('package.json', `"author": ${who}`), [`package.json: author ${said}`], who)
    assert.deepEqual(atEnd('package.json', `"contributors": ["ymur-dev", ${who}]`), [`package.json: contributors ["ymur-dev",${said}]`], who)
    assert.deepEqual(atEnd(plugin, `"maintainers": [${who}]`), [`${plugin}: maintainers [${said}]`], who)
    assert.deepEqual(atEnd('package-lock.json', `"contributors": [${who}]`), [`package-lock.json: contributors [${said}]`], who)
  }
  assert.deepEqual(edit(plugin, m => { m.author.email = JSON.parse(email) }), [`${plugin}: author {"name":"ymur-dev","url":"https://github.com/ymur-dev","email":"pat@example.com"}`])
  // planted: a license under the British keys, beside the right one
  assert.deepEqual(atEnd('package.json', `"${uk('license')}": "${part('G', 'PL')}-3.0"`).map(l => l.replace(/:\d+:/, ':')), [`package.json: ${uk('license')} "${part('G', 'PL')}-3.0"`, `package.json: another license: ${part('G', 'PL')}`])
  assert.deepEqual(atEnd(plugin, `"${uk('licenses')}": ["${SPDX}"]`), [`${plugin}: ${uk('licenses')}`])
  // valid: the public author in every field and form, and the British key naming this license
  for (const who of ['"ymur-dev"', '"ymur-dev (https://github.com/ymur-dev)"', '{ "name": "ymur-dev" }', '{ "name": "ymur-dev", "url": "https://github.com/ymur-dev" }'])
    assert.deepEqual(atEnd('package.json', `"author": ${who},\n  "contributors": [${who}],\n  "maintainers": [${who}],\n  "${uk('license')}": "${SPDX}"`), [], who)
})

test('every nested manifest names no license but Apache-2.0 and no person but the public author, and no file names another license by the ids and grant words read, but where the allow list says why', () => {
  const fixture = 'scripts/fixtures/backdrop-probe/.claude-plugin/plugin.json'
  assert.deepEqual(ofKind('others'), [])
  assert.deepEqual(licenseAllowedWrong(FILES), [])
  assert.equal(json(FILES, fixture).license, SPDX)
  // planted: the fixture back to the other license, under each key; a person in it; a manifest that is not JSON
  const back = edited(fixture, m => { m.license = OTHER })
  assert.deepEqual(withText(fixture, back), [`${fixture}: license "${OTHER}"`, `${fixture}:${lineIn(back, `"license": "${OTHER}"`)}: another license: ${OTHER}`])
  assert.deepEqual(edit(fixture, m => { delete m.license; put(m, { licenses: [SPDX] }) }), [`${fixture}: licenses`])
  const british = edited(fixture, m => { delete m.license; put(m, { [uk('license')]: part('I', 'SC') }) })
  assert.deepEqual(withText(fixture, british), [`${fixture}: ${uk('license')} "${part('I', 'SC')}"`, `${fixture}:${lineIn(british, `"${uk('license')}": "${part('I', 'SC')}"`)}: another license: ${part('I', 'SC')}`])
  assert.deepEqual(edit(fixture, m => { delete m.license; put(m, { [uk('licenses')]: [] }) }), [`${fixture}: ${uk('licenses')}`])
  assert.deepEqual(atEnd(fixture, `"author": "Pat Example"`), [`${fixture}: author "Pat Example"`])
  assert.deepEqual(atEnd(fixture, `"maintainers": ["Pat Example"]`), [`${fixture}: maintainers ["Pat Example"]`])
  // the public name with a person's address or another url, in the fixture's author and a contributors list
  assert.deepEqual(atEnd(fixture, `"author": { "name": "ymur-dev", "email": "pat@example.com" }`), [`${fixture}: author {"name":"ymur-dev","email":"pat@example.com"}`])
  assert.deepEqual(atEnd(fixture, `"contributors": [{ "name": "ymur-dev", "url": "https://example.com/pat" }]`), [`${fixture}: contributors [{"name":"ymur-dev","url":"https://example.com/pat"}]`])
  assert.deepEqual(atEnd(fixture, `"author": "ymur-dev <pat@example.com>"`), [`${fixture}: author "ymur-dev <pat@example.com>"`])
  // valid: the fixture with the public author in its object form
  assert.deepEqual(atEnd(fixture, `"author": { "name": "ymur-dev", "url": "https://github.com/ymur-dev" }`), [])
  assert.deepEqual(plant(fixture, '{', '{,'), [`${fixture}: not read`])
  const nested = new Map(FILES).set('scripts/fixtures/x/package.json', Buffer.from('{ "name": "x", "contributors": ["Pat Example"] }'))
  assert.deepEqual(added(licenseWrong(nested)), ['scripts/fixtures/x/package.json: contributors ["Pat Example"]'])
  // planted: each id and grant the list reads, in a doc and in a comment, in any case, as Markdown's emphasis, and a
  // name or a grant over a line break
  const words = [
    [OTHER], [part('m', 'it'), 'the ', uk(' license')], [part('I', 'SC')], [part('B', 'SD-3-Clause')], [part('B', 'SD 2 Clause')], [part('0', 'BSD')], [part('B', 'SD'), 'the ', uk(' license'), uk(part('B', 'SD license'))],
    [part('G', 'PL-3.0-only'), '', '', part('G', 'PL')], [part('G', 'PLv3')], [part('LG', 'PL-2.1'), '', '', part('LG', 'PL')], [part('ag', 'plv3')], [part('M', 'PL-2.0'), '', '', part('M', 'PL')], [part('E', 'PL-2.0'), '', '', part('E', 'PL')],
    [part('U', 'nlicense')], [uk(part('U', 'nlicense'))], [part('C', 'C0-1.0'), '', '', part('C', 'C0')], [part('C', 'C-BY-4.0'), '', '', part('C', 'C-BY')], [part('W', 'TFPL')],
    [part('A', 'pache-1.1')], [part('A', 'rtistic-2.0'), '', '', part('A', 'rtistic-2')], [part('B', 'SL-1.0')],
    [part('GNU Gen', 'eral Public License')], [uk(part('GNU Lesser Gen', 'eral Public License'))], [part('GNU Affero Gen', 'eral Public License')],
    [part('M', 'ozilla Public License')], [part('E', 'clipse Public License')], [part('C', 'reative Commons')], [part('B', 'oost Software License')],
    [part('p', 'ublic domain')], [part('S', 'PDX-License-Identifier'), '// ', ': Apache-2.0'], [part('P', 'ermission is hereby granted'), '', ', free of charge'],
    [part('R', 'edistribution and use'), '', ' in source and binary forms'], [part('_', OTHER, '_'), '', '', OTHER], [part('*', '*G', 'PL**'), '', '', part('G', 'PL')],
    [part('P', 'ermission is hereby\n// granted'), '', '', part('P', 'ermission is hereby\n// granted').replace(/\s+/g, ' ')],
    // a clause count before the name, a word that makes the name a license's, the names with no GNU, and the words
    // apart by an entity, a tag, a soft hyphen, a zero-width space or a joined string
    [part('3-clause B', 'SD'), 'the '], [part('2 Clause B', 'SD')], [part('three-clause B', 'SD')], [part('B', 'SD-style'), 'a ', uk(' license'), uk(part('B', 'SD-style license'))], [part('B', 'SD style'), '', '.'],
    [part('B', 'SD-licensed'), '', ' code'], [part('B', 'SD licensed')], [uk(part('B', 'SD licenses'))], [part('new B', 'SD'), 'the ', '.'], [part('Simplified B', 'SD'), 'the ', '.'], [part('Revised B', 'SD'), '', '.'],
    [part('Lesser Gen', 'eral Public License'), 'the ', ', version 2.1'], [uk(part('Library Gen', 'eral Public License'))], [part('Affero Gen', 'eral Public License')], [part('G', 'eneral Public License'), 'the '],
    [part('G', 'eneral Public Licensed')], [part('GNU Gen', 'eral Public Licenses')],
    [part('P', 'ermission&nbsp;is hereby granted'), '', '', part('P', 'ermission&nbsp;is hereby granted')], [part('P', 'ermission is&#160;hereby granted')], [part('Lesser Gen', 'eral <em>Public</em> License')],
    [part('P', 'ermission\u200bis hereby granted')], [part('C', 'reative\u00adCommons')], [part('M', 'ozilla \u2060Public License')],
    // a listed id by its long name, more ids and names, and a grant over lines in other comments' marks
    [part('A', 'pache License, Version 1.1'), 'the '], [part('A', 'rtistic License'), 'the ', ' 2.0'], [part('E', 'UPL-1.2')], [part('S', 'SPL-1.0')], [part('B', 'USL-1.1')], [part('B', 'SL-1.1')], [part('C', 'DDL-1.0')], [part('O', 'FL-1.1')],
    [uk(part('E', 'xpat license')), 'the '], [part('z', 'lib License'), 'the '], [part('X', '11 License'), 'the '], [part('E', 'lastic License 2.0').replace(' 2.0', ''), 'the ', ' 2.0'], [part('P', 'olyForm Noncommercial License')], [part('C', 'ommons Clause')],
    [part('B', 'usiness Source License')], [part('S', 'erver Side Public License')], [part('O', 'pen Font License'), 'the SIL '],
    [part('P', 'ermission is hereby\n; granted'), '', '', part('P', 'ermission is hereby\n; granted').replace(/\s+/g, ' ')], [part('P', 'ermission is hereby\n-- granted'), '', '', part('P', 'ermission is hereby\n-- granted').replace(/\s+/g, ' ')],
    // each id spaced, with its long name or a `v`; the SPDX ids of the names a program shares; the counts in words; every
    // hyphen and dash; a space as an entity, named or numeric; a format character, a comment, adjacent strings between
    [part('A', 'pache 1.1'), 'under '], [part('A', 'pache License 1.1'), 'the '], [part('A', 'pache License v1.1'), 'the '], [part('A', 'pache Software License, Version 1.1'), 'the '], [part('A', 'pache-1.0')],
    [part('E', 'lastic-2.0')], [part('E', 'lastic 2.0'), 'under '], [part('E', 'Lv2')], [part('P', 'olyForm-Noncommercial-1.0.0'), '', '', part('P', 'olyForm')], [part('P', 'olyForm Small Business 1.0.0'), 'the ', '', part('P', 'olyForm')],
    [part('O', 'FL 1.1'), 'the '], [part('S', 'IL OFL'), 'the '], [part('B', 'SL 1.0')], [part('F', 'reeBSD License'), 'the '],
    [part('Zero-Clause B', 'SD'), 'the '], [part('One-Clause B', 'SD'), 'the '], [part('B', 'SD Zero Clause'), 'the ', uk(' license')],
    [part('3\u2011clause B', 'SD'), 'the '], [part('3\u2013clause B', 'SD'), 'the '], [uk(part('B', 'SD\u2010style license')), 'a '], [part('B', 'SD\u22123\u2212Clause')], [part('C', 'C\u2011BY')], [part('S', 'PDX\u2011License\u2011Identifier'), '// ', ': Apache-2.0'],
    [part('P', 'ermission&ensp;is hereby granted')], [part('P', 'ermission is&emsp;hereby granted')], [part('P', 'ermission is hereby&thinsp;granted')], [part('P', 'ermission&#8194;is&#x2003;hereby&#8201;granted')], [part('P', 'ermission&#xA0is hereby granted')],
    [part('P', 'ermission\u200eis hereby granted')], [part('P', 'ermission is\ufeffhereby granted'), '', '', part('P', 'ermission is hereby granted')], [part('C', 'reative\u2011Commons')], [part('P', 'ermission is hereby\u2014granted')],
    [part('P', 'ermission is <!-- x --> hereby granted')], [part("P", "ermission is hereby ' 'granted"), "'", "'"],
    // every dash Unicode names; every entity decoded, named or numeric, with or without its `;`; the two long names; a
    // count joined to Clause by a line break, an entity or a soft hyphen; a named form at its sentence's end
    [part('3\u2012clause B', 'SD'), 'the '], [part('3\u2015clause B', 'SD'), 'the '], [part('3\ufe63clause B', 'SD'), 'the '], [part('3\uff0dclause B', 'SD'), 'the '], [part('3\ufe58clause B', 'SD'), 'the '],
    [part('P', 'ermission\u2012is hereby granted')], [part('S', 'PDX\u2012License\u2012Identifier'), '// ', ': Apache-2.0'],
    [part('P', 'ermission&Tab;is hereby granted')], [part('P', 'ermission&NewLine;is hereby granted')], [part('P', 'ermission&#10;is hereby granted')], [part('P', 'ermission&#x9;is hereby granted')],
    [part('P', 'ermission&#x2066;is hereby granted')], [part('P', 'ermission&#x61c;is hereby granted')], [part('P', 'ermission&#x20;is hereby granted')], [part('P', 'ermission&#x20is hereby granted')],
    [part('P', 'ermission&NegativeThinSpace;is hereby granted')], [part('P', 'ermission&ThickSpace;is hereby granted')], [part('P', 'ermission&NonBreakingSpace;is hereby granted')], [part('P', 'ermission&InvisibleTimes;is hereby granted')],
    [part('P', 'ermission&ensp is hereby granted')], [part('P', 'ermission&#150;is hereby granted')], [part('&#77;', 'IT'), 'under the ', ' terms'], [part('B', 'SD&hyphen;3&hyphen;Clause')],
    [part('E', 'uropean Union Public Licence'), 'the '], [part('C', 'ommon Development and Distribution License'), 'the '],
    [part('three\nclause B', 'SD'), 'the ', '', part('three clause B', 'SD')], [part('3&nbsp;clause B', 'SD'), 'the '], [part('3\u00adclause B', 'SD'), 'the '], [part('B', 'SD\n3-Clause'), '', '', part('B', 'SD 3-Clause')], [part('C', 'C&nbsp;BY'), '', ' 4.0'],
    [part('E', 'lastic&nbsp;2.0'), 'under '], [part('Two  Clause B', 'SD'), 'the ', '', part('Two Clause B', 'SD')],
    [part('new B', 'SD'), 'under the ', ' (3-clause).', part('new B', 'SD')], [part('new **B', 'SD**'), 'the ', '.', part('new **B', 'SD')], [part('P', 'olyform Perimeter'), 'the '], [part('p', 'olyform-1.0.0'), '', '', part('p', 'olyform-1')],
  ]
  for (const [word, before = '', after = '', said = word] of words) {
    for (const file of ['docs/development.md', 'mod/hooks/export.ts']) {
      const lead = file.endsWith('.ts') ? '// ' : ''
      assert.deepEqual(plant(file, '\n', `\n${lead}${before}${word}${after}\n`).map(l => l.replace(/:\d+:/, ':')), [`${file}: another license: ${said}`], `${word} in ${file}`)
    }
  }
  // a grant as two strings joined by `+`, over a line break, in code
  assert.deepEqual(plant('mod/hooks/export.ts', '\n', `\nconst g = '${part('P', 'ermission is hereby')} ' +\n  'granted, free of charge'\n`).map(l => l.replace(/:\d+:/, ':')), [`mod/hooks/export.ts: another license: ${part('P', 'ermission is hereby')} ' + 'granted`])
  // a text file in UTF-16 or UTF-32 with its byte-order mark is read; a file holding a zero byte without one is not
  const said = `${part('I', 'SC')}`
  const enc = {
    utf16le: s => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(s, 'utf16le')]),
    utf16be: s => Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(s, 'utf16le').swap16()]),
    utf32le: s => Buffer.concat([Buffer.from([0xff, 0xfe, 0, 0]), ...[...s].map(c => { const b = Buffer.alloc(4); b.writeUInt32LE(c.codePointAt(0)); return b })]),
    utf32be: s => Buffer.concat([Buffer.from([0, 0, 0xfe, 0xff]), ...[...s].map(c => { const b = Buffer.alloc(4); b.writeUInt32BE(c.codePointAt(0)); return b })]),
  }
  for (const [name, to] of Object.entries(enc)) {
    const files = new Map(FILES).set('docs/notes.txt', to(`Notes.\nUnder the ${said} license.\n`))
    assert.deepEqual(added(licenseWrong(files)), [`docs/notes.txt:2: another license: ${said}`], name)
    assert.equal(textOf(to('Plain words \u2603.')), 'Plain words \u2603.', name)
  }
  assert.deepEqual(added(licenseWrong(new Map(FILES).set('docs/notes.bin', Buffer.from(`\0Under the ${said} license.`)))), [])
  // the allow list: NOTICE's fragment allows its own words alone; taken out, NOTICE's line fails; its faults
  const notice = FILES.get('NOTICE').toString('utf8').split('\n').findIndex(l => l.includes(LICENSE_ALLOWED[0].phrase)) + 1
  assert.deepEqual(plant('NOTICE', LICENSE_ALLOWED[0].phrase, `${LICENSE_ALLOWED[0].phrase} or ${part('G', 'PL')}-3.0`), [`NOTICE:${notice}: another license: ${part('G', 'PL')}`])
  assert.deepEqual(plant('docs/development.md', '\n', `\n${LICENSE_ALLOWED[0].phrase}\n`).map(l => l.replace(/:\d+:/, ':')), [`docs/development.md: another license: ${part('AG', 'PL')}`])
  assert.deepEqual(namedWrong('NOTICE', FILES.get('NOTICE').toString('utf8'), []), [`NOTICE:${notice}: another license: ${part('AG', 'PL')}`])
  assert.deepEqual(edit('package-lock.json', m => put(m, { description: OTHER })).map(l => l.replace(/:\d+:/, ':')), [`package-lock.json: another license: ${OTHER}`])
  const entry = LICENSE_ALLOWED[0]
  assert.deepEqual(licenseAllowedWrong(FILES, [{ ...entry, phrase: 'Loki and Tempo under Apache' }]), ['NOTICE: Loki and Tempo under Apache: not in the file'])
  assert.deepEqual(licenseAllowedWrong(FILES, [{ ...entry, phrase: 'Loki and Tempo' }]), ['NOTICE: Loki and Tempo: allows nothing'])
  assert.deepEqual(licenseAllowedWrong(FILES, [{ ...entry, why: 'theirs' }]), [`NOTICE: ${entry.phrase}: no why`])
  assert.deepEqual(licenseAllowedWrong(FILES, [{ ...entry, file: 'NOTICE.md' }]), [`NOTICE.md: ${entry.phrase}: no such file`])
  assert.deepEqual(licenseAllowedWrong(FILES, [{ file: 'README.md', phrase: 'Apache-2.0: see [LICENSE]', why: "skyggn's own license" }]), ['README.md: Apache-2.0: see [LICENSE]: allows nothing'])
  // valid: the lock's third-party packages name theirs; the letters inside a longer word; Apache-2.0 under any of its
  // names; BSD alone, a tool's name; a manifest with no license
  assert.ok(FILES.get('package-lock.json').toString('utf8').includes(`"license": "${OTHER}"`))
  assert.deepEqual(plant('docs/development.md', '\n', `\nA ${OTHER}TEN, a SUB${OTHER}, ${OTHER.toLowerCase()}igate, an ${part('I', 'SC')}SI disk, ${part('E', 'PL')}AN, a ${part('G', 'PL')}OT, the public domains of DNS.\n`), [])
  assert.deepEqual(plant('docs/development.md', '\n', `\nUnder the Apache 2.0 license, the Apache License, Version 2.0, or ${SPDX}; ${part('B', 'SD')} sed and GNU sed.\n`), [])
  assert.deepEqual(plant('docs/development.md', '\n', `\nnode:${part('zl', 'ib')} and ${part('zl', 'ib')}'s inflate; an ${part('Exp', 'at')} parser; X11 forwarding; an elastic band; the general public; a public, licensed venue; a business source.\n`), [])
  // valid: the tool's name of three letters before a word that is not license; licensing after a program's name;
  // a version of the other that is no license's
  assert.deepEqual(plant('docs/development.md', '\n', `\nthe new ${part('B', 'SD')} sed; ps takes ${part('B', 'SD')}-style options; the original ${part('B', 'SD')} tar; a modified ${part('B', 'SD')} make; the revised ${part('B', 'SD')} manual; elastic licensing costs; ${part('Free', 'BSD')} licensing; Apache 1.10; Apache 2.0.1.\n`), [])
  // valid: a version of a server that holds the other's; the tool's name before a word after Markdown's marks, a comma,
  // inline code, a note in parentheses or a line's end; the words for a shape and a band; a clause, then the tool
  assert.deepEqual(plant('docs/development.md', '\n', `\nApache 1.0.2 and Apache 1.1.3 servers. The **new ${part('B', 'SD')}** sed; the original ${part('B', 'SD')}, GNU and busybox tars; the new ${part('B', 'SD')} \`sed\`; ${part('B', 'SD')}-style \`ps\` options; the original ${part('B', 'SD')} (4.4) tar; the new ${part('B', 'SD')}\nsed on macOS. A ${part('poly', 'form')} shape; an ${part('elas', 'tic')} 2.0 band; one clause; ${part('B', 'SD')} sed.\n`), [])
  assert.deepEqual(plant('mod/hooks/export.ts', '\n', `\n// the new ${part('B', 'SD')}\n// sed, and ${part('B', 'SD')} style\n// options\n`), [])
  // planted: the style at a comment's last line, before code
  assert.deepEqual(plant('mod/hooks/export.ts', '\n', `\n// the pictures: ${part('B', 'SD')} style\nconst x = 1\n`).map(l => l.replace(/:\d+:/, ':')), [`mod/hooks/export.ts: another license: ${part('B', 'SD')} style`])
  // planted: a named form whose sentence a mark ends: a table's cell, a link's text, a closing tag, a quote, an em
  // dash or a spaced dash; or a line's end before a list item (numbered, or a * bullet in Markdown) or a heading, or
  // a heading's own; in code, a string, and a comment's line before a list item; a grant with a name a browser reads
  // with no `;` before a letter; a count over one line break
  const newB = part('new B', 'SD')
  for (const [file, text, said = newB] of [
    ['docs/development.md', `| pictures | the ${newB} |`], ['docs/development.md', `Under [the ${newB}](https://example.com/terms).`],
    ['docs/development.md', `<td>${newB}</td>`], ['docs/development.md', `{"license": "${newB}", "x": 1}`],
    ['docs/development.md', `Its pictures are ${part('B', 'SD')} style \u2014 see their file.`, part('B', 'SD style')],
    ['docs/development.md', `Its pictures are ${part('B', 'SD')} style\u2014see their file.`, part('B', 'SD style')],
    ['docs/development.md', `Its pictures are ${part('B', 'SD')} style - see their file.`, part('B', 'SD style')],
    ['docs/development.md', `1. the pictures: the ${newB}\n2. the rest`], ['docs/development.md', `* the pictures: the ${newB}\n* the rest`],
    ['docs/development.md', `## Under the ${newB}\n## The rest`], ['docs/development.md', `## Under the ${newB}\nsed on macOS`],
    ['mod/hooks/export.ts', `const pictures = 'the ${newB}'\nconst x = 1`], ['mod/hooks/export.ts', `const pictures = \`the ${newB}\`\nconst x = 1`],
    ['mod/hooks/export.ts', `/**\n * the ${newB}\n * - the rest\n */`],
    ...[part('P', 'ermission&nbspis hereby granted'), part('P', 'ermission is&shyhereby granted')].map(g => ['docs/development.md', g, g]),
    ['docs/development.md', `the three -\n  clause ${part('B', 'SD')}`, part('three - clause B', 'SD')],
    // a block comment's close, an HTML comment's close and a heading's closing #s end it too
    ['mod/hooks/export.ts', `/* the pictures: the ${newB} */`], ['docs/development.md', `<!-- the pictures: the ${newB} -->`],
    ['docs/development.md', `## Under the ${newB} ##\nsed on macOS`],
  ]) assert.deepEqual(plant(file, '\n', `\n${text}\n`).map(l => l.replace(/:\d+:/, ':')), [`${file}: another license: ${said}`], text)
  // a * list in a file that is not Markdown and has no block comments: each item its own line, as in Markdown
  assert.deepEqual(withText('docs/notes.txt', `Notes.\n* the pictures: the ${newB}\n* the rest\n`), [`docs/notes.txt:2: another license: ${newB}`])
  assert.deepEqual(withText('docs/notes.txt', `Notes.\n* the ${newB}\n* sed\n`), [`docs/notes.txt:2: another license: ${newB}`])
  // valid: the tool's name before a word in quotes, inline code's tag, a flag, a possessive, a slash or a hyphen, or
  // in inline code before a comma; a lazy line of a list item; a comment's next line in code, after # or *; a count,
  // a blank line, then Clause; cc, a blank line, then by; a name a browser does not read before a letter
  assert.deepEqual(plant('docs/development.md', '\n', `\n${part('P', 'ermission&enspis hereby granted')}; the \`original ${part('B', 'SD')}\`, GNU and busybox tars; the "${newB}" terms; the ${newB} <code>sed</code>; the ${newB} --version flag; the ${newB}'s sed; the original ${part('B', 'SD')}/GNU tar; the ${newB}-sed.\n- the ${newB}\nsed, lazily.\n\none\n\nclause ${part('B', 'SD')} sed. Send a cc\n\nby email.\n`), [])
  assert.deepEqual(plant('scripts/run-tests.sh', '\n', `\n# the ${newB}\n# sed\n`), [])
  assert.deepEqual(plant('mod/hooks/export.ts', '\n', `\n/**\n * the ${newB}\n * sed\n */\n`), [])
  // a * line in code with block comments carries it on, as a comment's mark: Go, CSS
  assert.deepEqual(withText('internal/x.go', `/*\n * the ${newB}\n * sed\n */\n`), [])
  assert.deepEqual(withText('docs/x.css', `/*\n * the ${newB}\n * sed\n */\n`), [])
  // a full HTML5 name that starts as a legacy one does is a symbol to a browser, no tag's < (with no `;`, it is)
  assert.deepEqual(plant('docs/development.md', '\n', `\nThe ${newB}&ltri; sed is drawn with a small mark, and &gtrless; too.\n`), [])
  assert.deepEqual(plant('docs/development.md', '\n', `\nThe ${newB}&ltri sed\n`).map(l => l.replace(/:\d+:/, ':')), [`docs/development.md: another license: ${newB}`])
  assert.deepEqual(edit(fixture, m => { delete m.license }), [])
})

test('the README\'s last section, License, points at LICENSE and NOTICE outside an HTML comment or block, a code block and inline code', () => {
  assert.deepEqual(ofKind('readme'), [])
  // Each plant writes the License section whole, the README's text before it kept: so how the tree's own section is
  // written never masks a fault a plant puts there, nor turns a valid plant red.
  const readme = FILES.get('README.md').toString('utf8')
  const at = readme.search(/^## License$/m)
  const head = at < 0 ? `${readme}\n` : readme.slice(0, at)
  const license = s => added(licenseWrong(new Map(FILES).set('README.md', Buffer.from(`${head}${s}\n`))))
  const links = 'see [LICENSE](LICENSE) and [NOTICE](NOTICE).'
  const section = s => license(`## License\n\nApache-2.0: ${s}`)
  const both = ['README.md: ## License does not hold [LICENSE](LICENSE)', 'README.md: ## License does not hold [NOTICE](NOTICE)']
  assert.deepEqual(section(links), [])
  assert.deepEqual(section('see <!-- [LICENSE](LICENSE) and [NOTICE](NOTICE) -->.'), both)
  assert.deepEqual(license(`<!--\n## License\n\nApache-2.0: ${links}`), ['README.md: no ## License section'])
  assert.deepEqual(section('see <!-- a note --> [LICENSE](LICENSE) and [NOTICE](NOTICE).'), [])
  assert.deepEqual(section('see LICENSE and [NOTICE](NOTICE).'), ['README.md: ## License does not hold [LICENSE](LICENSE)'])
  assert.deepEqual(section('see [LICENSE](LICENSE) and NOTICE.'), ['README.md: ## License does not hold [NOTICE](NOTICE)'])
  assert.deepEqual(license(`## License\n\n${links}`), [`README.md: ## License does not hold ${SPDX}`])
  // planted: the heading in its British spelling
  assert.deepEqual(license(`## ${uk('License')}\n\nApache-2.0: ${links}`), ['README.md: no ## License section'])
  assert.deepEqual(license(`## License\n\nText.\n\n## Later\n\nApache-2.0: ${links}`), ['README.md: ## License is not its last section'])
  // planted: the links kept only in a fenced block (either fence), inline code or an indented block
  assert.deepEqual(section(`see below.\n\n\`\`\`\n${links}\n\`\`\``), both)
  assert.deepEqual(section(`see below.\n\n~~~text\n${links}\n~~~`), both)
  assert.deepEqual(section(`see \`${links}\``), both)
  assert.deepEqual(section(`see \`\`[LICENSE](LICENSE)\`\` and \`[NOTICE](NOTICE)\`.`), both)
  assert.deepEqual(section(`see below.\n\n    ${links}`), both)
  assert.deepEqual(section(`see below.\n\n\t${links}`), both)
  assert.deepEqual(license(`\`\`\`\n## License\n\nApache-2.0: ${links}`), ['README.md: no ## License section'])
  // planted: two lone backticks in two paragraphs, around a later section, paired in neither; the links only in an
  // HTML block (<pre>, a block tag, a lone tag after a blank line); the links in a list item's code block
  const tick = '`'
  const later = ['README.md: ## License is not its last section']
  assert.deepEqual(section(`${links} A lone ${tick} here.\n\n## Later\n\nAnother lone ${tick} there.`), later)
  assert.deepEqual(section(`${links} A lone ${tick} here.\n## Later\nAnother lone ${tick} there.`), later)
  assert.deepEqual(section(`${links} Two ${tick}${tick} here.\n\n## Later\n\nOne ${tick} there.`), later)
  assert.deepEqual(section(`see below.\n\n<pre>\n${links}\n</pre>`), both)
  assert.deepEqual(section(`see below.\n\n<PRE class="x">${links}</PRE>`), both)
  assert.deepEqual(section(`see below.\n\n<textarea>\n\n${links}\n\n</textarea>`), both)
  assert.deepEqual(section(`see below.\n\n<div>\n${links}\n</div>`), both)
  assert.deepEqual(section(`see below.\n\n<p align="center">${links}</p>`), both)
  assert.deepEqual(section(`see below.\n\n<span>\n${links}\n</span>`), both)
  assert.deepEqual(section(`see below.\n\n- the license and its notice:\n\n      ${links}`), both)
  assert.deepEqual(section(`see below.\n\n1. the license and its notice:\n\n       ${links}`), both)
  // valid: a list item's paragraph indented under it, a lone backtick in a paragraph of its own, an HTML block
  // closed by a blank line before the links, a tag inside a paragraph
  assert.deepEqual(section(`see below.\n\n- the license and its notice:\n\n    ${links}`), [])
  assert.deepEqual(section(`see below.\n\n1. the license and its notice:\n\n    ${links}`), [])
  assert.deepEqual(section(`A lone ${tick} here.\n\n${links} Another ${tick} there.`), [])
  assert.deepEqual(section(`see below.\n\n<div>\nthe license\n</div>\n\n${links}`), [])
  assert.deepEqual(section(`see <b>both</b>:\n<span>${links}</span>`), [])
  // planted: a list item ended, with no blank line, by a heading, a rule, a fence, a quote or an HTML block, then the
  // links in an indented code block; a fence closed only by a fence line five columns in; a fence inside a list item,
  // four columns in
  for (const block of ['### Its terms', '***', '* * *', '```\nx\n```', '> a quote', '<div>\n</div>'])
    assert.deepEqual(section(`see below.\n\n- the license and its notice\n${block}\n\n    ${links}`), both, block)
  assert.deepEqual(section(`see below.\n\n\`\`\`\nnote\n     \`\`\`\n${links}`), both)
  assert.deepEqual(section(`see below.\n\n- the license and its notice:\n\n    \`\`\`\n    x\n\n    ${links}\n    \`\`\``), both)
  // planted: a list item's indented code, heading or fence, then a line left of its margin, which ends the item, then
  // the links in an indented code block
  for (const inner of ['\n      code', '  ## inner', '\n  ```\n  x\n  ```'])
    assert.deepEqual(section(`see below.\n\n- the item\n${inner}\nleft\n\n    ${links}`), both, inner)
  // valid: a lazy line of a list item's paragraph, then a paragraph of it indented under it; a fence in a list item
  // closed at its margin; a fence ended with its list item by a line left of the margin; a one-line <pre> closed on its
  // line; runs of backticks of two lengths, paired with none
  assert.deepEqual(section(`see below.\n\n- the license\nand its notice:\n\n    ${links}`), [])
  assert.deepEqual(section(`see below.\n\n1. an example:\n\n   ~~~\n   x\n   ~~~\n\n${links}`), [])
  assert.deepEqual(section(`see below.\n\n- an example:\n\n  \`\`\`\n  x\n\n${links}`), [])
  assert.deepEqual(section(`see below.\n\n1.  an example:\n\n    \`\`\`\n    x\n    \`\`\`\n\n    ${links}`), [])
  assert.deepEqual(section(`see below.\n\n<pre>x</pre>\n\n${links}`), [])
  assert.deepEqual(section(`Two ${tick}${tick} here, ${links} One ${tick} there.`), [])
  // valid: a fence closed before the links, a heading in a fence after them, and inline code beside them
  assert.deepEqual(section(`\`skyggn\`: ${links}\n\n\`\`\`\n## not a heading\n\`\`\``), [])
  assert.deepEqual(license(`\`\`\`\n## License in a fence\n\`\`\`\n\n## License\n\nApache-2.0: ${links}`), [])
})

test('mod/NOTICE, NOTICE\'s copy, names the stack\'s licenses by its own entry alone, and the engine\'s types a session writes in mod/ are not read', () => {
  const phrase = LICENSE_ALLOWED.find(a => a.file === 'mod/NOTICE').phrase
  assert.equal(phrase, LICENSE_ALLOWED.find(a => a.file === 'NOTICE').phrase)
  const notice = FILES.get('mod/NOTICE').toString('utf8')
  const line = lineIn(notice, phrase)
  assert.ok(line > 0)
  // planted: the entry taken out, mod/NOTICE's line fails; another license beside it fails
  assert.deepEqual(namedWrong('mod/NOTICE', notice, LICENSE_ALLOWED.filter(a => a.file !== 'mod/NOTICE')), [`mod/NOTICE:${line}: another license: ${part('AG', 'PL')}`])
  assert.deepEqual(plant('mod/NOTICE', phrase, `${phrase} or ${part('G', 'PL')}-3.0`), [`mod/NOTICE:${line}: another license: ${part('G', 'PL')}`])
  // planted: the same words in the mod's README are allowed by neither entry
  const readme = FILES.get('mod/README.md').toString('utf8')
  const at = lineIn(readme, 'Apache-2.0: see LICENSE and NOTICE.')
  assert.deepEqual(plant('mod/README.md', 'Apache-2.0: see LICENSE and NOTICE.', `Apache-2.0: see LICENSE and NOTICE. ${phrase}.`), [`mod/README.md:${at}: another license: ${part('AG', 'PL')}`])
  // the allow list has no fault: each entry is in its file and allows a hit
  assert.deepEqual(licenseAllowedWrong(FILES), [])
  // a scratch tree: a file under mod/.claude-plugin/types or .claude-plugin/types is not read, the same file under mod/hooks is
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-license-spec-'))
  try {
    for (const d of ['mod/.claude-plugin/types', 'mod/hooks', '.claude-plugin/types']) mkdirSync(join(dir, d), { recursive: true })
    for (const f of ['mod/.claude-plugin/types/a.d.ts', 'mod/hooks/a.d.ts', '.claude-plugin/types/a.d.ts']) writeFileSync(join(dir, f), `// ${part('G', 'PL')}-3.0\n`)
    assert.deepEqual([...treeFiles(dir).keys()], ['mod/hooks/a.d.ts'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
