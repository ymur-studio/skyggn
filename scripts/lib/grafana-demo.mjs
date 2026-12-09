// A sample session for the Grafana stack: about 25 minutes of one session, ending at `now`, as
// Claude Code exports it and as skyggn sends its own records, so a dashboard that reads the
// sample reads the real thing. Pure: the same `now` gives the same bodies. Every id is drawn
// from `now`, so a second sample is a second session, never more points on the first one's
// counters. Session ids start with `sample-`, which is how the dashboards hide them.
import { readFileSync } from 'node:fs'

const SKYGGN = JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8')).version
const ENGINE = '2.1.330'
const OPUS = 'claude-opus-5-5'
const HAIKU = 'claude-haiku-4-5'
// Dollars per token: input, output, cache read, cache write.
const PRICE = { [OPUS]: [5e-6, 25e-6, 0.5e-6, 6.25e-6], [HAIKU]: [1e-6, 5e-6, 0.1e-6, 1.25e-6] }
const MIN = 60 * 1000
// The pane flags a silent agent quiet after this long (the option's default).
const QUIET_MS = 3 * MIN
// The poller notices a change about this long after it happens.
const NOTICE_MS = 500
const LENGTH_MS = 25 * MIN
const PROJECT = 'shop-api'

// mulberry32: small, fast, and the same numbers for the same seed.
function random(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const ns = ms => `${Math.round(ms)}000000`

// How a session names itself for the session dashboard's picker: its start in local time, the
// project, then ` | ` and its id, so sorting the text sorts by start.
export function pickOf(startedAt, project, sessionId) {
  const d = new Date(startedAt)
  const two = n => String(n).padStart(2, '0')
  const when = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
  return `${when}${project ? ` ${project}` : ''} | ${sessionId}`
}

// The agents of the sample, by the minute and second they start and end. `parent` nests one
// under another, `run` puts it in a workflow, `prompt` is the main prompt that launched it. A
// workflow agent given no label goes by its type, as skyggn sends it, so two here share a name.
// `burst` is how many tools it calls in one step, so its tools outnumber its steps. `waits` holds
// a call the person was asked to allow, by the call's number, and how long they took. `found` is
// its final report, sent once it has ended when reports are on; `late` has the report land after
// the end was sent, so the end goes once more.
const AGENTS = [
  { key: 'map', label: 'Map the repo', type: 'Explore', model: HAIKU, prompt: 0, start: [0, 25], end: [4, 10], status: 'done', tools: ['Glob', 'Grep', 'Read'], burst: 3, found: 'Three packages: api, worker and shared. Routes live in api/src/routes, one file per resource; shared holds the types and the database client.' },
  { key: 'tests', label: 'Read the test suite', type: 'general-purpose', model: OPUS, prompt: 0, start: [0, 27], end: [7, 30], status: 'done', tools: ['Read', 'Grep', 'Read'], failTool: 2, burst: 2, found: 'The suite has 412 tests in 38 files and runs in about 50 s. Two snapshot files are out of date, and timer.test.ts fails about one run in five on a 10 ms sleep.' },
  { key: 'snap', label: 'Check snapshot diffs', type: 'general-purpose', model: HAIKU, parent: 'tests', start: [2, 0], end: [5, 40], status: 'done', tools: ['Bash', 'Read'], found: 'Both snapshot diffs come from the new date format in invoices. Nothing else changed.' },
  { key: 'timer', label: 'Fix the flaky timer', type: 'general-purpose', model: OPUS, prompt: 1, start: [6, 5], end: [15, 40], status: 'done', tools: ['Read', 'Edit', 'Bash'], gap: [[8, 0], [12, 0]], failTool: 3, waits: { 2: 21300 }, found: 'Fixed: the test waited on a real 10 ms timer, so a busy machine raced it. It now uses fake timers and passed 200 runs in a row. No other test sleeps on the clock.' },
  { key: 'poller', label: 'Profile the poller', type: 'general-purpose', model: OPUS, prompt: 1, start: [6, 7], end: [9, 10], status: 'failed', why: 'API error 529: overloaded', tools: ['Read', 'Bash'], found: 'Could not finish: three requests in a row came back overloaded (529). The profile ran, but its output was never read.' },
  { key: 'review-hooks', label: 'Review hooks', type: 'workflow-subagent', model: OPUS, prompt: 2, run: 'review', start: [12, 6], end: [16, 50], status: 'done', tools: ['Read', 'Grep'], burst: 2, found: 'Two hooks swallow errors from fetch without a log line. The rest read well.' },
  { key: 'review-types', type: 'workflow-subagent', model: HAIKU, prompt: 2, run: 'review', start: [12, 6], end: [14, 20], status: 'done', tools: ['Read'], found: 'The types match the API. One optional field, retryAfter, is never set.' },
  { key: 'review-tests', label: 'Review tests', type: 'workflow-subagent', model: HAIKU, prompt: 2, run: 'review', start: [14, 22], end: [17, 30], status: 'done', tools: ['Read', 'Bash'], waits: { 2: 3100 }, found: 'All 412 tests pass. Coverage of the retry path is thin: one test, happy path only.' },
  { key: 'review-docs', type: 'workflow-subagent', model: OPUS, prompt: 2, run: 'review', start: [16, 52], end: [18, 30], status: 'done', tools: ['Read', 'Grep'], found: 'The README still names the old config file, and two of its examples use flags that are gone.', late: 4000 },
  { key: 'plan', label: 'Plan migration', type: 'workflow-subagent', model: OPUS, prompt: 2, run: 'migrate', start: [12, 11], end: [14, 30], status: 'done', tools: ['Read', 'Grep'], found: 'Move the state into one table with a version column, in two steps: write both, then read the new one. About an hour of work.' },
  // held on its own work, then cut short when its workflow is stopped
  { key: 'write', label: 'Write migration', type: 'workflow-subagent', model: OPUS, prompt: 2, run: 'migrate', start: [14, 35], waitAt: [17, 0], end: [17, 31], status: 'stopped', tools: ['Read', 'Edit'], found: 'Stopped halfway: the new table is written, nothing reads it yet.' },
  { key: 'notes', label: 'Draft release notes', type: 'general-purpose', model: HAIKU, prompt: 3, start: [19, 5], stopAt: [21, 30], status: 'stopped', tools: ['Read', 'Bash'] },
  { key: 'ci', label: 'Watch CI', type: 'general-purpose', model: HAIKU, prompt: 3, start: [19, 10], status: 'running', background: true, tools: ['Bash', 'Read'], spawnsTask: 'build' },
]

// Workflow runs: `review` ends; `migrate` is stopped while its writer waits, which cuts the
// writer short.
const RUNS = [
  { key: 'review', name: 'review-pass', prompt: 2, start: [12, 5], end: [18, 40] },
  { key: 'migrate', name: 'migrate-state', prompt: 2, start: [12, 10], haltedAt: [17, 30] },
]

// Background tasks, ending three ways. `build` has no description, so it is sent as its kind.
const TASKS = [
  { key: 'suite', kind: 'shell', name: 'Run test suite', start: [6, 4], end: [9, 30], status: 'done', tool: 'Bash' },
  { key: 'tail', kind: 'monitor', name: 'Tail dev server', start: [12, 20], end: [20, 0], status: 'stopped', tool: 'Monitor' },
  { key: 'build', kind: 'shell', start: [19, 40], end: [22, 0], status: 'failed', owner: 'ci', tool: 'Bash' },
]

// The person's prompts, by minute and second; each is one trace.
const PROMPTS = [[0, 20], [6, 0], [12, 0], [19, 0]]

export function demoPayloads({ now }) {
  const rnd = random(Math.floor(now / 1000) ^ 0x5eed)
  const hex = n => Array.from({ length: n }, () => Math.floor(rnd() * 16).toString(16)).join('')
  const pick = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1))
  const start = now - LENGTH_MS
  const at = ([m, s]) => start + (m * 60 + s) * 1000
  const sessionId = `sample-${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`
  const userId = hex(64)
  const ids = Object.fromEntries(AGENTS.map(a => [a.key, `a${hex(16)}`]))
  const runIds = Object.fromEntries(RUNS.map(r => [r.key, `wf_${hex(8)}-${hex(3)}`]))
  const taskIds = Object.fromEntries(TASKS.map(t => [t.key, `${t.kind === 'shell' ? 'b' : 'm'}${hex(8)}`]))
  const promptIds = PROMPTS.map(() => `${hex(8)}-${hex(4)}-4${hex(3)}-8${hex(3)}-${hex(12)}`)
  const traceIds = PROMPTS.map(() => hex(32))

  // --- what happened: requests, tool calls, spans ---
  const requests = [] // { t, dur, model, agent?, prompt, input, output, cacheRead, cacheWrite, cost, stop, span, parent, trace }
  const tools = [] // { t, dur, name, ok, agent?, prompt, span, exec, parent, trace, useId }
  const errors = [] // { t, agent, prompt, attempt }
  const spans = [] // OTLP spans, without the common attributes yet
  const common = { 'session.id': sessionId, 'user.id': userId, 'anthropic.provider': 'firstParty', 'anthropic.custom_base_url': false, 'terminal.type': 'tmux' }

  const ctxOf = new Map() // agent key -> { trace, parent span, prompt }
  const interactions = PROMPTS.map((p, i) => ({ t: at(p), span: hex(16), trace: traceIds[i], end: at(p) }))

  function idAttrs(a) {
    if (!a) return {}
    const run = a.run ? RUNS.find(r => r.key === a.run) : undefined
    return {
      agent_id: ids[a.key],
      ...(a.parent ? { parent_agent_id: ids[a.parent] } : {}),
      // without OTEL_LOG_TOOL_DETAILS the engine names every workflow `custom`
      ...(run ? { 'workflow.run_id': runIds[run.key], 'workflow.name': 'custom' } : {}),
    }
  }
  const conv = a => (a ? ids[a.key] : sessionId)

  function request(t, model, a, prompt, ctx, last) {
    const n = requests.filter(r => r.agent === a).length
    const input = pick(40, 900)
    const output = last ? pick(300, 1400) : pick(60, 500)
    const cacheRead = n === 0 ? 0 : 8000 + n * pick(1500, 3200)
    const cacheWrite = n === 0 ? pick(6000, 14000) : pick(300, 2400)
    const p = PRICE[model]
    const cost = input * p[0] + output * p[1] + cacheRead * p[2] + cacheWrite * p[3]
    const dur = pick(1800, 9000)
    const r = { t, dur, model, agent: a, prompt, input, output, cacheRead, cacheWrite, cost, stop: last ? 'end_turn' : 'tool_use', span: hex(16), parent: ctx.span, trace: ctx.trace }
    requests.push(r)
    spans.push({
      traceId: r.trace, spanId: r.span, parentSpanId: r.parent, name: 'claude_code.llm_request', start: t, end: t + dur, status: 0,
      attributes: {
        'gen_ai.provider.name': 'anthropic', 'span.type': 'llm_request', model, 'gen_ai.system': 'anthropic', 'gen_ai.request.model': model,
        'llm_request.context': a ? 'tool' : 'interaction', speed: 'normal', 'gen_ai.conversation.id': conv(a),
        query_source_safe: a ? `agent.builtin.${a.type}` : 'repl_main_thread', duration_ms: dur, input_tokens: input, output_tokens: output,
        cache_read_tokens: cacheRead, cache_creation_tokens: cacheWrite, success: true, attempt: 1, ttft_ms: pick(300, 1500),
        first_content_ms: pick(400, 1800), effort: 'medium', stop_reason: r.stop, 'gen_ai.response.finish_reasons': [r.stop], ...idAttrs(a),
      },
    })
    return t + dur
  }

  // `wait` is how long the person took to allow the call; with none, the settings allowed it.
  function tool(t, name, a, prompt, ctx, ok = true, dur = pick(40, 4000), wait = 0) {
    const useId = `toolu_${hex(24)}`
    const span = hex(16)
    const exec = hex(16)
    const blocked = Math.max(wait, 1)
    const source = wait > 0 ? 'user_temporary' : 'config'
    const end = t + blocked + dur + 2
    tools.push({ t, dur, end, source, name, ok, agent: a, prompt, span, exec, parent: ctx.span, trace: ctx.trace, useId })
    const ids_ = idAttrs(a)
    spans.push({
      traceId: ctx.trace, spanId: span, parentSpanId: ctx.span, name: 'claude_code.tool', start: t, end, status: 0,
      attributes: { 'gen_ai.provider.name': 'anthropic', 'span.type': 'tool', tool_name: name, tool_name_safe: name, 'gen_ai.operation.name': 'execute_tool', 'gen_ai.tool.name': name, 'gen_ai.conversation.id': conv(a), tool_use_id: useId, 'gen_ai.tool.call.id': useId, duration_ms: end - t, ...ids_ },
    })
    spans.push({
      traceId: ctx.trace, spanId: hex(16), parentSpanId: span, name: 'claude_code.tool.blocked_on_user', start: t, end: t + blocked, status: 0,
      attributes: { 'gen_ai.provider.name': 'anthropic', 'span.type': 'tool.blocked_on_user', 'gen_ai.conversation.id': conv(a), duration_ms: blocked, decision: 'accept', source },
    })
    spans.push({
      traceId: ctx.trace, spanId: exec, parentSpanId: span, name: 'claude_code.tool.execution', start: t + blocked, end: t + blocked + dur, status: ok ? 0 : 2,
      attributes: { 'gen_ai.provider.name': 'anthropic', 'span.type': 'tool.execution', 'gen_ai.conversation.id': conv(a), tool_use_id: useId, 'gen_ai.tool.call.id': useId, duration_ms: dur, success: ok, ...(ok ? {} : { 'error.type': 'tool_error' }) },
    })
    return { end, exec, span, useId }
  }

  // The main loop: each prompt asks, launches what it launches, and answers.
  const launches = [
    [{ tool: 'Agent', agent: 'map' }, { tool: 'Agent', agent: 'tests' }],
    [{ tool: 'Agent', agent: 'timer' }, { tool: 'Agent', agent: 'poller' }, { tool: 'Bash', task: 'suite', wait: 8400 }, { tool: 'Read' }],
    [{ tool: 'Workflow', run: 'review' }, { tool: 'Workflow', run: 'migrate' }, { tool: 'Monitor', task: 'tail' }],
    [{ tool: 'Agent', agent: 'notes' }, { tool: 'Agent', agent: 'ci' }, { tool: 'Read' }],
  ]
  const runCtx = {}
  PROMPTS.forEach((p, i) => {
    const ctx = interactions[i]
    let t = ctx.t + 400
    t = request(t, OPUS, undefined, i, ctx, false) + 50
    for (const l of launches[i]) {
      const target = l.agent ? AGENTS.find(a => a.key === l.agent) : undefined
      const run = l.run ? RUNS.find(r => r.key === l.run) : undefined
      const task = l.task ? TASKS.find(x => x.key === l.task) : undefined
      const wait = l.wait ?? 0
      const when = (target ? at(target.start) - 6 : run ? at(run.start) - 2 : task ? at(task.start) - 30 : t) - wait
      // background launches return at once; the work hangs under the call's execution span
      const call = tool(Math.max(t, when - 1), l.tool, undefined, i, ctx, true, l.tool === 'Read' ? pick(20, 90) : pick(2, 8), wait)
      if (target) ctxOf.set(target.key, { trace: ctx.trace, span: call.exec, prompt: i })
      if (run) runCtx[run.key] = { trace: ctx.trace, span: call.exec, prompt: i }
      t = call.end + 30
    }
    t = request(t + 200, OPUS, undefined, i, ctx, true)
    ctx.end = t + 20
  })

  // Each agent: a request, then a tool, until it ends.
  const timeline = {} // agent key -> [{ t, kind: 'step' | 'tool' }]
  const ordered = [...AGENTS].sort((a, b) => (a.parent ? 1 : 0) - (b.parent ? 1 : 0))
  for (const a of ordered) {
    if (a.run) ctxOf.set(a.key, runCtx[a.run])
    const ctx = ctxOf.get(a.key)
    const begin = at(a.start)
    const stopAt = a.stopAt ? at(a.stopAt) : a.waitAt ? at(a.waitAt) : a.end ? at(a.end) : now - 8000
    const gap = a.gap ? [at(a.gap[0]), at(a.gap[1])] : undefined
    const marks = []
    let t = begin + 600
    let toolsDone = 0
    while (t < stopAt - 2000) {
      if (gap && t > gap[0] && t < gap[1]) t = gap[1] + 500
      const last = a.status === 'done' && !a.waitAt && t + 50000 >= stopAt
      if (a.status === 'failed' && t + 30000 >= stopAt) break
      const reqEnd = request(t, a.model, a, ctx.prompt, ctx, last)
      marks.push({ t: reqEnd, kind: 'step' })
      if (last) break
      const child = AGENTS.find(c => c.parent === a.key && at(c.start) <= reqEnd + 45000 && !ctxOf.has(c.key))
      if (child) {
        const call = tool(reqEnd + 20, 'Agent', a, ctx.prompt, ctx, true, pick(3, 9))
        ctxOf.set(child.key, { trace: ctx.trace, span: call.exec, prompt: ctx.prompt })
        child.startAt = call.end + 2
        marks.push({ t: call.end, kind: 'tool' })
        t = call.end + pick(25000, 40000)
        continue
      }
      const stopped = a.stopAt && reqEnd + 50000 >= stopAt
      if (stopped) {
        // the open Bash call fails when the agent is stopped
        tool(reqEnd + 20, 'Bash', a, ctx.prompt, ctx, false, stopAt + 400 - reqEnd)
        break
      }
      if (a.spawnsTask && !marks.some(m => m.task)) {
        const task = TASKS.find(x => x.key === a.spawnsTask)
        if (reqEnd + 50000 >= at(task.start)) {
          const call = tool(at(task.start) - 30, 'Bash', a, ctx.prompt, ctx, true, pick(20, 60))
          marks.push({ t: call.end, kind: 'tool', task: true })
          t = call.end + pick(25000, 40000)
          continue
        }
      }
      // one step can ask for several tools at once
      let end = 0
      for (let k = 0; k < (a.burst ?? 1); k++) {
        const name = a.tools[toolsDone % a.tools.length]
        toolsDone++
        const call = tool(reqEnd + 20 + k * 4, name, a, ctx.prompt, ctx, a.failTool !== toolsDone, undefined, a.waits?.[toolsDone] ?? 0)
        marks.push({ t: call.end, kind: 'tool' })
        end = Math.max(end, call.end)
      }
      t = end + pick(22000, 42000)
    }
    marks.sort((x, y) => x.t - y.t)
    if (a.status === 'failed') {
      // three tries, each refused, and then the agent fails
      for (let n = 1; n <= 3; n++) errors.push({ t: stopAt - (4 - n) * 9000, agent: a, prompt: ctx.prompt, attempt: n, trace: ctx.trace, parent: ctx.span })
      marks.push({ t: stopAt, kind: 'step' })
    }
    timeline[a.key] = marks
    if (a.startAt === undefined) a.startAt = begin
    a.lastAt = marks.length ? marks[marks.length - 1].t : begin
  }
  // an agent ends once its last answer is in
  for (const a of AGENTS) {
    a.at = { start: a.startAt, end: a.end ? Math.max(at(a.end), a.lastAt + 300) : a.stopAt ? at(a.stopAt) + 3000 : undefined }
    delete a.startAt
    delete a.lastAt
  }

  // the person stops `notes` from the pane: a TaskStop of the main loop, in a trace of its own
  const notes = AGENTS.find(a => a.key === 'notes')
  const stopTrace = { trace: hex(32), span: undefined }
  const stopCall = tool(at(notes.stopAt), 'TaskStop', undefined, 3, stopTrace, true, pick(5, 20))
  tools[tools.length - 1].useId = `toolu_plugin_${hex(32)}`
  spans.find(s => s.spanId === stopCall.span).attributes.tool_use_id = tools[tools.length - 1].useId

  for (const e of errors) {
    spans.push({
      traceId: e.trace, spanId: hex(16), parentSpanId: e.parent, name: 'claude_code.llm_request', start: e.t, end: e.t + 900, status: 2,
      attributes: { 'gen_ai.provider.name': 'anthropic', 'span.type': 'llm_request', model: e.agent.model, 'gen_ai.request.model': e.agent.model, 'llm_request.context': 'tool', 'gen_ai.conversation.id': ids[e.agent.key], success: false, attempt: e.attempt, status_code: 529, error: 'Overloaded', error_class: 'server_error', ...idAttrs(e.agent) },
    })
  }
  interactions.forEach((x, i) => {
    spans.push({
      traceId: x.trace, spanId: x.span, name: 'claude_code.interaction', start: x.t, end: x.end, status: 0,
      attributes: { 'gen_ai.provider.name': 'anthropic', 'span.type': 'interaction', 'gen_ai.operation.name': 'invoke_agent', 'gen_ai.conversation.id': sessionId, user_prompt: '<REDACTED>', user_prompt_length: 40 + i * 37, 'interaction.sequence': i + 1, 'parent.source': 'none', queued_sends: 0, 'interaction.duration_ms': x.end - x.t },
    })
  })

  // --- the engine's log records ---
  const engineLogs = []
  const rec = (t, name, attrs, link) => engineLogs.push({ t, name, attrs, link })
  const agentOf = key => AGENTS.find(a => a.key === key)
  PROMPTS.forEach((p, i) => rec(interactions[i].t, 'user_prompt', { 'prompt.id': promptIds[i], prompt_length: String(40 + i * 37), prompt: '<REDACTED>', prompt_text: '<REDACTED>', 'message.uuid': uuid(hex) }, { trace: interactions[i].trace, span: interactions[i].span }))
  for (const r of requests) {
    const a = r.agent
    const name = a ? { 'agent.name': a.type === 'workflow-subagent' ? 'workflow-subagent' : a.type } : {}
    const source = a ? `agent:builtin:${a.type}` : 'repl_main_thread'
    rec(r.t + r.dur, 'api_request', {
      'prompt.id': promptIds[r.prompt], model: r.model, input_tokens: r.input, output_tokens: r.output, cache_read_tokens: r.cacheRead,
      cache_creation_tokens: r.cacheWrite, cache_creation_5m_tokens: r.cacheWrite, cache_creation_1h_tokens: 0, cost_usd: r.cost,
      cost_usd_micros: Math.round(r.cost * 1e6), duration_ms: r.dur, ttft_ms: Math.round(r.dur / 5), speed: 'normal', query_source: source, effort: 'medium',
      ...name, ...idAttrs(a),
    }, { trace: r.trace, span: r.span })
    rec(r.t + r.dur + 2, 'assistant_response', { 'prompt.id': promptIds[r.prompt], response_length: r.output * 4, response: '<REDACTED>', 'message.uuid': uuid(hex), model: r.model, query_source: source, ...idAttrs(a) }, { trace: r.trace, span: r.span })
  }
  for (const c of tools) {
    const base = { 'prompt.id': promptIds[c.prompt], tool_name: c.name, tool_use_id: c.useId }
    rec(c.end - c.dur - 2, 'tool_decision', { ...base, decision: 'accept', source: c.source, tool_source: 'builtin', permission_mode: 'default', ...idAttrs(c.agent) }, { trace: c.trace, span: c.span })
    rec(c.end, 'tool_result', { ...base, success: String(c.ok), duration_ms: String(c.dur), tool_input_size_bytes: String(60 + (c.dur % 200)), tool_result_size_bytes: String(c.ok ? 400 + (c.dur % 3000) : 120), decision_source: c.source, decision_type: 'accept', ...idAttrs(c.agent) }, { trace: c.trace, span: c.span })
  }
  for (const e of errors) {
    rec(e.t + 900, 'api_error', { 'prompt.id': promptIds[e.prompt], model: e.agent.model, error: 'Overloaded', status_code: 529, duration_ms: 900, attempt: e.attempt, speed: 'normal', query_source: `agent:builtin:${e.agent.type}`, effort: 'medium', 'agent.name': e.agent.type, ...idAttrs(e.agent) }, { trace: e.trace, span: e.parent })
  }
  // only Agent-tool subagents that finish are reported done by the engine
  for (const a of AGENTS.filter(x => x.status === 'done' && !x.run)) {
    const mine = requests.filter(r => r.agent === a)
    const last = mine[mine.length - 1]
    rec(a.at.end, 'subagent_completed', {
      'prompt.id': promptIds[ctxOf.get(a.key).prompt], agent_type: a.type, 'agent.source': 'built-in', is_built_in: true, is_async: true,
      total_tokens: last.input + last.output, total_tool_uses: tools.filter(c => c.agent === a).length, duration_ms: a.at.end - a.at.start,
      model: a.model, final_model: a.model, model_swapped: false, agent_id: ids[a.key], ...(a.parent ? { parent_agent_id: ids[a.parent] } : {}),
    }, { trace: ctxOf.get(a.key).trace, span: ctxOf.get(a.key).span })
  }
  engineLogs.sort((x, y) => x.t - y.t)

  const engineResource = { 'host.arch': 'amd64', 'os.type': 'linux', 'os.version': '6.8.0', 'service.name': 'claude-code', 'service.version': ENGINE }
  // one POST per prompt's stretch, as the engine batches them
  const bounds = [...PROMPTS.map(p => at(p)), Infinity]
  const logs = []
  for (let i = 0; i < PROMPTS.length; i++) {
    const part = engineLogs.map((r, seq) => ({ ...r, seq })).filter(r => r.t >= (i === 0 ? -Infinity : bounds[i]) && r.t < bounds[i + 1])
    if (part.length === 0) continue
    logs.push({
      resourceLogs: [{
        resource: { attributes: engineAttrs(engineResource) },
        scopeLogs: [{
          scope: { name: 'com.anthropic.claude_code.events', version: ENGINE },
          logRecords: part.map(r => ({
            timeUnixNano: ns(r.t), observedTimeUnixNano: ns(r.t),
            body: { stringValue: `claude_code.${r.name}` },
            attributes: engineAttrs({ ...common, 'event.name': r.name, 'event.timestamp': new Date(r.t).toISOString(), 'event.sequence': r.seq, ...r.attrs }),
            droppedAttributesCount: 0, flags: 1, traceId: r.link.trace, spanId: r.link.span,
          })),
        }],
      }],
    })
  }

  // --- skyggn's own records: a snapshot of a subject whenever it changes ---
  const skyggn = []
  const send = (t, name, severity, fields) => skyggn.push({ t: t + NOTICE_MS, name, severity, fields })
  const figuresOf = (a, t) => {
    const mine = requests.filter(r => r.agent === a && r.t + r.dur <= t)
    const sum = k => mine.reduce((n, r) => n + r[k], 0)
    const f = { steps: mine.length, tool_calls: tools.filter(c => c.agent === a && c.end <= t).length, input: sum('input'), output: sum('output'), cacheRead: sum('cacheRead'), cacheWrite: sum('cacheWrite') }
    f.tokens = f.input + f.output + f.cacheRead + f.cacheWrite
    return f
  }
  const runOf = a => (a.run ? RUNS.find(r => r.key === a.run) : undefined)
  const agentFields = (a, t, state, found) => {
    const f = figuresOf(a, t)
    const run = runOf(a)
    const ended = ['done', 'failed', 'stopped'].includes(state)
    return [
      ['agent_id', ids[a.key]],
      ['parent_agent_id', a.parent ? ids[a.parent] : undefined],
      ['workflow.run_id', run ? runIds[run.key] : undefined],
      ['workflow.name', run ? run.name : undefined],
      ['agent.name', a.label ?? a.type],
      ['agent_type', a.type],
      ['model', a.model],
      ['state', state],
      ['why', state === 'failed' ? a.why : undefined],
      ['found', ended && found ? a.found : undefined],
      ['background', a.background === true],
      ['started_at', a.at.start],
      ['ended_at', ended ? a.at.end : undefined],
      ['duration_ms', (ended ? a.at.end : t) - a.at.start],
      ['steps', f.steps],
      ['tool_calls', f.tool_calls],
      ['tokens', f.tokens],
      ['input_tokens', f.input],
      ['output_tokens', f.output],
      ['cache_read_tokens', f.cacheRead],
      ['cache_creation_tokens', f.cacheWrite],
    ]
  }
  const severityOf = state => (state === 'failed' ? 'ERROR' : state === 'quiet' ? 'WARN' : 'INFO')
  // what each agent looked like over time, as the pane would say it
  const changes = [] // { t, a, state }
  for (const a of AGENTS) {
    changes.push({ t: a.at.start, a, state: 'running' })
    const marks = timeline[a.key]
    let last = a.at.start
    let lastSent = a.at.start
    let lastFigs = ''
    for (const m of marks) {
      if (m.t - last > QUIET_MS) {
        changes.push({ t: last + QUIET_MS, a, state: 'quiet' })
        changes.push({ t: m.t, a, state: 'running', back: true })
        lastSent = m.t
      }
      last = m.t
      const figs = JSON.stringify(figuresOf(a, m.t))
      const ending = a.at.end !== undefined && m.t >= a.at.end - 1
      // an answer that lands once the agent is held or being stopped does not undo that
      const held = a.waitAt && m.t >= at(a.waitAt)
      const stopping = a.stopAt && m.t >= at(a.stopAt)
      if (!ending && !stopping && m.t - lastSent >= 30000 && figs !== lastFigs) {
        changes.push({ t: m.t, a, state: held ? 'waiting' : 'running' })
        lastSent = m.t
        lastFigs = figs
      }
    }
    if (a.waitAt) changes.push({ t: at(a.waitAt), a, state: 'waiting' })
    if (a.stopAt) changes.push({ t: at(a.stopAt), a, state: 'stopping' })
    if (a.at.end !== undefined) changes.push({ t: a.at.end, a, state: a.status, found: !a.late })
    if (a.at.end !== undefined && a.late) changes.push({ t: a.at.end + a.late, a, state: a.status, found: true })
  }
  changes.sort((x, y) => x.t - y.t)
  // the session's own record keeps its start as started_at; its pick, like its id, project and
  // start, goes on every record
  send(start + 1000, 'session', 'INFO', [['surface', 'terminal'], ['skyggn.version', SKYGGN], ['started_at', start]])
  for (const c of changes) send(c.t, 'agent', severityOf(c.state), agentFields(c.a, c.t, c.state, c.found))

  // each run: on its start, on each change of its agents, every 30 s of progress, halted, ended
  for (const r of RUNS) {
    const mine = AGENTS.filter(a => a.run === r.key)
    const moments = [at(r.start), ...changes.filter(c => c.a.run === r.key).map(c => c.t), ...(r.haltedAt ? [at(r.haltedAt)] : []), ...(r.end ? [at(r.end)] : [])].sort((x, y) => x - y)
    let lastSig = ''
    let lastSent = -Infinity
    for (const t of [...new Set(moments)]) {
      const shown = mine.filter(a => a.at.start <= t)
      const ended = shown.filter(a => a.at.end !== undefined && a.at.end <= t)
      const failed = ended.filter(a => a.status === 'failed')
      const over = r.end !== undefined && t >= at(r.end)
      const halted = r.haltedAt !== undefined && t >= at(r.haltedAt)
      // a stopped run reads running while one of its agents still works, then stopped
      const atWork = mine.some(a => a.at.start <= t && !(a.at.end <= t))
      const state = over ? 'done' : halted && !atWork ? 'stopped' : 'running'
      const until = over ? at(r.end) : state === 'stopped' ? Math.max(at(r.haltedAt), ...ended.map(a => a.at.end)) : t
      const tokens = shown.reduce((n, a) => n + figuresOf(a, t).tokens, 0)
      const sig = JSON.stringify([state, halted, shown.length, ended.length, failed.length])
      if (sig === lastSig && t - lastSent < 30000) continue
      lastSig = sig
      lastSent = t
      send(t, 'workflow', 'INFO', [
        ['workflow.run_id', runIds[r.key]], ['workflow.name', r.name], ['state', state], ['halted', halted || undefined],
        ['agents', shown.length], ['agents_ended', ended.length], ['agents_failed', failed.length], ['tokens', tokens],
        ['started_at', at(r.start)], ['ended_at', over ? at(r.end) : undefined], ['duration_ms', until - at(r.start)],
      ])
    }
  }
  for (const x of TASKS) {
    const fields = state => {
      const ended = state !== 'running'
      return [
        ['task_id', taskIds[x.key]], ['task_kind', x.kind], ['task.name', x.name ?? x.kind], ['state', state],
        ['agent_id', x.owner ? ids[x.owner] : undefined], ['started_at', at(x.start)], ['ended_at', ended ? at(x.end) : undefined],
        ['duration_ms', (ended ? at(x.end) : at(x.start)) - at(x.start)],
      ]
    }
    send(at(x.start), 'task', 'INFO', fields('running'))
    send(at(x.end), 'task', x.status === 'failed' ? 'ERROR' : 'INFO', fields(x.status))
  }
  skyggn.sort((x, y) => x.t - y.t)
  const SEVERITY = { INFO: 9, WARN: 13, ERROR: 17 }
  // Every record says which session it is of in full, so any one of them in a range names the
  // session and says when it began.
  const facts = [['session.started_at', start], ['session.pick', pickOf(start, PROJECT, sessionId)]]
  // skyggn sends up to 200 records in one POST
  for (let i = 0; i < skyggn.length; i += 200) {
    logs.push({
      resourceLogs: [{
        resource: { attributes: skyggnAttrs([['service.name', 'skyggn'], ['service.version', SKYGGN]]) },
        scopeLogs: [{
          scope: { name: 'skyggn', version: SKYGGN },
          logRecords: skyggn.slice(i, i + 200).map(r => ({
            timeUnixNano: ns(r.t), observedTimeUnixNano: ns(r.t), severityNumber: SEVERITY[r.severity], severityText: r.severity,
            body: { stringValue: `skyggn.${r.name}` },
            attributes: skyggnAttrs([['event.name', r.name], ['session.id', sessionId], ['project', PROJECT], ...facts, ...r.fields]),
          })),
        }],
      }],
    })
  }

  // --- traces: one body per trace, spans in time order ---
  const traces = []
  for (const trace of [...new Set(spans.map(s => s.traceId))]) {
    const mine = spans.filter(s => s.traceId === trace).sort((x, y) => x.start - y.start)
    traces.push({
      resourceSpans: [{
        resource: { attributes: engineAttrs(engineResource) },
        scopeSpans: [{
          scope: { name: 'com.anthropic.claude_code.tracing', version: '1.0.0' },
          spans: mine.map(s => ({
            traceId: s.traceId, spanId: s.spanId, ...(s.parentSpanId ? { parentSpanId: s.parentSpanId } : {}), name: s.name, kind: 1,
            startTimeUnixNano: ns(s.start), endTimeUnixNano: ns(Math.max(s.end, s.start + 1)),
            attributes: engineAttrs({ ...common, ...s.attributes }), droppedAttributesCount: 0, events: [], droppedEventsCount: 0,
            status: { code: s.status }, links: [], droppedLinksCount: 0, flags: 257,
          })),
        }],
      }],
    })
  }

  // --- metrics: the four counters, cumulative, every two minutes and once at the end ---
  const series = new Map() // key -> { name, attrs, start, points: [[t, add]] }
  const add = (name, attrs, t, value) => {
    const key = name + JSON.stringify(attrs)
    if (!series.has(key)) series.set(key, { name, attrs, start: t, adds: [] })
    series.get(key).adds.push([t, value])
  }
  add('claude_code.session.count', { start_type: 'fresh' }, start + 50, 1)
  for (const r of requests) {
    const a = r.agent
    const attrs = { model: r.model, query_source: a ? 'subagent' : 'main', effort: 'medium', ...(a ? { 'agent.name': a.type } : {}) }
    const t = r.t + r.dur
    add('claude_code.cost.usage', attrs, t, r.cost)
    for (const [type, k] of [['input', 'input'], ['output', 'output'], ['cacheRead', 'cacheRead'], ['cacheCreation', 'cacheWrite']]) add('claude_code.token.usage', { ...attrs, type }, t, r[k])
  }
  PROMPTS.forEach((p, i) => {
    add('claude_code.active_time.total', { type: 'user' }, at(p), 4 + i * 2.5)
    add('claude_code.active_time.total', { type: 'cli' }, interactions[i].end, (interactions[i].end - interactions[i].t) / 1000)
  })
  const META = {
    'claude_code.session.count': ['Count of CLI sessions started', ''],
    'claude_code.active_time.total': ['Total active time in seconds', 's'],
    'claude_code.cost.usage': ['Cost of the Claude Code session', 'USD'],
    'claude_code.token.usage': ['Number of tokens used', 'tokens'],
  }
  const times = []
  for (let t = start + MIN; t < now - 5000; t += 2 * MIN) times.push(t)
  times.push(now - 2000)
  const metrics = times.map(t => ({
    resourceMetrics: [{
      resource: { attributes: engineAttrs(engineResource) },
      scopeMetrics: [{
        scope: { name: 'com.anthropic.claude_code', version: ENGINE },
        metrics: Object.entries(META).map(([name, [description, unit]]) => ({
          name, description, unit,
          sum: {
            aggregationTemporality: 2, isMonotonic: true,
            dataPoints: [...series.values()].filter(s => s.name === name && s.start <= t).map(s => ({
              attributes: engineAttrs({ ...common, ...s.attrs }), startTimeUnixNano: ns(s.start), timeUnixNano: ns(t),
              asDouble: s.adds.filter(([w]) => w <= t).reduce((n, [, v]) => n + v, 0),
            })),
          },
        })).filter(m => m.sum.dataPoints.length > 0),
      }],
    }],
  }))

  // --- skyggn's own gauge: the session's point, one a minute while it sends, each in a body of
  // its own as the mod POSTs it. It is what the session dashboard's picker reads. Like the
  // counters it lies within the last 25 minutes: Prometheus refuses a point too far behind its
  // newest (30 minutes was the least seen), and the collector then drops every point it had
  // batched with that one.
  for (let t = start + 1000; t <= now; t += MIN) {
    metrics.push({
      resourceMetrics: [{
        resource: { attributes: skyggnAttrs([['service.name', 'skyggn'], ['service.version', SKYGGN]]) },
        scopeMetrics: [{
          scope: { name: 'skyggn', version: SKYGGN },
          metrics: [{
            name: 'skyggn.session.info', unit: '',
            gauge: { dataPoints: [{ timeUnixNano: ns(t), asInt: '1', attributes: skyggnAttrs([['session.id', sessionId], ['session.pick', pickOf(start, PROJECT, sessionId)], ['project', PROJECT], ['session.started_at', start]]) }] },
          }],
        }],
      }],
    })
  }

  return { logs, metrics, traces }
}

function uuid(hex) {
  return `${hex(8)}-${hex(4)}-4${hex(3)}-8${hex(3)}-${hex(12)}`
}

// The engine's attributes, as its exporter spells them: whole numbers as JSON numbers.
function engineAttrs(o) {
  return Object.entries(o).map(([key, v]) => ({ key, value: engineValue(v) }))
}
function engineValue(v) {
  if (typeof v === 'boolean') return { boolValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { intValue: v } : { doubleValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(engineValue) } }
  return { stringValue: String(v) }
}

// skyggn's attributes, as its contract spells them: whole numbers as strings of digits, nothing
// empty sent.
function skyggnAttrs(pairs) {
  return pairs.filter(([, v]) => v !== undefined && v !== '').map(([key, v]) => ({
    key,
    value: typeof v === 'boolean' ? { boolValue: v } : typeof v === 'number' ? { intValue: String(Math.round(v)) } : { stringValue: v },
  }))
}
