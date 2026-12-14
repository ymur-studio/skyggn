import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { STEPS } from '../../mod/hooks/scenarios.ts'
import { SESSION_STEPS, isRunning, lastCall, sayAndReport, wordsOf } from '../lib/agents.mjs'

// The pane as a real terminal drew it, from the two approved captures. The agent checks read
// their own panes with the same two readers, so rows that change shape fail here, with no
// engine to start.
const paneOf = name => readFileSync(new URL(`../../tests/terminal/${name}.txt`, import.meta.url), 'utf8').split('\n[band]')[0]
const MIXED = paneOf('demo-mixed')
const OPEN = paneOf('demo-row-open')

test('a row is read as running by the mark it starts with', () => {
  assert.equal(isRunning(OPEN, 'Plan the migration'), true)
  // Set in under the agent that spawned it, a row starts with its mark all the same.
  assert.equal(isRunning(OPEN, 'Check schema drift'), true)
  assert.equal(isRunning(MIXED, 'nightly'), true)
})

test('a quiet, failed or finished row is not running, and neither is a name no row holds', () => {
  assert.equal(isRunning(MIXED, 'Draft release notes'), false)
  assert.equal(isRunning(MIXED, 'Run test suite'), false)
  assert.equal(isRunning(OPEN, 'Scan indexes'), false)
  assert.equal(isRunning(OPEN, 'fake worker'), false)
  // A line an opened row unfolds holds words too, and is no row.
  assert.match(OPEN, /^ +Plan · background/m)
  assert.equal(isRunning(OPEN, 'background'), false)
})

test('an opened row names its last call, and a pane with no row open names none', () => {
  assert.equal(lastCall(OPEN), 'Agent  Check schema drift')
  assert.equal(lastCall(MIXED), '')
  // A worker as the checks see it: before its first call, and in it.
  assert.equal(lastCall('● ▾ fake worker    2 tok  3s\n    ▸ last  -\n'), '')
  assert.equal(lastCall('● ▾ fake worker    2 tok 25s\n    ▸ last  Bash  sleep 24\n    context 2 · out 1\n'), 'Bash  sleep 24')
  // A call still open says how long it has run, which is no part of the call.
  assert.equal(lastCall('● ▾ fake worker    2 tok 25s\n    ▸ now  Bash  sleep 24 · 3s\n'), 'Bash  sleep 24')
  assert.equal(lastCall('● ▾ fake worker    2 tok 25s\n    ▸ now  Bash  sleep 24 · 1h02m\n'), 'Bash  sleep 24')
})

test('an opened row\'s words are read by the word before them', () => {
  const pane = '● ▾ fake worker    2 tok  3s\n    asked  SKYGGN-WORKER work\n    said  SKYGGN-SAID reading\n    general-purpose · background\n'
  assert.equal(wordsOf(pane, 'asked'), 'SKYGGN-WORKER work')
  assert.equal(wordsOf(pane, 'said'), 'SKYGGN-SAID reading')
  assert.equal(wordsOf(pane, 'found'), '')
  // The demo's opened row, as a real terminal drew it.
  assert.match(wordsOf(OPEN, 'asked'), /^Plan the move to Postgres/)
})

test('the worker that speaks writes a line with its call, then reports', () => {
  const first = sayAndReport({ answers: 0 })
  assert.equal(first.stop, 'tool_use')
  assert.match(first.blocks[0].text, /^SKYGGN-SAID /)
  assert.equal(first.blocks[1].type, 'tool_use')
  const last = sayAndReport({ answers: 1 })
  assert.equal(last.stop, 'end_turn')
  assert.match(last.blocks[0].text, /^SKYGGN-REPORT .*\n/)
})

// A real-agents step on no session's list would be left with no proof when its session broke
// before reaching it, and so read as skipped.
test('every real-agents step is on the list of one session, and no list holds anything else', () => {
  const real = STEPS.filter(step => step.needs === 'real-agents').map(step => step.id)
  assert.deepEqual(Object.values(SESSION_STEPS).flat().sort(), real.sort())
})
