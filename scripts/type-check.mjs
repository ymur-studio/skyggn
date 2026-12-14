#!/usr/bin/env node
// The type-check, for scripts/ci.sh: runs tsc, keeps what it said in .ci/tsc.log, and prints
// the stage it comes to as `status<TAB>why`.
//
//   node scripts/type-check.mjs <the engine's version> [log file]
//
// The log file is .ci/tsc.log unless named; a failure's why names the one written.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { typeCheckStage, typesBuild } from './lib/typecheck.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const TYPES = join(ROOT, '.claude-plugin/types')
const TSC = join(ROOT, 'node_modules/.bin/tsc')
const LOG = process.argv[3] || join(ROOT, '.ci/tsc.log')

// With no engine types, the stage is skipped under SKYGGN_SKIP_TERMINAL=1 (exactly 1, as ci.sh reads
// it): the check that would lay them was left out, as on a fresh clone's quick run. Otherwise it fails.
function stage() {
  if (!existsSync(TYPES)) {
    return process.env.SKYGGN_SKIP_TERMINAL === '1'
      ? { status: 'skipped', why: 'no engine types: the repository root has not been loaded here; run without SKYGGN_SKIP_TERMINAL, or load the repository root once, so its .claude-plugin/types is laid' }
      : { status: 'failed', why: 'no engine types: run the terminal check, or load the repository root once, so its .claude-plugin/types is laid' }
  }
  if (!existsSync(TSC)) return { status: 'failed', why: 'run npm install first' }
  const run = spawnSync(TSC, ['-p', ROOT, '--noEmit'], { encoding: 'utf8' })
  mkdirSync(dirname(LOG), { recursive: true })
  writeFileSync(LOG, `${run.stdout ?? ''}${run.stderr ?? ''}`)
  const signed = join(TYPES, 'claude-code/index.d.ts')
  const types = existsSync(signed) ? typesBuild(readFileSync(signed, 'utf8').slice(0, 200)) : ''
  return typeCheckStage({ engine: process.argv[2] ?? '', types, isClean: run.status === 0, log: process.argv[3] || '.ci/tsc.log' })
}

const { status, why } = stage()
console.log(`${status}\t${why}`)
