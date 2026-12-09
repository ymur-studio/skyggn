import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { loadBoard } from '../lib/dashboard-files.mjs'
import { offeredBy, pickerOf, pickerSeries } from '../lib/grafana-check.mjs'
import { demoPayloads, pickOf } from '../lib/grafana-demo.mjs'

const NOW = Date.UTC(2026, 10, 23, 9, 0, 0)
const MIN = 60 * 1000
const VERSION = JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8')).version
const SPANS = ['claude_code.interaction', 'claude_code.llm_request', 'claude_code.tool', 'claude_code.tool.blocked_on_user', 'claude_code.tool.execution']

const value = v => Object.values(v)[0]
const attrsOf = list => Object.fromEntries(list.map(a => [a.key, value(a.value)]))
const ms = nanos => Number(BigInt(nanos) / 1000000n)

// Every log record of the sample, with its service and its attributes as a plain object.
function records(p) {
  return p.logs.flatMap(body => body.resourceLogs.flatMap(rl => {
    const service = attrsOf(rl.resource.attributes)['service.name']
    return rl.scopeLogs.flatMap(sl => sl.logRecords.map(r => ({ service, r, a: attrsOf(r.attributes), scope: sl.scope })))
  }))
}
const spansOf = p => p.traces.flatMap(b => b.resourceSpans.flatMap(rs => rs.scopeSpans.flatMap(ss => ss.spans)))
// The metrics bodies by who sends them: the engine's four counters, and skyggn's session point.
const serviceOfMetrics = b => attrsOf(b.resourceMetrics[0].resource.attributes)['service.name']
const engineMetrics = p => p.metrics.filter(b => serviceOfMetrics(b) !== 'skyggn')
const infoBodies = p => p.metrics.filter(b => serviceOfMetrics(b) === 'skyggn')
const pointsOf = p => engineMetrics(p).flatMap(b => b.resourceMetrics.flatMap(rm => rm.scopeMetrics.flatMap(sm => sm.metrics.flatMap(m => m.sum.dataPoints.map(d => ({ m, d, a: attrsOf(d.attributes) }))))))
const infoPointsOf = p => infoBodies(p).flatMap(b => b.resourceMetrics.flatMap(rm => rm.scopeMetrics.flatMap(sm => sm.metrics.flatMap(m => m.gauge.dataPoints.map(d => ({ m, d, a: attrsOf(d.attributes), resource: attrsOf(rm.resource.attributes), scope: sm.scope }))))))
// The newest skyggn record of each subject of one kind.
function newest(p, name, key) {
  const out = new Map()
  for (const x of records(p).filter(x => x.service === 'skyggn' && x.a['event.name'] === name)) out.set(x.a[key], x)
  return out
}
const engine = (p, name) => records(p).filter(x => x.service === 'claude-code' && x.a['event.name'] === name)

function isAnyValue(v) {
  const keys = Object.keys(v)
  if (keys.length !== 1) return false
  const [k] = keys
  if (k === 'stringValue') return typeof v[k] === 'string'
  if (k === 'boolValue') return typeof v[k] === 'boolean'
  if (k === 'doubleValue') return typeof v[k] === 'number' && Number.isFinite(v[k])
  if (k === 'intValue') return (typeof v[k] === 'number' && Number.isInteger(v[k])) || (typeof v[k] === 'string' && /^-?\d+$/.test(v[k]))
  if (k === 'arrayValue') return Array.isArray(v[k].values) && v[k].values.every(isAnyValue)
  return false
}
const isNanos = s => typeof s === 'string' && /^\d{19}$/.test(s)

test('the sample is the same for the same now, and a new session for another', () => {
  assert.deepEqual(demoPayloads({ now: NOW }), demoPayloads({ now: NOW }))
  const ids = n => new Set(records(demoPayloads({ now: n })).map(x => x.a['session.id']))
  assert.notDeepEqual([...ids(NOW)], [...ids(NOW + 1000)])
})

test('every logs body is OTLP/HTTP JSON for /v1/logs', () => {
  const p = demoPayloads({ now: NOW })
  assert.ok(p.logs.length > 0)
  for (const body of p.logs) {
    assert.deepEqual(JSON.parse(JSON.stringify(body)), body)
    assert.ok(Array.isArray(body.resourceLogs) && body.resourceLogs.length > 0)
    for (const rl of body.resourceLogs) {
      assert.ok(rl.resource.attributes.every(a => typeof a.key === 'string' && isAnyValue(a.value)))
      for (const sl of rl.scopeLogs) {
        assert.equal(typeof sl.scope.name, 'string')
        assert.ok(sl.logRecords.length > 0 && sl.logRecords.length <= 200, 'at most 200 records in one POST')
        for (const r of sl.logRecords) {
          assert.ok(isNanos(r.timeUnixNano) && isNanos(r.observedTimeUnixNano))
          assert.equal(typeof r.body.stringValue, 'string')
          assert.ok(r.attributes.every(a => typeof a.key === 'string' && isAnyValue(a.value)), r.body.stringValue)
          if (r.traceId !== undefined) assert.match(r.traceId, /^[0-9a-f]{32}$/)
          if (r.spanId !== undefined) assert.match(r.spanId, /^[0-9a-f]{16}$/)
        }
      }
    }
  }
})

test('every metrics body of the engine is OTLP/HTTP JSON for /v1/metrics: the four cumulative sums', () => {
  const p = demoPayloads({ now: NOW })
  const names = new Set()
  for (const body of engineMetrics(p)) {
    for (const rm of body.resourceMetrics) {
      assert.ok(rm.resource.attributes.every(a => isAnyValue(a.value)))
      for (const sm of rm.scopeMetrics) {
        assert.equal(sm.scope.name, 'com.anthropic.claude_code')
        for (const m of sm.metrics) {
          names.add(m.name)
          assert.equal(m.sum.aggregationTemporality, 2)
          assert.equal(m.sum.isMonotonic, true)
          for (const d of m.sum.dataPoints) {
            assert.ok(isNanos(d.startTimeUnixNano) && isNanos(d.timeUnixNano))
            assert.ok(BigInt(d.startTimeUnixNano) <= BigInt(d.timeUnixNano))
            assert.ok(typeof d.asDouble === 'number' && d.asDouble >= 0)
            assert.ok(d.attributes.every(a => isAnyValue(a.value)))
          }
        }
      }
    }
  }
  assert.deepEqual([...names].sort(), ['claude_code.active_time.total', 'claude_code.cost.usage', 'claude_code.session.count', 'claude_code.token.usage'])
  const units = Object.fromEntries(engineMetrics(p).at(-1).resourceMetrics[0].scopeMetrics[0].metrics.map(m => [m.name, m.unit]))
  assert.deepEqual(units, { 'claude_code.session.count': '', 'claude_code.active_time.total': 's', 'claude_code.cost.usage': 'USD', 'claude_code.token.usage': 'tokens' })
})

test('every traces body is OTLP/HTTP JSON for /v1/traces, with real span names and whole trees', () => {
  const p = demoPayloads({ now: NOW })
  for (const body of p.traces) {
    const spans = body.resourceSpans.flatMap(rs => rs.scopeSpans.flatMap(ss => ss.spans))
    const ids = new Set(spans.map(s => s.spanId))
    assert.equal(new Set(spans.map(s => s.traceId)).size, 1, 'one trace per body')
    for (const s of spans) {
      assert.match(s.traceId, /^[0-9a-f]{32}$/)
      assert.match(s.spanId, /^[0-9a-f]{16}$/)
      assert.ok(SPANS.includes(s.name), s.name)
      assert.ok(BigInt(s.startTimeUnixNano) < BigInt(s.endTimeUnixNano))
      assert.ok([0, 2].includes(s.status.code))
      assert.ok(s.attributes.every(a => isAnyValue(a.value)))
      if (s.parentSpanId !== undefined) assert.ok(ids.has(s.parentSpanId), 'a parent in the same trace')
    }
    assert.equal(spans.filter(s => s.parentSpanId === undefined).length, 1, 'one root')
  }
  // a subagent's requests hang under the Agent call's execution span, as the engine nests them
  const spans = spansOf(p)
  const byId = new Map(spans.map(s => [s.spanId, s]))
  const agentWork = spans.filter(s => s.name === 'claude_code.llm_request' && attrsOf(s.attributes).agent_id)
  assert.ok(agentWork.length > 0)
  for (const s of agentWork) assert.equal(byId.get(s.parentSpanId).name, 'claude_code.tool.execution')
})

test('nothing but one sample- session, everywhere', () => {
  const p = demoPayloads({ now: NOW })
  const ids = new Set([
    ...records(p).map(x => x.a['session.id']),
    ...pointsOf(p).map(x => x.a['session.id']),
    ...infoPointsOf(p).map(x => x.a['session.id']),
    ...spansOf(p).map(s => attrsOf(s.attributes)['session.id']),
  ])
  assert.equal(ids.size, 1)
  assert.match([...ids][0], /^sample-/)
  const services = new Set(records(p).map(x => x.service))
  assert.deepEqual([...services].sort(), ['claude-code', 'skyggn'])
})

test('metric points lie in the last 30 minutes, in order, never going down', () => {
  const p = demoPayloads({ now: NOW })
  const series = new Map()
  let last = 0
  for (const body of engineMetrics(p)) {
    const times = body.resourceMetrics.flatMap(rm => rm.scopeMetrics.flatMap(sm => sm.metrics.flatMap(m => m.sum.dataPoints.map(d => ms(d.timeUnixNano)))))
    assert.equal(new Set(times).size, 1, 'one time per body')
    assert.ok(times[0] > last, 'bodies in time order')
    last = times[0]
  }
  for (const { m, d } of pointsOf(p)) {
    for (const t of [ms(d.startTimeUnixNano), ms(d.timeUnixNano)]) assert.ok(t >= NOW - 30 * MIN && t <= NOW, `${m.name} at ${NOW - t} ms ago`)
    const key = m.name + JSON.stringify(d.attributes)
    const before = series.get(key)
    if (before) {
      assert.ok(ms(d.timeUnixNano) > before.t)
      assert.ok(d.asDouble >= before.v)
      assert.equal(d.startTimeUnixNano, before.start, 'a series keeps its start')
    }
    series.set(key, { t: ms(d.timeUnixNano), v: d.asDouble, start: d.startTimeUnixNano })
  }
  assert.ok(engineMetrics(p).length >= 5, 'several points over the session')
})

test('engine records are shaped as Claude Code exports them', () => {
  const p = demoPayloads({ now: NOW })
  const en = records(p).filter(x => x.service === 'claude-code')
  const names = new Set(en.map(x => x.a['event.name']))
  for (const n of ['user_prompt', 'api_request', 'tool_result', 'tool_decision', 'api_error', 'subagent_completed']) assert.ok(names.has(n), n)
  for (const x of en) {
    assert.equal(x.r.body.stringValue, `claude_code.${x.a['event.name']}`)
    assert.equal(x.scope.name, 'com.anthropic.claude_code.events')
    assert.equal(x.r.severityNumber, undefined, 'the engine sends no severity')
    for (const k of ['user.id', 'session.id', 'event.timestamp', 'event.sequence', 'terminal.type']) assert.ok(k in x.a, `${x.a['event.name']} ${k}`)
    // nothing the default export leaves out
    for (const k of ['tool_input', 'tool_parameters', 'full_command']) assert.ok(!(k in x.a))
  }
  for (const x of engine(p, 'user_prompt')) assert.equal(x.a.prompt, '<REDACTED>')
  for (const x of engine(p, 'api_request')) {
    for (const k of ['model', 'input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens', 'cost_usd', 'duration_ms', 'query_source']) assert.ok(k in x.a, k)
    assert.equal(typeof x.a.input_tokens, 'number')
  }
  for (const x of engine(p, 'tool_result')) assert.ok(['true', 'false'].includes(x.a.success), 'success is a string, as the engine sends it')
  const tools = new Set(engine(p, 'tool_result').map(x => x.a.tool_name))
  assert.ok(tools.size >= 5, 'several tools')
  assert.ok(engine(p, 'tool_result').some(x => x.a.success === 'false'), 'some failing')
  // without OTEL_LOG_TOOL_DETAILS the engine calls every workflow `custom`
  for (const x of en.filter(x => 'workflow.run_id' in x.a)) assert.equal(x.a['workflow.name'], 'custom')
  // records inside a prompt carry its trace
  const traces = new Set(spansOf(p).map(s => s.traceId))
  for (const x of en) assert.ok(traces.has(x.r.traceId), `${x.a['event.name']} names a trace that was sent`)
  const seq = en.map(x => x.a['event.sequence']).sort((a, b) => a - b)
  assert.deepEqual(seq, seq.map((_, i) => i), 'event.sequence counts the session')
})

test('subagent_completed only where the engine sends it: Agent-tool subagents that finish', () => {
  const p = demoPayloads({ now: NOW })
  const agents = newest(p, 'agent', 'agent_id')
  const completed = engine(p, 'subagent_completed').map(x => x.a.agent_id)
  const expected = [...agents.values()].filter(x => x.a.state === 'done' && !x.a['workflow.run_id']).map(x => x.a.agent_id)
  assert.deepEqual(completed.sort(), expected.sort())
  for (const x of engine(p, 'subagent_completed')) {
    const mine = engine(p, 'api_request').filter(r => r.a.agent_id === x.a.agent_id)
    const last = mine.at(-1).a
    assert.equal(x.a.total_tokens, last.input_tokens + last.output_tokens, "total_tokens is the last request's, as the engine counts it")
  }
})

test('skyggn records follow the contract', () => {
  const p = demoPayloads({ now: NOW })
  const sk = records(p).filter(x => x.service === 'skyggn')
  const resource = attrsOf(p.logs.find(b => attrsOf(b.resourceLogs[0].resource.attributes)['service.name'] === 'skyggn').resourceLogs[0].resource.attributes)
  assert.deepEqual(resource, { 'service.name': 'skyggn', 'service.version': VERSION })
  const SEVERITY = { INFO: 9, WARN: 13, ERROR: 17 }
  for (const x of sk) {
    const name = x.a['event.name']
    assert.ok(['agent', 'workflow', 'task', 'session'].includes(name))
    assert.equal(x.r.body.stringValue, `skyggn.${name}`)
    assert.deepEqual(x.scope, { name: 'skyggn', version: VERSION })
    assert.equal(x.r.severityNumber, SEVERITY[x.r.severityText])
    assert.equal(x.r.timeUnixNano, x.r.observedTimeUnixNano)
    assert.ok(x.a['session.id'] && x.a.project)
    for (const a of x.r.attributes) {
      assert.ok(!('stringValue' in a.value) || a.value.stringValue !== '', `${a.key} is never sent empty`)
      assert.ok(!('intValue' in a.value) || /^\d+$/.test(a.value.intValue), `${a.key} as a string of digits`)
      assert.ok(!('doubleValue' in a.value), 'whole numbers only')
    }
    const failed = x.a.state === 'failed'
    const want = failed ? 'ERROR' : name === 'agent' && x.a.state === 'quiet' ? 'WARN' : 'INFO'
    assert.equal(x.r.severityText, want, `${name} ${x.a.state}`)
  }
  assert.equal(sk.filter(x => x.a['event.name'] === 'session').length, 1, 'one session record')
  const session = sk.find(x => x.a['event.name'] === 'session').a
  assert.deepEqual(Object.keys(session).sort(), ['event.name', 'project', 'session.id', 'session.pick', 'session.started_at', 'skyggn.version', 'started_at', 'surface'])
  const AGENT = ['agent_id', 'agent.name', 'state', 'background', 'started_at', 'duration_ms', 'steps', 'tool_calls', 'tokens', 'input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens']
  const ALLOWED_AGENT = [...AGENT, 'event.name', 'session.id', 'project', 'session.started_at', 'session.pick', 'parent_agent_id', 'workflow.run_id', 'workflow.name', 'agent_type', 'model', 'presumed', 'why', 'found', 'ended_at']
  for (const x of sk.filter(x => x.a['event.name'] === 'agent')) {
    for (const k of AGENT) assert.ok(k in x.a, `agent ${k}`)
    for (const k of Object.keys(x.a)) assert.ok(ALLOWED_AGENT.includes(k), `agent carries ${k}`)
    assert.ok(['running', 'quiet', 'waiting', 'stopping', 'done', 'failed', 'stopped'].includes(x.a.state))
    assert.equal('ended_at' in x.a, ['done', 'failed', 'stopped'].includes(x.a.state))
    assert.equal('why' in x.a, x.a.state === 'failed')
    // a report goes out only once the agent has ended
    if ('found' in x.a) assert.ok(['done', 'failed', 'stopped'].includes(x.a.state), `found on ${x.a.state}`)
    assert.equal(Number(x.a.tokens), ['input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens'].reduce((n, k) => n + Number(x.a[k]), 0))
  }
  for (const x of sk.filter(x => x.a['event.name'] === 'workflow')) {
    for (const k of ['workflow.run_id', 'workflow.name', 'state', 'agents', 'agents_ended', 'agents_failed', 'tokens', 'started_at', 'duration_ms']) assert.ok(k in x.a, `workflow ${k}`)
    assert.ok(['running', 'done', 'failed', 'stopped'].includes(x.a.state))
  }
  for (const x of sk.filter(x => x.a['event.name'] === 'task')) {
    for (const k of ['task_id', 'task_kind', 'task.name', 'state', 'started_at', 'duration_ms']) assert.ok(k in x.a, `task ${k}`)
    assert.ok(['shell', 'monitor'].includes(x.a.task_kind))
  }
  // never an agent's words, a tool line or a command
  for (const x of sk) for (const k of ['task', 'said', 'report', 'prompt', 'command', 'lastTool', 'trace', 'calls', 'note']) assert.ok(!(k in x.a), k)
})

test('the sample holds what the dashboards show', () => {
  const p = demoPayloads({ now: NOW })
  const agents = [...newest(p, 'agent', 'agent_id').values()].map(x => x.a)
  assert.ok(agents.length >= 10 && agents.length <= 14, `about a dozen agents, ${agents.length}`)
  assert.equal(new Set(agents.map(a => a.model)).size, 2, 'two models')
  const failed = agents.filter(a => a.state === 'failed')
  assert.equal(failed.length, 1)
  assert.ok(failed[0].why)
  // one stopped from the pane, one cut short when its workflow was stopped
  assert.equal(agents.filter(a => a.state === 'stopped').length, 2)
  const states = new Map()
  for (const x of records(p).filter(x => x.service === 'skyggn' && x.a['event.name'] === 'agent')) states.set(x.a.agent_id, [...(states.get(x.a.agent_id) ?? []), x.a.state])
  assert.ok([...states.values()].some(s => s.includes('quiet') && s.indexOf('running', s.indexOf('quiet')) > 0), 'one went quiet and came back')
  assert.ok([...states.values()].some(s => s.includes('stopping')), 'a stop on its way')
  assert.ok(agents.some(a => a.state === 'running'), 'one still at work')
  assert.ok([...states.values()].some(s => s.includes('waiting')), 'one held')
  // once held, stopping or ended, an agent never reads running again
  for (const s of states.values()) {
    const settled = s.findIndex(x => ['waiting', 'stopping', 'done', 'failed', 'stopped'].includes(x))
    if (settled >= 0) assert.ok(!s.slice(settled).includes('running'), s.join(' '))
  }
  assert.ok(agents.some(a => a.parent_agent_id), 'a nested agent')
  const runs = [...newest(p, 'workflow', 'workflow.run_id').values()].map(x => x.a)
  const ended = runs.find(r => r.state === 'done')
  assert.ok(ended && ended.agents === '4' && ended.agents_ended === '4', 'a workflow of four that ends')
  // a halted workflow is stopped, with nothing of it at work
  const halted = runs.find(r => r.halted === true)
  assert.ok(halted && halted.state === 'stopped' && halted.agents === halted.agents_ended, 'a halted workflow, stopped')
  assert.ok(agents.filter(a => a['workflow.run_id'] === halted['workflow.run_id']).every(a => ['done', 'failed', 'stopped'].includes(a.state)))
  const tasks = [...newest(p, 'task', 'task_id').values()].map(x => x.a)
  assert.deepEqual(tasks.map(t => t.state).sort(), ['done', 'failed', 'stopped'])
  assert.ok(tasks.some(t => t['task.name'] === t.task_kind), 'a task with no description goes by its kind')
  // progress: an agent at work sends its growing figures, at most every 30 s
  const progress = new Map()
  for (const x of records(p).filter(x => x.service === 'skyggn' && x.a['event.name'] === 'agent' && x.a.state === 'running')) progress.set(x.a.agent_id, [...(progress.get(x.a.agent_id) ?? []), x])
  const busy = [...progress.values()].filter(l => l.length >= 3)
  assert.ok(busy.length > 0, 'progress records')
  for (const list of busy) {
    for (let i = 1; i < list.length; i++) {
      const gap = ms(list[i].r.timeUnixNano) - ms(list[i - 1].r.timeUnixNano)
      assert.ok(gap >= 30000 || list[i].a.state !== list[i - 1].a.state || i === 1, `progress ${gap} ms after the last`)
      assert.ok(Number(list[i].a.tokens) >= Number(list[i - 1].a.tokens))
    }
  }
})

test('a workflow agent given no label goes by its type, and two agents share a name', () => {
  const p = demoPayloads({ now: NOW })
  const agents = [...newest(p, 'agent', 'agent_id').values()].map(x => x.a)
  const byType = agents.filter(a => a['workflow.run_id'] && a['agent.name'] === a.agent_type)
  assert.ok(byType.length >= 1, 'a workflow agent named by its type')
  const names = new Map()
  for (const a of agents) names.set(a['agent.name'], [...(names.get(a['agent.name']) ?? []), a.agent_id])
  assert.ok([...names.values()].some(ids => new Set(ids).size >= 2), 'two agents, one name')
})

test('the same ids on both sides, so the joins show', () => {
  const p = demoPayloads({ now: NOW })
  const agents = newest(p, 'agent', 'agent_id')
  const engineAgents = new Set(records(p).filter(x => x.service === 'claude-code' && x.a.agent_id).map(x => x.a.agent_id))
  assert.deepEqual([...engineAgents].sort(), [...agents.keys()].sort(), 'card id = agent_id')
  for (const x of agents.values()) if (x.a.parent_agent_id) assert.ok(agents.has(x.a.parent_agent_id))
  for (const x of engine(p, 'api_request').filter(x => x.a.parent_agent_id)) assert.equal(agents.get(x.a.agent_id).a.parent_agent_id, x.a.parent_agent_id)
  const runs = new Set(newest(p, 'workflow', 'workflow.run_id').keys())
  const engineRuns = new Set(records(p).filter(x => x.service === 'claude-code' && x.a['workflow.run_id']).map(x => x.a['workflow.run_id']))
  assert.deepEqual([...engineRuns].sort(), [...runs].sort(), 'run id = workflow.run_id')
  for (const x of agents.values()) {
    const mine = engine(p, 'api_request').filter(r => r.a.agent_id === x.a.agent_id)
    if (x.a['workflow.run_id']) assert.ok(mine.every(r => r.a['workflow.run_id'] === x.a['workflow.run_id']))
    // the pane's total for an agent is what the engine billed it
    const billed = mine.reduce((n, r) => n + r.a.input_tokens + r.a.output_tokens + r.a.cache_read_tokens + r.a.cache_creation_tokens, 0)
    assert.equal(Number(x.a.tokens), billed, x.a['agent.name'])
  }
  for (const x of newest(p, 'task', 'task_id').values()) if (x.a.agent_id) assert.ok(agents.has(x.a.agent_id))
  // a span in an agent names its agent
  for (const s of spansOf(p)) {
    const a = attrsOf(s.attributes)
    if (a.agent_id) assert.ok(agents.has(a.agent_id))
  }
})

test("the counters' last values are what the requests add up to", () => {
  const p = demoPayloads({ now: NOW })
  const last = engineMetrics(p).at(-1).resourceMetrics[0].scopeMetrics[0].metrics
  const sum = name => last.find(m => m.name === name).sum.dataPoints.reduce((n, d) => n + d.asDouble, 0)
  const req = engine(p, 'api_request').map(x => x.a)
  assert.equal(sum('claude_code.token.usage'), req.reduce((n, a) => n + a.input_tokens + a.output_tokens + a.cache_read_tokens + a.cache_creation_tokens, 0))
  assert.ok(Math.abs(sum('claude_code.cost.usage') - req.reduce((n, a) => n + a.cost_usd, 0)) < 1e-9)
  assert.equal(sum('claude_code.session.count'), 1)
  // main-loop points carry no agent.name, as the engine sends them
  const tokenPoints = last.find(m => m.name === 'claude_code.token.usage').sum.dataPoints.map(d => attrsOf(d.attributes))
  assert.ok(tokenPoints.some(a => a.query_source === 'main' && !('agent.name' in a)))
  assert.deepEqual([...new Set(tokenPoints.map(a => a.type))].sort(), ['cacheCreation', 'cacheRead', 'input', 'output'])
})

test('the session spans about 25 minutes, ending at now', () => {
  const p = demoPayloads({ now: NOW })
  const times = records(p).map(x => ms(x.r.timeUnixNano))
  assert.ok(Math.min(...times) >= NOW - 26 * MIN && Math.min(...times) <= NOW - 24 * MIN)
  assert.ok(Math.max(...times) <= NOW && Math.max(...times) >= NOW - MIN)
  for (const s of spansOf(p)) assert.ok(ms(s.endTimeUnixNano) <= NOW)
})

test('any now gives a sample that holds together', () => {
  for (let k = 1; k <= 40; k++) {
    const now = NOW + k * 7777777
    const p = demoPayloads({ now })
    const agents = [...newest(p, 'agent', 'agent_id').values()].map(x => x.a)
    assert.equal(agents.length, 13)
    assert.deepEqual(agents.map(a => a.state).sort(), ['done', 'done', 'done', 'done', 'done', 'done', 'done', 'done', 'done', 'failed', 'running', 'stopped', 'stopped'], `at ${now}`)
    const states = new Map()
    for (const x of records(p).filter(x => x.service === 'skyggn' && x.a['event.name'] === 'agent')) states.set(x.a.agent_id, [...(states.get(x.a.agent_id) ?? []), x.a.state])
    for (const s of states.values()) {
      const settled = s.findIndex(x => ['waiting', 'stopping', 'done', 'failed', 'stopped'].includes(x))
      if (settled >= 0) assert.ok(!s.slice(settled).includes('running'), `${s.join(' ')} at ${now}`)
    }
    for (const a of agents) {
      const billed = engine(p, 'api_request').filter(r => r.a.agent_id === a.agent_id).reduce((n, r) => n + r.a.input_tokens + r.a.output_tokens + r.a.cache_read_tokens + r.a.cache_creation_tokens, 0)
      assert.equal(Number(a.tokens), billed, `${a['agent.name']} at ${now}`)
      if (a.ended_at) assert.ok(Number(a.ended_at) <= now)
    }
    for (const { d } of pointsOf(p)) assert.ok(ms(d.startTimeUnixNano) >= now - 30 * MIN && ms(d.timeUnixNano) <= now)
    for (const { d } of infoPointsOf(p)) assert.ok(ms(d.timeUnixNano) >= now - 26 * MIN && ms(d.timeUnixNano) <= now)
  }
})

test('some agents call several tools in one step, so their tools pass their steps', () => {
  const p = demoPayloads({ now: NOW })
  const agents = [...newest(p, 'agent', 'agent_id').values()].map(x => x.a)
  const more = agents.filter(a => Number(a.tool_calls) > Number(a.steps))
  assert.ok(more.length >= 2, 'tools pass steps on some rows')
  assert.ok(agents.some(a => Number(a.tool_calls) <= Number(a.steps)), 'and not on every row')
  // the engine's side agrees: tool results beside requests, for each of those agents
  for (const a of more) {
    assert.equal(engine(p, 'api_request').filter(r => r.a.agent_id === a.agent_id).length, Number(a.steps))
    assert.equal(engine(p, 'tool_result').filter(r => r.a.agent_id === a.agent_id).length, Number(a.tool_calls))
  }
})

test('a stopped workflow reads running while one of its agents works, then stopped', () => {
  const p = demoPayloads({ now: NOW })
  const halted = [...newest(p, 'workflow', 'workflow.run_id').values()].find(x => x.a.halted === true).a
  const history = records(p).filter(x => x.service === 'skyggn' && x.a['event.name'] === 'workflow' && x.a['workflow.run_id'] === halted['workflow.run_id']).map(x => x.a)
  const first = history.findIndex(x => x.halted === true)
  assert.ok(first >= 0 && history[first].state === 'running' && history[first].agents_ended !== history[first].agents)
  assert.equal(history.at(-1).state, 'stopped')
  assert.ok(!('ended_at' in history.at(-1)), 'a halt is not an end')
})

test('the person was asked to allow a few calls, and took more than a second', () => {
  const p = demoPayloads({ now: NOW })
  const spans = spansOf(p)
  const byId = new Map(spans.map(s => [s.spanId, s]))
  const waits = spans.filter(s => s.name === 'claude_code.tool.blocked_on_user' && ms(s.endTimeUnixNano) - ms(s.startTimeUnixNano) > 1000)
  assert.ok(waits.length >= 2)
  for (const s of waits) {
    const a = attrsOf(s.attributes)
    assert.equal(a.source, 'user_temporary')
    assert.equal(a.duration_ms, ms(s.endTimeUnixNano) - ms(s.startTimeUnixNano))
    // the wait comes before the run, both under the tool's span
    const tool = byId.get(s.parentSpanId)
    assert.equal(tool.name, 'claude_code.tool')
    const exec = spans.find(x => x.parentSpanId === tool.spanId && x.name === 'claude_code.tool.execution')
    assert.ok(ms(exec.startTimeUnixNano) >= ms(s.endTimeUnixNano))
    const decision = engine(p, 'tool_decision').find(x => x.a.tool_use_id === attrsOf(tool.attributes).tool_use_id)
    assert.equal(decision.a.source, 'user_temporary')
  }
})

test("ended agents carry what they found: the failed one what went wrong, a stopped one nothing", () => {
  const p = demoPayloads({ now: NOW })
  const agents = [...newest(p, 'agent', 'agent_id').values()].map(x => x.a)
  const ended = agents.filter(a => ['done', 'failed', 'stopped'].includes(a.state))
  for (const a of agents.filter(a => !ended.includes(a))) assert.ok(!('found' in a), `${a['agent.name']} still at work`)
  for (const a of ended.filter(a => a.state === 'done')) assert.ok(a.found, `${a['agent.name']} found something`)
  assert.ok(agents.find(a => a.state === 'failed').found)
  const stopped = ended.filter(a => a.state === 'stopped')
  assert.ok(stopped.some(a => !('found' in a)), 'a stopped one found nothing')
  for (const a of ended.filter(a => a.found)) {
    const sentences = a.found.split(/(?<=[.!?])\s+/).length
    assert.ok(sentences >= 1 && sentences <= 3, `${a['agent.name']}: ${sentences} sentences`)
    // as the mod keeps a report: one cleaned line, up to 2,000 characters
    assert.ok(a.found.length <= 2000 && a.found === a.found.replace(/\s+/g, ' ').trim())
  }
  // some are long enough to be cut in a table's cell
  assert.ok(ended.some(a => a.found?.length > 120))
})

test('a report that lands after the end sends the end once more, and not again', () => {
  const p = demoPayloads({ now: NOW })
  const ends = new Map()
  for (const x of records(p).filter(x => x.service === 'skyggn' && x.a['event.name'] === 'agent' && ['done', 'failed', 'stopped'].includes(x.a.state))) ends.set(x.a.agent_id, [...(ends.get(x.a.agent_id) ?? []), x])
  const late = [...ends.values()].filter(l => l.length > 1)
  assert.equal(late.length, 1)
  const [first, again] = late[0]
  assert.equal(late[0].length, 2)
  assert.ok(!('found' in first.a) && again.a.found)
  assert.ok(ms(again.r.timeUnixNano) > ms(first.r.timeUnixNano))
  assert.deepEqual({ ...first.a }, (({ found, ...rest }) => rest)(again.a), 'the same record, with its report')
  // every other ended agent goes out once
  for (const l of ends.values()) if (l !== late[0]) assert.equal(l.length, 1)
})

// The series Prometheus makes of a sample's newest point, as the picker's query answers it: of the
// point's attributes and the resource's promoted ones, the two labels the query keeps (pickerSeries:
// its session_pick as pick, and its session_id), the newest point's time as the value.
function seriesOf(p) {
  const x = infoPointsOf(p).at(-1)
  const label = k => k.replace(/\./g, '_')
  const metric = { job: x.resource['service.name'], service_name: x.resource['service.name'], service_version: x.resource['service.version'] }
  for (const [k, v] of Object.entries(x.a)) metric[label(k)] = String(v)
  const sorted = Object.fromEntries(Object.keys(metric).sort().map(k => [k, metric[k]]))
  return { metric: pickerSeries(sorted), value: [ms(x.d.timeUnixNano) / 1000, String(ms(x.d.timeUnixNano) / 1000)] }
}

test("two samples sent in one minute read apart in the session dashboard's picker", () => {
  const picker = pickerOf(loadBoard(new URL('../../grafana/dashboards/session.json', import.meta.url), 'session.json'))
  // the sample is made from the second it is sent, so seven seconds apart is two samples of one minute
  const ps = [NOW, NOW + 7000].map(now => demoPayloads({ now }))
  const offered = offeredBy(picker, ps.map(seriesOf))
  assert.equal(offered.length, 2)
  for (const p of ps) {
    const id = infoPointsOf(p)[0].a['session.id']
    const got = offered.find(o => o.value === id)
    // the menu shows the sample's prefix and the eight that follow it; choosing it sets the whole id
    assert.ok(got, id)
    assert.ok(got.text.endsWith(` | ${id.slice(0, 'sample-'.length + 8)}`), got.text)
    assert.match(got.text, / \| sample-[0-9a-f]{8}$/)
  }
  assert.equal(offered[0].text.split(' | ')[0], offered[1].text.split(' | ')[0], 'one minute')
  assert.notEqual(offered[0].text, offered[1].text)
})

test("the sample sends the session's point, one a minute over its span, as the mod sends it", () => {
  const p = demoPayloads({ now: NOW })
  const own = records(p).find(x => x.service === 'skyggn' && x.a['event.name'] === 'session').a
  const points = infoPointsOf(p)
  // one body each, as the mod POSTs one point at a time
  assert.equal(points.length, infoBodies(p).length)
  // over the sample's span, from its first record to now, a minute apart: within the last 25
  // minutes and a bit, where Prometheus takes them, never late
  const times = points.map(x => ms(x.d.timeUnixNano))
  assert.equal(times[0], Number(own.started_at) + 1000)
  assert.ok(times.at(-1) <= NOW && times.at(-1) > NOW - MIN, 'the newest within the last minute')
  times.slice(1).forEach((t, i) => assert.equal(t - times[i], MIN))
  assert.ok(times.every(t => t >= NOW - 26 * MIN), 'none an hour old')
  for (const x of points) {
    // the seam: skyggn.session.info, a gauge of no unit, value 1, under skyggn's service
    assert.equal(x.m.name, 'skyggn.session.info')
    assert.equal(x.m.unit, '')
    assert.deepEqual(Object.keys(x.m), ['name', 'unit', 'gauge'])
    assert.ok(x.d.asInt === '1' && isNanos(x.d.timeUnixNano))
    assert.ok(x.d.attributes.every(a => isAnyValue(a.value)))
    assert.equal(x.resource['service.name'], 'skyggn')
    assert.equal(x.scope.name, 'skyggn')
    // the four attributes, the same values the session's records carry
    assert.deepEqual(x.a, { 'session.id': own['session.id'], 'session.pick': own['session.pick'], project: own.project, 'session.started_at': own['session.started_at'] })
    assert.deepEqual(x.d.attributes.find(a => a.key === 'session.started_at').value, { intValue: own['session.started_at'] })
  }
})

test("the session names itself for the dashboard's picker, as the mod's own session record does", () => {
  const p = demoPayloads({ now: NOW })
  const session = records(p).find(x => x.service === 'skyggn' && x.a['event.name'] === 'session').a
  const start = Number(session.started_at)
  const d = new Date(start)
  const two = n => String(n).padStart(2, '0')
  // the start in the machine's local time to the minute, the project, then the id after a bar
  const when = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
  assert.equal(session['session.pick'], `${when} ${session.project} | ${session['session.id']}`)
  assert.match(session['session.pick'], /^\d{4}-\d\d-\d\d \d\d:\d\d shop-api \| sample-[0-9a-f-]+$/)
  // with no project the time goes straight to the bar
  assert.equal(pickOf(start, '', 'x'), `${when} | x`)
  // sorted as text, sorted by start
  const picks = [NOW - 90 * MIN, NOW - 30 * MIN, NOW].map(now => records(demoPayloads({ now })).find(x => x.a['event.name'] === 'session').a['session.pick'])
  assert.deepEqual([...picks].sort(), picks)
})

test('every skyggn record names its session in full: its id, project, start and pick, as its own record does', () => {
  const sk = records(demoPayloads({ now: NOW })).filter(x => x.service === 'skyggn')
  const own = sk.find(x => x.a['event.name'] === 'session').a
  // the session's own record keeps its start as started_at too, the same moment
  assert.equal(own['session.started_at'], own.started_at)
  assert.equal(own['session.pick'], pickOf(Number(own.started_at), own.project, own['session.id']))
  for (const kind of ['agent', 'workflow', 'task', 'session']) assert.ok(sk.some(x => x.a['event.name'] === kind), kind)
  for (const x of sk) {
    for (const k of ['session.id', 'project', 'session.started_at', 'session.pick']) assert.equal(x.a[k], own[k], `${x.a['event.name']} ${k}`)
    // the start as the contract spells a whole number: a string of digits
    assert.deepEqual(x.r.attributes.find(a => a.key === 'session.started_at').value, { intValue: own['session.started_at'] })
  }
  // so the oldest record that is not the session's own already names it: any range holding one does
  const first = sk.find(x => x.a['event.name'] !== 'session')
  assert.match(first.a['session.pick'], /^\d{4}-\d\d-\d\d \d\d:\d\d shop-api \| sample-/)
})
