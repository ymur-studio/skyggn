#!/usr/bin/env node
// Proves background tasks on the real engine with no real model. A scripted fake model asks for
// two background shells, one that succeeds and one that fails, and the pane must show how each
// ended. Then, in a session of its own, it asks for two monitors. One reports a line and waits:
// the pane must show it still running after that line arrived. The other says nothing until
// its deadline: the pane must then show it as stopped. Claude Code really runs them all. Costs
// no tokens: the fake key can't reach a paid API.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { markOf, openTasksFold, tasksFold, verdict } from './lib/background.mjs'
import { bashInBackground, monitor, sse } from './lib/fake-model.mjs'
import { startSession, toolsMissing, wait } from './lib/session.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, '.ci')
const FLAGS = ['--permission-mode', 'default', '--allowedTools', 'Bash,Monitor']
mkdirSync(OUT, { recursive: true })

function finish(result) {
  writeFileSync(join(OUT, 'background.json'), JSON.stringify(result, null, 2))
  console.log(`background check: ${result.status}${result.why ? `: ${result.why}` : ''}`)
  process.exit(result.status === 'failed' ? 1 : 0)
}

const missing = toolsMissing()
if (missing) finish({ status: 'skipped', why: missing })

// Whatever breaks outside a proof ends the check as failed, with its reason. Left alone it
// would end the script with the last run's result still on disk, and its session still up.
let live
process.on('uncaughtException', err => {
  try {
    live?.close()
  } catch {}
  finish({ status: 'failed', why: `the check itself broke: ${String(err?.message ?? err)}` })
})

// Answers as the model would: `blocks` to the main loop's first request, 'ok' to every other.
function fakeModel(blocks) {
  const state = { asked: false, seen: [] }
  const answer = (req, body, res) => {
    if (!req.url.startsWith('/v1/messages') || req.url.includes('count_tokens')) {
      res.writeHead(503).end('{}')
      return
    }
    const parsed = JSON.parse(body)
    state.seen.push(JSON.stringify(parsed.messages?.at(-1) ?? {}))
    const isMainLoop = (parsed.tools ?? []).some(t => t.name === 'Bash')
    if (isMainLoop && !state.asked) {
      state.asked = true
      sse(res, blocks, 'tool_use')
    } else sse(res, [{ type: 'text', text: 'ok' }], 'end_turn')
  }
  return { state, answer }
}

// One proof, in a session of its own with the pane open. Whatever goes wrong fails that proof,
// and the next one still runs. Its requests are kept in .ci under `name`.
async function prove(name, blocks, body) {
  const model = fakeModel(blocks)
  let session
  let result
  try {
    session = live = await startSession(ROOT, model.answer, FLAGS)
    await session.type('/skyggn')
    await session.until(s => /No agents yet|skyggn/.test(s), 10000, 'the pane')
    await wait(800)
    await session.type('go')
    result = await body(session, model.state)
  } catch (err) {
    result = { status: 'failed', why: String(err.message ?? err) }
  } finally {
    writeFileSync(join(OUT, `${name}.requests.txt`), model.state.seen.map(m => m.slice(0, 1500)).join('\n\n'))
    // A session that will not tidy up has still proved what it proved.
    try {
      session?.close()
    } catch (err) {
      console.log(`could not tidy up after a session: ${String(err.message ?? err)}`)
    }
    live = undefined
  }
  return result
}

async function shells(session) {
  const during = await session.until(s => /background tasks \(2\)/.test(s), 15000, 'the tasks to show')
  writeFileSync(join(OUT, 'background.during.txt'), during)
  // Both have ended once neither row runs. One that ended well goes behind the tasks' fold, as does
  // one that ended with no word of how; one that failed stays a row.
  await session.until(s => markOf(s, 'job that succeeds') !== '●' && markOf(s, 'job that fails') !== '●' && tasksFold(s) !== undefined, 25000, 'both tasks to end')
  await wait(500)
  const folded = session.capture()
  writeFileSync(join(OUT, 'background.folded.txt'), folded)
  if (markOf(folded, 'job that fails') !== '✕') return { status: 'failed', why: 'the failed shell showed as ended with no outcome: the notification did not arrive' }
  if (tasksFold(folded).count !== 1 || tasksFold(folded).isOpen || markOf(folded, 'job that succeeds') !== '') {
    return { status: 'failed', why: 'the shell that ended well was not behind the tasks\' fold, shut, beside the failed one\'s row: see .ci/background.folded.txt' }
  }
  const final = await openTasksFold(session, 1)
  writeFileSync(join(OUT, 'background.after.txt'), final)
  return markOf(final, 'job that succeeds') === '✓' && markOf(final, 'job that fails') === '✕'
    ? { status: 'passed', why: 'a real background shell, asked for by a fake model, showed running, then ✕ as a row and ✓ behind the tasks\' fold from the engine\'s notifications, and a real press opened the fold on it' }
    : { status: 'failed', why: 'the opened fold did not show the shell that ended well as ✓: see .ci/background.after.txt' }
}

// The line the monitor reports. Its command spells the line in two halves, so the whole of it
// can only reach the model as the monitor's event, never as the call that started it.
const LINE = 'skyggn-first-line'
const WATCH = "echo skyggn-first-''line; sleep 30"

async function watch(session, state) {
  await session.until(s => markOf(s, 'slow watch') !== '', 15000, 'the monitor to show')
  const deadline = Date.now() + 20000
  while (!state.seen.some(m => m.includes(LINE))) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for the monitor's first line to reach the model. Last screen:\n${session.capture()}`)
    await wait(200)
  }
  // A running task's row is drawn again every second.
  await wait(1500)
  const screen = await session.until(s => markOf(s, 'slow watch') !== '', 5000, 'the monitor\'s row')
  writeFileSync(join(OUT, 'background.monitor.txt'), screen)
  if (markOf(screen, 'slow watch') !== '●') {
    return { status: 'failed', why: 'a real monitor showed as ended once its first line arrived, while it was still running: see .ci/background.monitor.txt' }
  }
  // The engine says a deadline was reached in one more event, with no status. A monitor that was
  // stopped goes behind the tasks' fold, so its row is read once a real press has opened it.
  if (markOf(screen, 'brief watch') === '') return { status: 'failed', why: 'the monitor with a deadline never showed as a row: see .ci/background.monitor.txt' }
  const ended = await session.until(s => markOf(s, 'brief watch') !== '●', 20000, 'the monitor past its deadline to end')
  const after = tasksFold(ended) ? await openTasksFold(session, 1) : ended
  writeFileSync(join(OUT, 'background.monitor.after.txt'), after)
  return markOf(after, 'brief watch') === '■'
    ? { status: 'passed', why: 'a real monitor, asked for by a fake model, still showed as running after its first line arrived, and one that reached its deadline showed as stopped, behind the tasks\' fold a real press opened' }
    : { status: 'failed', why: 'a real monitor that reached its deadline did not show as stopped: the engine\'s notice of it was not read. See .ci/background.monitor.after.txt' }
}

const proofs = {
  shells: await prove('background', [bashInBackground('toolu_ok', 'sleep 2', 'job that succeeds'), bashInBackground('toolu_bad', 'sleep 4; exit 3', 'job that fails')], shells),
  monitor: await prove('background.monitor', [monitor('toolu_watch', WATCH, 'slow watch'), monitor('toolu_brief', 'sleep 30', 'brief watch', 5000)], watch),
}
for (const [name, proof] of Object.entries(proofs)) console.log(`${proof.status.padEnd(7)} ${name}: ${proof.why.split('\n')[0]}`)
finish(verdict(proofs))
