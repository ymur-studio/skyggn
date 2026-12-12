import assert from 'node:assert/strict'
import { test } from 'node:test'

import { markOf, openTasksFold, tasksFold, verdict } from '../lib/background.mjs'
import { pressUntil } from '../lib/session.mjs'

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

// A stand-in session over a pane whose tasks' fold a click opens: the press is the session's own,
// pressUntil, with short bounds. A click opens the fold `drawMs` later, when `lands` says it takes;
// with `gone`, the fold's line is gone from the pane once a click has come.
const SHUT = paneScreen('  ▸ finished (2)  clear', 'background tasks (2)', '  ▸ finished (2)  clear')
const OPEN = paneScreen('  ▸ finished (2)  clear', 'background tasks (2)', '  ▾ finished (2)  clear', '□ own shell a shell  3s')
const GONE = paneScreen('  ▸ finished (2)  clear', 'background tasks (2)', '□ own shell a shell  3s')
function foldSession({ start = SHUT, drawMs = 0, lands = () => true, gone = false } = {}) {
  const clicks = []
  const opened = []
  const presses = []
  const capture = () => {
    if (gone && clicks.length) return GONE
    if (start === OPEN) return OPEN
    return opened.filter(at => Date.now() - at >= drawMs).length % 2 ? OPEN : SHUT
  }
  return {
    clicks,
    presses,
    capture,
    click: async (column, row) => {
      clicks.push([column, row])
      if (lands(clicks.length)) opened.push(Date.now())
    },
    until: async (ok, ms, what) => {
      const end = Date.now() + ms
      for (;;) {
        const screen = capture()
        if (ok(screen)) return screen
        if (Date.now() > end) throw new Error(`timed out waiting for ${what}`)
        await new Promise(done => setTimeout(done, 10))
      }
    },
    press: (words, shown, what, options) => {
      presses.push({ words, ...options })
      return pressUntil({ press: options.at, capture, shown, words, what, still: 0, ms: 300, every: 10, ...options })
    },
  }
}

test("the tasks' fold is opened by the session's press on its own line, and an open one is left alone", async () => {
  const session = foldSession()
  assert.equal(await openTasksFold(session, 2), OPEN)
  // the third screen row is the tasks' line: the agents' one of the same words, on the first row, is not pressed
  assert.deepEqual(session.clicks, [[[...SHUT.split('\n')[2].slice(0, SHUT.split('\n')[2].lastIndexOf('finished (2)'))].length + 2, 3]])
  // the press is the shared one, and says how a press that did not land leaves the screen: the fold shut
  assert.equal(session.presses.length, 1)
  assert.equal(session.presses[0].words, 'finished (2)')
  assert.equal(session.presses[0].lost(SHUT), true)
  assert.equal(session.presses[0].lost(OPEN), false)
  assert.equal(session.presses[0].lost(GONE), false)
  const already = foldSession({ start: OPEN })
  assert.equal(await openTasksFold(already, 2), OPEN)
  assert.deepEqual([already.clicks, already.presses], [[], []])
  // a fold that never holds the count asked for is a timeout that says so
  await assert.rejects(openTasksFold(foldSession(), 3, 100), /the tasks' fold to hold 3/)
})

test("a press on the tasks' fold that did not land is made again while the fold reads shut, and one whose fold went fails at once", async () => {
  // the first click is lost: a second comes once the bound has passed, and opens it
  const lost = foldSession({ lands: n => n === 2 })
  const from = Date.now()
  assert.equal(await openTasksFold(lost, 2), OPEN)
  assert.equal(lost.clicks.length, 2)
  assert.ok(Date.now() - from >= 300, 'clicked again before the bound')
  // a late draw is waited for, not clicked over
  const late = foldSession({ drawMs: 200 })
  assert.equal(await openTasksFold(late, 2), OPEN)
  assert.equal(late.clicks.length, 1)
  // a fold no click opens fails at the last of its tries
  const never = foldSession({ lands: () => false })
  await assert.rejects(openTasksFold(never, 2), /^Error: pressing finished \(2\) never showed the tasks' fold to open at a press/)
  assert.equal(never.clicks.length, 3)
  // a pane whose fold line went at the click reads as neither open nor shut: no second click
  const gone = foldSession({ gone: true, lands: () => false })
  await assert.rejects(openTasksFold(gone, 2, 200), /showed neither the tasks' fold to open at a press nor the screen before the press/)
  assert.equal(gone.clicks.length, 1)
})
