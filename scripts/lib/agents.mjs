// What the fake model does in the agent checks, and how those checks read the pane. A worker
// is told apart by the request header the engine marks a subagent with: its messages can carry
// the main prompt's words too.
import { bashInBackground, sse } from './fake-model.mjs'

export const WORKER = 'SKYGGN-WORKER'
export const MAIN = 'SKYGGN-MAIN'
export const PING = 'SKYGGN-PING'
export const AFTER = 'SKYGGN-AFTER'
// A draft left in the prompt, and a message typed to an agent while it is there.
export const DRAFT = 'SKYGGN-HALF'
export const NOTE = 'SKYGGN-NOTE'
// What a worker writes while it works, and the report it ends with.
export const SAID = 'SKYGGN-SAID'
export const REPORT = 'SKYGGN-REPORT'

export const WORKFLOW_SCRIPT = `export const meta = { name: 'fake-audit', description: 'Two fake workers' }
await parallel([() => agent('${WORKER} one', { label: 'one' }), () => agent('${WORKER} two', { label: 'two' })])`

// The steps each session of the agent check proves, in the order it runs them. One its session
// never reached has failed: with no proof at all it would read as a step nobody tried.
export const SESSION_STEPS = {
  agent: ['real-band-live', 'real-message', 'real-message-draft', 'real-stop'],
  words: ['real-words'],
  workflow: ['real-stop-all', 'real-workflow-ended'],
  stale: ['real-stale'],
  'long-tool': ['real-long-tool'],
  waiting: ['real-waiting'],
}

export const launchAgent = { type: 'tool_use', id: 'toolu_agent', name: 'Agent', input: { description: 'fake worker', prompt: `${WORKER} work`, subagent_type: 'general-purpose', run_in_background: true } }
export const launchWorkflow = { type: 'tool_use', id: 'toolu_workflow', name: 'Workflow', input: { script: WORKFLOW_SCRIPT } }

// What one request of a worker tells: `who` it is, by the word after WORKER in its prompt;
// which `attempt` of that agent's this is; and how many `answers` the attempt has had. Each
// answer but a worker's last asks for a tool, and the engine keeps them all as the blocks of
// one message, so the tools asked for are what is counted. An attempt's first request holds
// none, so each such request counts a new attempt of that worker in `tries`: the engine starts
// an agent it gave up again from its prompt alone.
export function asked(messages, tries) {
  const who = new RegExp(`${WORKER} (\\w+)`).exec(JSON.stringify(messages))?.[1] ?? ''
  const said = messages.flatMap(message => (message.role === 'assistant' && Array.isArray(message.content) ? message.content : []))
  const answers = said.filter(block => block.type === 'tool_use').length
  if (answers === 0) tries[who] = (tries[who] ?? 0) + 1
  return { who, attempt: tries[who] ?? 1, answers }
}

// Answers as the model would: the main session's first prompt with `launch`, one tool call or
// several at once. `stall` leaves a worker's request hanging, so it falls silent.
// With `shell`, a worker starts one background shell of that many seconds and then answers,
// and answers again each time it is asked. Otherwise it asks for one nap after another, each
// `nap` seconds long, and `openAfterTool` keeps each of its responses open that long after it
// has asked (see `sse`). `worker` decides each of a worker's answers itself: it is handed what
// `asked` tells of the request, and hands back what to send, and `afterMs` to send it that late,
// or nothing to leave it hanging.
export function fakeModel(launch, { stall = false, shell = 0, nap = 2, openAfterTool = 0, worker } = {}) {
  const state = { launched: false, workerRequests: 0, pinged: false, leaked: false, promptBack: false, noted: false, noteLeaked: false, draftLeaked: false, held: [], tries: {} }
  const answer = (req, body, res) => {
    if (!req.url.startsWith('/v1/messages') || req.url.includes('count_tokens')) {
      res.writeHead(503).end('{}')
      return
    }
    const parsed = JSON.parse(body)
    const text = JSON.stringify(parsed.messages)
    if (JSON.stringify(parsed.system ?? '').includes('cc_is_subagent=true')) {
      state.workerRequests++
      if (text.includes(PING)) state.pinged = true
      if (text.includes(NOTE)) state.noted = true
      if (worker) {
        const said = worker(asked(parsed.messages, state.tries))
        if (said?.afterMs) setTimeout(() => sse(res, said.blocks, said.stop), said.afterMs)
        else if (said) sse(res, said.blocks, said.stop)
        else state.held.push(res)
        return
      }
      if (stall) {
        state.held.push(res)
        return
      }
      if (shell) {
        if (state.workerRequests === 1) sse(res, [bashInBackground('toolu_shell', `sleep ${shell}`, 'worker shell')], 'tool_use')
        else sse(res, [{ type: 'text', text: 'ok' }], 'end_turn')
        return
      }
      sse(res, [{ type: 'tool_use', id: `toolu_nap_${state.workerRequests}`, name: 'Bash', input: { command: `sleep ${nap}`, description: 'worker nap' } }], 'tool_use', { openAfterTool })
      return
    }
    if (text.includes(PING)) state.leaked = true
    if (text.includes(AFTER)) state.promptBack = true
    if (text.includes(NOTE)) state.noteLeaked = true
    if (text.includes(DRAFT)) state.draftLeaked = true
    const launches = [launch].flat()
    if (text.includes(MAIN) && !state.launched && (parsed.tools ?? []).some(t => t.name === launches[0].name)) {
      state.launched = true
      sse(res, launches, 'tool_use')
      return
    }
    sse(res, [{ type: 'text', text: 'ok' }], 'end_turn')
  }
  return { state, answer }
}

// How the agent checks read the pane, right of the bar. A row starts with its state mark, so a
// running agent's row starts with ●.
export const isRunning = (pane, words) => pane.split('\n').some(row => row.startsWith('● ') && row.includes(words))

// The last call an opened row names, or '' where no row is open or its agent has made none. A
// call still open is named `now`, with how long it has run.
export const lastCall = pane => (/▸ (?:last|now) +(.*)$/m.exec(pane)?.[1] ?? '').trim().replace(/ · \d+(?:s|m|h\d+m)$/, '').replace(/^-$/, '')

// What an opened row says its agent was asked, said or found: the words after that word.
export const wordsOf = (pane, word) => (new RegExp(`^ +${word} {2}(.*)$`, 'm').exec(pane)?.[1] ?? '').trim()

// A worker that writes a line and makes one short call, then reports in two lines.
export const sayAndReport = ({ answers }) => (answers === 0
  ? { blocks: [{ type: 'text', text: `${SAID} reading the files` }, { type: 'tool_use', id: 'toolu_said', name: 'Bash', input: { command: 'sleep 8', description: 'worker nap' } }], stop: 'tool_use' }
  : { blocks: [{ type: 'text', text: `${REPORT} all three files are fine\nsecond line of it` }], stop: 'end_turn' })
