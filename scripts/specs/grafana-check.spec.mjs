import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { verdict } from '../lib/background.mjs'
import { boardOf, loadBoard, panelOf, panelsOf, variablesOf } from '../lib/dashboard-files.mjs'
import { PORTS, labelRefusal, readContract, versionsOf } from '../lib/grafana.mjs'
import { gpuBody } from '../lib/grafana-gpu.mjs'
import { ALL_MACHINES, ASKED, FOREIGN, FILE_MANAGER, NOT_HTTP, ORIGIN_PATHS, originAsks, originWrong, readSocket, tailRecords, PROVIDER, SORTS, dashboardPath, firstDifference, provisionedWrong, LOCAL_UIDS, MACHINE_MEMORY, MACHINE_PANELS, machineSystem, sentNames, systemFigures, MACHINE_PICKS, MAY_BE_EMPTY, TWO_MACHINES, machinePanelsWrong, machineTargets, machineWrong, machinesWrong, seriesOf, twoMachinesBody, MOVED_TO, movedInto, MUST_ADD_UP, MUST_HAVE_DATA, NAMES, NO_RUN, TIMELINE, answersAlone, askDashboard, plainWorkerMissing, regexFormat, sessionsRow, costCounterSeen, factsMissing, fill, localSources, machineLabelSeen, newest, offeredBy, onlyLoopback, openVars, pickMissing, pickerOf, pickerRequest, pickerSeries, pointWrong, panelsWrong, requestOf, seriesText, recordsOf, reloadSettings, reloadWrong, reportOf, rowsOf, SAMPLE_HIDDEN, settingsFor, skyggnMissing, stackEnvOf, sumOf, targetsOf, unfilled, workflowScript } from '../lib/grafana-check.mjs'
import { cleanEnv } from './fakes.mjs'

// A dashboard file as it is written, and as the reader gives it (a board, whose spec is the file's).
const fileOf = name => JSON.parse(readFileSync(new URL(`../../grafana/dashboards/${name}.json`, import.meta.url), 'utf8'))
const dashboard = name => loadBoard(new URL(`../../grafana/dashboards/${name}.json`, import.meta.url), `${name}.json`)

test('the throwaway settings hold what on --reports writes, at the check\'s port, with short intervals', () => {
  const s = settingsFor(16318)
  assert.equal(s.env.OTEL_EXPORTER_OTLP_PROTOCOL, 'http/protobuf')
  assert.equal(s.env.OTEL_EXPORTER_OTLP_ENDPOINT, 'http://127.0.0.1:16318')
  assert.equal(s.env.CLAUDE_CODE_ENHANCED_TELEMETRY_BETA, '1')
  assert.equal(s.env.OTEL_TRACES_EXPORTER, 'otlp')
  assert.equal(s.env.OTEL_METRIC_EXPORT_INTERVAL, '2000')
  assert.equal(s.env.OTEL_LOGS_EXPORT_INTERVAL, '1000')
  assert.equal(s.env.OTEL_LOG_TOOL_DETAILS, undefined)
  assert.deepEqual(s.pluginConfigs, { skyggn: { options: { otlpEndpoint: 'http://127.0.0.1:16318', otlpReports: true } } })
})

// A Loki answer as Grafana 13 frames it, cut down.
const frame = (rows) => ({
  frames: [{
    schema: { fields: [{ name: 'labels' }, { name: 'Time' }, { name: 'Line' }] },
    data: { values: [rows.map(r => r.labels), rows.map(r => r.at), rows.map(() => 'skyggn.agent')] },
  }],
})

test('records are read from a Loki frame, oldest first, with their time', () => {
  const r = recordsOf(frame([{ labels: { agent_id: 'b', state: 'done' }, at: 20 }, { labels: JSON.stringify({ agent_id: 'a' }), at: 10 }]))
  assert.deepEqual(r, [{ agent_id: 'a', at: 10 }, { agent_id: 'b', state: 'done', at: 20 }])
  assert.equal(rowsOf(frame([{ labels: {}, at: 1 }])), 1)
  assert.equal(rowsOf(undefined), 0)
  assert.deepEqual(recordsOf({ frames: [] }), [])
})

test('the newest record of each subject tells its story', () => {
  const r = newest([{ agent_id: 'a', state: 'running' }, { agent_id: 'b' }, { agent_id: 'a', state: 'done' }, { task_id: 't' }], 'agent_id')
  assert.deepEqual(r, [{ agent_id: 'a', state: 'done' }, { agent_id: 'b' }])
})

// The data source pickers the dashboards hold, one a store, as v2 writes them.
const SOURCES = [
  { kind: 'DatasourceVariable', spec: { name: 'metrics', pluginId: 'prometheus' } },
  { kind: 'DatasourceVariable', spec: { name: 'logs', pluginId: 'loki' } },
  { kind: 'DatasourceVariable', spec: { name: 'traces', pluginId: 'tempo' } },
]
// One made-up query: its ref, its store (group), the data source it names (`ds`, v2's name) and the
// rest its spec.
const q = ({ refId, group, ds, ...spec }) => ({ kind: 'PanelQuery', spec: { refId, hidden: false, query: { kind: 'DataQuery', group, version: 'v0', ...(ds === undefined ? {} : { datasource: { name: ds } }), spec } } })
// A made-up v2 dashboard: each panel { id, title, kind, queries } an element of its own, placed in
// the layout in the order given; the variables as v2 writes them.
const resource = (panels, variables = SOURCES, name = 'skyggn-made-up') => ({
  apiVersion: 'dashboard.grafana.app/v2',
  kind: 'Dashboard',
  metadata: { name },
  spec: {
    title: name,
    variables,
    elements: Object.fromEntries(panels.map(p => [`panel-${p.id}`, { kind: 'Panel', spec: { id: p.id, title: p.title, data: { kind: 'QueryGroup', spec: { queries: (p.queries ?? []).map(q), transformations: [], queryOptions: {} } }, vizConfig: { kind: 'VizConfig', group: p.kind ?? 'table', spec: { options: {}, fieldConfig: { defaults: {}, overrides: [] } } } } }])),
    layout: { kind: 'GridLayout', spec: { items: panels.map((p, i) => ({ kind: 'GridLayoutItem', spec: { x: 0, y: i * 4, width: 24, height: 4, element: { kind: 'ElementReference', name: `panel-${p.id}` } } })) } },
  },
})
const board = (panels, variables = SOURCES, name = 'skyggn-made-up') => boardOf(resource(panels, variables, name), `${name}.json`)
// A panel added to a board as an element of its own and placed at the foot of its layout.
const withPanel = (d, element) => {
  const out = structuredClone(d)
  const key = `panel-${element.spec.id}`
  out.spec.elements[key] = element
  out.spec.layout.spec.items.push({ kind: 'GridLayoutItem', spec: { x: 0, y: 1000, width: 24, height: 4, element: { kind: 'ElementReference', name: key } } })
  return out
}

test('variables are filled as Grafana fills them, a data source variable resolves to the local store, and its own are left alone', () => {
  // what the check fills: the dashboards as they open on one session
  assert.deepEqual(openVars('s1'), { sample: 'sample-.*', machine: '.*', run: '', session: 's1' })
  assert.deepEqual(ALL_MACHINES, { machine: '.*' })
  assert.deepEqual(NO_RUN, { run: '' })
  const t = fill({ refId: 'A', expr: 'x{instance=~"$machine", session_id="$session", session_id!~"${sample}", workflow_run_id=~"${run}.*"}[$__range]' }, openVars('s1'))
  assert.equal(t.expr, 'x{instance=~".*", session_id="s1", session_id!~"sample-.*", workflow_run_id=~".*"}[$__range]')
  assert.equal(fill({ query: '{ span.session.id = "$session" }' }, { session: 's1' }).query, '{ span.session.id = "s1" }')
  // Grafana's own and a capture reference stay as written
  const own = 'label_replace(sum_over_time(x[$__interval]) / $__range_s, "a", "$1", "b", "(.+)") + y[$__rate_interval] + z[${__range}] + w[$__auto] + "${1}"'
  assert.equal(fill({ expr: own }, openVars('s1')).expr, own)
  // a data source written as a picker of the dashboard, in both spellings, takes the local store of its plugin
  const d = board([])
  assert.deepEqual(localSources(d), { metrics: 'skyggn-prometheus', logs: 'skyggn-loki', traces: 'skyggn-tempo' })
  for (const [uid, type, want] of [['${logs}', 'loki', 'skyggn-loki'], ['$logs', 'loki', 'skyggn-loki'], ['${metrics}', 'prometheus', 'skyggn-prometheus'], ['${traces}', 'tempo', 'skyggn-tempo']]) {
    assert.deepEqual(fill({ refId: 'A', datasource: { type, uid }, expr: 'q' }, openVars('s1'), d).datasource, { type, uid: want }, uid)
  }
  // a fixed uid, and Grafana's own data sources, pass through as they are
  for (const ds of [{ type: 'loki', uid: 'skyggn-loki' }, { type: 'datasource', uid: '-- Mixed --' }, { type: 'datasource', uid: 'grafana' }]) {
    assert.deepEqual(fill({ datasource: ds, expr: 'q' }, openVars('s1'), d).datasource, ds)
  }
  // a variable of another kind than a data source picker, or of a store the stack has none of, is no store
  assert.deepEqual(localSources(board([], [{ kind: 'CustomVariable', spec: { name: 'logs', query: 'loki', pluginId: 'loki' } }, { kind: 'DatasourceVariable', spec: { name: 'x', pluginId: 'mysql' } }, { kind: 'DatasourceVariable', spec: { name: 'y', pluginId: 'constructor' } }])), {})
  // a query as the page sends it: its spec, its ref, its group as the type and v2's name as the uid,
  // the picker resolved by the fill
  const [named] = targetsOf(board([{ id: 1, title: 'P', queries: [{ refId: 'A', group: 'loki', ds: '${logs}', expr: 'q', queryType: 'range' }] }]), 's1')
  assert.deepEqual(named, { id: 1, panel: 'P', target: { expr: 'q', queryType: 'range', refId: 'A', datasource: { type: 'loki', uid: 'skyggn-loki' } } })
  assert.deepEqual(requestOf({ refId: 'B', group: 'prometheus', datasource: { name: '${metrics}' }, spec: { expr: 'x', refId: 'planted', datasource: 'planted' } }), { expr: 'x', refId: 'B', datasource: { type: 'prometheus', uid: '${metrics}' } })
  const names = readdirSync(new URL('../../grafana/dashboards/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, ''))
  // the four dashboards, each walked: the start-here one has no query, so nothing of it is filled
  assert.deepEqual(names.map(n => dashboard(n).name).sort(), ['skyggn-overview', 'skyggn-session', 'skyggn-start', 'skyggn-usage'])
  for (const name of names) {
    const raw = panelsOf(dashboard(name)).flatMap(p => p.queries).map(x => x.spec)
    const filled = targetsOf(dashboard(name), 's1')
    assert.equal(filled.length, raw.length)
    filled.forEach(({ target }, i) => {
      const text = target.expr ?? target.query
      // nothing left for the check to send: no variable of the dashboard in the query or the data source
      assert.deepEqual(unfilled(target), [], `${name} ${target.refId}: ${text}`)
      assert.doesNotMatch(text, /\$\{?[a-zA-Z]/)
      assert.doesNotMatch(target.datasource.uid, /\$/, `${name} ${target.refId}`)
      const was = raw[i].expr ?? raw[i].query
      if (/\$\{?sample\b/.test(was)) assert.match(text, /!~ ?"sample-\.\*"/, text)
      // the session's id as it is; the query that answers only with no session chosen holds it after an x
      if (/\$\{?session\b/.test(was)) assert.match(text, /"x?s1"/)
      if (/\$\{?machine\b/.test(was)) assert.match(text, /=~ ?"\.\*"/, text)
      // the Run box as it opens, empty, in Grafana's regex format: every run, and an agent of none
      if (/\$\{run:regex\}/.test(was)) assert.ok(text.includes('workflow_run_id=~`.*`'), text)
    })
    if (!raw.length) continue
    assert.ok(raw.some(t => /\$\{?sample\b/.test(t.expr ?? t.query)), `${name} hides the sample somewhere`)
    // what the check fills is what the dashboards open with: the sample hidden
    const v = variablesOf(dashboard(name)).find(x => x.name === 'sample').spec
    assert.deepEqual(SAMPLE_HIDDEN, { sample: v.current.value })
    assert.equal(v.current.text, 'hidden')
  }
})

test('a variable left in a target is named in any spelling, and Grafana\'s own and a capture are not', () => {
  // planted: what the dashboard does not define, or a spelling fill does not take, in the query or the data source
  const cases = [
    [{ expr: 'x{instance=~"$machine"}' }, ['$machine']],
    [{ expr: 'x{instance=~"${machine}"}' }, ['${machine}']],
    [{ expr: 'x{instance=~"${machine:regex}"}' }, ['${machine:regex}']],
    [{ expr: 'x{instance=~"[[machine]]"}' }, ['[[machine]]']],
    [{ query: '{ span.session.id = "$session" }' }, ['$session']],
    [{ datasource: { type: 'loki', uid: '${logs}' }, expr: 'q' }, ['${logs}']],
    [{ datasource: { type: 'loki', uid: '$logs' }, expr: 'q' }, ['$logs']],
    [{ expr: 'a{x="$m"} or b{x="$m"} or c{y="$run"}' }, ['$m', '$run']],
  ]
  for (const [target, want] of cases) assert.deepEqual(unfilled(target), want, JSON.stringify(target))
  // valid: Grafana's own, a capture, a dollar in a regular expression, a fixed uid
  for (const expr of ['label_replace(vector(1), "c", "x$1", "", "")', 'y{a=~"^$"}', 'y{a=~"b$|c"}', 'x[$__range:1m] > time() - $__range_s', 'x[$__interval] x[$__rate_interval] x[${__range}] "${1}"', '{a="b"} | line_format "{{.agent_name}}"']) {
    assert.deepEqual(unfilled({ datasource: { uid: 'skyggn-loki' }, expr }), [], expr)
  }
  // the regex format, as Grafana 13.3.1 writes a typed value: each regex sign behind a backslash, so a
  // run matches itself alone; empty stays empty
  const run = v => fill({ expr: 'x | workflow_run_id=~`${run:regex}.*`' }, { ...openVars('s1'), run: v }).expr
  assert.equal(run(''), 'x | workflow_run_id=~`.*`')
  assert.equal(run('0a1b2c3d'), 'x | workflow_run_id=~`0a1b2c3d.*`')
  assert.equal(run('a|b.c'), 'x | workflow_run_id=~`a\\|b\\.c.*`')
  assert.equal(regexFormat('\\^$*+?.()|[]{}/'), '\\\\\\^\\$\\*\\+\\?\\.\\(\\)\\|\\[\\]\\{\\}\\/')
  assert.equal(regexFormat('-_ :"`'), '-_ :"`')
  // what the escaped value matches: itself, and no other run (planted: the raw value, which does)
  for (const [typed, other] of [['a|b', 'b-run'], ['.', 'x'], ['a.c', 'abc'], ['(x)', 'x']]) {
    assert.ok(new RegExp(`^${regexFormat(typed)}.*$`).test(typed), typed)
    assert.ok(!new RegExp(`^${regexFormat(typed)}.*$`).test(other), `${typed} against ${other}`)
    assert.ok(new RegExp(`^${typed}.*$`).test(other), `planted: the raw ${typed} matches ${other}`)
  }
  // the All value in the regex format, and any other format, is not modeled: left, so named
  assert.deepEqual(unfilled(fill({ expr: 'x{instance=~"${machine:regex}"}' }, openVars('s1'))), ['${machine:regex}'])
  assert.deepEqual(unfilled(fill({ expr: 'x{a=~"${run:pipe}"}' }, openVars('s1'))), ['${run:pipe}'])
  assert.deepEqual(unfilled(fill({ expr: 'x | workflow_run_id=~`${run:regex}.*`' }, openVars('s1'))), [])
  // a target filled without the machine, as a check that forgot ALL_MACHINES would send it
  const t = { refId: 'A', datasource: { type: 'prometheus', uid: '${metrics}' }, expr: 'sum(x{instance=~"$machine", session_id="$session"})' }
  const left = fill(t, { ...SAMPLE_HIDDEN, session: 's1' }, board([]))
  assert.deepEqual(unfilled(left), ['$machine'])
  assert.deepEqual(panelsWrong('skyggn-session', [{ id: 6, panel: 'Cost', refId: 'A', error: '', unfilled: unfilled(left), rows: 0 }])[0], 'skyggn-session Cost A: $machine left unfilled')
  // the same target filled as the check fills it: nothing left
  assert.deepEqual(unfilled(fill(t, openVars('s1'), board([]))), [])
})

test('a dashboard is asked target by target, a target with a variable left is named and not sent, and one of words alone is asked nothing', async () => {
  const answer = { frames: [{ schema: { fields: [{ name: 'Time', type: 'time' }, { name: 'Value', type: 'number' }] }, data: { values: [[1], [3]] } }] }
  const sent = []
  const ask = async target => { sent.push(target); return { error: '', result: target.refId === 'Z' ? { frames: [] } : answer } }
  // planted: a target on ${logs} where the dashboard has no such variable, and one reading a variable it does not define
  const panels = [
    { id: 1, title: 'Ok', queries: [{ refId: 'A', group: 'loki', ds: '${logs}', expr: 'sum(count_over_time({service_name="skyggn", service_instance_id=~"$machine"} | session_id=~"$session" [$__range]))' }] },
    { id: 2, title: 'Lost', queries: [{ refId: 'A', group: 'loki', ds: '${logs}', expr: 'q' }, { refId: 'B', group: 'prometheus', ds: '${metrics}', expr: 'x{project=~"$project"}' }] },
  ]
  const d = board(panels, SOURCES.filter(v => v.spec.name !== 'logs'))
  const got = await askDashboard(d, 's1', ask)
  assert.deepEqual(got.wrong, ['skyggn-made-up Ok A: ${logs} left unfilled', 'skyggn-made-up Lost A: ${logs} left unfilled', 'skyggn-made-up Lost B: $project left unfilled'])
  assert.equal(sent.length, 0, 'no target with a variable left is sent')
  assert.equal(got.filled, 0)
  // valid: the same dashboard with its logs variable: the first is sent filled, the second still named
  sent.length = 0
  const whole = await askDashboard(board(panels), 's1', ask)
  assert.deepEqual(whole.wrong, ['skyggn-made-up Lost B: $project left unfilled'])
  assert.deepEqual(sent.map(t => [t.refId, t.datasource.uid, t.expr]), [
    ['A', 'skyggn-loki', 'sum(count_over_time({service_name="skyggn", service_instance_id=~".*"} | session_id=~"s1" [$__range]))'],
    ['A', 'skyggn-loki', 'q'],
  ])
  // a dashboard of words alone, which no table names: asked nothing, nothing wrong, nothing needed
  sent.length = 0
  const words = await askDashboard(board([{ id: 1, kind: 'text', title: 'Read me' }], [], 'skyggn-made-up-words'), 's1', ask)
  assert.deepEqual([words.answers, words.wrong, words.filled, sent.length], [[], [], 0, 0])
  assert.deepEqual(await askDashboard(board([], [], 'skyggn-made-up-empty'), 's1', ask), { answers: [], results: {}, wrong: [], filled: 0 })
  // planted: a dashboard whose layout the reader cannot read, or that leaves a panel out of it, is
  // never taken as one asked nothing
  await assert.rejects(askDashboard({ name: 'skyggn-made-up-bare', spec: {} }, 's1', ask), /skyggn-made-up-bare: the layout is undefined, not a GridLayout/)
  const unplaced = structuredClone(d)
  unplaced.spec.layout.spec.items.pop()
  await assert.rejects(askDashboard(unplaced, 's1', ask), /skyggn-made-up: panel-2 is in no layout item/)
  assert.equal(sent.length, 0)
  // the dashboards in the folder, every target answering: nothing left unfilled, every needed panel filled
  for (const file of readdirSync(new URL('../../grafana/dashboards/', import.meta.url)).filter(f => f.endsWith('.json'))) {
    const real = dashboard(file.replace(/\.json$/, ''))
    sent.length = 0
    const r = await askDashboard(real, 's1', ask)
    assert.deepEqual(r.wrong, [], real.name)
    // every query of every element, counted off the file itself, not through the reader
    const raw = fileOf(file.replace(/\.json$/, ''))
    assert.equal(sent.length, Object.values(raw.spec.elements).flatMap(e => e.spec.data?.spec?.queries ?? []).length, real.name)
    assert.equal(r.filled, (MUST_HAVE_DATA[real.name] ?? []).length)
  }
})

test('every panel the check needs filled is on its dashboard, by its id and title, with the targets it names', () => {
  for (const [uid, panels] of Object.entries(MUST_HAVE_DATA)) {
    const d = dashboard(uid.replace('skyggn-', ''))
    assert.equal(d.name, uid)
    for (const [id, title, refs] of panels) {
      const p = panelOf(d, id)
      assert.equal(p?.title, title, `${uid} panel ${id}`)
      // each needed panel names at least one target, each one of its own, never its Z, none twice
      assert.ok(Array.isArray(refs) && refs.length > 0, `${uid} ${title} names no target`)
      assert.equal(new Set(refs).size, refs.length, `${uid} ${title}`)
      for (const ref of refs) {
        assert.notEqual(ref, 'Z', `${uid} ${title}`)
        assert.ok(p.queries.some(t => t.refId === ref), `${uid} ${title} has no target ${ref}`)
      }
    }
  }
  // the targets of the agents' records are named, not only the cost beside them
  const refsOf = (uid, id) => MUST_HAVE_DATA[uid].find(([n]) => n === id)[2]
  assert.ok(refsOf('skyggn-session', 7).includes('A'))
  assert.match(panelOf(dashboard('session'), 7).queries.find(t => t.refId === 'A').spec.expr, /^\{service_name="skyggn", [^}]*\} \| event_name="agent" /)
  for (const id of [12, 13, 26]) assert.ok(refsOf('skyggn-usage', id).includes('A'), `usage ${id}`)
})

test('every panel of every dashboard is either needed filled or let off by name, and none is left out of the layout', () => {
  // the four dashboards, the start-here one of words alone among them
  assert.deepEqual(Object.keys(MUST_HAVE_DATA).sort(), ['skyggn-overview', 'skyggn-session', 'skyggn-start', 'skyggn-usage'])
  assert.deepEqual(MUST_HAVE_DATA['skyggn-start'], [])
  assert.deepEqual(Object.keys(MAY_BE_EMPTY).sort(), Object.keys(MUST_HAVE_DATA).sort())
  const placedWrong = (uid, d, must = MUST_HAVE_DATA[uid], may = MAY_BE_EMPTY[uid]) => {
    const placed = [...must, ...may]
    const ids = placed.map(([id]) => id).sort((a, b) => a - b)
    const out = []
    if (JSON.stringify(ids) !== JSON.stringify(panelsOf(d).map(p => p.id).sort((a, b) => a - b))) out.push(`${uid}: placed ${ids.join(',')}, on the dashboard ${panelsOf(d).map(p => p.id).sort((a, b) => a - b).join(',')}`)
    for (const [id, title] of may) if (panelsOf(d).find(p => p.id === id)?.title !== title) out.push(`${uid} ${title} (panel ${id}) let off by another title`)
    return out
  }
  for (const uid of Object.keys(MUST_HAVE_DATA)) assert.deepEqual(placedWrong(uid, dashboard(uid.replace('skyggn-', ''))), [], uid)
  // planted: a panel added at the foot of the layout and in neither list: it is walked, so it is
  // unplaced, and a variable left in it is named
  const usage = dashboard('usage')
  const inner = structuredClone(usage.spec.elements['panel-25'])
  Object.assign(inner.spec, { id: 40, title: 'Hidden' })
  const t = inner.spec.data.spec.queries[0].spec.query.spec
  t.expr = t.expr.replace('$session', '$project')
  const added = withPanel(usage, inner)
  assert.match(placedWrong('skyggn-usage', added).join(' '), /placed .*26, on the dashboard .*26,40$/)
  assert.deepEqual(targetsOf(added, 's1').filter(x => x.id === 40).map(x => unfilled(x.target)), [['$project']])
  // valid: the same panel let off by its name
  assert.deepEqual(placedWrong('skyggn-usage', added, MUST_HAVE_DATA['skyggn-usage'], [...MAY_BE_EMPTY['skyggn-usage'], [40, 'Hidden']]), [])
  // planted: the panel an element and in no layout item: never walked past, the reader names it
  const unplaced = structuredClone(added)
  unplaced.spec.layout.spec.items.pop()
  assert.throws(() => targetsOf(unplaced, 's1'), /skyggn-usage: panel-40 is in no layout item/)
  assert.throws(() => placedWrong('skyggn-usage', unplaced), /panel-40 is in no layout item/)
})

// Every answer the made-up store gives, a row and a figure above 0 for each target a table names.
const fullAnswers = uid => MUST_HAVE_DATA[uid].flatMap(([id, title, refs]) => refs.map(refId => ({ id, panel: title, refId, error: '', rows: 1, sum: 2 })))

test('a target in error, and a needed target with no rows, are named; a figure does not cover a table of its name', () => {
  const answers = [
    ...fullAnswers('skyggn-overview').filter(a => ![10, 13].includes(a.id)),
    { id: 10, panel: 'Agents', refId: 'A', error: '', rows: 0 },
    { id: 10, panel: 'Agents', refId: 'B', error: '', rows: 2 },
    { id: 13, panel: 'Tools', refId: 'A', error: 'parse error', rows: 0 },
    { id: 13, panel: 'Tools', refId: 'C', error: '', rows: 3 },
    { id: 99, panel: 'Cost', refId: 'A', error: '', rows: 0 },
  ]
  assert.deepEqual(panelsWrong('skyggn-overview', answers), ['skyggn-overview Tools A: parse error', 'skyggn-overview Agents (panel 10) A: no data', 'skyggn-overview Tools (panel 13) A: no data'])
})

test('a needed panel that is gone or goes by another title is named', () => {
  assert.deepEqual(panelsWrong('skyggn-session', fullAnswers('skyggn-session')), [])
  const renamed = fullAnswers('skyggn-session').map(a => (a.id === 9 ? { ...a, panel: 'Tokens by agent' } : a))
  assert.deepEqual(panelsWrong('skyggn-session', renamed), ['skyggn-session Cost by agent (panel 9): now titled "Tokens by agent"'])
  const gone = fullAnswers('skyggn-session').filter(a => a.id !== 12)
  assert.deepEqual(panelsWrong('skyggn-session', gone), ['skyggn-session Requests (panel 12): not on the dashboard'])
  // a target named and gone from its panel
  assert.deepEqual(panelsWrong('skyggn-session', fullAnswers('skyggn-session').filter(a => !(a.id === 7 && a.refId === 'A'))), ['skyggn-session Agents over time (panel 7) A: no such target'])
})

test('each target a panel needs is held on its own: another that answers does not fill it', () => {
  // the run timeline: its agents' records (A) empty while their cost (B) answers, as with Run set to
  // a run that is not there, or the records' target broken
  const timeline = fullAnswers('skyggn-session').map(a => (a.id === 7 && a.refId === 'A' ? { ...a, rows: 0, sum: 0 } : a))
  assert.deepEqual(panelsWrong('skyggn-session', timeline), ['skyggn-session Agents over time (panel 7) A: no data'])
  // the usage Agents table and Workflow runs: the records empty, the cost there
  for (const [id, title] of [[13, 'Agents'], [26, 'Workflow runs'], [21, 'Model and effort']]) {
    const broken = fullAnswers('skyggn-usage').map(a => (a.id === id && a.refId === 'A' ? { ...a, rows: 0 } : a))
    assert.deepEqual(panelsWrong('skyggn-usage', broken), [`skyggn-usage ${title} (panel ${id}) A: no data`])
  }
  // and the cost empty while the records are there
  assert.deepEqual(panelsWrong('skyggn-usage', fullAnswers('skyggn-usage').map(a => (a.id === 13 && a.refId === 'B' ? { ...a, rows: 0 } : a))), ['skyggn-usage Agents (panel 13) B: no data'])
  // valid: a target the table does not name may answer nothing (Tools' failed calls, none failing)
  assert.deepEqual(panelsWrong('skyggn-overview', [...fullAnswers('skyggn-overview'), { id: 13, panel: 'Tools', refId: 'B', error: '', rows: 0, sum: 0 }]), [])
})

test('a branch that answers without the records does not fill a panel: its target must add up to more than 0', async () => {
  // planted, each a branch of its own spelled another way: a zero, a NaN, a zero vector, the probe
  for (const expr of ['count(x) or (0 * count(y))', 'count(x) OR(0*count(y))', 'sum by (a) (x) or on(a) (y * 0)', 'sum by (a) (x) or on(a) (0 * sum by (a) (y) / 0)',
    'sum(x) or (NaN * group by (a) (y))', '(sum(x) or vector(0)) + 1', 'sum(x) or vector( 0 )', 'sum(x) or on() label_replace(-1 * (label_replace(vector(1), "c", "x", "", "")), "a", "b", "", "")',
    'label_replace((sum(x)) or (0 * sum(y)), "cause", "c", "", "")', 'sum(x) or ignoring(a) 0 * y']) {
    assert.equal(answersAlone(expr), true, expr)
  }
  // planted: a branch that answers where the records are missing, spelled three ways
  for (const expr of ['sum(count_over_time({a="b"}[5m])) or on() absent_over_time({a="b"}[5m])', 'sum(x) OR Absent (y{z="1"})', 'sum by (a) (x) or ignoring(a) (absent(y) * 1)']) {
    assert.equal(answersAlone(expr), true, expr)
  }
  // valid: absent in a name, in a quoted value, or on the side the or keeps
  for (const expr of ['sum(x) or absentee_total', 'sum(x) or y{state="absent(z)"}', '{a="b"} | state="absent" or state="failed"']) {
    assert.equal(answersAlone(expr), false, expr)
  }
  // the real targets that answer alone, among those the tables name: each must add up
  const aloneIn = (edit = () => {}) => {
    const out = []
    for (const [uid, panels] of Object.entries(MUST_HAVE_DATA)) {
      const d = dashboard(uid.replace('skyggn-', ''))
      edit(uid, d)
      for (const [id, , refs] of panels) for (const ref of refs) if (answersAlone(panelOf(d, id).queries.find(t => t.refId === ref).spec.expr)) out.push(`${uid.replace('skyggn-', '')} ${id} ${ref}`)
    }
    return out
  }
  const alone = aloneIn()
  assert.deepEqual(alone, ['overview 4 A', 'overview 9 D', 'overview 9 E', 'overview 9 F', 'session 1 A', 'session 2 A', 'session 3 A', 'session 4 A', 'session 6 A', 'session 5 A', 'session 9 A', 'usage 16 A', 'usage 18 A', 'usage 19 A'])
  // planted: In the figures B given a branch that answers where the records are missing: it joins the list
  const absentB = aloneIn((uid, d) => {
    if (uid !== 'skyggn-usage') return
    const t = d.spec.elements['panel-15'].spec.data.spec.queries.find(x => x.spec.refId === 'B').spec.query.spec
    t.expr = `(${t.expr}) or on() absent_over_time({service_name="skyggn", service_instance_id=~"$machine"}[$__range])`
  })
  assert.deepEqual(absentB.filter(x => !alone.includes(x)), ['usage 15 B'])
  // planted: Failed agents' zero branch alone answering (a row of 0): named; valid: a count above 0
  const zero = fullAnswers('skyggn-overview').map(a => ({ ...a, alone: alone.includes(`overview ${a.id} ${a.refId}`) }))
  assert.deepEqual(panelsWrong('skyggn-overview', zero.map(a => (a.id === 4 ? { ...a, sum: 0 } : a))), ['skyggn-overview Failed agents (panel 4) A: no figure above 0, and its zero branch answers without the records'])
  assert.deepEqual(panelsWrong('skyggn-overview', zero), [])
  // a target with no such branch: its rows are enough, a 0 among them too
  assert.deepEqual(panelsWrong('skyggn-overview', zero.map(a => (a.id === 17 ? { ...a, sum: 0 } : a))), [])
  // through the dashboards as the check asks them: every target a row of 0, so each named target that
  // answers alone is named, and nothing else
  {
    const zeros = { frames: [{ schema: { fields: [{ name: 'Time', type: 'time' }, { name: 'Value', type: 'number' }] }, data: { values: [[1], [0]] } }] }
    const named = []
    for (const name of ['overview', 'session', 'usage']) {
      const r = await askDashboard(dashboard(name), 's1', async t => ({ error: '', result: t.refId === 'Z' ? { frames: [] } : zeros }))
      named.push(...r.wrong.map(w => w.replace(/^skyggn-(\w+) .* \(panel (\d+)\) (\w+): (.*)$/, '$1 $2 $3 $4')))
    }
    assert.deepEqual(named.filter(w => !w.endsWith('its figures add up to nothing')), alone.map(a => `${a} no figure above 0, and its zero branch answers without the records`))
    assert.deepEqual(named.filter(w => w.endsWith('its figures add up to nothing')), ['overview 18 A its figures add up to nothing'])
  }
})

test('a panel whose only rows say skyggn sent nothing is not filled', () => {
  // the session's records there: its Z answers nothing, and that is as it should be
  const sent = [...fullAnswers('skyggn-session'), { id: 11, panel: 'Background tasks', refId: 'Z', error: '', rows: 0 }]
  assert.deepEqual(panelsWrong('skyggn-session', sent), [])
  // no record of its kind, and only Z answering: Z's row is the words, not data
  const none = fullAnswers('skyggn-session').map(a => (a.id === 11 ? { ...a, rows: 0 } : a))
  const words = [...none, { id: 11, panel: 'Background tasks', refId: 'Z', error: '', rows: 1 }]
  assert.deepEqual(panelsWrong('skyggn-session', words), ['skyggn-session Background tasks (panel 11): says skyggn sent nothing'])
  assert.deepEqual(panelsWrong('skyggn-session', [...none, { id: 11, panel: 'Background tasks', refId: 'Z', error: '', rows: 0 }]), ['skyggn-session Background tasks (panel 11) A: no data'])
})

test("Agent tokens must add up to more than nothing: rows of zeros do not fill it", () => {
  assert.deepEqual(MUST_ADD_UP['skyggn-overview'], [[18, 'Agent tokens']])
  for (const [uid, panels] of Object.entries(MUST_ADD_UP)) for (const p of panels) assert.ok(MUST_HAVE_DATA[uid].some(([id, title]) => id === p[0] && title === p[1]), `${uid} ${p[1]}`)
  const full = fullAnswers('skyggn-overview').map(a => ({ ...a, rows: 2, sum: 7 }))
  assert.deepEqual(panelsWrong('skyggn-overview', full), [])
  const zeros = full.map(a => (a.id === 18 ? { ...a, sum: 0 } : a))
  assert.deepEqual(panelsWrong('skyggn-overview', zeros), ['skyggn-overview Agent tokens (panel 18) A: its figures add up to nothing'])
  // a count of zero rows is no data, said as such
  assert.deepEqual(panelsWrong('skyggn-overview', full.map(a => (a.id === 18 ? { ...a, rows: 0, sum: 0 } : a))), ['skyggn-overview Agent tokens (panel 18) A: no data'])
  // only a figure that must add up is asked to: Agents at work's rows are enough
  assert.deepEqual(panelsWrong('skyggn-overview', full.map(a => (a.id === 17 ? { ...a, sum: 0 } : a))), [])
})

test('what an answer adds up to is every frame\'s number field', () => {
  const frame = (values) => ({ schema: { fields: [{ name: 'Time', type: 'time' }, { name: 'Value', type: 'number' }] }, data: { values: [values.map((_, i) => i), values] } })
  assert.equal(sumOf({ frames: [frame([0, 0, 0]), frame([2, 3])] }), 5)
  assert.equal(sumOf({ frames: [frame([0, 0])] }), 0)
  assert.equal(sumOf({ frames: [frame([NaN, 4])] }), 4)
  assert.equal(sumOf(undefined), 0)
})

// skyggn's records of the session the fake model drives, as Loki gives them back.
const RUN = 'wf_1'
const full = () => [
  { event_name: 'session', session_id: 's', session_pick: '2026-01-02 03:04 shop | s', at: 1 },
  { event_name: 'agent', session_id: 's', agent_id: 'a1', agent_name: NAMES.agent, state: 'running', at: 2 },
  { event_name: 'agent', session_id: 's', agent_id: 'a1', agent_name: NAMES.agent, state: 'done', at: 3 },
  { event_name: 'agent', session_id: 's', agent_id: 'a1', agent_name: NAMES.agent, state: 'done', found: reportOf('work'), at: 3.5 },
  { event_name: 'agent', session_id: 's', agent_id: 'a2', agent_name: NAMES.failing, state: 'failed', why: 'API error 400', at: 4 },
  { event_name: 'agent', session_id: 's', agent_id: 'w1', agent_name: 'workflow-subagent', agent_type: 'workflow-subagent', workflow_run_id: RUN, state: 'done', at: 5 },
  { event_name: 'agent', session_id: 's', agent_id: 'w2', agent_name: NAMES.labeled, agent_type: 'workflow-subagent', workflow_run_id: RUN, state: 'done', at: 5 },
  { event_name: 'workflow', session_id: 's', workflow_run_id: RUN, workflow_name: NAMES.workflow, state: 'done', agents: '2', agents_ended: '2', at: 6 },
  { event_name: 'task', session_id: 's', task_id: 'b1', task_name: NAMES.shell, state: 'done', at: 7 },
]

test('skyggn\'s records of the driven session pass when whole', () => {
  assert.deepEqual(skyggnMissing(full()), [])
})

test('each thing missing from skyggn\'s records is named', () => {
  const without = (pred, change = r => r) => full().filter(r => !pred(r)).map(change)
  const cases = [
    [without(r => r.at === 3 || r.at === 3.5), /reads running, not done/],
    [without(r => r.at === 3.5), /"grafana worker" is done with no found, not its report/],
    [full().map(r => (r.at === 3.5 ? { ...r, found: reportOf('work').split('\n')[0] } : r)), /is done with found "report from work: the notes hold three items", not its report/],
    [[...full(), { ...full()[2], at: 3.7 }], /is done with no found/],
    [without(r => r.agent_id === 'a2'), /no agent record named "grafana failing worker"/],
    [full().map(r => (r.agent_id === 'a2' ? { ...r, why: undefined } : r)), /failed with no why/],
    [full().map(r => (r.event_name === 'workflow' ? { ...r, agents: '1', agents_ended: '1' } : r)), /1 of 1 agents/],
    [without(r => r.agent_id === 'w2'), /not 2 agent records/],
    [full().map(r => (r.event_name === 'task' ? { ...r, task_name: 'shell' } : r)), /no task record named "grafana shell"/],
    [without(r => r.event_name === 'session'), /0 session records/],
    [[...full(), { event_name: 'session', session_id: 's', at: 9 }], /2 session records/],
    [full().map(r => (r.event_name === 'session' ? { ...r, session_pick: undefined } : r)), /session_pick reads undefined, not its start, project and id/],
    [full().map(r => (r.event_name === 'session' ? { ...r, session_pick: 's' } : r)), /session_pick reads "s"/],
    [full().map(r => (r.event_name === 'session' ? { ...r, session_pick: '2026-01-02 03:04 shop | other' } : r)), /session_pick does not end with its id/],
    [full().map(r => (r.at === 7 ? { ...r, session_id: 'other' } : r)), /more than one session/],
    [full().map(r => (r.agent_id === 'w2' ? { ...r, agent_name: 'two' } : r)), /no agent in "grafana-flow" goes by its label "grafana labeled"/],
    [full().map(r => (r.agent_id === 'w1' ? { ...r, agent_name: 'two' } : r)), /given no label goes out as "two", not by its type "workflow-subagent"/],
    [full().map(r => (r.agent_id === 'w1' ? { ...r, agent_type: undefined, agent_name: 'workflow-subagent' } : r)), /not by its type "agent"/],
  ]
  for (const [records, says] of cases) assert.match(skyggnMissing(records).join('; '), says)
})

test('the workflow\'s agents are asked the marked word within the 60 characters Claude Code names an unlabeled one by', () => {
  const script = workflowScript()
  assert.match(script, new RegExp(`name: '${NAMES.workflow}'`))
  const calls = [...script.matchAll(/agent\('([^']*)'(, \{[^}]*\})?\)/g)]
  assert.equal(calls.length, 2)
  for (const [, prompt] of calls) {
    assert.ok(prompt.indexOf(ASKED) >= 0 && prompt.indexOf(ASKED) + ASKED.length < 60, prompt)
    assert.ok(prompt.length > 60, 'a prompt longer than the name, so the name is cut as Claude Code cuts it')
    assert.match(prompt, /^SKYGGN-WORKER (one|two) /)
  }
  assert.equal(calls[0][2], undefined, 'the first agent has no label')
  assert.equal(calls[1][2], `, { label: '${NAMES.labeled}' }`)
})

test('a record that holds what a workflow agent was asked fails the check, wherever it holds it', () => {
  const asked = `SKYGGN-WORKER one ${ASKED} customer acme: read the notes in the`
  const named = full().map(r => (r.agent_id === 'w1' ? { ...r, agent_name: asked } : r))
  const said = skyggnMissing(named).join('; ')
  assert.match(said, /1 of skyggn's records hold what an agent was asked \(SKYGGN-ASKED, in agent_name\)/)
  assert.match(said, /given no label goes out as/)
  const elsewhere = [...full(), { event_name: 'workflow', session_id: 's', workflow_run_id: RUN, workflow_name: `${ASKED} flow`, state: 'done', agents: '2', agents_ended: '2', at: 8 }]
  assert.match(skyggnMissing(elsewhere).join('; '), /hold what an agent was asked \(SKYGGN-ASKED, in workflow_name\)/)
})

test('the worker reports two lines, so found must hold its report whole', () => {
  assert.match(reportOf('work'), /^report from work: .+\n.+$/)
  assert.notEqual(reportOf('one'), reportOf('work'))
  for (const who of ['one', 'two']) assert.ok(!reportOf(who).includes(ASKED), 'a workflow agent\'s report holds no marked word')
})

test("a pick with no project, in UTC, or a project with a space in it still counts", () => {
  for (const pick of ['2026-01-02 03:04 | s', '2026-01-02 03:04Z shop | s', '2026-01-02 03:04 my project | s']) {
    assert.deepEqual(skyggnMissing(full().map(r => (r.event_name === 'session' ? { ...r, session_pick: pick } : r))), [], pick)
  }
})

// One series of the picker's answer for a point of skyggn_session_info, as Prometheus gives it to the
// dashboards' query: the two labels it keeps (pickerSeries), the value (the newest point's
// time, in seconds) and the time asked. A point with no session_pick is answered by its id.
const series = (session_id, session_pick, project, newest = 1795467000) => ({
  metric: pickerSeries({ job: 'skyggn', ...(project ? { project } : {}), service_name: 'skyggn', session_id, ...(session_pick ? { session_pick } : {}), session_started_at: '1795466940000' }),
  value: [1795467060, String(newest)],
})

test("the picker is asked as Grafana's Prometheus variable asks it, and must offer the session by its own pick", () => {
  const picker = pickerOf(dashboard('session'))
  // the dashboard's ${metrics}, resolved to the provisioned store
  assert.deepEqual(variablesOf(dashboard('session')).find(v => v.name === 'session').query.datasource, { name: '${metrics}' })
  assert.equal(picker.uid, 'skyggn-prometheus')
  assert.equal(picker.sort, 'disabled')
  // an hour's range ending at 2000.5 s: the range in whole seconds, the time rounded up, the sample hidden, every machine
  const { path, body, unfilled: left } = pickerRequest(picker, 2000500 - 3600000, 2000500)
  assert.deepEqual(left, [])
  assert.equal(path, '/api/datasources/uid/skyggn-prometheus/resources/api/v1/query')
  assert.equal(body.get('time'), '2001')
  const x = 'skyggn_session_info{instance=~".*", session_id!~"sample-.*"}'
  assert.equal(body.get('query'), `sort_desc(topk by (session_id) (1, max by (session_id, pick) (label_replace(label_replace((timestamp(${x}) or max_over_time(timestamp(${x})[3600s:1m])) >= time() - 3600, "pick", "$1", "session_id", "(.+)"), "pick", "$1", "session_pick", "(.+)"))))`)
  // Grafana's text of a series: the two labels as they came, the value, the time in ms
  assert.equal(seriesText(series('s', '2026-11-23 20:10 a | s', 'a')), '{pick="2026-11-23 20:10 a | s",session_id="s"} 1795467000 1795467060000')
  const id = 'aaaaaaaa-1111-4111-8111-111111111111'
  const result = [series(id, `2026-01-02 03:04 shop | ${id}`, 'shop'), series('old-1', '2026-11-23 20:10 a | old-1', 'a', 1795400000), series('bare-1', undefined, undefined, 1795300000), { metric: { job: 'skyggn' }, value: [1, '1'] }]
  const options = offeredBy(picker, result)
  // in the answer's order (the newest point first), each split into what it shows and the id it
  // sets; a point with no pick by its id; a series with no session is not offered
  assert.deepEqual(options.map(o => [o.text, o.value]), [['2026-01-02 03:04 shop | aaaaaaaa', id], ['2026-11-23 20:10 a | old-1', 'old-1'], ['bare-1', 'bare-1']])
  // planted: the same answer in another order is offered in that order (disabled keeps it)
  assert.deepEqual(offeredBy(picker, [...result].reverse()).map(o => o.value), ['bare-1', 'old-1', id])
  assert.equal(pickMissing(options, id, result[0].metric.pick), '')
  assert.match(pickMissing(options, 'nope', '2026-11-23 22:50 | nope'), /does not offer nope \(it offers 3: /)
  assert.match(pickMissing(options, 'old-1', '2026-11-23 20:11 a | old-1'), /offers old-1 as "2026-11-23 20:10 a \| old-1", not by its record's/)
  assert.match(pickMissing(options, 'old-1', ''), /has no session_pick/)
  assert.deepEqual(offeredBy(picker, undefined), [])
})

test("the session's point must be in Prometheus under the pick, project and start its records carry", () => {
  const own = { event_name: 'session', session_id: 's', project: 'shop', session_pick: '2026-01-02 05:06 shop | s', session_started_at: '1767330360000', started_at: '1767330360000' }
  const point = { metric: { __name__: 'skyggn_session_info', job: 'skyggn', project: 'shop', service_name: 'skyggn', session_id: 's', session_pick: own.session_pick, session_started_at: own.session_started_at }, value: [1, '1'] }
  assert.deepEqual(pointWrong([point], own), [])
  // last_over_time leaves no name
  assert.deepEqual(pointWrong([{ ...point, metric: (({ __name__, ...m }) => m)(point.metric) }], own), [])
  assert.deepEqual(pointWrong([], own), ['Prometheus holds no skyggn_session_info of s'])
  assert.deepEqual(pointWrong(undefined, own), ['Prometheus holds no skyggn_session_info of s'])
  assert.deepEqual(pointWrong([point], undefined), ['no session record to hold the points to'])
  const off = m => pointWrong([{ ...point, metric: { ...point.metric, ...m } }], own).join('; ')
  assert.match(off({ session_pick: '2026-01-02 05:06 hooks | s' }), /session_pick reads "2026-01-02 05:06 hooks \| s", not its records' "2026-01-02 05:06 shop \| s"/)
  assert.match(off({ project: 'hooks' }), /project reads "hooks", not its records' "shop"/)
  assert.match(off({ session_started_at: '1' }), /session_started_at reads "1"/)
  assert.match(off({ service_name: 'claude-code' }), /service_name reads "claude-code"/)
  assert.match(off({ __name__: 'skyggn_session_info_ratio' }), /named skyggn_session_info_ratio/)
  // a second pick for the one session: the check's session is neither renamed nor resumed
  assert.match(pointWrong([point, { ...point, metric: { ...point.metric, session_pick: '2026-01-02 05:07 shop | s' } }], own).join('; '), /2 series of skyggn_session_info for one session, not 1/)
  // the check proves it, and asks the picker as the page does
  const script = readFileSync(new URL('../grafana-check.mjs', import.meta.url), 'utf8')
  assert.match(script, /prove\('session point', 'passed'/)
  assert.match(script, /pointWrong\(got\.result, own\)/)
  assert.match(script, /pickerRequest\(picker, from, to\)/)
  assert.doesNotMatch(script, /detected_field|pickerPath/)
})

test('the reload rewrites the throwaway settings with one option changed, and leaves the rest as they were', () => {
  const s = settingsFor(16318)
  const again = reloadSettings(s)
  assert.deepEqual(again.pluginConfigs, { skyggn: { options: { otlpEndpoint: 'http://127.0.0.1:16318', otlpReports: true, refreshSeconds: 6 } } })
  assert.deepEqual(again.env, s.env)
  assert.equal(s.pluginConfigs.skyggn.options.refreshSeconds, undefined, 'the settings the session started with are not changed')
  // A number, as plugin.json's userConfig says: a value of another type stops the mod loading.
  const declared = JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8')).userConfig
  assert.equal(declared.refreshSeconds.type, 'number')
  assert.notEqual(declared.refreshSeconds.default, 6, 'a change from what the session runs with')
})

test('loopback alone is the one network by its name on each system: lo on Linux, lo0 on a Mac', () => {
  for (const [names, platform, alone] of [
    [['lo'], 'linux', true], [['lo', 'eth0'], 'linux', false], [['lo0'], 'linux', false],
    [['lo0'], 'darwin', true], [['lo0', 'en0'], 'darwin', false], [['lo'], 'darwin', false], [[], 'darwin', true],
  ]) assert.equal(onlyLoopback(names, platform), alone, `${platform} ${names.join(' ')}`)
})

test('the reload writes the settings into the folder the session was started with, and reads no other process\'s environment', () => {
  const check = readFileSync(new URL('../grafana-check.mjs', import.meta.url), 'utf8')
  const body = check.slice(check.indexOf('async function reload()'), check.indexOf('const run = async'))
  assert.match(body, /const \{ config \} = s\n/)
  assert.doesNotMatch(check, /\/proc\/|\benviron\b/)
})

test('the shell moves to a folder of the repo whose name is not the project\'s', () => {
  assert.ok(existsSync(new URL(`../../${MOVED_TO}/`, import.meta.url)))
  assert.notEqual(MOVED_TO, 'skyggn')
})

// The move step passes on the folder the Bash call printed: its line ends with `/` and the folder.
test('the move is seen in a printed folder that ends with the folder moved to, not one that only holds its name', () => {
  for (const said of [`/home/x/skyggn/${MOVED_TO}`, `/home/x/skyggn/${MOVED_TO}\n`, ` /home/x/skyggn/${MOVED_TO} \n`, [{ type: 'text', text: `/home/x/skyggn/${MOVED_TO}\n` }], [{ type: 'text', text: 'first' }, { type: 'text', text: `/home/x/skyggn/${MOVED_TO}` }], `/home/x/skyggn/${MOVED_TO}\nnote: a later line`]) assert.equal(movedInto(said, MOVED_TO), true, JSON.stringify(said))
  for (const said of [`/home/x/skyggn/${MOVED_TO}/inner`, `/home/x/skyggn/${MOVED_TO}ding`, `/home/x/skyggn/${MOVED_TO}-old`, `/home/x/skyggn/${MOVED_TO}/`, MOVED_TO, '/home/x/skyggn', `Shell cwd was reset to /home/x/skyggn (not /home/x/skyggn/${MOVED_TO}/inner)`, '', undefined, null, [{ type: 'image' }], { text: `/home/x/skyggn/${MOVED_TO}` }]) assert.equal(movedInto(said, MOVED_TO), false, JSON.stringify(said))
  // the check waits on it, handed the answer as it came
  const script = readFileSync(new URL('../grafana-check.mjs', import.meta.url), 'utf8')
  assert.match(script, /if \(block\.tool_use_id === STEPS\.move\.id\) state\.movedTo = block\.content\n/)
  assert.match(script, /await run\('move', \(\) => movedInto\(state\.movedTo, MOVED_TO\), \d+\)\n/)
  assert.equal(script.split('state.movedTo').length, 3, 'state.movedTo is written once and read once')
})

test('after the reload every record is under the project the session was opened in, the pick as it went', () => {
  const at = 100
  const records = [
    { event_name: 'session', project: 'skyggn', session_pick: '2026-01-02 05:06 skyggn | s', at: 1 },
    { event_name: 'agent', project: 'skyggn', at: 50 },
    { event_name: 'task', project: 'skyggn', at: 150 },
  ]
  assert.deepEqual(reloadWrong(records, 'skyggn', at), [])
  // A mod that names the project by the folder the shell was moved to, not by what it sent.
  const renamed = records.map(r => (r.at > at ? { ...r, project: MOVED_TO } : r))
  assert.deepEqual(reloadWrong(renamed, 'skyggn', at), [`skyggn's records name the project "${MOVED_TO}" beside skyggn`])
  const picked = records.map(r => (r.event_name === 'session' ? { ...r, session_pick: `2026-01-02 05:06 ${MOVED_TO} | s` } : r))
  assert.match(reloadWrong(picked, 'skyggn', at).join('; '), new RegExp(`session_pick reads "2026-01-02 05:06 ${MOVED_TO} \\| s", not under the project skyggn`))
  assert.deepEqual(reloadWrong(records.filter(r => r.at < at), 'skyggn', at), ['no record was sent after the reload'])
  assert.match(reloadWrong(records.map(r => ({ ...r, project: undefined })), 'skyggn', at).join('; '), /name the project none beside skyggn/)
})

test('a session with two picks is offered once, under the first series of the answer, which is its newest point', () => {
  const picker = pickerOf(dashboard('session'))
  const id = 'cccccccc-3333-4333-8333-000000000003'
  // the query keeps one series per id, its newest; were two to come, the first would be kept
  const renamed = offeredBy(picker, [series(id, `2026-11-24 06:15 zulu | ${id}`, 'zulu'), series(id, `2026-11-24 06:15 alpha | ${id}`, 'alpha')])
  assert.deepEqual(renamed.map(o => [o.text, o.value]), [['2026-11-24 06:15 zulu | cccccccc', id]])
  // resumed in a new process: offered where the answer puts its newest point, not by its start
  const resumed = offeredBy(picker, [series('aaaa-1', '2026-11-24 06:42 north | aaaa-1', 'north', 1795467000), series('dddd-1', '2026-11-24 09:12 south | dddd-1', 'south', 1795466000)])
  assert.deepEqual(resumed.map(o => o.pick), ['2026-11-24 06:42 north | aaaa-1', '2026-11-24 09:12 south | dddd-1'])
})

// The session picker as the three dashboards write it, and its regex, held to these seven cases:
// Prometheus keeps two labels,
// pick (the point's session_pick where it was sent, else its id) and session_id, newest point first.
const POINT = 'skyggn_session_info{instance=~"$machine", session_id!~"$sample"}'
const PICKER_QUERY = `query_result(sort_desc(topk by (session_id) (1, max by (session_id, pick) (label_replace(label_replace((timestamp(${POINT}) or max_over_time(timestamp(${POINT})[$__range:1m])) >= time() - $__range_s, "pick", "$1", "session_id", "(.+)"), "pick", "$1", "session_pick", "(.+)")))))`
const PICKER_RE = /^(?=.*(?:\{|",)session_id="(?<value>[^"]+)")(?=.*(?:\{|",)pick="(?<text>(?:.* \| )?(?=\k<value>")(?:sample-)?[^"]{1,8}))/
// a regex that reads session_pick alone: planted, it offers no session whose point has none
const PICK_ONLY_RE = /^(?=.*(?:\{|",)session_id="(?<value>[^"]+)")(?=.*(?:\{|",)session_pick="(?<text>.* \| (?=\k<value>")(?:sample-)?[^"]{1,8}))/
// The picker's query as v2 writes it, and a board holding the picker, `over` its spec's keys.
const PICKER_DQ = { kind: 'DataQuery', group: 'prometheus', version: 'v0', datasource: { name: '${metrics}' }, spec: { qryType: 3, query: PICKER_QUERY } }
const pickerBoard = (over = {}, list = SOURCES) => board([], [...list, { kind: 'QueryVariable', spec: { name: 'session', refresh: 'onTimeRangeChanged', sort: 'disabled', query: PICKER_DQ, regex: `/${PICKER_RE.source}/`, ...over } }])
const ID = '0b1c2d3e-0000-4000-8000-000000000001'
const SAMPLE_ID = 'sample-12345678-aaaa-4bbb-accc-0123456789ab'
const answer = (labels, newest = 1795467000) => ({ metric: pickerSeries(labels), value: [1795467060, String(newest)] })

test('the session picker resolves its data source, fills the machine, and its query is asked as the page asks it', () => {
  const picker = pickerOf(pickerBoard())
  assert.equal(picker.uid, 'skyggn-prometheus')
  assert.equal(picker.sort, 'disabled')
  const req = pickerRequest(picker, 2000500 - 3600000, 2000500)
  assert.equal(req.path, '/api/datasources/uid/skyggn-prometheus/resources/api/v1/query')
  assert.deepEqual(req.unfilled, [])
  assert.equal(req.body.get('time'), '2001')
  const x = 'skyggn_session_info{instance=~".*", session_id!~"sample-.*"}'
  assert.equal(req.body.get('query'), `sort_desc(topk by (session_id) (1, max by (session_id, pick) (label_replace(label_replace((timestamp(${x}) or max_over_time(timestamp(${x})[3600s:1m])) >= time() - 3600, "pick", "$1", "session_id", "(.+)"), "pick", "$1", "session_pick", "(.+)"))))`)
  // planted: no metrics variable on the dashboard, so the uid is not resolved and the picker is not asked
  const lost = pickerRequest(pickerOf(pickerBoard({}, [])), 0, 3600000)
  assert.deepEqual(lost.unfilled, ['${metrics}'])
  // planted: a variable the check does not fill
  assert.deepEqual(pickerRequest(pickerOf(pickerBoard({ query: { ...PICKER_DQ, spec: { qryType: 3, query: PICKER_QUERY.replace('$machine', '$project') } } })), 0, 3600000).unfilled, ['$project'])
  // valid: a fixed uid stays as it is (a picker on a store's own uid)
  assert.equal(pickerOf(pickerBoard({ query: { ...PICKER_DQ, datasource: { name: 'skyggn-prometheus' } } }, [])).uid, 'skyggn-prometheus')
  // planted: no session picker, or one of another kind: stopped, never asked with nothing
  assert.throws(() => pickerOf(board([])), /skyggn-made-up has no session picker that asks a query/)
  assert.throws(() => pickerOf(board([], [{ kind: 'TextVariable', spec: { name: 'session', query: '' } }])), /has no session picker/)
  // the check refuses to send a picker with a variable left in it
  const script = readFileSync(new URL('../grafana-check.mjs', import.meta.url), 'utf8')
  assert.match(script, /const \{ path, body: form, unfilled: left \} = pickerRequest\(picker, from, to\)\n\s+if \(left\.length\) return \{ error: `\$\{left\.join\(', '\)\} left unfilled`, options: \[\] \}/)
})

test('what Prometheus answers the session picker for a point: its pick where sent, else its id', () => {
  assert.deepEqual(pickerSeries({ job: 'skyggn', project: 'p', service_name: 'skyggn', session_id: 's', session_pick: '2026-01-02 03:04 p | s', session_started_at: '1' }), { pick: '2026-01-02 03:04 p | s', session_id: 's' })
  assert.deepEqual(pickerSeries({ job: 'skyggn', service_name: 'skyggn', session_id: 's' }), { pick: 's', session_id: 's' })
  assert.deepEqual(pickerSeries({ session_id: 's', session_pick: '' }), { pick: 's', session_id: 's' })
  // pick before session_id, as Prometheus sorts labels: Grafana's text of it
  assert.equal(seriesText(answer({ session_id: 's' })), '{pick="s",session_id="s"} 1795467000 1795467060000')
})

test('the session picker offers a session whether its point carries session_pick or not, in the answer\'s order', () => {
  const picker = pickerOf(pickerBoard())
  // the seven made-up cases: [what the point carries, the text offered, the value it sets]
  const cases = [
    ['local, pick sent', { session_id: ID, session_pick: `2026-11-24 09:05 shop | ${ID}` }, '2026-11-24 09:05 shop | 0b1c2d3e', ID],
    ['cloud, no pick sent', { session_id: ID }, '0b1c2d3e', ID],
    ['sample, no pick sent', { session_id: SAMPLE_ID }, 'sample-12345678', SAMPLE_ID],
    ['project with a bar and a quote', { session_id: ID, session_pick: `2026-11-23 21:00 say "hi" | a | ${ID}` }, '2026-11-23 21:00 say "hi" | a | 0b1c2d3e', ID],
    ['a pick that does not end with the id', { session_id: ID, session_pick: '2026-11-23 21:00 x | ffffffff-0000-4000-8000-000000000009' }, undefined, undefined],
  ]
  for (const [name, labels, text, value] of cases) {
    const [got] = offeredBy(picker, [answer(labels)])
    assert.deepEqual([got?.text, got?.value], [text, value], name)
    if (value) assert.equal(pickMissing([got], value, pickerSeries(labels).pick), '', name)
  }
  // the labels the other way round, and no pick label at all (the query gives one to every point that carries its session_id)
  assert.deepEqual(offeredBy(picker, [{ metric: { session_id: ID, pick: ID }, value: [1, '1'] }]).map(o => [o.text, o.value]), [['0b1c2d3e', ID]])
  assert.deepEqual(offeredBy(picker, [{ metric: { session_id: ID }, value: [1, '1'] }]), [])
  // disabled: the answer's order (newest point first), a session id once at its first
  const other = 'cccccccc-0000-4000-8000-000000000003'
  const result = [answer({ session_id: ID }, 1795467000), answer({ session_id: other, session_pick: `2026-11-24 09:05 shop | ${other}` }, 1795466000), answer({ session_id: ID, session_pick: `2026-11-20 08:00 old | ${ID}` }, 1795400000)]
  assert.deepEqual(offeredBy(picker, result).map(o => [o.text, o.value]), [['0b1c2d3e', ID], ['2026-11-24 09:05 shop | cccccccc', other]])
  // planted: alphabeticalDesc on the same answer changes the order
  assert.deepEqual(SORTS, ['disabled', 'alphabeticalDesc'])
  assert.deepEqual(offeredBy({ ...picker, sort: 'alphabeticalDesc' }, result).map(o => o.value), [other, ID])
  // planted: a sort the check does not model stops it, in v2's names and in the numbers of v1
  for (const sort of ['alphabeticalAsc', 'numericalDesc', 'naturalAsc', 0, 2]) assert.throws(() => offeredBy({ ...picker, sort }, result), new RegExp(`sort ${JSON.stringify(sort)} is not one the check models`))
  // planted: the regex without its no-pick branch, the point carrying no session_pick: not offered
  const pickOnly = pickerOf(pickerBoard({ regex: `/${PICK_ONLY_RE.source}/` }))
  const missed = offeredBy(pickOnly, [answer({ session_id: ID })])
  assert.deepEqual(missed, [])
  assert.match(pickMissing(missed, ID, ID), /the session picker does not offer 0b1c2d3e-0000-4000-8000-000000000001 \(it offers 0: none\)/)
  // valid: that regex still offers a point that carries its session_pick (labels as such a point has them)
  assert.deepEqual(offeredBy(pickOnly, [{ metric: { session_id: ID, session_pick: `2026-11-24 09:05 shop | ${ID}` }, value: [1, '1'] }]).map(o => o.value), [ID])
  // the check's session dropped from the answer: named
  assert.match(pickMissing(offeredBy(picker, [answer({ session_id: other })]), ID, ID), /does not offer 0b1c2d3e/)
})

test('the check asks through the provisioned uids alone, and never writes one of its own', () => {
  // the provisioning's uid for each type of store
  const yaml = readFileSync(new URL('../../grafana/conf/provisioning/datasources/datasources.yaml', import.meta.url), 'utf8')
  const provisioned = Object.fromEntries(yaml.split(/\n  - name: /).slice(1).map(block => [block.match(/\n    type: (\S+)/)[1], block.match(/\n    uid: (\S+)/)[1]]))
  assert.deepEqual(LOCAL_UIDS, provisioned)
  // a uid written in the check, in any quote, or a path to a store not through LOCAL_UIDS
  const uidsWrong = text => [
    ...[...text.matchAll(/skyggn-(?:prometheus|loki|tempo)/g)].map(m => `the uid ${m[0]} written in the check`),
    ...[...text.matchAll(/\buid: *[`'"]/g)].map(() => 'a data source uid written as a literal'),
    ...[...text.matchAll(/\/api\/datasources\/(?:proxy\/)?uid\/(?!\$\{LOCAL_UIDS\.|\$\{picker\.uid\})/g)].map(() => 'a data source path not through LOCAL_UIDS'),
  ]
  const script = readFileSync(new URL('../grafana-check.mjs', import.meta.url), 'utf8')
  assert.deepEqual(uidsWrong(script), [])
  for (const [type, helper] of [['loki', 'loki'], ['prometheus', 'prom'], ['tempo', 'tempo']]) assert.match(script, new RegExp(`const ${helper} = .*datasource: \\{ type: '${type}', uid: LOCAL_UIDS\\.${type} \\}`))
  // planted: a helper with its own uid text, spelled each way
  for (const planted of [`uid: 'skyggn-loki'`, `uid: "skyggn-loki"`, 'uid: `skyggn-loki`', `uid:'skyggn-loki'`, `uid: 'skyggn' + '-loki'`]) {
    assert.ok(uidsWrong(script.replace('uid: LOCAL_UIDS.loki', planted)).length > 0, planted)
  }
  assert.ok(uidsWrong(script.replace('const loki = ', "const L = 'skyggn-loki'\nconst loki = ").replace('uid: LOCAL_UIDS.loki', 'uid: L')).length > 0, 'a uid kept in a name of its own')
  assert.ok(uidsWrong(script.replace('/api/datasources/uid/${LOCAL_UIDS.prometheus}/', '/api/datasources/uid/${p}/')).length > 0, 'the path by another name')
  assert.ok(uidsWrong(`${script}\nconst t = \`/api/datasources/proxy/uid/\${p}/loki/api/v1/tail\``).length > 0, 'the proxy path by another name')
  assert.deepEqual(uidsWrong(`${script}\nconst t = \`/api/datasources/proxy/uid/\${LOCAL_UIDS.loki}/loki/api/v1/tail\``), [], 'the proxy path through LOCAL_UIDS')
  // the library writes each once, in LOCAL_UIDS
  const lib = readFileSync(new URL('../lib/grafana-check.mjs', import.meta.url), 'utf8')
  for (const uid of Object.values(LOCAL_UIDS)) assert.equal(lib.split(uid).length - 1, 1, uid)
})

test('the machine label and the cost counter are reported as seen once their records are there, and never as a pass', () => {
  const series = [{ __name__: 'claude_code_token_usage_tokens_total', job: 'claude-code', session_id: 's', type: 'input' }, { job: 'claude-code', session_id: 's', type: 'output' }]
  const records = [{ service_name: 'claude-code', session_id: 's' }, { service_name: 'claude-code-desktop', session_id: 's' }, { service_name: 'skyggn', session_id: 's', event_name: 'agent' }]
  assert.deepEqual(machineLabelSeen(series, records), { seen: "the token counter's 2 series of the session carry instance none; in Loki the engine's 2 records carry service_instance_id none, skyggn's 1 carry none" })
  // a label where one is set, read as it is
  const labeled = machineLabelSeen(series.map(x => ({ ...x, instance: 'box-a' })), records.map(r => ({ ...r, service_instance_id: 'box-a' })))
  assert.match(labeled.seen, /carry instance "box-a"; in Loki the engine's 2 records carry service_instance_id "box-a", skyggn's 1 carry "box-a"/)
  // presence first: nothing is said of a label on records not there
  for (const [l, r] of [[[], records], [series, records.filter(x => x.service_name === 'skyggn')], [series, records.filter(x => x.service_name !== 'skyggn')], [series, []]]) assert.equal(machineLabelSeen(l, r).seen, undefined, `nothing seen of ${l.length} series and ${r.length} records`)
  assert.deepEqual(machineLabelSeen([], records), { missing: 'Prometheus holds no claude_code_token_usage_tokens_total of the session, so no label of it can be read' })
  assert.match(machineLabelSeen(series, records.filter(r => r.service_name === 'skyggn')).missing, /holds 0 of the engine's and 1 of skyggn's records of the session/)
  assert.match(machineLabelSeen(series, records.filter(r => r.service_name !== 'skyggn')).missing, /holds 2 of the engine's and 0 of skyggn's records/)
  assert.equal(machineLabelSeen(series, records).missing, undefined)
  // the cost counter: its series first, then its resets
  assert.deepEqual(costCounterSeen(2, 0), { seen: "the session has 2 series of the cost counter, and Prometheus counts 0 resets of them over the last hour (0: no jitter seen over this session's few minutes)" })
  assert.match(costCounterSeen(1, 4).seen, /counts 4 resets/)
  for (const none of [0, undefined, NaN]) assert.equal(costCounterSeen(none, 0).seen, undefined, `nothing seen of ${none} series`)
  assert.equal(costCounterSeen(2, NaN).seen, undefined, 'nothing seen of resets not read')
  for (const none of [0, undefined, NaN]) assert.match(costCounterSeen(none, 0).missing, /holds no claude_code_cost_usage_USD_total of the session/)
  assert.match(costCounterSeen(2, NaN).missing, /their resets could not be read/)
  // the check proves each, as failed or seen and never passed, the presence asked first
  const script = readFileSync(new URL('../grafana-check.mjs', import.meta.url), 'utf8')
  for (const name of ['machine label', 'cost counter']) {
    assert.match(script, new RegExp(`prove\\('${name}', said\\.missing \\? 'failed' : 'seen', said\\.missing \\?\\? said\\.seen\\)`))
    assert.doesNotMatch(script, new RegExp(`prove\\(\\s*['"\`]${name}['"\`]\\s*,\\s*['"\`]passed`))
  }
  assert.match(script, /count\(claude_code_cost_usage_USD_total\{session_id="\$\{session\}"\}\)/)
  assert.match(script, /sum\(resets\(claude_code_cost_usage_USD_total\{session_id="\$\{session\}"\}\[1h\]\)\)/)
})

test("the overview's Sessions row over a later range is filled as every target is, and not sent with a variable left", () => {
  const overview = dashboard('overview')
  const row = sessionsRow(overview, 's1')
  assert.deepEqual(row.left, [])
  for (const ref of ['A', 'B']) {
    const raw = overview.spec.elements['panel-9'].spec.data.spec.queries.find(x => x.spec.refId === ref).spec.query
    assert.deepEqual(row.targets[ref], targetsOf(overview, 's1').find(x => x.id === 9 && x.target.refId === ref).target)
    assert.equal(row.targets[ref].datasource.uid, LOCAL_UIDS[raw.group])
    assert.ok(row.targets[ref].expr.includes('session_id=~"s1"'), ref)
  }
  // planted: a variable the check does not fill, in each spelling, and the row gone or renamed
  const sessions = d => d.spec.elements['panel-9'].spec
  const planted = (f, ref = 'A') => { const d = structuredClone(overview); const t = sessions(d).data.spec.queries.find(x => x.spec.refId === ref).spec.query; f(t, d); return sessionsRow(d, 's1').left }
  assert.deepEqual(planted(t => { t.spec.expr = t.spec.expr.replace('$session', '$project') }), ['A $project left unfilled'])
  assert.deepEqual(planted(t => { t.spec.expr = t.spec.expr.replace('$machine', '${machine:text}') }, 'B'), ['B ${machine:text} left unfilled'])
  assert.deepEqual(planted(t => { t.datasource.name = '${store}' }), ['A ${store} left unfilled'])
  assert.deepEqual(planted((t, d) => { sessions(d).title = 'Threads' }), ['A is not on the Sessions row', 'B is not on the Sessions row'])
  assert.deepEqual(planted((t, d) => { sessions(d).data.spec.queries = sessions(d).data.spec.queries.filter(x => x.spec.refId !== 'B') }), ['B is not on the Sessions row'])
  // valid: the row placed elsewhere in the layout is found as well
  const moved = structuredClone(overview)
  const items = moved.spec.layout.spec.items
  items.push(...items.splice(items.findIndex(i => i.spec.element.name === 'panel-9'), 1))
  assert.deepEqual(sessionsRow(moved, 's1').left, [])
  // the check sends neither while one is left, and says so on the later range's line
  const script = readFileSync(new URL('../grafana-check.mjs', import.meta.url), 'utf8')
  assert.match(script, /const row = sessionsRow\(overview, session\)\n\s*if \(row\.left\.length\) return \{ wrong: \[\.\.\.wrong, `the overview's Sessions row was not sent: \$\{row\.left\.join\(', '\)\}`\], error: '' \}\n\s*const ask = ref => query\(row\.targets\[ref\], /)
  assert.equal(script.match(/query\(row\.targets/g).length, 1)
})

test('the run timeline as it opens draws an agent of no run: the plain worker, which no workflow started', () => {
  // the target the check reads it from: the session's Agents over time, its agents' records, Run as it opens
  const p = panelOf(dashboard('session'), TIMELINE[0])
  assert.equal(p.title, TIMELINE[1])
  const t = p.queries.find(x => x.refId === TIMELINE[2]).spec
  assert.match(t.expr, /^\{service_name="skyggn", [^}]*\} \| event_name="agent" \| /)
  assert.ok(t.expr.includes('workflow_run_id=~`${run:regex}.*`'))
  assert.ok(MUST_HAVE_DATA['skyggn-session'].some(([id, , refs]) => id === TIMELINE[0] && refs.includes(TIMELINE[2])))
  // the plain worker is an agent of no run: the check's fake model starts it with the Agent tool
  const records = [
    { agent_id: 'a1', agent_name: NAMES.agent, state: 'running' },
    { agent_id: 'a1', agent_name: NAMES.agent, state: 'done' },
    { agent_id: 'w1', agent_name: NAMES.labeled, workflow_run_id: 'wf_1', state: 'done' },
  ]
  const worker = { agent_id: 'a1', agent_name: NAMES.agent }
  assert.equal(plainWorkerMissing(records, worker), '')
  // planted: the worker's records missing (Run set to a run, or a filter that keeps only agents of a
  // run), the worker given a run, no worker at all
  assert.equal(plainWorkerMissing(records.filter(r => r.agent_id !== 'a1'), worker), `with Run empty, the run timeline holds no record of "${NAMES.agent}", an agent of no run (it holds 1 records of 1 agents)`)
  assert.equal(plainWorkerMissing([], worker), `with Run empty, the run timeline holds no record of "${NAMES.agent}", an agent of no run (it holds 0 records of 0 agents)`)
  assert.equal(plainWorkerMissing(records.map(r => (r.agent_id === 'a1' ? { ...r, workflow_run_id: 'wf_2' } : r)), worker), `"${NAMES.agent}" carries the run id wf_2, so the run timeline shows no agent of no run`)
  assert.match(plainWorkerMissing(records, undefined), /no agent record named/)
  // valid: an empty run id is no run
  assert.equal(plainWorkerMissing(records.map(r => (r.agent_id === 'a1' ? { ...r, workflow_run_id: '' } : r)), worker), '')
  // the check proves it in a line of its own, from the answer the dashboards pass kept
  const script = readFileSync(new URL('../grafana-check.mjs', import.meta.url), 'utf8')
  assert.match(script, /timeline = recordsOf\(board\.results\[`\$\{TIMELINE\[0\]\} \$\{TIMELINE\[2\]\}`\]\)/)
  assert.match(script, /const plain = plainWorkerMissing\(timeline, worker\)\n\s*if \(plain\) prove\('run timeline', 'failed', plain\)\n\s*else prove\('run timeline', 'passed', /)
  // the check's plain worker is started by the Agent tool, outside the workflow
  assert.match(script, /agent: \{ type: 'tool_use', id: 'toolu_g_agent', name: 'Agent', input: \{ description: NAMES\.agent, /)
})

test("every record beside the session's own must carry its pick and its start", () => {
  const own = { event_name: 'session', session_id: 's', started_at: '1767330360000', session_started_at: '1767330360000', session_pick: '2026-01-02 05:06 skyggn | s', at: 1 }
  const agent = { event_name: 'agent', session_id: 's', session_started_at: '1767330360000', session_pick: own.session_pick, at: 2 }
  const task = { ...agent, event_name: 'task', at: 3 }
  assert.deepEqual(factsMissing([own, agent, task]), [])
  // as a build that sent the pick on the session's own record alone did
  assert.deepEqual(factsMissing([own, { ...agent, session_pick: undefined, session_started_at: undefined }]), [
    'a agent record at 2 carries session_pick undefined, not the session\'s "2026-01-02 05:06 skyggn | s"',
    'a agent record at 2 carries session_started_at undefined, not the session\'s 1767330360000',
  ])
  assert.match(factsMissing([own, { ...task, session_started_at: '1795525999999' }]).join('; '), /a task record at 3 carries session_started_at "1795525999999"/)
  assert.match(factsMissing([own, { ...task, session_pick: '2026-01-02 05:06 hooks | s' }]).join('; '), /carries session_pick "2026-01-02 05:06 hooks \| s"/)
  assert.match(factsMissing([{ ...own, session_started_at: undefined }, agent]).join('; '), /the session record's session_started_at reads undefined/)
  assert.deepEqual(factsMissing([own]), ['no record other than the session\'s own'])
  assert.deepEqual(factsMissing([agent]), ['no session record to hold the others to'])
})

test("the check's stack takes the config and settings files it is given, and none of the person's ports", () => {
  const env = { PATH: '/bin', SKYGGN_GRAFANA_OFFSET: '11000', SKYGGN_GRAFANA_GRAFANA_PORT: '3000', SKYGGN_GRAFANA_DATA: '/home/x/.local/share/skyggn/grafana', SKYGGN_GRAFANA_CONFIG: '/tmp/s/config.json', SKYGGN_GRAFANA_SETTINGS: '/tmp/s/settings.json', SKYGGN_GRAFANA_CACHE: '/tmp/c' }
  assert.deepEqual(stackEnvOf(env, '/tmp/c'), { PATH: '/bin', SKYGGN_GRAFANA_OFFSET: '11000', SKYGGN_GRAFANA_CACHE: '/tmp/c', SKYGGN_GRAFANA_CONFIG: '/tmp/s/config.json', SKYGGN_GRAFANA_SETTINGS: '/tmp/s/settings.json' })
  // with none set: its own offset, and nothing named for the two files
  assert.deepEqual(stackEnvOf({ PATH: '/bin' }, '/c'), { PATH: '/bin', SKYGGN_GRAFANA_OFFSET: '12000', SKYGGN_GRAFANA_CACHE: '/c' })
  // the check builds its stack's environment with it
  const script = readFileSync(new URL('../grafana-check.mjs', import.meta.url), 'utf8')
  assert.match(script, /const stackEnv = stackEnvOf\(process\.env, config\(process\.env\)\.cache\)/)
})

test('the machine\'s series must be there with a memory figure, and none may name the host by a label or by its name', () => {
  const plain = [
    { __name__: 'system_memory_limit_bytes', job: 'machine' },
    { __name__: 'system_paging_usage_bytes', job: 'machine', device: '/dev/sdc', state: 'used' },
  ]
  assert.equal(machineWrong(plain, 'mybox'), '')
  assert.equal(machineWrong([], 'mybox'), 'Prometheus holds no series with job="machine"')
  assert.equal(machineWrong(undefined, 'mybox'), 'Prometheus holds no series with job="machine"')
  assert.equal(machineWrong([{ __name__: 'node_load1', job: 'machine' }], 'mybox'), 'no memory figure among the machine\'s series: system_memory_limit_bytes is not among node_load1')
  assert.equal(machineWrong([...plain, { __name__: 'target_info', job: 'machine', host_name: 'x', net_host_name: 'y' }], 'mybox'), 'the machine\'s series carry host_name, net_host_name')
  assert.equal(machineWrong([...plain, { __name__: 'node_load1', job: 'machine', instance: 'MyBox:12345' }], 'mybox'), 'the machine\'s series name the host: instance')
})

// What each collector put into Prometheus on each system: Linux's as this machine's checks see them,
// the Mac's as the try's records name them (machine-states.txt, the plain collector with the memory's
// states on; Alloy's exporter page, alloy-exporter.txt, through the keep rule).
const SEEN = {
  linux: {
    otelcol: ['system_cpu_load_average_15m', 'system_cpu_load_average_1m', 'system_cpu_load_average_5m', 'system_cpu_logical_count', 'system_cpu_time_seconds_total', 'system_linux_memory_available_bytes', 'system_memory_limit_bytes', 'system_paging_usage_bytes'],
    alloy: ['node_cpu_seconds_total', 'node_load1', 'node_load15', 'node_load5', 'node_memory_MemAvailable_bytes', 'node_memory_MemTotal_bytes', 'node_memory_SwapFree_bytes', 'node_memory_SwapTotal_bytes'],
  },
  macos: {
    // its paging figure off, since a Mac's reads 0 whatever its swap holds
    otelcol: ['system_cpu_load_average_15m', 'system_cpu_load_average_1m', 'system_cpu_load_average_5m', 'system_cpu_logical_count', 'system_cpu_time_seconds_total', 'system_memory_limit_bytes', 'system_memory_usage_bytes'],
    alloy: ['node_cpu_seconds_total', 'node_load1', 'node_load15', 'node_load5', 'node_memory_free_bytes', 'node_memory_inactive_bytes', 'node_memory_swap_total_bytes', 'node_memory_swap_used_bytes', 'node_memory_total_bytes'],
  },
}

test('the machine\'s memory figure is its system\'s and its collector\'s, and no figure the contract gives another system alone is there', () => {
  const marked = systemFigures(readContract(join(dirname(fileURLToPath(import.meta.url)), '..', '..')))
  // the contract's word on which system alone sends what: the Mac's six, Linux's six
  assert.deepEqual(marked, {
    linux: ['system.linux.memory.available', 'system.paging.usage', 'node_memory_MemTotal_bytes', 'node_memory_MemAvailable_bytes', 'node_memory_SwapTotal_bytes', 'node_memory_SwapFree_bytes'],
    macos: ['system.memory.usage', 'node_memory_total_bytes', 'node_memory_free_bytes', 'node_memory_inactive_bytes', 'node_memory_swap_total_bytes', 'node_memory_swap_used_bytes'],
  })
  assert.deepEqual(MACHINE_MEMORY, {
    linux: { otelcol: 'system_memory_limit_bytes', alloy: 'node_memory_MemTotal_bytes' },
    macos: { otelcol: 'system_memory_usage_bytes', alloy: 'node_memory_total_bytes' },
  })
  assert.equal(machineSystem('darwin'), 'macos')
  assert.equal(machineSystem('linux'), 'linux')
  const series = names => names.map(n => ({ __name__: n, job: 'machine' }))
  // each system and collector as seen: right at home, and every other pair named wrong
  for (const [system, by] of Object.entries(SEEN)) {
    for (const [collector, names] of Object.entries(by)) {
      assert.equal(machineWrong(series(names), 'mybox', { system, collector, marked }), '', `${system} ${collector}`)
      for (const [s2, by2] of Object.entries(SEEN)) {
        for (const c2 of Object.keys(by2)) {
          if (s2 === system && c2 === collector) continue
          assert.notEqual(machineWrong(series(names), 'mybox', { system: s2, collector: c2, marked }), '', `${system} ${collector} read as ${s2} ${c2}`)
        }
      }
    }
  }
  // on a Mac with the plain collector the limit alone is no memory figure: the states are the figure
  assert.equal(machineWrong(series(['system_memory_limit_bytes', 'system_cpu_load_average_1m']), 'mybox', { system: 'macos', collector: 'otelcol', marked }),
    'no memory figure among the machine\'s series: system_memory_usage_bytes is not among system_cpu_load_average_1m, system_memory_limit_bytes')
  // a Linux name beside a Mac's figure, a Mac's beside Linux's: named, with the system that alone sends it
  assert.equal(machineWrong(series([...SEEN.macos.otelcol, 'system_linux_memory_available_bytes']), 'mybox', { system: 'macos', collector: 'otelcol', marked }),
    'on macOS the machine\'s series hold system_linux_memory_available_bytes, which Linux alone sends')
  // the plain collector's swap on a Mac, which its config turns off: a 0 that measures nothing
  assert.equal(machineWrong(series([...SEEN.macos.otelcol, 'system_paging_usage_bytes']), 'mybox', { system: 'macos', collector: 'otelcol', marked }),
    'on macOS the machine\'s series hold system_paging_usage_bytes, which Linux alone sends')
  assert.equal(machineWrong(series([...SEEN.macos.alloy, 'node_memory_MemTotal_bytes', 'node_memory_MemAvailable_bytes']), 'mybox', { system: 'macos', collector: 'alloy', marked }),
    'on macOS the machine\'s series hold node_memory_MemAvailable_bytes, node_memory_MemTotal_bytes, which Linux alone sends')
  assert.equal(machineWrong(series([...SEEN.linux.otelcol, 'system_memory_usage_bytes']), 'mybox', { system: 'linux', collector: 'otelcol', marked }),
    'on Linux the machine\'s series hold system_memory_usage_bytes, which macOS alone sends')
  assert.equal(machineWrong(series([...SEEN.linux.alloy, 'node_memory_inactive_bytes']), 'mybox', { system: 'linux', collector: 'alloy', marked }),
    'on Linux the machine\'s series hold node_memory_inactive_bytes, which macOS alone sends')
  // a name is read whole: Linux's Inactive is not the Mac's inactive, nor system_memory_utilization its usage
  assert.equal(machineWrong(series([...SEEN.linux.alloy, 'node_memory_Inactive_bytes', 'system_memory_utilization']), 'mybox', { system: 'linux', collector: 'alloy', marked }), '')
  // the checks hand the system, the collector and the contract's marks
  const check = readFileSync(new URL('../grafana-check.mjs', import.meta.url), 'utf8')
  assert.match(check, /const here = \{ system: machineSystem\(platform\(\)\), collector: 'otelcol', marked: systemFigures\(readContract\(ROOT\)\) \}/)
  assert.match(check, /wrong: machineWrong\(s, hostname\(\), here\)/)
  const alloy = readFileSync(new URL('../grafana-alloy-check.mjs', import.meta.url), 'utf8')
  assert.match(alloy, /return machineWrong\(series, hostname\(\), \{ system: machineSystem\(platform\(\)\), collector: 'alloy', marked: systemFigures\(contract\) \}\)/)
})

// --- two machines at a remote ---

const LABELS = Object.keys(TWO_MACHINES)
// The machine panels' answers, each target's series made by `make(id, figure)`.
const machineAnswers = make => MACHINE_PANELS.flatMap(([id, , figures]) => Object.entries(figures).map(([refId, figure]) => ({ id, refId, error: '', unfilled: [], series: make(id, figure) })))
const seriesOfMachine = (label, figure) => ({ labels: { instance: label, job: 'machine' }, values: [figure(TWO_MACHINES[label]), figure(TWO_MACHINES[label])] })
// The series of each machine that sends the figure.
const sendersOf = figure => LABELS.filter(l => figure(TWO_MACHINES[l]) !== undefined)
// What the panels' queries answer, as Prometheus evaluated them over the posted series (promtool, with
// the check's own machine beside them, no label): at a label its own series alone, at All each one's
// and the check's own machine's, which has no instance. A Mac sends no card's figures.
const rightAnswers = pick => machineAnswers((id, figure) => (pick === ALL_MACHINES.machine
  ? [...sendersOf(figure).map(l => seriesOfMachine(l, figure)), ...(id < 21 ? [{ labels: {}, values: [7] }] : [])]
  : sendersOf(figure).includes(pick) ? [seriesOfMachine(pick, figure)] : []))
// What the queries of before answer, which read neither the Machine menu nor a machine apart, with no
// machine of the check's own: Memory adds the machines, Load takes the highest, GPU draws each.
const beforeAnswers = () => machineAnswers((id, figure) => {
  const all = sendersOf(figure).map(l => figure(TWO_MACHINES[l]))
  if (id === 19) return [{ labels: {}, values: [all.reduce((a, b) => a + b, 0)] }]
  if (id === 20) return [{ labels: {}, values: [Math.max(...all)] }]
  return sendersOf(figure).map(l => seriesOfMachine(l, figure))
})

test("two machines: the overview's machine panels are the ones the proof knows, and no figure of one machine reads as another's or as two others'", () => {
  const overview = dashboard('overview')
  assert.deepEqual(machinePanelsWrong(overview), [])
  assert.deepEqual(MACHINE_PANELS.map(([id, title, f]) => [id, title, Object.keys(f)]), [[19, 'Memory', ['A', 'B', 'C']], [20, 'Load', ['A', 'B', 'C']], [21, 'GPU', ['A', 'B', 'C']], [22, 'GPU heat and power', ['A', 'B']]])
  // the panels MAY_BE_EMPTY lets off and MUST_HAVE_DATA names are still as they were
  assert.deepEqual(MUST_HAVE_DATA['skyggn-overview'].filter(([id]) => id === 19 || id === 20), [[19, 'Memory', ['A', 'B']], [20, 'Load', ['A', 'B', 'C']]])
  assert.deepEqual(MAY_BE_EMPTY['skyggn-overview'].filter(([id]) => id === 21 || id === 22), [[21, 'GPU'], [22, 'GPU heat and power']])
  // planted: another panel reading the machine's figures, one renamed, a target gone, the figures read off
  const plant = f => { const d = structuredClone(overview); f(d.spec.elements); return machinePanelsWrong(d) }
  const q = (els, n, ref) => els[`panel-${n}`].spec.data.spec.queries.find(x => x.spec.refId === ref).spec.query.spec
  assert.deepEqual(plant(els => { q(els, 1, 'A').expr = 'last_over_time(node_load1{job="machine"}[1m])' }), [`the overview's panel 1 "${panelOf(overview, 1).title}" reads the machine's figures and is not in MACHINE_PANELS`])
  assert.deepEqual(plant(els => { els['panel-20'].spec.title = 'CPU load' }), ['the overview\'s panel 20 is titled "CPU load", not "Load"'])
  assert.deepEqual(plant(els => { const d = els['panel-19'].spec.data.spec; d.queries = d.queries.filter(x => x.spec.refId !== 'C') }), ['the overview\'s Memory has the targets A, B, not A, B, C'])
  assert.deepEqual(plant(els => { for (const ref of ['A', 'B']) q(els, 22, ref).expr = q(els, 22, ref).expr.replaceAll('job="machine"', 'job="gpu"') }), ['the overview\'s GPU heat and power reads no job="machine"'])
  // each figure of one machine is its own: above 0, not another's, not two others' added; the Macs
  // send every figure but a card's, and the plain collector's no swap; Linux's every one
  for (const [id, title, figures] of MACHINE_PANELS) {
    for (const [ref, figure] of Object.entries(figures)) {
      const senders = sendersOf(figure)
      assert.deepEqual(senders, id === 21 || id === 22 ? ['desk-a', 'desk-b'] : id === 19 && ref === 'C' ? ['desk-a', 'desk-b', 'mac-a'] : LABELS, `${title} ${ref}`)
      const v = senders.map(l => figure(TWO_MACHINES[l]))
      for (const [i, a] of v.entries()) {
        assert.ok(a > 0, `${title} ${ref}: ${senders[i]} ${a}`)
        const others = v.filter((_, j) => j !== i)
        assert.ok(!others.includes(a), `${title} ${ref}: ${senders[i]} equals another`)
        assert.ok(!others.some((b, j) => others.some((c, k) => k > j && b + c === a)), `${title} ${ref}: ${senders[i]} is two others added`)
      }
    }
  }
  // the Mac's Memory: available is free plus inactive, used the rest, swap used as sent (none under the plain collector)
  assert.equal(TWO_MACHINES['mac-b'].swapUsed, undefined)
  const memory = MACHINE_PANELS[0][2]
  for (const l of ['mac-a', 'mac-b']) {
    const f = TWO_MACHINES[l]
    assert.deepEqual([memory.A(f), memory.B(f), memory.C(f)], [f.memTotal - f.memFree - f.memInactive, f.memFree + f.memInactive, f.swapUsed], l)
  }
})

// The names each made-up machine sends: its system's, for its collector, and the contract's word for each.
const SENT = {
  'desk-a': ['node_memory_MemTotal_bytes', 'node_memory_MemAvailable_bytes', 'node_memory_SwapTotal_bytes', 'node_memory_SwapFree_bytes', 'node_load1', 'node_load5', 'node_load15'],
  'mac-a': ['node_memory_total_bytes', 'node_memory_free_bytes', 'node_memory_inactive_bytes', 'node_memory_swap_total_bytes', 'node_memory_swap_used_bytes', 'node_load1', 'node_load5', 'node_load15'],
  'mac-b': ['system.memory.limit', 'system.memory.usage', 'system.cpu.load_average.1m', 'system.cpu.load_average.5m', 'system.cpu.load_average.15m'],
}
SENT['desk-b'] = SENT['desk-a']

test("two machines' figures are put into Prometheus as a remote is sent them: service.name machine and the label as service.instance.id alone, each machine its system's names", () => {
  assert.deepEqual(LABELS, ['desk-a', 'desk-b', 'mac-a', 'mac-b'])
  assert.deepEqual(LABELS.map(l => [TWO_MACHINES[l].system, TWO_MACHINES[l].collector]), [['linux', 'alloy'], ['linux', 'alloy'], ['macos', 'alloy'], ['macos', 'otelcol']])
  // each a label the stack takes, holding no regex sign, so it fills $machine as Grafana writes it
  for (const l of LABELS) {
    assert.equal(labelRefusal(l), null, l)
    assert.equal(regexFormat(l), l)
  }
  assert.deepEqual(MACHINE_PICKS, [...LABELS, '.*'])
  const contract = readContract(join(dirname(fileURLToPath(import.meta.url)), '..', '..'))
  const marked = systemFigures(contract)
  const times = [1700000000000, 1700000030000, 1700000060000]
  const body = twoMachinesBody(times)
  assert.equal(body.resourceMetrics.length, 4)
  body.resourceMetrics.forEach((r, i) => {
    const label = LABELS[i]
    const f = TWO_MACHINES[label]
    assert.deepEqual(r.resource.attributes, [{ key: 'service.name', value: { stringValue: 'machine' } }, { key: 'service.instance.id', value: { stringValue: label } }])
    const [own, card] = r.scopeMetrics
    // its system's names for its collector, each in the contract's group machine, none another system's alone
    assert.deepEqual(own.metrics.map(m => m.name), SENT[label], label)
    assert.deepEqual(sentNames(f), SENT[label], label)
    for (const n of SENT[label]) {
      const rec = contract.records.find(x => x.service === 'machine' && x.name === n)
      assert.ok(rec && rec.group === 'machine', `${label} ${n}`)
      assert.ok(rec.system === undefined || rec.system === f.system, `${label} ${n} is ${rec.system}'s`)
    }
    assert.ok(SENT[label].some(n => marked[f.system].includes(n)), `${label} sends a name its system alone sends`)
    // each figure at every time
    const read = Object.fromEntries(own.metrics.map(m => [m.name, m.gauge.dataPoints.map(p => [p.timeUnixNano, p.asDouble, ...(p.attributes ? [Object.fromEntries(p.attributes.map(a => [a.key, a.value.stringValue]))] : [])])]))
    const at = (v, attrs) => times.map(t => [`${t}000000`, v, ...(attrs ? [attrs] : [])])
    const want = {
      'desk-a': () => ({ node_memory_MemTotal_bytes: at(f.memTotal), node_memory_MemAvailable_bytes: at(f.memAvailable), node_memory_SwapTotal_bytes: at(f.swapTotal), node_memory_SwapFree_bytes: at(f.swapFree), node_load1: at(f.load1), node_load5: at(f.load5), node_load15: at(f.load15) }),
      'mac-a': () => ({ node_memory_total_bytes: at(f.memTotal), node_memory_free_bytes: at(f.memFree), node_memory_inactive_bytes: at(f.memInactive), node_memory_swap_total_bytes: at(f.swapTotal), node_memory_swap_used_bytes: at(f.swapUsed), node_load1: at(f.load1), node_load5: at(f.load5), node_load15: at(f.load15) }),
      // the states add up to the limit, as the collector's do (machine-states.txt); no swap
      'mac-b': () => ({
        'system.memory.limit': at(f.memTotal),
        'system.memory.usage': times.flatMap(t => [[`${t}000000`, f.memTotal - f.memFree - f.memInactive, { state: 'used' }], [`${t}000000`, f.memFree, { state: 'free' }], [`${t}000000`, f.memInactive, { state: 'inactive' }]]),
        'system.cpu.load_average.1m': at(f.load1), 'system.cpu.load_average.5m': at(f.load5), 'system.cpu.load_average.15m': at(f.load15),
      }),
    }
    assert.deepEqual(read, (want[label] ?? want['desk-a'])(), label)
    // the plain collector's names reach Prometheus by their unit: bytes where the collector says By
    assert.deepEqual(own.metrics.filter(m => m.unit).map(m => [m.name, m.unit]), label === 'mac-b' ? [['system.memory.limit', 'By'], ['system.memory.usage', 'By']] : [], label)
    if (f.system === 'macos') {
      // a Mac sends no card's figures
      assert.equal(card, undefined, label)
      return
    }
    // the card's figures as the GPU poller sends them, at every time
    const poller = times.map(t => gpuBody([{ index: '0', model: 'made-up card', ...f.gpu }], t).resourceMetrics[0].scopeMetrics[0])
    assert.deepEqual(card.scope, poller[0].scope)
    assert.deepEqual(card.metrics.map(m => m.name), ['hw.gpu.utilization', 'hw.gpu.memory.usage', 'hw.gpu.memory.limit', 'hw.temperature', 'hw.power'])
    card.metrics.forEach((m, k) => assert.deepEqual(m, { ...poller[0].metrics[k], gauge: { dataPoints: poller.flatMap(p => p.metrics[k].gauge.dataPoints) } }))
  })
  // no identity anywhere
  assert.doesNotMatch(JSON.stringify(body), /"key":"(?:user|organization|identity|enduser)[._]/i)
})

test("two machines: each Machine asks the panels' own targets from the file, the label filled as Grafana writes it", () => {
  const overview = dashboard('overview')
  for (const pick of MACHINE_PICKS) {
    const targets = machineTargets(overview, pick)
    assert.deepEqual(targets.map(t => [t.id, t.target.refId]), MACHINE_PANELS.flatMap(([id, , f]) => Object.keys(f).map(ref => [id, ref])))
    for (const t of targets) {
      const raw = panelOf(overview, t.id).queries.find(x => x.refId === t.target.refId).spec
      assert.equal(t.target.expr, raw.expr.replaceAll('$machine', pick), `${t.id} ${t.target.refId}`)
      assert.ok(t.target.expr.includes(`instance=~"${pick}"`), `${t.id} ${t.target.refId}`)
      assert.equal(t.target.datasource.uid, LOCAL_UIDS.prometheus)
      assert.equal(t.target.range, true)
      assert.deepEqual(unfilled(t.target), [])
    }
  }
})

test("Memory reads each system's names by a branch of its own, by instance, at $machine: Linux's two, then the Mac's plain collector's and Alloy's", () => {
  const memory = panelOf(dashboard('overview'), 19).queries
  const expr = ref => memory.find(q => q.refId === ref).spec.expr
  const branches = ref => expr(ref).split(' or ')
  const sel = (name, more = '') => `last_over_time(${name}{instance=~"$machine", job="machine"${more}}[1m])`
  const sum = (name, more) => `sum by (instance) (${sel(name, more)})`
  const states = ', state=~"free|inactive"'
  assert.deepEqual(branches('A'), [
    `(${sum('system_memory_limit_bytes')} - ${sum('system_linux_memory_available_bytes')})`,
    `(${sum('node_memory_MemTotal_bytes')} - ${sum('node_memory_MemAvailable_bytes')})`,
    `(${sum('system_memory_limit_bytes')} - ${sum('system_memory_usage_bytes', states)})`,
    `(${sum('node_memory_total_bytes')} - ${sum('node_memory_free_bytes')} - ${sum('node_memory_inactive_bytes')})`,
  ])
  assert.deepEqual(branches('B'), [
    sum('system_linux_memory_available_bytes'),
    sum('node_memory_MemAvailable_bytes'),
    sum('system_memory_usage_bytes', states),
    `(${sum('node_memory_free_bytes')} + ${sum('node_memory_inactive_bytes')})`,
  ])
  assert.deepEqual(branches('C'), [
    sum('system_paging_usage_bytes', ', state="used"'),
    `(${sum('node_memory_SwapTotal_bytes')} - ${sum('node_memory_SwapFree_bytes')})`,
    sum('node_memory_swap_used_bytes'),
  ])
  // a branch reads one system's names alone: Linux's none of the Mac's, the Mac's none of Linux's
  const marked = systemFigures(readContract(join(dirname(fileURLToPath(import.meta.url)), '..', '..')))
  const flat = n => n.replaceAll('.', '_')
  const reads = (branch, names) => names.filter(n => new RegExp(`\\b${flat(n)}(_bytes)?\\{`).test(branch))
  for (const ref of ['A', 'B', 'C']) {
    for (const b of branches(ref)) assert.ok(!(reads(b, marked.linux).length && reads(b, marked.macos).length), `${ref}: ${b}`)
  }
  // the description and the page say what a Mac's native stack counts: under Docker its figures are
  // Docker Desktop's Linux virtual machine's, by Linux's rules
  assert.match(panelOf(dashboard('overview'), 19).description, /Natively on a Mac, available is free plus inactive; swap with Alloy\./)
  const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'grafana.md'), 'utf8')
  assert.match(page, /^Natively on a Mac the system counts memory its own way:/m)
  assert.match(page, /^- \*\*No swap:\*\* .*natively on a Mac under the plain collector/m)
})

test('two machines: at a label each target answers that machine alone with its own figure, at All one series of each', () => {
  for (const pick of MACHINE_PICKS) assert.deepEqual(machinesWrong(pick, rightAnswers(pick)), [], pick)
  // the queries of before: Memory adds the machines, Load takes the highest, GPU draws each under any pick
  const before = machinesWrong('desk-a', beforeAnswers())
  assert.equal(before.length, 17)
  assert.deepEqual(before.slice(0, 2), [`Memory A at Machine desk-a answers a series of no machine reading ${LABELS.reduce((n, l) => n + MACHINE_PANELS[0][2].A(TWO_MACHINES[l]), 0)}`, 'Memory A at Machine desk-a answers 0 series of desk-a, not 1'])
  assert.ok(before.includes('Load A at Machine desk-a answers a series of no machine reading 3'))
  assert.ok(before.includes('GPU A at Machine desk-a answers a series of desk-b reading 0.5'))
  // at a Mac the card's targets answer nothing of it: GPU draws the two Linux machines, each a series of another
  const mac = machinesWrong('mac-a', beforeAnswers())
  assert.ok(mac.includes('GPU A at Machine mac-a answers a series of desk-a reading 0.25, desk-b reading 0.5'), mac.join('\n'))
  assert.ok(!mac.some(l => /series of mac-a, not 1/.test(l) && l.startsWith('GPU')), mac.join('\n'))
  const all = machinesWrong('.*', beforeAnswers())
  assert.deepEqual(all.slice(0, 4), LABELS.map(l => `Memory A at All answers 0 series of ${l}, not 1`))
  // Memory's and Load's six targets, four machines each, but for the swap of mac-b, which sends none
  assert.equal(all.length, 23)
  // planted, one at a time
  const plant = (pick, id, ref, series, extra = {}) => machinesWrong(pick, rightAnswers(pick).map(a => (a.id === id && a.refId === ref ? { ...a, series: series(a.series), ...extra } : a)))
  // the matcher left out, by machine kept: another machine too
  assert.deepEqual(plant('desk-b', 20, 'A', s => [seriesOfMachine('desk-a', f => f.load1), ...s]), ['Load A at Machine desk-b answers a series of desk-a reading 1.5'])
  // a machine apart, but its figure not its own
  assert.deepEqual(plant('desk-b', 20, 'A', () => [{ labels: { instance: 'desk-b' }, values: [3, 1.5] }]), ['Load A at Machine desk-b reads 1.5 for desk-b, not its own 3'])
  // a Mac's used read as Linux's would read it, the whole less free, or its available as free alone
  const macA = TWO_MACHINES['mac-a']
  assert.deepEqual(plant('mac-a', 19, 'A', () => [{ labels: { instance: 'mac-a' }, values: [macA.memTotal - macA.memFree] }]), [`Memory A at Machine mac-a reads ${macA.memTotal - macA.memFree} for mac-a, not its own ${macA.memTotal - macA.memFree - macA.memInactive}`])
  assert.deepEqual(plant('.*', 19, 'B', s => s.map(x => (x.labels.instance === 'mac-b' ? { ...x, values: [TWO_MACHINES['mac-b'].memFree] } : x))), [`Memory B at All reads ${TWO_MACHINES['mac-b'].memFree} for mac-b, not its own ${TWO_MACHINES['mac-b'].memFree + TWO_MACHINES['mac-b'].memInactive}`])
  // a Mac's branch gone: its line missing at its pick and at All
  assert.deepEqual(plant('mac-a', 19, 'C', () => []), ['Memory C at Machine mac-a answers 0 series of mac-a, not 1'])
  // a swap line under a Mac's plain collector, which sends none: a 0 that measures nothing
  assert.deepEqual(plant('mac-b', 19, 'C', () => [{ labels: { instance: 'mac-b' }, values: [0] }]), ['Memory C at Machine mac-b answers 1 series of mac-b, which sends no such figure'])
  // a card's series under a Mac, which sends none
  assert.deepEqual(plant('.*', 21, 'A', s => [...s, { labels: { instance: 'mac-a' }, values: [0.25] }]), ['GPU A at All answers 1 series of mac-a, which sends no such figure'])
  // the check's own machine, which has no label, at a pick
  assert.deepEqual(plant('desk-a', 19, 'B', s => [...s, { labels: {}, values: [7] }]), ['Memory B at Machine desk-a answers a series of no machine reading 7'])
  // nothing, a series with no figure, two of one machine, at All
  assert.deepEqual(plant('desk-a', 22, 'B', () => []), ['GPU heat and power B at Machine desk-a answers 0 series of desk-a, not 1'])
  assert.deepEqual(plant('.*', 19, 'C', s => s.filter(x => x.labels.instance).map(x => ({ ...x, values: [] }))), LABELS.filter(l => l !== 'mac-b').map(l => `Memory C at All: the series of ${l} holds no figure`))
  assert.deepEqual(plant('.*', 21, 'B', s => [...s, s[0]]), ['GPU B at All answers 2 series of desk-a, not 1'])
  // an error, a variable left, a target gone
  assert.deepEqual(plant('.*', 21, 'A', s => s, { error: 'bad_data: parse error' }), ['GPU A at All: bad_data: parse error'])
  assert.deepEqual(plant('desk-a', 19, 'A', s => s, { unfilled: ['${machine:text}'] }), ['Memory A at Machine desk-a: ${machine:text} left unfilled'])
  assert.deepEqual(machinesWrong('.*', rightAnswers('.*').filter(a => !(a.id === 22 && a.refId === 'B'))), ['GPU heat and power B at All: no such target'])
  // Grafana's frames read apart: each frame's labels and its figures
  assert.deepEqual(seriesOf({ frames: [{ schema: { fields: [{ name: 'Time', type: 'time' }, { name: 'Value', type: 'number', labels: { instance: 'desk-a' } }] }, data: { values: [[1, 2], [6, null]] } }, { schema: { fields: [{ name: 'Time', type: 'time' }] }, data: { values: [[1]] } }] }), [{ labels: { instance: 'desk-a' }, values: [6] }, { labels: {}, values: [] }])
  assert.deepEqual(seriesOf(undefined), [])
  // an answer with no series, however Grafana frames it, is none: a Mac's card at its pick
  const none = [{ schema: { refId: 'A', fields: [] }, data: { values: [] } }, { schema: { refId: 'A' }, data: { values: [] } }, { schema: { fields: [{ name: 'Time', type: 'time' }, { name: 'Value', type: 'number' }] }, data: { values: [[], []] } }]
  for (const frame of none) assert.deepEqual(seriesOf({ frames: [frame] }), [], JSON.stringify(frame))
  for (const [id, ref] of [[21, 'A'], [21, 'B'], [21, 'C'], [22, 'A'], [22, 'B']]) assert.deepEqual(plant('mac-a', id, ref, () => seriesOf({ frames: [none[0]] })), [], `${id} ${ref}`)
  // but a series of another machine whose figures are none of them finite is still a crossing
  const blank = { schema: { fields: [{ name: 'Time', type: 'time' }, { name: 'Value', type: 'number', labels: { instance: 'desk-a' } }] }, data: { values: [[1, 2], [null, NaN]] } }
  assert.deepEqual(plant('mac-a', 21, 'A', () => seriesOf({ frames: [blank] })), ['GPU A at Machine mac-a answers a series of desk-a reading undefined'])
})

test("two machines is proved last, its figures posted to the check's own Prometheus once the machine proof has read this machine's alone", () => {
  const script = readFileSync(new URL('../grafana-check.mjs', import.meta.url), 'utf8')
  const posted = script.indexOf('/api/v1/otlp/v1/metrics')
  assert.ok(posted > script.indexOf("prove('machine', 'passed'"), 'after the machine proof')
  assert.ok(posted < script.indexOf('finish(verdict(proofs))'))
  assert.equal(script.lastIndexOf("prove('two machines'") > script.lastIndexOf("prove('machine'"), true)
  assert.match(script, /await fetch\(`http:\/\/127\.0\.0\.1:\$\{cfg\.ports\.prometheus\}\/api\/v1\/otlp\/v1\/metrics`, \{ method: 'POST', headers: \{ 'content-type': 'application\/json' \}, body: JSON\.stringify\(twoMachinesBody\(\[at - 60000, at - 30000, at\]\)\)/)
  // the panels read from the file, each Machine asked, every target judged, within 10 s
  assert.match(script, /const overview = loadBoard\(join\(ROOT, 'grafana\/dashboards\/overview\.json'\), 'overview\.json'\)\n\s*const shape = machinePanelsWrong\(overview\)/)
  assert.match(script, /for \(const machine of MACHINE_PICKS\) \{\n\s*const targets = machineTargets\(overview, machine\)/)
  assert.match(script, /wrong\.push\(\.\.\.machinesWrong\(machine, answers\)\)/)
  assert.match(script, /await asking\(pass, g => g\.wrong\.length === 0, 10000\)/)
  assert.match(script, /if \(shape\.length\) prove\('two machines', 'failed', shape\.join\('; '\)\)/)
  assert.match(script, /else if \(got\.error \|\| got\.wrong\.length\) prove\('two machines', 'failed', got\.error \|\| got\.wrong\.join\('; '\)\)\n\s*else prove\('two machines', 'passed', /)
  assert.equal(script.match(/prove\('two machines', 'passed'/g).length, 1)
})

// --- each dashboard file, as Grafana provisioned it ---

// What Grafana 13.3.1 answers at dashboardPath(<name>) for a file of grafana/dashboards it provisioned,
// cut from a real answer to an anonymous ask of a stack-like Grafana, its metadata cut to the keys
// provisionedWrong reads (the name, and the folder, manager, provider and source path annotations;
// the source path, which names the folder the stack provisions from, written as the Docker stack's):
// the file's own spec. And its answers for a name it does not hold and for a dashboard it holds that
// no file provisioned (created through the API by the anonymous Editor), each as it came.
const FILES = ['overview', 'session', 'start', 'usage']
const provisioned = (name, spec = fileOf(name).spec) => ({
  status: 200,
  body: {
    kind: 'Dashboard',
    apiVersion: 'dashboard.grafana.app/v2',
    metadata: {
      name: `skyggn-${name}`,
      annotations: {
        'grafana.app/folder': 'skyggn',
        'grafana.app/managedBy': 'classic-file-provisioning',
        'grafana.app/managerId': 'skyggn',
        'grafana.app/sourcePath': `/var/lib/grafana-dashboards/${name}.json`,
      },
    },
    spec: structuredClone(spec),
    status: {},
  },
})
const NOT_FOUND = { status: 404, body: { kind: 'Status', apiVersion: 'v1', metadata: {}, status: 'Failure', message: 'dashboards.dashboard.grafana.app "skyggn-start" not found', reason: 'NotFound', details: { name: 'skyggn-start', group: 'dashboard.grafana.app', kind: 'dashboards' }, code: 404 } }
const FORBIDDEN = { status: 403, body: { kind: 'Status', apiVersion: 'v1', metadata: {}, status: 'Failure', code: 403 } }
const BY_API = { 'grafana.app/createdBy': 'anonymous:0', 'grafana.app/updatedBy': 'anonymous:0' }
const edited = (name, edit) => {
  const answer = provisioned(name)
  edit(answer.body.spec, answer.body.metadata.annotations, answer.body)
  return answer
}

test('each dashboard file as Grafana holds it once provisioned passes, its keys in any order, asked by its name through the v2 API', () => {
  for (const name of FILES) assert.deepEqual(provisionedWrong(`${name}.json`, fileOf(name), provisioned(name)), [], name)
  // the same spec with its keys in another order, every object's, and the answer's own keys too
  const reversed = value => (Array.isArray(value) ? value.map(reversed) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, reversed(v)])) : value)
  for (const name of FILES) assert.deepEqual(provisionedWrong(`${name}.json`, fileOf(name), { status: 200, body: reversed(provisioned(name, reversed(fileOf(name).spec)).body) }), [], name)
  // the path asked: the v2 API, the stack's one org, the name as a path segment
  assert.equal(dashboardPath('skyggn-start'), '/apis/dashboard.grafana.app/v2/namespaces/default/dashboards/skyggn-start')
  assert.equal(dashboardPath('a/b c'), '/apis/dashboard.grafana.app/v2/namespaces/default/dashboards/a%2Fb%20c')
  // the provider and the manager as the stack's provisioning names them
  const yaml = readFileSync(new URL('../../grafana/conf/provisioning/dashboards/dashboards.yaml', import.meta.url), 'utf8')
  assert.deepEqual([...yaml.matchAll(/^\s*- name: *['"]?([^'"\s]+)['"]?\s*$/gm)].map(m => m[1]), [PROVIDER])
  assert.match(yaml, /^\s*type: *file\s*$/m)
  assert.equal(FILE_MANAGER, 'classic-file-provisioning')
  // valid: a source path written with backslashes, and one under another folder, name the same file
  assert.deepEqual(provisionedWrong('start.json', fileOf('start'), edited('start', (spec, notes) => { notes['grafana.app/sourcePath'] = 'C:\\stack\\dashboards\\start.json' })), [])
  assert.deepEqual(provisionedWrong('start.json', fileOf('start'), edited('start', (spec, notes) => { notes['grafana.app/sourcePath'] = '/elsewhere/start.json' })), [])
  // the check asks each file by its name at that path, and judges the answer with provisionedWrong
  const script = readFileSync(new URL('../grafana-check.mjs', import.meta.url), 'utf8')
  assert.match(script, /await fetch\(`\$\{GRAFANA\}\$\{dashboardPath\(String\(file\?\.metadata\?\.name \?\? ''\)\)\}`/)
  assert.match(script, /return provisionedWrong\(name, file, answer\)/)
  assert.doesNotMatch(script, /\/api\/dashboards\/uid\//)
})

test('a dashboard Grafana does not hold, does not hold as provisioned from its file, or was not asked for fails, naming the file', () => {
  const start = fileOf('start')
  assert.deepEqual(provisionedWrong('start.json', start, NOT_FOUND), ['start.json: Grafana answered 404 for skyggn-start (dashboards.dashboard.grafana.app "skyggn-start" not found)'])
  assert.deepEqual(provisionedWrong('start.json', start, FORBIDDEN), ['start.json: Grafana answered 403 for skyggn-start'])
  assert.deepEqual(provisionedWrong('start.json', start, { status: 500, body: null }), ['start.json: Grafana answered 500 for skyggn-start'])
  assert.deepEqual(provisionedWrong('start.json', start, { error: 'fetch failed' }), ['start.json: Grafana was not asked for skyggn-start: fetch failed'])
  // made through the API, not by the provider: Grafana's own annotations for such a dashboard
  const byApi = edited('start', (spec, notes, body) => { body.metadata.annotations = { ...BY_API } })
  assert.deepEqual(provisionedWrong('start.json', start, byApi), ['start.json: Grafana holds skyggn-start, but not as provisioned from a file (managedBy undefined)', 'start.json: Grafana holds the annotation grafana.app/folder as undefined, the file as "skyggn"'])
  assert.deepEqual(provisionedWrong('start.json', start, edited('start', (spec, notes) => { notes['grafana.app/managedBy'] = 'kubectl' })), ['start.json: Grafana holds skyggn-start, but not as provisioned from a file (managedBy "kubectl")'])
  // another provider, and another file: the path said by its file name alone
  assert.deepEqual(provisionedWrong('start.json', start, edited('start', (spec, notes) => { notes['grafana.app/managerId'] = 'skyggn-other' })), ['start.json: Grafana provisioned skyggn-start by the provider "skyggn-other", not skyggn'])
  assert.deepEqual(provisionedWrong('start.json', start, edited('start', (spec, notes) => { notes['grafana.app/sourcePath'] = '/home/someone/copy/copy-of-start.json' })), ['start.json: Grafana provisioned skyggn-start from "copy-of-start.json", not from start.json'])
  assert.deepEqual(provisionedWrong('start.json', start, edited('start', (spec, notes) => { delete notes['grafana.app/sourcePath'] })), ['start.json: Grafana provisioned skyggn-start from undefined, not from start.json'])
  // the file's own annotation, the folder, held otherwise
  assert.deepEqual(provisionedWrong('start.json', start, edited('start', (spec, notes) => { notes['grafana.app/folder'] = 'skyggn-other' })), ['start.json: Grafana holds the annotation grafana.app/folder as "skyggn-other", the file as "skyggn"'])
  // the answer's own kind, version and name
  assert.deepEqual(provisionedWrong('start.json', start, edited('start', (spec, notes, body) => { body.apiVersion = 'dashboard.grafana.app/v1' })), ['start.json: Grafana holds skyggn-start as apiVersion "dashboard.grafana.app/v1", the file "dashboard.grafana.app/v2"'])
  assert.deepEqual(provisionedWrong('start.json', start, edited('start', (spec, notes, body) => { body.metadata.name = 'skyggn-other' })), ['start.json: Grafana answered for skyggn-start with "skyggn-other"'])
  assert.deepEqual(provisionedWrong('start.json', start, { status: 200, body: { ...provisioned('start').body, spec: undefined } }), ['start.json: Grafana\'s answer for skyggn-start holds no dashboard'])
  assert.deepEqual(provisionedWrong('start.json', start, { status: 200, body: null }), ['start.json: Grafana\'s answer for skyggn-start holds no dashboard'])
  assert.deepEqual(provisionedWrong('start.json', { ...start, metadata: {} }, provisioned('start')), ['start.json: the file names no metadata.name'])
})

test('a panel missing, added, moved or changed in id, kind or title fails, naming it as a person would see it', () => {
  const name = 'overview.json'
  const file = fileOf('overview')
  const panels = panelsOf(file)
  const second = panels[1]
  const say = p => `${p.id} ${p.kind} ${JSON.stringify(p.title)}`
  const one = edit => provisionedWrong(name, file, edited('overview', edit))
  const items = spec => spec.layout.spec.items
  const el = (spec, i) => spec.elements[items(spec)[i].spec.element.name].spec
  // a panel gone from the layout and its elements
  assert.deepEqual(one(spec => { delete spec.elements[second.key]; items(spec).splice(1, 1) }), [`${name}: panel 2 of ${panels.length} is ${say(panels[2])} in Grafana, ${say(second)} in the file`])
  assert.deepEqual(one(spec => { delete spec.elements[panels.at(-1).key]; items(spec).pop() }), [`${name}: panel ${panels.length} of ${panels.length} is none in Grafana, ${say(panels.at(-1))} in the file`])
  assert.deepEqual(one(spec => {
    spec.elements['panel-999'] = { kind: 'Panel', spec: { ...structuredClone(el(spec, 1)), id: 999 } }
    items(spec).push({ kind: 'GridLayoutItem', spec: { x: 0, y: 99, width: 6, height: 4, element: { kind: 'ElementReference', name: 'panel-999' } } })
  }), [`${name}: panel ${panels.length + 1} of ${panels.length} is ${say({ ...second, id: 999 })} in Grafana, none in the file`])
  assert.deepEqual(one(spec => { el(spec, 1).title = `${second.title} ` }), [`${name}: panel 2 of ${panels.length} is ${say({ ...second, title: `${second.title} ` })} in Grafana, ${say(second)} in the file`])
  assert.match(one(spec => { el(spec, 1).vizConfig.group = second.kind === 'table' ? 'stat' : 'table' })[0], /^overview\.json: panel 2 of \d+ is \d+ (?:table|stat) /)
  assert.match(one(spec => { el(spec, 1).id = second.id + 100 })[0], new RegExp(`^overview\\.json: panel 2 of \\d+ is ${second.id + 100} `))
  // two panels' places swapped in the layout's order
  assert.match(one(spec => { [items(spec)[0], items(spec)[1]] = [items(spec)[1], items(spec)[0]] })[0], /^overview\.json: panel 1 of /)
  // a layout Grafana holds that the reader cannot read, said as such
  assert.deepEqual(one(spec => { items(spec)[0].spec.element.name = 'panel-404' }), [`${name}: the panels cannot be read: Grafana's: skyggn-overview: layout item 1 names panel-404, which is no element`])
  assert.deepEqual(one(spec => { spec.layout = { kind: 'RowsLayout', spec: { rows: [] } } }), [`${name}: the panels cannot be read: Grafana's: skyggn-overview: the layout is "RowsLayout", not a GridLayout`])
})

test('a variable missing or renamed, a link retitled and the title changed each fail, by name', () => {
  const file = fileOf('session')
  const vars = file.spec.variables.map(v => v.spec.name)
  const one = edit => provisionedWrong('session.json', file, edited('session', edit))
  assert.deepEqual(one(spec => { spec.variables.pop() }), [`session.json: Grafana holds the variables ${JSON.stringify(vars.slice(0, -1))}, the file ${JSON.stringify(vars)}`])
  assert.deepEqual(one(spec => { spec.variables[0].spec.name = 'other' }), [`session.json: Grafana holds the variables ${JSON.stringify(['other', ...vars.slice(1)])}, the file ${JSON.stringify(vars)}`])
  assert.deepEqual(one(spec => { spec.variables = undefined }), [`session.json: Grafana holds the variables [], the file ${JSON.stringify(vars)}`])
  const links = file.spec.links.map(l => l.title)
  assert.ok(links.length > 0, 'the session dashboard has links')
  assert.deepEqual(one(spec => { spec.links[0].title = 'Elsewhere' }), [`session.json: Grafana holds the links ${JSON.stringify(['Elsewhere', ...links.slice(1)])}, the file ${JSON.stringify(links)}`])
  assert.deepEqual(one(spec => { spec.title = 'skyggn other' }), [`session.json: Grafana holds the title "skyggn other", not ${JSON.stringify(file.spec.title)}`])
})

test('anything else Grafana holds otherwise than the file fails, by its place: a query, a key dropped or added, {} for [], 0 for false', () => {
  const file = fileOf('usage')
  const one = edit => provisionedWrong('usage.json', file, edited('usage', edit))
  const key = Object.keys(file.spec.elements).find(k => file.spec.elements[k].spec.data.spec.queries.length)
  assert.ok(key)
  const at = `$.spec.elements.${key}.spec`
  const query = spec => spec.elements[key].spec.data.spec.queries[0].spec.query
  assert.deepEqual(one(spec => { query(spec).spec.expr = `${query(spec).spec.expr ?? ''} ` }), [`usage.json: Grafana holds ${at}.data.spec.queries[0].spec.query.spec.expr otherwise than the file`])
  // the query's export label, a key of v2's own: dropped, and changed
  assert.deepEqual(one(spec => { delete query(spec).labels }), [`usage.json: Grafana holds ${at}.data.spec.queries[0].spec.query.labels otherwise than the file`])
  assert.deepEqual(one(spec => { query(spec).labels['grafana.app/export-label'] = 'metrics' }), [`usage.json: Grafana holds ${at}.data.spec.queries[0].spec.query.labels.grafana.app/export-label otherwise than the file`])
  // a place in the grid
  assert.deepEqual(one(spec => { spec.layout.spec.items[0].spec.x += 1 }), ['usage.json: Grafana holds $.spec.layout.spec.items[0].spec.x otherwise than the file'])
  // a grid item's key dropped: the reader refuses that grid, naming the item and the key
  assert.deepEqual(one(spec => { delete spec.layout.spec.items[0].spec.height }), ["usage.json: the panels cannot be read: Grafana's: skyggn-usage: layout item 1's spec holds no height"])
  assert.deepEqual(one(spec => { spec.links[0].placement = 'inControlsMenu' }), ['usage.json: Grafana holds $.spec.links[0].placement otherwise than the file'])
  assert.deepEqual(one(spec => { spec.liveNow = false }), ['usage.json: Grafana holds $.spec.liveNow otherwise than the file'])
  assert.deepEqual(one(spec => { spec.annotations = {} }), ['usage.json: Grafana holds $.spec.annotations otherwise than the file'])
  assert.deepEqual(one(spec => { spec.editable = spec.editable ? 1 : 0 }), ['usage.json: Grafana holds $.spec.editable otherwise than the file'])
  // a picker's current, as a pushed or imported copy would hold it
  assert.deepEqual(one(spec => { spec.variables[0].spec.current = { text: '', value: 'target-prometheus-a' } }), ['usage.json: Grafana holds $.spec.variables[0].spec.current.value otherwise than the file'])
  // the names a person sees come first: a panel renamed and a query changed name the panel
  assert.equal(one(spec => { spec.elements[key].spec.title = 'x'; query(spec).spec.expr = 'y' }).length, 1)
})

test('where two values first differ is told by path, an object\'s keys in any order', () => {
  assert.equal(firstDifference({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }), '')
  assert.equal(firstDifference({ a: 1, b: [1, { c: 2 }] }, { a: 1, b: [1, { c: 3 }] }), '$.b[1].c')
  assert.equal(firstDifference({ a: [1, 2] }, { a: [1] }), '$.a (2 items, not 1)')
  assert.equal(firstDifference({ a: {} }, { a: [] }), '$.a')
  assert.equal(firstDifference({ a: null }, { a: {} }), '$.a')
  assert.equal(firstDifference({ a: 0 }, { a: false }), '$.a')
  assert.equal(firstDifference({ a: '1' }, { a: 1 }), '$.a')
  assert.equal(firstDifference({ a: {} }, { a: 1 }), '$.a')
  assert.equal(firstDifference({ a: [] }, { a: '' }), '$.a')
  assert.equal(firstDifference({ a: 1 }, { a: 1, b: undefined }), '$.b')
  assert.equal(firstDifference(1e15, 1000000000000000), '')
})

// Answers of the stack at offset 23500, cut from runs of grafana.mjs up on Loki 3.7.10, Prometheus
// 3.16.0 and Grafana 13.3.1 with one record of skyggn's in Loki: Loki's tail with Loki's own
// max_concurrent_tail_requests (a data frame with the record) and with it at 0 (an upgrade, then a
// close with this reason and no data frame), Prometheus with no --web.cors.origin (the Origin sent
// back) and with the stack's (no header).
const TAIL_FRAME = '{"streams":[{"stream":{"detected_level":"unknown","event_name":"probe","service_name":"skyggn"},"values":[["1796714474147284246","probe record"]]}]}'
const TAIL_REFUSED = 'rpc error: code = Code(400) desc = max concurrent tail requests limit exceeded, count > limit (1 > 0)'
const GRAFANA_AT = 'http://127.0.0.1:26500'
const refused = () => ({
  seen: 1,
  tails: originAsks({ loki: 26600, grafana: 26500 }, 1).tails.map(t => ({ where: t.where, status: 101, frames: [], closed: TAIL_REFUSED })),
  cors: Object.keys(ORIGIN_PATHS).flatMap(key => [{ where: `GET ${key}`, status: key === 'otlpHttp' ? 405 : 200 }, { where: `OPTIONS ${key}`, status: { grafana: 404, loki: 405, otlpHttp: 405, prometheus: 204, tempo: 200 }[key] }]),
  host: { status: 301, location: `${GRAFANA_AT}/` },
  live: { foreign: { status: 403, frames: [] }, own: { status: 101, frames: [] } },
  grafana: GRAFANA_AT,
})

test('a page of another site is asked for the tail on Loki and through the proxy, and every HTTP port of the stack with a GET and a preflight', () => {
  const ports = Object.fromEntries(PORTS.map((p, i) => [p.key, 20000 + i]))
  // the tail asks from two minutes before the check's start, so the session's records are in what it would carry
  const asks = originAsks(ports, 1700000120000)
  const tail = '/loki/api/v1/tail?query=%7Bservice_name%3D%22skyggn%22%7D&start=1700000000000000000'
  assert.deepEqual(asks.tails.map(t => t.url), [`http://127.0.0.1:${ports.loki}${tail}`, `http://127.0.0.1:${ports.grafana}/api/datasources/proxy/uid/${LOCAL_UIDS.loki}${tail}`])
  // each ask carries the other site's Origin, a preflight its two questions as well, and each tail is read for 3 s
  assert.deepEqual(asks.tails.map(t => [t.headers, t.ms]), [[{ Origin: FOREIGN.origin }, 3000], [{ Origin: FOREIGN.origin }, 3000]])
  for (const c of asks.cors) {
    assert.deepEqual(c.headers, c.method === 'OPTIONS' ? { Origin: FOREIGN.origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } : { Origin: FOREIGN.origin }, c.where)
  }
  // every port of the stack is asked, or speaks no HTTP a page can send, and not both
  for (const { key } of PORTS) assert.ok((key in ORIGIN_PATHS) !== (key in NOT_HTTP), key)
  assert.deepEqual(Object.keys(ORIGIN_PATHS).filter(k => !PORTS.some(p => p.key === k)), [])
  for (const key of Object.keys(ORIGIN_PATHS)) {
    assert.deepEqual(asks.cors.filter(c => c.url === `http://127.0.0.1:${ports[key]}${ORIGIN_PATHS[key]}`).map(c => c.method), ['GET', 'OPTIONS'], key)
  }
  assert.equal(asks.cors.length, Object.keys(ORIGIN_PATHS).length * 2)
  assert.match(FOREIGN.origin, /^https:\/\/[a-z.]+\.example$/)
})

test("a page of another site gets no record from the tail, no Access-Control-Allow-Origin, a redirect under its host name and no Live socket, judged on the stack's own answers", () => {
  assert.deepEqual(originWrong(refused()), [])
  // the records in a tail's frames
  assert.equal(tailRecords(TAIL_FRAME), 1)
  for (const none of ['{"streams":[]}', '{"streams":[{"stream":{},"values":[]}]}', '{"dropped_entries":[]}', '', 'not json']) assert.equal(tailRecords(none), 0, none)
  assert.equal(tailRecords('{"streams": cut off'), 1)
  // valid: a tail refused before any upgrade, or upgraded with no record, or a stream with no values
  for (const tail of [{ status: 400, frames: [] }, { status: 101, frames: ['{"streams":[]}'] }]) {
    assert.deepEqual(originWrong({ ...refused(), tails: refused().tails.map(t => ({ ...t, ...tail })) }), [], JSON.stringify(tail))
  }
  // planted: the record on either road, Prometheus's answer without the flag (and *), a port with no
  // answer, Grafana not redirecting or redirecting elsewhere, Live taking the other site or refusing its own
  const plant = (change, want) => {
    const got = originWrong(change(refused()))
    assert.ok(got.some(w => want.test(w)), `${want}: ${JSON.stringify(got)}`)
  }
  for (const i of [0, 1]) plant(a => { a.tails[i].frames = [TAIL_FRAME]; return a }, i ? /^the tail through Grafana's data source proxy sent a page of another site 1 records$/ : /^the tail on Loki's port sent a page of another site 1 records$/)
  plant(a => { a.tails[0] = { where: "on Loki's port", error: 'connect ECONNREFUSED' }; return a }, /^the tail on Loki's port did not answer: connect ECONNREFUSED$/)
  // a tail taken and closed for another reason, or not closed, carries no record and proves nothing: Loki's
  // close of a tail that asks from past its lookback, and none at all
  const LOOKBACK = 'rpc error: code = Code(400) desc = this data is no longer available, it is past now - max_query_lookback (0s)'
  plant(a => { a.tails[0].closed = LOOKBACK; return a }, /^the tail on Loki's port was taken and not closed by Loki's limit on tails \(closed: rpc error: code = Code\(400\) desc = this data is no longer available, /)
  plant(a => { delete a.tails[1].closed; return a }, /^the tail through Grafana's data source proxy was taken and not closed by Loki's limit on tails, so its carrying no record proves nothing$/)
  for (const allow of ['https://elsewhere.example', '*', '']) {
    plant(a => { a.cors.find(c => c.where === 'GET prometheus').allow = allow; return a }, new RegExp(`^GET prometheus answers https://elsewhere\\.example with Access-Control-Allow-Origin: ${allow.replace('*', '\\*')}$`))
    plant(a => { a.cors.find(c => c.where === 'OPTIONS prometheus').allow = allow; return a }, /^OPTIONS prometheus answers/)
  }
  plant(a => { a.cors[3] = { where: a.cors[3].where }; return a }, / did not answer$/)
  plant(a => { a.host = { status: 200 }; return a }, /^Grafana answered 200 under elsewhere\.example, not a redirect to http:\/\/127\.0\.0\.1:26500\/$/)
  plant(a => { a.host = { status: 200, location: `${GRAFANA_AT}/` }; return a }, /^Grafana answered 200 to http:\/\/127\.0\.0\.1:26500\/ under elsewhere\.example, not a redirect to /)
  plant(a => { a.host.location = 'http://elsewhere.example:26500/'; return a }, /^Grafana answered 301 to http:\/\/elsewhere\.example:26500\/ under/)
  plant(a => { a.host = { error: 'socket hang up' }; return a }, /^Grafana did not answer under elsewhere\.example: socket hang up$/)
  plant(a => { a.live.foreign.status = 101; return a }, /^Grafana Live took a socket from https:\/\/elsewhere\.example$/)
  plant(a => { a.live.own.status = 403; return a }, /^Grafana Live refused its own origin too \(403\)/)
  plant(a => { a.live.foreign = { error: 'no answer in 1000 ms' }; return a }, /^Grafana Live did not answer https:\/\/elsewhere\.example: no answer in 1000 ms$/)
  // presence first: no record shown in Loki, no tail or no port asked
  plant(a => { a.seen = 0; return a }, /^no record of skyggn's was shown in Loki first/)
  plant(a => { a.tails = []; return a }, /^no tail was asked$/)
  plant(a => { a.cors = []; return a }, /^no port was asked with another Origin$/)
  // the check judges what it asked by this function, with the records it read from Loki above
  const script = readFileSync(new URL('../grafana-check.mjs', import.meta.url), 'utf8')
  assert.match(script, /const wrong = originWrong\(\{ seen: records\.length, tails, cors, host, live, grafana: GRAFANA \}\)\n\s*if \(wrong\.length\) prove\('another site', 'failed', wrong\.join\('; '\)\)\n\s*else prove\('another site', 'passed', /)
  // it asks as originAsks says, from the check's own start: each ask with its own headers, each tail for its own wait
  assert.match(script, /^let started = Date\.now\(\)$/m)
  assert.match(script, /^ {2}const asks = originAsks\(cfg\.ports, started\)$/m)
  assert.match(script, /^ {2}const tails = await Promise\.all\(asks\.tails\.map\(async t => \(\{ where: t\.where, \.\.\.\(await socket\(t\.url, t\.headers, t\.ms\)\) \}\)\)\)$/m)
  assert.match(script, /^ {2}const cors = await Promise\.all\(asks\.cors\.map\(async c => \(\{ where: c\.where, \.\.\.\(await ask\(c\.url, \{ method: c\.method, headers: c\.headers \}\)\) \}\)\)\)$/m)
  // and the two helpers send the headers they are handed, the socket read for the wait it is handed
  assert.match(script, /^ {2}const ask = \(url, \{ method = 'GET', headers = \{\} \} = \{\}\) => new Promise\(done => \{\n {4}const req = request\(url, \{ method, headers, timeout: 15000 \}, /m)
  assert.match(script, /^ {2}const socket = \(url, headers, ms\) => new Promise\(done => \{\n {4}const req = request\(url, \{ headers: \{ Connection: 'Upgrade', [^\n]*, \.\.\.headers \} \}\)\n {4}const timer = setTimeout\(\(\) => req\.destroy\(new Error\(`no answer in \$\{ms\} ms`\)\), ms\)$/m)
  assert.match(script, /^ {4}req\.on\('upgrade', \(res, sock, head\) => \{\n {6}clearTimeout\(timer\)\n {6}readSocket\(sock, head, ms\)\.then\(read => done\(\{ status: res\.statusCode, \.\.\.read \}\)\)\n {4}\}\)$/m)
  assert.equal(script.match(/\bsocket\(/g)?.length, 3)
  // Grafana Live's two sockets, each read for its own second, started before the tails and read after them
  assert.match(script, /^ {2}const liveAt = Promise\.all\(\[socket\(`\$\{GRAFANA\}\/api\/live\/ws`, \{ Origin: FOREIGN\.origin \}, 1000\), socket\(`\$\{GRAFANA\}\/api\/live\/ws`, \{ Origin: GRAFANA \}, 1000\)\]\)$/m)
  assert.ok(script.indexOf('const liveAt = ') < script.indexOf('const tails = await'), 'the Live sockets start before the tails')
  assert.match(script, /^ {2}const \[foreign, own\] = await liveAt\n {2}const live = \{ foreign, own \}\n {2}const wrong = originWrong\(/m)
  assert.equal(script.match(/prove\(\s*['"`]another site['"`]/g)?.length, 2)
})

// --- a skipped check ---

// The check run for a skip: a copy of the program in a root of the test's own, so its record goes to
// that root's .ci and never to this folder's, with no tmux and no claude on its PATH.
test('a skipped Grafana check leaves nothing in the temporary folder', () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-grafana-check-spec-'))
  try {
    const root = join(dir, 'root')
    mkdirSync(join(root, 'scripts'), { recursive: true })
    copyFileSync(fileURLToPath(new URL('../grafana-check.mjs', import.meta.url)), join(root, 'scripts', 'grafana-check.mjs'))
    symlinkSync(fileURLToPath(new URL('../lib', import.meta.url)), join(root, 'scripts', 'lib'))
    const env = cleanEnv(dir)
    const r = spawnSync(process.execPath, [join(root, 'scripts', 'grafana-check.mjs')], { encoding: 'utf8', timeout: 60_000, env })
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /^grafana check: skipped: tmux is not installed \(\d+ s\)$/m)
    assert.equal(JSON.parse(readFileSync(join(root, '.ci', 'grafana.json'), 'utf8')).status, 'skipped')
    assert.deepEqual(readdirSync(env.TMPDIR), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// The check run as on Linux of `arch`, with a tmux and a claude that only answer their version, and a
// cache of x86_64's programs but Grafana: past the tools, the system decides, then the cache. Loki's name
// says the system, so arm64's list misses Loki and Grafana, and x86_64's would miss Grafana alone: the
// check stops at the cache either way, and starts no stack.
test('the Grafana check runs where the native stack does: on Linux arm64 it asks for arm64\'s programs, not x86_64\'s, elsewhere it is skipped, naming why', () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-grafana-check-spec-'))
  try {
    const root = join(dir, 'root')
    mkdirSync(join(root, 'scripts'), { recursive: true })
    copyFileSync(fileURLToPath(new URL('../grafana-check.mjs', import.meta.url)), join(root, 'scripts', 'grafana-check.mjs'))
    symlinkSync(fileURLToPath(new URL('../lib', import.meta.url)), join(root, 'scripts', 'lib'))
    const bin = join(dir, 'bin')
    mkdirSync(bin)
    for (const tool of ['tmux', 'claude']) writeFileSync(join(bin, tool), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
    const env = cleanEnv(dir)
    env.PATH = `${bin}:${env.PATH}`
    for (const v of versionsOf('linux-x64').filter(v => !v.id.startsWith('grafana-'))) {
      mkdirSync(dirname(join(env.SKYGGN_GRAFANA_CACHE, v.id, v.bin)), { recursive: true })
      writeFileSync(join(env.SKYGGN_GRAFANA_CACHE, v.id, v.bin), '')
    }
    const as = arch => {
      const file = join(dir, `${arch}.mjs`)
      writeFileSync(file, `Object.defineProperty(process, 'arch', { value: '${arch}' })\n`)
      const r = spawnSync(process.execPath, ['--import', pathToFileURL(file).href, join(root, 'scripts', 'grafana-check.mjs')], { encoding: 'utf8', timeout: 60_000, env })
      assert.equal(r.status, 0, r.stderr)
      return JSON.parse(readFileSync(join(root, '.ci', 'grafana.json'), 'utf8'))
    }
    const arm = as('arm64')
    assert.equal(arm.status, 'skipped')
    const missing = versionsOf('linux-arm64').filter(v => /^(?:loki|grafana)-/.test(v.id)).map(v => v.id)
    assert.equal(missing.length, 2)
    assert.ok(arm.why.startsWith(`${missing.join(', ')} not in `), arm.why)
    const none = as('riscv64')
    assert.deepEqual([none.status, none.why], ['skipped', 'the stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only, not linux riscv64'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a socket is read from its first byte: a frame and a close in one packet with the 101, or in packets after it, cut anywhere', async () => {
  const frame = (op, payload) => Buffer.concat([payload.length < 126 ? Buffer.from([0x80 | op, payload.length]) : Buffer.from([0x80 | op, 126, payload.length >> 8, payload.length & 255]), payload])
  const record = JSON.stringify({ streams: [{ stream: {}, values: [['1', 'x'.repeat(200)]] }] })
  const limit = 'max concurrent tail requests limit exceeded, count > limit (1 > 0)'
  const after = Buffer.concat([frame(1, Buffer.from(record)), frame(8, Buffer.concat([Buffer.from([3, 232]), Buffer.from(limit)]))])
  const reply = Buffer.from('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n')
  // how many bytes of what follows leave with the 101: all, none, and a cut inside the first frame
  for (const first of [after.length, 0, 3]) {
    let came = -1
    const server = createServer().on('upgrade', (q, sock) => {
      sock.on('error', () => {})
      sock.write(Buffer.concat([reply, after.subarray(0, first)]))
      setTimeout(() => sock.end(after.subarray(first)), 100)
    })
    await new Promise(done => server.listen(0, '127.0.0.1', done))
    try {
      const read = await new Promise((done, fail) => {
        const req = request({ host: '127.0.0.1', port: server.address().port, headers: { Connection: 'Upgrade', Upgrade: 'websocket' } })
        req.on('error', fail)
        req.on('upgrade', (res, sock, head) => { came = head.length; readSocket(sock, head, 400).then(done) })
        req.end()
      })
      assert.equal(came, first, 'what came with the 101')
      assert.deepEqual(read, { frames: [record], closed: limit }, `${first} bytes with the 101`)
      assert.deepEqual([tailRecords(read.frames[0])], [1])
    } finally {
      server.closeAllConnections()
      await new Promise(done => server.close(done))
    }
  }
})
