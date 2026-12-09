#!/usr/bin/env node
// Rewrites tests/snapshots/trees.ts from what the tests drew. Review the diff before keeping it.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FILE = join(ROOT, 'tests/snapshots/trees.ts')
const run = spawnSync(process.env.SKYGGN_CLAUDE || 'claude', ['plugin', 'test', ROOT], { encoding: 'utf8', maxBuffer: 1 << 28 })
const log = `${run.stdout}\n${run.stderr}`
const found = new Map([...log.matchAll(/^SKYGGN-SNAPSHOT (\S+) (.+)$/gm)].map(m => [m[1], JSON.parse(m[2])]))

const old = readFileSync(FILE, 'utf8')
const kept = new Map([...old.matchAll(/^ {2}"([^"]+)": (".*"),$/gm)].map(m => [m[1], JSON.parse(m[2])]))
for (const [name, tree] of found) kept.set(name, tree)
const body = [...kept.keys()].sort().map(name => `  ${JSON.stringify(name)}: ${JSON.stringify(kept.get(name))},`).join('\n')
writeFileSync(FILE, `// Approved drawings, one per view. Written by scripts/update-snapshots.mjs: review the diff.\nexport const TREES: Record<string, string> = {\n${body}\n}\n`)
console.log(found.size ? `updated: ${[...found.keys()].join(', ')}` : 'nothing to update')
