import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join as joinPath, relative, sep } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { annotationsOf, loadBoard, loadBoards, panelsOf, variablesOf } from '../lib/dashboard-files.mjs'
import { groupsOf, readContract } from '../lib/grafana.mjs'
import { bodyOf, drawnOf, falseReasons, needsText, PANEL_NEEDS, readsOf, unreasoned, usageReads } from '../lib/what-leaves.mjs'

// The files are Grafana's v2 dashboard resources, read through the one reader
// (scripts/lib/dashboard-files.mjs): a board is { file, name, title, annotations, spec }, a panel the
// reader's { id, key, title, description, kind, queries, transformations, queryOptions, fieldConfig,
// options, links, place }, a query { refId, hidden, group, datasource, labels, spec }, a
// transformation { group, filter, options }, a variable { kind, name, spec, query }. A test that
// plants a fault in a board changes the board's own keys (`spec.elements`, `spec.variables`), through
// `elementOf` and `rawQueries` below, so the reader reads the fault as Grafana would.
// The file holds the rules an edit could break unseen: the stores, the Cloud selectors, the matchers,
// the pickers, the layout reader, the Needs tails and the money figures. A panel's query text, words,
// colors and order are left to the real Grafana check and to a person's look.
const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const DIR = new URL('../../grafana/dashboards/', import.meta.url)
// No panel names a store by its uid: each names the dashboard's data source variable of its type,
// so one text answers locally (the variable falls back to the one store of its type) and in a
// Grafana where the stores have their own uids (the import fills the variables).
const SOURCES = { prometheus: '${metrics}', loki: '${logs}', tempo: '${traces}' }
const SOURCE_VARS = { metrics: 'prometheus', logs: 'loki', traces: 'tempo' }
// The export label an import asks a data source by: one for each picker, on every query that names it.
const EXPORT_LABEL = 'grafana.app/export-label'
const LABELS = { metrics: 'Metrics', logs: 'Logs', traces: 'Traces' }
// The Cost stat's title on the three dashboards: an estimate at API prices, not a bill.
const COST = 'Cost at API prices'
// The query that answers one row, -1, only when no session is chosen: `$session` empty, or `All` or
// `.*`, which a URL can bring to a menu with no All. `c` is `x` and the session; the inner
// label_replace makes it `x` alone when the session is one of those three, and `and on(c)` keeps the
// row only while its `c` is `x`. The session is a replacement, never a regex, so a pasted
// `var-session` cannot make it fail, and Loki and Prometheus both answer it.
const PROBE = '-1 * (label_replace(label_replace(vector(1), "c", "x$session", "", ""), "c", "x", "c", "x(All|[.][*])") and on(c) label_replace(vector(1), "c", "x", "", ""))'
// A query as it reads with a session chosen, where its PROBE part answers nothing: that part taken out.
const PROBE_HEAD = PROBE.slice(0, PROBE.indexOf('"c"')).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function chosen(expr) {
  const tail = expr.match(new RegExp(` or on\\(\\) (?:label_replace\\()?${PROBE_HEAD}.*$`))
  if (expr.startsWith(`${PROBE} or on() `)) return expr.slice(PROBE.length + ' or on() '.length)
  if (!tail) return expr
  const head = expr.slice(0, tail.index)
  return tail[0] === ` or on() ${PROBE}` && head.startsWith('(') && head.endsWith(')') ? head.slice(1, -1) : head
}

// Each board read fresh, so a test that plants a fault in its copy leaves the others as written.
const load = name => loadBoard(fileURLToPath(new URL(name, DIR)), name)
// The start-here dashboard holds words alone: no store, variable, annotation or query. `all` is the three
// that ask the stores; `four` adds it, for what every dashboard holds (the description rule, links).
const START = 'start.json'
const all = () => loadBoards(ROOT).filter(b => b.file !== START).map(d => ({ file: d.file, d }))
const four = () => loadBoards(ROOT).map(d => ({ file: d.file, d }))
const byUid = uid => all().find(x => x.d.name === uid)?.d
// Every query of every panel, with its panel, in the layout's order.
const targets = d => panelsOf(d).flatMap(p => p.queries.map(t => ({ p, t })))
// A board's own panel, to plant a fault in: the element's spec as the file holds it.
const elementOf = (d, id) => d.spec.elements[`panel-${id}`].spec
const elementBy = (d, title) => Object.values(d.spec.elements).map(e => e.spec).find(p => p.title === title)
// A board's own queries of one panel (each a DataQuery: group, datasource, labels, spec).
const rawQueries = el => el.data.spec.queries.map(q => q.spec.query)
const queryOf = t => t.spec.expr ?? t.spec.query ?? ''
// The stores a panel's queries ask, each with the variable it names: one, but on a Mixed panel.
const asks = p => [...new Set(p.queries.map(t => `${t.group} ${t.datasource?.name}`))]
const vars = d => variablesOf(d)
const varOf = (d, name) => vars(d).find(v => v.name === name)
// A variable's query text: a query variable's PromQL, a custom variable's list.
const variableQuery = v => (v.kind === 'QueryVariable' ? v.query?.spec?.query ?? v.query?.spec?.stream ?? '' : typeof v.spec.query === 'string' ? v.spec.query : '')
const sampleOf = d => varOf(d, 'sample')
// The overview's row of the machine's own figures and the graphics card's: no session's, so no
// sample matcher, and each says its own words when there are none.
const MACHINE = { Memory: 'No machine figures', Load: 'No machine figures', GPU: 'No GPU figures', 'GPU heat and power': 'No GPU figures' }
const isMachine = (d, p) => d.name === 'skyggn-overview' && p.title in MACHINE
// The overview's one panel of the mark: which groups each forwarding machine sends. The mark is on
// the resource of every record, so it is no session's: its targets are asked with no session matcher.
const MARK_PANEL = 'Groups sent'
const isMark = (d, p) => d.name === 'skyggn-overview' && p.title === MARK_PANEL

// The stream selectors of a LogQL query: each `{...}` outside quotes, backticks and templates.
function selectors(expr) {
  const out = []
  let i = 0
  while (i < expr.length) {
    const c = expr[i]
    if (c === '"' || c === '`') {
      const end = expr.indexOf(c, i + 1)
      i = end < 0 ? expr.length : end + 1
    } else if (c === '{') {
      let j = i + 1
      let inQuote = ''
      while (j < expr.length && (inQuote || expr[j] !== '}')) {
        // a value in double quotes or in backticks, which LogQL takes too
        if (!inQuote && (expr[j] === '"' || expr[j] === '`')) inQuote = expr[j]
        else if (expr[j] === inQuote && (inQuote === '`' || expr[j - 1] !== '\\')) inQuote = ''
        j++
      }
      out.push(expr.slice(i + 1, j))
      i = j + 1
    } else i++
  }
  return out
}
const matchers = sel => [...sel.matchAll(/([a-zA-Z_][a-zA-Z0-9_]*)\s*(=~|!~|!=|=)\s*"((?:[^"\\]|\\.)*)"/g)].map(m => ({ label: m[1], op: m[2], value: m[3] }))
// A matcher that can't hold for a missing label: = with a value, or =~ that never matches ''.
const cannotBeEmpty = m => (m.op === '=' && m.value !== '') || (m.op === '=~' && !new RegExp(`^(?:${m.value})$`).test(''))
// Every label a selector names, whatever quotes its value is in and however it is spaced.
const labelsOf = sel => [...sel.replace(/"(?:[^"\\]|\\.)*"|`[^`]*`/g, '""').matchAll(/([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:=~|!~|!=|=)/g)].map(m => m[1])

// A query with the cloud's spelling taken out: the machine matcher dropped, an event_name filter
// right after a selector put back into it, the session matcher of the overview and usage dropped. It
// undoes exactly that spelling and no other, so a pin written without the three holds through it, and
// a text that strays from that spelling fails the pin.
const bare = expr => expr
  .replaceAll(', service_instance_id=~"$machine"}', '}')
  .replace(/\} \| (event_name(?:=~|!~|!=|=)"(?:[^"\\]|\\.)*")/g, ', $1}')
  .replaceAll(' | session_id=~"$session"', '')
  .replaceAll('instance=~"$machine", ', '')
  .replaceAll('session_id=~"$session", ', '')
const storeOf = t => t.group
// The stack's Grafana (13.3.1) provisions each file of the folder, or of a folder under it, whose
// name ends in .json, and no other: not a .DS_Store, a .txt, an upper-case .JSON, a file with no
// extension or a .json.bak, even one holding a dashboard. So the set is every such file, at any depth.
const provisioned = () => readdirSync(DIR, { recursive: true, withFileTypes: true })
  .filter(e => e.isFile() && e.name.endsWith('.json'))
  .map(e => relative(fileURLToPath(DIR), joinPath(e.parentPath, e.name)).split(sep).join('/'))
  .sort()

test('the dashboards are the four this repo provisions, and each parses', () => {
  assert.deepEqual(provisioned(), ['overview.json', 'session.json', 'start.json', 'usage.json'])
  const uids = four().map(x => x.d.name).sort()
  assert.deepEqual(uids, ['skyggn-overview', 'skyggn-session', 'skyggn-start', 'skyggn-usage'])
  assert.deepEqual(all().map(x => x.d.name).sort(), ['skyggn-overview', 'skyggn-session', 'skyggn-usage'])
})

test('the sample variable hides sample- sessions unless it says shown', () => {
  for (const { d } of all()) {
    const v = sampleOf(d)
    assert.equal(v.kind, 'CustomVariable')
    assert.equal(v.spec.label, 'Sample')
    assert.deepEqual(v.spec.current, { text: 'hidden', value: 'sample-.*' })
    const options = Object.fromEntries(v.spec.options.map(o => [o.text, o.value]))
    assert.deepEqual(Object.keys(options).sort(), ['hidden', 'shown'])
    assert.equal(v.spec.query, v.spec.options.map(o => `${o.text} : ${o.value}`).join(', '))
    const hides = re => new RegExp(`^(?:${re})$`)
    assert.ok(hides(options.hidden).test('sample-1f2e3d4c-aaaa-4bbb-accc-0123456789ab'))
    assert.ok(!hides(options.hidden).test('0c0c0c0c-1111-4222-8333-0000000000c3'))
    // `shown` matches no session id, so `!~` keeps every one
    assert.ok(!JSON.stringify(d).includes('demo'), `${d.name} names no demo: that is the pane's word`)
    for (const id of ['sample-1f2e3d4c', '0c0c0c0c-1111-4222-8333-0000000000c3']) assert.ok(!hides(options.shown).test(id))
  }
})

// Every place a dashboard names a store that is not its data source variable of that type: a uid
// written out, anywhere in the text (a link, a query, a variable), or a datasource that is not v2's
// `{ name }` naming the variable of its query's group, or Grafana's own annotations. A panel that asks
// two stores (Mixed) has no datasource of its own in v2: each query names its own.
const PICKER_OF = Object.fromEntries(Object.entries(SOURCE_VARS).map(([name, type]) => [type, name]))
function fixedUids(d) {
  const out = []
  const walk = (o, path) => {
    if (typeof o === 'string') {
      if (/skyggn-(?:prometheus|loki|tempo)/.test(o)) out.push(`${path}: ${o}`)
      return
    }
    if (!o || typeof o !== 'object') return
    if ('datasource' in o) {
      const ds = o.datasource
      const name = ds && typeof ds === 'object' && Object.keys(ds).join() === 'name' ? ds.name : undefined
      const ok = typeof name === 'string' && (name === SOURCES[o.group] || (o.group === 'grafana' && name === '-- Grafana --'))
      if (!ok) out.push(`${path}.datasource: ${o.group} ${name ?? JSON.stringify(ds)}`)
    }
    if ('datasourceUid' in o && !Object.values(SOURCES).includes(o.datasourceUid)) out.push(`${path}.datasourceUid: ${o.datasourceUid}`)
    for (const [k, v] of Object.entries(o)) walk(v, `${path}.${k}`)
  }
  walk(d, d.name)
  return out
}

test('every target names the data source variable of its store, and nothing names a store by its uid', () => {
  // the start-here dashboard too: it asks no store, so it names none
  for (const { d } of four()) assert.deepEqual(fixedUids(d), [], d.name)
  for (const { d } of all()) {
    for (const p of panelsOf(d)) {
      assert.ok(p.queries.length > 0, `${p.title} has a query`)
      for (const t of p.queries) {
        // the variable of its store, and the export label an import asks that store by
        assert.deepEqual(t.datasource, { name: SOURCES[t.group] }, `${d.name} ${p.title} ${t.refId}`)
        assert.deepEqual(t.labels, { [EXPORT_LABEL]: LABELS[PICKER_OF[t.group]] }, `${d.name} ${p.title} ${t.refId}`)
      }
      assert.equal(new Set(p.queries.map(t => t.refId)).size, p.queries.length)
    }
    // the pickers, in order: the three stores, the machine, the session, the sample; the session dashboard's run last
    assert.deepEqual(vars(d).map(v => v.name), ['metrics', 'logs', 'traces', 'machine', 'session', 'sample', ...(d.name === 'skyggn-session' ? ['run'] : [])], d.name)
    for (const [name, type] of Object.entries(SOURCE_VARS)) {
      const v = varOf(d, name)
      // nothing chosen: provisioned, it falls back to the one store of its type; an import sets it to
      // the store the person picks for the label of the queries that name it
      const { pluginId, regex, hide, current, label } = v.spec
      assert.deepEqual({ kind: v.kind, pluginId, regex, hide, current, label }, { kind: 'DatasourceVariable', pluginId: type, regex: '', hide: 'dontHide', current: { text: '', value: '' }, label: LABELS[name] }, `${d.name} ${name}`)
    }
    // the stores an import asks for are the labels of the queries, one a store the dashboard's queries ask
    const asked = new Set([...targets(d).map(x => x.t), ...vars(d).map(v => v.query).filter(Boolean)].map(t => t.labels[EXPORT_LABEL]))
    const stores = new Set([...targets(d).map(x => x.t.group), 'prometheus'].map(g => LABELS[PICKER_OF[g]]))
    assert.deepEqual([...asked].sort(), [...stores].sort(), d.name)
    for (const v of vars(d).filter(v => v.kind === 'QueryVariable')) {
      assert.deepEqual([v.query.group, v.query.datasource, v.query.labels], ['prometheus', { name: SOURCES.prometheus }, { [EXPORT_LABEL]: LABELS.metrics }], `${d.name} ${v.name}`)
    }
  }
  // two panels ask two stores: the overview's Sessions and Groups sent, each query on its own variable
  const mixed = all().flatMap(({ d }) => panelsOf(d).filter(p => new Set(p.queries.map(t => t.group)).size > 1).map(p => `${d.name} ${p.title}`))
  assert.deepEqual(mixed, ['skyggn-overview Sessions', `skyggn-overview ${MARK_PANEL}`])
})

test('the uid check refuses a store named by its uid in any place, and takes the variables, Mixed and the annotations', () => {
  const overview = byUid('skyggn-overview')
  const plant = (d, at) => { const c = structuredClone(d); at(c); return fixedUids(c) }
  // valid: as built, the Mixed panel's queries each on a variable, the usage dashboard's Changes annotation
  assert.deepEqual(fixedUids(overview), [])
  assert.deepEqual(annotationsOf(byUid('skyggn-usage'))[0].query.datasource, { name: '-- Grafana --' })
  assert.deepEqual(fixedUids(byUid('skyggn-usage')), [])
  // planted: a uid on one query; on a variable; in a link; a datasource on the panel itself, which v2
  // has not; a store of another type's variable; the v1 form of a reference, even naming the variable
  const first = c => panelsOf(c)[0].queries[0]
  const raw = c => rawQueries(elementOf(c, 1))[0]
  assert.equal(first(overview).group, 'loki')
  assert.match(plant(overview, c => { first(c).datasource.name = 'skyggn-loki' })[0], /^skyggn-overview\.spec\.elements\.panel-1\.spec\.data\.spec\.queries\.0\.spec\.query\.datasource: loki skyggn-loki$/)
  assert.match(plant(overview, c => { varOf(c, 'machine').query.datasource.name = 'skyggn-prometheus' }).join(' '), /variables\.3\.spec\.query\.datasource: prometheus skyggn-prometheus/)
  assert.match(plant(overview, c => { panelsOf(c).find(p => p.id === 9).fieldConfig.overrides.find(o => JSON.stringify(o).includes('/d/skyggn-session')).properties[1].value[0].url += '&var-logs=skyggn-loki' }).join(' '), /var-logs=skyggn-loki/)
  assert.ok(plant(overview, c => { elementOf(c, 1).datasource = { name: '${logs}' } }).length > 0, "a panel's own datasource")
  assert.ok(plant(overview, c => { raw(c).datasource = { name: '${metrics}' } }).length > 0, "another store's variable")
  assert.ok(plant(overview, c => { raw(c).datasource = { type: 'loki', uid: '${logs}' } }).length > 0, 'the v1 form')
  assert.ok(plant(overview, c => { raw(c).datasource = { name: '${logs}', uid: '${logs}' } }).length > 0, 'a key beside the name')
  assert.ok(plant(overview, c => { raw(c).datasource = 'Loki' }).length > 0, 'a datasource by name')
  // the start-here dashboard is checked as the others: an annotation asking a store by its uid
  const start = load(START)
  assert.deepEqual(fixedUids(start), [])
  assert.match(plant(start, c => { c.spec.annotations.push({ kind: 'AnnotationQuery', spec: { name: 'x', query: { kind: 'DataQuery', group: 'prometheus', version: 'v0', datasource: { name: 'skyggn-prometheus' }, spec: {} } } }) }).join(' '), /skyggn-start\.spec\.annotations\.0\.spec\.query\.datasource: prometheus skyggn-prometheus/)
  assert.ok(plant(overview, c => { raw(c).group = 'tempo' }).length > 0, 'the query of another store')
  const session = byUid('skyggn-session')
  assert.match(plant(session, c => { panelsOf(c).find(p => p.title === 'Requests').fieldConfig.overrides.find(o => JSON.stringify(o).includes('datasourceUid')).properties[0].value[0].internal.datasourceUid = 'skyggn-tempo' }).join(' '), /datasourceUid: skyggn-tempo/)
})

// What a Loki query's selectors hold that the cloud's Loki cannot read, or lack that they must hold:
// a label other than service_name and service_instance_id (the cloud's only index labels: anything
// else in a selector answers empty with no error), no service_name that cannot be empty, no machine,
// the engine's records named by other than their family (claude-code and anything after it).
function lokiWrong(expr) {
  const out = []
  for (const sel of selectors(expr)) {
    for (const name of labelsOf(sel)) if (name !== 'service_name' && name !== 'service_instance_id') out.push(`${name} in a selector`)
    const ms = matchers(sel)
    if (!ms.some(m => m.label === 'service_name' && cannotBeEmpty(m))) out.push(`no service_name that cannot be empty: {${sel}}`)
    if (!ms.some(m => m.label === 'service_instance_id' && m.op === '=~' && m.value === '$machine')) out.push(`no machine: {${sel}}`)
    for (const m of ms.filter(x => x.label === 'service_name' && x.value.includes('claude-code'))) {
      if (m.op !== '=~' || m.value.split('|').some(a => a.includes('claude-code') && a !== 'claude-code.*')) out.push(`not the engine's family form: {${sel}}`)
    }
  }
  return out
}
// Where a Loki query of the overview or usage misses its session matcher right after a selector
// (after the event_name filter where there is one).
function sessionAfter(expr) {
  const out = []
  let from = 0
  for (const sel of selectors(expr)) {
    const at = expr.indexOf(`{${sel}}`, from) + sel.length + 2
    from = at
    if (!/^(?: \| event_name(?:=~|!~|!=|=)"(?:[^"\\]|\\.)*")? \| session_id=~"\$session"/.test(expr.slice(at))) out.push(`no session matcher after {${sel}}`)
  }
  return out
}
// A PromQL text with its quoted strings blanked to spaces of the same length, so a name or a brace in
// a label_replace's replacement or regex is not read as a selector, and each place keeps its index.
const blankQuotes = expr => expr.replace(/"(?:[^"\\]|\\.)*"|`[^`]*`|'(?:[^'\\]|\\.)*'/g, m => `"${' '.repeat(m.length - 2)}"`)
// The engine's counters and skyggn's point: every name of the two families, as a metric.
const FAMILY = /\b(?:claude_code_[a-zA-Z0-9_:]*|skyggn_session_info)\b/g
// Each selector of a PromQL query: the metric name before it (none when a selector stands alone) and
// what its braces hold, read off the text with its quotes blanked, so a brace in a string is no
// selector; and each name of the two families with no selector after it.
function promSelectors(expr) {
  const blank = blankQuotes(expr)
  const sels = [...blank.matchAll(/([a-zA-Z_:][a-zA-Z0-9_:]*)?\s*\{([^}]*)\}/g)].map(m => {
    const at = m.index + m[0].indexOf('{')
    return { name: m[1] ?? '', body: expr.slice(at + 1, at + 1 + m[2].length) }
  })
  // a name followed by `{` is a selector's, and a name inside `by (…)`, `on (…)` and the like is a label
  const labels = blank.replace(/\b(by|without|on|ignoring|group_left|group_right)(\s*\()([^)]*)\)/g, (all, word, open, list) => `${word}${open}${' '.repeat(list.length)})`)
  const unselected = [...labels.matchAll(FAMILY)].filter(m => !/^\s*\{/.test(labels.slice(m.index + m[0].length))).map(m => m[0])
  return { sels, unselected }
}
// What a PromQL query's selectors miss: each a name of its own and no __name__ matcher, the engine's
// counters and skyggn's point each with a selector, the machine and the sample hidden in each, and
// the session: on the overview and usage the session picked (`=~`), on the session dashboard its one
// session (`=`), in the session picker none (it lists the sessions). The mark (uid 'mark') is read
// off target_info, which carries no session id: it is asked of no session and with no sample
// matcher, and one there is refused, since it would only seem to hide the sample. The machine's own
// figures (uid 'machine') carry none either: each reads job="machine" of the machine picked, and no
// session.
function promWrong(expr, uid) {
  const out = []
  const { sels, unselected } = promSelectors(expr)
  for (const name of unselected) out.push(`${name} with no selector`)
  for (const { name, body } of sels) {
    const ms = matchers(body)
    const shown = name || `{${body}}`
    if (!name) out.push(`a selector with no metric name: {${body}}`)
    if (/\b__name__\s*(?:=~|!~|!=|=)/.test(blankQuotes(body))) out.push(`${shown} names its metric by __name__`)
    if (!ms.some(m => m.label === 'instance' && m.op === '=~' && m.value === '$machine')) out.push(`${shown} without the machine`)
    const sample = ms.some(m => m.label === 'session_id' && m.op === '!~' && m.value === '$sample')
    if (uid === 'mark' && ms.some(m => m.label === 'session_id')) out.push(`${shown} asks a session id, and target_info has none`)
    if (uid === 'machine' && ms.some(m => m.label === 'session_id')) out.push(`${shown} asks a session id, and the machine's figures have none`)
    if (uid === 'machine' && !ms.some(m => m.label === 'job' && m.op === '=' && m.value === 'machine')) out.push(`${shown} without job="machine"`)
    if (uid !== 'mark' && uid !== 'machine' && !sample) out.push(`${shown} without the sample matcher`)
    if (uid === 'skyggn-session' && !ms.some(m => m.label === 'session_id' && m.op === '=' && m.value === '$session')) out.push(`${shown} without the session`)
    if ((uid === 'skyggn-overview' || uid === 'skyggn-usage') && !ms.some(m => m.label === 'session_id' && m.op === '=~' && m.value === '$session')) out.push(`${shown} without the session`)
  }
  return out
}
// Each aggregation of a PromQL query that does not keep machines apart: every sum, max and the like
// must be by (instance) alone, so at All each machine is a series of its own and two sides of a
// difference are matched machine to machine. A text with none is fine.
const AGGREGATION = /\b(sum|max|min|avg|count|group|stddev|stdvar|topk|bottomk|quantile|count_values|limitk|limit_ratio)\s*(?:(by|without)\s*\(([^)]*)\)\s*)?\(/g
function machinesMixed(expr) {
  return [...blankQuotes(expr).matchAll(AGGREGATION)]
    .filter(m => m[2] !== 'by' || m[3].split(',').map(x => x.trim()).join(',') !== 'instance')
    .map(m => m[0].replace(/\s*\($/, '').replace(/\s+/g, ' '))
}
// The sample matcher of a Loki query, placed: right after each selector, in that selector's own
// pipeline (before its range or the next selector), not counted over the whole text.
function sampleAfter(expr) {
  const out = []
  const blank = expr.replace(/"(?:[^"\\]|\\.)*"|`[^`]*`/g, m => `"${' '.repeat(m.length - 2)}"`)
  // a template's text is no stage of the pipeline
  const ticks = expr.replace(/`[^`]*`/g, m => `\`${' '.repeat(m.length - 2)}\``)
  const sels = selectors(expr)
  let from = 0
  sels.forEach((sel, i) => {
    const at = expr.indexOf(`{${sel}}`, from) + sel.length + 2
    from = at
    const next = i + 1 < sels.length ? expr.indexOf(`{${sels[i + 1]}}`, at) : expr.length
    const range = blank.indexOf('[', at)
    const end = range >= 0 && range < next ? range : next
    if (ticks.slice(at, end).split('| session_id!~"$sample"').length !== 2) out.push(`no sample matcher, or two, in the pipeline of {${sel}}`)
  })
  return out
}

test('every Loki selector holds only what the cloud indexes, the machine, and the engine by its family', () => {
  let count = 0
  for (const { d } of all()) {
    // the PROBE alone asks no store: it has no selector to refuse
    for (const { p, t } of targets(d).filter(x => storeOf(x.t) === 'loki' && x.t.spec.expr !== PROBE)) {
      assert.ok(selectors(t.spec.expr).length > 0, `${p.title}: ${t.spec.expr}`)
      count += selectors(t.spec.expr).length
      assert.deepEqual(lokiWrong(t.spec.expr), [], `${d.name} ${p.title} ${t.refId}`)
      if (d.name !== 'skyggn-session' && !isMark(d, p)) assert.deepEqual(sessionAfter(t.spec.expr), [], `${d.name} ${p.title} ${t.refId}`)
      // what a selector held of event_name is a filter right after it
      assert.doesNotMatch(t.spec.expr, /event_name(?:=~|!~|!=|=)"[^"]*"\s*[,}]/, `${d.name} ${p.title} ${t.refId}`)
    }
  }
  assert.ok(count > 60, String(count))
})

test('every counter and point the engine and skyggn send is asked of the machine picked, and on the overview and usage of the session picked', () => {
  let count = 0
  let machineCount = 0
  for (const { d } of all()) {
    for (const { p, t } of targets(d).filter(x => storeOf(x.t) === 'prometheus')) {
      // the machine's own figures are no session's: they read job="machine" of the machine picked,
      // each machine apart
      if (isMachine(d, p)) {
        assert.deepEqual(promWrong(t.spec.expr, 'machine'), [], `${p.title} ${t.refId}`)
        assert.deepEqual(machinesMixed(t.spec.expr), [], `${p.title} ${t.refId}`)
        assert.doesNotMatch(t.spec.expr, /\$session|\$sample/, `${p.title} ${t.refId}`)
        machineCount++
        continue
      }
      count++
      // the mark is asked of target_info, which has no session id: no session and no sample matcher
      assert.deepEqual(promWrong(t.spec.expr, isMark(d, p) ? 'mark' : d.name), [], `${d.name} ${p.title} ${t.refId}`)
    }
    // the session picker lists the machine's sessions; the machine picker lists every machine
    const session = varOf(d, 'session')
    assert.deepEqual(promWrong(variableQuery(session), 'picker'), [], d.name)
    const machine = varOf(d, 'machine')
    assert.doesNotMatch(variableQuery(machine), /\$machine/)
  }
  assert.ok(count > 10, String(count))
  // Memory's three, Load's three, GPU's three, GPU heat and power's two
  assert.equal(machineCount, 11)
  // the traces are asked by the session's id alone: it pins the thread, whatever machine sent it
  const asked = panel('skyggn-session', 'Asked you').queries[0].spec.query
  assert.doesNotMatch(asked, /machine|instance/)
})

test('the selector checks refuse what the cloud cannot read, however it is spelled, and take what it can', () => {
  assert.ok(!matchers('service_name=~".*"').some(cannotBeEmpty))
  assert.ok(!matchers('service_name!="x"').some(cannotBeEmpty))
  assert.ok(matchers('service_name=~"claude-code.*|skyggn"').some(cannotBeEmpty))
  assert.deepEqual(selectors('sum(count_over_time({a="b"} | x="{y}" | line_format `{{.z}}` [5m])) or {c=~"d"}'), ['a="b"', 'c=~"d"'])
  const ok = '{service_name="skyggn", service_instance_id=~"$machine"} | event_name="agent" | session_id=~"$session"'
  assert.deepEqual(lokiWrong(ok), [])
  assert.deepEqual(sessionAfter(ok), [])
  // event_name in the selector: plain, with no space, first, with spaces round its operator, in backticks, as a regex
  for (const sel of ['service_name="skyggn", event_name="agent", service_instance_id=~"$machine"', 'service_name="skyggn",event_name="agent",service_instance_id=~"$machine"', 'event_name="agent", service_name="skyggn", service_instance_id=~"$machine"', 'service_name="skyggn", event_name = "agent", service_instance_id=~"$machine"', 'service_name="skyggn", event_name=`agent`, service_instance_id=~"$machine"', 'service_name="skyggn", service_instance_id=~"$machine", event_name=~"agent|api_request"']) {
    assert.ok(lokiWrong(`count_over_time({${sel}} [5m])`).includes('event_name in a selector'), sel)
  }
  // valid: event_name after the selector, in by(), in a template, in a line filter
  for (const q of [`${ok} | event_name=~"agent|api_error"`, `sum by (event_name) (count_over_time(${ok} [5m]))`, `${ok} | line_format \`{{.event_name}}\``, `${ok} |= "event_name"`]) assert.deepEqual(lokiWrong(q), [], q)
  // another label in a selector, and a selector that can be empty
  assert.deepEqual(lokiWrong('{service_name="skyggn", service_instance_id=~"$machine", session_id="s"}'), ['session_id in a selector'])
  assert.deepEqual(lokiWrong('{service_instance_id=~".*"}'), ['no service_name that cannot be empty: {service_instance_id=~".*"}', 'no machine: {service_instance_id=~".*"}'])
  // the machine: missing, by equality, by another variable
  for (const m of ['', ', service_instance_id="$machine"', ', service_instance_id=~"$host"', ', service_instance_id=~".*"']) {
    assert.ok(lokiWrong(`{service_name="skyggn"${m}}`).some(x => x.startsWith('no machine')), m)
  }
  // the engine: an exact name, a regex of the name alone, the family cut short; valid: the family, with skyggn beside it
  for (const v of ['="claude-code"', '=~"claude-code"', '=~"claude-code|skyggn"', '=~"claude-code-desktop"']) {
    assert.ok(lokiWrong(`{service_name${v}, service_instance_id=~"$machine"}`).some(x => x.startsWith("not the engine's family")), v)
  }
  for (const v of ['=~"claude-code.*"', '=~"claude-code.*|skyggn"', '="skyggn"']) assert.deepEqual(lokiWrong(`{service_name${v}, service_instance_id=~"$machine"}`), [], v)
  // the session: missing, after the pipeline, spelled with a space; valid: after the event_name filter
  assert.deepEqual(sessionAfter('{service_name="skyggn", service_instance_id=~"$machine"} | session_id!~"$sample"'), ['no session matcher after {service_name="skyggn", service_instance_id=~"$machine"}'])
  assert.equal(sessionAfter('{service_name="skyggn", service_instance_id=~"$machine"} | x="1" | session_id=~"$session"').length, 1)
  assert.equal(sessionAfter('{service_name="skyggn", service_instance_id=~"$machine"} | session_id =~ "$session"').length, 1)
  // PromQL: a counter without the machine, or (overview, usage) without the session; valid: the session dashboard's exact one
  const S = ', session_id!~"$sample"'
  assert.deepEqual(promWrong(`sum(x{session_id=~"$session"${S}})`, 'skyggn-usage'), ['x without the machine'])
  assert.deepEqual(promWrong(`sum(x{instance=~"$machine"${S}})`, 'skyggn-usage'), ['x without the session'])
  assert.deepEqual(promWrong(`sum(x{instance="$machine", session_id=~"$session"${S}})`, 'skyggn-usage'), ['x without the machine'])
  assert.deepEqual(promWrong(`sum(x{instance=~"$machine", session_id="$session"${S}})`, 'skyggn-session'), [])
  // the session dashboard's one session, on every selector: missing, or written as the overview's
  assert.deepEqual(promWrong(`sum(x{instance=~"$machine"${S}})`, 'skyggn-session'), ['x without the session'])
  assert.deepEqual(promWrong(`sum(x{instance=~"$machine", session_id=~"$session"${S}})`, 'skyggn-session'), ['x without the session'])
  // planted, each added to a valid counter: a counter or skyggn's point with no selector, spelled with
  // spaces, after a function, in another family member; named by __name__ alone or beside a name; a
  // selector with no name; the sample matcher on one selector of two
  const GOOD = `sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session"${S}}[$__range] anchored))`
  const planted = {
    [`${GOOD} - sum(claude_code_token_usage_tokens_total)`]: ['claude_code_token_usage_tokens_total with no selector'],
    [`${GOOD} * on() group_left count(skyggn_session_info)`]: ['skyggn_session_info with no selector'],
    [`${GOOD} / count( skyggn_session_info [5m] )`]: ['skyggn_session_info with no selector'],
    [`${GOOD} - sum(claude_code_lines_of_code_count_total offset 1h)`]: ['claude_code_lines_of_code_count_total with no selector'],
    [`${GOOD} - sum({__name__="claude_code_token_usage_tokens_total", instance=~"$machine", session_id=~"$session"${S}})`]: ['a selector with no metric name: {__name__="claude_code_token_usage_tokens_total", instance=~"$machine", session_id=~"$session", session_id!~"$sample"}', '{__name__="claude_code_token_usage_tokens_total", instance=~"$machine", session_id=~"$session", session_id!~"$sample"} names its metric by __name__'],
    [`${GOOD} - sum({ __name__ =~ "claude_code_.*" })`]: ['a selector with no metric name: { __name__ =~ "claude_code_.*" }', '{ __name__ =~ "claude_code_.*" } names its metric by __name__', '{ __name__ =~ "claude_code_.*" } without the machine', '{ __name__ =~ "claude_code_.*" } without the sample matcher', '{ __name__ =~ "claude_code_.*" } without the session'],
    [`${GOOD} - sum(x{__name__!="y", instance=~"$machine", session_id=~"$session"${S}})`]: ['x names its metric by __name__'],
    [`${GOOD} - sum(skyggn_session_info{instance=~"$machine", session_id=~"$session"})`]: ['skyggn_session_info without the sample matcher'],
    [`${GOOD} - sum(skyggn_session_info {instance=~"$machine"${S}})`]: ['skyggn_session_info without the session'],
  }
  for (const [expr, want] of Object.entries(planted)) assert.deepEqual(promWrong(expr, 'skyggn-usage'), want, expr)
  // valid: the good counter alone; a name in a by(), on(), group_left() or a label_replace's strings;
  // a brace or a name inside a quoted string; the picker with no session matcher
  for (const expr of [GOOD, `sum by (claude_code_x) (${GOOD.slice(4, -1)})`, `label_replace(${GOOD}, "a", "claude_code_token_usage_tokens_total{b}", "c", "(.+)")`,
    `${GOOD} * on(session_id) group_left(skyggn_session_info) ${GOOD}`]) assert.deepEqual(promWrong(expr, 'skyggn-usage'), [], expr)
  assert.deepEqual(promWrong('timestamp(skyggn_session_info{instance=~"$machine", session_id!~"$sample"})', 'picker'), [])
  // the mark: valid with the machine alone; planted, the sample matcher, a session, no machine
  const MARK = 'max by (instance, skyggn_share) (timestamp(target_info{instance=~"$machine", skyggn_share!=""}))'
  assert.deepEqual(promWrong(MARK, 'mark'), [])
  assert.deepEqual(promWrong(MARK.replace('skyggn_share!=""', `skyggn_share!=""${S}`), 'mark'), ['target_info asks a session id, and target_info has none'])
  assert.deepEqual(promWrong(MARK.replace('skyggn_share!=""', 'skyggn_share!="", session_id=~"$session"'), 'mark'), ['target_info asks a session id, and target_info has none'])
  assert.deepEqual(promWrong(MARK.replace('instance=~"$machine", ', ''), 'mark'), ['target_info without the machine'])
  // the machine's own figures: valid with job="machine" and the machine picked; planted, no machine,
  // the machine by equality, no job, a session, the sample matcher
  const MACHINE_Q = 'max by (instance) (last_over_time(node_load1{instance=~"$machine", job="machine"}[1m]))'
  assert.deepEqual(promWrong(MACHINE_Q, 'machine'), [])
  assert.deepEqual(promWrong(MACHINE_Q.replace('instance=~"$machine", ', ''), 'machine'), ['node_load1 without the machine'])
  assert.deepEqual(promWrong(MACHINE_Q.replace('instance=~', 'instance='), 'machine'), ['node_load1 without the machine'])
  assert.deepEqual(promWrong(MACHINE_Q.replace(', job="machine"', ''), 'machine'), ['node_load1 without job="machine"'])
  assert.deepEqual(promWrong(MACHINE_Q.replace('job="machine"', 'job="machine", session_id=~"$session"'), 'machine'), ['node_load1 asks a session id, and the machine\'s figures have none'])
  assert.deepEqual(promWrong(MACHINE_Q.replace('job="machine"', `job="machine"${S}`), 'machine'), ['node_load1 asks a session id, and the machine\'s figures have none'])
  // each machine apart: by (instance) on every aggregation, however spaced; planted, an aggregation
  // over every machine, by another label, by instance and another, without instance
  assert.deepEqual(machinesMixed(MACHINE_Q), [])
  assert.deepEqual(machinesMixed('last_over_time(hw_power_watts{instance=~"$machine", job="machine"}[1m])'), [])
  assert.deepEqual(machinesMixed('sum by(instance)(a) - sum  by ( instance ) (b) or max_over_time(c[1m])'), [])
  assert.deepEqual(machinesMixed('sum(a) - sum by (instance) (b)'), ['sum'])
  assert.deepEqual(machinesMixed('max by (job) (a)'), ['max by (job)'])
  assert.deepEqual(machinesMixed('sum by (instance, state) (a)'), ['sum by (instance, state)'])
  assert.deepEqual(machinesMixed('sum without (instance) (a)'), ['sum without (instance)'])
  assert.deepEqual(machinesMixed('label_replace(a, "b", "sum(x)", "c", "(.+)")'), [])
  // Loki: the sample matcher placed after each selector, not counted over the whole text
  const L = '{service_name=~"claude-code.*", service_instance_id=~"$machine"} | event_name="api_request" | session_id=~"$session"'
  const one = `sum(count_over_time(${L} | session_id!~"$sample" [$__range]))`
  assert.deepEqual(sampleAfter(one), [])
  assert.deepEqual(sampleAfter(`${one} / ${one}`), [])
  assert.deepEqual(sampleAfter(`${L} | session_id!~"$sample" | line_format \`{{.a}}\``), [])
  // planted: both after the first and none after the second; one after the range; one in a template;
  // none at all
  const second = `{service_name="skyggn", service_instance_id=~"$machine"} | session_id=~"$session"`
  assert.deepEqual(sampleAfter(`sum(count_over_time(${L} | session_id!~"$sample" | session_id!~"$sample" [$__range])) / sum(count_over_time(${second} [$__range]))`),
    [`no sample matcher, or two, in the pipeline of {service_name=~"claude-code.*", service_instance_id=~"$machine"}`, 'no sample matcher, or two, in the pipeline of {service_name="skyggn", service_instance_id=~"$machine"}'])
  assert.equal(sampleAfter(`sum(count_over_time(${L} [$__range])) | session_id!~"$sample"`).length, 1)
  assert.equal(sampleAfter(`${L} | label_format x=\`| session_id!~"$sample"\``).length, 1)
  assert.equal(sampleAfter(L).length, 1)
})

test('every query carries the sample matcher, once for each selector', () => {
  for (const { d } of all()) {
    for (const { p, t } of targets(d)) {
      const q = queryOf(t)
      // the machine is no session's: its figures read job="machine" of the machine picked
      if (isMachine(d, p)) {
        assert.match(q, /\{instance=~"\$machine", job="machine"/, `${p.title} ${t.refId}`)
        assert.doesNotMatch(q, /\$sample|claude_code_|session_id/, `${p.title} ${t.refId}`)
        continue
      }
      if (t.group === 'loki') {
        const n = q.split('| session_id!~"$sample"').length - 1
        assert.equal(n, selectors(q).length, `${d.name} ${p.title} ${t.refId}`)
        // and each in its own selector's pipeline
        assert.deepEqual(sampleAfter(q), [], `${d.name} ${p.title} ${t.refId}`)
      } else if (t.group === 'prometheus') {
        // every selector, of the engine's counters and of skyggn's point, and none of their names bare
        const { sels, unselected } = promSelectors(q)
        assert.ok(sels.length > 0, q)
        assert.deepEqual(unselected, [], `${d.name} ${p.title} ${t.refId}`)
        // the mark's target_info alone, by name: it has no session id, so it takes no sample matcher
        if (isMark(d, p) && t.refId === 'A') {
          assert.deepEqual(sels.map(x => x.name), ['target_info'], q)
          assert.ok(!matchers(sels[0].body).some(m => m.label === 'session_id'), q)
          continue
        }
        for (const { name, body } of sels) assert.ok(matchers(body).some(m => m.label === 'session_id' && m.op === '!~' && m.value === '$sample'), `${p.title}: ${name}{${body}}`)
      } else {
        assert.ok(q.includes('span.session.id !~ "$sample"'), `${p.title}: ${q}`)
      }
    }
    for (const v of vars(d).filter(v => v.kind === 'QueryVariable')) assert.ok(variableQuery(v).includes('session_id!~"$sample"'), v.name)
  }
})

test('the session dashboard reads one session', () => {
  const d = byUid('skyggn-session')
  const v = varOf(d, 'session')
  assert.equal(v.kind, 'QueryVariable')
  assert.equal(v.spec.refresh, 'onTimeRangeChanged', 'its list follows the time range')
  assert.ok(!v.spec.includeAll && !v.spec.multi)
  for (const { p, t } of targets(d)) {
    const q = queryOf(t)
    if (t.group === 'loki') assert.equal(q.split('| session_id="$session"').length - 1, selectors(q).length, `${p.title} ${t.refId}`)
    else if (t.group === 'prometheus') assert.ok(q.includes('session_id="$session"'), p.title)
    else assert.ok(q.includes('span.session.id = "$session"'), p.title)
  }
  assert.equal(panelsOf(d).find(p => p.title === 'Agents over time').kind, 'state-timeline')
})

// The session picker, one text on the three dashboards. Prometheus answers it at
// the end of the dashboard's range:
// - every session with a point of skyggn_session_info in the range, of the machine picked: the newest
//   point's time of each series, from the points in the last five minutes as they are and from a step
//   a minute over the range, those before the range left out;
// - two labels kept, pick (the point's session_pick where it was sent, else its session_id: the
//   second label_replace writes it only where session_pick is not empty) and session_id;
// - each id once, under its newest point, and the newest first (sort_desc of that time), which the
//   menu keeps with its sort disabled.
const PICKER_POINT = 'skyggn_session_info{instance=~"$machine", session_id!~"$sample"}'
const PICKER_QUERY = `query_result(sort_desc(topk by (session_id) (1, max by (session_id, pick) (label_replace(label_replace((timestamp(${PICKER_POINT}) or max_over_time(timestamp(${PICKER_POINT})[$__range:1m])) >= time() - $__range_s, "pick", "$1", "session_id", "(.+)"), "pick", "$1", "session_pick", "(.+)")))))`
// The menu's text is the pick (the start, the project and the id's first eight, or the first eight
// alone where no pick was sent; a sample keeps its prefix and eight more); its value the whole id.
const PICKER_RE = /^(?=.*(?:\{|",)session_id="(?<value>[^"]+)")(?=.*(?:\{|",)pick="(?<text>(?:.* \| )?(?=\k<value>")(?:sample-)?[^"]{1,8}))/
// The text Grafana 13's Prometheus variable makes of a query_result series: each label as `k="v"`
// unescaped in the answer's order (Prometheus sorts them by name), then the value and the time in ms.
const textOf = (labels, reverse = false) => {
  const keys = Object.keys(labels).sort()
  return `{${(reverse ? keys.reverse() : keys).map(k => `${k}="${labels[k]}"`).join(',')}} 1795467000 1795467000000`
}
// What the query keeps of a point's labels: its pick where sent, else its id, and the id.
const answerOf = point => ({ pick: point.session_pick || point.session_id, session_id: point.session_id })
const PICK_ID = '0b1c2d3e-0000-4000-8000-000000000001'
const PICK_SAMPLE = 'sample-12345678-aaaa-4bbb-accc-0123456789ab'
// Seven made-up cases the picker's regex is held to: [what, the labels answered, the text offered, the value set].
const PICKS = [
  ['local, pick sent', { pick: `2026-11-24 09:05 shop | ${PICK_ID}`, session_id: PICK_ID }, '2026-11-24 09:05 shop | 0b1c2d3e', PICK_ID],
  ['cloud, no pick sent', { pick: PICK_ID, session_id: PICK_ID }, '0b1c2d3e', PICK_ID],
  ['labels the other way round', { pick: PICK_ID, session_id: PICK_ID, reverse: true }, '0b1c2d3e', PICK_ID],
  ['sample, no pick sent', { pick: PICK_SAMPLE, session_id: PICK_SAMPLE }, 'sample-12345678', PICK_SAMPLE],
  ['project with a bar and a quote', { pick: `2026-11-23 21:00 say "hi" | a | ${PICK_ID}`, session_id: PICK_ID }, '2026-11-23 21:00 say "hi" | a | 0b1c2d3e', PICK_ID],
  ['a pick that does not end with the id', { pick: '2026-11-23 21:00 x | ffffffff-0000-4000-8000-000000000009', session_id: PICK_ID }, undefined, undefined],
  ['no pick label at all', { session_id: PICK_ID }, undefined, undefined],
]
// A picker opens with no value chosen when it has no current, an empty one, or one whose text and
// value are each null, empty or left out, and nothing else: Grafana then opens it on the first
// session offered.
const blank = x => x === undefined || x === null || x === ''
function noneChosen(current) {
  if (current === undefined) return true
  if (current === null || typeof current !== 'object' || Array.isArray(current)) return false
  return Object.keys(current).every(k => k === 'text' || k === 'value') && blank(current.text) && blank(current.value)
}
// What is wrong with a dashboard's session picker (a variable as the reader gives it): each a few words.
function pickerWrong(v, uid) {
  const out = []
  const s = v.spec
  const q = v.query?.spec
  if (v.kind !== 'QueryVariable' || q?.qryType !== 3) out.push('not a query result')
  if (q?.query !== PICKER_QUERY) out.push('another query')
  if (s.definition !== q?.query) out.push('another definition')
  if (s.refresh !== 'onTimeRangeChanged') out.push('not asked again with the range')
  if (s.sort !== 'disabled') out.push(`sort ${s.sort}, not the answer's order`)
  if (s.multi) out.push('multi')
  const one = uid === 'skyggn-session'
  if (one && (s.includeAll || s.allowCustomValue !== true || !noneChosen(s.current))) out.push('the session dashboard opens on one session, the first offered, and takes one from a link')
  if (!one && (!s.includeAll || s.allValue !== '.*' || s.current?.value !== '$__all')) out.push('All by default')
  let re
  try { re = new RegExp(s.regex.replace(/^\/|\/$/g, '')) } catch { return [...out, 'no regex'] }
  for (const [what, { reverse, ...labels }, text, value] of PICKS) {
    const g = re.exec(textOf(labels, reverse))?.groups
    if (g?.text !== text || g?.value !== value) out.push(`${what}: ${JSON.stringify([g?.text, g?.value])}`)
  }
  return out
}

test("the session picker lists the machine's sessions with a point in the range, the one at work most recently first, by pick where sent and else by id", () => {
  for (const { d } of all()) {
    const v = varOf(d, 'session')
    assert.deepEqual(pickerWrong(v, d.name), [], d.name)
    // a metric, not lines: Loki reads a field's values from only the newest hundred or so lines, so
    // one busy session crowded others out, and a session's own record fell out of short ranges
    assert.deepEqual([v.query.group, v.query.datasource], ['prometheus', { name: SOURCES.prometheus }])
    // Grafana reads query_result( … ) on one line only
    assert.match(v.query.spec.query, /^query_result\([^\n]+\)$/)
    assert.equal(v.spec.regex, `/${PICKER_RE.source}/`)
  }
  // what Prometheus keeps of a point: the pick where sent, else the id
  assert.deepEqual(answerOf({ session_id: 's', session_pick: '2026-01-02 03:04 p | s', project: 'p' }), { pick: '2026-01-02 03:04 p | s', session_id: 's' })
  assert.deepEqual(answerOf({ session_id: 's' }), { pick: 's', session_id: 's' })
  // a project holding a label's text, at no boundary or after a comma alone, gives the real id; one
  // holding a quote and a comma can fake a boundary, and then the session is shown short or not
  // offered, never offered under another id
  const re = new RegExp(varOf(byUid('skyggn-session'), 'session').spec.regex.slice(1, -1))
  for (const project of ['x session_id="evil"', 'a,session_id="evil"', 'x pick="evil | 12345678"', 'q",session_id="evil', 'q",session_id="evil",x="', 'q",pick="evil', 'line\nbreak']) {
    for (const reverse of [false, true]) {
      const g = re.exec(textOf({ pick: `2026-11-24 09:05 ${project} | ${PICK_ID}`, session_id: PICK_ID }, reverse))?.groups
      assert.ok(!g || g.value === PICK_ID, `${project} ${reverse}`)
    }
  }
  assert.equal(re.exec(textOf({ pick: `2026-11-24 09:05 x session_id="evil" | ${PICK_ID}`, session_id: PICK_ID }))?.groups.value, PICK_ID)
})

test('the picker check refuses a menu that reorders, reads session_pick alone, or opens otherwise', () => {
  const session = varOf(byUid('skyggn-session'), 'session')
  const overview = varOf(byUid('skyggn-overview'), 'session')
  // a picker with some of its spec changed
  const set = (v, change) => ({ ...v, spec: { ...v.spec, ...change } })
  // planted: sorted by text, newest start first, which puts a session with no pick by its id among
  // the dates; sorted by text the other way; by number
  for (const sort of ['alphabeticalDesc', 'alphabeticalAsc', 'numericalDesc']) assert.deepEqual(pickerWrong(set(session, { sort }), 'skyggn-session'), [`sort ${sort}, not the answer's order`])
  // planted: a regex that reads session_pick alone: a point with none is not offered
  const pickOnly = '/^(?=.*(?:\\{|",)session_id="(?<value>[^"]+)")(?=.*(?:\\{|",)session_pick="(?<text>.* \\| (?=\\k<value>")(?:sample-)?[^"]{1,8}))/'
  assert.ok(pickerWrong(set(session, { regex: pickOnly }), 'skyggn-session').some(x => x.startsWith('cloud, no pick sent')))
  // planted: a query that keeps no pick and reads every machine
  assert.ok(pickerWrong({ ...session, query: { ...session.query, spec: { ...session.query.spec, query: 'query_result(topk by (session_id) (1, timestamp(skyggn_session_info{session_id!~"$sample"})))' } } }, 'skyggn-session').includes('another query'))
  // planted: asked again only on load; the overview with no All, the session dashboard with All
  assert.deepEqual(pickerWrong(set(session, { refresh: 'onDashboardLoad' }), 'skyggn-session'), ['not asked again with the range'])
  assert.deepEqual(pickerWrong(set(overview, { includeAll: false }), 'skyggn-overview'), ['All by default'])
  assert.equal(pickerWrong(set(session, { includeAll: true }), 'skyggn-session').length, 1)
  // planted: the session dashboard opening on a value chosen, however it is written
  const opensOn = 'the session dashboard opens on one session, the first offered, and takes one from a link'
  for (const current of [
    { text: 'All', value: '$__all' },
    { text: '0b1c2d3e', value: PICK_ID },
    { value: PICK_ID },
    { text: '', value: PICK_ID },
    { text: '0b1c2d3e', value: '' },
    { text: null, value: [PICK_ID] },
    { text: [], value: [] },
    { text: '', value: '', selected: true },
    null,
    [],
    '',
  ]) assert.deepEqual(pickerWrong(set(session, { current }), 'skyggn-session'), [opensOn], JSON.stringify(current))
  // valid: no current, an empty one, text and value null or empty, each alone
  for (const current of [undefined, {}, { text: null, value: null }, { text: '', value: '' }, { text: null, value: '' }, { text: '' }]) {
    assert.deepEqual(pickerWrong(set(session, { current }), 'skyggn-session'), [], JSON.stringify(current))
  }
  // valid: each dashboard's own
  assert.deepEqual(pickerWrong(session, 'skyggn-session'), [])
  assert.deepEqual(pickerWrong(overview, 'skyggn-overview'), [])
})

test("the machine picker lists each forwarding machine's label, All by default, and All takes in one sent with none", () => {
  for (const { d } of all()) {
    const v = varOf(d, 'machine')
    assert.equal(v.spec.label, 'Machine')
    assert.equal(v.kind, 'QueryVariable')
    assert.equal(variableQuery(v), 'label_values(claude_code_token_usage_tokens_total{session_id!~"$sample"}, instance)')
    assert.equal(v.spec.definition, variableQuery(v))
    assert.equal(v.spec.refresh, 'onTimeRangeChanged')
    assert.equal(v.spec.sort, 'alphabeticalAsc')
    assert.deepEqual([v.spec.includeAll, v.spec.allValue, v.spec.multi, v.spec.current], [true, '.*', false, { text: 'All', value: '$__all' }], d.name)
    // .* matches an empty label too: a series or stream with no machine label is in All
    assert.ok(new RegExp(`^(?:${v.spec.allValue})$`).test(''))
  }
})

test("session_pick is named once on each dashboard, in its picker's query, and Loki reads it nowhere", () => {
  for (const { d } of all()) {
    for (const v of vars(d)) assert.notEqual(v.query?.group === 'loki' && v.query.spec.type, 2, `${d.name} ${v.name} reads a detected field`)
    const v = varOf(d, 'session')
    const { query, definition, ...rest } = v.spec
    assert.equal(query.spec.query.split('session_pick').length - 1, 1, d.name)
    assert.equal(definition, query.spec.query)
    assert.ok(!JSON.stringify({ ...d, spec: { ...d.spec, variables: d.spec.variables.filter(x => x.spec.name !== 'session') } }).includes('session_pick'), d.name)
    assert.ok(!JSON.stringify(rest).includes('session_pick'), `${d.name}: not in the regex`)
  }
})

// What is wrong with a board's layout, in the reader's own line: a layout that is not one GridLayout
// (rows, tabs), an item that is not a GridLayoutItem, an element in no item or in two, an element that
// is not a Panel (a library panel). Every test reads the panels through the reader, so a panel the
// layout holds where the reader does not look would pass them unread; the reader refuses it instead.
const layoutWrong = d => { try { panelsOf(d); return [] } catch (e) { return [e.message] } }

test('the layout is a GridLayout: every panel is an element placed once by its own item, where every test reads it', () => {
  for (const { d } of four()) {
    assert.deepEqual(layoutWrong(d), [], d.name)
    // every element is read, and every query of every element
    assert.equal(panelsOf(d).length, Object.keys(d.spec.elements).length, d.name)
    assert.equal(targets(d).length, Object.values(d.spec.elements).flatMap(e => rawQueries(e.spec)).length, d.name)
  }
  // planted, each alone: the panels in a row, collapsed or open (v2's RowsLayout, each row holding a
  // grid); in tabs; a panel with a variable no menu fills in no item, then placed; a library panel
  const usage = () => structuredClone(byUid('skyggn-usage'))
  const inRows = collapse => { const d = usage(); d.spec.layout = { kind: 'RowsLayout', spec: { rows: [{ kind: 'RowsLayoutRow', spec: { title: 'More', collapse, layout: d.spec.layout } }] } }; return layoutWrong(d) }
  for (const collapse of [true, false]) assert.deepEqual(inRows(collapse), ['skyggn-usage: the layout is "RowsLayout", not a GridLayout'], String(collapse))
  const tabs = usage()
  tabs.spec.layout = { kind: 'TabsLayout', spec: { tabs: [{ kind: 'TabsLayoutTab', spec: { title: 'More', layout: tabs.spec.layout } }] } }
  assert.deepEqual(layoutWrong(tabs), ['skyggn-usage: the layout is "TabsLayout", not a GridLayout'])
  const d = usage()
  const inner = structuredClone(d.spec.elements['panel-25'])
  Object.assign(inner.spec, { id: 40, title: 'Hidden' })
  rawQueries(inner.spec)[0].spec.expr = rawQueries(inner.spec)[0].spec.expr.replace('$session', '$project')
  d.spec.elements['panel-40'] = inner
  assert.deepEqual(layoutWrong(d), ['skyggn-usage: panel-40 is in no layout item'])
  d.spec.layout.spec.items.push({ kind: 'GridLayoutItem', spec: { x: 0, y: 500, width: 24, height: 6, element: { kind: 'ElementReference', name: 'panel-40' } } })
  assert.deepEqual(layoutWrong(d), [])
  // placed, it is read, and its query by every rule that reads queries
  assert.ok(targets(d).some(({ p, t }) => p.id === 40 && t.spec.expr.includes('$project')))
  d.spec.layout.spec.items.push(structuredClone(d.spec.layout.spec.items.at(-1)))
  assert.deepEqual(layoutWrong(d), ['skyggn-usage: panel-40 is placed twice'])
  const library = usage()
  library.spec.elements['panel-25'] = { kind: 'LibraryPanel', spec: { id: 25, title: 'Big writes', libraryPanel: { uid: 'made-up', name: 'Big writes' } } }
  assert.deepEqual(layoutWrong(library), ['skyggn-usage: panel-25 is "LibraryPanel", not a Panel'])
  // planted, each alone: an item of another kind; an item naming no element, or one of another kind;
  // an item that repeats its panel for each value of a picker
  const item = edit => { const c = usage(); edit(c.spec.layout.spec.items[0]); return layoutWrong(c) }
  assert.deepEqual(item(i => { i.kind = 'AutoGridLayoutItem' }), ['skyggn-usage: layout item 1 is "AutoGridLayoutItem", not a GridLayoutItem'])
  assert.deepEqual(item(i => { delete i.spec.element }), ['skyggn-usage: layout item 1 names no element'])
  assert.deepEqual(item(i => { delete i.spec.element.name }), ['skyggn-usage: layout item 1 names no element'])
  assert.deepEqual(item(i => { i.spec.element.kind = 'PanelReference' }), ['skyggn-usage: layout item 1\'s element is "PanelReference", not an ElementReference'])
  assert.deepEqual(item(i => { i.spec.repeat = { mode: 'variable', value: 'machine' } }), ['skyggn-usage: layout item 1\'s spec holds repeat; it may hold x, y, width, height, element alone'])
  // valid: the dashboard as it is; its items in another order
  assert.deepEqual(layoutWrong(byUid('skyggn-usage')), [])
  const reordered = usage()
  reordered.spec.layout.spec.items.reverse()
  assert.deepEqual(layoutWrong(reordered), [])
})

// Grafana sends no hidden query and runs no disabled transformation, while every check here sends or
// reads each query and transformation of the files: so the files hold neither, read from their own
// keys (the reader refuses both as well).
const offWrong = d => Object.entries(d.spec.elements).flatMap(([key, e]) => [
  ...(e.spec.data?.spec?.queries ?? []).filter(q => q.spec?.hidden !== undefined && q.spec.hidden !== false).map(q => `${d.name} ${key} ${q.spec.refId}: hidden`),
  ...(e.spec.data?.spec?.transformations ?? []).filter(x => x.spec?.disabled !== undefined && x.spec.disabled !== false).map(x => `${d.name} ${key} ${x.group}: disabled`),
])

test('no query is hidden and no transformation is disabled, in the files as written', () => {
  for (const { d } of four()) assert.deepEqual(offWrong(d), [], d.name)
  // the files hold queries and transformations for this to read, each query's hidden written false
  const raw = four().flatMap(({ d }) => Object.values(d.spec.elements).map(e => e.spec.data.spec))
  assert.ok(raw.flatMap(s => s.queries).length > 100 && raw.flatMap(s => s.transformations).length > 100)
  assert.ok(raw.flatMap(s => s.queries).every(q => q.spec.hidden === false))
  // planted, each alone: the overview's first query hidden; a transformation disabled; either written as a word
  const overview = () => structuredClone(byUid('skyggn-overview'))
  const hidden = overview()
  elementOf(hidden, 1).data.spec.queries[0].spec.hidden = true
  assert.deepEqual(offWrong(hidden), ['skyggn-overview panel-1 A: hidden'])
  assert.deepEqual(layoutWrong(hidden), ['skyggn-overview: panel-1\'s data.spec.queries[0] is hidden (true): Grafana sends no hidden query, and the reader takes none'])
  // the first panel with a transformation, by its element's key
  const firstX = d => Object.entries(d.spec.elements).find(([, e]) => e.spec.data.spec.transformations.length)
  const disabled = overview()
  const [key, e] = firstX(disabled)
  const x = e.spec.data.spec.transformations[0]
  x.spec.disabled = true
  assert.deepEqual(offWrong(disabled), [`skyggn-overview ${key} ${x.group}: disabled`])
  assert.equal(layoutWrong(disabled)[0], `skyggn-overview: ${key}'s data.spec.transformations[0] is disabled (true): Grafana runs no disabled transformation, and the reader takes none`)
  const word = overview()
  elementOf(word, 1).data.spec.queries[0].spec.hidden = 'true'
  firstX(word)[1].spec.data.spec.transformations[0].spec.disabled = 'yes'
  assert.equal(offWrong(word).length, 2)
  // valid: a transformation's disabled written false
  const on = overview()
  firstX(on)[1].spec.data.spec.transformations[0].spec.disabled = false
  assert.deepEqual([offWrong(on), layoutWrong(on)], [[], []])
})

test('no panel id twice, and panels sit on the grid without overlapping', () => {
  for (const { d } of all()) {
    const ids = panelsOf(d).map(p => p.id)
    assert.equal(new Set(ids).size, ids.length, d.name)
    assert.ok(ids.every(id => Number.isInteger(id) && id > 0))
    const cells = new Set()
    for (const p of panelsOf(d)) {
      const { x, y, width: w, height: h } = p.place
      assert.ok(x >= 0 && w > 0 && x + w <= 24 && h > 0, `${p.title} fits 24 columns`)
      for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) {
        assert.ok(!cells.has(`${i},${j}`), `${d.name} ${p.title} overlaps at ${i},${j}`)
        cells.add(`${i},${j}`)
      }
    }
  }
})

const panel = (uid, title) => panelsOf(byUid(uid)).find(p => p.title === title && p.kind !== 'stat')
// the columns a table shows, in order: its last organize's names, renamed
function columns(p) {
  const org = p.transformations.findLast(x => x.group === 'organize' && x.filter?.options !== 'Z').options
  const hidden = new Set(p.fieldConfig.overrides.filter(o => o.properties.some(x => x.id === 'custom.hidden' && x.value)).map(o => o.matcher.options))
  const shown = Object.keys(org.indexByName ?? {}).filter(k => !org.excludeByName?.[k] && !hidden.has(org.renameByName?.[k] ?? k))
  return shown.sort((a, b) => org.indexByName[a] - org.indexByName[b]).map(k => org.renameByName?.[k] ?? k)
}

// --- the usage dashboard ---

const usage = () => byUid('skyggn-usage')
const usagePanel = id => panelsOf(usage()).find(p => p.id === id)
// The same records as the usage dashboard asks them: the machine and the session picked.
const RECORDS = '{service_name=~"claude-code.*", service_instance_id=~"$machine"} | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"'
const WHO = '| label_format who=`{{if hasPrefix "agent:" .query_source}}subagent{{else if or (eq .query_source "sdk") (hasPrefix "repl_main_thread" .query_source)}}main{{else}}other{{end}}`'
// Every unwrap takes the error filter as its very next stage, on every dashboard: one record whose
// field cannot be read (a cost, a token count, a time, a duration) drops only itself, not the panel.
const UNWRAPS = /\|\s*unwrap\s+([a-z0-9_]+(?:\([a-z0-9_.]+\))?)(.{0,24})/g
function unwrapsWrong(expr) {
  const out = []
  for (const m of expr.matchAll(UNWRAPS)) if (!/^\s*\|\s*__error__\s*=\s*""\s*[[|]/.test(m[2])) out.push(m[0])
  // an unwrap this reading cannot follow is wrong too, never passed unread
  const all = [...expr.matchAll(/\|\s*unwrap\b/g)].length
  if (all !== [...expr.matchAll(UNWRAPS)].length) out.push(`${all - [...expr.matchAll(UNWRAPS)].length} unwrap not read`)
  return out
}

test('a record whose number cannot be read is dropped, not the whole answer: every unwrap on every dashboard takes the error filter next', () => {
  let count = 0
  for (const { d } of all()) {
    for (const { p, t } of targets(d).filter(x => storeOf(x.t) === 'loki')) {
      assert.deepEqual(unwrapsWrong(t.spec.expr), [], `${d.name} ${p.title} ${t.refId}`)
      count += [...t.spec.expr.matchAll(/\|\s*unwrap\b/g)].length
    }
  }
  // every unwrap of the three dashboards, the times and durations of skyggn's records and the
  // engine's among them, and Groups sent's observed time: each one counted, not a kind of them
  assert.equal(count, 64)
  // planted, each alone: the filter left out (of a cost, of skyggn's own time), spelled with no space
  // before unwrap, put after the range, put before the unwrap, a label filter of another kind next
  assert.equal(unwrapsWrong('sum(sum_over_time({a="b"} | unwrap cost_usd [$__range]))').length, 1)
  assert.equal(unwrapsWrong('max(max_over_time({a="b"} | unwrap observed_timestamp [$__range]))').length, 1)
  assert.equal(unwrapsWrong('sum(sum_over_time({a="b"} |unwrap cost_usd [$__range]))').length, 1)
  assert.equal(unwrapsWrong('sum(sum_over_time({a="b"} | unwrap input_tokens [$__range]) | __error__="")').length, 1)
  assert.equal(unwrapsWrong('sum(sum_over_time({a="b"} | __error__="" | unwrap input_tokens [$__range]))').length, 1)
  assert.equal(unwrapsWrong('sum(sum_over_time({a="b"} | unwrap tokens | agent_id!="" [$__range]))').length, 1)
  assert.equal(unwrapsWrong('sum(sum_over_time({a="b"} | unwrap duration_seconds(duration) [$__range]))').length, 1)
  assert.deepEqual(unwrapsWrong('sum(sum_over_time({a="b"} | unwrap Cost | __error__="" [$__range]))'), ['1 unwrap not read'])
  // valid, each: spaced otherwise; a conversion; a filter after it; two unwraps in one query, each with its own
  assert.deepEqual(unwrapsWrong('sum(sum_over_time({a="b"} |  unwrap  cost_usd |__error__=""  [$__range]))'), [])
  assert.deepEqual(unwrapsWrong('sum(sum_over_time({a="b"} | unwrap duration_seconds(duration) | __error__="" [5m]))'), [])
  assert.deepEqual(unwrapsWrong('max(max_over_time({a="b"} | unwrap tokens | __error__="" | tokens!="" [1h]))'), [])
  assert.deepEqual(unwrapsWrong('max(max_over_time({a="b"} | unwrap x | __error__="" [1h])) - min(min_over_time({a="b"} | unwrap y | __error__="" [1h]))'), [])
  assert.equal(unwrapsWrong('max(max_over_time({a="b"} | unwrap x | __error__="" [1h])) - min(min_over_time({a="b"} | unwrap y [1h]))').length, 1)
})

// Every money figure comes from the api_request records, never the cost counter (its value can
// alternate between two spellings, each fall read as a reset); Cost by who reads skyggn's WHO (main,
// subagent, other). The cost counter's figures and the token counter's are put together nowhere.

// The panels that draw money: each reads the api_request records' cost_usd.
const COST_PANELS = { 'skyggn-overview': [6, 8, 9, 10], 'skyggn-session': [6, 8, 9, 12], 'skyggn-usage': [6, 10, 11, 13, 16, 18, 20, 21, 22, 23, 24, 26] }
// What a dashboard asks of the cost counter, and a money panel that reads no cost_usd.
function costWrong(d) {
  const out = []
  for (const { p, t } of targets(d)) if (/claude_code_cost_usage/.test(queryOf(t))) out.push(`${p.title} ${t.refId} reads the cost counter`)
  for (const p of panelsOf(d)) {
    const money = p.fieldConfig.defaults.unit === 'currencyUSD' || p.fieldConfig.overrides.some(o => o.properties.some(x => x.id === 'unit' && x.value === 'currencyUSD'))
    if (money !== (COST_PANELS[d.name] ?? []).includes(p.id)) out.push(`${p.title}: ${money ? 'money not listed' : 'no money unit'}`)
    if (money && !p.queries.some(t => /\| unwrap cost_usd\b/.test(queryOf(t)) || (/^\{/.test(queryOf(t)) && /api_request/.test(queryOf(t))))) out.push(`${p.title}: no cost_usd`)
  }
  return out
}

test('every money figure is the api_request records\' cost_usd, and nothing reads the cost counter', () => {
  for (const { d } of all()) assert.deepEqual(costWrong(d), [], d.name)
  // the stats, the bars over time and the gauges: Loki, by the same records
  for (const [uid, id] of [['skyggn-overview', 6], ['skyggn-overview', 8], ['skyggn-session', 6], ['skyggn-usage', 6], ['skyggn-usage', 10], ['skyggn-usage', 11]]) {
    const p = panelsOf(byUid(uid)).find(x => x.id === id)
    assert.deepEqual(asks(p), [`loki ${SOURCES.loki}`], `${uid} ${p.title}`)
    assert.equal(p.fieldConfig.defaults.unit, 'currencyUSD', `${uid} ${p.title}`)
    assert.match(chosen(p.queries[0].spec.expr), /\{service_name=~"claude-code\.\*", service_instance_id=~"\$machine"\} \| event_name="api_request" \| session_id=?~?"\$session" \| session_id!~"\$sample" .*\| unwrap cost_usd \| __error__="" \[\$__(range|interval)\]/, `${uid} ${p.title}`)
  }
  // by who: skyggn's WHO over the records, the bars a minute
  const who = usagePanel(10)
  assert.equal(who.queries[0].spec.expr, `sum by (who) (sum_over_time(${RECORDS} ${WHO} | keep who, cost_usd | unwrap cost_usd | __error__="" [$__interval]))`)
  assert.equal(who.queries[0].spec.legendFormat, '{{who}}')
  assert.equal(who.queries[0].spec.queryType, 'range')
  // planted: the counter on one stat; usage 11's unit taken out; valid: a token counter with anchored
  const planted = structuredClone(usage())
  panelsOf(planted).find(p => p.id === 6).queries[0].spec.expr = 'sum(increase(claude_code_cost_usage_USD_total{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range] anchored))'
  assert.deepEqual(costWrong(planted), [`${COST} A reads the cost counter`, `${COST}: no cost_usd`])
  const unitless = structuredClone(usage())
  delete panelsOf(unitless).find(p => p.id === 11).fieldConfig.defaults.unit
  assert.deepEqual(costWrong(unitless), ['Cost by model: no money unit'])
  const tokens = structuredClone(usage())
  panelsOf(tokens).find(p => p.id === 5).queries[0].spec.expr = 'sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine", session_id=~"$session", session_id!~"$sample"}[$__range] anchored))'
  assert.deepEqual(costWrong(tokens), [])
})

// --- the usage dashboard's figures from the records, and the session dashboard's run ---

// --- what each panel needs of a remote's groups ---

const CONTRACT = readContract(ROOT)
const GROUPS = groupsOf(CONTRACT).map(g => g.name)
// Every panel with a target and every picker that reads a store, by the map's id.
function needers(dashboards = four().map(x => x.d)) {
  const out = []
  for (const d of dashboards) {
    for (const p of panelsOf(d).filter(x => x.queries.length)) out.push({ id: `${d.name}/${p.title}${panelsOf(d).filter(x => x.title === p.title).length > 1 ? ` ${p.kind}` : ''}`, said: p.description })
    for (const v of vars(d)) if (v.kind === 'QueryVariable') out.push({ id: `${d.name}/$${v.name}`, said: v.spec.description })
  }
  return out
}
// A tail read back: { and, or, more }, each a list of groups; null when the text has none, or one
// spelled otherwise. The grammar: " Needs: <groups>." for what the panel needs to draw (a list ends
// with and; "any of a or b" for a read that draws from either; "<groups> and any of a or b" for
// both; "any group"), then " More with <groups>." for the groups it only shows more with.
const LIST = '[a-z]+(?:, [a-z]+)*(?: and [a-z]+)?'
const ORS = '[a-z]+(?:, [a-z]+)* or [a-z]+'
const TAIL_SAID = new RegExp(` Needs: (any group|(?:(${LIST}) and )?any of (${ORS})|(${LIST}))\\.(?: More with (${LIST})\\.)?$`)
function tailOf(text) {
  const m = String(text ?? '').match(TAIL_SAID)
  if (!m) return null
  const list = x => (x === undefined ? undefined : x.split(/, | and | or /))
  const need = m[1] === 'any group' ? { or: GROUPS.filter(g => !(CONTRACT.alone ?? []).includes(g)) } : { and: list(m[2] ?? m[4]), or: list(m[3]) }
  if (m[5]) need.more = list(m[5])
  const named = [...(need.and ?? []), ...(need.or ?? []), ...(need.more ?? [])]
  if (!named.every(g => GROUPS.includes(g)) || new Set(named).size !== named.length) return null
  return Object.fromEntries(Object.entries(need).filter(([, v]) => v))
}
// A need as its tail says it, each list in the contract's order: two needs are the same when they
// say the same.
const inOrder = list => list && GROUPS.filter(g => list.includes(g))
const said = n => needsText(Object.fromEntries(['and', 'or', 'more'].filter(k => n[k]?.length).map(k => [k, inOrder(n[k])])), CONTRACT)
const sameNeed = (a, b) => Boolean(a && b) && said(a) === said(b)
// What a description says of its needs that the map does not: no tail, a tail of other groups, the
// word Needs said again before it.
function needsWrong(text, id, map = PANEL_NEEDS) {
  const want = map[id]
  if (!want) return [`${id}: in no entry of the map`]
  const tail = tailOf(text)
  if (!tail) return [`${id}: no Needs tail, the map says ${needsText(want, CONTRACT)}`]
  if (!sameNeed(tail, want)) return [`${id}: says ${String(text).match(/Needs: .*$/)[0]} where the map says ${needsText(want, CONTRACT)}`]
  if (/\bneeds\b/i.test(bodyOf(text))) return [`${id}: says needs before its tail`]
  return []
}
// Where the map is not what the queries read: a panel or picker with no entry, an entry of no panel,
// a name a query reads that its records do not carry, and each way an entry is not the need its
// queries give, in its own words: a group they need to draw put in More, a group they read only for
// more put in Needs, a group left out, a group they do not read, a read of any of several groups
// said as one, or the other way.
function mapWrong(entries, map = PANEL_NEEDS) {
  const out = []
  const ids = new Set(entries.map(e => e.id))
  for (const id of Object.keys(map)) if (!ids.has(id)) out.push(`${id}: in the map, on no dashboard`)
  for (const e of entries) {
    const nothing = 'draws nothing a remote is sent'
    const unknown = e.unknown.filter(u => u !== nothing)
    if (unknown.length) out.push(`${e.id}: reads ${unknown.join(', ')}, which none of its records carries`)
    if (e.unknown.includes(nothing)) out.push(`${e.id}: ${nothing}`)
    const m = map[e.id]
    if (!m) { out.push(`${e.id}: not in the map`); continue }
    if (!e.need || sameNeed(m, e.need)) continue
    const draws = n => [...(n.and ?? []), ...(n.or ?? [])]
    const before = out.length
    for (const g of GROUPS) {
      const [qd, qm, md, mm] = [draws(e.need).includes(g), (e.need.more ?? []).includes(g), draws(m).includes(g), (m.more ?? []).includes(g)]
      if (qd && mm) out.push(`${e.id}: the map puts ${g} in More, and its queries need it to draw`)
      else if (qm && md) out.push(`${e.id}: the map needs ${g}, and its queries read it only for more`)
      else if ((qd || qm) && !md && !mm) out.push(`${e.id}: the map leaves out ${g}, which its queries ${qd ? 'need to draw' : 'read for more'}`)
      else if (!qd && !qm && (md || mm)) out.push(`${e.id}: the map says ${g}, which its queries do not read`)
    }
    if (Boolean(e.need.or) !== Boolean(m.or)) out.push(e.need.or ? `${e.id}: its queries draw from any of ${e.need.or.join(' or ')}, and the map needs each` : `${e.id}: the map says any of ${m.or.join(' or ')}, and its queries need each`)
    if (out.length === before) out.push(`${e.id}: the map says ${needsText(m, CONTRACT)} where its queries read ${needsText(e.need, CONTRACT)}`)
  }
  return out
}
// Where the contract's drawn groups are not the groups some panel or picker reads by name: drawn
// means named in some tail, in its Needs (to draw) or its More (to show more).
function drawnWrong(contract, map = PANEL_NEEDS) {
  const drawn = groupsOf(contract).filter(g => g.drawn).map(g => g.name)
  const named = drawnOf(map, contract)
  return [...named.filter(g => !drawn.includes(g)).map(g => `${g}: read by a panel, not drawn`), ...drawn.filter(g => !named.includes(g)).map(g => `${g}: drawn, read by no panel`)]
}
const entriesOf = dashboards => readsOf(dashboards, [], CONTRACT).filter(e => e.kind !== 'usage')

test('every panel and picker that reads a store ends its description with the groups it needs, as the map says, and the map is what its queries read', () => {
  const entries = entriesOf(four().map(x => x.d))
  assert.deepEqual(mapWrong(entries), [])
  const all = needers()
  assert.deepEqual(all.map(x => x.id).sort(), Object.keys(PANEL_NEEDS).sort())
  for (const { id, said } of all) assert.deepEqual(needsWrong(said, id), [], id)
  // 63 panels and two pickers on each of the three dashboards; the start's words need nothing
  assert.equal(all.length, 23 + 15 + 25 + 6)
  for (const p of panelsOf(load(START))) assert.doesNotMatch(p.description, /\bneeds\b/i, p.title)
  // a group is drawn when some panel or picker reads it by name, to draw or to show more: every
  // group but productivity and detail (names is read for more alone)
  assert.deepEqual(drawnWrong(CONTRACT), [])
  assert.deepEqual(groupsOf(CONTRACT).filter(g => g.drawn).map(g => g.name), ['usage', 'sessions', 'requests', 'agents', 'tools', 'prompts', 'machine', 'names'])
  assert.ok(!Object.values(PANEL_NEEDS).some(n => (n.and ?? []).includes('names')) && Object.values(PANEL_NEEDS).some(n => (n.more ?? []).includes('names')), 'names is read for more alone')
  // the session picker reads skyggn's point, in sessions; the machine picker the token counter, in usage
  for (const uid of ['skyggn-overview', 'skyggn-session', 'skyggn-usage']) {
    assert.deepEqual(PANEL_NEEDS[`${uid}/$session`], { and: ['sessions'] }, uid)
    assert.deepEqual(PANEL_NEEDS[`${uid}/$machine`], { and: ['usage'] }, uid)
  }
  // the session dashboard's picker has no All: every panel on it needs sessions to draw
  for (const [id, n] of Object.entries(PANEL_NEEDS).filter(([id]) => id.startsWith('skyggn-session/') && id !== 'skyggn-session/$machine' && id !== 'skyggn-session/All tokens')) assert.ok((n.and ?? []).includes('sessions'), id)
  assert.equal(PANEL_NEEDS[`skyggn-overview/${MARK_PANEL}`] && needsText(PANEL_NEEDS[`skyggn-overview/${MARK_PANEL}`], CONTRACT), 'Needs: any group.')
  // the tails as a person reads them, one of each form
  const tail = id => needsText(PANEL_NEEDS[id], CONTRACT)
  assert.deepEqual(['skyggn-overview/Failures', 'skyggn-session/Failures', 'skyggn-overview/Agents table', 'skyggn-session/Cost by agent', 'skyggn-overview/Failed agents'].map(tail),
    ['Needs: any of requests or agents.', 'Needs: sessions and any of requests or agents.', 'Needs: agents. More with requests and names.', 'Needs: sessions, requests and agents.', 'Needs: agents. More with sessions.'])
  // the words before a tail stay short
  for (const { id, said } of all) assert.ok(bodyOf(said).length <= 240, `${id}: ${bodyOf(said).length}`)
})

test('the Needs check refuses a tail the map does not say, however it is spelled, and a map its queries do not hold', () => {
  const agents = panel('skyggn-overview', 'Agents')
  const id = 'skyggn-overview/Agents table'
  const was = agents.description
  const body = bodyOf(was)
  assert.equal(was, `${body} Needs: agents. More with requests and names.`)
  // planted, each alone: another group; none; the tail spelled otherwise (lower case, no colon, no
  // full stop, a group twice, a word for a group, more said as needed, more lower case, more with no
  // full stop, more said twice)
  assert.deepEqual(needsWrong(`${body} Needs: sessions.`, id), [`${id}: says Needs: sessions. where the map says Needs: agents. More with requests and names.`])
  assert.deepEqual(needsWrong(`${body} Needs: agents, requests and names.`, id), [`${id}: says Needs: agents, requests and names. where the map says Needs: agents. More with requests and names.`])
  assert.deepEqual(needsWrong(`${body} Needs: agents.`, id), [`${id}: says Needs: agents. where the map says Needs: agents. More with requests and names.`])
  assert.deepEqual(needsWrong(body, id), [`${id}: no Needs tail, the map says Needs: agents. More with requests and names.`])
  for (const tail of [' needs: agents. More with requests and names.', ' Needs agents. More with requests and names.', ' Needs: agents More with requests and names.', ' Needs: agents. More with requests and names',
    ' Needs: agents, agents. More with requests and names.', ' Needs: the agents. More with requests and names.', ' Needs: agents. more with requests and names.', ' Needs: agents. More with requests, names.x',
    ' Needs: agents. More with requests and names. More with names.', ' Needs: agents. More with requests and agents.', ' Needs: any of agents. More with requests and names.']) {
    assert.equal(needsWrong(`${body}${tail}`, id).length, 1, tail)
  }
  // the word said again before the tail
  assert.deepEqual(needsWrong(`${body.slice(0, -1)}; it needs agents. Needs: agents. More with requests and names.`, id), [`${id}: says needs before its tail`])
  // a picker that says the need of another
  assert.deepEqual(needsWrong(`${bodyOf(varOf(byUid('skyggn-usage'), 'machine').spec.description)} Needs: sessions.`, 'skyggn-usage/$machine'), ['skyggn-usage/$machine: says Needs: sessions. where the map says Needs: usage.'])
  // valid: the groups in another order, in Needs, in any of and in More
  assert.deepEqual(needsWrong(`${body} Needs: agents. More with names and requests.`, id), [])
  const failures = panelsOf(byUid('skyggn-session')).find(p => p.title === 'Failures')
  assert.deepEqual(needsWrong(failures.description, 'skyggn-session/Failures'), [])
  assert.deepEqual(needsWrong(`${bodyOf(failures.description)} Needs: sessions and any of agents or requests.`, 'skyggn-session/Failures'), [])
  assert.equal(needsWrong(`${bodyOf(failures.description)} Needs: any of agents or requests.`, 'skyggn-session/Failures').length, 1)
  // the map against the queries, planted each alone, each in its own words: a key the query filters
  // on put in More; a key it shows in a column put in Needs; the session dashboard without sessions;
  // Failures as agents alone; Cost by agent without agents; a target that reads skill_name, whose
  // whole value is in names; a panel left out; an entry of no panel; a name no record carries
  const entries = entriesOf(four().map(x => x.d))
  const map = f => { const m = structuredClone(PANEL_NEEDS); f(m); return m }
  const withQuery = (uid, title, f) => { const ds = four().map(x => x.d); const p = panelsOf(ds.find(d => d.name === uid)).find(x => x.title === title); f(p.queries[0]); return entriesOf(ds) }
  const filtered = withQuery('skyggn-usage', 'Cost by source', t => { t.spec.expr = t.spec.expr.replace('| keep query_source, cost_usd', '| agent_id!="" | keep query_source, cost_usd') })
  assert.deepEqual(mapWrong(filtered, map(m => { m['skyggn-usage/Cost by source'] = { and: ['requests'], more: ['agents'] } })), ['skyggn-usage/Cost by source: the map puts agents in More, and its queries need it to draw'])
  assert.deepEqual(mapWrong(filtered), ['skyggn-usage/Cost by source: the map leaves out agents, which its queries need to draw'])
  assert.deepEqual(mapWrong(entries, map(m => { m['skyggn-session/Requests'] = { and: ['sessions', 'requests', 'prompts'], more: ['agents', 'names'] } })), ['skyggn-session/Requests: the map needs prompts, and its queries read it only for more'])
  assert.deepEqual(mapWrong(entries, map(m => { m[`skyggn-session/${COST}`] = { and: ['requests'] } })), [`skyggn-session/${COST}: the map leaves out sessions, which its queries need to draw`])
  assert.deepEqual(mapWrong(entries, map(m => { m['skyggn-overview/Failures'] = { and: ['agents'] } })), ['skyggn-overview/Failures: the map leaves out requests, which its queries need to draw', 'skyggn-overview/Failures: its queries draw from any of requests or agents, and the map needs each'])
  assert.deepEqual(mapWrong(entries, map(m => { m['skyggn-overview/Failures'] = { and: ['requests', 'agents'] } })), ['skyggn-overview/Failures: its queries draw from any of requests or agents, and the map needs each'])
  assert.deepEqual(mapWrong(entries, map(m => { m['skyggn-session/Cost by agent'] = { and: ['sessions', 'requests'] } })), ['skyggn-session/Cost by agent: the map leaves out agents, which its queries need to draw'])
  assert.deepEqual(mapWrong(entries, map(m => { m['skyggn-session/Cost by agent'] = { and: ['sessions'], or: ['requests', 'agents'] } })), ['skyggn-session/Cost by agent: the map says any of requests or agents, and its queries need each'])
  assert.deepEqual(mapWrong(entries, map(m => { m['skyggn-usage/Big writes'] = { and: ['requests'], more: ['tools'] } })), ['skyggn-usage/Big writes: the map says tools, which its queries do not read'])
  assert.deepEqual(mapWrong(entries, map(m => { delete m['skyggn-usage/Big writes'] })), ['skyggn-usage/Big writes: not in the map'])
  assert.deepEqual(mapWrong(entries, map(m => { m['skyggn-usage/Old panel'] = { and: ['usage'] } })), ['skyggn-usage/Old panel: in the map, on no dashboard'])
  const skill = withQuery('skyggn-usage', 'Cost by source', t => { t.spec.expr = t.spec.expr.replace('| keep query_source, cost_usd', '| skill_name!="" | keep query_source, cost_usd') })
  assert.deepEqual(mapWrong(skill), ['skyggn-usage/Cost by source: the map leaves out names, which its queries need to draw'])
  const made = withQuery('skyggn-usage', 'Cost by source', t => { t.spec.expr = t.spec.expr.replace('| keep query_source, cost_usd', '| nickname!="" | keep query_source, cost_usd') })
  assert.deepEqual(mapWrong(made), ['skyggn-usage/Cost by source: reads nickname, which none of its records carries', 'skyggn-usage/Cost by source: draws nothing a remote is sent'])
  // valid: the same name made by the query itself, read again; a filter that holds for an empty
  // value, which loses no row and needs nothing; a picker's matcher, read for the picker
  const own = withQuery('skyggn-usage', 'Cost by source', t => { t.spec.expr = t.spec.expr.replace('| keep query_source, cost_usd', '| label_format nickname=`{{.query_source}}` | nickname!="" | keep query_source, cost_usd') })
  assert.deepEqual(mapWrong(own), [])
  const loose = withQuery('skyggn-usage', 'Cost by source', t => { t.spec.expr = t.spec.expr.replace('| keep query_source, cost_usd', '| agent_id=~".*" | keep query_source, cost_usd') })
  assert.deepEqual(mapWrong(loose), ['skyggn-usage/Cost by source: the map leaves out agents, which its queries read for more'])
  // valid: an absent_over_time of skyggn's records beside requests, which draws only when the store
  // holds none of them, so the panel needs no group more
  const ds = four().map(x => x.d)
  const Z = 'absent_over_time({service_name="skyggn", service_instance_id=~"$machine"} | session_id=~"$session" | session_id!~"$sample" [$__range])'
  elementBy(ds.find(d => d.name === 'skyggn-usage'), 'Cost by source').data.spec.queries.push({ kind: 'PanelQuery', spec: { refId: 'Z', hidden: false, query: { kind: 'DataQuery', group: 'loki', version: 'v0', labels: { [EXPORT_LABEL]: LABELS.logs }, datasource: { name: '${logs}' }, spec: { expr: Z } } } })
  assert.deepEqual(mapWrong(entriesOf(ds)), [])
  assert.ok(panel('skyggn-overview', 'Agents').queries.some(t => t.refId === 'Z' && chosen(bare(t.spec.expr)) === 'absent_over_time({service_name="skyggn"} | session_id!~"$sample" [$__range])'))
  // a query form the reading cannot follow is refused, never read as needing nothing: a line_format
  // in double quotes; a value in backticks with no picker; a metric with no braces; a TraceQL key with
  // no scope; a picker matched on another key; an unwrap through a conversion
  const refused = (uid, title, f) => { try { withQuery(uid, title, f); return null } catch (e) { return e.message } }
  const usageQ = f => refused('skyggn-usage', 'Cost by source', f)
  assert.match(usageQ(t => { t.spec.expr = t.spec.expr.replace('| keep query_source, cost_usd', '| line_format "{{.agent_id}}" | keep query_source, cost_usd') }), /cannot read line_format/)
  assert.match(usageQ(t => { t.spec.expr = t.spec.expr.replace('| keep query_source, cost_usd', '| agent_id=`main` | keep query_source, cost_usd') }), /cannot read a value in backticks that holds no picker/)
  assert.match(usageQ(t => { t.spec.expr = t.spec.expr.replace('| keep query_source, cost_usd', '| agent_id=~"$machine" | keep query_source, cost_usd') }), /the picker \$machine matches agent_id, not its own key/)
  assert.match(usageQ(t => { t.spec.expr = t.spec.expr.replace(/unwrap cost_usd/, 'unwrap duration(cost_usd)') }), /cannot read unwrap/)
  assert.match(refused('skyggn-overview', 'All tokens', t => { t.spec.expr = `${t.spec.expr} + sum(claude_code_token_usage_tokens_total)` }) ?? '', /cannot read/)
  assert.match(refused('skyggn-session', 'Asked you', t => { t.spec.query = t.spec.query.replace('span.session.id', 'session.id') }) ?? '', /cannot read the condition/)
  // drawn, both ways: a group in a tail but not drawn (machine, read to draw; names, read for more
  // alone), and a drawn group in no tail (productivity said drawn; names, once no More names it)
  const contract = c => { const x = structuredClone(CONTRACT); c(x); return x }
  assert.deepEqual(drawnWrong(contract(x => { x.groups.find(g => g.name === 'machine').drawn = false })), ['machine: read by a panel, not drawn'])
  assert.deepEqual(drawnWrong(contract(x => { x.groups.find(g => g.name === 'names').drawn = false })), ['names: read by a panel, not drawn'])
  assert.deepEqual(drawnWrong(contract(x => { x.groups.find(g => g.name === 'productivity').drawn = true })), ['productivity: drawn, read by no panel'])
  const noMore = Object.fromEntries(Object.entries(PANEL_NEEDS).map(([id, n]) => [id, { ...n, ...(n.more ? { more: n.more.filter(g => g !== 'names') } : {}) }]))
  assert.deepEqual(drawnWrong(CONTRACT, noMore), ['names: drawn, read by no panel'])
})

test('every key a group carries is read by a panel, a picker or the usage report, or has its reason; no reason says no panel reads a key one reads', () => {
  const entries = readsOf(four().map(x => x.d), usageReads(ROOT), CONTRACT)
  assert.deepEqual(unreasoned(CONTRACT, entries), [])
  assert.deepEqual(falseReasons(CONTRACT, entries), [])
  // planted, each alone: the reason dropped from an unread key of a record, of a signal's shared keys,
  // of a service's resource
  const without = f => { const c = structuredClone(CONTRACT); f(c); return unreasoned(c, entries) }
  const attr = (c, svc, name, key) => c.records.find(r => r.service === svc && r.name === name).attributes.find(a => a.key === key)
  assert.deepEqual(without(c => { delete attr(c, 'claude-code', 'claude_code.cost.usage', 'model').reason }), ['claude-code/claude_code.cost.usage/model'])
  assert.deepEqual(without(c => { delete c.services['claude-code'].shared.traces.find(a => a.key === 'duration_ms').reason }), ['claude-code/traces/duration_ms'])
  assert.deepEqual(without(c => { delete c.services['claude-code'].resource.find(a => a.key === 'os.type').reason }), ['claude-code/resource/os.type'])
  // valid: a read key with no reason, and with one
  assert.deepEqual(without(c => { delete c.services.skyggn.resource.find(a => a.key === 'service.name').reason }), [])
  assert.deepEqual(without(c => { attr(c, 'claude-code', 'api_request', 'cost_usd').reason = 'what a request cost' }), [])
  // planted: a reason that says no panel reads a key a panel reads, spelled three ways
  for (const said of ['the effort asked: no panel splits by it', 'the effort asked: No Panel draws it', 'the effort asked: no  panel reads it']) {
    const c = structuredClone(CONTRACT)
    attr(c, 'claude-code', 'api_request', 'effort').reason = said.replace('no  panel', 'no panel')
    assert.deepEqual(falseReasons(c, entries), [`claude-code/api_request/effort: ${said.replace('no  panel', 'no panel')}`], said)
  }
  // valid: the same words on a key no query reads
  const c = structuredClone(CONTRACT)
  attr(c, 'claude-code', 'api_error', 'duration_ms').reason = 'how long a failed request took: no panel splits by it'
  assert.deepEqual(falseReasons(c, entries), [])
})

test('Groups sent is the one panel that reads the mark, says its words where no machine sends it, and says that only a remote\'s copy carries the mark', () => {
  const MARK = /\bskyggn_share\b|\bskyggn\.share\b/
  const readers = ds => ds.flatMap(d => [
    ...panelsOf(d).filter(p => p.queries.some(t => MARK.test(queryOf(t)))).map(p => `${d.name} ${p.title}`),
    ...vars(d).filter(v => MARK.test(variableQuery(v))).map(v => `${d.name} $${v.name}`),
  ])
  assert.deepEqual(readers(four().map(x => x.d)), [`skyggn-overview ${MARK_PANEL}`])
  const mark = panelsOf(byUid('skyggn-overview')).find(p => p.title === MARK_PANEL)
  assert.deepEqual(mark.queries.map(t => [t.refId, storeOf(t), MARK.test(queryOf(t))]), [['A', 'prometheus', true], ['B', 'loki', true]])
  // one row a machine, however many lists it sent and whether it sent metrics, logs or both: each
  // target keeps the newest list of each machine (topk by machine), the rows of the two are sorted
  // oldest first, and the group by machine keeps the last list and the newest time
  const [A, B] = mark.queries
  assert.match(A.spec.expr, /^topk by \(machine\) \(1, label_replace\(max by \(instance, skyggn_share\) \(max_over_time\(timestamp\(target_info\{instance=~"\$machine", skyggn_share!=""\}\)\[\$__range:1m\]\)\), "machine", "\$1", "instance", "\(\.\*\)"\)\) \* 1000$/)
  assert.match(B.spec.expr, /^topk by \(machine\) \(1, label_replace\(max by \(service_instance_id, skyggn_share\) \(max_over_time\(.* \| skyggn_share!="" \| session_id!~"\$sample" \| unwrap observed_timestamp \| __error__="" \[\$__range\]\)\), "machine", "\$1", "service_instance_id", "\(\.\*\)"\)\) \/ 1000000$/)
  assert.ok(A.spec.instant && B.spec.queryType === 'instant')
  const steps = mark.transformations.filter(x => !x.filter).map(x => x.group)
  assert.deepEqual(steps, ['merge', 'calculateField', 'sortBy', 'groupBy', 'organize'])
  assert.deepEqual(mark.transformations.find(x => x.group === 'sortBy' && !x.filter).options.sort, [{ field: 'seen', desc: false }])
  assert.deepEqual(mark.transformations.find(x => x.group === 'groupBy').options.fields, { machine: { operation: 'groupby', aggregations: [] }, skyggn_share: { operation: 'aggregate', aggregations: ['last'] }, seen: { operation: 'aggregate', aggregations: ['max'] } })
  assert.deepEqual(columns(mark), ['Machine', 'Groups', 'Last sent'])
  // the local stores never hold the mark, so the words where no machine sends it say so
  assert.equal(mark.fieldConfig.defaults.noValue, "No mark in these stores: a remote's copy carries it, the local stores never do")
  assert.match(mark.description, /^Each forwarding machine's newest list of groups/)
  assert.match(mark.description, /\bOnly a remote's copy carries the mark\./)
  // the contract's reason for the mark names this panel
  assert.equal(CONTRACT.mark.reason, `read by the overview's ${MARK_PANEL}`)
  // planted, each alone: a second panel of the mark; another panel's target reading it, spelled as
  // Loki, Prometheus and Tempo do; a picker reading it
  const plant = f => { const ds = structuredClone(four().map(x => x.d)); f(ds); return readers(ds) }
  const usage = ds => ds.find(d => d.name === 'skyggn-usage')
  const second = ds => {
    const el = structuredClone(byUid('skyggn-overview').spec.elements[mark.key])
    el.spec.id = 99
    usage(ds).spec.elements['panel-99'] = el
    usage(ds).spec.layout.spec.items.push({ kind: 'GridLayoutItem', spec: { x: 0, y: 500, width: 24, height: 6, element: { kind: 'ElementReference', name: 'panel-99' } } })
  }
  assert.deepEqual(plant(second), [`skyggn-overview ${MARK_PANEL}`, `skyggn-usage ${MARK_PANEL}`])
  for (const add of [' | skyggn_share!=""', ' | skyggn_share="usage"']) {
    assert.deepEqual(plant(ds => { const t = panelsOf(usage(ds)).find(p => p.title === 'Cost by model').queries[0]; t.spec.expr = t.spec.expr.replace(' | keep model', `${add} | keep model`) }), [`skyggn-overview ${MARK_PANEL}`, 'skyggn-usage Cost by model'], add)
  }
  assert.deepEqual(plant(ds => { panelsOf(ds.find(d => d.name === 'skyggn-session')).find(p => p.title === 'Asked you').queries[0].spec.query += ' && resource.skyggn.share != ""' }), [`skyggn-overview ${MARK_PANEL}`, 'skyggn-session Asked you'])
  assert.deepEqual(plant(ds => { varOf(usage(ds), 'machine').query.spec.query = 'label_values(target_info{skyggn_share!=""}, instance)' }), [`skyggn-overview ${MARK_PANEL}`, 'skyggn-usage $machine'])
})
