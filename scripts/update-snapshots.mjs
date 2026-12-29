#!/usr/bin/env node
// Rewrites tests/snapshots/trees.ts from what tests/snapshots.test.tsx drew, the one test file that prints a
// snapshot line. Review the diff before keeping it. scripts/run-tests.sh runs that file, under its cap and with
// its throwaway config. A run that did not end whole writes nothing: a part of the drawings would look like all.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { run, stopOnSignals } from './lib/child.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FILE = join(ROOT, 'tests/snapshots/trees.ts')
const TEST = 'snapshots.test.tsx'
const unchanged = why => `tests/snapshots/trees.ts is left as it was: ${why}`

const WORK = mkdtempSync(join(tmpdir(), 'skyggn-snapshots-'))
process.on('exit', () => rmSync(WORK, { recursive: true, force: true }))
let isStopped = false
stopOnSignals(signal => { isStopped = true; return unchanged(`stopped by ${signal}`) })
const env = { ...process.env, SRC: ROOT, TESTS: join(ROOT, 'tests'), WORK, OUT: WORK }
// ten minutes is far past what the one file takes: a run that hangs is ended, with its whole group
const ended = await run('bash', [join(ROOT, 'scripts/run-tests.sh'), TEST], { env, ms: 600_000 })
// at a signal the stop says its own line and exits: nothing more is done here
if (isStopped) await new Promise(() => {})
let log = ''
try { log = readFileSync(join(WORK, `${TEST}.log`), 'utf8') } catch {}
// run-tests.sh's line for the file: `snapshots.test.tsx exit=1 pass=110 fail=6`
const line = ended.stdout.split('\n').find(l => l.startsWith(`${TEST} exit=`)) ?? ''
// Failing tests exit 1 and are the daily case. The runner's last line alone proves no whole run: it prints one
// for a file that did not load or whose process died too, with no result of a snapshot test.
const isWhole = !(ended.code > 1) && / exit=[01] /.test(line) && /^Ran \d+ tests? across /m.test(log) && /^\((?:pass|fail)\) snapshot /m.test(log)
if (!isWhole) {
  const said = ended.error ? `bash did not start (${ended.error.code})` : ended.code > 1 && ended.stderr.trim().split('\n').pop()
  console.error(unchanged(said || `the run did not end whole: ${line || 'it gave no exit code'} (scripts/run-tests.sh ${TEST} shows more)`))
  process.exit(1)
}
const found = new Map([...log.matchAll(/^SKYGGN-SNAPSHOT (\S+) (.+)$/gm)].map(m => [m[1], JSON.parse(m[2])]))

const old = readFileSync(FILE, 'utf8')
const kept = new Map([...old.matchAll(/^ {2}"([^"]+)": (".*"),$/gm)].map(m => [m[1], JSON.parse(m[2])]))
for (const [name, tree] of found) kept.set(name, tree)
const body = [...kept.keys()].sort().map(name => `  ${JSON.stringify(name)}: ${JSON.stringify(kept.get(name))},`).join('\n')
writeFileSync(FILE, `// Approved drawings, one per view. Written by scripts/update-snapshots.mjs: review the diff.\nexport const TREES: Record<string, string> = {\n${body}\n}\n`)
console.log(found.size ? `updated: ${[...found.keys()].join(', ')}` : 'nothing to update')
