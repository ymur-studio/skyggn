#!/usr/bin/env node
// A hand probe, not part of CI: how the pane reads a workflow that is paused from Claude Code's
// own /workflows screen, and the same one resumed. Real engine, scripted fake model, no tokens.
// It holds the pane to nothing: it prints what it sees.
//
// A pause cuts the workflow's agents short and sends no word of it, as a stop does. To resume,
// Claude Code asks the model to call Workflow again, in words of its own that the fake model
// here must find the call in: CI rests on none of that wording, so this stays a probe.
//
//   node scripts/probes/workflow-pause.mjs
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { MAIN, fakeModel, launchWorkflow } from '../lib/agents.mjs'
import { sse } from '../lib/fake-model.mjs'
import { startSession, toolsMissing, wait } from '../lib/session.mjs'
import { NAME, runRow } from '../lib/workflows.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const FLAGS = ['--permission-mode', 'default', '--allowedTools', 'Bash,Agent,Workflow']
// The call the engine asks for, as its message spells it.
const RESUME = /scriptPath:\s*\\?'([^'\\]+)\\?',\s*resumeFromRunId:\s*\\?'([^'\\]+)\\?'/

const missing = toolsMissing()
if (missing) {
  console.log(`not run: ${missing}`)
  process.exit(0)
}

const model = fakeModel(launchWorkflow)
let resumedAs = ''
// The fake model, and ahead of it the one answer it lacks: the call that resumes the workflow.
function answer(req, body, res) {
  const parsed = req.url.startsWith('/v1/messages') && !req.url.includes('count_tokens') ? JSON.parse(body) : {}
  const call = RESUME.exec(JSON.stringify(parsed.messages?.at(-1) ?? ''))
  if (!call || resumedAs || JSON.stringify(parsed.system ?? '').includes('cc_is_subagent=true')) return model.answer(req, body, res)
  resumedAs = call[2]
  return sse(res, [{ type: 'tool_use', id: 'toolu_resume', name: 'Workflow', input: { scriptPath: call[1], resumeFromRunId: call[2] } }], 'tool_use')
}

const started = Date.now()
const s = await startSession(ROOT, answer, FLAGS)
const say = what => {
  const row = runRow(s.capture(), NAME)
  const read = row ? `${row.mark} ${row.ended}/${row.agents} ${row.control}` : 'nothing'
  console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(5)}s  ${what}: the row reads ${read}, after ${model.state.workerRequests} worker requests`)
}
// On Claude Code's own screen `p` pauses a workflow that runs, and resumes one that is paused.
const press = async (hint, what) => {
  await s.type('/workflows')
  await s.until(x => hint.test(x), 10000, what)
  s.keys('p')
  await wait(2500)
}
try {
  await s.type('/skyggn')
  await wait(1500)
  await s.type(`${MAIN} go`)
  await s.until(x => runRow(x, NAME)?.agents === 2, 40000, 'both agents on the workflow\'s row')
  await wait(3000)
  say('at work')
  await press(/p pause/, 'the workflows screen, with its pause')
  console.log(`        Claude Code's own screen: ${s.capture().split('\n').filter(line => /agents ·/.test(line)).map(line => line.trim().replace(/\s+/g, ' ')).join(' / ')}`)
  s.keys('Escape')
  await wait(6000)
  say('paused')
  // That screen closes by itself once it has asked the model to resume.
  await press(/p resume/, 'the workflows screen, with its resume')
  await wait(8000)
  say(resumedAs ? `resumed by the model, as ${resumedAs}` : 'not resumed: the model was never asked to')
} catch (err) {
  console.log(`the probe broke: ${String(err.message ?? err).slice(0, 3000)}`)
} finally {
  s.close()
}
process.exit(0)
