import assert from 'node:assert/strict'
import { test } from 'node:test'

import { markOf, openTasksFold, tasksFold, verdict } from '../lib/background.mjs'

// A real capture, cut down: a monitor's row turned □ at its first line, while the transcript
// beside it shows the call that started it after a bullet.
const ENDED_EARLY = [
  ' ▐▛███▛█   Claude Code v2.1.318                                       │demo: off ▾',
  '                                                                      │background tasks (1)  clear',
  '❯ go                                                                  │□ slow watch monitor 0s',
  '                                                                      │what do these mean?  skyggn 0.3.1',
  '● Monitor(slow watch)                                                 │',
  '  ⎿  Monitor started · task ba3bwy5lp · timeout 60s                   │',
  '◈ 0 live ✓0 · 0 tok · open                                        [-] │',
  '──────────────────────────────────────────────────────────────────────────────────────────────',
  '❯ ',
  '  ⏸ manual mode on · 1 monitor · ← for agents · ↓ to manage',
].join('\n')

const AT_THE_DEADLINE = [
  '                                                                      │background tasks (2)  clear',
  '❯ go                                                                  │■ brief watch monitor 5s',
  '                                                                      │● slow watch monitor 5s stop',
  '● Monitor(slow watch)                                                 │what do these mean?  skyggn 0.3.1',
  '● Monitor(brief watch)                                                │',
].join('\n')

test('a row is read from the pane, never from the transcript beside it', () => {
  assert.equal(markOf(ENDED_EARLY, 'slow watch'), '□')
  assert.equal(markOf(AT_THE_DEADLINE, 'slow watch'), '●')
  assert.equal(markOf(AT_THE_DEADLINE, 'brief watch'), '■')
})

test('a task with no row in the pane has no mark', () => {
  assert.equal(markOf(ENDED_EARLY, 'brief watch'), '')
  assert.equal(markOf('● Monitor(slow watch)\n❯ ', 'slow watch'), '')
  // The status line beneath the prompt has no bar, and is not the pane.
  assert.equal(markOf(ENDED_EARLY, 'monitor · ←'), '')
})

test('one failed proof fails the check, and its reason is the one given', () => {
  const proofs = { shells: { status: 'passed', why: 'shells ended' }, monitor: { status: 'failed', why: 'the row flipped' } }
  assert.deepEqual(verdict(proofs), { status: 'failed', why: 'the row flipped', proofs })
})

test('when every proof passed, the check says what each proved', () => {
  const proofs = { shells: { status: 'passed', why: 'shells ended' }, monitor: { status: 'passed', why: 'the row stayed' } }
  assert.deepEqual(verdict(proofs), { status: 'passed', why: 'shells ended; the row stayed', proofs })
})

// The pane's side of a screen, as the checks capture it: the transcript, a bar, the pane.
const paneScreen = (...rows) => rows.map(row => `● job that succeeds   │${row}`).join('\n')

test("the tasks' fold is read from under the tasks' heading, never the agents' line above it", () => {
  assert.equal(tasksFold(paneScreen('◈ skyggn', 'No agents yet.')), undefined)
  assert.equal(tasksFold(paneScreen('background tasks (2)', '✕ job that fails shell  4s')), undefined)
  assert.deepEqual(tasksFold(paneScreen('background tasks (2)', '✕ job that fails shell  4s', '  ▸ finished (1)  clear')), { isOpen: false, count: 1, words: 'finished (1)' })
  assert.deepEqual(tasksFold(paneScreen('background tasks (12)', '  ▾ finished (12)  clear', '✓ job that succeeds shell  2s')), { isOpen: true, count: 12, words: 'finished (12)' })
  // the agents' finished line stands above the heading and is theirs
  assert.equal(tasksFold(paneScreen('  ▸ finished (3)  clear', 'background tasks (1)', '● npm run dev shell  2s')), undefined)
  assert.deepEqual(tasksFold(paneScreen('  ▾ finished (3)  clear', 'background tasks (2)', '  ▸ finished (2)  clear')), { isOpen: false, count: 2, words: 'finished (2)' })
  // a line of the same words in the transcript, left of the bar, is not the pane's
  assert.equal(tasksFold('background tasks (2)\n  ▸ finished (2)  clear │◈ skyggn'), undefined)
})

test("the tasks' fold is opened by a press on its own line, and an open one is left alone", async () => {
  const shut = paneScreen('  ▸ finished (2)  clear', 'background tasks (2)', '  ▸ finished (2)  clear')
  const open = paneScreen('  ▸ finished (2)  clear', 'background tasks (2)', '  ▾ finished (2)  clear', '□ own shell a shell  3s')
  const stub = screens => {
    const clicks = []
    let at = 0
    return {
      clicks,
      click: async (column, row) => { clicks.push([column, row]); at = Math.min(at + 1, screens.length - 1) },
      until: async (ok, _ms, what) => { if (!ok(screens[at])) throw new Error(`timed out waiting for ${what}`); return screens[at] },
    }
  }
  const session = stub([shut, open])
  assert.equal(await openTasksFold(session, 2), open)
  // the third screen row is the tasks' line: the agents' one of the same words, on the first row, is not pressed
  assert.equal(session.clicks.length, 1)
  assert.equal(session.clicks[0][1], 3)
  assert.equal(session.clicks[0][0], [...shut.split('\n')[2].slice(0, shut.split('\n')[2].lastIndexOf('finished (2)'))].length + 2)
  const already = stub([open])
  assert.equal(await openTasksFold(already, 2), open)
  assert.equal(already.clicks.length, 0)
  // a fold that never holds the count asked for is a timeout that says so
  await assert.rejects(openTasksFold(stub([shut]), 3), /the tasks' fold to hold 3/)
  // and one that a press does not open says that
  await assert.rejects(openTasksFold(stub([shut, shut]), 2), /the tasks' fold to open at a press/)
})
