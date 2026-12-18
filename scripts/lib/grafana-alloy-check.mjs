// What the Alloy check sends, and how its stand-in for a remote reads what reaches it and judges it
// against the model of what a list of groups sends (scripts/lib/grafana-model.mjs). The parts with
// no process or network in them, so a spec can test them directly; and the one that binds a
// stand-in's port, which a spec can try on ports of its own.

import { gunzipSync } from 'node:zlib'

import { openVars } from './grafana-check.mjs'
import { BRANCH_END, BRANCH_ENTRY, BRANCH_START, COUNTER_GRID, IDENTITY_KEYS, IDENTITY_STORED, familyOf, listText, parseGroups, remoteBranch, serviceOf } from './grafana.mjs'
import { decode, signalOf } from './otlp.mjs'
import { begins, hasArg } from './proc-read.mjs'

// The service name the check's records go under, so they are found apart from the sample's.
export const SERVICE = 'skyggn-alloy-check'

// What the dashboards proof fills a target with for the sample session: what the Grafana check opens
// a dashboard with (every machine, no run, the session), but with the sample shown, since the sample
// is the session asked. `fill` with the dashboard resolves its stores to the stack's own.
export const sampleVars = session => ({ ...openVars(session), sample: '^$' })

// One tick: a log record, a gauge point and a span, each carrying the same mark, its own time.
// OTLP/HTTP JSON bodies, as the mod sends its own.
export function tick(mark, at) {
  const ns = `${at}000000`
  const resource = { attributes: [{ key: 'service.name', value: { stringValue: SERVICE } }] }
  const attr = [{ key: 'check.mark', value: { stringValue: mark } }]
  const id = n => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  return {
    '/v1/logs': { resourceLogs: [{ resource, scopeLogs: [{ scope: { name: SERVICE }, logRecords: [{ timeUnixNano: ns, observedTimeUnixNano: ns, body: { stringValue: 'check.tick' }, attributes: [...attr, { key: 'event.name', value: { stringValue: 'tick' } }] }] }] }] },
    '/v1/metrics': { resourceMetrics: [{ resource, scopeMetrics: [{ scope: { name: SERVICE }, metrics: [{ name: 'check.tick', gauge: { dataPoints: [{ timeUnixNano: ns, asInt: '1', attributes: attr }] } }] }] }] },
    '/v1/traces': { resourceSpans: [{ resource, scopeSpans: [{ scope: { name: SERVICE }, spans: [{ traceId: id(32), spanId: id(16), name: 'check.tick', kind: 1, startTimeUnixNano: ns, endTimeUnixNano: `${at + 1}000000`, attributes: attr }] }] }] },
  }
}

// A tick that carries identity, as Claude Code's export does (made-up values), and as a hand-made
// sender might spell it (another case, an underscore name, OpenTelemetry's enduser.): on the
// resource, the scope, the log record, the point, the span and the span's event. The door must
// hold all of it back. Beside the marked records, under the mark with -x after it, a point whose
// exemplar carries it and a span whose link carries it: the door stores no span with a link while
// identity is held back, Prometheus keeps no exemplar, and a remote never gets either.
export const IDENTITY_ATTRS = [
  ['user.email', 'alloy-check@example.invalid'], ['user.account_uuid', '0a0a0a0a-1111-4222-8333-0000000000a1'],
  ['user.account_id', 'user_01AlloyCheck'], ['user.id', 'f'.repeat(64)], ['organization.id', '0b0b0b0b-1111-4222-8333-0000000000b2'],
  ['User.Email', 'Alloy-Check@example.invalid'], ['user_email', 'alloy_check@example.invalid'], ['enduser.id', 'alloy-check-enduser'],
]
//
// With `pair` ({ run, round, since }), it also carries the pair: two cumulative points of one token
// counter (check.pair, its check.pair attribute the run) that differ only by an identity key, as
// Claude Code sends them once OTEL_METRICS_INCLUDE_ACCOUNT_UUID changes under a running session: the
// one with the account id stands still (PAIR.still), the one without it counts on (PAIR.counts, by
// round). Sent twice, round 0 then round 1. While identity is held back the door must add them
// together, so Prometheus holds ONE series that reads still + counts and rises (pairWrong); with
// identity kept, two. The Grafana check sends it; the Alloy check sends shapedIdentityTick.
export const PAIR = { metric: 'check.pair', still: 100, counts: [5, 7] }
export function identityTick(mark, at, pair) {
  const ids = IDENTITY_ATTRS.map(([key, v]) => ({ key, value: { stringValue: v } }))
  const t = tick(mark, at)
  const add = o => { o.attributes = [...(o.attributes ?? []), ...ids] }
  const ns = `${at}000000`
  for (const r of t['/v1/logs'].resourceLogs) { add(r.resource); for (const s of r.scopeLogs) { add(s.scope); for (const l of s.logRecords) add(l) } }
  for (const r of t['/v1/metrics'].resourceMetrics) { add(r.resource); for (const s of r.scopeMetrics) { add(s.scope); for (const m of s.metrics) for (const p of m.gauge.dataPoints) add(p) } }
  for (const r of t['/v1/traces'].resourceSpans) { add(r.resource); for (const s of r.scopeSpans) { add(s.scope); for (const sp of s.spans) { add(sp); sp.events = [{ timeUnixNano: ns, name: 'check.event', attributes: ids }] } } }
  const x = [{ key: 'check.mark', value: { stringValue: `${mark}-x` } }]
  const hex = n => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  t['/v1/metrics'].resourceMetrics[0].scopeMetrics[0].metrics.push({
    name: 'check.exemplar', gauge: { dataPoints: [{ timeUnixNano: ns, asInt: '1', attributes: x, exemplars: [{ timeUnixNano: ns, asInt: '1', traceId: hex(32), spanId: hex(16), filteredAttributes: ids }] }] },
  })
  t['/v1/traces'].resourceSpans[0].scopeSpans[0].spans.push({
    traceId: hex(32), spanId: hex(16), name: 'check.linked', kind: 1, startTimeUnixNano: ns, endTimeUnixNano: `${at + 1}000000`, attributes: x,
    links: [{ traceId: hex(32), spanId: hex(16), attributes: ids }],
  })
  if (pair) {
    const kv = (key, v) => ({ key, value: { stringValue: v } })
    const same = [kv('check.pair', pair.run), kv('type', 'input'), kv('user.id', 'f'.repeat(64))]
    t['/v1/metrics'].resourceMetrics[0].scopeMetrics[0].metrics.push({
      name: PAIR.metric,
      sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: [
        // the stream from before, with the account id: stands still, and started first
        { startTimeUnixNano: `${pair.since - 60000}000000`, timeUnixNano: ns, asInt: String(PAIR.still), attributes: [...same, kv('user.account_uuid', IDENTITY_ATTRS[1][1])] },
        // the stream since, without it: counts on
        { startTimeUnixNano: `${pair.since}000000`, timeUnixNano: ns, asInt: String(PAIR.counts[pair.round]), attributes: same },
      ] },
    })
  }
  return t
}

// What Prometheus holds of a run's pair, as /api/v1/query answers `{__name__=~"check_pair.*",
// check_pair="<run>"}[1h]` (a matrix: [{ metric, values: [[t, "v"], ...] }]): '' when it is as
// `identity` wants. Held back (drop): one series, no identity label, reading still + counts[0] and
// then rising to still + counts[1]. Kept: two series, one standing at still, one at counts[1]. A
// zero is left out: Prometheus, with created-timestamp-zero-ingestion, adds one at a new series'
// start.
export function pairWrong(series, identity) {
  const values = s => (s.values ?? []).map(([, v]) => Number(v)).filter(v => v !== 0)
  const said = series.map(s => `{${Object.entries(s.metric ?? {}).filter(([k]) => k !== '__name__').map(([k, v]) => `${k}="${v}"`).join(',')}} ${values(s).join(' ')}`).join('; ')
  if (identity === 'keep') {
    if (series.length !== 2) return `with identity kept, Prometheus holds ${series.length} series of the pair, not two: ${said || 'none'}`
    const last = series.map(s => values(s).at(-1)).sort((a, b) => a - b)
    if (last[0] !== PAIR.counts[1] || last[1] !== PAIR.still) return `with identity kept, the pair's two series end at ${last.join(' and ')}, not ${PAIR.counts[1]} and ${PAIR.still}: ${said}`
    return ''
  }
  const want = [PAIR.still + PAIR.counts[0], PAIR.still + PAIR.counts[1]]
  if (series.length !== 1) return `Prometheus holds ${series.length} series of the pair, not one: ${said || 'none'}`
  const id = Object.keys(series[0].metric ?? {}).filter(k => IDENTITY_STORED.prometheus.test(k))
  if (id.length) return `the pair's series carries ${id.join(', ')}`
  const v = values(series[0])
  if (v[0] !== want[0] || v.at(-1) !== want[1]) return `the pair's one series reads ${v.join(', ') || 'nothing'}, not ${want[0]} rising to ${want[1]} (the two added together): ${said}`
  return ''
}

// Points alike in one request: the same resource, metric name, attributes and time, which a store
// takes for one sample and keeps only the first of. Each once, as `name {key=value,...}`. Two points
// of one series at two times are two samples (the remote's batch can join two exports of a
// session), not alike.
export function alikeIn(bodies) {
  const sorted = o => Object.entries(o ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const out = new Set()
  for (const { signal, decoded } of bodies) {
    if (signal !== 'metrics') continue
    const seen = new Set()
    for (const r of decoded) {
      const resource = sorted(r.resource.attributes)
      for (const s of r.scopes) for (const m of s.metrics ?? []) for (const p of m.points) {
        const key = JSON.stringify([resource, m.name, sorted(p.attributes), p.time ?? ''])
        if (seen.has(key)) out.add(`${m.name} {${sorted(p.attributes).map(([k, v]) => `${k}=${v}`).join(',')}}`)
        else seen.add(key)
      }
    }
  }
  return [...out].sort()
}

// The sum of the values of the points `pick` takes ({ service, name, attributes }), by metric name,
// as a store reads them: of points alike in one request (alikeIn), only the first counts, since that
// is all the store keeps. So two points a remote should have had as one, handed on as two, add up
// to less than was sent.
export function sumsOf(bodies, pick) {
  const sorted = o => Object.entries(o ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const out = {}
  for (const { signal, decoded } of bodies) {
    if (signal !== 'metrics') continue
    const seen = new Set()
    for (const r of decoded) {
      const service = String(r.resource.attributes['service.name'] ?? '')
      for (const s of r.scopes) for (const m of s.metrics ?? []) for (const p of m.points) {
        const key = JSON.stringify([sorted(r.resource.attributes), m.name, sorted(p.attributes), p.time ?? ''])
        if (seen.has(key)) continue
        seen.add(key)
        if (pick({ signal, service, name: m.name, attributes: p.attributes })) out[m.name] = (out[m.name] ?? 0) + (p.value ?? 0)
      }
    }
  }
  return out
}

// One line when what a remote was handed of `sent` ({ name: sum }) does not add up to it, metric by
// metric: '' when every sum is what was sent. A remote must be handed what was counted, whatever the
// list narrowed and however many points it made one of. `doubles` ({ name: n }) names a sum of n
// points of a counter that is a double: each goes to the nearest 2^-30 on the remote's path
// (COUNTER_GRID), so moves by 2^-31 at most, and the sum may differ by n times that; any other sum
// to 1e-9.
export const sumTolerance = n => Math.max(1e-9, (n ?? 0) * 2 ** -31)
export function sumsWrong(where, sent, got, { doubles = {} } = {}) {
  const wrong = Object.entries(sent).filter(([name, v]) => Math.abs((got[name] ?? 0) - v) > sumTolerance(doubles[name])).map(([name, v]) => `${name} ${got[name] ?? 0}, not ${v}`)
  return wrong.length ? `${where}, the sums are not what was sent: ${wrong.join('; ')}` : ''
}

// --- the shaped ticks: records the contract lists, so a remote is sent them ---

// Where a shaped tick keeps its mark, by signal: a token point's session, a task's id, an
// interaction span's session. The stand-in reads the marks of every request by these keys.
export const MARK_KEYS = { metrics: 'session.id', logs: 'task_id', traces: 'session.id' }
// The record of each signal a shaped tick sends, as the model names it (`<service> <name>`).
export const SHAPED = { metrics: 'claude-code claude_code.token.usage', logs: 'skyggn task', traces: 'claude-code claude_code.interaction' }

const hexOf = n => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('')
const kvOf = (key, v) => ({ key, value: typeof v === 'number' ? { intValue: String(v) } : { stringValue: v } })

// One shaped tick: a token point of Claude Code's (its session.id the mark, model tick, type input),
// a task as skyggn sends one (its task_id the mark) and an interaction span (its session.id the
// mark), each its own time. Records the contract lists, so a remote is sent what its list carries
// of them: under every group all three; under usage and sessions the point alone.
export function shapedTick(mark, at) {
  const ns = `${at}000000`
  const claude = { attributes: [kvOf('service.name', 'claude-code'), kvOf('service.version', '0.0.0-check')] }
  const skyggn = { attributes: [kvOf('service.name', 'skyggn'), kvOf('service.version', '0.0.0-check')] }
  return {
    '/v1/logs': { resourceLogs: [{ resource: skyggn, scopeLogs: [{ scope: { name: 'skyggn' }, logRecords: [{
      timeUnixNano: ns, observedTimeUnixNano: ns, body: { stringValue: 'skyggn.task' },
      attributes: [kvOf('event.name', 'task'), kvOf('task_id', mark), kvOf('task_kind', 'shell'), kvOf('state', 'running'), kvOf('started_at', at)],
    }] }] }] },
    '/v1/metrics': { resourceMetrics: [{ resource: claude, scopeMetrics: [{ scope: { name: 'com.anthropic.claude_code' }, metrics: [{
      name: 'claude_code.token.usage', unit: 'tokens',
      sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: [{ startTimeUnixNano: ns, timeUnixNano: ns, asInt: '1', attributes: [kvOf('session.id', mark), kvOf('model', 'tick'), kvOf('type', 'input')] }] },
    }] }] }] },
    '/v1/traces': { resourceSpans: [{ resource: claude, scopeSpans: [{ scope: { name: 'com.anthropic.claude_code.tracing' }, spans: [{
      traceId: hexOf(32), spanId: hexOf(16), name: 'claude_code.interaction', kind: 1, startTimeUnixNano: ns, endTimeUnixNano: `${at + 1}000000`, attributes: [kvOf('session.id', mark)],
    }] }] }] },
  }
}

// The signals a list carries of a shaped tick (`want`: expected(contract, list)).
export const shapedSignals = want => ['metrics', 'logs', 'traces'].filter(s => Boolean(want.records[s]?.[SHAPED[s]]))

// A shaped tick that carries identity (IDENTITY_ATTRS) on every part: the resource, the scope, the
// task, the point and the span, and an event on the span. Beside it, under the mark with -x after
// it, a token point whose exemplar carries it and an interaction span whose link carries it. With
// `pair` ({ run, round, since }): two cumulative token points (session.id <run>-pair, model pair)
// that differ only by user.account_uuid, as Claude Code sends them once
// OTEL_METRICS_INCLUDE_ACCOUNT_UUID changes under a running session: the one with the account id
// stands still (PAIR.still), the one without it counts on (PAIR.counts, by round). The door makes
// them one series while identity is held back (pairWrong); a remote always gets them as one point a
// request, adding up to what was sent (shapedPairWrong).
export function shapedIdentityTick(mark, at, pair) {
  const ids = IDENTITY_ATTRS.map(([key, v]) => kvOf(key, v))
  const t = shapedTick(mark, at)
  const ns = `${at}000000`
  const add = o => { o.attributes = [...(o.attributes ?? []), ...ids] }
  for (const r of t['/v1/logs'].resourceLogs) { add(r.resource); for (const s of r.scopeLogs) { add(s.scope); for (const l of s.logRecords) add(l) } }
  for (const r of t['/v1/metrics'].resourceMetrics) { add(r.resource); for (const s of r.scopeMetrics) { add(s.scope); for (const m of s.metrics) for (const p of m.sum.dataPoints) add(p) } }
  for (const r of t['/v1/traces'].resourceSpans) { add(r.resource); for (const s of r.scopeSpans) { add(s.scope); for (const sp of s.spans) { add(sp); sp.events = [{ timeUnixNano: ns, name: 'check.event', attributes: ids }] } } }
  const x = kvOf('session.id', `${mark}-x`)
  const metrics = t['/v1/metrics'].resourceMetrics[0].scopeMetrics[0].metrics
  metrics[0].sum.dataPoints.push({ startTimeUnixNano: ns, timeUnixNano: ns, asInt: '1', attributes: [x, kvOf('model', 'tick'), kvOf('type', 'input')],
    exemplars: [{ timeUnixNano: ns, asInt: '1', traceId: hexOf(32), spanId: hexOf(16), filteredAttributes: ids }] })
  t['/v1/traces'].resourceSpans[0].scopeSpans[0].spans.push({
    traceId: hexOf(32), spanId: hexOf(16), name: 'claude_code.interaction', kind: 1, startTimeUnixNano: ns, endTimeUnixNano: `${at + 1}000000`, attributes: [x],
    links: [{ traceId: hexOf(32), spanId: hexOf(16), attributes: ids }],
  })
  if (pair) {
    const same = [kvOf('session.id', `${pair.run}-pair`), kvOf('model', 'pair'), kvOf('type', 'input'), kvOf('user.id', 'f'.repeat(64))]
    metrics.push({
      name: 'claude_code.token.usage', unit: 'tokens',
      sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: [
        // the stream from before, with the account id: stands still, and started first
        { startTimeUnixNano: `${pair.since - 60000}000000`, timeUnixNano: ns, asInt: String(PAIR.still), attributes: [...same, kvOf('user.account_uuid', IDENTITY_ATTRS[1][1])] },
        // the stream since, without it: counts on
        { startTimeUnixNano: `${pair.since}000000`, timeUnixNano: ns, asInt: String(PAIR.counts[pair.round]), attributes: same },
      ] },
    })
  }
  return t
}

// A run's shaped pair at a remote: the sum of every token point of <run>-pair it got, which is what
// was sent (both rounds, each still + counts) once each tick reached it once.
export const shapedPairSent = () => ({ 'claude_code.token.usage': 2 * PAIR.still + PAIR.counts[0] + PAIR.counts[1] })
export const shapedPairWrong = (where, bodies, run) => sumsWrong(where, shapedPairSent(), sumsOf(bodies, r => r.name === 'claude_code.token.usage' && r.attributes['session.id'] === `${run}-pair`))

// --- the extras, the plants and Claude Code's family ---

// Points of the extras' session that become alike on the way to a remote, each [value, ...[key,
// value]]: token points that differ only by agent.name (left out without names), and only by an
// identity key (held back on the remote's path always), and code edit decisions of two MCP tools
// (masked to mcp without names). Whatever the list, a remote must be handed no two points alike and
// the sums sent (pairSums).
export const PAIRS = {
  tokens: [
    [11, ['type', 'input'], ['model', 'extra-pair'], ['effort', 'high'], ['query_source', 'main'], ['agent.name', 'pair-one']],
    [13, ['type', 'input'], ['model', 'extra-pair'], ['effort', 'high'], ['query_source', 'main'], ['agent.name', 'pair-two']],
    [17, ['type', 'input'], ['model', 'extra-pair'], ['effort', 'low'], ['query_source', 'main'], ['agent.name', 'pair-one']],
    [19, ['type', 'input'], ['model', 'extra-pair'], ['effort', 'high'], ['query_source', 'main'], ['agent.name', 'pair-one'], ['user.id', 'f'.repeat(64)]],
  ],
  decisions: [
    [2, ['decision', 'accept'], ['source', 'config'], ['tool_name', 'mcp__one__edit']],
    [3, ['decision', 'accept'], ['source', 'config'], ['tool_name', 'mcp__two__edit']],
  ],
}
const total = list => list.reduce((n, [v]) => n + v, 0)
// What was sent of PAIRS, by metric: of the metrics `want` (expected(contract, list)) carries, every
// one without it.
export const pairSums = want => Object.fromEntries([['claude_code.token.usage', total(PAIRS.tokens)], ['claude_code.code_edit_tool.decision', total(PAIRS.decisions)]]
  .filter(([name]) => !want || Boolean(want.records.metrics[`claude-code ${name}`])))
// Whether a point a remote got is one of PAIRS, sent under `service` and `session` (by default the
// extras' own: Claude Code's name and groups-extra). Also handed to filter(), whose index it ignores.
export const isPair = (r, opts) => {
  const { service = 'claude-code', session = 'groups-extra' } = opts && typeof opts === 'object' ? opts : {}
  return r.service === service && r.attributes['session.id'] === session &&
    ((r.name === 'claude_code.token.usage' && r.attributes.model === 'extra-pair') || r.name === 'claude_code.code_edit_tool.decision')
}

// What the check plants beside the real session, under Claude Code's service and the names of
// records the contract lists: a token point whose exemplar carries identity and the word, a request
// span whose link carries them, and another whose trace state holds the word; PAIRS; and an
// api_request event that holds no word, with a trace id and a span id. No list sends the word, none
// the identity, none an exemplar or a link. `service` and `session` put it under another name and
// session (a name of Claude Code's family, or one outside it); `resourceIdentity` puts an identity
// key on the resource too, which the door holds back whatever the name.
export function extras(word, at, { service = 'claude-code', session: sessionId = 'groups-extra', resourceIdentity = false } = {}) {
  const ns = `${at}000000`
  const ids = [kvOf('user.email', 'alloy-check@example.invalid'), kvOf('User.Id', 'f'.repeat(64)), kvOf('note', `${word} exemplar`)]
  const resource = { attributes: [kvOf('service.name', service), kvOf('service.version', '0.0.0'), ...(resourceIdentity ? [kvOf('user.email', 'alloy-check@example.invalid')] : [])] }
  const session = kvOf('session.id', sessionId)
  const since = `${at - 60000}000000`
  const pairPoint = ([value, ...attrs]) => ({ startTimeUnixNano: since, timeUnixNano: ns, asInt: String(value), attributes: [session, ...attrs] })
  return {
    '/v1/logs': { resourceLogs: [{ resource, scopeLogs: [{ scope: { name: 'com.anthropic.claude_code.events' }, logRecords: [
      { timeUnixNano: ns, observedTimeUnixNano: ns, body: { stringValue: 'claude_code.api_request' }, traceId: hexOf(32), spanId: hexOf(16), attributes: [kvOf('event.name', 'api_request'), session, kvOf('model', 'extra')] },
    ] }] }] },
    '/v1/metrics': { resourceMetrics: [{ resource, scopeMetrics: [{ scope: { name: 'com.anthropic.claude_code' }, metrics: [{
      name: 'claude_code.token.usage', unit: 'tokens',
      // cumulative, as Claude Code sends it: Prometheus refuses a delta sum, and with it the whole batch
      sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: [{ startTimeUnixNano: ns, timeUnixNano: ns, asInt: '1', attributes: [session, kvOf('type', 'input'), kvOf('model', 'extra')],
        exemplars: [{ timeUnixNano: ns, asInt: '1', traceId: hexOf(32), spanId: hexOf(16), filteredAttributes: ids }] },
      // points that become alike on the way (PAIRS): what the remote is handed must add up to what was sent
      ...PAIRS.tokens.map(([value, ...attrs]) => pairPoint([value, ...attrs.map(([k, v]) => kvOf(k, v))]))] },
    }, {
      name: 'claude_code.code_edit_tool.decision', unit: '',
      sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: PAIRS.decisions.map(([value, ...attrs]) => pairPoint([value, ...attrs.map(([k, v]) => kvOf(k, v))])) },
    }] }] }] },
    '/v1/traces': { resourceSpans: [{ resource, scopeSpans: [{ scope: { name: 'com.anthropic.claude_code.tracing' }, spans: [
      { traceId: hexOf(32), spanId: hexOf(16), name: 'claude_code.llm_request', kind: 1, startTimeUnixNano: ns, endTimeUnixNano: `${at + 1}000000`, attributes: [session],
        traceState: `extra=${word}`, links: [{ traceId: hexOf(32), spanId: hexOf(16), traceState: `link=${word}`, attributes: [...ids, kvOf('link.word', `${word} link`)] }] },
      { traceId: hexOf(32), spanId: hexOf(16), name: 'claude_code.llm_request', kind: 1, flags: 256, startTimeUnixNano: ns, endTimeUnixNano: `${at + 1}000000`, attributes: [session], traceState: `extra=${word}` },
    ] }] }] },
  }
}

// The duration_ms each planted tool result carries, so it is found again at a remote whatever its
// list leaves of it (made-up values, no real call takes them).
export const PLANTED = { mcp: 2718, ask: 3141, session: 'groups-plant', mcpName: 'mcp__srv__tool' }
// A model named by a cloud resource name, made up (an account of zeros): a remote is sent what follows
// its last slash, and one with no slash as other; the account's digits go nowhere. The stores keep
// the name as sent.
export const ARN = {
  account: '000000000000',
  slashed: 'arn:aws:bedrock:us-east-1:000000000000:application-inference-profile/zeta1',
  bare: 'arn:aws:bedrock:us-east-1:000000000000:zeta',
}
// What a remote is sent of a model's name: what follows its last slash, or other when a cloud
// resource name has none; any other name as it came.
export const arnSent = v => (typeof v !== 'string' || !v.startsWith('arn:') ? v : v.includes('/') ? v.slice(v.lastIndexOf('/') + 1) : 'other')
// A resource's entity refs, made up in the shape a probe sent: a type, two id keys, a
// description key and a schema address. No list lets them go.
export const ENTITY_REFS = [{ schemaUrl: 'https://schema.example.net/entity', type: 'check.host', idKeys: ['check.host.id', 'check.host.slot'], descriptionKeys: ['check.host.note'] }]

// What the check plants beside the real session, through the tee, so each kind of record a list
// may carry is in the capture whatever the build sends, and the capture of the plants alone holds a
// record of every group: an MCP tool's decision and result (with its server's and tool's names,
// which no list carries on a result), an AskUserQuestion result (the prompts group's alone), an
// api_request with the API's ids, a prompt and a reply with their message ids, a cost point with a
// skill's, the MCP's and an agent's names, token points and a request span whose model is named by a
// cloud resource name (ARN), a commit count (detail, with sessions alone), a lines of code point,
// an MCP connection (detail), the machine's node_load1 and a graphics card's utilization, and
// skyggn's session record and point (sessions), an agent and a task (agents), the word in the
// session's project. The Claude Code logs carry a trace id and a span id, the agent ids, a severity,
// flags, a dropped count, an observed time of its own, an event name field and the word in
// tool_parameters; the resource of Claude Code's records entity refs and a dropped count (which the
// rebuilt resource leaves behind), its logs' scope a dropped count; the span flags, a parent and
// dropped counts; the logs' and the metrics' resources and scopes a schema_url; the cost metric a
// description and metadata: fields no list lets go, beside fields every list that carries the record
// lets go, each planted with a value no rebuild writes (none is 0, and a log's observed time is not
// its time).
export function plants(word, at) {
  const ns = `${at}000000`
  const claude = { attributes: [kvOf('service.name', 'claude-code'), kvOf('service.version', '0.0.0-check')], droppedAttributesCount: 2, entityRefs: ENTITY_REFS }
  const machine = { attributes: [kvOf('service.name', 'machine')] }
  const skyggn = { attributes: [kvOf('service.name', 'skyggn'), kvOf('service.version', '0.0.0-check')] }
  const session = kvOf('session.id', PLANTED.session)
  const agentIds = [kvOf('agent_id', 'plant-agent'), kvOf('parent_agent_id', 'plant-parent'), kvOf('workflow.run_id', 'plant-run')]
  const schemaUrl = 'https://schema.example.net/plant'
  const claudeLog = (name, attrs) => ({
    timeUnixNano: ns, observedTimeUnixNano: `${at + 2}000000`, severityNumber: 9, severityText: 'INFO', flags: 1, droppedAttributesCount: 1, body: { stringValue: `claude_code.${name}` }, eventName: `claude_code.${name}`, traceId: hexOf(32), spanId: hexOf(16),
    attributes: [kvOf('event.name', name), session, kvOf('prompt.id', 'plant-prompt'), ...agentIds, ...attrs],
  })
  const result = (tool, ms) => claudeLog('tool_result', [kvOf('tool_name', tool), kvOf('success', 'true'), kvOf('duration_ms', ms), kvOf('decision_source', 'config'), kvOf('decision_type', 'accept'),
    kvOf('tool_use_id', 'toolu_plant'), kvOf('request_id', 'req_plant_tool'), kvOf('tool_parameters', `{"note":"${word} detail"}`), kvOf('mcp_server_name', 'srv'), kvOf('mcp_tool_name', 'tool')])
  const gauge = (name, value, attrs = []) => ({ name, gauge: { dataPoints: [{ timeUnixNano: ns, asDouble: value, attributes: attrs }] } })
  const counter = (name, unit, points) => ({ name, unit, sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: points.map(([value, attrs]) => ({ startTimeUnixNano: ns, timeUnixNano: ns, asInt: String(value), attributes: [session, ...attrs] })) } })
  const skyggnLog = (name, attrs) => ({ timeUnixNano: ns, observedTimeUnixNano: ns, severityNumber: 9, severityText: 'INFO', body: { stringValue: `skyggn.${name}` }, attributes: [kvOf('event.name', name), session, ...attrs] })
  return {
    '/v1/logs': { resourceLogs: [{ resource: claude, schemaUrl, scopeLogs: [{ scope: { name: 'com.anthropic.claude_code.events', version: '0.0.0-check', droppedAttributesCount: 1 }, schemaUrl, logRecords: [
      claudeLog('tool_decision', [kvOf('tool_name', PLANTED.mcpName), kvOf('decision', 'accept'), kvOf('source', 'config'), kvOf('tool_use_id', 'toolu_plant'), kvOf('tool_parameters', `{"note":"${word} detail"}`)]),
      result(PLANTED.mcpName, PLANTED.mcp),
      result('AskUserQuestion', PLANTED.ask),
      claudeLog('mcp_server_connection', [kvOf('status', 'connected'), kvOf('transport_type', 'stdio'), kvOf('server_scope', 'user'), kvOf('is_plugin', 'false'), kvOf('duration_ms', 12)]),
      claudeLog('api_request', [kvOf('model', ARN.slashed), kvOf('effort', 'high'), kvOf('query_source', 'main'), kvOf('duration_ms', 640), kvOf('input_tokens', 21), kvOf('output_tokens', 34), kvOf('cost_usd', '0.0021'),
        kvOf('request_id', 'req_plant'), kvOf('client_request_id', 'creq_plant')]),
      claudeLog('user_prompt', [kvOf('prompt_length', 17), kvOf('message.uuid', 'plant-message-1')]),
      claudeLog('assistant_response', [kvOf('model', ARN.bare), kvOf('query_source', 'main'), kvOf('response_length', 23), kvOf('message.uuid', 'plant-message-2'), kvOf('request_id', 'req_plant')]),
    ] }] }, { resource: skyggn, scopeLogs: [{ scope: { name: 'skyggn' }, logRecords: [
      skyggnLog('session', [kvOf('project', `${word}-project`), kvOf('started_at', at), kvOf('skyggn.version', '0.0.0-check'), kvOf('surface', 'terminal')]),
      skyggnLog('agent', [...agentIds, kvOf('state', 'done'), kvOf('model', ARN.slashed), kvOf('agent_type', 'general-purpose'), kvOf('agent.name', 'plant agent'), kvOf('started_at', at), kvOf('ended_at', at + 1000), kvOf('duration_ms', 1000), kvOf('steps', 3), kvOf('tool_calls', 2), kvOf('tokens', 55)]),
      skyggnLog('task', [kvOf('task_id', 'plant-task'), kvOf('task_kind', 'agent'), kvOf('state', 'running'), kvOf('agent_id', 'plant-agent'), kvOf('started_at', at), kvOf('duration_ms', 1), kvOf('task.name', 'plant task')]),
    ] }] }] },
    '/v1/metrics': { resourceMetrics: [
      { resource: claude, schemaUrl, scopeMetrics: [{ scope: { name: 'com.anthropic.claude_code', version: '0.0.0-check' }, schemaUrl, metrics: [{
        name: 'claude_code.cost.usage', unit: 'USD', description: 'a made-up description', metadata: [kvOf('plant.note', 'metadata')],
        sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: [{ startTimeUnixNano: ns, timeUnixNano: ns, asDouble: 0.25, attributes: [session, kvOf('model', 'plant'), kvOf('effort', 'high'), kvOf('query_source', 'main'),
          kvOf('skill_name', 'plant-skill'), kvOf('mcp_server_name', 'srv'), kvOf('mcp_tool_name', 'tool'), kvOf('agent.name', 'plant-agent')] }] },
      },
      counter('claude_code.token.usage', 'tokens', [[5, [kvOf('type', 'input'), kvOf('model', ARN.slashed), kvOf('effort', 'high'), kvOf('query_source', 'main')]], [7, [kvOf('type', 'output'), kvOf('model', ARN.bare), kvOf('effort', 'high'), kvOf('query_source', 'main')]]]),
      counter('claude_code.lines_of_code.count', '', [[3, [kvOf('type', 'added'), kvOf('model', 'plant')]]]),
      counter('claude_code.commit.count', '', [[1, []]]),
      ] }] },
      { resource: skyggn, scopeMetrics: [{ scope: { name: 'skyggn' }, metrics: [
        gauge('skyggn.session.info', 1, [session, kvOf('session.started_at', at), kvOf('project', `${word}-project`), kvOf('session.pick', `2026-01-01 00:00 ${word}-project | ${PLANTED.session}`)]),
      ] }] },
      { resource: machine, scopeMetrics: [{ scope: { name: 'machine' }, metrics: [
        { ...gauge('node_load1', 0.5), unit: '1' },
        { ...gauge('hw.gpu.utilization', 0.25, [kvOf('hw.id', 'gpu0'), kvOf('hw.type', 'gpu'), kvOf('hw.model', 'plant-card')]), unit: '1' },
      ] }] },
    ] },
    '/v1/traces': { resourceSpans: [{ resource: claude, scopeSpans: [{ scope: { name: 'com.anthropic.claude_code.tracing' }, spans: [
      { traceId: hexOf(32), spanId: hexOf(16), parentSpanId: hexOf(16), name: 'claude_code.llm_request', kind: 3, flags: 256, startTimeUnixNano: ns, endTimeUnixNano: `${at + 1}000000`, status: { code: 1 },
        droppedAttributesCount: 1, droppedEventsCount: 1, droppedLinksCount: 1, attributes: [session, kvOf('model', ARN.slashed)] },
    ] }] }] },
  }
}

// Presence at the tee: what the capture (capturedBodies) must hold before the absence of each at a
// remote counts. Each planted field no list lets go (a resource's and a scope's schema_url, a
// metric's description and metadata, a log's event name, a span's trace state, a resource's entity
// refs and dropped count, which the rebuilt resource leaves behind), fields lists let go (a log's
// flags, severity, dropped count and an observed time apart from its time, a scope's dropped count,
// a span's flags, parent and dropped counts), the ids no list sends (API_IDS but the tool call's on
// a span, MESSAGE_IDS), a model named by a cloud resource name, and the commit count. Each missing one
// as text; none when all are held.
export function captureLacks(captured) {
  const recs = recordsIn(captured)
  const has = (what, test) => (recs.some(test) ? [] : [what])
  const id = (name, key) => has(`${name}'s ${key}`, r => r.name === name && r.keys.includes(key))
  return [
    ...has("a resource's schema_url", r => Boolean(r.schemaUrls[0])),
    ...has("a scope's schema_url", r => Boolean(r.schemaUrls[1])),
    ...has("a metric's description", r => Boolean(r.description)),
    ...has("a metric's metadata", r => Object.keys(r.metadata ?? {}).length > 0),
    ...has("a log's event name", r => Boolean(r.eventName)),
    ...has("a span's trace state", r => Boolean(r.traceState)),
    ...has("a resource's entity refs", r => (r.entityRefs ?? []).length > 0),
    ...has("a log's flags", r => r.signal === 'logs' && fieldSent(r.own?.flags)),
    ...has("a log's severity", r => r.signal === 'logs' && fieldSent(r.own?.severity_number)),
    ...has("a span's flags", r => r.signal === 'traces' && fieldSent(r.own?.flags)),
    ...has("a resource's dropped count", r => fieldSent(r.fields?.resource?.dropped_attributes_count)),
    ...has("a scope's dropped count", r => fieldSent(r.fields?.scope?.dropped_attributes_count)),
    ...has("a log's dropped count", r => r.signal === 'logs' && fieldSent(r.own?.dropped_attributes_count)),
    ...has("a log's observed time apart from its time", r => r.signal === 'logs' && fieldSent(r.own?.observed_timestamp) && r.own.observed_timestamp !== r.own.timestamp),
    ...has("a span's parent", r => r.signal === 'traces' && fieldSent(r.own?.parent_span_id)),
    ...has("a span's dropped counts", r => r.signal === 'traces' && ['dropped_attributes_count', 'dropped_events_count', 'dropped_links_count'].every(f => fieldSent(r.own?.[f]))),
    ...id('api_request', 'request_id'), ...id('api_request', 'client_request_id'), ...id('tool_result', 'tool_use_id'),
    ...id('user_prompt', 'message.uuid'), ...id('assistant_response', 'message.uuid'),
    ...has(`a model named ${ARN.slashed}`, r => Object.values(r.attributes).includes(ARN.slashed)),
    ...has(`a model named ${ARN.bare}`, r => Object.values(r.attributes).includes(ARN.bare)),
    ...has('claude_code.commit.count', r => r.name === 'claude_code.commit.count'),
  ]
}

// The names the check plants its extras under (extras), each with its session: two of Claude Code's
// family, which every list sends as claude-code, and two outside it, which no list sends. Made up
// but for claude-code-desktop, the name 2.1.334 gave its export in the Desktop app. Which are in the
// family is the contract's to say (serviceOf); a name of `inside` the contract does not take is
// itself a failure (familyWrong).
export const FAMILY = {
  inside: { 'claude-code-desktop': 'groups-desktop', 'claude-code-zeta': 'groups-zeta' },
  outside: { 'claude-codex': 'groups-out-x', 'my-claude-code-zeta': 'groups-out-y' },
}

// The guard request: one request a signal holding three resources, so the name's step meets a
// resource whose name it can test beside two it cannot: one of the family (session groups-guard: a
// token point, an api_request event and a request span), one with no service.name, and one whose
// service.name is the integer 7 (each one point, one event and one span, sessions groups-guard-none
// and groups-guard-int). The door must answer 200, and the family's records reach a remote as
// claude-code; the other two the groups' filter drops.
export function guardExtras(at) {
  const ns = `${at}000000`
  const resources = [
    [{ attributes: [kvOf('service.name', 'claude-code-zeta'), kvOf('service.version', '0.0.0')] }, 'groups-guard'],
    [{ attributes: [kvOf('service.version', '0.0.0')] }, 'groups-guard-none'],
    [{ attributes: [{ key: 'service.name', value: { intValue: '7' } }, kvOf('service.version', '0.0.0')] }, 'groups-guard-int'],
  ]
  return {
    '/v1/metrics': { resourceMetrics: resources.map(([resource, s]) => ({ resource, scopeMetrics: [{ scope: { name: 'com.anthropic.claude_code' }, metrics: [{
      name: 'claude_code.token.usage', unit: 'tokens',
      sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: [{ startTimeUnixNano: ns, timeUnixNano: ns, asInt: '1', attributes: [kvOf('session.id', s), kvOf('type', 'input'), kvOf('model', 'guard')] }] },
    }] }] })) },
    '/v1/logs': { resourceLogs: resources.map(([resource, s]) => ({ resource, scopeLogs: [{ scope: { name: 'com.anthropic.claude_code.events' }, logRecords: [
      { timeUnixNano: ns, observedTimeUnixNano: ns, body: { stringValue: 'claude_code.api_request' }, attributes: [kvOf('event.name', 'api_request'), kvOf('session.id', s)] },
    ] }] })) },
    '/v1/traces': { resourceSpans: resources.map(([resource, s]) => ({ resource, scopeSpans: [{ scope: { name: 'com.anthropic.claude_code.tracing' }, spans: [
      { traceId: hexOf(32), spanId: hexOf(16), name: 'claude_code.llm_request', kind: 1, startTimeUnixNano: ns, endTimeUnixNano: `${at + 1}000000`, attributes: [kvOf('session.id', s)] },
    ] }] })) },
  }
}

// What a remote got of the names planted under `planted` ({ name: session }): '' when each name of
// FAMILY.inside is one the contract takes, each name the contract puts under a service reached the
// remote, every record, point and span of its session under that service's name and none as sent;
// no name outside every service reached it; and, record by record (by signal and name), each such
// session kept the keys the extras' own session (`like`, groups-extra, sent under claude-code) kept,
// the resource's too. Else one line, naming the first few things wrong.
export function familyWrong(bodies, contract, planted, { like = 'groups-extra' } = {}) {
  const recs = recordsIn(bodies)
  const of = session => recs.filter(r => r.attributes['session.id'] === session)
  const wrong = []
  for (const [name, session] of Object.entries(planted)) {
    const mine = of(session)
    const service = serviceOf(contract, name)
    if (Object.hasOwn(FAMILY.inside, name) && service !== ENGINE) {
      wrong.push(`the contract's family does not take ${name}, a name of Claude Code's family, so no list sends its records`)
      continue
    }
    if (service === undefined) {
      if (mine.length) wrong.push(`a name outside the family reached the remote: ${name}`)
      continue
    }
    if (!mine.length) { wrong.push(`${name}'s records did not reach the remote`); continue }
    const off = [...new Set(mine.filter(r => r.service !== service).map(r => r.service || '(no name)'))]
    if (off.length) { wrong.push(`${name}'s records reached the remote as ${off.join(' and ')}`); continue }
    if (name === service) continue
    // key for key with the extras' own session
    const keysOf = list => {
      const out = {}
      for (const r of list) {
        const id = `${r.signal} ${r.name}`
        out[id] = [...new Set([...(out[id] ?? []), ...r.keys])].sort()
        out[`${r.signal} (resource)`] = [...new Set([...(out[`${r.signal} (resource)`] ?? []), ...r.resource])].sort()
      }
      return out
    }
    const theirs = keysOf(mine)
    const ours = keysOf(of(like))
    if (!Object.keys(ours).length) { wrong.push(`${like}'s records did not reach the remote, so ${name}'s keys are not compared`); continue }
    const differ = [...new Set([...Object.keys(theirs), ...Object.keys(ours)])].sort()
      .filter(id => JSON.stringify(theirs[id] ?? null) !== JSON.stringify(ours[id] ?? null))
      .map(id => `${id.split(' ').slice(1).join(' ')} ${(theirs[id] ?? ['(none)']).join(' ')} against ${(ours[id] ?? ['(none)']).join(' ')}`)
    if (differ.length) wrong.push(`${name}'s ${differ.slice(0, 3).join('; ')}: other keys than claude-code's`)
  }
  return wrong.length ? `${wrong.slice(0, 4).join('; ')}${wrong.length > 4 ? `; and ${wrong.length - 4} more` : ''}` : ''
}

// The names of a Loki query_range answer's streams (its service_name label), once each, skyggn's own
// left out: what a real session's records were stored under.
export function entryNamesIn(answer) {
  const result = answer?.data?.result
  if (!Array.isArray(result)) return []
  return [...new Set(result.map(s => s?.stream?.service_name).filter(n => typeof n === 'string' && n !== 'skyggn'))].sort()
}

// What the real session started as the Desktop app starts it says, from the names its records were
// stored under (entryNamesIn) and the build's version: { counts, line } when it is in the contract
// (counts only when it named itself by a family's longer name, so a build that still says
// claude-code is never taken for the proof), { wrong } when not. With `wanted` (the run says the
// build names itself by its entry point: SKYGGN_WANT_ENTRY_PROOF=1) a build that did not is wrong.
export function entryNameSaid(contract, version, names, { wanted = false } = {}) {
  if (!names.length) return { wrong: 'the real session\'s name was not found in Loki' }
  const services = familyOf(contract).map(f => f.service)
  const outside = names.filter(n => !services.includes(serviceOf(contract, n)))
  if (outside.length) return { wrong: `a real claude ${version} named itself ${outside.join(' and ')}, outside the contract's names: no list sends its records` }
  const longer = names.filter(n => !Object.hasOwn(contract.services, n))
  if (longer.length) return { counts: true, line: `a real claude ${version} started as the Desktop app starts it named itself ${longer.join(' and ')}; the remote got its records as ${serviceOf(contract, longer[0])}` }
  if (wanted) return { wrong: `a real claude ${version} started as the Desktop app starts it named itself ${names.join(' and ')}, not a longer name of its family, and the real proof was wanted (SKYGGN_WANT_ENTRY_PROOF=1)` }
  return { counts: false, line: `claude ${version} names itself ${names.join(' and ')} when started as the Desktop app starts it: the family is shown by the planted records alone on this build` }
}

// The planted names whose absence at a remote is judged, each with its session: those outside every
// service. The local Prometheus is asked for each first (presence before absence).
export const outsideAsked = (contract, planted) => Object.entries(planted).filter(([name]) => serviceOf(contract, name) === undefined)

// The service a real session's or the guard's family record must reach a remote under.
const ENGINE = 'claude-code'
// Whether the records a remote got (recordsIn) are the real session's token point and api_request
// event under Claude Code's own name.
const entryArrived = (recs, entry) => ['claude_code.token.usage', 'api_request'].every(n => recs.some(r => r.service === ENGINE && r.name === n && r.attributes['session.id'] === entry.id))
const guardArrived = recs => recs.some(r => r.service === ENGINE && r.attributes['session.id'] === 'groups-guard' && r.name === 'claude_code.token.usage')

// Presence first: whether everything the family's proof waits for has reached a remote, from the
// records it got (recordsIn): each planted name the contract takes, its pair points under its
// service's name; the guard request's family point as claude-code; the real session's (`entry`:
// { id }) token point and api_request as claude-code.
export function plantedArrived(recs, { contract, planted, entry }) {
  const fam = Object.entries(planted).filter(([name]) => serviceOf(contract, name) !== undefined)
    .every(([name, s]) => recs.some(r => isPair(r, { service: serviceOf(contract, name), session: s }) && r.name === 'claude_code.code_edit_tool.decision'))
  return fam && guardArrived(recs) && entry !== undefined && entryArrived(recs, entry)
}

// The family's proof, judged from what the check sent and asked: `answered` each post's [what,
// status]; `outsideHeld` { name: whether the local Prometheus held its point } for each of
// outsideAsked; `local` { zeta, key, loki, tempo }, whether the local Prometheus held
// claude-code-zeta's points under that name and under claude-code, Loki its api_request and Tempo
// its span; `entry` { id, names, version }, the real session started as the Desktop app starts it.
// { wrong, sums, localName, said }: `wrong` the first thing wrong ('' when none), `sums` the
// family's sums line alone (so a failure of the extras' own sums can carry it), `localName` and
// `said` the passed line's words.
export function familyJudged(bodies, { contract, planted, answered = [], outsideHeld = {}, local, entry, wantEntry = false }) {
  const recs = recordsIn(bodies)
  const refused = answered.find(([, status]) => String(status) !== '200')
  const outsideLocal = outsideAsked(contract, planted).find(([name]) => outsideHeld[name] !== true)
  const family = familyWrong(bodies, contract, planted)
  const entryMissing = !entry ? 'no real session was started as the Desktop app starts it'
    : !entryArrived(recs, entry) ? `the real session's records (${entry.names.join(', ') || 'no name found'}) did not reach the remote as ${ENGINE}` : ''
  const guardWrong = guardArrived(recs) ? '' : `the guard request's claude-code-zeta point did not reach the remote as ${ENGINE}`
  const sums = Object.entries(planted).filter(([name]) => Object.hasOwn(FAMILY.inside, name) && serviceOf(contract, name) !== undefined)
    .map(([name, s]) => sumsWrong(`of ${name}'s points`, pairSums(), sumsOf(bodies, r => isPair(r, { service: serviceOf(contract, name), session: s })))).filter(Boolean).join('; ')
  let localWrong = ''
  let localName = ''
  const s = planted['claude-code-zeta']
  if (!local) localWrong = 'the local stores were not asked for claude-code-zeta\'s records'
  else if (local.zeta !== true) localWrong = `the local Prometheus holds no point of ${s} under claude-code-zeta`
  else if (local.key !== false) localWrong = `the local Prometheus holds ${s}'s points under claude-code: the name was changed on the local path`
  else if (local.loki !== true) localWrong = `the local Loki holds no api_request of ${s} under claude-code-zeta`
  else if (local.tempo !== true) localWrong = `the local Tempo holds no span of ${s} under claude-code-zeta`
  else localName = 'the stores kept claude-code-zeta as sent (Prometheus, Loki and Tempo), none of it under claude-code'
  const said = entry ? entryNameSaid(contract, entry.version, entry.names, { wanted: wantEntry }) : {}
  const wrong = [
    refused ? `${refused[0]} was answered ${refused[1]}` : '',
    outsideLocal ? `${outsideLocal[0]}'s point is not in the local Prometheus: its absence at the remote is not judged` : '',
    [family, entryMissing].filter(Boolean).join('; '),
    guardWrong, sums, localWrong, said.wrong ?? '',
  ].find(Boolean) ?? ''
  return { wrong, sums, localName, said: said.line ?? '' }
}

// Every attribute key a request carries for each mark, wherever it sits (resource, scope, record,
// point, span, span event): [{ mark, keys }], one per record, point or span. `key` is the key the
// mark is read from (check.mark for tick and identityTick, MARK_KEYS[signal] for a shaped tick).
export function keysByMark(signal, body, json, key = 'check.mark') {
  const out = []
  for (const r of decode(signal, body, json)) {
    const resource = Object.keys(r.resource.attributes)
    for (const s of r.scopes) {
      const scope = Object.keys(s.scope.attributes)
      const one = (attributes, extra = []) => out.push({ mark: String(attributes[key] ?? ''), keys: [...new Set([...resource, ...scope, ...Object.keys(attributes), ...extra])] })
      for (const l of s.records ?? []) one(l.attributes)
      for (const m of s.metrics ?? []) for (const p of m.points) one(p.attributes, p.exemplars.flatMap(e => Object.keys(e.attributes)))
      for (const sp of s.spans ?? []) one(sp.attributes, [...sp.events.flatMap(e => Object.keys(e.attributes)), ...sp.links.flatMap(l => Object.keys(l.attributes))])
    }
  }
  return out
}

// What the remote must be sent as its Authorization header.
export const basic = (user, token) => `Basic ${Buffer.from(`${user}:${token}`).toString('base64')}`

// --- a protobuf reader, enough for OTLP ---

function fields(buf) {
  const out = []
  let i = 0
  const varint = () => {
    let r = 0n
    let s = 0n
    for (;;) {
      if (i >= buf.length) throw new Error('protobuf: cut short')
      const b = buf[i++]
      r |= BigInt(b & 0x7f) << s
      if (!(b & 0x80)) return r
      s += 7n
    }
  }
  while (i < buf.length) {
    const key = Number(varint())
    const no = key >> 3
    const wt = key & 7
    if (wt === 0) out.push([no, varint()])
    else if (wt === 1) { out.push([no, buf.subarray(i, i + 8)]); i += 8 }
    else if (wt === 2) {
      const n = Number(varint())
      if (i + n > buf.length) throw new Error('protobuf: cut short')
      out.push([no, buf.subarray(i, i + n)])
      i += n
    } else if (wt === 5) { out.push([no, buf.subarray(i, i + 4)]); i += 4 }
    else throw new Error(`protobuf: wire type ${wt}`)
  }
  return out
}
const sub = (buf, no) => fields(buf).filter(([n, v]) => n === no && Buffer.isBuffer(v)).map(([, v]) => v)
// a KeyValue list's string values by key
function attrs(bufs) {
  const out = {}
  for (const kv of bufs) {
    const key = sub(kv, 1)[0]?.toString('utf8')
    const value = sub(kv, 2)[0]
    if (key !== undefined) out[key] = value ? (sub(value, 1)[0]?.toString('utf8') ?? '') : ''
  }
  return out
}
const jsonAttrs = list => Object.fromEntries((list ?? []).map(a => [a.key, a.value?.stringValue ?? '']))

// The marks a body holds, one per record, point or span, in order. `signal` is logs, metrics or
// traces; `body` the bytes as received (gzip already undone), `json` whether they are JSON.
// A record with no mark counts as ''.
export function marksOf(signal, body, json, key = 'check.mark') {
  const out = []
  if (json) {
    const doc = JSON.parse(Buffer.isBuffer(body) ? body.toString('utf8') : body)
    if (signal === 'logs') for (const r of doc.resourceLogs ?? []) for (const s of r.scopeLogs ?? []) for (const l of s.logRecords ?? []) out.push(jsonAttrs(l.attributes)[key] ?? '')
    if (signal === 'traces') for (const r of doc.resourceSpans ?? []) for (const s of r.scopeSpans ?? []) for (const sp of s.spans ?? []) out.push(jsonAttrs(sp.attributes)[key] ?? '')
    if (signal === 'metrics') {
      for (const r of doc.resourceMetrics ?? []) for (const s of r.scopeMetrics ?? []) for (const m of s.metrics ?? []) {
        for (const kind of ['gauge', 'sum', 'histogram']) for (const p of m[kind]?.dataPoints ?? []) out.push(jsonAttrs(p.attributes)[key] ?? '')
      }
    }
    return out
  }
  // ExportLogsServiceRequest 1 ResourceLogs 2 ScopeLogs 2 LogRecord, attributes 6
  if (signal === 'logs') for (const r of sub(body, 1)) for (const s of sub(r, 2)) for (const l of sub(s, 2)) out.push(attrs(sub(l, 6))[key] ?? '')
  // ExportTraceServiceRequest 1 ResourceSpans 2 ScopeSpans 2 Span, attributes 9
  if (signal === 'traces') for (const r of sub(body, 1)) for (const s of sub(r, 2)) for (const sp of sub(s, 2)) out.push(attrs(sub(sp, 9))[key] ?? '')
  // ExportMetricsServiceRequest 1 ResourceMetrics 2 ScopeMetrics 2 Metric; gauge 5 and sum 7 hold
  // NumberDataPoint 1 with attributes 7; histogram 9 holds HistogramDataPoint 1 with attributes 9
  if (signal === 'metrics') {
    for (const r of sub(body, 1)) for (const s of sub(r, 2)) for (const m of sub(s, 2)) {
      for (const g of [...sub(m, 5), ...sub(m, 7)]) for (const p of sub(g, 1)) out.push(attrs(sub(p, 7))[key] ?? '')
      for (const h of sub(m, 9)) for (const p of sub(h, 1)) out.push(attrs(sub(p, 9))[key] ?? '')
    }
  }
  return out
}

// What arrived of what was sent, by mark: the marks missing and those that came more than once.
// Marks of other runs are left out.
export function delivered(sent, got) {
  const count = new Map()
  for (const m of got) count.set(m, (count.get(m) ?? 0) + 1)
  return {
    missing: sent.filter(m => !count.has(m)),
    twice: sent.filter(m => (count.get(m) ?? 0) > 1),
  }
}

// One line of what arrived of `sent` on each signal: '' when each came exactly once.
export function deliveryWrong(where, sent, bySignal) {
  const wrong = []
  for (const [signal, got] of Object.entries(bySignal)) {
    const { missing, twice } = delivered(sent, got)
    if (missing.length) wrong.push(`${where}: ${missing.length} of ${sent.length} ${signal} missing (${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ', …' : ''})`)
    if (twice.length) wrong.push(`${where}: ${twice.length} ${signal} more than once (${twice.slice(0, 5).join(', ')})`)
  }
  return wrong.join('; ')
}

// Whether a socket's host, as the process readers hand it (proc-read.mjs), is loopback: 127.0.0.0/8 or ::1
// (an IPv4 address mapped into IPv6 comes as the IPv4 one). `*`, every interface, is not.
const loopback = host => /^127\./.test(host) || host === '::1'
const endText = e => `${e.host}:${e.port}`
// The TCP connections a process holds whose far end is neither loopback nor unset (`sockets` as a reader
// hands them), each as `address:port`.
export const outsideSockets = sockets => sockets.filter(s => s.proto === 'tcp' && s.far && !loopback(s.far.host)).map(s => endText(s.far))
// Whether a reader's sockets show the door's listening port: what they do not hold counts only once they
// show what is surely there. '' or why not.
export const doorWrong = (sockets, port) => (sockets.some(s => s.listening && s.near.port === port) ? '' : `the sockets as read hold no listener on the door's port ${port}, so what they do not hold proves nothing`)

// What arrived of `sent` on each signal, the missing told by the part of the run they were sent
// in: `parts` is [[words, marks], ...], such as [['sent before Alloy restarted', before], ['after',
// after]]. '' when each came exactly once.
export function partsWrong(where, parts, bySignal) {
  const sent = parts.flatMap(([, marks]) => marks)
  const wrong = []
  for (const [signal, got] of Object.entries(bySignal)) {
    const { missing, twice } = delivered(sent, got)
    if (missing.length) {
      const split = parts.map(([words, marks]) => `${marks.filter(m => missing.includes(m)).length} of the ${marks.length} ${words}`).join(', ')
      wrong.push(`${where}: ${missing.length} of ${sent.length} ${signal} missing: ${split}`)
    }
    if (twice.length) wrong.push(`${where}: ${twice.length} ${signal} more than once (${twice.slice(0, 5).join(', ')})`)
  }
  return wrong.join('; ')
}

// A word for the shell as it is, or in single quotes when it holds anything the shell reads.
export const shellWord = s => (/^[\w./:=@%+-]+$/.test(s) ? s : `'${s.replaceAll("'", `'\\''`)}'`)

// The skip line: what is missing from the cache, and a command that fetches it into that same
// cache on a stack of its own (its own ports, data and config file, so neither the person's stack
// nor their remembered collector is touched), then ends that stack.
export function skipWhy(ids, cache, offset) {
  const vars = `SKYGGN_GRAFANA_CACHE=${shellWord(cache)} SKYGGN_GRAFANA_OFFSET=${offset} SKYGGN_GRAFANA_DATA="$d/data" SKYGGN_GRAFANA_CONFIG="$d/grafana.json"`
  return `${ids.join(', ')} not in ${cache}: d=$(mktemp -d) && ${vars} node scripts/grafana.mjs up --alloy fetches them on a stack of its own; the same with reset --yes ends it`
}

// Whether a command the check ran was stopped by a signal from outside (a Ctrl-C), not by the
// check's own time limit. `r` is what spawnSync handed back.
export const interrupted = r => (Boolean(r.signal) && r.error?.code !== 'ETIMEDOUT') || r.status === 130 || r.status === 143

// Which of the processes the stack's pid files named still run as one of the stack's programs:
// `seen` is [{ name, pid, program }], `program` what a process reader names the pid's program now (its
// real path on Linux, its command on a Mac; '' when it is gone), and `own` what a program of the cache
// begins with, named the same way and taken as given (the reader's `within`, which ends with a slash).
// Only a program from the cache counts, so a pid the system gave to another process since is never touched.
export function strays(seen, own) {
  const out = new Map()
  for (const s of seen) if (s.program && s.program.startsWith(own) && !out.has(s.pid)) out.set(s.pid, s)
  return [...out.values()]
}

// Binds `server` to `port` on loopback: true once it listens, false when the port is taken. Each try
// takes back what it hung on the server, so a search over many taken ports warns of nothing.
// A command the check runs holds its own process still (spawnSync), and its stand-in remotes with
// it: a request sent to one meanwhile is seen only once the command is back. If a stand-in's mode
// changes before the loop has turned, that request meets the new mode and not the one it was sent
// under (so what the outgoing Alloy sent to a remote that was away can be taken as if the remote
// were back, and read as a leak). Names each place in a check's source where a stand-in's
// mode changes after a command with no `await` between the two. Pure.
export function modeAfterCommand(source) {
  const lines = source.split('\n')
  const faults = []
  lines.forEach((line, i) => {
    if (!/^\s*setMode\(/.test(line)) return
    for (let j = i - 1; j >= 0; j--) {
      const before = lines[j]
      if (/^\s*\/\//.test(before)) continue
      if (/\bawait\b/.test(before) || /^\s*(async\s+)?function\b/.test(before)) break
      if (/\b(command|forwardTo|shareTo)\(/.test(before)) {
        faults.push(`line ${i + 1}: ${line.trim()} follows ${before.trim().slice(0, 60)} with no turn of the loop between`)
        break
      }
    }
  })
  return faults
}

export function listenOn(server, port) {
  return new Promise(done => {
    const ok = () => { server.off('error', no); done(true) }
    const no = () => { server.off('listening', ok); done(false) }
    server.once('error', no).once('listening', ok)
    server.listen(port, '127.0.0.1')
  })
}

// What a failure adds about the log of the collector: Alloy's only once the collector was shown to
// be Alloy, since until then it may be the plain one's.
export const logSaid = (log, isAlloy) => (log ? ` (${isAlloy ? "Alloy's" : "the collector's"} log: ${log})` : '')

// --- the tee: each request as it came, kept and sent again byte for byte ---

// One request the tee kept: its path, its type and encoding as sent, and its body as it came (gzip
// not undone), a copy of its own.
export function teeRecord(req, body) {
  const headers = { 'content-type': String(req.headers?.['content-type'] ?? 'application/x-protobuf') }
  if (req.headers?.['content-encoding']) headers['content-encoding'] = String(req.headers['content-encoding'])
  return { path: String(req.url ?? ''), headers, body: Buffer.from(body) }
}
// What a replay of the capture posts: each request as it was kept, its type, encoding and bytes.
export const replayOf = captured => captured.map(c => ({ path: c.path, headers: { ...c.headers }, body: c.body }))
// '' when each request a replay posted is the one the tee kept, byte for byte with its type and
// encoding; else which differ.
export function replayWrong(captured, sent) {
  if (sent.length !== captured.length) return `the replay posted ${sent.length} requests, not the ${captured.length} the tee kept`
  const off = captured.map((c, i) => [c, sent[i], i]).filter(([c, s]) => c.path !== s.path || JSON.stringify(c.headers) !== JSON.stringify(s.headers) || !Buffer.from(s.body).equals(c.body))
  return off.length ? `the replay is not the capture byte for byte: request ${off.slice(0, 4).map(([c, , i]) => `${i} (${c.path})`).join(', ')}` : ''
}
// The capture read as the stand-in reads a request: [{ signal, decoded }], a request that is no
// OTLP signal left out.
export function capturedBodies(captured) {
  const out = []
  for (const c of captured) {
    const signal = signalOf(c.path)
    if (!signal) continue
    const body = c.headers['content-encoding'] === 'gzip' ? gunzipSync(c.body) : c.body
    out.push({ signal, decoded: decode(signal, body, c.headers['content-type'].includes('json')) })
  }
  return out
}

// --- what a remote is sent for a list ---

// The word the check's task carries in its words, a person's and an agent's.
export const MARKWORD = 'MARKWORD'

// A record shaped as skyggn sends a task's, its task_id the mark, its words marked too: a list with
// agents sends the id and none of the words.
export function taskTick(mark, at, word = MARKWORD) {
  const ns = `${at}000000`
  return {
    resourceLogs: [{
      resource: { attributes: [kvOf('service.name', 'skyggn'), kvOf('service.version', '0.0.0-check')] },
      scopeLogs: [{
        scope: { name: 'skyggn' },
        logRecords: [{
          timeUnixNano: ns, observedTimeUnixNano: ns, severityNumber: 9, severityText: 'INFO', body: { stringValue: `skyggn.task ${word}` },
          attributes: [
            kvOf('event.name', 'task'), kvOf('session.id', `check-${mark}`), kvOf('project', `${word}-project`), kvOf('session.pick', `2026-01-01 00:00 ${word}-project | check-${mark}`),
            kvOf('session.started_at', at), kvOf('task_id', mark), kvOf('task_kind', 'shell'), kvOf('task.name', `${word} task`), kvOf('state', 'running'), kvOf('started_at', at), kvOf('duration_ms', 1),
            kvOf('user.email', 'alloy-check@example.invalid'), kvOf('host.name', `${word}-host`),
          ],
        }],
      }],
    }],
  }
}

// Every record, point and span in decoded bodies ([{ signal, decoded }], decoded as otlp.mjs reads
// it), each with its service, its kind's name and every key wherever it sits; its scope's name,
// version and values, its resource's entity refs and the schema addresses around it; and in `own`
// and `fields` the fields the contract names, by its names (a resource's and a scope's dropped count,
// a log's times, severity, flags and ids, a point's unit and flags, a span's times, kind, status
// code, flags, dropped counts and ids).
export function recordsIn(bodies) {
  const out = []
  for (const { signal, decoded } of bodies) {
    for (const r of decoded) {
      const service = String(r.resource.attributes['service.name'] ?? '')
      const resource = Object.keys(r.resource.attributes)
      for (const s of r.scopes) {
        const scope = Object.keys(s.scope.attributes)
        // what every kind shares: where it sits, and the fields of its resource and scope
        const around = { resource, scope, scopeName: s.scope.name ?? '', scopeVersion: s.scope.version ?? '', scopeValues: s.scope.attributes, entityRefs: r.resource.entityRefs ?? [],
          schemaUrls: [r.schemaUrl ?? '', s.schemaUrl ?? ''], fields: { resource: { dropped_attributes_count: r.resource.droppedAttributesCount ?? 0 }, scope: { dropped_attributes_count: s.scopeDropped ?? 0 } } }
        for (const l of s.records ?? []) {
          out.push({ signal, service, name: String(l.attributes['event.name'] ?? ''), keys: Object.keys(l.attributes), ...around, body: l.body, attributes: l.attributes, traceId: l.traceId, spanId: l.spanId, eventName: l.eventName, severityText: l.severityText ?? '',
            own: { timestamp: l.time, observed_timestamp: l.observedTime, severity_number: l.severityNumber, severity_text: l.severityText, flags: l.flags, dropped_attributes_count: l.droppedAttributesCount, trace_id: l.traceId, span_id: l.spanId } })
        }
        for (const m of s.metrics ?? []) {
          for (const p of m.points) {
            out.push({ signal, service, name: m.name, keys: [...Object.keys(p.attributes), ...p.exemplars.flatMap(e => Object.keys(e.attributes))], ...around, attributes: p.attributes, exemplars: p.exemplars, value: p.value ?? 0, time: p.time,
              kind: m.kind, monotonic: m.monotonic ?? false, unit: m.unit ?? '', description: m.description ?? '', metadata: m.metadata ?? {}, own: { unit: m.unit, flags: p.flags } })
          }
        }
        for (const sp of s.spans ?? []) {
          out.push({ signal, service, name: sp.name, keys: [...Object.keys(sp.attributes), ...(sp.links ?? []).flatMap(l => Object.keys(l.attributes))], ...around, status: sp.status?.message ?? '', attributes: sp.attributes, traceId: sp.traceId,
            events: sp.events.map(e => ({ name: e.name, keys: Object.keys(e.attributes), attributes: e.attributes })), links: sp.links ?? [], traceState: sp.traceState ?? '',
            own: { start_time: sp.start, end_time: sp.end, kind: sp.kind, status_code: sp.status?.code, flags: sp.flags, dropped_attributes_count: sp.droppedAttributesCount, dropped_events_count: sp.droppedEventsCount,
              dropped_links_count: sp.droppedLinksCount, trace_id: sp.traceId, span_id: sp.spanId, parent_span_id: sp.parentSpanId } })
        }
      }
    }
  }
  return out
}

// Where a word is in decoded bodies: each place as `signal service name key`, once each. Every value
// is looked at: keys' values wherever they sit, a body, a status message, a name, an event name, an
// exemplar's, an event's and a link's values, a trace state, a severity text, a unit, a description,
// metadata, a scope's name, version and values, a schema address and a resource's entity refs.
export function wordAt(bodies, word) {
  const at = new Set()
  const look = (v, where) => { if (JSON.stringify(v ?? '').includes(word)) at.add(where) }
  for (const r of recordsIn(bodies)) {
    const id = `${r.signal} ${r.service} ${r.name}`
    for (const [k, v] of Object.entries(r.attributes)) look(v, `${id} ${k}`)
    look(r.body, `${id} body`)
    look(r.status, `${id} status`)
    look(r.name, `${id} (its name)`)
    look(r.eventName, `${id} event_name`)
    for (const e of r.exemplars ?? []) look(e.attributes, `${id} exemplar`)
    for (const e of r.events ?? []) look(e.attributes, `${id} event ${e.name}`)
    for (const l of r.links ?? []) { look(l.attributes, `${id} link`); look(l.traceState, `${id} link trace state`) }
    look(r.traceState, `${id} trace state`)
    look(r.severityText, `${id} severity_text`)
    look(r.unit, `${id} unit`)
    look(r.description, `${id} description`)
    look(r.metadata, `${id} metadata`)
    look(r.scopeName, `${id} scope name`)
    look(r.scopeVersion, `${id} scope version`)
    for (const [k, v] of Object.entries(r.scopeValues ?? {})) look(v, `${id} scope ${k}`)
    look(r.schemaUrls, `${id} schema_url`)
    look(r.entityRefs, `${id} entity refs`)
  }
  for (const { decoded } of bodies) for (const r of decoded) for (const [k, v] of Object.entries(r.resource.attributes)) look(v, `resource ${k}`)
  return [...at].sort()
}

// Every identity key in decoded bodies, wherever it sits.
export function identityAt(bodies, isIdentity) {
  const out = new Set()
  for (const r of recordsIn(bodies)) {
    for (const k of [...r.keys, ...r.resource, ...r.scope, ...(r.events ?? []).flatMap(e => e.keys)]) if (isIdentity(k)) out.add(k)
  }
  return [...out].sort()
}

// A trace or span id that was sent: one of nothing but zeros is none.
const isId = v => typeof v === 'string' && v.length > 0 && !/^0+$/.test(v)
// The agent ids: no list without agents sends one.
export const AGENT_IDS = ['agent_id', 'parent_agent_id', 'gen_ai.conversation.id']
// The record fields the rebuild of each resource leaves behind, which no list sends: [kind, field,
// the words a fault names it by] (with the stack's Alloy, 1.22.0, a resource's dropped count does not
// reach the remote). Its entity refs are judged apart, before these. Held to the contract by literalsWrong.
export const REBUILT_AWAY = [['resource', 'dropped_attributes_count', "a resource's dropped count"]]
// Each record kind at a remote (`<signal> of <service>`) that carries a field of REBUILT_AWAY, with
// the field's words: [] when none does.
export function rebuiltAt(recs) {
  const out = []
  for (const [kind, field, words] of REBUILT_AWAY) {
    const at = [...new Set(recs.filter(r => fieldSent(kind === r.signal ? r.own?.[field] : r.fields?.[kind]?.[field])).map(r => `${r.signal} of ${r.service || '(no name)'}`))]
    if (at.length) out.push(`${words} (${at.join(', ')})`)
  }
  return out
}
// The ids Anthropic's API issues for a request or a tool call, and the message ids that find a
// prompt's or a reply's text in this machine's transcript: no list sends one. Written here, apart
// from the contract the model and the branch read, so a contract that let one go still fails.
export const API_IDS = ['request_id', 'client_request_id', 'tool_use_id', 'gen_ai.tool.call.id']
export const MESSAGE_IDS = ['message.uuid']
// Each `name key` of `keys` that records (recordsIn) carry, on the record or a span's event, once.
export const keysAt = (recs, keys) => [...new Set(recs.flatMap(r => [...r.keys, ...(r.events ?? []).flatMap(e => e.keys)].filter(k => keys.includes(k)).map(k => `${r.name} ${k}`)))]
// A log's body as the remote's branch sets it: its record's fixed name.
const bodyOf = (contract, service, name) => {
  const r = contract.records.find(x => x.signal === 'logs' && x.service === service && x.name === name)
  return r ? r.body ?? r.name : undefined
}

// What of the capture (capturedBodies) a list carries, by record as the remote is sent it (its
// service as the contract names it): { records: { '<signal> <service> <name>': { keys, events: {
// name: keys } } }, resource: { service: keys } }, keys the list does not carry left out. With
// `every`, every record the capture holds; without it, those the remote can be shown to get: not a
// point with an exemplar or a span with a link (no list sends them), not a log a value of it holds
// back (want.asks).
export function capturedAllowed(captured, want, contract, { every = false } = {}) {
  const records = {}
  const resource = {}
  for (const r of recordsIn(captured)) {
    const service = serviceOf(contract, r.service)
    if (service === undefined) continue
    const w = want.records[r.signal]?.[`${service} ${r.name}`]
    if (!w) continue
    if (!every) {
      if (r.exemplars?.length || r.links?.length) continue
      if (r.signal === 'logs' && want.asks.some(a => a.service === service && a.record === r.name && a.values.includes(String(r.attributes[a.key])))) continue
    }
    const id = `${r.signal} ${service} ${r.name}`
    const rec = records[id] ??= { keys: new Set(), events: {} }
    for (const k of r.keys) if (w.keys.includes(k)) rec.keys.add(k)
    for (const e of r.events ?? []) {
      if (!w.events[e.name]) continue
      const ev = rec.events[e.name] ??= new Set()
      for (const k of e.keys) if (w.events[e.name].includes(k)) ev.add(k)
    }
    const res = resource[service] ??= new Set()
    for (const k of r.resource) if ((want.resource[service] ?? []).includes(k)) res.add(k)
  }
  return { records, resource }
}

// What a remote got, by record as it got it: the same shape as capturedAllowed, every key kept.
function seenAt(bodies) {
  const records = {}
  const resource = {}
  for (const r of recordsIn(bodies)) {
    const rec = records[`${r.signal} ${r.service} ${r.name}`] ??= { keys: new Set(), events: {} }
    for (const k of r.keys) rec.keys.add(k)
    for (const e of r.events ?? []) { const ev = rec.events[e.name] ??= new Set(); for (const k of e.keys) ev.add(k) }
    const res = resource[r.service] ??= new Set()
    for (const k of r.resource) res.add(k)
  }
  return { records, resource }
}

// Presence: each record of the capture the list carries, and each of its keys the list carries,
// reached the remote (`bodies`, what it got since the requests were sent). Its span events and
// resource keys too. Each thing missing as one short text; none when everything arrived.
export function keySetsWrong(bodies, captured, want, contract) {
  const have = capturedAllowed(captured, want, contract)
  const got = seenAt(bodies)
  const out = []
  for (const [id, rec] of Object.entries(have.records)) {
    const g = got.records[id]
    if (!g) { out.push(id); continue }
    for (const k of rec.keys) if (!g.keys.has(k)) out.push(`${id} ${k}`)
    for (const [name, keys] of Object.entries(rec.events)) {
      if (!g.events[name]) { out.push(`${id} event ${name}`); continue }
      for (const k of keys) if (!g.events[name].has(k)) out.push(`${id} event ${name} ${k}`)
    }
  }
  for (const [service, keys] of Object.entries(have.resource)) for (const k of keys) if (!got.resource[service]?.has(k)) out.push(`resource of ${service} ${k}`)
  return out
}
// The records alone of keySetsWrong: what a wait for a list's copy waits on.
export const recordsMissing = (bodies, captured, want, contract) => {
  const got = seenAt(bodies).records
  return Object.keys(capturedAllowed(captured, want, contract).records).filter(id => !got[id])
}

// The fields of each kind a record's `own` and `fields` (recordsIn) hold, by the contract's names,
// that the field walk compares as sent: a point's times and value are left out, since a merge on
// the way makes points one.
const KEPT_FIELDS = {
  resource: ['dropped_attributes_count'],
  scope: ['dropped_attributes_count'],
  logs: ['timestamp', 'observed_timestamp', 'severity_number', 'severity_text', 'flags', 'dropped_attributes_count', 'trace_id', 'span_id'],
  traces: ['start_time', 'end_time', 'kind', 'status_code', 'flags', 'dropped_attributes_count', 'dropped_events_count', 'dropped_links_count', 'trace_id', 'span_id', 'parent_span_id'],
  metrics: ['unit', 'flags'],
}
// a field that was sent: neither left out, nor 0, nor empty, nor an id of zeros
const fieldSent = v => v !== undefined && v !== null && v !== 0 && v !== '' && !(typeof v === 'string' && /^0+$/.test(v))
// The values each record kind (`<signal> <service> <name>`) held of each field the list lets go.
function fieldValues(recs, want, contract, nameOf) {
  const out = {}
  for (const r of recs) {
    const service = nameOf(r.service)
    if (service === undefined) continue
    const id = `${r.signal} ${service} ${r.name}`
    const put = (kind, field, v) => {
      if (!fieldSent(v)) return
      if (!(contract.fields[kind] ?? []).some(f => f.field === field) || (want.cleared[kind] ?? []).includes(field)) return
      ;(out[`${id}: ${kind === r.signal ? '' : `${kind} `}${field}`] ??= new Set()).add(String(v))
    }
    for (const f of KEPT_FIELDS[r.signal]) put(r.signal, f, r.own?.[f])
    for (const kind of ['resource', 'scope']) for (const f of KEPT_FIELDS[kind]) put(kind, f, r.fields?.[kind]?.[f])
  }
  return out
}
// Field by field: each value the capture held of a field the list lets go (by the contract's
// fields and the model's cleared), on a record the list carries, reached the remote on the same
// record kind. { missing: ['<id>: <field> <value>'], compared: how many record kinds' fields were
// compared }. The records left out as capturedAllowed leaves them out (an exemplar, a link, an
// asked value).
export function fieldsKeptWrong(bodies, captured, want, contract) {
  const allowed = r => {
    const service = serviceOf(contract, r.service)
    if (service === undefined || !want.records[r.signal]?.[`${service} ${r.name}`]) return false
    if (r.exemplars?.length || r.links?.length) return false
    return !(r.signal === 'logs' && want.asks.some(a => a.service === service && a.record === r.name && a.values.includes(String(r.attributes[a.key]))))
  }
  const sent = fieldValues(recordsIn(captured).filter(allowed), want, contract, s => serviceOf(contract, s))
  const got = fieldValues(recordsIn(bodies), want, contract, s => s)
  const missing = []
  for (const [id, values] of Object.entries(sent)) for (const v of values) if (!got[id]?.has(v)) missing.push(`${id} ${v}`)
  return { missing, compared: Object.keys(sent).length }
}

// A model's cloud resource name at a remote: '' when every value the capture held that begins arn:,
// on a key the list carries, reached the remote on the same record kind as what follows its last
// slash, or other when it has none (presence), and no value that begins arn: and no
// account's digits of one (ARN.account) reached it. Else the first thing wrong. Read from the values
// alone, apart from the contract's masks.
export function arnWrong(bodies, captured, want, contract) {
  const recs = recordsIn(bodies)
  const wanted = new Set()
  for (const r of recordsIn(captured)) {
    const service = serviceOf(contract, r.service)
    const w = service === undefined ? undefined : want.records[r.signal]?.[`${service} ${r.name}`]
    if (!w || r.exemplars?.length || r.links?.length) continue
    for (const [k, v] of Object.entries(r.attributes)) if (w.keys.includes(k) && typeof v === 'string' && v.startsWith('arn:')) wanted.add(JSON.stringify([`${r.signal} ${service} ${r.name}`, k, arnSent(v)]))
  }
  const missing = [...wanted].map(x => JSON.parse(x)).filter(([id, k, v]) => !recs.some(r => `${r.signal} ${r.service} ${r.name}` === id && r.attributes[k] === v))
  if (missing.length) return `a model named by a cloud resource name did not arrive as what follows its last slash, or other: ${missing.slice(0, 4).map(([id, k, v]) => `${id.split(' ').slice(2).join(' ')} ${k} ${v}`).join('; ')}`
  const whole = [...new Set(recs.flatMap(r => Object.entries(r.attributes).filter(([, v]) => typeof v === 'string' && v.startsWith('arn:')).map(([k, v]) => `${r.name} ${k} ${v}`)))]
  if (whole.length) return `a model's cloud resource name reached the remote whole: ${whole.slice(0, 4).join('; ')}`
  const digits = wordAt(bodies, ARN.account)
  if (digits.length) return `the account's digits of a model's cloud resource name reached the remote in ${digits.slice(0, 4).join('; ')}`
  return ''
}

// What a list carries that the capture does not hold: { records, keys, heldBack, droppedWhole },
// each as text. Neither passed nor failed: said as unproven on the build that ran. `heldBack`: each
// key of a record the contract lists that the list holds back and the capture never held on it, so
// that it is held back was never seen; `droppedWhole`: each record the list carries that the
// capture held only with an exemplar or a link, so only whole and dropped.
export function unprovenOf(captured, want, contract) {
  const have = capturedAllowed(captured, want, contract, { every: true })
  const records = []
  const keys = []
  const seen = {}
  const plain = new Set()
  for (const r of recordsIn(captured)) {
    const service = serviceOf(contract, r.service)
    if (service === undefined) continue
    const id = `${r.signal} ${service} ${r.name}`
    const s = seen[id] ??= new Set()
    for (const k of [...r.keys, ...(r.events ?? []).flatMap(e => e.keys)]) s.add(k)
    if (!r.exemplars?.length && !r.links?.length) plain.add(id)
  }
  const heldBack = []
  for (const rec of contract.records) {
    const id = `${rec.signal} ${rec.service} ${rec.name}`
    const w = want.records[rec.signal]?.[`${rec.service} ${rec.name}`]
    for (const a of rec.attributes ?? []) if (!(w?.keys ?? []).includes(a.key) && !seen[id]?.has(a.key)) heldBack.push(`${id} ${a.key}`)
  }
  const droppedWhole = Object.keys(seen).filter(id => !plain.has(id) && want.records[id.split(' ')[0]]?.[id.split(' ').slice(1).join(' ')])
  for (const [signal, recs] of Object.entries(want.records)) {
    for (const [id, w] of Object.entries(recs)) {
      const h = have.records[`${signal} ${id}`]
      if (!h) { records.push(`${signal} ${id}`); continue }
      for (const k of w.keys) if (!h.keys.has(k)) keys.push(`${signal} ${id} ${k}`)
    }
  }
  for (const [service, ks] of Object.entries(want.resource)) for (const k of ks) if (!have.resource[service]?.has(k)) keys.push(`resource of ${service} ${k}`)
  return { records, keys, heldBack, droppedWhole }
}

// What a remote got that the list (`want`: expected(contract, list)) does not carry: records it does
// not list, and keys of listed records, resources, scopes and span events that it does not; a
// status message, an exemplar, a link, a trace state, an event name, or a log body other than its
// record's fixed name. The mark's key on a resource is the list's own; the label's only with
// `label` (a run that set one), whose value is labelWrong's to judge. Each as one short text.
export function outsideList(bodies, want, contract, { label } = {}) {
  const out = new Set()
  const extra = [contract.mark.key, ...(label ? [contract.label.key] : [])]
  for (const r of recordsIn(bodies)) {
    const w = want.records[r.signal]?.[`${r.service} ${r.name}`]
    if (!w) { out.add(`${r.signal} ${r.service || '(no name)'} ${r.name || '(no name)'}`); continue }
    for (const k of r.keys) if (!w.keys.includes(k)) out.add(`${r.name} ${k}`)
    for (const k of r.resource) if (!(want.resource[r.service] ?? []).includes(k) && !extra.includes(k)) out.add(`resource ${k}`)
    for (const k of r.scope) out.add(`scope ${k}`)
    for (const e of r.events ?? []) {
      if (!w.events[e.name]) out.add(`${r.name} event ${e.name}`)
      else for (const k of e.keys) if (!w.events[e.name].includes(k)) out.add(`${r.name} event ${e.name} ${k}`)
    }
    if (r.status) out.add(`${r.name} status message`)
    if (r.exemplars?.length) out.add(`${r.name} exemplar`)
    if (r.links?.length) out.add(`${r.name} link`)
    if (r.traceState) out.add(`${r.name} trace state`)
    if (r.eventName) out.add(`${r.name} event_name`)
    if (r.signal === 'logs' && r.body !== bodyOf(contract, r.service, r.name)) out.add(`${r.name} body`)
  }
  return [...out].sort()
}

// --- the field walk: every field of a request as the stand-in got it, by its number ---

// The fields of each message by number, as opentelemetry-proto writes them, each with the name the
// contract's `fields` gives it. A name with = is the message's own make-up (its attributes, its
// name, its points), judged by key and record, never as a field.
const NUMBER_POINT = { 2: 'start_time', 3: 'time', 4: 'value', 5: 'exemplars', 6: 'value', 7: '=attributes', 8: 'flags' }
const FIELDS = {
  // 3: entity_refs (opentelemetry-proto's Resource: 1 attributes, 2 dropped_attributes_count, 3 entity_refs)
  resource: { 1: '=attributes', 2: 'dropped_attributes_count', 3: 'entity_refs' },
  scope: { 1: 'name', 2: 'version', 3: 'attributes', 4: 'dropped_attributes_count' },
  logs: { 1: 'timestamp', 2: 'severity_number', 3: 'severity_text', 5: 'body', 6: '=attributes', 7: 'dropped_attributes_count', 8: 'flags', 9: 'trace_id', 10: 'span_id', 11: 'observed_timestamp', 12: 'event_name' },
  traces: { 1: 'trace_id', 2: 'span_id', 3: 'trace_state', 4: 'parent_span_id', 5: '=name', 6: 'kind', 7: 'start_time', 8: 'end_time', 9: '=attributes', 10: 'dropped_attributes_count', 11: '=events', 12: 'dropped_events_count', 13: 'links', 14: 'dropped_links_count', 15: '=status', 16: 'flags' },
  metric: { 1: '=name', 2: 'description', 3: 'unit', 5: '=gauge', 7: '=sum', 9: '=histogram', 10: '=exponentialHistogram', 11: '=summary', 12: 'metadata' },
  data: { gauge: { 1: '=points' }, sum: { 1: '=points', 2: '=temporality', 3: '=monotonic' }, histogram: { 1: '=points', 2: '=temporality' }, exponentialHistogram: { 1: '=points', 2: '=temporality' }, summary: { 1: '=points' } },
  points: {
    gauge: NUMBER_POINT, sum: NUMBER_POINT,
    histogram: { 2: 'start_time', 3: 'time', 4: 'value', 5: 'value', 6: 'value', 7: 'value', 8: 'exemplars', 9: '=attributes', 10: 'flags', 11: 'value', 12: 'value' },
    exponentialHistogram: { 1: '=attributes', 2: 'start_time', 3: 'time', 4: 'value', 5: 'value', 6: 'value', 7: 'value', 8: 'value', 9: 'value', 10: 'flags', 11: 'exemplars', 12: 'value', 13: 'value', 14: 'value' },
    summary: { 2: 'start_time', 3: 'time', 4: 'value', 5: 'value', 6: 'value', 7: '=attributes', 8: 'flags' },
  },
}
// A field that was sent: a number but 0, bytes but none or all zeros (a cleared id).
const sentField = v => (typeof v === 'bigint' ? v !== 0n : v.length > 0 && v.some(b => b !== 0))

// Every field of one request at the stand-in (`raw`: its protobuf bytes, gzip undone) that the list
// does not let go: a field `cleared` (expected(contract, list).cleared) names, a span's status
// message (never sent), or a field whose number the contract names no place for (fail closed). Each
// as `<signal> <service> <record>: <what>`; none when every field is one the list lets go.
export function fieldsWrong(signal, raw, contract, cleared) {
  const out = new Set()
  const known = kind => (contract.fields[kind] ?? []).map(f => f.field)
  const judge = (kind, table, buf, where) => {
    const subs = []
    for (const [no, v] of fields(buf)) {
      const name = table[no]
      if (name === undefined) { if (sentField(v)) out.add(`${where}: field ${no}, which the contract names no place for`); continue }
      if (name.startsWith('=')) { subs.push([name.slice(1), v]); continue }
      if (!sentField(v)) continue
      if (!known(kind).includes(name)) out.add(`${where}: ${name}, which the contract names no place for`)
      else if ((cleared[kind] ?? []).includes(name)) out.add(`${where}: ${name}, which the list holds back`)
    }
    return subs
  }
  const nameOf = (buf, no) => sub(buf, no)[0]?.toString('utf8') ?? ''
  for (const [no, rx] of fields(raw)) {
    if (no !== 1 || !Buffer.isBuffer(rx)) { out.add(`${signal}: field ${no} of the request, which the contract names no place for`); continue }
    const service = attrs(sub(sub(rx, 1)[0] ?? Buffer.alloc(0), 1))['service.name'] ?? '(no name)'
    for (const [n, v] of fields(rx)) {
      if (n === 1) judge('resource', FIELDS.resource, v, `${signal} ${service} (resource)`)
      else if (n === 3) { if (sentField(v) && (cleared.resource ?? []).includes('schema_url')) out.add(`${signal} ${service} (resource): schema_url, which the list holds back`) }
      else if (n === 2) {
        for (const [m, sv] of fields(v)) {
          if (m === 1) judge('scope', FIELDS.scope, sv, `${signal} ${service} (scope)`)
          else if (m === 3) { if (sentField(sv) && (cleared.scope ?? []).includes('schema_url')) out.add(`${signal} ${service} (scope): schema_url, which the list holds back`) }
          else if (m !== 2) { if (sentField(sv)) out.add(`${signal} ${service} (scope): field ${m}, which the contract names no place for`) }
          else if (signal === 'logs') judge('logs', FIELDS.logs, sv, `logs ${service} ${attrs(sub(sv, 6))['event.name'] ?? '(no name)'}`)
          else if (signal === 'traces') {
            const where = `traces ${service} ${nameOf(sv, 5)}`
            for (const [part, pv] of judge('traces', FIELDS.traces, sv, where)) {
              if (part !== 'status') continue
              for (const [k, kv] of fields(pv)) {
                if (k === 2) { if (sentField(kv)) out.add(`${where}: status message, which no list lets go`) }
                else if (k === 3 || k === 1) { if (sentField(kv) && (cleared.traces ?? []).includes('status_code')) out.add(`${where}: status_code, which the list holds back`) }
                else if (sentField(kv)) out.add(`${where}: status field ${k}, which the contract names no place for`)
              }
            }
          } else if (signal === 'metrics') {
            const where = `metrics ${service} ${nameOf(sv, 1)}`
            for (const [kind, dv] of judge('metrics', FIELDS.metric, sv, where)) {
              if (!FIELDS.data[kind]) continue
              for (const [part, pv] of judge('metrics', FIELDS.data[kind], dv, where)) if (part === 'points') judge('metrics', FIELDS.points[kind], pv, where)
            }
          }
        }
      } else if (sentField(v)) out.add(`${signal} ${service}: field ${n} of a resource's records, which the contract names no place for`)
    }
  }
  return [...out].sort()
}

// The mark on every resource a remote got: '' when each resource that holds a record carries `key`
// with `value`, the list in the contract's order; else what it read instead.
export function markWrong(bodies, key, value) {
  const res = resourcesIn(bodies, key)
  if (!res.length) return `the remote got no record to read the mark ${key} on`
  const bad = res.filter(r => r.value !== value)
  if (!bad.length) return ''
  const seen = [...new Set(bad.map(r => `${r.signal} of ${r.service || '(no service)'} ${r.value === undefined ? 'with no mark' : `reading ${JSON.stringify(r.value)}`}`))]
  return `the mark ${key} is not "${value}" on ${bad.reduce((n, r) => n + r.count, 0)} records: ${seen.slice(0, 6).join('; ')}`
}

// One list's copy at a remote, judged from what it got since the capture was sent (`bodies`, each
// with `raw`, its protobuf bytes, when it came as protobuf) against the model (`want`: expected
// (contract, list)): presence first (every record and key of the capture the list carries
// arrived, and each field the list lets go as the capture held it), then each absence: no identity
// key, no id of Anthropic's API (API_IDS), no message id (MESSAGE_IDS), no marked word, no span and
// no log's trace id without prompts, no result an asked value holds back, no agent id without
// agents, no counter of Claude Code's without sessions, no masked name whole without names, a
// model's cloud resource name as what follows its last slash (arnWrong), nothing outside the list,
// no entity refs, then nothing else the rebuilt resource leaves behind (REBUILT_AWAY), no field the
// list holds back; then the mark, the label (`label`: the run's, or
// undefined for none), no two points alike, and the extras' sums. '' when all is right, else the
// first thing wrong, with `where` before it. The ids and the counters are judged from the literal
// lists here, apart from the contract the model reads.
export function listJudged(bodies, { contract, list, want, captured, label, word, where }) {
  const recs = recordsIn(bodies)
  const at = text => `at ${where}: ${text}`
  const few = (list, n = 6) => `${list.slice(0, n).join('; ')}${list.length > n ? `; and ${list.length - n} more` : ''}`
  // presence needs something to be present: a capture that held no record the list carries compares nothing
  if (!Object.keys(capturedAllowed(captured, want, contract).records).length) return at('the capture held no record the list carries: nothing was compared')
  const missing = keySetsWrong(bodies, captured, want, contract)
  if (missing.length) return at(`the remote did not get what the capture holds and the list carries: ${few(missing)}`)
  // field by field: what the capture held of a field the list lets go arrived as it was sent
  const kept = fieldsKeptWrong(bodies, captured, want, contract)
  if (kept.missing.length) return at(`the remote did not get a field the list lets go as the capture held it: ${few(kept.missing)}`)
  if (!kept.compared && list.length === contract.groups.length) return at('the capture held no field every group lets go beside its keys: nothing was compared field by field')
  const ids = identityAt(bodies, k => IDENTITY_KEYS.test(k))
  if (ids.length) return at(`an identity key reached the remote: ${ids.join(', ')}`)
  const apiIds = keysAt(recs, API_IDS)
  if (apiIds.length) return at(`an id Anthropic's API issued reached the remote: ${few(apiIds)}`)
  const messageIds = keysAt(recs, MESSAGE_IDS)
  if (messageIds.length) return at(`an id that finds a prompt's or a reply's text reached the remote: ${few(messageIds)}`)
  const words = word ? wordAt(bodies, word) : []
  if (words.length) return at(`the marked word reached the remote in ${few(words)}`)
  if (!list.includes('prompts')) {
    const spans = [...new Set(recs.filter(r => r.signal === 'traces').map(r => `${r.service} ${r.name}`))]
    if (spans.length) return at(`a span reached the remote without prompts: ${few(spans)}`)
    const traced = [...new Set(recs.filter(r => r.signal === 'logs' && (isId(r.traceId) || isId(r.spanId))).map(r => `${r.service} ${r.name}`))]
    if (traced.length) return at(`a log reached the remote with a trace id without prompts: ${few(traced)}`)
  }
  for (const a of want.asks) {
    const got = recs.filter(r => r.signal === 'logs' && r.service === a.service && r.name === a.record && a.values.includes(String(r.attributes[a.key])))
    const needs = (contract.records.find(x => x.service === a.service && x.name === a.record)?.valueNeeds ?? []).find(v => v.key === a.key)?.needs ?? []
    if (got.length) return at(`${a.record} of ${[...new Set(got.map(r => r.attributes[a.key]))].join(' and ')} reached the remote without ${needs.join(' and ') || 'the groups it needs'}`)
  }
  if (!list.includes('agents')) {
    const held = keysAt(recs, AGENT_IDS)
    if (held.length) return at(`an agent id reached the remote without agents: ${few(held)}`)
  }
  // each counter of Claude Code's adds up per session: none goes without sessions
  if (!list.includes('sessions')) {
    const counters = [...new Set(recs.filter(r => r.signal === 'metrics' && r.service === ENGINE).map(r => r.name))]
    if (counters.length) return at(`a counter of Claude Code's reached the remote without sessions: ${few(counters)}`)
  }
  const tools = new Set([...contract.builtinTools, 'mcp', 'other'])
  const whole = recs.flatMap(r => (want.records[r.signal]?.[`${r.service} ${r.name}`]?.masked ?? []).filter(k => r.attributes[k] !== undefined && !tools.has(String(r.attributes[k]))).map(k => `${r.name} ${k} ${r.attributes[k]}`))
  if (whole.length) return at(`a masked name reached the remote whole without names: ${few([...new Set(whole)])}`)
  const arn = arnWrong(bodies, captured, want, contract)
  if (arn) return at(arn)
  const mcp = recs.filter(r => r.signal === 'logs' && r.name === 'tool_result' && Number(r.attributes.duration_ms) === PLANTED.mcp)
  if (want.records.logs[`${ENGINE} tool_result`]) {
    const as = list.includes('names') ? PLANTED.mcpName : 'mcp'
    if (!mcp.length) return at('the planted MCP tool\'s result did not reach the remote')
    const off = mcp.filter(r => r.attributes.tool_name !== as).map(r => r.attributes.tool_name)
    if (off.length) return at(`the planted MCP tool's result reached the remote as ${[...new Set(off)].join(' and ')}, not ${as}`)
  }
  const outside = outsideList(bodies, want, contract, { label })
  if (outside.length) return at(`the remote got what the list does not carry: ${few(outside, 8)}`)
  const refs = [...new Set(recs.filter(r => r.entityRefs?.length).map(r => `${r.signal} of ${r.service || '(no name)'}`))]
  if (refs.length) return at(`a resource's entity refs reached the remote: ${few(refs)}`)
  // what else the rebuilt resource leaves behind (REBUILT_AWAY), held at the tee first (captureLacks)
  const rebuilt = rebuiltAt(recs)
  if (rebuilt.length) return at(`a field the rebuilt resource leaves behind reached the remote: ${few(rebuilt)}`)
  const fieldsOff = [...new Set(bodies.flatMap(b => (b.raw ? fieldsWrong(b.signal, b.raw, contract, want.cleared) : [`${b.signal}: a request came as JSON, which the field walk does not read`])))]
  if (fieldsOff.length) return at(`a field reached the remote that the list does not let go: ${few(fieldsOff)}`)
  const mark = markWrong(bodies, want.mark.key, want.mark.value)
  if (mark) return at(mark)
  // every signal of the capture the list carries came, each resource labeled as set
  const held = Object.keys(capturedAllowed(captured, want, contract).records)
  const signals = ['metrics', 'logs', 'traces'].filter(s => held.some(id => id.startsWith(`${s} `)))
  const labeled = labelWrong(bodies, contract.label.key, label, { signals })
  if (labeled) return at(labeled)
  const alike = alikeIn(bodies)
  if (alike.length) return at(`a request to the remote held two points alike: ${alike.slice(0, 4).join('; ')}`)
  const sums = sumsWrong('the extras', pairSums(want), sumsOf(bodies, isPair))
  if (sums) return at(sums)
  return ''
}

// The key the check puts on a resource of its own, posted to the door, so each store is first shown to
// answer for a resource key of the mark's shape before its silence on the mark counts.
export const STORES_PRESENCE = { key: 'check.share', value: 'usage' }
// What the presence post holds: a log, a point and a span under the check's own service, its
// resource carrying STORES_PRESENCE.
export function storesPresenceTick(at) {
  const ns = `${at}000000`
  const resource = { attributes: [kvOf('service.name', SERVICE), kvOf(STORES_PRESENCE.key, STORES_PRESENCE.value)] }
  return {
    '/v1/logs': { resourceLogs: [{ resource, scopeLogs: [{ scope: { name: SERVICE }, logRecords: [{ timeUnixNano: ns, observedTimeUnixNano: ns, body: { stringValue: 'check.presence' }, attributes: [kvOf('event.name', 'presence')] }] }] }] },
    '/v1/metrics': { resourceMetrics: [{ resource, scopeMetrics: [{ scope: { name: SERVICE }, metrics: [{ name: 'check.presence', gauge: { dataPoints: [{ timeUnixNano: ns, asInt: '1', attributes: [] }] } }] }] }] },
    '/v1/traces': { resourceSpans: [{ resource, scopeSpans: [{ scope: { name: SERVICE }, spans: [{ traceId: hexOf(32), spanId: hexOf(16), name: 'check.presence', kind: 1, startTimeUnixNano: ns, endTimeUnixNano: `${at + 1}000000`, attributes: [] }] }] }] },
  }
}
// What the local stores answered for the mark (`counts`, by where: how many series, streams or
// traces hold it; -1 when it did not answer), after `presence`, what each answered for the check's
// own key (STORES_PRESENCE) asked the same way: '' when each answered for that key and none holds the
// mark. A store that did not answer for the presence key is said, and its silence on the mark is
// not judged.
export function storesMarkWrong(key, counts, presence = {}) {
  const blind = Object.keys(counts).filter(w => !(presence[w] > 0))
  if (blind.length) return `the stores did not answer for ${STORES_PRESENCE.key} posted to the door in ${blind.map(w => `${w}${presence[w] < 0 ? ' (no answer)' : ''}`).join(', ')}: their silence on the mark ${key} is not judged`
  const held = Object.entries(counts).filter(([, n]) => n !== 0)
  return held.length ? `the stores answer for the mark ${key}: ${held.map(([w, n]) => `${w} ${n < 0 ? 'did not answer' : n}`).join(', ')}` : ''
}

// The component of Alloy that sends to a remote: its /metrics names it while it runs.
export const FORWARD_COMPONENT = 'otelcol.exporter.otlphttp.forward'
// The empty list, after share none: presence first (a shaped tick reached the stores after it, and
// Alloy's /metrics named the remote's exporter while it forwarded), then '' when the folder holds
// local.alloy alone, as grafana/alloy/local.alloy is, Alloy's /metrics answered (an alloy_ series in
// it) and names no exporter to a remote, and the stand-in got nothing after the share (`after`: how
// many requests, whatever it answered them).
export function noneWrong({ ticked, forwardSeen, files, text, template, metrics, after }) {
  if (!ticked) return 'after share none no shaped tick reached the stores: what reached the remote is not judged'
  if (!forwardSeen) return `Alloy's /metrics never named ${FORWARD_COMPONENT} while it forwarded: its absence is not judged`
  if (JSON.stringify(files) !== JSON.stringify(['local.alloy'])) return `after share none the rendered folder holds ${files.join(', ') || 'nothing'}, not local.alloy alone`
  if (text !== template) return 'after share none local.alloy is not grafana/alloy/local.alloy as it is'
  if (!metrics) return "after share none Alloy's /metrics did not answer: what it sends is not judged"
  if (!/^alloy_\w+/m.test(metrics)) return "after share none what answered for Alloy's /metrics names no alloy_ series: what it sends is not judged"
  if (metrics.includes(FORWARD_COMPONENT)) return `after share none Alloy's /metrics names ${FORWARD_COMPONENT}`
  if (after) return `after share none the stand-in got ${after} request${after > 1 ? 's' : ''}`
  return ''
}

// --- the single-group run: one Alloy, one branch for each list ---

// A branch's text with the one line that holds the counter grid (COUNTER_GRID) cut out: the guard
// branch of the grid's proof. Throws unless the line is there exactly once.
export function gridCut(text) {
  const lines = text.split('\n')
  const at = lines.flatMap((l, i) => (l.includes(COUNTER_GRID) ? [i] : []))
  if (at.length !== 1) throw new Error(`the counter grid is in the branch ${at.length} times, not once: no guard branch is rendered without it`)
  return [...lines.slice(0, at[0]), ...lines.slice(at[0] + 1)].join('\n')
}
// The guard branch's tag and the stand-in's path for it: /nogrid/<list>.
export const GRIDLESS = { tag: 'nogrid', path: 'nogrid' }

// The text one Alloy runs for the single-group run: the base's head with its fan-out to the remote
// handed to each list's branch, then for each list its branch (remoteBranch, tagged _g<i>), a batch
// and an exporter to <standIn>/g/<list> with the base's credentials and no queue on disk, then the
// base's tail. With `gridless` (a list), one branch more: that list's branch with the counter grid
// cut (gridCut), tagged _nogrid, to <standIn>/nogrid/<list>.
export function branchesText(base, contract, lists, standIn, { gridless } = {}) {
  if (!/^http:\/\/127\.0\.0\.1:\d+\/[a-z]+$/.test(standIn)) throw new Error(`a stand-in is a loopback address with a path: not ${standIn}`)
  const a = base.indexOf(BRANCH_START)
  const b = base.indexOf(BRANCH_END)
  if (a < 0 || b < a) throw new Error('the forward template has no remote\'s branch to render')
  const head = base.slice(0, a)
  if (head.split(BRANCH_ENTRY).length - 1 !== 3) throw new Error('the base hands the remote\'s branch other than one input a signal')
  const tags = [...lists.map((_, i) => `g${i}`), ...(gridless ? [GRIDLESS.tag] : [])]
  const entry = t => BRANCH_ENTRY.replace('.remote_identity.', `.remote_identity_${t}.`)
  const out = [head.replaceAll(BRANCH_ENTRY, tags.map(entry).join(', ')), `${BRANCH_START}\n// One branch for each list, side by side, each to its own path of the stand-in.\n`]
  const tail = (t, path) => [
    `otelcol.processor.batch "${t}" {`,
    '  timeout = "2s"',
    '  output {',
    ...['metrics', 'logs', 'traces'].map(s => `    ${s.padEnd(7)} = [otelcol.exporter.otlphttp.${t}.input]`),
    '  }',
    '}',
    '',
    `otelcol.exporter.otlphttp "${t}" {`,
    '  client {',
    `    endpoint = "${standIn}/${path}"`,
    '    auth     = otelcol.auth.basic.forward.handler',
    '  }',
    '}',
    '',
  ].join('\n')
  lists.forEach((list, i) => {
    out.push(remoteBranch(contract, list, { tag: `_g${i}`, next: `otelcol.processor.batch.g${i}.input` }))
    out.push(tail(`g${i}`, `g/${listText(list)}`))
  })
  if (gridless) {
    out.push(`// The guard of the counter grid's proof: ${listText(gridless)}'s branch with the grid cut out.\n`)
    out.push(gridCut(remoteBranch(contract, gridless, { tag: `_${GRIDLESS.tag}`, next: `otelcol.processor.batch.${GRIDLESS.tag}.input` })))
    out.push(tail(GRIDLESS.tag, `${GRIDLESS.path}/${listText(gridless)}`))
  }
  out.push(base.slice(b))
  return out.join('\n')
}

// The block of a component in Alloy text, from its header to its closing brace at the line's start.
const blockOf = (text, header) => {
  const at = text.indexOf(`${header} {\n`)
  if (at < 0) return ''
  const end = text.indexOf('\n}\n', at)
  return end < 0 ? '' : text.slice(at, end + 2)
}
// '' when a single-group text is as the run needs it: the door hands each list's branch every
// signal and no untagged branch is named; each branch's last step feeds its own batch alone, the
// batch its own exporter, and the exporter sends to <standIn>/g/<list>; with `gridless`, the guard
// branch likewise to <standIn>/nogrid/<list>, the counter grid in every list's branch and not in it.
// Else what is not.
export function branchesWrong(text, lists, standIn, { gridless } = {}) {
  const out = []
  if (text.includes(BRANCH_ENTRY)) out.push(`the untagged ${BRANCH_ENTRY} is named`)
  const marks = text.split('otelcol.processor.transform "remote_mark_g').length - 1
  if (marks !== lists.length) out.push(`${marks} branches end in a mark, not ${lists.length}`)
  const outputs = block => [...block.matchAll(/^\s+(metrics|logs|traces)\s+= \[([^\]]*)\]$/gm)].map(m => m[2])
  const one = (t, list, path) => {
    const entry = BRANCH_ENTRY.replace('.remote_identity.', `.remote_identity_${t}.`)
    const n = text.split(`${entry},`).length + text.split(`${entry}]`).length - 2
    if (n !== 3) out.push(`the door hands ${listText(list)}'s branch ${n} signals, not 3`)
    const mark = outputs(blockOf(text, `otelcol.processor.transform "remote_mark_${t}"`))
    if (mark.length !== 3 || mark.some(o => o !== `otelcol.processor.batch.${t}.input`)) out.push(`${listText(list)}'s branch ends in ${[...new Set(mark)].join(' and ') || 'nothing'}, not otelcol.processor.batch.${t}.input alone`)
    const batch = outputs(blockOf(text, `otelcol.processor.batch "${t}"`))
    if (batch.length !== 3 || batch.some(o => o !== `otelcol.exporter.otlphttp.${t}.input`)) out.push(`${listText(list)}'s batch hands on to ${[...new Set(batch)].join(' and ') || 'nothing'}`)
    const exporter = blockOf(text, `otelcol.exporter.otlphttp "${t}"`)
    if (!exporter.includes(`endpoint = "${standIn}/${path}"`)) out.push(`${listText(list)}'s exporter does not send to ${standIn}/${path}`)
  }
  lists.forEach((list, i) => one(`g${i}`, list, `g/${listText(list)}`))
  if (gridless) {
    one(GRIDLESS.tag, gridless, `${GRIDLESS.path}/${listText(gridless)}`)
    const grids = text.split(COUNTER_GRID).length - 1
    if (grids !== lists.length) out.push(`the counter grid is in ${grids} branches, not the ${lists.length} lists' alone`)
    if (blockOf(text, `otelcol.processor.transform "remote_identity_${GRIDLESS.tag}"`).includes(COUNTER_GRID)) out.push('the guard branch holds the counter grid')
  }
  return out
}

// --- the counter grid's proof, in the single-group run ---

// A point on the counter grid, as COUNTER_GRID puts it: to the nearest 2^-30 (Int cuts toward zero,
// as Math.trunc does for these values).
export const onGrid = v => Math.trunc(v * 1073741824.0 + 0.5) / 1073741824.0
// The made-up groups the grid's proof posts, each its own session: three groups of cost points that
// differ only by a skill's name, so usage,sessions makes each group one point (three merges on the
// way: the door's, remote_identity's, the groups'), and their sum unrounded depends on the order
// they are added in; and a group of token points, integers, which the grid leaves alone.
export const GRID = {
  metric: 'claude_code.cost.usage',
  doubles: {
    'grid-six': [0.0123456789012, 1.23456789012345, 0.1, 0.000987654321098, 3.3, 0.0700000000003],
    'grid-five': [0.2, 0.0300000000001, 0.004567891234, 1.1, 0.33333333333],
    'grid-three': [0.1, 0.2, 0.3],
  },
  ints: { metric: 'claude_code.token.usage', session: 'grid-int', values: [3, 5, 7, 11] },
  posts: 50,
  list: ['usage', 'sessions'],
}
// What each group adds up to: on the grid (each addend on it, then added: exact in any order below
// 8,388,608), as sent (added in the sent order), and the integers' sum.
export const gridSums = () => ({
  grid: Object.fromEntries(Object.entries(GRID.doubles).map(([s, vs]) => [s, vs.map(onGrid).reduce((a, b) => a + b, 0)])),
  sent: Object.fromEntries(Object.entries(GRID.doubles).map(([s, vs]) => [s, vs.reduce((a, b) => a + b, 0)])),
  ints: { [GRID.ints.session]: GRID.ints.values.reduce((a, b) => a + b, 0) },
})
// One post of the grid's proof at `at` (ms): every group's points, each its own time `at`.
export function gridRequest(at) {
  const ns = `${at}000000`
  const since = `${at - 60000}000000`
  const point = (session, i, v, int) => ({ startTimeUnixNano: since, timeUnixNano: ns, ...(int ? { asInt: String(v) } : { asDouble: v }),
    attributes: [kvOf('session.id', session), kvOf('model', 'grid'), kvOf('effort', 'high'), kvOf('query_source', 'main'), ...(int ? [kvOf('type', 'input')] : []), kvOf('skill_name', `grid-skill-${i}`)] })
  return {
    resourceMetrics: [{ resource: { attributes: [kvOf('service.name', 'claude-code'), kvOf('service.version', '0.0.0-check')] }, scopeMetrics: [{ scope: { name: 'com.anthropic.claude_code' }, metrics: [
      { name: GRID.metric, unit: 'USD', sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: Object.entries(GRID.doubles).flatMap(([s, vs]) => vs.map((v, i) => point(s, i, v, false))) } },
      { name: GRID.ints.metric, unit: 'tokens', sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: GRID.ints.values.map((v, i) => point(GRID.ints.session, i, v, true)) } },
    ] }] }],
  }
}
// The points of `metric` a branch got (decoded bodies) for the sessions of `sent`: { session: {
// time: [values] } }.
export function gridPoints(bodies, metric, sessions) {
  const out = Object.fromEntries(sessions.map(s => [s, {}]))
  for (const r of recordsIn(bodies)) {
    if (r.signal !== 'metrics' || r.name !== metric) continue
    const s = String(r.attributes['session.id'] ?? '')
    if (!Object.hasOwn(out, s)) continue
    ;(out[s][r.time ?? ''] ??= []).push(r.value)
  }
  return out
}
// One branch's answer to the grid's posts (`got`: gridPoints), each session wanting `sent[s]` each
// time, over `posts` posts: '' when every post arrived (presence first) as one point a session,
// each time one value, that value `sent[s]` exactly; else the first thing wrong, in the claim's
// words. A session not in `sent` is not read.
export function spellingsWrong(got, { metric, sent, posts }) {
  for (const s of Object.keys(sent)) {
    const n = Object.keys(got[s] ?? {}).length
    if (n !== posts) return `${metric} of ${s}: ${n} of ${posts} posts arrived, so its values are not judged`
  }
  for (const s of Object.keys(sent)) {
    const split = Object.values(got[s]).filter(v => v.length !== 1)
    if (split.length) return `${metric} of ${s} arrived as ${split[0].length} points of one post, not one`
    const counts = new Map()
    for (const [v] of Object.values(got[s])) counts.set(v, (counts.get(v) ?? 0) + 1)
    if (counts.size > 1) return `${metric} of ${s} arrived as ${counts.size} values of one sum: ${[...counts].sort((a, b) => b[1] - a[1]).map(([v, c]) => `${v} x${c}`).join(', ')}`
    const [v] = counts.keys()
    if (v !== sent[s]) return `${metric} of ${s} arrived as ${v}, not ${sent[s]}`
  }
  return ''
}
// The grid's proof judged: `real` and `guard`, each { doubles, ints } (gridPoints of the cost and
// token points) of the list's own branch and of the guard branch without the grid. '' when the real
// branch got each double group as one value, the sum of its addends on the grid, and the integers
// as their sum, every post; and the guard branch got every post and at least one double
// group as more than one value (the swing shown). Else the first thing wrong.
export function gridJudged({ real, guard }, sums = gridSums(), posts = GRID.posts) {
  const r = spellingsWrong(real.doubles, { metric: GRID.metric, sent: sums.grid, posts }) || spellingsWrong(real.ints, { metric: GRID.ints.metric, sent: sums.ints, posts })
  if (r) return `at the branch of ${listText(GRID.list)}: ${r}`
  const g = Object.keys(sums.sent).map(s => [s, Object.keys(guard.doubles[s] ?? {}).length])
  const short = g.find(([, n]) => n !== posts)
  if (short) return `at the guard branch without the grid: ${GRID.metric} of ${short[0]}: ${short[1]} of ${posts} posts arrived, so the swing is not judged`
  const swung = Object.keys(sums.sent).some(s => new Set(Object.values(guard.doubles[s]).flat()).size > 1)
  if (!swung) return 'without the grid the guard branch got one value every time: the swing was not shown, so one value at the real branch proves nothing'
  return ''
}
// The guard branch's values, for the passed line: how many values each double group came as.
export const gridSwing = guard => Object.entries(guard.doubles).map(([s, t]) => `${s} ${new Set(Object.values(t).flat()).size}`).join(', ')

// --- what the check takes from the contract and the command, held to its own literals ---

// The lists the check runs, written out as the contract orders them: each typed text and the list
// parseGroups must hand back. EVERY is every group in the contract's order.
export const EVERY_LITERAL = ['usage', 'sessions', 'requests', 'agents', 'tools', 'prompts', 'productivity', 'detail', 'machine', 'names']
export const LISTS_LITERAL = [
  ['usage,sessions', ['usage', 'sessions']], ['sessions', ['sessions']], ['requests', ['requests']], ['agents', ['agents']], ['tools', ['tools']],
  ['prompts', ['prompts']], ['productivity,sessions', ['sessions', 'productivity']], ['detail', ['detail']], ['machine', ['machine']], ['tools,names', ['tools', 'names']],
]
export const FIVE_LITERAL = ['tools,agents,requests,sessions,usage', ['usage', 'sessions', 'requests', 'agents', 'tools']]
// '' when the contract's groups are EVERY_LITERAL, it places each field of REBUILT_AWAY at never,
// and parseGroups hands back each literal list of `pairs` ([typed, list]) for its text; else each
// that is not, in one line.
export function literalsWrong(contract, groups, pairs) {
  const wrong = []
  if (JSON.stringify(groups) !== JSON.stringify(EVERY_LITERAL)) wrong.push(`the contract's groups are ${groups.join(',')}, not the check's ${EVERY_LITERAL.join(',')}`)
  for (const [kind, field] of REBUILT_AWAY) {
    const place = (contract.fields?.[kind] ?? []).find(f => f.field === field)?.place
    if (place !== 'never') wrong.push(`the contract places the ${kind} field ${field} ${place ?? 'nowhere'}, not never, which the check holds the rebuilt resource leaves behind`)
  }
  for (const [typed, list] of pairs) {
    const got = parseGroups(typed, contract)
    if (JSON.stringify(got.list) !== JSON.stringify(list)) wrong.push(`parseGroups reads "${typed}" as ${got.list ? got.list.join(',') || 'none' : `a refusal (${got.refusal})`}, not ${list.join(',')}`)
  }
  return wrong.join('; ')
}

// --- the state a proof starts from ---

// What the saved config file says the stack sends: the list (as the contract orders it), the label
// (undefined for none) and the remote's address.
export const stackState = saved => ({ list: saved?.forward?.share ?? [], label: saved?.forward?.label, url: saved?.forward?.url })
const stateWords = s => `${listText(s.list ?? [])}${s.label === undefined ? '' : ` with label ${s.label}`}${s.url ? ` to ${s.url}` : ''}`
// Whether a proof can judge from the state it finds (`state`: stackState), against what it needs
// (`need`: { list?, label?, url? }, a key left out being anything; label undefined for none), when
// `earlier` names the proofs that failed before it. { commands: [] } when the state is as needed;
// { commands } (each the command's words, ['to'] to forward to the stand-in again) to put it so
// when an earlier proof failed, which may have left it; { wrong } when none failed: the state is
// then the stack's own fault, and the proof fails on it.
export function startPlan(need, state, { earlier = [] } = {}) {
  const off = []
  if ('url' in need && state.url !== need.url) off.push('url')
  if ('label' in need && state.label !== need.label) off.push('label')
  if ('list' in need && listText(state.list ?? []) !== listText(need.list)) off.push('list')
  if (!off.length) return { commands: [] }
  if (!earlier.length) return { wrong: `the stack sends ${stateWords(state)}, not ${stateWords({ ...state, ...need })} as this proof starts from, and no proof before it failed` }
  const commands = []
  if (off.includes('url')) commands.push(['to'])
  if (off.includes('label') || (off.includes('url') && need.label === undefined && state.label !== undefined)) commands.push(need.label === undefined ? ['label', '--none'] : ['label', need.label])
  // forwarding to the stand-in again sends every group: the list after it, when the proof names one
  if ('list' in need && (off.includes('list') || off.includes('url'))) commands.push(['share', listText(need.list), '--yes'])
  return { commands }
}
// The one line of a proof that was not judged: the state it needed could not be put back after
// `earlier` failed.
export const notJudgedLine = (earlier, state, need) => `${earlier.join(', ')} failed before it and the stack sends ${stateWords(state)}, not ${stateWords({ ...state, ...need })}, after it was put back`

// --- Claude Code's family, before any wait ---

// '' when the contract takes each name of FAMILY.inside as Claude Code's, so the family's records
// can reach a remote; else the family's own line. Judged before any record is sent: a rename that
// matches nothing would otherwise be seen only as records that never came.
export function familyNamesWrong(contract) {
  const off = Object.keys(FAMILY.inside).filter(name => serviceOf(contract, name) !== ENGINE)
  return off.map(name => `the contract's family does not take ${name}, a name of Claude Code's family, so no list sends its records`).join('; ')
}

// The check's result once every proof is in (verdict()'s): a check that left a proof out and failed
// none ends skipped, never passed, and says which it left out and why in one line.
export function leftOut(r) {
  if (r.status === 'failed') return r
  const skipped = Object.entries(r.proofs ?? {}).filter(([, p]) => p.status === 'skipped')
  if (!skipped.length) return r
  const passed = Object.values(r.proofs).filter(p => p.status === 'passed').length
  return { ...r, status: 'skipped', why: `${skipped.map(([, p]) => p.why).join('; ')}; the other ${passed} passed` }
}

// The line the check fails with once its run passes the bound, at the proof it was at.
export const boundLine = (minutes, at) => `bound: past ${minutes} min at ${at}`

// --- this machine's label at a remote ---

// What the label's proof sends: under Claude Code's service, a token point, an api_request event and
// a request span, each its session.id the mark, and under skyggn's a task (taskTick), its task_id
// the mark. With `instance`, every resource carries a service.instance.id of the sender's own, as
// OTEL_RESOURCE_ATTRIBUTES would put there: no list keeps it, and with no label set the remote must
// get none.
export function labelTick(mark, at, instance) {
  const ns = `${at}000000`
  const own = instance ? [kvOf('service.instance.id', instance)] : []
  const claude = { attributes: [kvOf('service.name', 'claude-code'), kvOf('service.version', '0.0.0-check'), ...own] }
  const session = kvOf('session.id', mark)
  const task = taskTick(mark, at, 'LABELWORD').resourceLogs[0]
  return {
    '/v1/metrics': { resourceMetrics: [{ resource: claude, scopeMetrics: [{ scope: { name: 'com.anthropic.claude_code' }, metrics: [{
      name: 'claude_code.token.usage', unit: 'tokens',
      sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: [{ startTimeUnixNano: ns, timeUnixNano: ns, asInt: '1', attributes: [session, kvOf('type', 'input'), kvOf('model', 'label-check')] }] },
    }] }] }] },
    '/v1/logs': { resourceLogs: [
      { resource: claude, scopeLogs: [{ scope: { name: 'com.anthropic.claude_code.events' }, logRecords: [{ timeUnixNano: ns, observedTimeUnixNano: ns, body: { stringValue: 'claude_code.api_request' }, attributes: [kvOf('event.name', 'api_request'), session] }] }] },
      { ...task, resource: { attributes: [...task.resource.attributes, ...own] } },
    ] },
    '/v1/traces': { resourceSpans: [{ resource: claude, scopeSpans: [{ scope: { name: 'com.anthropic.claude_code.tracing' }, spans: [
      { traceId: hexOf(32), spanId: hexOf(16), name: 'claude_code.llm_request', kind: 1, startTimeUnixNano: ns, endTimeUnixNano: `${at + 1}000000`, attributes: [session] },
    ] }] }] },
  }
}

// Each resource of decoded bodies that holds a record, point or span: its signal, its service, the
// value its resource has for `key` (undefined without it), how many it holds, and their marks
// (check.mark, else task_id, else session.id).
export function resourcesIn(bodies, key) {
  const out = []
  for (const { signal, decoded } of bodies) {
    for (const r of decoded) {
      const items = r.scopes.flatMap(s => [...(s.records ?? []).map(l => l.attributes), ...(s.metrics ?? []).flatMap(m => m.points.map(p => p.attributes)), ...(s.spans ?? []).map(sp => sp.attributes)])
      if (!items.length) continue
      const value = r.resource.attributes[key]
      out.push({ signal, service: String(r.resource.attributes['service.name'] ?? ''), value: value === undefined ? undefined : String(value), count: items.length,
        marks: items.map(a => String(a['check.mark'] ?? a.task_id ?? a['session.id'] ?? '')) })
    }
  }
  return out
}

// What a remote got against the label it should carry: each resource whose `key` is not `label`
// (or that has the key when `label` is undefined), and each signal of `signals` and service of
// `services` that sent nothing. '' when all is as it should be.
export function labelWrong(bodies, key, label, { signals = [], services = [] } = {}) {
  const res = resourcesIn(bodies, key)
  const wrong = []
  const bad = res.filter(r => r.value !== label)
  if (bad.length) {
    const seen = [...new Set(bad.map(r => `${r.signal} of ${r.service || '(no service)'} with ${r.value === undefined ? `no ${key}` : `${key} ${JSON.stringify(r.value)}`}`))]
    wrong.push(`${bad.reduce((n, r) => n + r.count, 0)} records not labeled ${label === undefined ? 'with none' : JSON.stringify(label)}: ${seen.slice(0, 6).join('; ')}`)
  }
  const none = [...signals.filter(s => !res.some(r => r.signal === s)), ...services.filter(s => !res.some(r => r.service === s))]
  if (none.length) wrong.push(`nothing came of ${none.join(', ')}`)
  return wrong.join('; ')
}

// The label each mark reached a remote with: { mark: [values, once each] }.
export function labelsByMark(bodies, key) {
  const out = {}
  for (const r of resourcesIn(bodies, key)) for (const m of r.marks) if (m) out[m] = [...new Set([...(out[m] ?? []), r.value ?? '(none)'])]
  return out
}

// What the stores do not hold yet of the records sent under a label, from how many of them each
// answered with (`counts`, by where; -1 when it did not answer): an empty answer about the label
// means something only once each holds them. '' when each does.
export function notLanded(counts) {
  const missing = Object.entries(counts).filter(([, n]) => !(n > 0))
  return missing.length ? `the stores do not hold yet what was sent under the label: ${missing.map(([w, n]) => `${w} ${n < 0 ? 'did not answer' : 'none'}`).join(', ')}` : ''
}

// Marks that did not reach a remote with the label they were sent under: `parts` is
// [[label, marks]], each mark wanting that label alone. '' when each did.
export function labelPartsWrong(parts, byMark) {
  const wrong = []
  for (const [label, marks] of parts) {
    const off = marks.filter(m => JSON.stringify(byMark[m] ?? []) !== JSON.stringify([label]))
    if (off.length) wrong.push(`of the ticks sent under ${label}, ${off.map(m => `${m} came with ${(byMark[m] ?? ['nothing']).join(' and ')}`).slice(0, 4).join(', ')}`)
  }
  return wrong.join('; ')
}

// --- Alloy alone: the stores off ---

// How Alloy alone runs, in the check's own words, apart from the command's: the one file in the
// rendered folder, and what it is started with beside every Alloy's flags (no profiling pages, and
// no support bundle, which would gather what Alloy's own page shows: the remote, the user and the
// label, never the token).
export const ALONE_FILE = 'alone.alloy'
export const ALONE_FLAGS = ['--server.http.enable-pprof=false', '--server.http.disable-support-bundle']
// The folders the stores and Grafana keep their data in under the data folder, and the variables a
// config names a store by: none of either with the stores off.
export const STORE_FOLDERS = ['grafana', 'loki', 'prometheus', 'tempo']
export const STORE_VARIABLE = /SKYGGN_GRAFANA_(PROMETHEUS|LOKI|TEMPO)_/
// The pages Alloy serves a profile on when profiling is on, and its support bundle's.
export const PROFILE_PATHS = ['/debug/pprof/', '/debug/pprof/heap', '/debug/pprof/goroutine?debug=1', '/debug/pprof/cmdline']
export const SUPPORT_PATH = '/-/support?duration=1'

// What the check posts to Alloy alone's door, each kept as the tee keeps a request ({ path,
// headers, body }): a shaped tick carrying identity on every part (shapedIdentityTick), the extras
// and the plants, so a record of every group is there, the word in a person's words, and fields no
// list lets go.
export function aloneCapture(word, at) {
  const docs = [...Object.entries(shapedIdentityTick('alone-0', at)), ...Object.entries(extras(word, at)), ...Object.entries(plants(word, at))]
  return docs.map(([path, doc]) => ({ path, headers: { 'content-type': 'application/json' }, body: Buffer.from(JSON.stringify(doc)) }))
}

// Each made-up identity value (IDENTITY_ATTRS) found anywhere in what a remote got, as
// `<value> in <place>`: none goes, whatever key it came under.
export const identityValuesAt = bodies => IDENTITY_ATTRS.flatMap(([, v]) => wordAt(bodies, v).map(w => `${v} in ${w}`))

// What the command sets in Alloy's environment whatever else it hands it: before "the token is not in
// it" counts, the environment as read must hold it.
export const KNOWN_VARIABLE = ['SKYGGN_GRAFANA_BIND', '127.0.0.1']
// Whether a process reader's reads of Alloy, its arguments as one text and its environment ({ text, vars,
// why }), show what is surely there: '' or why what they do not hold proves nothing.
export function readsWrong(command, environment) {
  if (!hasArg(command, 'run')) return `Alloy's arguments as read (${command || 'nothing'}) do not hold run, so what they do not hold proves nothing`
  if (environment.why) return `Alloy's environment could not be read: ${environment.why}`
  const [name, value] = KNOWN_VARIABLE
  if (environment.vars[name] !== value) return `Alloy's environment as read does not hold ${name}=${value}, which the command sets, so what it does not hold proves nothing`
  return ''
}
// Every socket of a process (`sockets` as a reader hands them): how many, and each that is not on
// loopback, its near end not loopback (one listening on every interface among them) or its far end
// neither loopback nor unset.
export function loopbackWrong(sockets) {
  const out = []
  for (const s of sockets) {
    if (!loopback(s.near.host)) out.push(`${s.near.host === '*' ? 'every interface' : s.near.host}:${s.near.port}${s.listening ? ' (listening)' : ''}`)
    else if (s.far && !loopback(s.far.host)) out.push(endText(s.far))
  }
  return { count: sockets.length, wrong: out }
}

// Whether a page Alloy alone must not serve is shut: '' when it is, else what it serves. `page` and
// `none` (the answer to a path that does not exist) are { status, body } or { error }. With profiling
// off, Alloy 1.22.0 answers a profiling path as any path it does not know, 200 with its own UI's
// page: shut is not a 2xx, or the very bytes and status of a path that does not exist; a profiling
// index under any status is open, and so is no answer.
export function pageOpen(page, none) {
  if (page.error) return `${page.path} did not answer (${page.error})`
  const body = Buffer.from(page.body ?? '')
  if (/goroutine\?debug=/.test(body.toString('utf8'))) return `${page.path} answers ${page.status} with a profiling index`
  if (page.status < 200 || page.status > 299) return ''
  if (!none.error && none.status === page.status && Buffer.from(none.body ?? '').equals(body)) return ''
  return `${page.path} answers ${page.status} with ${body.length} bytes, not the page of a path that does not exist`
}
// The support bundle refused: '' when its page answers with no 2xx, else what it answers.
export const supportOpen = page => (page.error ? `${page.path} did not answer (${page.error})` : page.status >= 200 && page.status <= 299 ? `${page.path} answers ${page.status}` : '')

// status --json with the stores off (`doc`: its document), against the list, the label and the queue
// Alloy alone runs with: '' when it is the alone shape, else the first thing off.
export function aloneStatusWrong(doc, { list, label, queue }) {
  if (!doc || typeof doc !== 'object') return 'status --json printed no document'
  const s = doc.services ?? []
  const said = JSON.stringify
  if (doc.stores !== 'off') return `status --json says stores ${said(doc.stores)}, not "off"`
  if (s.length !== 1 || s[0].service !== 'otelcol' || s[0].shown !== 'alloy alone' || s[0].up !== true || s[0].whose !== 'this') return `status --json's services are ${said(s.map(x => ({ service: x.service, shown: x.shown, up: x.up, whose: x.whose })))}, not alloy alone up, this command's`
  if (doc.data?.docker !== false || doc.data?.storesKept !== false) return `status --json's data is ${said(doc.data)}, not the native folder with no store's data kept`
  if (doc.keeps !== null || doc.last !== null) return `status --json's keeps and last are ${said(doc.keeps)} and ${said(doc.last)}, not null`
  if (said(doc.unlisted) !== '[]') return `status --json's unlisted is ${said(doc.unlisted)}, not []`
  const f = doc.forward ?? {}
  if (said(f.share) !== said(list) || said(f.running) !== said(list)) return `status --json's forward shares ${said(f.share)} and runs ${said(f.running)}, not ${said(list)}`
  if (f.label !== label) return `status --json's forward label is ${said(f.label)}, not ${said(label)}`
  if (f.where !== queue) return `status --json's queue is ${said(f.where)}, not ${queue}`
  return ''
}

// Alloy alone as it runs (what the process reader read of it, the data folder, the ports, Alloy's pages
// and status --json): '' when it is as the stores off want it, else the first thing off.
//   programs  [{ pid, program }]: the programs of the stack's cache whose command line names the run's folder
//   pid, alloy, runsAlloy  the collector's pid as the command recorded it, the cache's Alloy as the
//     command hands it to spawn, and whether the reader says that pid runs it
//   command, env  its arguments as one text and its environment ({ name: value }); file  the file it must run
//   conf, entries  what <data>/conf-alloy holds, and the data folder
//   text  the file's text; machine  whether the group machine is shared
//   busy  each store port that listens; doorTaken, door  whether the same test called the door's port taken
//   sockets  loopbackWrong's answer, with `why` when the read proves nothing
//   profiles, none, support  the pages (pageOpen, supportOpen)
//   doc, list, label  status --json and what it must say; queue, toQueue, queueHere  the queue Alloy
//   was handed, the one --to names for the same address, user and list, and whether it is on disk
export function aloneRunWrong(f) {
  const names = f.programs.map(p => `${p.program} (pid ${p.pid})`).join(', ') || 'none'
  if (f.programs.length !== 1 || f.programs[0].pid !== f.pid) return `the programs of the cache that run from the run's folder are ${names}, not one alloy (pid ${f.pid})`
  if (!f.runsAlloy) return `the one program is ${f.programs[0].program}, not ${f.alloy}`
  if (!begins(f.command, `${f.alloy} run ${f.file}`)) return `alloy's command is ${f.command || 'nothing'}, not ${f.alloy} run ${f.file}`
  const flags = ALONE_FLAGS.filter(a => !hasArg(f.command, a))
  if (flags.length) return `alloy was started without ${flags.join(', ')}: ${f.command}`
  if (JSON.stringify(f.conf) !== JSON.stringify([ALONE_FILE])) return `the rendered folder holds ${f.conf.join(', ') || 'nothing'}, not ${ALONE_FILE} alone`
  const stores = f.entries.filter(e => STORE_FOLDERS.includes(e))
  if (stores.length) return `the data folder holds ${stores.join(', ')} with the stores off`
  if (STORE_VARIABLE.test(f.text)) return `${ALONE_FILE} names a store: ${f.text.match(STORE_VARIABLE)[0]}`
  const vars = Object.keys(f.env).filter(k => STORE_VARIABLE.test(k))
  if (vars.length) return `alloy's environment names a store: ${vars.join(', ')}`
  const machine = f.machine ? 'on' : 'off'
  if (f.env.SKYGGN_GRAFANA_MACHINE !== machine) return `alloy's environment says SKYGGN_GRAFANA_MACHINE=${f.env.SKYGGN_GRAFANA_MACHINE ?? '(none)'}, not ${machine}, with machine ${f.machine ? '' : 'not '}shared`
  if (!f.doorTaken) return `free() calls the door's port ${f.door} free while alloy listens on it, so the store ports it calls free prove nothing`
  if (f.busy.length) return `a store's port listens with the stores off: ${f.busy.join(', ')}`
  if (f.sockets.why) return `alloy's sockets could not be read: ${f.sockets.why}`
  if (f.sockets.wrong.length) return `alloy holds a socket that is not on loopback: ${f.sockets.wrong.join(', ')}`
  const open = f.profiles.map(p => pageOpen(p, f.none)).filter(Boolean)
  if (open.length) return `alloy serves a profile: ${open.join('; ')}`
  const support = supportOpen(f.support)
  if (support) return `alloy's support bundle is not refused: ${support}`
  const status = aloneStatusWrong(f.doc, { list: f.list, label: f.label, queue: f.queue })
  if (status) return status
  if (!f.queue || f.queue !== f.toQueue) return `alloy alone queues in ${f.queue || 'no folder'}, not ${f.toQueue}, the queue --to has for this address, user and list`
  if (!f.queueHere) return `the queue ${f.queue} is not on disk`
  return ''
}

// What 'alone stops' says, { status, why }: judged only once the scan of 'alone runs' found Alloy's pid
// (`seen`), since a scan that sees nothing would find nothing left after the stop too; then stop ended 0
// saying it stopped alloy, the scan after it read and found no program (`left`, programsIn's), and none
// of `ports` is still listening (`open`). `took` is the stop's ms.
export function aloneStopsJudged({ seen, stop, left, open, took, ports }) {
  if (!seen) return { status: 'not judged', why: "the scan in alone runs did not find alloy's pid, so one that finds nothing after stop would prove nothing" }
  if (stop.code !== 0) return { status: 'failed', why: `stop failed: ${stop.last}` }
  if (!/^stopped alloy$/m.test(stop.out)) return { status: 'failed', why: `stop did not say it stopped alloy: ${stop.out.trim().split('\n').join(' / ')}` }
  if (left.why) return { status: 'failed', why: `the processes could not be read: ${left.why}` }
  if (left.found.length) return { status: 'failed', why: `still running after stop: ${left.found.map(p => `${p.program} (pid ${p.pid})`).join(', ')}` }
  if (open.length) return { status: 'failed', why: `still listening after stop: ${open.join(', ')}` }
  return { status: 'passed', why: `stop stopped alloy in ${(took / 1000).toFixed(1)} s: no program of the cache runs from the run's folder, and the door's ports and Alloy's own (${ports.join(', ')}) are free` }
}

// The places that hold any of `texts`, by name (`places`: { name: text }).
export const heldIn = (places, texts) => Object.entries(places).filter(([, text]) => texts.some(t => t && String(text).includes(t))).map(([where]) => where)
