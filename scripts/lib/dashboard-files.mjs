// The dashboard files of grafana/dashboards, read in the form they are written in: Grafana's v2
// dashboard resource (`dashboard.grafana.app/v2`, kind Dashboard), whose panels are the elements of
// `spec.elements`, each placed by one item of the GridLayout in `spec.layout`. The scripts read the
// files' panels, queries and variables through here, by v2's own keys; nothing here turns them into
// another form. Pure but for the reads of the repo's files.
//
//   loadBoards(root)      every .json file of grafana/dashboards, sorted by file name:
//                         [{ file, name, title, annotations, spec }]
//   loadBoard(path)       one file, read the same way
//   boardOf(resource, file)  a resource as a file holds it, read the same way; throws on another form
//   panelsOf(board)       every panel in the layout's order, each placed once:
//                         { id, key, title, description, kind, queries, transformations, queryOptions,
//                           fieldConfig, options, links, place: { x, y, width, height }, element }
//   panelOf(board, id)    the panel of that id, or undefined
//   queryOf(dataQuery)    one query as the reader gives it: { group, datasource, labels, spec }; a
//                         panel's query adds { refId, hidden: false }, a transformation is { ...spec, group }
//   variablesOf(board)    [{ kind, name, spec, query }], `query` a query variable's queryOf, else null
//   annotationsOf(board)  [{ name, spec, query }]
//   linksOf(board)        the dashboard's links
//
// What the reader cannot read as v2 writes it throws one line naming the dashboard, and the element
// or the key: a part of another kind, a DataQuery of another version than v0, a list that is not one
// (absent or null is none), a grid item holding more than `place` writes, a hidden query and a
// disabled transformation (the dashboards hold neither).
//
// A board is what loadBoards gives, or the resource itself: both hold the dashboard in `spec`. A
// panel's `kind` is its visualization (stat, table, timeseries, text, ...); a query's `group` is the
// store it asks (prometheus, loki, tempo), and its `datasource` is v2's reference, `{ name }`, which
// names a data source by its uid or a data source picker as `${metrics}`.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const DASHBOARDS = join('grafana', 'dashboards')
export const API_VERSION = 'dashboard.grafana.app/v2'
export const KIND = 'Dashboard'

// One resource as a board, or a line saying why it is not one: a v2 Dashboard with a name and a spec.
export function boardOf(resource, file = '') {
  const at = file || 'a dashboard'
  if (!resource || typeof resource !== 'object' || Array.isArray(resource)) throw new Error(`${at} is not a JSON object`)
  if (resource.apiVersion !== API_VERSION || resource.kind !== KIND) throw new Error(`${at} is ${JSON.stringify(resource.apiVersion)} ${JSON.stringify(resource.kind)}, not ${API_VERSION} ${KIND}`)
  const name = resource.metadata?.name
  if (typeof name !== 'string' || !name) throw new Error(`${at} has no metadata.name`)
  const spec = resource.spec
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new Error(`${at} has no spec`)
  return { file, name, title: spec.title, annotations: { ...(resource.metadata.annotations ?? {}) }, spec }
}

export function loadBoard(path, file = path) {
  return boardOf(JSON.parse(readFileSync(path, 'utf8')), file)
}

export function loadBoards(root) {
  const dir = join(root, DASHBOARDS)
  return readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => loadBoard(join(dir, f), f))
}

const where = board => board?.name ?? board?.metadata?.name ?? 'a dashboard'
const shown = v => (v === undefined ? 'undefined' : JSON.stringify(v))
const aOr = kind => (/^[AEIOU]/.test(kind) ? `an ${kind}` : `a ${kind}`)

// A list of the file: absent or null reads as none (Go writes a list it never made as null), and anything
// else that is not a list throws, naming the dashboard and the key.
function listAt(x, at, key) {
  if (x === undefined || x === null) return []
  if (!Array.isArray(x)) throw new Error(`${at}: ${key} is ${typeof x === 'object' ? 'an object' : shown(x)}, not a list`)
  return x
}
// A part of v2 is of the kind its place takes, or the reader throws naming the dashboard and the key.
function kindAt(x, kind, at, key) {
  if (x?.kind !== kind) throw new Error(`${at}: ${key} is ${shown(x?.kind)}, not ${aOr(kind)}`)
}
// An object of the grid holds exactly these keys, or the reader throws naming the key it does not read.
function keysAt(x, keys, at, key) {
  const extra = Object.keys(x ?? {}).filter(k => !keys.includes(k))
  if (extra.length) throw new Error(`${at}: ${key} holds ${extra.join(', ')}; it may hold ${keys.join(', ')} alone`)
  const missing = keys.filter(k => !Object.hasOwn(x ?? {}, k))
  if (missing.length) throw new Error(`${at}: ${key} holds no ${missing.join(', ')}`)
}

// One DataQuery: the store it asks, the data source it names, its labels and its own spec.
export function queryOf(q) {
  return { group: q?.group, datasource: q?.datasource, labels: { ...(q?.labels ?? {}) }, spec: q?.spec ?? {} }
}
// A DataQuery of the file, its kind and version checked, as queryOf reads it.
function dataQueryAt(q, at, key) {
  kindAt(q, 'DataQuery', at, key)
  if (q.version !== 'v0') throw new Error(`${at}: ${key} is of version ${shown(q.version)}, not v0`)
  return queryOf(q)
}

// Every panel, in the order of the layout's items. A layout that is not one GridLayout of
// GridLayoutItems, an item holding a key `place` does not write (a repeat) or a place that is not a
// whole number, an item that names no element, an element placed twice or not at all, an element
// that is not a Panel, a part of a panel of another kind than v2 gives it (QueryGroup, VizConfig,
// PanelQuery, DataQuery of version v0, Transformation), a list that is not one, a hidden query and a
// disabled transformation each throw one line naming the dashboard: the reader never leaves a panel,
// a query or a transformation out without saying so, and every query it gives is one Grafana sends.
export function panelsOf(board) {
  const spec = board?.spec ?? {}
  const at = where(board)
  const elements = spec.elements ?? {}
  const layout = spec.layout
  if (layout?.kind !== 'GridLayout') throw new Error(`${at}: the layout is ${shown(layout?.kind)}, not a GridLayout`)
  keysAt(layout, ['kind', 'spec'], at, 'the layout')
  keysAt(layout.spec, ['items'], at, 'the layout\'s spec')
  const placed = new Set()
  const panels = listAt(layout.spec.items, at, 'the layout\'s items').map((item, i) => {
    const n = `layout item ${i + 1}`
    if (item?.kind !== 'GridLayoutItem') throw new Error(`${at}: ${n} is ${shown(item?.kind)}, not a GridLayoutItem`)
    keysAt(item, ['kind', 'spec'], at, n)
    const ref = item.spec?.element
    if (ref === undefined || ref === null || (ref.kind === 'ElementReference' && typeof ref.name !== 'string')) throw new Error(`${at}: ${n} names no element`)
    kindAt(ref, 'ElementReference', at, `${n}'s element`)
    keysAt(item.spec, ['x', 'y', 'width', 'height', 'element'], at, `${n}'s spec`)
    keysAt(ref, ['kind', 'name'], at, `${n}'s element`)
    const { x, y, width, height } = item.spec
    for (const [k, v] of Object.entries({ x, y, width, height })) if (!Number.isInteger(v)) throw new Error(`${at}: ${n}'s ${k} is ${shown(v)}, not a whole number`)
    const key = ref.name
    if (!Object.hasOwn(elements, key)) throw new Error(`${at}: ${n} names ${key}, which is no element`)
    if (placed.has(key)) throw new Error(`${at}: ${key} is placed twice`)
    placed.add(key)
    const element = elements[key]
    if (element?.kind !== 'Panel') throw new Error(`${at}: ${key} is ${shown(element?.kind)}, not a Panel`)
    const p = element.spec ?? {}
    if (p.data !== undefined) kindAt(p.data, 'QueryGroup', at, `${key}'s data`)
    kindAt(p.vizConfig, 'VizConfig', at, `${key}'s vizConfig`)
    const data = p.data?.spec ?? {}
    const viz = p.vizConfig
    const queries = listAt(data.queries, at, `${key}'s data.spec.queries`).map((pq, j) => {
      const k = `${key}'s data.spec.queries[${j}]`
      kindAt(pq, 'PanelQuery', at, k)
      if (pq.spec?.hidden !== undefined && pq.spec.hidden !== false) throw new Error(`${at}: ${k} is hidden (${shown(pq.spec.hidden)}): Grafana sends no hidden query, and the reader takes none`)
      return { refId: pq.spec?.refId, hidden: false, ...dataQueryAt(pq.spec?.query, at, `${k}.spec.query`) }
    })
    const transformations = listAt(data.transformations, at, `${key}'s data.spec.transformations`).map((t, j) => {
      const k = `${key}'s data.spec.transformations[${j}]`
      kindAt(t, 'Transformation', at, k)
      if (t.spec?.disabled !== undefined && t.spec.disabled !== false) throw new Error(`${at}: ${k} is disabled (${shown(t.spec.disabled)}): Grafana runs no disabled transformation, and the reader takes none`)
      // the spec first, so no key of it stands for the group
      return { ...(t.spec ?? {}), group: t.group }
    })
    return {
      id: p.id,
      key,
      title: p.title,
      description: p.description,
      kind: viz.group,
      queries,
      transformations,
      queryOptions: data.queryOptions ?? {},
      fieldConfig: viz.spec?.fieldConfig ?? {},
      options: viz.spec?.options ?? {},
      links: listAt(p.links, at, `${key}'s links`),
      place: { x, y, width, height },
      element,
    }
  })
  const left = Object.keys(elements).filter(k => !placed.has(k))
  if (left.length) throw new Error(`${at}: ${left.join(', ')} ${left.length > 1 ? 'are' : 'is'} in no layout item`)
  return panels
}

export const panelOf = (board, id) => panelsOf(board).find(p => p.id === id)

// The variables in their order: each one's kind (QueryVariable, DatasourceVariable, CustomVariable,
// TextVariable, ...), its name, its spec, and a query variable's query, a DataQuery of version v0.
export const variablesOf = board => listAt(board?.spec?.variables, where(board), 'spec.variables').map((v, i) => ({
  kind: v?.kind,
  name: v?.spec?.name,
  spec: v?.spec ?? {},
  query: v?.kind === 'QueryVariable' && v.spec?.query ? dataQueryAt(v.spec.query, where(board), `spec.variables[${i}].spec.query`) : null,
}))

// The annotations in their order, each an AnnotationQuery, its query a DataQuery of version v0.
export const annotationsOf = board => listAt(board?.spec?.annotations, where(board), 'spec.annotations').map((a, i) => {
  kindAt(a, 'AnnotationQuery', where(board), `spec.annotations[${i}]`)
  return { name: a.spec?.name, spec: a.spec ?? {}, query: a.spec?.query ? dataQueryAt(a.spec.query, where(board), `spec.annotations[${i}].spec.query`) : null }
})

export const linksOf = board => listAt(board?.spec?.links, where(board), 'spec.links')
