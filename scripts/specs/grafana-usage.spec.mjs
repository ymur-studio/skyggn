import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { boardOf } from '../lib/dashboard-files.mjs'
import { ALLOY_PORT, IDENTITY_NAMES, PORTS } from '../lib/grafana.mjs'
import {
  KIND_LINES, LOW_SHARE, NOTE_TAG, USAGE_FILE, agentLines, askUrl, atTime, entriesOf, figureLines, gather, kindRows, localStamp, newestAgents, noteAnswer, noteBody, splitRows, usageArgs, usageDashboard, usageQueries, usageReport,
} from '../lib/grafana-usage.mjs'
import { callerEnv } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const CLI = join(ROOT, 'scripts', 'grafana.mjs')
const USAGE = JSON.parse(readFileSync(join(ROOT, 'grafana', 'dashboards', 'usage.json'), 'utf8'))

// --- canned answers, as the stores give them ---

const vec = (metric, v) => ({ metric, value: [1764460800, String(v)] })
// one Loki stream a record, as Loki gives a record whose metadata differs from the others'
const rec = (ns, labels) => ({ stream: { service_name: 'skyggn', event_name: 'agent', ...labels }, values: [[String(ns), 'skyggn.agent']] })
const EMPTY = { kind: [], whoKind: [], spend: [], split: { m5: [], h1: [], none: [] }, agents: [], cut: false }
// the four kinds as the usage dashboard's Tokens by kind names them, each its own answer
const kinds = (...vs) => ['cache reads', 'cache writes', 'output', 'input'].map((name, i) => ({ name, result: vs[i] === undefined ? [] : [vec({}, vs[i])] }))

const ONE_SESSION = {
  kind: kinds(41.2e6, 3.5e6, 0.6e6, 0.1e6),
  whoKind: [vec({ query_source: 'main', type: 'cacheRead' }, 30e6), vec({ query_source: 'subagent', type: 'cacheRead' }, 11.2e6)],
  // the records' cost by model, effort and who, as the usage dashboard's Model and effort asks it
  spend: [vec({ model: 'claude-opus-5-5', effort: 'high', who: 'main' }, 17.25), vec({ model: 'claude-opus-5-5', effort: 'medium', who: 'subagent' }, 6.5)],
  split: { m5: [vec({ who: 'subagent' }, 1.5e6)], h1: [vec({ who: 'main' }, 1.25e6), vec({ who: 'subagent' }, 0.75e6)], none: [] },
  agents: [
    { agent_id: 'a1', agent_name: 'reader', workflow_name: 'review', state: 'done', tokens: '2000000', cache_read_tokens: '1900000', steps: '40', duration_ms: '1800000', session_id: 'abcd1234-0000-4000-8000-00000000c0de' },
    { agent_id: 'a2', agent_name: 'writer', workflow_name: 'review', state: 'done', tokens: '1000000', cache_read_tokens: '700000', steps: '20', duration_ms: '900000', session_id: 'abcd1234-0000-4000-8000-00000000c0de' },
  ],
  cut: false,
}

const report = (args, answers) => usageReport(args, usageQueries(args), answers)

// --- the words ---

test('usage takes hours back and a session, each optional, and a session alone is taken as one', () => {
  assert.deepEqual(usageArgs([]), { hours: 24, session: '' })
  assert.deepEqual(usageArgs(['6']), { hours: 6, session: '' })
  assert.deepEqual(usageArgs(['0.5', 'abcd1234']), { hours: 0.5, session: 'abcd1234' })
  assert.deepEqual(usageArgs(['abcd1234']), { hours: 24, session: 'abcd1234' })
  assert.throws(() => usageArgs(['0']), /above 0/)
  assert.throws(() => usageArgs(['-3']), /not "-3"/)
  assert.throws(() => usageArgs(['1', '2', '3']), /at most/)
  // a session that could be read as more than a name is refused, and not repeated
  assert.throws(() => usageArgs(['5', 'abcd1234"} or vector(1)']), err => !err.message.includes('vector') && /letters, digits/.test(err.message))
  assert.throws(() => usageArgs(['5', 'abc']), /first eight/)
  // one word that is not a number is a session too short to be one, refused as a session and not
  // repeated; one that is a number is the hours
  assert.throws(() => usageArgs(['7f3a9c2']), err => !err.message.includes('7f3a9c2') && /letters, digits/.test(err.message))
  assert.throws(() => usageArgs(['1e3']), /hours back/)
  // a session, then hours: the hours come first, and the session is not echoed as hours
  assert.throws(() => usageArgs(['abcd1234', '6']), { message: 'usage takes the hours first, then the session: node scripts/grafana.mjs usage [hours] [session]' })
})

// --- the queries ---

// every question the report asks, as text
const questions = q => [...q.kind.map(k => k.query), q.whoKind.query, q.spend.query, ...Object.values(q.split), q.agents]

test('every query reads the range as whole minutes, the sample left out unless a session is given', () => {
  const all = usageQueries({ hours: 24, session: '' })
  assert.equal(all.range, '1440m')
  const texts = questions(all)
  assert.equal(texts.length, 4 + 1 + 1 + 3 + 1)
  for (const t of texts) assert.match(t, /session_id!~"sample-\.\*"/, t)
  // every span asked is the range: nothing else stands in brackets in these texts
  for (const t of texts) assert.deepEqual([...t.matchAll(/\[([^\]]*)\]/g)].map(m => m[1]).filter(x => x !== '1440m'), [], t)
  for (const t of [...all.kind.map(k => k.query), all.whoKind.query]) assert.match(t, /\[1440m\] anchored\)/, t)
  const one = usageQueries({ hours: 0.5, session: 'abcd1234' })
  assert.equal(one.range, '30m')
  for (const t of questions(one)) {
    assert.ok(t.includes('session_id=~"abcd1234.*"'), t)
    assert.ok(!t.includes('sample-'), t)
  }
  assert.equal(usageQueries({ hours: 0.001, session: '' }).range, '1m')
})

test('the report asks tokens by kind and by who and kind of the token counter, spend of the api_request records, and ended agents', () => {
  const q = usageQueries({ hours: 24, session: '' })
  assert.deepEqual(q.kind.map(k => [k.name, k.store]), [['cache reads', 'prometheus'], ['cache writes', 'prometheus'], ['output', 'prometheus'], ['input', 'prometheus']])
  for (const k of q.kind) assert.match(k.query, /^sum\(increase\(claude_code_token_usage_tokens_total\{/)
  assert.match(q.whoKind.query, /^sum by \(query_source, type\) \(increase\(claude_code_token_usage_tokens_total\{/)
  // spend: each request's own cost_usd, summed by who, model and effort; asked of Loki
  assert.equal(q.spend.store, 'loki')
  assert.deepEqual(q.spend.keys, ['who', 'model', 'effort'])
  assert.match(q.spend.query, /^sum by \(model, effort, who\) \(sum_over_time\(\{service_name=~"claude-code\.\*", service_instance_id=~"\.\*"\} \| event_name="api_request" \|/)
  assert.match(q.spend.query, /\| keep model, effort, who, cost_usd \| unwrap cost_usd \| __error__="" \[1440m\]\)\)$/)
  assert.equal(q.spend.title, 'spend by who, model and effort, USD at API prices, from the api_request records')
  // no question reads the cost counter, however its name is cased
  for (const t of questions(q)) assert.ok(!/cost_usage/i.test(t), t)
  assert.equal(q.agents, '{service_name="skyggn", event_name="agent"} | session_id!~"sample-.*" | state!="running"')
})

test('the written tokens are split five minutes against one hour by who, and a request saying neither counts as no split, never 0', () => {
  const q = usageQueries({ hours: 24, session: '' })
  assert.match(q.split.m5, /\| cache_creation_5m_tokens!="" \| cache_creation_5m_tokens!="0" \|.*\| keep who, cache_creation_5m_tokens \| unwrap cache_creation_5m_tokens \| __error__="" \[1440m\]/)
  assert.match(q.split.h1, /\| cache_creation_1h_tokens!="" \| cache_creation_1h_tokens!="0" \|.*\| unwrap cache_creation_1h_tokens \|/)
  assert.match(q.split.none, /\| cache_creation_5m_tokens="" \| cache_creation_1h_tokens="" \|.*\| unwrap cache_creation_tokens \|/)
  for (const t of Object.values(q.split)) {
    assert.ok(t.startsWith('sum by (who) (sum_over_time({service_name=~"claude-code.*", service_instance_id=~".*"} | event_name="api_request" | session_id=~".*" | session_id!~"sample-.*" |'), t)
    assert.match(t, /\| label_format who=`/)
  }
})

// The dashboard's own fill, written here and not taken from the library: each of the five names
// the usage dashboard's three panels hold, as the report fills them.
const fillAs = (expr, range, session) => expr
  .replaceAll('$__interval', range)
  .replaceAll('$__range', range)
  .replaceAll('$machine', '.*')
  .replaceAll('$session', session ? `${session}.*` : '.*')
  .replaceAll('$sample', session ? '^$' : 'sample-.*')
// The file's own parts, read here by v2's keys and not through the library's reader: a panel's
// element by its key, `panel-<id>`; one of its queries by its ref, as the file holds it
// ({ kind: 'PanelQuery', spec: { query: { group, datasource, spec: { expr, ... } }, refId } }).
const panelOf = (dash, id) => dash.spec.elements[`panel-${id}`].spec
const targetOf = (dash, id, ref) => panelOf(dash, id).data.spec.queries.find(q => q.spec.refId === ref)
const exprOf = (dash, id, ref) => targetOf(dash, id, ref).spec.query.spec.expr
const copyOf = dash => JSON.parse(JSON.stringify(dash))
// A copy of the dashboard without a panel: its element and its place in the layout both gone.
const withoutPanel = (dash, id) => {
  delete dash.spec.elements[`panel-${id}`]
  dash.spec.layout.spec.items = dash.spec.layout.spec.items.filter(i => i.spec.element.name !== `panel-${id}`)
  return dash
}

test('every question the usage dashboard also asks is its own target, filled as the report fills it: Tokens by kind, Model and effort, Written', () => {
  for (const [hours, session, range] of [[24, '', '1440m'], [0.5, 'abcd1234', '30m']]) {
    const q = usageQueries({ hours, session })
    assert.equal(panelOf(USAGE, 3).title, 'Tokens by kind')
    assert.deepEqual(q.kind.map(k => [k.name, k.query]), ['A', 'B', 'C', 'D'].map(ref => [targetOf(USAGE, 3, ref).spec.query.spec.legendFormat, fillAs(exprOf(USAGE, 3, ref), range, session)]))
    assert.equal(panelOf(USAGE, 21).title, 'Model and effort')
    assert.equal(q.spend.query, fillAs(exprOf(USAGE, 21, 'A'), range, session))
    assert.equal(panelOf(USAGE, 9).title, 'Written: 5 min, 1 h')
    assert.deepEqual([q.split.m5, q.split.h1, q.split.none], ['A', 'B', 'C'].map(ref => fillAs(exprOf(USAGE, 9, ref), range, session)))
  }
  // the library reads the dashboard's file, the one this spec reads
  assert.deepEqual(usageDashboard(), boardOf(USAGE, 'usage.json'))
  assert.equal(USAGE_FILE, join(ROOT, 'grafana', 'dashboards', 'usage.json'))
  // the names the report prints the kinds under are the panel's legends
  assert.deepEqual(usageQueries({ hours: 1, session: '' }).kind.map(k => k.name), ['cache reads', 'cache writes', 'output', 'input'])
})

test('a changed panel text changes the question with it: the text lives only in usage.json', () => {
  const dash = copyOf(USAGE)
  const t9 = targetOf(dash, 9, 'A').spec.query.spec
  t9.expr = t9.expr.replace(' | cache_creation_5m_tokens!="0"', ' | cache_creation_5m_tokens!="0" | model!="planted"')
  const t21 = targetOf(dash, 21, 'A').spec.query.spec
  t21.expr = t21.expr.replace('| event_name="api_request"', '| event_name="api_request" | effort!="planted"')
  const t3 = targetOf(dash, 3, 'C').spec.query.spec
  t3.legendFormat = 'written out'
  const q = usageQueries({ hours: 2, session: '' }, dash)
  assert.ok(q.split.m5.includes('| model!="planted"'), q.split.m5)
  assert.ok(q.spend.query.includes('| effort!="planted"'), q.spend.query)
  assert.equal(q.kind[2].name, 'written out')
  // the other questions stay as the file has them
  assert.equal(q.split.h1, fillAs(exprOf(USAGE, 9, 'B'), '120m', ''))
})

// The report's spend read back as the usage dashboard's Cost at API prices: its grouping, the who
// template and the kept names dropped, nothing else.
const asCost = text => text
  .replace(/^sum by \(model, effort, who\) \(/, 'sum(')
  .replace(/ \| label_format who=`[^`]*`/, '')
  .replace('| keep model, effort, who, cost_usd |', '| keep cost_usd |')

test('the spend lines add up to Cost at API prices: the same records, the same filters, over the same range', () => {
  for (const session of ['', 'abcd1234']) {
    assert.equal(asCost(usageQueries({ hours: 3, session }).spend.query), fillAs(exprOf(USAGE, 6, 'A'), '180m', session))
  }
  assert.equal(panelOf(USAGE, 6).title, 'Cost at API prices')
  // planted: a filter more on Model and effort, or one less, and the two no longer read alike
  const more = asCost(usageQueries({ hours: 3, session: '' }, strayed(21, 'A', e => e.replace('| event_name="api_request"', '| event_name="api_request" | model!=""'))).spend.query)
  assert.notEqual(more, fillAs(exprOf(USAGE, 6, 'A'), '180m', ''))
  const less = asCost(usageQueries({ hours: 3, session: '' }, strayed(21, 'A', e => e.replace(' | session_id!~"$sample"', ''))).spend.query)
  assert.notEqual(less, fillAs(exprOf(USAGE, 6, 'A'), '180m', ''))
})

// One line that holds the words.
const oneLine = words => err => !err.message.includes('\n') && err.message.includes(words)

test('a panel or ref of usage.json missing, or a file that cannot be read, stops the report in one line', () => {
  const without = (id, ref) => {
    const dash = copyOf(USAGE)
    if (ref) panelOf(dash, id).data.spec.queries = panelOf(dash, id).data.spec.queries.filter(q => q.spec.refId !== ref)
    else withoutPanel(dash, id)
    return dash
  }
  const args = { hours: 1, session: '' }
  assert.throws(() => usageQueries(args, without(21)), oneLine('the usage dashboard has no panel 21'))
  assert.throws(() => usageQueries(args, without(3)), oneLine('the usage dashboard has no panel 3'))
  assert.throws(() => usageQueries(args, without(9, 'B')), oneLine('usage.json panel 9 (Written: 5 min, 1 h) B is missing'))
  assert.throws(() => usageQueries(args, without(3, 'D')), oneLine('usage.json panel 3 (Tokens by kind) D is missing'))
  const blank = copyOf(USAGE)
  targetOf(blank, 21, 'A').spec.query.spec.expr = ' '
  assert.throws(() => usageQueries(args, blank), oneLine('usage.json panel 21 (Model and effort) A is missing'))
  // a panel whose element is gone but whose place is left, and a dashboard with no layout: the
  // reader's own line, never a panel taken as missing in silence
  const placed = copyOf(USAGE)
  delete placed.spec.elements['panel-21']
  assert.throws(() => usageQueries(args, placed), oneLine("the usage dashboard's panels could not be read: skyggn-usage: layout item"))
  assert.throws(() => usageQueries(args, {}), oneLine("the usage dashboard's panels could not be read"))
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-usage-spec-'))
  try {
    assert.throws(() => usageDashboard(join(dir, 'none.json')), oneLine('the usage dashboard could not be read at'))
    writeFileSync(join(dir, 'bad.json'), '{"panels": [')
    assert.throws(() => usageDashboard(join(dir, 'bad.json')), oneLine('the usage dashboard could not be read at'))
    // a dashboard in another form than the v2 resource
    writeFileSync(join(dir, 'classic.json'), '{"uid": "skyggn-usage", "panels": []}')
    assert.throws(() => usageDashboard(join(dir, 'classic.json')), oneLine('not dashboard.grafana.app/v2 Dashboard'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// A copy of the dashboard with one query's field changed: `edit(value)` gives the new value. The
// field is of the query's spec (expr, queryType, instant, legendFormat), or the query's own group or
// datasource.
const strayed = (id, ref, edit, field = 'expr') => {
  const dash = copyOf(USAGE)
  const q = targetOf(dash, id, ref).spec.query
  const t = ['group', 'datasource'].includes(field) ? q : q.spec
  t[field] = edit(t[field])
  return dash
}
const asks = dash => () => usageQueries({ hours: 2, session: '' }, dash)

test('each heading\'s span: a panel asking over anything but the report\'s range is refused, however the span is written', () => {
  // planted: a fixed hour, the same hour in minutes, with spaces, a subquery, on each panel read
  for (const [id, ref, from, to] of [
    [3, 'A', '[$__interval]', '[1h]'], [3, 'B', '[$__interval]', '[60m]'], [3, 'C', '[$__interval]', '[ 1h ]'], [3, 'D', '[$__interval]', '[$__interval:1m]'],
    [21, 'A', '[$__range]', '[1d]'], [9, 'A', '[$__interval]', '[5m]'], [9, 'C', '[$__interval]', '[120m:5m]'],
  ]) {
    assert.throws(asks(strayed(id, ref, e => e.replace(from, to))), oneLine(`panel ${id} (${panelOf(USAGE, id).title}) ${ref} asks over [`), `${id} ${ref} ${to}`)
  }
  // valid: the range and the interval read alike, the braced form, and a regex's class in brackets
  assert.doesNotThrow(asks(strayed(3, 'A', e => e.replace('[$__interval]', '[$__range]'))))
  assert.doesNotThrow(asks(strayed(9, 'A', e => e.replace('[$__interval]', '[${__interval}]'))))
  assert.doesNotThrow(asks(strayed(21, 'A', e => e.replace('| event_name="api_request"', '| event_name="api_request" | model=~"[a-z0-9-]+"'))))
  assert.doesNotThrow(asks(strayed(9, 'B', e => e.replace('| event_name="api_request"', '| event_name="api_request" | model!~"[0-9]h"'))))
})

test('each heading\'s kind and unit: tokens from the token counter, dollars and written tokens from the records\' own field, refused otherwise', () => {
  // tokens by kind: the token counter, never the cost counter
  assert.throws(asks(strayed(3, 'A', e => e.replace('claude_code_token_usage_tokens_total{', 'claude_code_cost_usage_USD_total{'))), oneLine('panel 3 (Tokens by kind) A does not read the token counter'))
  // the cost counter beside the token counter, by its name, by __name__, and by a pattern of it
  for (const other of ['claude_code_cost_usage_USD_total{type="x"}', '{__name__="claude_code_cost_usage_USD_total", type="x"}', '{__name__=~"claude_code_cost.*"}']) {
    assert.throws(asks(strayed(3, 'B', e => `${e} + sum(increase(${other}[$__interval]))`)), oneLine('panel 3 (Tokens by kind) B reads the cost counter'), other)
  }
  // valid: the token counter named by __name__
  assert.doesNotThrow(asks(strayed(3, 'A', e => e.replace('claude_code_token_usage_tokens_total{', '{__name__="claude_code_token_usage_tokens_total", '))))
  // spend: cost_usd, the one field unwrapped; a near name or a second field refused
  assert.throws(asks(strayed(21, 'A', e => e.replaceAll('cost_usd', 'cache_read_tokens'))), oneLine('panel 21 (Model and effort) A does not read unwrap cost_usd'))
  assert.throws(asks(strayed(21, 'A', e => e.replace('unwrap cost_usd', 'unwrap cost_usd_total'))), oneLine('does not read unwrap cost_usd'))
  assert.throws(asks(strayed(21, 'A', e => e.replace('| unwrap cost_usd |', '| unwrap cost_usd | unwrap cache_read_tokens |'))), oneLine('panel 21 (Model and effort) A unwraps more than one field'))
  // written: each column its own field, so two refs swapped are refused
  const swapped = copyOf(USAGE)
  const [a, b] = ['A', 'B'].map(r => targetOf(swapped, 9, r).spec)
  ;[a.refId, b.refId] = ['B', 'A']
  assert.throws(asks(swapped), oneLine('panel 9 (Written: 5 min, 1 h) A does not read unwrap cache_creation_5m_tokens'))
  // the store, a query's group: spend asked of Prometheus refused, tokens asked of Loki refused, a
  // query of no group refused; the data source the query names is not its store
  assert.throws(asks(strayed(21, 'A', () => 'prometheus', 'group')), oneLine('panel 21 (Model and effort) A is asked of prometheus, not loki'))
  assert.throws(asks(strayed(3, 'A', () => 'loki', 'group')), oneLine('panel 3 (Tokens by kind) A is asked of loki, not prometheus'))
  assert.throws(asks(strayed(9, 'B', () => undefined, 'group')), oneLine('panel 9 (Written: 5 min, 1 h) B is asked of no store, not loki'))
  assert.doesNotThrow(asks(strayed(21, 'A', () => ({ name: '${metrics}' }), 'datasource')))
  assert.doesNotThrow(asks(strayed(21, 'A', () => undefined, 'datasource')))
  // valid: the same field with other spaces
  assert.doesNotThrow(asks(strayed(21, 'A', e => e.replace('| unwrap cost_usd |', '|unwrap   cost_usd|'))))
})

test('each heading\'s grouping: spend by who, model and effort, written by who, refused when the panel sums by anything else', () => {
  for (const to of ['sum by (model, who) (', 'sum by(model,who)(', 'sum without (session_id) (', 'sum by (model, effort, who, session_id) (']) {
    assert.throws(asks(strayed(21, 'A', e => e.replace('sum by (model, effort, who) (', to))), oneLine('panel 21 (Model and effort) A sums by ('), to)
  }
  assert.throws(asks(strayed(9, 'C', e => e.replace('sum by (who) (', 'sum by (who, model) ('))), oneLine('panel 9 (Written: 5 min, 1 h) C sums by (who, model), not by who'))
  assert.throws(asks(strayed(9, 'B', e => e.replace('sum by (who) (', 'sum('))), oneLine('panel 9 (Written: 5 min, 1 h) B sums by (nothing), not by who'))
  // valid: the same three in another order, without spaces, and the whole in a sort
  assert.doesNotThrow(asks(strayed(21, 'A', e => e.replace('sum by (model, effort, who) (', 'sum by (who, effort, model) ('))))
  assert.doesNotThrow(asks(strayed(21, 'A', e => e.replace('sum by (model, effort, who) (', 'sum by(effort,model,who)('))))
  assert.doesNotThrow(asks(strayed(21, 'A', e => `sort_desc(${e})`)))
})

test("each heading's span and sum: an instant panel over the range, nothing moving it, the field added up and nothing more", () => {
  // planted, each alone: Model and effort over one interval, moved by an offset or an @, asked as a range
  // query or as neither, its cost taken as a maximum; tokens by kind as a rate, an increase not
  // anchored, made instant, or worked on after the sum; each spelled another way too
  for (const [id, ref, field, edit, words] of [
    [21, 'A', 'expr', e => e.replace('[$__range]', '[$__interval]'), 'A asks over [$__interval], not over the range it says'],
    [21, 'A', 'expr', e => e.replace('[$__range]', '[${__interval}]'), 'A asks over [$__interval], not over the range it says'],
    [21, 'A', 'expr', e => e.replace('[$__range]', '[$__rate_interval]'), 'A asks $__rate_interval, which the usage command does not fill'],
    [21, 'A', 'expr', e => e.replace('[$__range]', '[$__range] offset 1h'), 'A moves its span with offset, off the report\'s range'],
    [21, 'A', 'expr', e => e.replace('[$__range]', '[$__range] OFFSET -30m'), 'A moves its span with OFFSET, off the report\'s range'],
    [3, 'A', 'expr', e => e.replace('[$__interval] anchored', '[$__interval] anchored @ end()'), 'A moves its span with @ end, off the report\'s range'],
    [21, 'A', 'queryType', () => 'range', 'A is asked as a range query, not as the instant query the report reads it as'],
    [21, 'A', 'queryType', () => undefined, 'A is asked as a range query, not as the instant query the report reads it as'],
    [3, 'B', 'instant', () => true, 'B is asked as both or neither of an instant and a range query, not as the range query the report reads it as'],
    [21, 'A', 'expr', e => e.replace('sum_over_time(', 'max_over_time('), 'A reads its span with max_over_time, not sum_over_time'],
    [9, 'A', 'expr', e => e.replace('sum_over_time(', 'avg_over_time ('), 'A reads its span with avg_over_time, not sum_over_time'],
    [3, 'A', 'expr', e => e.replace('increase(', 'rate('), 'A reads its span with rate, not increase'],
    [3, 'C', 'expr', e => e.replace('increase(', 'irate ('), 'C reads its span with irate, not increase'],
    [3, 'D', 'expr', e => e.replace('] anchored)', '])'), 'D reads the counter with increase but not anchored'],
    [21, 'A', 'expr', e => `${e} * 60`, 'A does more than sum its figures'],
    [3, 'A', 'expr', e => `${e} / 2`, 'A does more than sum its figures'],
    [9, 'C', 'expr', e => `${e} or vector(0)`, 'C does more than sum its figures'],
  ]) {
    const flip = field === 'instant' ? d => { targetOf(d, id, ref).spec.query.spec.instant = true; return d } : null
    const dash = flip ? flip(copyOf(USAGE)) : strayed(id, ref, edit, field)
    assert.throws(asks(dash), oneLine(`panel ${id} (${panelOf(USAGE, id).title}) ${words}`), `${id} ${ref} ${words}`)
  }
  // valid: the panels as they are; a range panel over the range (the report fills both alike); the
  // braced range; an offset or a function's name in a filter's value or a template; the whole in a sort
  assert.doesNotThrow(asks(USAGE))
  assert.doesNotThrow(asks(strayed(9, 'A', e => e.replace('[$__interval]', '[$__range]'))))
  assert.doesNotThrow(asks(strayed(21, 'A', e => e.replace('[$__range]', '[${__range}]'))))
  assert.doesNotThrow(asks(strayed(21, 'A', e => e.replace('| event_name="api_request"', '| event_name="api_request" | model!="offset rate(x)"'))))
  assert.doesNotThrow(asks(strayed(9, 'B', e => e.replace('{{else}}other{{end}}', '{{else}}other @ 5 offset{{end}}'))))
  assert.doesNotThrow(asks(strayed(3, 'A', e => `sort_desc(${e})`)))
})

test("inside each heading's one sum: its range function over its records and nothing more, the records read only through the steps the report takes", () => {
  // planted, each alone: a factor, a topk, a comparison or a function around the range function
  // inside the sum, on the records and on the counter
  for (const [id, ref, edit, words] of [
    [21, 'A', e => e.replace('[$__range]))', '[$__range]) * 2)'), 'A works on sum_over_time inside its sum (… * 2), not on its records alone'],
    [21, 'A', e => e.replace('(sum_over_time(', '(topk(3, sum_over_time(').replace('[$__range]))', '[$__range])))'), 'A works on sum_over_time inside its sum (topk(3, …)), not on its records alone'],
    [21, 'A', e => e.replace('[$__range]))', '[$__range]) > 1)'), 'A works on sum_over_time inside its sum (… > 1), not on its records alone'],
    [9, 'B', e => e.replace('(sum_over_time(', '(2*sum_over_time('), 'B works on sum_over_time inside its sum (2* …), not on its records alone'],
    [3, 'C', e => e.replace('anchored))', 'anchored) * 2)'), 'C works on increase inside its sum (… * 2), not on its records alone'],
    [3, 'A', e => e.replace('anchored))', 'anchored) >= 0)'), 'A works on increase inside its sum (… >= 0), not on its records alone'],
    [3, 'B', e => e.replace('(increase(', '(abs(increase(').replace('anchored))', 'anchored)))'), 'B works on increase inside its sum (abs(…)), not on its records alone'],
  ]) {
    assert.throws(asks(strayed(id, ref, edit)), oneLine(`panel ${id} (${panelOf(USAGE, id).title}) ${words}`), words)
  }
  // planted, each alone: a step before the unwrap that the report does not take, spelled several
  // ways: a number compared, a line filter after a | or straight after the selector, a parser, a
  // label made other than who
  for (const [id, ref, edit, step] of [
    [21, 'A', e => e.replace('| unwrap cost_usd', '| cost_usd > 0.5 | unwrap cost_usd'), '| cost_usd > 0.5'],
    [21, 'A', e => e.replace('| unwrap cost_usd', '| cost_usd>=0.5 | unwrap cost_usd'), '| cost_usd>=0.5'],
    [9, 'A', e => e.replace('} | event_name', '} |= "opus" | event_name'), '|= "opus"'],
    [9, 'B', e => e.replace('} | event_name', '} != "opus" | event_name'), '!= "opus"'],
    [9, 'C', e => e.replace('| keep who', '| json | keep who'), '| json'],
    [21, 'A', e => e.replace('| keep model', '| label_format model=`x` | keep model'), '| label_format model=`x`'],
  ]) {
    assert.throws(asks(strayed(id, ref, edit)), oneLine(`panel ${id} (${panelOf(USAGE, id).title}) ${ref} reads its records through ${step}, which the report does not take`), step)
  }
  // planted: the counter's range more than its one selector
  assert.throws(asks(strayed(3, 'D', e => e.replace('}[$__interval]', '} or vector(0)[$__interval]'))), oneLine('panel 3 (Tokens by kind) D asks increase of claude_code_token_usage_tokens_total{…} or vector(0)[120m] anchored, not of one selector over its span'))
  // valid: the panels as they are; a label held to a quoted value that holds a sign, a | or a
  // function's name; the counter by __name__; other spaces; the whole in a sort
  assert.doesNotThrow(asks(USAGE))
  assert.doesNotThrow(asks(strayed(21, 'A', e => e.replace('| event_name="api_request"', '| event_name="api_request" | model!="a > 1 | json * 2"'))))
  assert.doesNotThrow(asks(strayed(9, 'C', e => e.replace('| event_name="api_request"', '|event_name = "api_request"'))))
  assert.doesNotThrow(asks(strayed(3, 'B', e => e.replace('claude_code_token_usage_tokens_total{', '{__name__="claude_code_token_usage_tokens_total", '))))
  assert.doesNotThrow(asks(strayed(3, 'C', e => e.replace('(increase(', '( increase (').replace('anchored))', 'anchored ) )'))))
  assert.doesNotThrow(asks(strayed(21, 'A', e => `sort_desc(${e})`)))
})

test('a variable the report does not fill stops it, named, however it is written; a capture reference is not one', () => {
  for (const [to, named] of [['$run', '$run'], ['${run}', '$run'], ['${run:raw}', '${run:raw}'], ['$__range_s', '$__range_s'], ['$__rate_interval', '$__rate_interval']]) {
    assert.throws(asks(strayed(9, 'A', e => e.replace('| event_name="api_request"', `| event_name="api_request" | workflow_run_id=~"${to}"`))), oneLine(`panel 9 (Written: 5 min, 1 h) A asks ${named}, which`), to)
  }
  // valid: a capture reference in a label's value, in a step the report takes
  assert.doesNotThrow(asks(strayed(21, 'A', e => e.replace('| event_name="api_request"', '| event_name="api_request" | model!="$1"'))))
  assert.doesNotThrow(asks(strayed(9, 'A', e => e.replace('| event_name="api_request"', '| event_name="api_request" | model!~"(a)$1"'))))
})

// Who a request is (main, subagent, other) is the usage dashboard's own template, asked above as
// part of its targets: the dashboards spec holds that one template.

test('no query names an identity key', () => {
  const q = usageQueries({ hours: 24, session: 'abcd1234' })
  const texts = questions(q).join('\n')
  for (const name of IDENTITY_NAMES) assert.ok(!new RegExp(`\\b${name}\\b`).test(texts), name)
})

test('each question goes to the port the command was given, read-only', () => {
  const ports = { prometheus: 39190, loki: 33200 }
  const prom = new URL(askUrl(ports, { store: 'prometheus', query: 'up' }, 1764460800000))
  assert.equal(prom.origin, 'http://127.0.0.1:39190')
  assert.equal(prom.pathname, '/api/v1/query')
  assert.equal(prom.searchParams.get('time'), '1764460800')
  const loki = new URL(askUrl(ports, { store: 'loki', query: 'x' }, 1764460800000))
  assert.equal(loki.origin, 'http://127.0.0.1:33200')
  assert.equal(loki.pathname, '/loki/api/v1/query')
  assert.equal(loki.searchParams.get('time'), '1764460800000000000')
  const range = new URL(askUrl(ports, { store: 'lokiRange', query: 'x', start: 1n, end: 9n, limit: 7 }, 0))
  assert.equal(range.pathname, '/loki/api/v1/query_range')
  assert.deepEqual(['start', 'end', 'limit', 'direction'].map(k => range.searchParams.get(k)), ['1', '9', '7', 'backward'])
})

// --- the answers ---

test('an empty store: every part says there is nothing, and no figure reads 0', () => {
  const lines = report({ hours: 24, session: '' }, EMPTY)
  assert.equal(lines[0], "range: the last 24 h; session: all; dollars are Claude Code's estimate at API prices")
  assert.equal(lines.filter(l => l === '  none in the range').length, 3)
  assert.ok(lines.includes('  none written in the range'))
  assert.ok(lines.includes('--- agents that ended in the range: 0'))
  assert.ok(!lines.some(l => /\b0\.0\b/.test(l)), lines.join('\n'))
})

test('one session: its figures by kind, who and model, its writes by how long they are kept, and its workflow and agents', () => {
  const lines = report({ hours: 6, session: 'abcd1234' }, ONE_SESSION)
  const text = lines.join('\n')
  assert.equal(lines[0], "range: the last 6 h; session: abcd1234; dollars are Claude Code's estimate at API prices")
  assert.match(text, /--- tokens by kind, millions\n {2}cache reads +41\.2M +90\.7%\n {2}cache writes +3\.5M +7\.7%\n {2}output +0\.6M +1\.3%\n {2}input +0\.1M +0\.2%\n {2}total +45\.4M/)
  assert.match(text, / {2}main \/ cacheRead +30\.0M/)
  assert.match(text, /--- spend by who, model and effort, USD at API prices, from the api_request records\n {2}main \/ claude-opus-5-5 \/ high +17\.3\$ +72\.6%\n {2}subagent \/ claude-opus-5-5 \/ medium +6\.5\$ +27\.4%\n {2}total +23\.8\$/)
  // main writes for an hour only, so its five-minute column has no answer: -, not 0
  assert.match(text, / {2}main +- +1\.3 +-\n {2}subagent +1\.5 +0\.8 +-/)
  assert.ok(!text.includes('no request here says'))
  assert.match(text, /--- agents that ended in the range: 2/)
  // each agent's tokens are its running total at its newest record, so its whole run, and the titles say so
  assert.match(text, /--- by workflow: agents, tokens M \(each agent's whole run\),/)
  assert.match(text, /--- by agent: tokens M \(its whole run\),/)
  assert.match(text, / {2}review +2 +3\.0 +86\.7%\* +60 +0\.8/)
  assert.match(text, / {2}2\.0 +95\.0%  +40 +50 +0\.5 {2}review \/ reader \[done\]/)
  assert.match(text, / {2}1\.0 +70\.0%\* +20 +50 +0\.3 {2}review \/ writer \[done\]/)
})

test('a store without the two cache fields: every write under no split, said once, and no 0 for how long', () => {
  const answers = { ...EMPTY, split: { m5: [], h1: [], none: [vec({ who: 'main' }, 19e6), vec({ who: 'subagent' }, 26.6e6), vec({ who: 'other' }, 0.4e6)] } }
  const lines = report({ hours: 24, session: '' }, answers)
  const at = lines.indexOf('--- written to the cache by who, millions: kept 5 min, kept 1 h, no split')
  assert.deepEqual(lines.slice(at + 1, at + 5).map(l => l.trim().split(/ +/)), [['main', '-', '-', '19.0'], ['subagent', '-', '-', '26.6'], ['other', '-', '-', '0.4'], ['no', 'request', 'here', 'says', 'how', 'long', 'its', 'write', 'is', 'kept', '(a', 'build', 'that', 'does', 'not', 'send', 'it):', 'all', 'under', 'no', 'split']])
  // a who the template never gives still has its row, after the three it gives
  assert.deepEqual(splitRows({ none: [vec({ who: 'zz' }, 1), vec({ who: 'main' }, 2)] }).map(r => r.who), ['main', 'zz'])
})

test(`an agent reading under ${LOW_SHARE * 100}% of its tokens from the cache is marked, one at or over it is not`, () => {
  const agents = [
    { agent_id: 'x', agent_name: 'low', workflow_name: 'w', state: 'failed', tokens: '1000', cache_read_tokens: '899', steps: '4', duration_ms: '0' },
    { agent_id: 'y', agent_name: 'even', workflow_name: '', state: 'done', tokens: '1000', cache_read_tokens: '900', steps: '0', duration_ms: '0' },
  ]
  const lines = report({ hours: 1, session: '' }, { ...EMPTY, agents })
  const low = lines.find(l => l.includes('w / low'))
  const even = lines.find(l => l.includes(' / even'))
  assert.match(low, /89\.9%\*/)
  assert.match(even, /90\.0% /)
  assert.ok(!even.includes('*'))
  // no steps: no tokens a step
  assert.match(even, / {2}0 +- /)
  assert.ok(lines.includes('  * read under 90% of its tokens from the cache'))
  assert.ok(lines.some(l => l.startsWith('  (no workflow)')))
  const none = report({ hours: 1, session: '' }, { ...EMPTY, agents: [agents[1]] })
  assert.ok(!none.some(l => l.includes('* read under')))
})

test('a little is never printed as nothing, and a row under 0.1% of the whole is left out', () => {
  assert.deepEqual(figureLines(KIND_LINES, kindRows(kinds(undefined, undefined, undefined, 20000))), ['--- tokens by kind, millions', `  ${'input'.padEnd(42)}       <0.1M 100.0%`, `  ${'total'.padEnd(42)}       <0.1M`])
  const lines = figureLines(KIND_LINES, kindRows(kinds(2000e6, undefined, undefined, 1e6)))
  assert.ok(!lines.some(l => l.includes('input')))
})

test('the whole is every row, the ones under 0.1% left out of the lines included', () => {
  const lines = figureLines(KIND_LINES, kindRows(kinds(2000e6, undefined, undefined, 1e6)))
  assert.equal(lines.at(-1), `  ${'total'.padEnd(42)}     2001.0M`)
  assert.equal(lines[1], `  ${'cache reads'.padEnd(42)}     2000.0M 100.0%`)
  // a kind answered in more than one series is one row, their sum; one with no number, none
  assert.deepEqual(kindRows([{ name: 'output', result: [vec({}, 2), vec({}, 3)] }, { name: 'input', result: [vec({}, 'NaN')] }]), [{ metric: { kind: 'output' }, value: [0, '5'] }])
})

test("each workflow's cache-read share is of its own agents' tokens, not of every agent's", () => {
  const agents = [
    { agent_id: 'b1', agent_name: 'one', workflow_name: 'big', state: 'done', tokens: '6000000', cache_read_tokens: '5800000', steps: '30', duration_ms: '0' },
    { agent_id: 'b2', agent_name: 'two', workflow_name: 'big', state: 'done', tokens: '3000000', cache_read_tokens: '2750000', steps: '30', duration_ms: '0' },
    { agent_id: 's1', agent_name: 'three', workflow_name: 'small', state: 'done', tokens: '1000000', cache_read_tokens: '600000', steps: '10', duration_ms: '0' },
  ]
  const lines = agentLines(agents)
  // big: 8.55M of 9M; small: 0.6M of 1M (over every agent's 10M they would read 85.5% and 6.0%)
  assert.match(lines.find(l => l.startsWith('  big ')), /^ {2}big +2 +9\.0 +95\.0% +60 /)
  assert.match(lines.find(l => l.startsWith('  small ')), /^ {2}small +1 +1\.0 +60\.0%\* +10 /)
})

test('tokens a step under a thousand reads <1, never 0', () => {
  const lines = agentLines([{ agent_id: 'q', agent_name: 'short', workflow_name: 'w', state: 'done', tokens: '400', cache_read_tokens: '400', steps: '1', duration_ms: '0' }])
  assert.match(lines.find(l => l.includes('w / short')), / {2}1 +<1 /)
})

test('an agent with no tokens shows no share and is not marked', () => {
  const lines = report({ hours: 1, session: '' }, { ...EMPTY, agents: [{ agent_id: 'z', agent_name: 'idle', state: 'stopped', tokens: '0', steps: '0', duration_ms: '0' }] })
  const row = lines.find(l => l.includes(' / idle'))
  assert.match(row, / +- {3}/)
  assert.ok(!lines.some(l => l.includes('*')))
})

test('no identity field and no session id is printed but the one given', () => {
  const planted = { user_email: 'someone@example.com', user_account_uuid: 'acc-5d1e', organization_id: 'org-7c3a', session_id: 'ffff0000-1111-4222-8333-444455556666' }
  const answers = {
    kind: [{ name: 'input', result: [vec({ type: 'input', ...planted }, 5)] }],
    whoKind: [vec({ query_source: 'main', type: 'input', ...planted }, 5)],
    spend: [vec({ who: 'main', model: 'm', effort: 'high', ...planted }, 1)],
    split: { m5: [vec({ who: 'main', ...planted }, 7)], h1: [], none: [] },
    agents: [{ agent_id: 'p', agent_name: 'a', workflow_name: 'w', state: 'done', tokens: '9', cache_read_tokens: '9', steps: '1', duration_ms: '1', ...planted }],
    cut: false,
  }
  const text = report({ hours: 1, session: 'abcd1234' }, answers).join('\n')
  for (const v of Object.values(planted)) assert.ok(!text.includes(v), v)
  assert.ok(text.includes('session: abcd1234'))
})

test('the newest record of each agent is the one kept, whatever order Loki gives its streams in', () => {
  const result = [
    rec(100, { agent_id: 'a', state: 'done', tokens: '50' }),
    rec(300, { agent_id: 'a', state: 'done', tokens: '70' }),
    rec(200, { agent_id: 'a', state: 'stopped', tokens: '60' }),
    rec(150, { agent_id: 'b', state: 'failed', tokens: '5' }),
    rec(400, { state: 'done', tokens: '1' }),
  ]
  const kept = newestAgents(entriesOf(result))
  assert.deepEqual(kept.map(m => [m.agent_id, m.tokens]), [['a', '70'], ['b', '5']])
})

test('skyggn\'s records are read a page at a time, newest first, each counted once, and the report says when the oldest were left', async () => {
  const all = Array.from({ length: 7 }, (_, i) => rec(1000 + i * 10, { agent_id: `g${i}`, state: 'done', tokens: String(i + 1) }))
  const asked = []
  const ask = async q => {
    if (q.store !== 'lokiRange') return []
    asked.push(q)
    // Loki's way: the newest `limit` entries at or before the end
    return all.filter(s => BigInt(s.values[0][0]) < q.end).sort((a, b) => Number(b.values[0][0]) - Number(a.values[0][0])).slice(0, q.limit)
  }
  const q = usageQueries({ hours: 1, session: '' })
  const got = await gather(ask, q, { hours: 1, end: 5000n, page: 3, maxPages: 10 })
  assert.equal(got.agents.length, 7)
  assert.equal(got.cut, false)
  assert.equal(asked[0].end, 5000n)
  assert.equal(asked[0].start, 5000n - 3600n * 1000000000n)
  assert.equal(asked[1].end, 1041n)
  const short = await gather(ask, q, { hours: 1, end: 5000n, page: 3, maxPages: 2 })
  // the second page asks again from the first's oldest moment, so it brings two new
  assert.equal(short.agents.length, 5)
  assert.equal(short.cut, true)
  assert.match(usageReport({ hours: 1, session: '' }, q, short).join('\n'), /agents that ended in the range: 5 \(only the newest \d+ records were read\)/)
  // the agent records are read over the same whole minutes the counters are asked over
  asked.length = 0
  await gather(ask, usageQueries({ hours: 0.001, session: '' }), { hours: 0.001, end: 5000n * 1000000000n, page: 3, maxPages: 1 })
  assert.equal(asked[0].start, (5000n - 60n) * 1000000000n)
})

test('a page of records all at one moment ends the reading instead of asking forever', async () => {
  const same = Array.from({ length: 3 }, (_, i) => rec(1000, { agent_id: `s${i}`, state: 'done' }))
  let n = 0
  const ask = async q => (q.store === 'lokiRange' ? (n++, same) : [])
  const got = await gather(ask, usageQueries({ hours: 1, session: '' }), { hours: 1, end: 5000n, page: 3, maxPages: 10 })
  assert.equal(got.agents.length, 3)
  assert.equal(n, 2)
})

// --- note ---

test('a note is an annotation tagged skyggn, now unless --at gives a date and a time', () => {
  assert.deepEqual(noteBody(['cache', 'lifetime', 'changed'], undefined, 1764460800000), { time: 1764460800000, tags: [NOTE_TAG], text: 'cache lifetime changed' })
  assert.equal(NOTE_TAG, 'skyggn')
  assert.equal(noteBody(['x'], '2026-10-14T09:30-05:00').time, Date.UTC(2026, 9, 14, 14, 30))
  assert.equal(atTime('2026-10-14 09:30'), new Date(2026, 9, 14, 9, 30).getTime())
  assert.equal(localStamp(new Date(2026, 9, 14, 9, 30).getTime()), '2026-10-14 09:30')
  assert.throws(() => noteBody([], undefined), /note needs words/)
  assert.throws(() => noteBody(['  '], undefined), /note needs words/)
  assert.throws(() => noteBody(['x'.repeat(501)], undefined), /500 characters/)
  // a date alone would be read as midnight in another zone
  assert.throws(() => atTime('2026-10-14'), /a date and a time/)
  assert.throws(() => atTime('yesterday'), /a date and a time/)
  assert.throws(() => atTime('2026-13-45 99:99'), /a date and a time/)
  // a day or an hour that does not exist is refused, not moved to another moment
  for (const t of ['2026-02-30 10:00', '2026-11-28 24:00', '0000-01-01 00:00', '2026-02-30T10:00Z', '2026-04-31 08:00']) assert.throws(() => atTime(t), /not a moment that exists/, t)
  assert.equal(atTime('2024-02-29 12:00'), new Date(2024, 1, 29, 12, 0).getTime())
  assert.equal(atTime('2026-10-14 09:30Z'), Date.UTC(2026, 9, 14, 9, 30))
})

test('--at takes after the time only nothing, Z or an offset +hh:mm or -hh:mm, and refuses the rest in one line that shows the forms', () => {
  // the three forms taken
  assert.equal(atTime('2026-10-14 09:30'), new Date(2026, 9, 14, 9, 30).getTime())
  assert.equal(atTime('2026-10-14 09:30Z'), Date.UTC(2026, 9, 14, 9, 30))
  assert.equal(atTime('2026-10-14 09:30+02:00'), Date.UTC(2026, 9, 14, 7, 30))
  assert.equal(atTime('2026-10-14 09:30-05:00'), Date.UTC(2026, 9, 14, 14, 30))
  // words Date.parse would read as a month, an offset with no colon, and one past 23 hours
  for (const t of ['2026-10-14 09:30 junk', '2026-10-14 09:30 dec', '2026-10-14 09:30+0200', '2026-10-14 09:30+25:00', '2026-10-14 09:30 Z']) {
    assert.throws(() => atTime(t), err => !err.message.includes('\n') && err.message.includes('nothing, Z or +hh:mm / -hh:mm') && err.message.includes('"2026-10-14 09:30Z"') && err.message.includes('"2026-10-14 09:30+02:00"'), t)
  }
})

// atTime in another process, in a zone whose clocks skip an hour
const atIn = (tz, t) => new Promise(resolve => {
  const code = `import(${JSON.stringify(pathToFileURL(join(ROOT, 'scripts', 'lib', 'grafana-usage.mjs')).href)}).then(m => { try { console.log(m.atTime(process.argv[1])) } catch (e) { console.log('refused: ' + e.message) } })`
  const child = spawn(process.execPath, ['-e', code, t], { env: callerEnv({ TZ: tz }) })
  let out = ''
  child.stdout.on('data', d => { out += d })
  child.on('close', () => resolve(out.trim()))
})

test('--at refuses a time the clocks skip in this machine\'s zone, and takes one beside it that exists', async () => {
  // New York's clocks went from 02:00 to 03:00 on 8 March 2026
  assert.match(await atIn('America/New_York', '2026-03-08 02:30'), /^refused: --at "2026-03-08 02:30" is not a moment that exists here/)
  assert.equal(await atIn('America/New_York', '2026-03-08 03:30'), String(Date.UTC(2026, 2, 8, 7, 30)))
  assert.equal(await atIn('America/New_York', '2026-03-08 01:30'), String(Date.UTC(2026, 2, 8, 6, 30)))
})

test('help names the forms --at takes', async () => {
  const r = await run([], {})
  assert.match(r.out, /\[--at <time>\] {2}now unless --at gives "YYYY-MM-DD hh:mm", local, or ending Z or \+hh:mm \/ -hh:mm$/m)
})

test('Grafana\'s answer to a note is one line: taken, refused for the role, or refused', () => {
  assert.deepEqual(noteAnswer(200, '{"id":5}', new Date(2026, 9, 14, 9, 30).getTime()), { ok: true, line: 'noted at 2026-10-14 09:30 with the tag skyggn: the usage dashboard shows it' })
  assert.match(noteAnswer(403, '', 0).line, /HTTP 403.*Viewer.*by hand with the tag skyggn/)
  assert.equal(noteAnswer(401, '', 0).ok, false)
  assert.equal(noteAnswer(500, 'boom\nagain', 0).line, 'Grafana refused the note: HTTP 500 boom again')
})

// --- the command, against made-up stores ---

const freePort = () => new Promise(done => {
  const s = createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address()
    s.close(() => done(port))
  })
})

async function fakeStore(answer) {
  const asked = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', c => (body += c))
    req.on('end', () => {
      asked.push({ method: req.method, url: new URL(req.url, 'http://x'), body })
      const [status, out] = answer(req, body)
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(typeof out === 'string' ? out : JSON.stringify(out))
    })
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  return { port: server.address().port, asked, close: () => new Promise(done => server.close(done)) }
}

// The command with every port of its own: the given ones, the rest at the offset the spec is given
// (never 0, a person's own stack), else at one far from a person's stack.
const GIVEN = /^[1-9]\d*$/.test(process.env.SKYGGN_GRAFANA_OFFSET ?? '') ? process.env.SKYGGN_GRAFANA_OFFSET : ''
const offsetOf = () => GIVEN || String(30000 + Math.floor(Math.random() * 500) * 10)
// A given port is the system's pick, so it can land where the offset puts another of the command's
// ports, and the command then refuses the two: take an offset clear of every given port.
function offsetClearOf(ports) {
  const given = new Set(Object.values(ports).map(Number))
  const clear = o => [...PORTS, ALLOY_PORT].every(p => ports[p.key] !== undefined || !given.has(p.base + Number(o)))
  for (let i = 0; i < 50; i += 1) {
    const o = i === 0 ? offsetOf() : String(30000 + Math.floor(Math.random() * 500) * 10)
    if (clear(o)) return o
  }
  throw new Error('no offset clear of the given ports')
}
// `cli` another copy of the command, for a tree of the spec's own; `saved` the config file's text
function run(args, ports, cli = CLI, saved = undefined) {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-usage-spec-'))
  if (saved !== undefined) writeFileSync(join(dir, 'grafana.json'), saved)
  const env = callerEnv({ SKYGGN_GRAFANA_OFFSET: offsetClearOf(ports), SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_CONFIG: join(dir, 'grafana.json'), SKYGGN_GRAFANA_SETTINGS: join(dir, 'settings.json') })
  for (const [k, v] of Object.entries(ports)) env[PORTS.find(p => p.key === k).env] = String(v)
  return new Promise(done => {
    const child = spawn(process.execPath, [cli, ...args], { env })
    let out = ''
    let err = ''
    child.stdout.on('data', c => (out += c))
    child.stderr.on('data', c => (err += c))
    child.on('close', code => {
      rmSync(dir, { recursive: true, force: true })
      done({ code, out, err })
    })
  })
}

test('the command\'s own ports are at the offset the spec is given, when it is given one', async () => {
  const r = await run(['usage'], {})
  assert.equal(r.code, 1)
  const port = Number(/127\.0\.0\.1:(\d+)/.exec(r.err)?.[1])
  if (GIVEN) assert.equal(port, 9090 + Number(GIVEN))
  else assert.ok(port >= 39090 && port < 44090, String(port))
})

test('with no stack running, usage says so in one line and exits non-zero', async () => {
  const r = await run(['usage'], { prometheus: await freePort(), loki: await freePort() })
  assert.equal(r.code, 1)
  assert.equal(r.out, '')
  assert.match(r.err, /^the stack is not running here: prometheus does not answer at 127\.0\.0\.1:\d+ \(node scripts\/grafana\.mjs start\)\n$/)
})

test('usage asks the made-up Prometheus and Loki on the command\'s own ports and prints their answers', async () => {
  const prom = await fakeStore(req => {
    const u = new URL(req.url, 'http://x')
    if (u.pathname === '/-/ready') return [200, 'ready']
    const q = u.searchParams.get('query')
    if (q.includes('type="cacheRead"')) return [200, { status: 'success', data: { resultType: 'vector', result: [vec({}, 2.5e6)] } }]
    return [200, { status: 'success', data: { resultType: 'vector', result: [] } }]
  })
  const loki = await fakeStore(req => {
    const u = new URL(req.url, 'http://x')
    if (u.pathname === '/ready') return [200, 'ready']
    if (u.pathname === '/loki/api/v1/query_range') return [200, { status: 'success', data: { resultType: 'streams', result: [rec(1000, { agent_id: 'k', agent_name: 'checker', workflow_name: 'flow', state: 'done', tokens: '4000000', cache_read_tokens: '3000000', steps: '10', duration_ms: '3600000' })] } }]
    const q = u.searchParams.get('query')
    if (q.includes('unwrap cache_creation_1h_tokens')) return [200, { status: 'success', data: { resultType: 'vector', result: [vec({ who: 'subagent' }, 3e6)] } }]
    if (q.includes('unwrap cost_usd')) return [200, { status: 'success', data: { resultType: 'vector', result: [vec({ model: 'claude-opus-5-5', effort: 'high', who: 'main' }, 4.5)] } }]
    return [200, { status: 'success', data: { resultType: 'vector', result: [] } }]
  })
  try {
    const r = await run(['usage', '2', 'abcd1234'], { prometheus: prom.port, loki: loki.port })
    assert.equal(r.err, '')
    assert.equal(r.code, 0)
    assert.match(r.out, /^range: the last 2 h; session: abcd1234;/)
    assert.match(r.out, / {2}cache reads +2\.5M +100\.0%/)
    assert.match(r.out, / {2}main \/ claude-opus-5-5 \/ high +4\.5\$ +100\.0%/)
    assert.match(r.out, / {2}subagent +- +3\.0 +-/)
    assert.match(r.out, / {2}4\.0 +75\.0%\* +10 +400 +1\.0 {2}flow \/ checker \[done\]/)
    const queries = [...prom.asked, ...loki.asked].filter(a => a.url.searchParams.has('query'))
    // Prometheus: the four kinds and who by kind; Loki: spend, the three written, the agent records
    assert.equal(prom.asked.filter(a => a.url.searchParams.has('query')).length, 4 + 1)
    assert.equal(loki.asked.filter(a => a.url.searchParams.has('query')).length, 1 + 3 + 1)
    assert.equal(queries.length, 10)
    assert.ok(queries.every(a => a.method === 'GET'))
    assert.ok(queries.every(a => a.url.searchParams.get('query').includes('session_id=~"abcd1234.*"')))
  } finally {
    await prom.close()
    await loki.close()
  }
})

test('a usage.json without the panel the report reads stops the command in one line, before any question is asked', async () => {
  // a copy of the command and its libraries beside a dashboard missing Model and effort
  const tree = mkdtempSync(join(tmpdir(), 'skyggn-usage-spec-'))
  cpSync(join(ROOT, 'scripts'), join(tree, 'scripts'), { recursive: true, filter: src => !src.includes(`${join('scripts', 'specs')}`) })
  const dash = withoutPanel(JSON.parse(JSON.stringify(USAGE)), 21)
  cpSync(join(ROOT, 'grafana', 'dashboards'), join(tree, 'grafana', 'dashboards'), { recursive: true })
  writeFileSync(join(tree, 'grafana', 'dashboards', 'usage.json'), JSON.stringify(dash))
  const ready = req => (['/-/ready', '/ready'].includes(new URL(req.url, 'http://x').pathname) ? [200, 'ready'] : [200, { status: 'success', data: { resultType: 'vector', result: [] } }])
  const prom = await fakeStore(ready)
  const loki = await fakeStore(ready)
  try {
    const r = await run(['usage', '2'], { prometheus: prom.port, loki: loki.port }, join(tree, 'scripts', 'grafana.mjs'))
    assert.equal(r.code, 1)
    assert.equal(r.out, '')
    assert.equal(r.err, 'the usage dashboard has no panel 21: the usage command reads its questions there\n')
    assert.equal([...prom.asked, ...loki.asked].filter(a => a.url.searchParams.has('query')).length, 0)
  } finally {
    await prom.close()
    await loki.close()
    rmSync(tree, { recursive: true, force: true })
  }
})

test('a store that refuses a question stops the report in one line', async () => {
  const prom = await fakeStore(req => (req.url === '/-/ready' ? [200, 'ready'] : [400, '{"error":"parse error"}']))
  const loki = await fakeStore(() => [200, 'ready'])
  try {
    const r = await run(['usage'], { prometheus: prom.port, loki: loki.port })
    assert.equal(r.code, 1)
    assert.equal(r.err, 'prometheus refused a question: HTTP 400 {"error":"parse error"}\n')
  } finally {
    await prom.close()
    await loki.close()
  }
})

test('a store that sends the question on to another address, or answers with no JSON, stops the report in one line', async () => {
  const elsewhere = await fakeStore(() => [200, { status: 'success', data: { resultType: 'vector', result: [] } }])
  const loki = await fakeStore(() => [200, 'ready'])
  const html = await fakeStore(req => (req.url === '/-/ready' ? [200, 'ready'] : [200, '<html>not a store</html>']))
  // ready, then a 307 to the other address for every question
  const redirecting = createServer((req, res) => {
    if (req.url === '/-/ready') return res.writeHead(200).end('ready')
    res.writeHead(307, { location: `http://127.0.0.1:${elsewhere.port}${req.url}` }).end()
  })
  await new Promise(done => redirecting.listen(0, '127.0.0.1', done))
  const on = redirecting.address().port
  try {
    const r = await run(['usage'], { prometheus: on, loki: loki.port })
    assert.equal(r.code, 1)
    assert.equal(r.out, '')
    assert.match(r.err, /^prometheus did not answer a question at 127\.0\.0\.1:\d+: [^\n]*redirect[^\n]*\n$/)
    assert.equal(elsewhere.asked.length, 0)
    const j = await run(['usage'], { prometheus: html.port, loki: loki.port })
    assert.equal(j.code, 1)
    assert.equal(j.err, `prometheus at 127.0.0.1:${html.port} did not answer with JSON: is it the stack's prometheus?\n`)
  } finally {
    await new Promise(done => redirecting.close(done))
    await elsewhere.close()
    await loki.close()
    await html.close()
  }
})

test('a note sent on to another address is not posted there again', async () => {
  const elsewhere = await fakeStore(() => [200, { id: 1 }])
  const redirecting = createServer((req, res) => {
    if (req.url === '/api/health') return res.writeHead(200, { 'content-type': 'application/json' }).end('{}')
    res.writeHead(307, { location: `http://127.0.0.1:${elsewhere.port}/api/annotations` }).end()
  })
  await new Promise(done => redirecting.listen(0, '127.0.0.1', done))
  const on = redirecting.address().port
  try {
    const r = await run(['note', 'landed'], { grafana: on })
    assert.equal(r.code, 1)
    assert.equal(r.out, '')
    assert.match(r.err, /^grafana did not take the note: [^\n]*redirect[^\n]*\n$/)
    assert.equal(elsewhere.asked.length, 0)
  } finally {
    await new Promise(done => redirecting.close(done))
    await elsewhere.close()
  }
})

test('note posts one annotation tagged skyggn to the made-up Grafana, with no credential', async () => {
  const grafana = await fakeStore(req => (req.url === '/api/health' ? [200, { database: 'ok' }] : [200, { id: 3, message: 'Annotation added' }]))
  try {
    const r = await run(['note', 'cache lifetime changed', '--at', '2026-10-14T09:30-05:00'], { grafana: grafana.port })
    assert.equal(r.err, '')
    assert.equal(r.code, 0)
    assert.match(r.out, /^noted at \d{4}-\d{2}-\d{2} \d{2}:\d{2} with the tag skyggn: the usage dashboard shows it\n$/)
    const posts = grafana.asked.filter(a => a.method === 'POST')
    assert.equal(posts.length, 1)
    assert.equal(posts[0].url.pathname, '/api/annotations')
    assert.deepEqual(JSON.parse(posts[0].body), { time: Date.UTC(2026, 9, 14, 14, 30), tags: ['skyggn'], text: 'cache lifetime changed' })
  } finally {
    await grafana.close()
  }
})

test('a Grafana that refuses the visitor\'s note says how to add it by hand, and exits non-zero', async () => {
  const grafana = await fakeStore(req => (req.url === '/api/health' ? [200, {}] : [403, { message: 'Permission denied' }]))
  try {
    const r = await run(['note', 'landed'], { grafana: grafana.port })
    assert.equal(r.code, 1)
    assert.match(r.err, /^Grafana refused the note \(HTTP 403\).*by hand with the tag skyggn\n$/)
  } finally {
    await grafana.close()
  }
})

test('with no Grafana running, note says so in one line, and --at is refused for any other command', async () => {
  const r = await run(['note', 'landed'], { grafana: await freePort() })
  assert.equal(r.code, 1)
  assert.match(r.err, /^the stack is not running here: grafana does not answer at 127\.0\.0\.1:\d+/)
  const at = await run(['status', '--at', '2026-10-14 09:30'], {})
  assert.equal(at.code, 1)
  assert.equal(at.err, '--at is for note\n')
})

test('the help names usage and note', async () => {
  const r = await run(['help'], {})
  assert.match(r.out, /\n {2}usage {9}\S.*\n {18}\[hours\] \[session\] /)
  assert.match(r.out, /\n {2}note {10}\S.*\n {18}"<words>" \[--at <time>\] /)
})

test('with the stores off, usage, note and sample each refuse in one line, asking nothing of a store, of Grafana or of the collector\'s door', async () => {
  // every store, Grafana and the door answer as a stack does, and count what they are asked
  const keys = ['prometheus', 'loki', 'tempo', 'grafana', 'otlpHttp', 'otlpGrpc']
  const fakes = Object.fromEntries(await Promise.all(keys.map(async k => [k, await fakeStore(() => [200, { status: 'success', data: { resultType: 'vector', result: [] } }])])))
  const ports = Object.fromEntries(keys.map(k => [k, fakes[k].port]))
  const forward = { url: 'https://otlp.example.test/otlp', user: '42', tokenFile: '/made-up/remote.token', share: ['usage', 'sessions'] }
  const off = `${JSON.stringify({ collector: 'alloy', forward, stores: 'off' })}\n`
  try {
    for (const [args, line] of [
      [['usage'], 'usage reads the stores, and they are off: your Grafana Cloud\'s usage dashboard shows it'],
      [['usage', '2', 'abcd1234'], 'usage reads the stores, and they are off: your Grafana Cloud\'s usage dashboard shows it'],
      [['note', 'landed'], 'note writes to the local Grafana, and it is off: mark the usage dashboard in your Grafana Cloud instead'],
      [['note', 'landed', '--at', '2026-10-14T09:30Z'], 'note writes to the local Grafana, and it is off: mark the usage dashboard in your Grafana Cloud instead'],
      [['sample'], 'sample sends a made-up session to the stores, and they are off: start --stores on first (a remote forwarded to gets it too)'],
    ]) {
      const r = await run(args, ports, CLI, off)
      assert.deepEqual([r.code, r.out, r.err], [1, '', `${line}\n`], args.join(' '))
    }
    for (const k of keys) assert.deepEqual(fakes[k].asked, [], k)
    // the stores on, the same file but for the key: usage asks them as it always does
    const on = await run(['usage'], ports, CLI, `${JSON.stringify({ collector: 'alloy', forward })}\n`)
    assert.equal(on.code, 0, on.err)
    assert.ok(fakes.prometheus.asked.length > 0 && fakes.loki.asked.length > 0)
  } finally {
    for (const k of keys) await fakes[k].close()
  }
})
