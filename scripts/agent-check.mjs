#!/usr/bin/env node
// Runs the real-agent steps on the real engine with a scripted fake model, pressing the pane's
// real buttons. Costs no tokens. It proves the path from the mod through the engine, not how a
// real model behaves, so CI reports these apart from steps a test kit validated.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { AFTER, DRAFT, MAIN, NOTE, PING, REPORT, SAID, SESSION_STEPS, WORKER, fakeModel, isRunning, lastCall, launchAgent, launchWorkflow, sayAndReport, wordsOf } from './lib/agents.mjs'
import { SHORT_PRESS_MS, paneOf, startSession, toolsMissing, wait } from './lib/session.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, '.ci')
const FLAGS = ['--permission-mode', 'default', '--allowedTools', 'Bash,Agent,Workflow']
const only = process.argv[2]
mkdirSync(OUT, { recursive: true })

const proofs = {}
const prove = (step, status, why) => {
  proofs[step] = { status, why }
  console.log(`${status.padEnd(7)} ${step}: ${why}`)
}
const pane = paneOf
const left = screen => screen.split('\n').map(line => line.split('│')[0]).join('\n')

// How the pane reads before a press of a row's name, a button or a fold: what a lost press leaves.
const folded = words => x => pane(x).includes(`▸ ${words}`)
const button = words => x => pane(x).includes(`[ ${words} ]`)

// One step: its failure is recorded with the screen, and the next step still runs.
async function step(id, session, body) {
  try {
    prove(id, 'passed', await body())
  } catch (err) {
    prove(id, 'failed', String(err.message ?? err).split('\n')[0])
    writeFileSync(join(OUT, `agents.${id}.txt`), `${err.message}\n\n${session.capture()}`)
  }
}

async function agentSession() {
  const model = fakeModel(launchAgent)
  const s = await startSession(ROOT, model.answer, FLAGS)
  try {
    await s.openPane()
    await s.type(`${MAIN} go`)
    await step('real-band-live', s, async () => {
      const screen = await s.until(x => /fake w/.test(pane(x)) && /◈ 1 agent live/.test(left(x)), 20000, 'the row and the band')
      if (/DEMO/.test(screen)) throw new Error('a real agent showed DEMO')
      return 'a real subagent showed in the band and the pane with no DEMO label'
    })
    await s.press('fake w', x => /message/.test(pane(x)), 'the open row', { lost: folded('fake w') })
    await step('real-message', s, async () => {
      await s.press('message', x => /send|message to/.test(pane(x)), 'the message box', { lost: button('message') })
      // No click into the box: it must take the keys itself, or this text reaches the main model.
      await wait(600)
      await s.type(PING)
      const deadline = Date.now() + 15000
      while (!model.state.pinged && Date.now() < deadline) await wait(200)
      await wait(1500)
      if (model.state.leaked) throw new Error('the message went to the main session')
      if (!model.state.pinged) throw new Error('the message never reached the agent\'s next request')
      // The keyboard must come back, or the next prompt goes nowhere.
      await s.type(AFTER)
      const back = Date.now() + 6000
      while (!model.state.promptBack && Date.now() < back) await wait(200)
      if (!model.state.promptBack) throw new Error('after sending, the next prompt did not reach the main session')
      return 'text typed after pressing message reached the agent and not the main session, and the next prompt went to the main session'
    })
    await step('real-message-draft', s, async () => {
      // A half-typed prompt: the engine will not hand the pane the keys, so the box must say so.
      s.keys('-l', DRAFT)
      await s.until(x => left(x).includes(DRAFT), 10000, 'the draft in the prompt')
      await s.press('message', x => /click here to type/.test(pane(x)), 'the box saying to click it', { lost: button('message') })
      await s.press('click here to type', x => /⏎ send/.test(pane(x)), 'the box to take the keys', { lost: x => /click here to type/.test(pane(x)) })
      await s.type(NOTE)
      const deadline = Date.now() + 15000
      while (!model.state.noted && Date.now() < deadline) await wait(200)
      await wait(1500)
      if (model.state.noteLeaked || model.state.draftLeaked) throw new Error('words typed with a draft in the prompt went to the main session')
      if (!model.state.noted) throw new Error('the message never reached the agent\'s next request')
      if (!left(s.capture()).includes(DRAFT)) throw new Error('the draft left the prompt')
      return 'with a draft in the prompt the box said to click it, and a click took the keys: the message reached the agent, and the draft stayed in the prompt, unsent'
    })
    await step('real-stop', s, async () => {
      await s.press('stop', x => /yes, stop/.test(pane(x)), 'the question', { lost: button('stop') })
      await s.press('yes, stop', x => /finished \(1\)|■/.test(pane(x)), 'the row to end', { lost: x => /yes, stop/.test(pane(x)), ms: 15000 })
      await wait(3000)
      const before = model.state.workerRequests
      await wait(5000)
      if (model.state.workerRequests !== before) throw new Error('the agent kept working after the stop')
      return 'stop ended the agent: its row left the live list and its requests ceased'
    })
  } finally {
    s.close()
  }
}

// A worker that writes a line as it starts a call, then hands back a report of two lines.
async function wordsSession() {
  const model = fakeModel(launchAgent, { worker: sayAndReport })
  const s = await startSession(ROOT, model.answer, FLAGS)
  try {
    await s.openPane()
    await s.type(`${MAIN} go`)
    await step('real-words', s, async () => {
      await s.until(x => /fake w/.test(pane(x)), 20000, 'the row')
      // The worker ends within about eight seconds: a lost press is made again well before.
      await s.press('fake w', x => /asked /.test(pane(x)), 'the open row', { lost: folded('fake w'), ms: SHORT_PRESS_MS })
      const live = await s.until(x => wordsOf(pane(x), 'said').startsWith(SAID), 15000, 'what the worker said')
      if (wordsOf(pane(live), 'asked') !== `${WORKER} work`) throw new Error(`the row did not say what the worker was asked. Screen:\n${live}`)
      await s.until(x => /finished \(1\)/.test(pane(x)), 25000, 'the worker to finish')
      await s.press('finished (1)', x => /found /.test(pane(x)), 'its report', { lost: folded('finished (1)') })
      const ended = s.capture()
      // The dock cuts the line, not the report.
      if (!wordsOf(pane(ended), 'found').startsWith(`${REPORT} all`)) throw new Error(`the row did not say what the worker found. Screen:\n${ended}`)
      if (!pane(ended).includes('second line of it')) throw new Error(`the report lost its second line. Screen:\n${ended}`)
      return 'a real subagent\'s row said what it was asked and what it wrote while it ran, and once it had ended, its report of two lines'
    })
  } finally {
    s.close()
  }
}

async function workflowSession() {
  const model = fakeModel(launchWorkflow)
  const s = await startSession(ROOT, model.answer, FLAGS)
  try {
    await s.openPane()
    await s.type(`${MAIN} go`)
    await s.until(x => /⟁ fake/.test(pane(x)) && /0\/2/.test(pane(x)), 25000, 'the workflow row')
    await step('real-stop-all', s, async () => {
      // The row's stop all stands under it once it is opened.
      await s.press('⟁ fake', x => /^ +\[ stop all \] *$/m.test(pane(x)), 'the opened row', { lost: folded('⟁ fake') })
      await s.press('stop all', x => /yes, stop/.test(pane(x)), 'the question', { lost: button('stop all') })
      await s.press('yes, stop', x => !/yes, stop/.test(pane(x)), 'the question answered', { lost: x => /yes, stop/.test(pane(x)) })
      // A request already on its way as the stop landed is let in before the count starts.
      await wait(4000)
      const before = model.state.workerRequests
      await wait(6000)
      if (model.state.workerRequests !== before) throw new Error('the workflow\'s agents kept working after stop all')
      return 'stop all ended the workflow: its agents\' requests ceased'
    })
    await step('real-workflow-ended', s, async () => {
      await s.until(x => /2\/2/.test(pane(x)), 20000, 'the workflow row to reach 2/2')
      return 'both workflow agents showed as ended soon after the stop'
    })
  } finally {
    s.close()
  }
}

async function staleSession() {
  const model = fakeModel(launchWorkflow, { stall: true })
  const s = await startSession(ROOT, model.answer, FLAGS, { pluginConfigs: { skyggn: { options: { staleMinutes: 0.2 } } } })
  try {
    await s.openPane()
    await s.type(`${MAIN} go`)
    await step('real-stale', s, async () => {
      // Alive first: 2/2 means nothing unless they were seen running.
      await s.until(x => /⟁ fake/.test(pane(x)) && /0\/2/.test(pane(x)), 25000, 'the agents running')
      await s.until(x => /2\/2/.test(pane(x)), 40000, 'silent agents to show as stopped')
      return 'with staleMinutes at 0.2, silent workflow agents showed as stopped'
    })
  } finally {
    s.close()
  }
}

// A worker in one long tool call, under a quiet limit of six seconds. Its response stays open
// for two seconds after it asks for the tool, so the tool starts while the response still streams.
// The call is a sleep of 24 seconds, because the engine refuses a foreground sleep of 25 or more.
async function longToolSession() {
  const model = fakeModel(launchAgent, { nap: 24, openAfterTool: 2000 })
  const s = await startSession(ROOT, model.answer, FLAGS, { pluginConfigs: { skyggn: { options: { quietMinutes: 0.1 } } } })
  try {
    await s.openPane()
    await s.type(`${MAIN} go`)
    await step('real-long-tool', s, async () => {
      // The opened row names the call once it has started.
      await s.until(x => /fake w/.test(pane(x)), 20000, 'the row')
      // The watch below must fit inside the 24-second call: a lost press is made again well before.
      await s.press('fake w', x => /▸ (?:last|now) /.test(pane(x)), 'the open row', { lost: folded('fake w'), ms: SHORT_PRESS_MS })
      await s.until(x => lastCall(pane(x)).startsWith('Bash  sleep'), 25000, 'the worker in its tool call')
      // A call still open says so, with how long it has run.
      if (!/▸ now {2}Bash {2}sleep 24 · \d+s$/m.test(pane(s.capture()))) throw new Error(`the open call did not say how long it had run. Screen:\n${s.capture()}`)
      // Watched for more than twice the silence that makes an agent quiet.
      const until = Date.now() + 15000
      while (Date.now() < until) {
        const screen = s.capture()
        const band = left(screen).split('\n').filter(line => line.includes('◈')).join('\n')
        if (/◌/.test(pane(screen)) || /quiet/.test(band)) throw new Error(`a worker in a tool call showed as quiet. Screen:\n${screen}`)
        await wait(300)
      }
      // The worker asks again only once its tool has answered, so one request means it never did.
      if (model.state.workerRequests !== 1) throw new Error(`the tool call ended before the watch did. Screen:\n${s.capture()}`)
      if (!isRunning(pane(s.capture()), 'fake w')) throw new Error(`the worker's row did not show as running. Screen:\n${s.capture()}`)
      return 'a worker in a 24-second tool call that started while its response still streamed stayed ●, said how long its call had run, and was never flagged quiet under a 6-second limit'
    })
  } finally {
    s.close()
  }
}

// A worker that starts a background shell and answers. The engine holds it as waiting until the
// shell ends, and wakes it then to report: until it has, it is not finished.
async function waitingSession() {
  const model = fakeModel(launchAgent, { shell: 20 })
  const s = await startSession(ROOT, model.answer, FLAGS)
  try {
    await s.openPane()
    await s.type(`${MAIN} go`)
    await step('real-waiting', s, async () => {
      // Its second request is the one it answers, with its shell showing as a task.
      await s.until(x => model.state.workerRequests >= 2 && /worker shell/.test(pane(x)), 25000, 'the worker to answer with its shell running')
      const until = Date.now() + 6000
      while (Date.now() < until) {
        const screen = s.capture()
        if (/finished \(/.test(pane(screen))) throw new Error(`an agent waiting on its own shell showed as finished. Screen:\n${screen}`)
        await wait(300)
      }
      await s.until(x => isRunning(pane(x), 'fake w'), 3000, 'the waiting worker to show as running')
      if (model.state.workerRequests !== 2) throw new Error(`the worker was asked again before its shell had ended. Screen:\n${s.capture()}`)
      // Woken when the shell ends, it answers once more, and that is its end.
      await s.until(x => model.state.workerRequests >= 3 && /finished \(1\)/.test(pane(x)), 25000, 'the worker to finish once its shell had ended')
      return 'an agent that answered while its own background shell still ran stayed ● until the shell had ended and it had reported'
    })
  } finally {
    s.close()
  }
}

const missing = toolsMissing()
const sessions = { agent: agentSession, words: wordsSession, workflow: workflowSession, stale: staleSession, 'long-tool': longToolSession, waiting: waitingSession }
if (!missing) {
  for (const [name, run] of Object.entries(sessions)) {
    if (only && only !== name) continue
    let why = 'its session ended without running it'
    try {
      await run()
    } catch (err) {
      why = `its session broke before it ran: ${String(err.message ?? err).split('\n')[0]}`
      console.log(`session ${name} failed: ${String(err.message ?? err).slice(0, 1500)}`)
      writeFileSync(join(OUT, `agents.${name}.txt`), String(err.message ?? err))
    }
    // A session can break between two steps, or before its first.
    for (const id of SESSION_STEPS[name]) if (!proofs[id]) prove(id, 'failed', why)
  }
}
writeFileSync(join(OUT, 'agents.json'), JSON.stringify({ missing, proofs }, null, 2))
process.exit(0)
