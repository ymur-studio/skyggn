#!/usr/bin/env node
// Proves, on the real engine with a scripted fake model, how the pane reads a workflow once the
// engine has said all it will of it: its agents given up, or answered throttled, and tried again,
// the workflow stopped from Claude Code's own /workflows screen or from the pane, its script
// failed, and one of two stopped while the other works on. Each needs the engine's own workflows
// and a model that answers on cue, so these are no steps of the walkthrough. Costs no tokens:
// the fake key can't reach a paid API.
//
//   node scripts/workflow-check.mjs             every session, as many at a time as the machine carries
//                                               (atOnce), into .ci/workflows.json
//   node scripts/workflow-check.mjs <session>   that one alone, its proof on the last line it prints
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { MAIN, fakeModel, launchWorkflow } from './lib/agents.mjs'
import { markOf, openTasksFold } from './lib/background.mjs'
import { PRESS_MS, SHORT_PRESS_MS, paneOf, startSession, toolsMissing, wait } from './lib/session.mjs'
import { NAME, OTHER, SESSIONS, STALL_MS, WORKFLOWS, atOnce, inTurns, launchOf, outcome, pickedOn, runRow, scriptOf, worker, workflowsScreen } from './lib/workflows.mjs'

const SELF = fileURLToPath(import.meta.url)
const ROOT = join(dirname(SELF), '..')
const OUT = join(ROOT, '.ci')
const FLAGS = ['--permission-mode', 'default', '--allowedTools', 'Bash,Agent,Workflow']
// The longest session is over in under a minute. One still going after this long is ended.
const LIMIT_MS = 180000
const only = process.argv[2]
mkdirSync(OUT, { recursive: true })

const pane = paneOf
const reads = (row, mark, control) => row?.mark === mark && row.control === control
const WHERE = { screen: '/workflows', pane: 'the pane' }
const BOTH = ['one', 'two']

// A workflow's row opened by a click on its mark and name, so its one control stands under it and is
// read with the row: the folded row carries none. `ms` bounds the press (pressUntil).
async function openRow(s, name, ms = PRESS_MS) {
  await s.until(x => runRow(x, name) !== null, 40000, `${name}'s row`)
  await s.press(`⟁ ${name.slice(0, 4)}`, x => runRow(x, name)?.isOpen === true, `${name}'s row opened`, { lost: x => runRow(x, name)?.isOpen === false, ms })
}

// Watches the screen until `isOver`, a look every 300 ms. Each look must pass `holds`. One that
// does not is given a second: a screen caught between two draws can read as anything. Hands
// back how many looks held.
async function watch(s, holds, isOver, ms, what) {
  const deadline = Date.now() + ms
  let held = 0
  let missed = 0
  for (;;) {
    if (isOver()) return held
    const screen = s.capture()
    if (holds(screen)) {
      held++
      missed = 0
    } else if (++missed > 1) throw new Error(`${what}. Screen:\n${screen}`)
    if (Date.now() > deadline) throw new Error(`timed out watching: ${what}. Last screen:\n${screen}`)
    await wait(300)
  }
}

// Both agents given up by the engine and tried again: every agent the pane knows of has ended,
// and the second tries are at work, under ids no spawn named.
async function untilTriedAgain(s, model) {
  await s.until(x => runRow(x, NAME)?.agents === 2, 40000, 'both agents on the workflow\'s row')
  await s.until(x => BOTH.every(who => model.state.tries[who] >= 2) && runRow(x, NAME)?.ended === 2, 60000, 'both agents given up and tried again')
  // The last agent cut short and its second try's request are heard a moment apart, in either
  // order: the row is read once both have been.
  await wait(1500)
  if (!reads(runRow(s.capture(), NAME), '●', 'stop all')) throw new Error(`with both second tries at work, the row did not read ● with stop all. Screen:\n${s.capture()}`)
}

// How long Claude Code's own workflows screen is given to open, or to show what a key did there.
const SCREEN_MS = 30000

// What the screen plainly shows (workflowsScreen): a look that shows the workflows screen open, or
// two looks a second apart that agree while the screen itself changed between them, which shows
// Claude Code drawing and so reading its keys (a workflow at work ticks its seconds). A screen that
// does neither in six looks, five seconds, or one that reads as none of the three, is null.
async function plainly(s) {
  let shot = s.capture()
  let before = workflowsScreen(shot)
  for (let looks = 0; looks < 5; looks++) {
    await wait(1000)
    const next = s.capture()
    const now = workflowsScreen(next)
    if (now === 'open' || (now === before && next !== shot)) return now
    before = now
    shot = next
  }
  return null
}

// Claude Code's own workflows screen, opened by typing its line. The typed line is made again only
// once it plainly did not land: Enter alone while the prompt still holds the line, the line again at
// an empty prompt with no such screen. A screen that opens late takes the keys typed into it (on its
// list `s` saves and Enter opens the picked workflow, on a workflow's own screen `r` starts an agent
// again), so the move is made only on what plainly shows, at once after its second look.
async function openWorkflows(s) {
  const open = x => workflowsScreen(x) === 'open'
  await s.type(WORKFLOWS)
  try {
    await s.until(open, SCREEN_MS, 'Claude Code\'s own workflows screen')
    return
  } catch {}
  const shows = await plainly(s)
  if (shows === 'open') return
  if (shows === 'typed') s.keys('Enter')
  else if (shows === 'gone') await s.type(WORKFLOWS)
  else throw new Error(`Claude Code's own workflows screen did not open, and the screen did not plainly show an empty prompt or ${WORKFLOWS} in it. Screen:\n${s.capture()}`)
  try {
    await s.until(open, SCREEN_MS, 'Claude Code\'s own workflows screen')
  } catch {
    throw new Error(`${WORKFLOWS} ${shows === 'typed' ? 'entered' : 'typed'} twice, and Claude Code's own workflows screen never opened. Last screen:\n${s.capture()}`)
  }
}

// A stop from the pane, or from Claude Code's own /workflows screen. Where that lists more than one
// workflow, the one named is picked first.
async function stopFrom(s, where, name = NAME) {
  if (where === 'pane') {
    await s.press('stop all', x => /yes, stop/.test(pane(x)), 'the question', { lost: x => pane(x).includes('[ stop all ]') })
    await s.press('yes, stop', x => !/yes, stop/.test(pane(x)), 'the question answered', { lost: x => /yes, stop/.test(pane(x)) })
    return
  }
  await openWorkflows(s)
  // The list says `x to stop`. A workflow's own screen says `x stop workflow`, and on newer
  // builds `x to stop workflow`.
  if (!/x to stop(?! workflow)/.test(s.capture())) {
    s.keys('x')
    await s.until(x => /stopped/.test(x), SCREEN_MS, 'the workflow to stop')
    s.keys('Escape')
    return
  }
  // A move is waited for until the screen shows it, and is made again only once it plainly did not land.
  for (let moves = 0; pickedOn(s.capture())?.name !== name; moves++) {
    if (moves > 4) throw new Error(`the workflows screen never picked ${name}. Screen:\n${s.capture()}`)
    const from = pickedOn(s.capture())?.name
    s.keys('Down')
    await s.until(x => ![undefined, from].includes(pickedOn(x)?.name), PRESS_MS, 'the workflows screen to move down').catch(() => {})
  }
  s.keys('x')
  await s.until(x => pickedOn(x)?.name === name && pickedOn(x)?.mark !== '●', SCREEN_MS, `${name} to stop`)
  s.keys('Escape')
}

// After a stop the row reads ■ with clear, and stays so, and whatever was at work for the
// workflow asks for nothing more. A loop still alive would ask again within three seconds.
async function untilStopped(s, model) {
  await s.until(x => reads(runRow(x, NAME), '■', 'clear'), 15000, 'the row to read ■ with clear')
  const before = model.state.workerRequests
  await wait(5000)
  if (model.state.workerRequests !== before) throw new Error('the workflow\'s agents kept working after the stop')
  if (!reads(runRow(s.capture(), NAME), '■', 'clear')) throw new Error(`the row did not stay ■ with clear. Screen:\n${s.capture()}`)
}

// The engine gives both agents up and tries them again, and the second tries work to their end.
function retried() {
  const plan = worker({ isGivenUp: true, naps: 4 })
  let answered = 0
  const model = fakeModel(launchOf(scriptOf({ stallMs: STALL_MS })), {
    worker: request => {
      const said = plan(request)
      if (said?.stop === 'end_turn') answered++
      return said
    },
  })
  const body = async s => {
    await untilTriedAgain(s, model)
    // From here to the second tries' last answers no agent the pane knows of runs, and the
    // workflow is at work all the same.
    const isAtWork = x => runRow(x, NAME)?.ended === 2 && reads(runRow(x, NAME), '●', 'stop all')
    const held = await watch(s, isAtWork, () => answered >= 2, 60000, 'while the second tries worked, the row did not read ● with stop all')
    if (held < 5) throw new Error(`the second tries were seen at work for ${held} looks only`)
    // Its end is the engine's own word of it: done, though both agents the pane knows of were cut short.
    await s.until(x => reads(runRow(x, NAME), '✓', 'clear'), 15000, 'the row to read ✓ with clear once the second tries had answered')
    await wait(1500)
    if (!reads(runRow(s.capture(), NAME), '✓', 'clear')) throw new Error(`the row did not stay ✓ with clear. Screen:\n${s.capture()}`)
    return 'two agents the engine gave up and tried again left their workflow ● with stop all while the second tries worked, and it ended ✓ with clear'
  }
  return { model, body }
}

// The same workflow, stopped while both second tries work.
function stoppedRetried(where) {
  const model = fakeModel(launchOf(scriptOf({ stallMs: STALL_MS })), { worker: worker({ isGivenUp: true }) })
  const body = async s => {
    await untilTriedAgain(s, model)
    await stopFrom(s, where)
    await untilStopped(s, model)
    return `stopped from ${WHERE[where]} with both agents tried again, the workflow read ■ with clear and nothing worked on`
  }
  return { model, body }
}

// A workflow whose two agents each start a background shell of their own and work on, stopped.
// The shells sleep for a time no other process on the machine does, so they can be counted:
// pgrep prints a line for each.
function stoppedWithShells(where) {
  const command = `sleep 311.${process.pid}`
  const running = `^${command.replace('.', '\\.')}$`
  const alive = () => (spawnSync('pgrep', ['-f', running], { encoding: 'utf8' }).stdout ?? '').split('\n').filter(Boolean).length
  const model = fakeModel(launchWorkflow, { worker: worker({ shell: command }) })
  const marks = screen => BOTH.map(who => markOf(screen, `own shell ${who}`)).join('')
  const body = async s => {
    await s.until(x => runRow(x, NAME)?.agents === 2 && marks(x) === '●●', 40000, 'the workflow at work and each agent\'s own shell running')
    if (alive() !== 2) throw new Error(`each agent's shell should be running, and ${alive()} of the 2 are`)
    // The agents work on beside their shells.
    await wait(2000)
    await stopFrom(s, where)
    // The shells ended with no word of how, so both stand behind the tasks' fold: a real press opens it.
    await s.until(x => reads(runRow(x, NAME), '■', 'clear'), 15000, 'the row to read ■ with clear')
    await openTasksFold(s, 2)
    await s.until(x => reads(runRow(x, NAME), '■', 'clear') && marks(x) === '□□', 15000, 'the row to read ■ with clear and each shell □')
    for (let tries = 0; tries < 20 && alive() > 0; tries++) await wait(250)
    if (alive() > 0) throw new Error(`${alive()} of the agents' shells still ran after the stop`)
    await untilStopped(s, model)
    if (marks(s.capture()) !== '□□') throw new Error(`the shells did not stay □. Screen:\n${s.capture()}`)
    return `stopped from ${WHERE[where]}, a workflow at work read ■ with clear, and each agent's own shell □ with its process gone`
  }
  return { model, body, tidy: () => spawnSync('pkill', ['-f', running]) }
}

// A workflow whose script fails once its one agent has answered: only the engine's word of the
// workflow's own end says so. Its agent naps five times, so the workflow is at work for about ten
// seconds from its row on, and its row is opened with a short bound: a lost press is made again
// while the row can still be seen at work.
function failed() {
  const model = fakeModel(launchOf(scriptOf({ fails: true })), { worker: worker({ naps: 5 }) })
  const body = async s => {
    await s.until(x => reads(runRow(x, NAME), '●', 'stop all'), 40000, 'the workflow at work')
    await s.until(x => runRow(x, NAME)?.ended === 1 && reads(runRow(x, NAME), '✕', 'clear'), 30000, 'the row to read ✕ with clear')
    await wait(1500)
    if (!reads(runRow(s.capture(), NAME), '✕', 'clear')) throw new Error(`the row did not stay ✕ with clear. Screen:\n${s.capture()}`)
    return 'a workflow whose script failed after its one agent had answered read ✕ with clear'
  }
  return { model, body, pressMs: SHORT_PRESS_MS }
}

// Two workflows at once, one stopped from /workflows. Then, for the ten seconds in which a loop no
// spawn named that asks could be taken for its second try, the other works on: the stopped one
// must stay ■ with clear, the other ● with stop all, and whatever worked for the stopped one
// must ask for nothing more. `asks` counts the requests made for each.
async function stoppedBeside(s, asks, what) {
  await stopFrom(s, 'screen', NAME)
  await s.until(x => reads(runRow(x, NAME), '■', 'clear'), 15000, 'the stopped workflow to read ■ with clear')
  const [stopped, other] = [asks.stopped, asks.other]
  const until = Date.now() + 10000
  await watch(s, x => reads(runRow(x, NAME), '■', 'clear') && reads(runRow(x, OTHER), '●', 'stop all'), () => Date.now() > until, 15000, `while ${what}, the stopped workflow did not stay ■ with clear, or the other ● with stop all`)
  if (asks.other - other < 3) throw new Error(`the other workflow asked ${asks.other - other} times only in those ten seconds`)
  if (asks.stopped !== stopped) throw new Error('the stopped workflow\'s agents kept working after the stop')
}

// The other starts agent after agent, each with one short nap: each new agent's first request is
// heard before its spawn lands, as a second try's would be.
function besideNewAgents() {
  const [steady, quick] = [worker(), worker({ naps: 1, seconds: 1 })]
  const asks = { stopped: 0, other: 0 }
  const model = fakeModel([launchOf(scriptOf()), launchOf(scriptOf({ name: OTHER, oneByOne: 60 }), 'toolu_workflow_other')], {
    worker: request => {
      const isOther = request.who.startsWith('next')
      asks[isOther ? 'other' : 'stopped']++
      return (isOther ? quick : steady)(request)
    },
  })
  const body = async s => {
    await s.until(x => runRow(x, NAME)?.agents === 2 && runRow(x, OTHER)?.agents >= 3, 40000, 'both workflows at work, the other on its third agent')
    await openRow(s, OTHER)
    const before = runRow(s.capture(), OTHER)?.agents ?? 0
    await stoppedBeside(s, asks, 'the other workflow started agents')
    const started = (runRow(s.capture(), OTHER)?.agents ?? 0) - before
    if (started < 5) throw new Error(`the other workflow started ${started} agents only from the stop on`)
    return `stopped from /workflows while another workflow started ${started} agents one after another, a workflow read ■ with clear, and the other ● with stop all`
  }
  return { model, body }
}

// Each has its one agent given up and tried again, and the other's second try works on.
function besideSecondTry() {
  const plan = worker({ isGivenUp: true })
  const asks = { stopped: 0, other: 0 }
  const model = fakeModel([launchOf(scriptOf({ agents: ['one'], stallMs: STALL_MS })), launchOf(scriptOf({ name: OTHER, agents: ['other'], stallMs: STALL_MS }), 'toolu_workflow_other')], {
    worker: request => {
      asks[request.who === 'other' ? 'other' : 'stopped']++
      return plan(request)
    },
  })
  const body = async s => {
    await s.until(x => runRow(x, NAME)?.agents === 1 && runRow(x, OTHER)?.agents === 1, 40000, 'both workflows on their rows')
    await openRow(s, OTHER)
    await s.until(x => model.state.tries.one >= 2 && model.state.tries.other >= 2 && runRow(x, NAME)?.ended === 1 && runRow(x, OTHER)?.ended === 1, 60000, 'both agents given up and tried again')
    await wait(1500)
    for (const name of [NAME, OTHER]) if (!reads(runRow(s.capture(), name), '●', 'stop all')) throw new Error(`with its second try at work, ${name} did not read ● with stop all. Screen:\n${s.capture()}`)
    await stoppedBeside(s, asks, 'the other\'s second try worked')
    return 'stopped from /workflows while another workflow\'s second try worked, a workflow read ■ with clear, and the other ● with stop all'
  }
  return { model, body }
}

// The one agent's answer comes throttled: it is done, and the engine waits 45 s, then tries it
// again under an id no spawn names. The workflow is at work all the while, and is stopped from
// /workflows while that second try works.
function stoppedThrottled() {
  const model = fakeModel(launchOf(scriptOf({ agents: ['one'], stallMs: STALL_MS })), { worker: worker({ isThrottled: true }) })
  const body = async s => {
    await s.until(x => runRow(x, NAME)?.ended === 1, 40000, 'the agent\'s throttled answer on the workflow\'s row')
    await watch(s, x => reads(runRow(x, NAME), '●', 'stop all'), () => model.state.tries.one >= 2, 70000, 'while the engine waited to try the agent again, the row did not read ● with stop all')
    // Two of the second try's naps.
    await wait(4000)
    if (!reads(runRow(s.capture(), NAME), '●', 'stop all')) throw new Error(`with the second try at work, the row did not read ● with stop all. Screen:\n${s.capture()}`)
    await stopFrom(s, 'screen')
    await untilStopped(s, model)
    return 'stopped from /workflows while the engine tried an agent again after a throttled answer, the workflow read ■ with clear and nothing worked on'
  }
  return { model, body }
}

const SESSION = {
  retried,
  'screen-retried': () => stoppedRetried('screen'),
  'pane-retried': () => stoppedRetried('pane'),
  'screen-shells': () => stoppedWithShells('screen'),
  'pane-shells': () => stoppedWithShells('pane'),
  failed,
  'beside-new-agents': besideNewAgents,
  'beside-second-try': besideSecondTry,
  'screen-throttled': stoppedThrottled,
}

// One session, with the pane open, the workflow launched and its row opened. Whatever goes wrong
// fails its proof, and the screen it failed on is kept in .ci.
async function prove(name) {
  const { model, body, tidy, pressMs } = SESSION[name]()
  let s
  try {
    s = await startSession(ROOT, model.answer, FLAGS)
    await s.openPane()
    await s.type(`${MAIN} go`)
    await openRow(s, NAME, pressMs)
    return { status: 'passed', why: await body(s) }
  } catch (err) {
    const why = String(err.message ?? err)
    let screen = ''
    try {
      screen = s?.capture() ?? ''
    } catch {}
    writeFileSync(join(OUT, `workflows.${name}.txt`), `${why}\n\n${screen}`)
    return { status: 'failed', why: `${why.split('\n')[0].replace(/\.? (Last screen|Screen):$/i, '')}: see .ci/workflows.${name}.txt` }
  } finally {
    // A session that will not tidy up has still proved what it proved.
    try {
      s?.close()
    } catch (err) {
      console.error(`could not tidy up after ${name}: ${String(err.message ?? err)}`)
    }
    tidy?.()
  }
}

// A session in a process of its own: its tmux server is named after its process, so sessions
// side by side need one each. Its time limit counts from its own start. Its proof is the last line
// it prints.
function apart(name) {
  return new Promise(done => {
    const child = spawn(process.execPath, [SELF, name], { stdio: ['ignore', 'pipe', 'inherit'] })
    let printed = ''
    child.stdout.on('data', chunk => {
      printed += chunk
    })
    // Past the limit its screen is taken away, which ends whatever it waits for.
    const limit = setTimeout(() => {
      spawnSync('tmux', ['-L', `skyggn-ci-${child.pid}`, 'kill-server'])
      setTimeout(() => child.kill('SIGKILL'), 10000).unref()
    }, LIMIT_MS)
    child.on('close', () => {
      clearTimeout(limit)
      let proof
      try {
        proof = JSON.parse(printed.trim().split('\n').pop())
      } catch {
        proof = { status: 'failed', why: 'its session ended without a result' }
      }
      console.log(`${String(proof.status).padEnd(7)} ${name}: ${proof.why}`)
      done(proof)
    })
  })
}

// Two of the sessions count processes, which takes pgrep.
const missing = toolsMissing() || (spawnSync('pgrep', ['-f', '^skyggn no such process$']).error ? 'pgrep is not installed' : '')

if (only) {
  if (!Object.hasOwn(SESSION, only)) {
    console.error(`No session called ${only}. Try: ${SESSIONS.join(', ')}.`)
    process.exit(2)
  }
  const proof = missing ? { status: 'skipped', why: missing } : await prove(only)
  console.log(JSON.stringify(proof))
  process.exit(proof.status === 'failed' ? 1 : 0)
}

const result = missing ? { status: 'skipped', why: missing } : outcome(await inTurns(SESSIONS, atOnce(availableParallelism()), apart))
writeFileSync(join(OUT, 'workflows.json'), JSON.stringify(result, null, 2))
console.log(`workflow check: ${result.status}${result.why ? `: ${result.why}` : ''}`)
process.exit(result.status === 'failed' ? 1 : 0)
