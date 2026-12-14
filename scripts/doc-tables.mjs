#!/usr/bin/env node
// Writes the tables the pages hold that are made from the code (scripts/lib/doc-tables.mjs): in each
// Markdown page that ships, only what lies between `<!-- doc-tables:NAME -->` and
// `<!-- /doc-tables:NAME -->`; and the whole files a block held there gives (the levels' pictures).
// Run it after a change to what a block is made from; scripts/specs/doc-tables.spec.mjs holds each
// block and file equal to it. It prints each page that holds a block and each file, written or
// unchanged, and writes nothing while any page has a marker it cannot read.
//
//   node scripts/doc-tables.mjs              writes the pages and files in place
//   node scripts/doc-tables.mjs --to <dir>   writes each page that holds a block, and each file, to
//                                            <dir>, at its path in the repo; a page already there is
//                                            the one read

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { filesOf, fill, madeOf, markersOf, pagesOf } from './lib/doc-tables.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const at = args.indexOf('--to')
if (args.length && !(at === 0 && args.length === 2)) {
  console.error('usage: node scripts/doc-tables.mjs [--to <dir>]')
  process.exit(2)
}
const to = at === 0 ? resolve(args[1]) : root

const pages = pagesOf(root).map(page => {
  const there = join(to, page)
  const from = existsSync(there) ? there : join(root, page)
  return { page, file: there, text: readFileSync(from, 'utf8') }
}).filter(p => markersOf(p.text).blocks.length || markersOf(p.text).wrong.length)

const named = [...new Set(pages.flatMap(p => markersOf(p.text).blocks.map(b => b.name)))]
const made = madeOf(root, named)
const done = pages.map(p => ({ ...p, ...fill(p.text, made) }))
const wrong = done.flatMap(p => p.wrong.map(w => `${p.page}: ${w}`))
if (wrong.length) {
  for (const w of wrong) console.error(w)
  console.error('nothing written')
  process.exit(1)
}
if (!done.length) console.log('no page holds a block')
const files = Object.entries(filesOf(root, named)).map(([path, text]) => ({ file: join(to, path), text }))
for (const p of [...done, ...files]) {
  if (existsSync(p.file) && readFileSync(p.file, 'utf8') === p.text) console.log(`${p.file}: unchanged`)
  else {
    mkdirSync(dirname(p.file), { recursive: true })
    writeFileSync(p.file, p.text)
    console.log(`${p.file}: written`)
  }
}
