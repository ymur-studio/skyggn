// The one reader of the dashboard files (scripts/lib/dashboard-files.mjs): what it gives of each v2
// file, checked against the file itself read here by hand, and what it refuses. Pure: it reads the
// repo's files and runs nothing.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { API_VERSION, DASHBOARDS, KIND, annotationsOf, boardOf, linksOf, loadBoard, loadBoards, panelOf, panelsOf, queryOf, variablesOf } from '../lib/dashboard-files.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const FILES = readdirSync(join(ROOT, DASHBOARDS)).filter(f => f.endsWith('.json')).sort()
const raw = file => JSON.parse(readFileSync(join(ROOT, DASHBOARDS, file), 'utf8'))

test('the files are the four v2 dashboards, each read by its name, title, annotations and spec, sorted by file', () => {
  assert.deepEqual(FILES, ['overview.json', 'session.json', 'start.json', 'usage.json'])
  assert.deepEqual([API_VERSION, KIND], ['dashboard.grafana.app/v2', 'Dashboard'])
  const boards = loadBoards(ROOT)
  assert.deepEqual(boards.map(b => [b.file, b.name]), [['overview.json', 'skyggn-overview'], ['session.json', 'skyggn-session'], ['start.json', 'skyggn-start'], ['usage.json', 'skyggn-usage']])
  for (const b of boards) {
    const r = raw(b.file)
    assert.deepEqual(b, { file: b.file, name: r.metadata.name, title: r.spec.title, annotations: r.metadata.annotations, spec: r.spec }, b.file)
    assert.deepEqual(loadBoard(join(ROOT, DASHBOARDS, b.file), b.file), b)
  }
})

test('every element is read once, in the layout\'s order, with its place, its queries and its visualization', () => {
  let queries = 0
  for (const file of FILES) {
    const r = raw(file)
    const items = r.spec.layout.spec.items
    const panels = panelsOf(loadBoard(join(ROOT, DASHBOARDS, file), file))
    // the keys in the layout's order, and every element among them, counted off the file
    assert.deepEqual(panels.map(p => p.key), items.map(i => i.spec.element.name), file)
    assert.deepEqual([...panels.map(p => p.key)].sort(), Object.keys(r.spec.elements).sort(), file)
    panels.forEach((p, i) => {
      const at = `${file} ${p.key}`
      const e = r.spec.elements[p.key].spec
      // the copy by hand holds each kind, the version and the grid item's keys as v2 writes them
      assert.deepEqual([items[i].kind, Object.keys(items[i]).sort(), Object.keys(items[i].spec).sort(), items[i].spec.element.kind, Object.keys(items[i].spec.element).sort()],
        ['GridLayoutItem', ['kind', 'spec'], ['element', 'height', 'width', 'x', 'y'], 'ElementReference', ['kind', 'name']], at)
      assert.deepEqual([e.data.kind, e.vizConfig.kind], ['QueryGroup', 'VizConfig'], at)
      for (const pq of e.data.spec.queries) assert.deepEqual([pq.kind, pq.spec.query.kind, pq.spec.query.version, pq.spec.hidden], ['PanelQuery', 'DataQuery', 'v0', false], at)
      for (const t of e.data.spec.transformations) assert.deepEqual([t.kind, t.spec.disabled ?? false], ['Transformation', false], at)
      const { x, y, width, height } = items[i].spec
      assert.deepEqual(p.place, { x, y, width, height }, at)
      assert.deepEqual([p.id, p.title, p.description, p.kind], [e.id, e.title, e.description, e.vizConfig.group], at)
      assert.deepEqual([p.fieldConfig, p.options, p.queryOptions, p.links], [e.vizConfig.spec.fieldConfig, e.vizConfig.spec.options, e.data.spec.queryOptions, e.links], at)
      assert.deepEqual(p.transformations, e.data.spec.transformations.map(t => ({ ...t.spec, group: t.group })), at)
      assert.deepEqual(p.queries, e.data.spec.queries.map(pq => ({ refId: pq.spec.refId, hidden: false, group: pq.spec.query.group, datasource: pq.spec.query.datasource, labels: pq.spec.query.labels ?? {}, spec: pq.spec.query.spec })), at)
      assert.deepEqual(p.element, r.spec.elements[p.key], at)
      queries += p.queries.length
    })
  }
  // presence: the files hold queries of each store, transformations and places across the grid
  assert.equal(queries, 111)
  const all = loadBoards(ROOT).flatMap(panelsOf)
  assert.deepEqual([...new Set(all.flatMap(p => p.queries.map(q => q.group)))].sort(), ['loki', 'prometheus', 'tempo'])
  assert.ok(all.some(p => p.transformations.some(t => t.group === 'joinByField' && t.filter === undefined)) && all.some(p => p.transformations.some(t => t.filter?.id === 'byRefId')))
  assert.ok(all.some(p => p.place.x > 0) && all.some(p => p.place.width < 24))
  // panelOf by the panel's own id
  const usage = loadBoard(join(ROOT, DASHBOARDS, 'usage.json'), 'usage.json')
  assert.equal(panelOf(usage, 21).title, 'Model and effort')
  assert.equal(panelOf(usage, 999), undefined)
})

// A made-up dashboard of two text panels, as a file holds it, for each fault below.
const two = () => ({
  apiVersion: API_VERSION,
  kind: KIND,
  metadata: { name: 'skyggn-made-up' },
  spec: {
    title: 'made up',
    elements: { 'panel-1': { kind: 'Panel', spec: { id: 1, title: 'One', vizConfig: { kind: 'VizConfig', group: 'text', spec: {} } } }, 'panel-2': { kind: 'Panel', spec: { id: 2, title: 'Two', vizConfig: { kind: 'VizConfig', group: 'text', spec: {} } } } },
    layout: { kind: 'GridLayout', spec: { items: [1, 2].map(n => ({ kind: 'GridLayoutItem', spec: { x: 0, y: n * 4, width: 12, height: 4, element: { kind: 'ElementReference', name: `panel-${n}` } } })) } },
  },
})
const planted = edit => {
  const d = two()
  edit(d.spec)
  return () => panelsOf(boardOf(d, 'made-up.json'))
}

test('a layout the reader cannot read throws, naming the dashboard and what is wrong: no panel is left out unsaid', () => {
  // valid: the two, in the layout's order, a panel with no data or links read as none
  assert.deepEqual(planted(() => {})().map(p => [p.key, p.kind, p.queries, p.transformations, p.links]), [['panel-1', 'text', [], [], []], ['panel-2', 'text', [], [], []]])
  assert.deepEqual(planted(s => s.layout.spec.items.reverse())().map(p => p.id), [2, 1])
  assert.deepEqual(planted(s => { s.elements = {}; s.layout.spec.items = [] })(), [])
  // planted, each alone
  for (const [edit, words] of [
    [s => { delete s.layout }, 'skyggn-made-up: the layout is undefined, not a GridLayout'],
    [s => { s.layout = { kind: 'RowsLayout', spec: { rows: [] } } }, 'skyggn-made-up: the layout is "RowsLayout", not a GridLayout'],
    [s => { s.layout = { kind: 'AutoGridLayout', spec: { items: s.layout.spec.items } } }, 'skyggn-made-up: the layout is "AutoGridLayout", not a GridLayout'],
    [s => { s.layout.spec.items.pop() }, 'skyggn-made-up: panel-2 is in no layout item'],
    [s => { s.layout.spec.items = [] }, 'skyggn-made-up: panel-1, panel-2 are in no layout item'],
    [s => { s.layout.spec.items[1].spec.element.name = 'panel-1' }, 'skyggn-made-up: panel-1 is placed twice'],
    [s => { s.layout.spec.items[1].spec.element.name = 'panel-3' }, 'skyggn-made-up: layout item 2 names panel-3, which is no element'],
    [s => { delete s.layout.spec.items[0].spec.element }, 'skyggn-made-up: layout item 1 names no element'],
    [s => { s.layout.spec.items[0].kind = 'RowsLayoutRow' }, 'skyggn-made-up: layout item 1 is "RowsLayoutRow", not a GridLayoutItem'],
    [s => { s.elements['panel-2'].kind = 'LibraryPanel' }, 'skyggn-made-up: panel-2 is "LibraryPanel", not a Panel'],
    [s => { s.elements['panel-3'] = s.elements['panel-2'] }, 'skyggn-made-up: panel-3 is in no layout item'],
  ]) assert.throws(planted(edit), { message: words }, words)
  // a resource with no layout at all, as the usage command and the checks would be handed one
  assert.throws(() => panelsOf({}), { message: 'a dashboard: the layout is undefined, not a GridLayout' })
})

// The two with a query, a transformation, a query variable and an annotation, each as v2 writes it.
const full = () => {
  const d = two()
  d.spec.elements['panel-1'].spec.data = { kind: 'QueryGroup', spec: {
    queries: [{ kind: 'PanelQuery', spec: { refId: 'A', hidden: false, query: { kind: 'DataQuery', group: 'loki', version: 'v0', datasource: { name: '${logs}' }, spec: { expr: '{a="b"}' } } } }],
    transformations: [{ kind: 'Transformation', group: 'organize', spec: { id: 'organize', options: {} } }],
    queryOptions: {},
  } }
  d.spec.variables = [{ kind: 'QueryVariable', spec: { name: 'session', query: { kind: 'DataQuery', group: 'prometheus', version: 'v0', datasource: { name: '${metrics}' }, spec: { query: 'x' } } } }]
  d.spec.annotations = [{ kind: 'AnnotationQuery', spec: { name: 'Changes', query: { kind: 'DataQuery', group: 'grafana', version: 'v0', datasource: { name: '-- Grafana --' }, spec: {} } } }]
  d.spec.links = []
  return d
}

test('a part of another kind or version, a list that is not one, a grid item holding more than place writes, a hidden query and a disabled transformation each throw one line naming the dashboard and the key', () => {
  const read = d => { const b = boardOf(d, 'made-up.json'); return [panelsOf(b), variablesOf(b), annotationsOf(b), linksOf(b)] }
  // valid: the full form, and null where a list belongs (Go writes a list it never made as null)
  const [panels, vars, annotations] = read(full())
  assert.deepEqual(panels[0].queries.map(q => [q.refId, q.hidden, q.group]), [['A', false, 'loki']])
  assert.deepEqual(panels[0].transformations, [{ id: 'organize', options: {}, group: 'organize' }])
  assert.deepEqual([vars[0].query.group, annotations[0].query.group], ['prometheus', 'grafana'])
  const nulls = full()
  nulls.spec.elements['panel-1'].spec.data.spec.queries = null
  nulls.spec.elements['panel-1'].spec.data.spec.transformations = null
  nulls.spec.variables = null
  nulls.spec.annotations = null
  nulls.spec.links = null
  assert.deepEqual(read(nulls).map(x => x.length), [2, 0, 0, 0])
  assert.deepEqual(read(nulls)[0].map(p => [p.queries, p.transformations]), [[[], []], [[], []]])
  // a transformation's spec holding a group key does not stand for the group
  const grouped = full()
  grouped.spec.elements['panel-1'].spec.data.spec.transformations[0].spec.group = 'merge'
  assert.equal(read(grouped)[0][0].transformations[0].group, 'organize')
  const el = s => s.elements['panel-1'].spec
  const item = s => s.layout.spec.items[0]
  for (const [edit, words] of [
    // the kinds below the element, and the DataQuery's version
    [s => { el(s).data.kind = 'QueryGroupX' }, 'skyggn-made-up: panel-1\'s data is "QueryGroupX", not a QueryGroup'],
    [s => { el(s).vizConfig.kind = 'VizConfigX' }, 'skyggn-made-up: panel-1\'s vizConfig is "VizConfigX", not a VizConfig'],
    [s => { delete el(s).vizConfig }, 'skyggn-made-up: panel-1\'s vizConfig is undefined, not a VizConfig'],
    [s => { el(s).data.spec.queries[0].kind = 'PanelQueryX' }, 'skyggn-made-up: panel-1\'s data.spec.queries[0] is "PanelQueryX", not a PanelQuery'],
    [s => { el(s).data.spec.queries[0].spec.query.kind = 'DataQueryX' }, 'skyggn-made-up: panel-1\'s data.spec.queries[0].spec.query is "DataQueryX", not a DataQuery'],
    [s => { el(s).data.spec.queries[0].spec.query.version = 'v9' }, 'skyggn-made-up: panel-1\'s data.spec.queries[0].spec.query is of version "v9", not v0'],
    [s => { delete el(s).data.spec.queries[0].spec.query.version }, 'skyggn-made-up: panel-1\'s data.spec.queries[0].spec.query is of version undefined, not v0'],
    [s => { el(s).data.spec.transformations[0].kind = 'TransformationX' }, 'skyggn-made-up: panel-1\'s data.spec.transformations[0] is "TransformationX", not a Transformation'],
    [s => { s.variables[0].spec.query.kind = 'DataQueryX' }, 'skyggn-made-up: spec.variables[0].spec.query is "DataQueryX", not a DataQuery'],
    [s => { s.variables[0].spec.query.version = 'v9' }, 'skyggn-made-up: spec.variables[0].spec.query is of version "v9", not v0'],
    [s => { s.annotations[0].kind = 'AnnotationQueryX' }, 'skyggn-made-up: spec.annotations[0] is "AnnotationQueryX", not an AnnotationQuery'],
    [s => { s.annotations[0].spec.query.version = 'v1' }, 'skyggn-made-up: spec.annotations[0].spec.query is of version "v1", not v0'],
    // a list that is not one
    [s => { el(s).data.spec.queries = { A: el(s).data.spec.queries[0] } }, 'skyggn-made-up: panel-1\'s data.spec.queries is an object, not a list'],
    [s => { el(s).data.spec.transformations = 'organize' }, 'skyggn-made-up: panel-1\'s data.spec.transformations is "organize", not a list'],
    [s => { el(s).links = {} }, 'skyggn-made-up: panel-1\'s links is an object, not a list'],
    [s => { s.variables = { session: s.variables[0] } }, 'skyggn-made-up: spec.variables is an object, not a list'],
    [s => { s.annotations = {} }, 'skyggn-made-up: spec.annotations is an object, not a list'],
    [s => { s.links = 1 }, 'skyggn-made-up: spec.links is 1, not a list'],
    [s => { s.layout.spec.items = {} }, 'skyggn-made-up: the layout\'s items is an object, not a list'],
    // a grid item, its spec, its element and the layout holding what place does not write
    [s => { item(s).spec.repeat = { mode: 'variable', value: 'session' } }, 'skyggn-made-up: layout item 1\'s spec holds repeat; it may hold x, y, width, height, element alone'],
    [s => { item(s).name = 'one' }, 'skyggn-made-up: layout item 1 holds name; it may hold kind, spec alone'],
    [s => { item(s).spec.element.extra = 1 }, 'skyggn-made-up: layout item 1\'s element holds extra; it may hold kind, name alone'],
    [s => { delete item(s).spec.height }, 'skyggn-made-up: layout item 1\'s spec holds no height'],
    [s => { item(s).spec.x = 0.5 }, 'skyggn-made-up: layout item 1\'s x is 0.5, not a whole number'],
    [s => { item(s).spec.width = '12' }, 'skyggn-made-up: layout item 1\'s width is "12", not a whole number'],
    [s => { item(s).spec.element.kind = 'PanelReference' }, 'skyggn-made-up: layout item 1\'s element is "PanelReference", not an ElementReference'],
    [s => { delete item(s).spec.element.name }, 'skyggn-made-up: layout item 1 names no element'],
    [s => { item(s).kind = 'AutoGridLayoutItem' }, 'skyggn-made-up: layout item 1 is "AutoGridLayoutItem", not a GridLayoutItem'],
    [s => { s.layout.spec.rows = [] }, 'skyggn-made-up: the layout\'s spec holds rows; it may hold items alone'],
    [s => { s.layout.name = 'grid' }, 'skyggn-made-up: the layout holds name; it may hold kind, spec alone'],
    // a hidden query and a disabled transformation, whatever their value says
    [s => { el(s).data.spec.queries[0].spec.hidden = true }, 'skyggn-made-up: panel-1\'s data.spec.queries[0] is hidden (true): Grafana sends no hidden query, and the reader takes none'],
    [s => { el(s).data.spec.queries[0].spec.hidden = 'yes' }, 'skyggn-made-up: panel-1\'s data.spec.queries[0] is hidden ("yes")'],
    [s => { el(s).data.spec.transformations[0].spec.disabled = true }, 'skyggn-made-up: panel-1\'s data.spec.transformations[0] is disabled (true): Grafana runs no disabled transformation, and the reader takes none'],
    [s => { el(s).data.spec.transformations[0].spec.disabled = 1 }, 'skyggn-made-up: panel-1\'s data.spec.transformations[0] is disabled (1)'],
  ]) {
    const d = full()
    edit(d.spec)
    assert.throws(() => read(d), err => !err.message.includes('\n') && err.message.startsWith(words), words)
  }
  // hidden and disabled written false, as the files hold them, are read
  const off = full()
  el(off.spec).data.spec.transformations[0].spec.disabled = false
  assert.equal(read(off)[0][0].transformations[0].disabled, false)
})

test('boardOf takes the v2 resource alone: another form, or one with no name or spec, throws one line', () => {
  // valid: the file as written
  assert.equal(boardOf(raw('start.json'), 'start.json').name, 'skyggn-start')
  for (const [value, words] of [
    [{ uid: 'skyggn-start', title: 'x', panels: [], templating: { list: [] } }, 'start.json is undefined undefined, not dashboard.grafana.app/v2 Dashboard'],
    [{ ...two(), apiVersion: 'dashboard.grafana.app/v2beta1' }, 'start.json is "dashboard.grafana.app/v2beta1" "Dashboard", not dashboard.grafana.app/v2 Dashboard'],
    [{ ...two(), apiVersion: 'dashboard.grafana.app/v1' }, 'not dashboard.grafana.app/v2 Dashboard'],
    [{ ...two(), kind: 'Folder' }, 'start.json is "dashboard.grafana.app/v2" "Folder", not dashboard.grafana.app/v2 Dashboard'],
    [{ ...two(), metadata: {} }, 'start.json has no metadata.name'],
    [{ ...two(), metadata: { name: '' } }, 'start.json has no metadata.name'],
    [{ ...two(), spec: [] }, 'start.json has no spec'],
    [[], 'start.json is not a JSON object'],
    [null, 'start.json is not a JSON object'],
  ]) assert.throws(() => boardOf(value, 'start.json'), err => !err.message.includes('\n') && err.message.includes(words), words)
})

test('the variables, the annotations and the links are v2\'s own, each kind and query as the file holds it', () => {
  const kinds = { overview: [], session: [], start: [], usage: [] }
  for (const file of FILES) {
    const r = raw(file)
    const b = loadBoard(join(ROOT, DASHBOARDS, file), file)
    const vars = variablesOf(b)
    assert.deepEqual(vars.map(v => [v.kind, v.name, v.spec]), (r.spec.variables ?? []).map(v => [v.kind, v.spec.name, v.spec]), file)
    for (const v of vars) {
      assert.deepEqual(v.query, v.kind === 'QueryVariable' ? queryOf(v.spec.query) : null, `${file} ${v.name}`)
      if (v.kind === 'QueryVariable') assert.deepEqual([v.spec.query.kind, v.spec.query.version], ['DataQuery', 'v0'], `${file} ${v.name}`)
    }
    for (const a of r.spec.annotations ?? []) assert.deepEqual([a.kind, a.spec.query.kind, a.spec.query.version], ['AnnotationQuery', 'DataQuery', 'v0'], `${file} ${a.spec.name}`)
    kinds[file.replace('.json', '')] = vars.map(v => `${v.kind} ${v.name}`)
    assert.deepEqual(annotationsOf(b).map(a => [a.name, a.spec, a.query]), (r.spec.annotations ?? []).map(a => [a.spec.name, a.spec, queryOf(a.spec.query)]), file)
    assert.deepEqual(linksOf(b), r.spec.links ?? [], file)
  }
  assert.deepEqual(kinds.session, ['DatasourceVariable metrics', 'DatasourceVariable logs', 'DatasourceVariable traces', 'QueryVariable machine', 'QueryVariable session', 'CustomVariable sample', 'TextVariable run'])
  assert.deepEqual(kinds.start, [])
  // the session picker's query: its store, the picker it asks through, its export label
  const session = variablesOf(loadBoard(join(ROOT, DASHBOARDS, 'session.json'), 'session.json')).find(v => v.name === 'session')
  assert.deepEqual([session.query.group, session.query.datasource, session.query.labels], ['prometheus', { name: '${metrics}' }, { 'grafana.app/export-label': 'Metrics' }])
  // the usage dashboard's one annotation, the Changes tag query on Grafana's own data source
  const [changes] = annotationsOf(loadBoard(join(ROOT, DASHBOARDS, 'usage.json'), 'usage.json'))
  assert.deepEqual([changes.name, changes.query.group, changes.query.datasource], ['Changes', 'grafana', { name: '-- Grafana --' }])
  // a query's labels are a copy: a reader's change does not reach the file
  const q = { group: 'loki', datasource: { name: '${logs}' }, labels: { a: 'b' }, spec: { expr: 'x' } }
  const read = queryOf(q)
  read.labels.a = 'c'
  assert.equal(q.labels.a, 'b')
  assert.deepEqual(queryOf(undefined), { group: undefined, datasource: undefined, labels: {}, spec: {} })
  // a board with nothing in it reads as nothing, never as a throw
  assert.deepEqual([variablesOf({}), annotationsOf({}), linksOf({})], [[], [], []])
})
