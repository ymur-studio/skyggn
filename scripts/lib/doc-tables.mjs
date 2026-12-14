// The tables a page holds that are made from the code: each between a line `<!-- doc-tables:NAME -->`
// and a line `<!-- /doc-tables:NAME -->`, with one blank line inside each marker. Only what lies between
// the two markers is the generator's (scripts/doc-tables.mjs); the rest of the page is written by hand.
// Each block is one module under scripts/lib/doc-tables/, giving `name`, `read(root)` (the code or
// data it is made from) and `make(data)` (its Markdown, pure), and may give `files(data)` (whole files it
// writes beside the pages, by path: { path: text }, pure). Pure but for the reads of the repo's files.
//
//   BLOCKS                    the blocks by name
//   pagesOf(root)             the Markdown pages that ship, relative to root: those at the root, in
//                             docs/ and in docs/agents/
//   markersOf(text)           { blocks: [{ name, start, end }], wrong: [...] }: the blocks a page holds by
//                             their marker lines (0-based), and each marker that is not one of a pair; a
//                             marker in the page's code (fenced, indented or a code span) is its text
//   madeOf(root, names)       { name: markdown } for each name, made from the tree at root
//   filesOf(root, names)      { path: text }: the whole files of each named block that gives them
//   filesWrong(root, files)   each such file at root that is not what the generator makes of the code
//   fill(text, made)          the page with each block's inside written again: { text, wrong }
//   blocksWrong(pages, made)  each page's marker that is not one of a pair, each name no block has,
//                             and each block whose inside is not what the generator makes of the code

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as commands from './doc-tables/commands.mjs'
import * as gcxVariables from './doc-tables/gcx-variables.mjs'
import * as reachLevels from './doc-tables/reach-levels.mjs'
import * as settings from './doc-tables/settings.mjs'

export const BLOCKS = Object.fromEntries([commands, settings, gcxVariables, reachLevels].map(b => [b.name, b]))

export function pagesOf(root) {
  const md = dir => (existsSync(join(root, dir)) ? readdirSync(join(root, dir)).filter(f => f.endsWith('.md')).sort().map(f => (dir ? `${dir}/${f}` : f)) : [])
  return [...md(''), ...md('docs'), ...md('docs/agents')]
}

// A marker line: the whole line, as written here. A line that begins a comment naming doc-tables any other
// way is a marker this cannot read. The page's code is its text, never a marker: a fenced block, a line
// indented by four spaces or a tab, and a code span (a run of backticks to the next run of as many).
const MARKER = /^<!-- (\/?)doc-tables:([a-z][a-z0-9-]*) -->$/
const LOOSE = /<!--\s*\/?\s*doc-tables\b/
const INDENTED = /^(?: {4}|\t)/
const withoutSpans = line => line.replace(/(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g, '')

export function markersOf(text) {
  const lines = text.split('\n')
  const blocks = []
  const wrong = []
  let open = null
  let fence = null
  lines.forEach((line, i) => {
    const f = line.match(/^ *(```+|~~~+)/)
    if (f) { if (!fence) fence = f[1]; else if (line.trim().startsWith(fence)) fence = null; return }
    if (fence || INDENTED.test(line)) return
    const m = line.match(MARKER)
    if (!m) { if (LOOSE.test(withoutSpans(line))) wrong.push(`line ${i + 1}: a doc-tables marker this cannot read: ${line.trim()}`); return }
    const [, end, name] = m
    if (!end) {
      if (open) wrong.push(`line ${open.start + 1}: <!-- doc-tables:${open.name} --> has no end before another block begins`)
      open = { name, start: i }
    } else if (!open) wrong.push(`line ${i + 1}: <!-- /doc-tables:${name} --> ends no block`)
    else if (open.name !== name) { wrong.push(`line ${i + 1}: <!-- /doc-tables:${name} --> ends the block ${open.name}`); open = null }
    else { blocks.push({ ...open, end: i }); open = null }
  })
  if (open) wrong.push(`line ${open.start + 1}: <!-- doc-tables:${open.name} --> has no end`)
  if (fence) wrong.push('a code fence that is not closed')
  const seen = new Set()
  for (const b of blocks) {
    if (seen.has(b.name)) wrong.push(`line ${b.start + 1}: the block ${b.name} a second time`)
    seen.add(b.name)
  }
  return { blocks, wrong }
}

export function madeOf(root, names = Object.keys(BLOCKS)) {
  return Object.fromEntries(names.filter(n => BLOCKS[n]).map(n => [n, BLOCKS[n].make(BLOCKS[n].read(root))]))
}

export function filesOf(root, names = Object.keys(BLOCKS)) {
  return Object.assign({}, ...names.filter(n => BLOCKS[n]?.files).map(n => BLOCKS[n].files(BLOCKS[n].read(root))))
}

export function filesWrong(root, files) {
  return Object.entries(files).flatMap(([path, text]) => {
    const there = join(root, path)
    if (!existsSync(there)) return [`${path}: no such file; node scripts/doc-tables.mjs writes it`]
    return readFileSync(there, 'utf8') === text ? [] : [`${path} is not what node scripts/doc-tables.mjs makes of the code`]
  })
}

// A block's inside as the generator writes it: a blank line, its Markdown, a blank line.
const inside = md => ['', ...md.split('\n'), '']

export function fill(text, made) {
  const { blocks, wrong } = markersOf(text)
  for (const b of blocks) if (!(b.name in made)) wrong.push(`line ${b.start + 1}: no block is named ${b.name}`)
  if (wrong.length) return { text, wrong }
  const lines = text.split('\n')
  for (const b of [...blocks].reverse()) lines.splice(b.start + 1, b.end - b.start - 1, ...inside(made[b.name]))
  return { text: lines.join('\n'), wrong: [] }
}

export function blocksWrong(pages, made) {
  const out = []
  for (const [page, text] of Object.entries(pages)) {
    const { blocks, wrong } = markersOf(text)
    out.push(...wrong.map(w => `${page}: ${w}`))
    const lines = text.split('\n')
    for (const b of blocks) {
      if (!(b.name in made)) { out.push(`${page}: line ${b.start + 1}: no block is named ${b.name}`); continue }
      if (lines.slice(b.start + 1, b.end).join('\n') !== inside(made[b.name]).join('\n')) out.push(`${page}: the block ${b.name} is not what node scripts/doc-tables.mjs makes of the code`)
    }
  }
  return out
}
