#!/usr/bin/env node
// Writes docs/what-leaves.md, the page of what leaves this machine for a remote, from the contract
// and the panels' needs (scripts/lib/what-leaves.mjs). The page is never edited by hand: run this
// after a change to either, and scripts/specs/what-leaves.spec.mjs holds the page equal to them.
//
//   node scripts/what-leaves.mjs              writes docs/what-leaves.md
//   node scripts/what-leaves.mjs --to <file>  writes the page to that file instead

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readContract } from './lib/grafana.mjs'
import { PAGE, PANEL_NEEDS, whatLeaves } from './lib/what-leaves.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const at = args.indexOf('--to')
if (args.length && !(at === 0 && args.length === 2)) {
  console.error('usage: node scripts/what-leaves.mjs [--to <file>]')
  process.exit(2)
}
const file = at === 0 ? resolve(args[1]) : join(root, PAGE)
const text = whatLeaves(readContract(root), PANEL_NEEDS)
if (existsSync(file) && readFileSync(file, 'utf8') === text) console.log(`${file}: unchanged`)
else {
  writeFileSync(file, text)
  console.log(`${file}: written`)
}
