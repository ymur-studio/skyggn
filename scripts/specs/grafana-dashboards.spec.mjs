import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join as joinPath, relative, sep } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { annotationsOf, linksOf as headerOf, loadBoard, loadBoards, panelsOf, variablesOf } from '../lib/dashboard-files.mjs'
import { groupsOf, readContract } from '../lib/grafana.mjs'
import { bodyOf, drawnOf, falseReasons, needsText, PANEL_NEEDS, readsOf, unreasoned, usageReads } from '../lib/what-leaves.mjs'

// The files are Grafana's v2 dashboard resources, read through the one reader
// (scripts/lib/dashboard-files.mjs): a board is { file, name, title, annotations, spec }, a panel the
// reader's { id, key, title, description, kind, queries, transformations, queryOptions, fieldConfig,
// options, links, place }, a query { refId, hidden, group, datasource, labels, spec }, a
// transformation { group, filter, options }, a variable { kind, name, spec, query }. A test that
// plants a fault in a board changes the board's own keys (`spec.elements`, `spec.variables`), through
// `elementOf` and `rawQueries` below, so the reader reads the fault as Grafana would.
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
const NO_SKYGGN = 'No skyggn records'
// The Cost stat's title on the three dashboards: an estimate at API prices, not a bill.
const COST = 'Cost at API prices'
// With no session chosen (the menu empty, `$session` empty) the session dashboard says so: its
// panels that would say the store holds nothing of the session say this instead, and its Agents
// table says where to go.
const NONE_CHOSEN = 'No session chosen'
const WHERE_TO_GO = "No session chosen: choose one in the Session menu, or open one from the Overview's Sessions table"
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
// A name where the records sent one, else the id's first eight: in a lines query a label_format
// sets the label the table shows; an agent's type says it was not sent.
const FALLBACK = {
  agent_name: 'agent_name=`{{if .agent_name}}{{.agent_name}}{{else}}{{substr 0 8 .agent_id}}{{end}}`',
  workflow_name: 'workflow_name=`{{if .workflow_name}}{{.workflow_name}}{{else}}{{substr 0 8 .workflow_run_id}}{{end}}`',
  task_name: 'task_name=`{{if .task_name}}{{.task_name}}{{else}}{{substr 0 8 .task_id}}{{end}}`',
  agent_type: 'agent_type=`{{if .agent_type}}{{.agent_type}}{{else}}type not sent{{end}}`',
}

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

test('titles, range, refresh and the links between them', () => {
  const overview = byUid('skyggn-overview')
  const session = byUid('skyggn-session')
  assert.equal(overview.title, 'skyggn overview')
  assert.equal(session.title, 'skyggn session')
  assert.equal(byUid('skyggn-usage').title, 'skyggn usage')
  assert.equal(load(START).title, 'skyggn start here')
  const uids = ['skyggn-overview', 'skyggn-session', 'skyggn-start', 'skyggn-usage']
  for (const { d } of four()) {
    const { from, to, autoRefresh } = d.spec.timeSettings
    assert.deepEqual({ from, to }, { from: 'now-6h', to: 'now' })
    assert.equal(autoRefresh, '30s')
    assert.deepEqual(d.spec.tags, ['skyggn'])
    assert.equal(d.spec.editable, false)
    // each opens each of the others on the same range, with the variables (but the session where said)
    assert.deepEqual(headerLinksWrong(d), [], d.name)
    assert.equal(headerOf(d).length, uids.length - 1, d.name)
    for (const p of panelsOf(d)) assert.ok(p.title.length <= 20, `short title: ${p.title}`)
    // words only on the start-here dashboard, and nothing else there
    if (d.name === 'skyggn-start') assert.ok(panelsOf(d).every(p => p.kind === 'text'), 'start: words alone')
    else assert.ok(!panelsOf(d).some(p => p.kind === 'text'), `${d.name}: no text panel`)
  }
  // a session row opens the session dashboard on that session
  const sessions = panelsOf(overview).find(p => p.title === 'Sessions' && p.kind === 'table')
  const links = sessions.fieldConfig.overrides.flatMap(o => o.properties.filter(x => x.id === 'links').flatMap(x => x.value))
  assert.ok(links.some(l => l.url.startsWith('/d/skyggn-session?') && l.url.includes('var-session=${__value.raw}') && l.url.includes('var-sample=${sample}')))
  // and on the same machine and stores; every link to the session dashboard carries them
  for (const { d } of all()) {
    const urls = JSON.stringify(d.spec.elements).match(/\/d\/skyggn-session\?[^"]*/g) ?? []
    for (const url of urls) assert.deepEqual(linkWrong(url), [], `${d.name}: ${url}`)
    assert.ok(urls.length >= (d.name === 'skyggn-session' ? 0 : 1), d.name)
  }
  // planted: the Sessions link without the machine, or with a store's uid in place of its variable
  assert.deepEqual(linkWrong(links[0].url.replace('&var-machine=${machine}', '')), ['var-machine=${machine}'])
  assert.deepEqual(linkWrong(links[0].url.replace('var-logs=${logs}', 'var-logs=skyggn-loki')), ['var-logs=${logs}'])
  // planted in the header links, each alone: the overview's Session link with the variables (it would
  // write var-session=All), or with the session in its address, or without the machine; the session
  // dashboard's Overview link with the variables; a link off the range
  const header = (uid, to, f) => { const c = structuredClone(byUid(uid)); f(c.spec.links.find(l => l.url.startsWith(`/d/${to}`))); return headerLinksWrong(c) }
  assert.deepEqual(header('skyggn-overview', 'skyggn-session', l => { l.includeVars = true }), ['skyggn-session: the session carried'])
  assert.deepEqual(header('skyggn-overview', 'skyggn-session', l => { l.url += '&var-session=${session}' }), ['skyggn-session: the session carried'])
  assert.deepEqual(header('skyggn-usage', 'skyggn-session', l => { l.url += '&${session:queryparam}' }), ['skyggn-session: the session carried'])
  assert.deepEqual(header('skyggn-usage', 'skyggn-session', l => { l.url += '&$__all_variables' }), ['skyggn-session: the session carried'])
  assert.deepEqual(header('skyggn-overview', 'skyggn-session', l => { l.url = l.url.replace('var-machine=${machine}&', '') }), ['skyggn-session: without var-machine=${machine}'])
  assert.deepEqual(header('skyggn-session', 'skyggn-overview', l => { l.includeVars = true }), ['skyggn-overview: the session carried'])
  assert.deepEqual(header('skyggn-usage', 'skyggn-overview', l => { l.keepTime = false }), ['skyggn-overview: not on the same range'])
  // valid: the variables carried in another order; the session dashboard's Usage link keeps the session
  assert.deepEqual(header('skyggn-overview', 'skyggn-session', l => { l.url = `/d/skyggn-session?${CARRIES.slice().reverse().join('&')}` }), [])
  assert.ok(headerOf(byUid('skyggn-session')).find(l => l.url === '/d/skyggn-usage').includeVars)
  // every link into the session dashboard from one whose Session offers All, the header's and the
  // panels' own and their data links, leaves the menu's session behind
  for (const { d } of all()) assert.deepEqual(sessionLinksWrong(d), [], d.name)
  assert.ok(linksOf(byUid('skyggn-overview')).filter(x => INTO_SESSION.test(x.link.url)).length >= 2, 'the overview: its header and its Sessions rows')
  assert.ok(linksOf(byUid('skyggn-usage')).filter(x => INTO_SESSION.test(x.link.url)).length >= 2, 'usage: its header and Writes by session')
  // planted, each alone: a panel's own link with includeVars, or with the session in its address in
  // each spelling, or with the page's own address (which holds the session) not taken out of it; a
  // data link of the field config or of an override reading the menu's session
  const carried = (uid, f) => { const c = structuredClone(byUid(uid)); f(c); return sessionLinksWrong(c).map(w => w.replace(/^\S+: /, '')) }
  // a panel's own links are the element's; its data links are in its field config, which the reader hands on as the board holds it
  const E = (c, id) => elementOf(c, id)
  const P = (c, id) => panelsOf(c).find(p => p.id === id)
  const toSession = '/d/skyggn-session?var-machine=${machine}&var-sample=${sample}&var-metrics=${metrics}&var-logs=${logs}&var-traces=${traces}'
  const plants = [
    ['skyggn-overview', c => { E(c, 6).links = [{ title: 'Session', url: '/d/skyggn-session', includeVars: true, keepTime: true }] }],
    ['skyggn-overview', c => { E(c, 6).links = [{ title: 'Session', url: `${toSession}&var-session=\${session}` }] }],
    ['skyggn-overview', c => { E(c, 6).links = [{ title: 'Session', url: `${toSession}&var-session=$session` }] }],
    ['skyggn-usage', c => { E(c, 6).links = [{ title: 'Session', url: `${toSession}&\${session:queryparam}` }] }],
    ['skyggn-usage', c => { E(c, 6).links = [{ title: 'Session', url: `${toSession}&var-session=[[session]]` }] }],
    ['skyggn-usage', c => { E(c, 6).links = [{ title: 'Session', url: `/d/skyggn-session/skyggn-session?\${__all_variables}` }] }],
    ['skyggn-overview', c => { E(c, 6).links = [{ title: 'Session', url: `${toSession}&\${__url.params}` }] }],
    ['skyggn-usage', c => { E(c, 6).links = [{ title: 'Session', url: `${toSession}&\${__url.params:include:var-machine,var-session}` }] }],
    ['skyggn-usage', c => { E(c, 6).links = [{ title: 'Session', url: `${toSession}&\${__url.params:exclude:var-from}` }] }],
    ['skyggn-overview', c => { E(c, 6).links = [{ title: 'Session', url: `${toSession}&$__url.params` }] }],
    ['skyggn-usage', c => { const l = P(c, 8).fieldConfig.defaults.links[0]; l.url = l.url.replace('${__field.labels.session_id}', '${session}') }],
    ['skyggn-overview', c => { const l = P(c, 9).fieldConfig.overrides.flatMap(o => o.properties).find(x => x.id === 'links').value[0]; l.url = l.url.replace('${__value.raw}', '${session:raw}') }],
  ]
  for (const [uid, f] of plants) assert.deepEqual(carried(uid, f), ['the session carried into skyggn-session'], `${uid} ${f}`)
  // valid: a panel's link carrying the machine and the rest alone; a row's own session; a link to
  // another dashboard with the variables; the session dashboard's own link to a run, its Session having no All
  assert.deepEqual(carried('skyggn-overview', c => { E(c, 6).links = [{ title: 'Session', url: toSession }] }), [])
  assert.deepEqual(carried('skyggn-overview', c => { E(c, 6).links = [{ title: 'Session', url: `${toSession}&\${__url.params:exclude:var-session}` }] }), [])
  assert.deepEqual(carried('skyggn-usage', c => { E(c, 6).links = [{ title: 'Session', url: `${toSession}&\${__url.params:include:from,to}` }] }), [])
  assert.deepEqual(carried('skyggn-usage', c => { E(c, 6).links = [{ title: 'Session', url: `${toSession}&var-session=\${__data.fields.session_id}` }] }), [])
  assert.deepEqual(carried('skyggn-overview', c => { E(c, 6).links = [{ title: 'Usage', url: '/d/skyggn-usage', includeVars: true }] }), [])
  assert.deepEqual(carried('skyggn-overview', c => { E(c, 6).links = [{ title: 'Sessions', url: '/d/skyggn-sessions?var-session=${session}' }] }), [])
  assert.ok(linksOf(byUid('skyggn-session')).some(x => INTO_SESSION.test(x.link.url) && READS_SESSION.test(x.link.url)) && !varOf(byUid('skyggn-session'), 'session').spec.includeAll)
})

// The header links. Each dashboard opens each other one on the same range. Into the session
// dashboard from one whose Session has All, and from the session dashboard to the overview, a link
// carries every variable but the session: with includeVars Grafana writes the overview's All as
// var-session=All, which the session dashboard (no All) would take as a session, and the overview
// would open on one session. The session dashboard then opens on its newest session, the overview
// on All. The session dashboard's Usage link keeps the session.
const CARRIES = ['var-machine=${machine}', 'var-sample=${sample}', 'var-metrics=${metrics}', 'var-logs=${logs}', 'var-traces=${traces}']
const DROPS_SESSION = ['skyggn-overview>skyggn-session', 'skyggn-usage>skyggn-session', 'skyggn-session>skyggn-overview']
function headerLinksWrong(d) {
  const out = []
  const uids = four().map(x => x.d.name)
  for (const other of uids.filter(u => u !== d.name)) {
    const ls = headerOf(d).filter(l => l.url.split('?')[0] === `/d/${other}`)
    if (ls.length !== 1) { out.push(`${other}: ${ls.length} links`); continue }
    const [l] = ls
    if (!l.keepTime) out.push(`${other}: not on the same range`)
    const query = l.url.split('?')[1]?.split('&') ?? []
    if (DROPS_SESSION.includes(`${d.name}>${other}`)) {
      if (l.includeVars || query.some(q => /session|__all_variables/.test(q))) out.push(`${other}: the session carried`)
      for (const v of CARRIES) if (!query.includes(v)) out.push(`${other}: without ${v}`)
      for (const q of query) if (!CARRIES.includes(q) && !/session|__all_variables/.test(q)) out.push(`${other}: also ${q}`)
    } else {
      if (!l.includeVars) out.push(`${other}: without the variables`)
      if (query.length) out.push(`${other}: an address of its own`)
    }
  }
  return out
}

// Every link in a dashboard, wherever it stands: the header's, a panel's own, and a data link of its
// field config or of an override (any object with a url, by its path in the board's spec).
function linksOf(d) {
  const out = []
  const walk = (x, at) => {
    if (Array.isArray(x)) x.forEach((y, i) => walk(y, `${at}[${i}]`))
    else if (x && typeof x === 'object') {
      if (typeof x.url === 'string') out.push({ at, link: x })
      for (const [k, v] of Object.entries(x)) walk(v, `${at}.${k}`)
    }
  }
  walk({ links: d.spec.links, elements: d.spec.elements }, d.name)
  return out
}
// A link into the session dashboard that carries the session of a dashboard whose Session offers
// All: with includeVars, or its address reading the session variable in any spelling ($session,
// ${session}, ${session:format}, [[session]]) or every variable. Grafana writes All there as
// `All` or `.*`, which the session dashboard (no All) reads as No session chosen, not its newest
// session. A row's own session (`${__value.raw}`, a label or a field of the row) is not the menu's.
const INTO_SESSION = /\/d\/skyggn-session(?![\w-])/
const READS_SESSION = /\$\{?session\b|\[\[session\b|__all_variables\b/
// The page's own address written into a link (`${__url.params}`) carries var-session too, unless
// the link takes it out (`:exclude:` naming var-session) or names what it takes without it
// (`:include:`). Any other spelling of __url.params is refused as not read.
function urlParamsCarrySession(url) {
  const forms = [...url.matchAll(/\$\{__url\.params(?::(include|exclude):([^}]*))?\}/g)]
  if (forms.length !== url.split('__url.params').length - 1) return true
  return forms.some(([, mode, list]) => !mode || (list.split(',').map(x => x.trim()).includes('var-session') === (mode === 'include')))
}
function sessionLinksWrong(d) {
  if (!varOf(d, 'session')?.spec.includeAll) return []
  return linksOf(d).filter(({ link }) => INTO_SESSION.test(link.url) && (link.includeVars || READS_SESSION.test(link.url) || urlParamsCarrySession(link.url))).map(({ at }) => `${at}: the session carried into skyggn-session`)
}

// What a link to the session dashboard leaves behind of the variables it must carry.
const linkWrong = url => ['var-sample=${sample}', 'var-machine=${machine}', 'var-metrics=${metrics}', 'var-logs=${logs}', 'var-traces=${traces}'].filter(v => !url.split(/[?&]/).includes(v))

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

test('nothing reads zero where the engine sent nothing, and no session reads None', () => {
  const overview = byUid('skyggn-overview')
  for (const title of [COST, 'All tokens', 'Tokens by type', 'Cost by model', 'Tools']) {
    assert.equal(panelsOf(overview).find(p => p.title === title).fieldConfig.defaults.noValue, 'No engine export', title)
  }
  const session = byUid('skyggn-session')
  assert.equal(panelsOf(session).find(p => p.title === 'Started').fieldConfig.defaults.noValue, NO_SKYGGN)
  for (const title of ['Requests', 'Tool results']) assert.equal(panel('skyggn-session', title).fieldConfig.defaults.noValue, 'No engine export', title)
  // a figure from the engine's counters alone has nothing to count without them
  for (const { d } of all()) {
    for (const p of panelsOf(d).filter(x => x.queries.every(t => t.group === 'prometheus'))) {
      assert.equal(p.fieldConfig.defaults.noValue, isMachine(d, p) ? MACHINE[p.title] : 'No engine export', `${d.name} ${p.title}`)
    }
  }
})

test('the overview\'s row of the machine: memory and load, the graphics card beside them, under the two charts and on their time range', () => {
  const d = byUid('skyggn-overview')
  const row = Object.keys(MACHINE).map(title => panelsOf(d).find(p => p.title === title))
  const charts = ['Tokens by type', 'Cost by model'].map(title => panelsOf(d).find(p => p.title === title))
  // one row right under the two charts, side by side across the whole width, as tall as each other
  const under = charts[0].place.y + charts[0].place.height
  assert.deepEqual(row.map(p => p.place), [0, 6, 12, 18].map(x => ({ x, y: under, width: 6, height: 8 })))
  // nothing else in that row, and every panel below moved down by its height
  assert.deepEqual(panelsOf(d).filter(p => p.place.y === under).map(p => p.title), Object.keys(MACHINE))
  assert.ok(panelsOf(d).filter(p => !(p.title in MACHINE) && p.place.y > charts[0].place.y).every(p => p.place.y >= under + 8))
  for (const p of row) {
    assert.equal(p.kind, 'timeseries', p.title)
    // the variable of its store, and its queries byte for byte as written: job="machine" of the machine picked, each label apart by instance
    assert.deepEqual(p.queries.map(t => [t.group, t.datasource]), p.queries.map(() => ['prometheus', { name: SOURCES.prometheus }]), p.title)
    assert.equal(p.fieldConfig.defaults.noValue, MACHINE[p.title], p.title)
    // the dashboard's own time range: none of its own
    assert.equal(p.queryOptions.timeFrom, undefined, p.title)
    assert.equal(p.queryOptions.timeShift, undefined, p.title)
    assert.ok(p.description?.length > 20, p.title)
    // its (i) says it follows the Machine menu, and that All draws a set of lines for each label
    assert.match(p.description, /^The machine's own figures every 30 s, of the machine picked \(at All, each label its own lines\): /, p.title)
  }
  const exprs = p => p.queries.map(t => [t.spec.legendFormat, t.spec.expr])
  // memory: used as free says it (in all less available), available, and swap used, in bytes; both
  // collectors' names, the plain collector's hostmetrics first and Alloy's unix exporter after or.
  // Each reads the last minute alone (two of its 30 s readings), so a figure the other collector left
  // before a switch is not taken for today's, nor drawn on for five minutes after a stop.
  const [memory, load, gpu, heat] = row
  assert.equal(memory.fieldConfig.defaults.unit, 'bytes')
  assert.deepEqual(exprs(memory), [
    ['used {{instance}}', '(sum by (instance) (last_over_time(system_memory_limit_bytes{instance=~"$machine", job="machine"}[1m])) - sum by (instance) (last_over_time(system_linux_memory_available_bytes{instance=~"$machine", job="machine"}[1m]))) or (sum by (instance) (last_over_time(node_memory_MemTotal_bytes{instance=~"$machine", job="machine"}[1m])) - sum by (instance) (last_over_time(node_memory_MemAvailable_bytes{instance=~"$machine", job="machine"}[1m])))'],
    ['available {{instance}}', 'sum by (instance) (last_over_time(system_linux_memory_available_bytes{instance=~"$machine", job="machine"}[1m])) or sum by (instance) (last_over_time(node_memory_MemAvailable_bytes{instance=~"$machine", job="machine"}[1m]))'],
    ['swap used {{instance}}', 'sum by (instance) (last_over_time(system_paging_usage_bytes{instance=~"$machine", job="machine", state="used"}[1m])) or (sum by (instance) (last_over_time(node_memory_SwapTotal_bytes{instance=~"$machine", job="machine"}[1m])) - sum by (instance) (last_over_time(node_memory_SwapFree_bytes{instance=~"$machine", job="machine"}[1m])))'],
  ])
  assert.deepEqual(exprs(load), [
    ['1 min {{instance}}', 'max by (instance) (last_over_time(system_cpu_load_average_1m{instance=~"$machine", job="machine"}[1m])) or max by (instance) (last_over_time(node_load1{instance=~"$machine", job="machine"}[1m]))'],
    ['5 min {{instance}}', 'max by (instance) (last_over_time(system_cpu_load_average_5m{instance=~"$machine", job="machine"}[1m])) or max by (instance) (last_over_time(node_load5{instance=~"$machine", job="machine"}[1m]))'],
    ['15 min {{instance}}', 'max by (instance) (last_over_time(system_cpu_load_average_15m{instance=~"$machine", job="machine"}[1m])) or max by (instance) (last_over_time(node_load15{instance=~"$machine", job="machine"}[1m]))'],
  ])
  // the card's figures by OpenTelemetry's hardware names, one line a card by its index, of each machine
  assert.deepEqual(exprs(gpu), [
    ['use, card {{hw_id}} {{instance}}', 'last_over_time(hw_gpu_utilization_ratio{instance=~"$machine", job="machine"}[1m])'],
    ['memory used, card {{hw_id}} {{instance}}', 'last_over_time(hw_gpu_memory_usage_bytes{instance=~"$machine", job="machine"}[1m])'],
    ['memory in all, card {{hw_id}} {{instance}}', 'last_over_time(hw_gpu_memory_limit_bytes{instance=~"$machine", job="machine"}[1m])'],
  ])
  assert.deepEqual(exprs(heat), [
    ['temperature, card {{hw_id}} {{instance}}', 'last_over_time(hw_temperature_celsius{instance=~"$machine", job="machine", hw_type="gpu"}[1m])'],
    ['power, card {{hw_id}} {{instance}}', 'last_over_time(hw_power_watts{instance=~"$machine", job="machine", hw_type="gpu"}[1m])'],
  ])
  // each line says its machine, at the end of its name, so a line's name still starts with what it is
  for (const p of row) for (const t of p.queries) assert.match(t.spec.legendFormat, / \{\{instance\}\}$/, `${p.title} ${t.refId}`)
  // two units in one chart: the second on its own axis, on the right
  assert.equal(gpu.fieldConfig.defaults.unit, 'percentunit')
  assert.equal(heat.fieldConfig.defaults.unit, 'celsius')
  const rightAxis = (p, regex, unit) => p.fieldConfig.overrides.some(o => o.matcher.id === 'byRegexp' && o.matcher.options === regex &&
    o.properties.some(x => x.id === 'unit' && x.value === unit) && o.properties.some(x => x.id === 'custom.axisPlacement' && x.value === 'right'))
  assert.ok(rightAxis(gpu, '^memory', 'bytes'))
  assert.ok(rightAxis(heat, '^power', 'watt'))
  // no card's serial number or UUID is read
  for (const p of row) for (const t of p.queries) assert.doesNotMatch(`${t.spec.expr} ${t.spec.legendFormat}`, /serial|uuid/i, p.title)
})

test("requests and tool results name only agents the engine sent, so skyggn's records alone leave them empty", () => {
  for (const title of ['Requests', 'Tool results']) {
    const q = bare(panel('skyggn-session', title).queries.find(t => t.refId === 'B').spec.expr)
    const [names] = q.split(' or on(agent_id) ')
    assert.match(names, /\) and on\(agent_id\) sum by \(agent_id\) \(count_over_time\(\{service_name=~"claude-code\.\*", event_name="api_request"\}/, title)
  }
})

test("the timeline with no records leaves no frame, so it says its words and not Grafana's time-field warning", () => {
  const p = panel('skyggn-session', 'Agents over time')
  // true whether skyggn sent nothing or sent no agent: a timeline cannot tell the two apart
  assert.equal(p.fieldConfig.defaults.noValue, 'No agent records')
  // a partition whose fields are all there makes no frame of no rows; the log line is the same
  // `skyggn.agent` on every record, so it splits nothing and is there even when nothing came back
  assert.equal(p.transformations.find(x => x.group === 'extractFields').options.replace, false)
  assert.ok(p.transformations.find(x => x.group === 'organize').options.includeByName.Line)
  assert.ok(p.transformations.find(x => x.group === 'partitionByValues').options.fields.includes('Line'))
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

test("panels built on skyggn's records alone say so when there are none", () => {
  let count = 0
  for (const { d } of all()) {
    for (const p of panelsOf(d)) {
      const qs = p.queries.map(queryOf)
      const onlySkyggn = qs.every(q => {
        const sels = p.queries[0].group === 'loki' ? selectors(q) : []
        return sels.length > 0 && sels.every(s => s.includes('service_name="skyggn"'))
      })
      if (!onlySkyggn) continue
      count++
      const words = p.fieldConfig.defaults.noValue
      if (p.queries.some(t => t.refId === 'Z')) assert.equal(nothingSent(p), NO_SKYGGN, `${d.name} ${p.title}`)
      else if (p.title === 'Agents over time') assert.equal(words, 'No agent records')
      else assert.equal(words, NO_SKYGGN, `${d.name} ${p.title}`)
    }
  }
  assert.ok(count >= 10)
})

// What a panel draws when skyggn sent nothing in its range: its Z query's one value, mapped.
function nothingSent(p) {
  const o = p.fieldConfig.overrides.find(x => x.matcher.id === 'byFrameRefID' && x.matcher.options === 'Z')
  return o?.properties.find(x => x.id === 'mappings')?.value[0].options[1]?.text
}

// Each table of skyggn's records: the words for sent, and none of this kind.
const NONE_OF_KIND = {
  'skyggn-session': { Agents: 'No agents', 'Workflow runs': 'No workflow runs', 'Background tasks': 'No background tasks' },
  'skyggn-overview': { Workflows: 'No workflows', 'Agent types': 'No agents', Agents: 'No agents', 'Workflow runs': 'No workflow runs', 'Background tasks': 'No background tasks' },
  // both read agent records alone: a workflow with no agent sends none, so none of either is no agents
  'skyggn-usage': { Workflows: 'No agents', Agents: 'No agents' },
}

test("a table of skyggn's records says No skyggn records only when skyggn sent nothing, and else that there is none of its kind", () => {
  for (const [uid, tables] of Object.entries(NONE_OF_KIND)) {
    for (const [title, words] of Object.entries(tables)) {
      const p = panel(uid, title)
      const at = `${uid} ${title}`
      // sent, and none of this kind: the panel's own words, drawn when no frame has a field
      assert.equal(p.fieldConfig.defaults.noValue, words, at)
      // sent nothing: a query that answers only then, with the same session and sample matchers
      const z = p.queries.find(t => t.refId === 'Z')
      const scope = uid === 'skyggn-session' ? ' | session_id="$session" | session_id!~"$sample"' : ' | session_id!~"$sample"'
      assert.equal(chosen(bare(z.spec.expr)), `absent_over_time({service_name="skyggn"}${scope} [$__range])`, at)
      assert.equal(z.spec.queryType, 'instant', at)
      assert.equal(nothingSent(p), NO_SKYGGN, at)
      // nothing meant for the records reaches Z's frame, and the two come out as one frame, so no frame picker
      const refIds = p.queries.map(t => t.refId)
      for (const x of p.transformations.slice(0, -2)) {
        const f = x.filter?.options
        assert.equal(x.filter?.id, 'byRefId', `${at} ${x.group}`)
        const hits = ref => (f.startsWith('/') ? new RegExp(f.slice(1, -1)).test(ref) : f.split('|').includes(ref))
        assert.ok(!hits('Z'), `${at} ${x.group} leaves Z alone`)
        assert.ok(refIds.filter(r => r !== 'Z').some(hits) || hits(''), `${at} ${x.group} still reaches the records`)
      }
      const [org, merge] = p.transformations.slice(-2)
      assert.deepEqual(org, { group: 'organize', options: { includeByName: { 'Value #Z': true }, renameByName: { 'Value #Z': ' ' } }, filter: { id: 'byRefId', options: 'Z' } }, at)
      assert.deepEqual(merge, { group: 'merge', options: {} }, at)
    }
  }
})

test('failures and permission prompts say there are none in words, and the session figures say when there is no session', () => {
  for (const uid of ['skyggn-overview', 'skyggn-session']) assert.equal(panel(uid, 'Failures').fieldConfig.defaults.noValue, 'No failures', uid)
  // a prompt is known only from the engine's traces: one phrase true with none and with no traces
  assert.equal(panel('skyggn-session', 'Asked you').fieldConfig.defaults.noValue, 'None seen')
  assert.equal(panel('skyggn-overview', 'Sessions').fieldConfig.defaults.noValue, 'No sessions')
  // the session's agents: 0 when the session sent anything at all, its words when there is no session
  const agents = panelsOf(byUid('skyggn-session')).find(p => p.title === 'Agents' && p.kind === 'stat')
  assert.equal(agents.fieldConfig.defaults.noValue, NO_SKYGGN)
  assert.match(chosen(bare(agents.queries[0].spec.expr)), / or \(0 \* sum\(count_over_time\(\{service_name=~"claude-code\.\*\|skyggn"\} \| session_id="\$session" \| session_id!~"\$sample" \[\$__range\]\)\)\)$/)
  // a session whose records name no project says so, rather than that skyggn sent nothing
  const project = panelsOf(byUid('skyggn-session')).find(p => p.title === 'Project')
  assert.match(chosen(bare(project.queries[0].spec.expr)), /^label_replace\(topk\(1, max by \(project\) .*, "project", "No project", "project", ""\)$/)
  assert.equal(project.fieldConfig.defaults.noValue, NO_SKYGGN)
})

test('requests and tool results with no engine row have no field at all, so they say their words alone with no header', () => {
  for (const title of ['Requests', 'Tool results']) {
    const p = panel('skyggn-session', title)
    // Loki's own time field is there even with no line; the record's own time is not
    const ex = p.transformations.find(x => x.group === 'extractFields')
    assert.equal(ex.options.replace, true, title)
    assert.equal(ex.options.keepTime, false, title)
    const conv = p.transformations.find(x => x.group === 'convertFieldType' && x.filter?.options === 'A')
    assert.deepEqual(conv.options.conversions[0], { targetField: 'event_timestamp', destinationType: 'time' }, title)
    const ren = p.transformations[p.transformations.indexOf(conv) + 1]
    assert.deepEqual(ren, { group: 'organize', options: { renameByName: { event_timestamp: 'Time' } }, filter: { id: 'byRefId', options: 'A' } }, title)
    assert.equal(columns(p)[0], 'Time')
  }
})

test('cost by agent with no engine row says its words alone, with no empty gauge', () => {
  const p = panel('skyggn-session', 'Cost by agent')
  assert.equal(p.kind, 'bargauge')
  assert.equal(p.options.showUnfilled, false)
  // the one display Grafana draws for no data is a null, its words in the text color. Its bar is
  // still drawn, a pixel wide, in the mapping's color at a third: `transparent` gives a dark edge
  // (black at a third), while `none` is no color, so the bar's background and border are dropped
  assert.equal(p.options.valueMode, 'text')
  assert.equal(p.options.displayMode, 'basic', 'lcd draws every empty cell')
  // the row of no session chosen is drawn the same way, its words beside an unseen bar
  assert.deepEqual(p.fieldConfig.defaults.mappings, [
    { type: 'special', options: { match: 'null+nan', result: { text: 'No engine export', color: 'none', index: 0 } } },
    { type: 'value', options: { '-1': { text: NONE_CHOSEN, color: 'none', index: 1 } } },
  ])
  assert.equal(p.fieldConfig.defaults.noValue, 'No engine export')
})

test('a time from an earlier day has the room for its date', () => {
  for (const { d } of all()) {
    for (const p of panelsOf(d).filter(x => x.kind === 'table')) {
      const times = new Set(p.fieldConfig.overrides.filter(o => o.properties.some(x => x.id === 'unit' && x.value === 'dateTimeAsLocalNoDateIfToday')).map(o => o.matcher.options))
      for (const o of p.fieldConfig.overrides.filter(x => times.has(x.matcher.options))) {
        const w = o.properties.find(x => x.id === 'custom.width')?.value
        if (w !== undefined) assert.ok(w >= 165, `${d.name} ${p.title} ${o.matcher.options}: ${w}`)
      }
    }
  }
  // the tasks tables give their start that room too
  for (const uid of ['skyggn-overview', 'skyggn-session']) {
    const o = panel(uid, 'Background tasks').fieldConfig.overrides.find(x => x.matcher.options === 'Started' && x.properties.some(y => y.id === 'custom.width'))
    assert.ok(o.properties.find(y => y.id === 'custom.width').value >= 165, uid)
  }
  // a request's time says its day, short, so it fits beside the others
  for (const title of ['Requests', 'Tool results']) {
    const props = panel('skyggn-session', title).fieldConfig.overrides.filter(o => o.matcher.options === 'Time').flatMap(o => o.properties)
    assert.equal(props.find(x => x.id === 'unit').value, 'time:MMM D, HH:mm:ss', title)
    assert.ok(props.find(x => x.id === 'custom.width').value >= 125, title)
  }
})

test("the overview's sessions say 0 failed where skyggn sent records and none failed", () => {
  const d = bare(panel('skyggn-overview', 'Sessions').queries.find(t => t.refId === 'D').spec.expr)
  assert.ok(d.endsWith(' or (0 * count by (session_id) (sum by (session_id) (count_over_time({service_name="skyggn"} | session_id!~"$sample" [$__range]))))'), d)
})

// Every increase of a counter is anchored over the range or the interval. Cost is the records' sum,
// with no increase, so the form is the token counter's alone.
test('token totals use the exact anchored form', () => {
  for (const { d } of all()) {
    for (const { p, t } of targets(d).filter(x => x.t.group === 'prometheus')) {
      if (/increase\(/.test(t.spec.expr)) assert.match(t.spec.expr, /\[\$__(range|interval)\] anchored\)/, p.title)
    }
  }
})

// A panel that turns a subject's records into its newest state: rows grouped by id, or split into
// one series per subject.
// (A chart that splits a sum by who, as Spend so far does, reads no record lines: it is not one.)
const newestPanels = d => panelsOf(d).filter(p => p.transformations.some(x => x.group === 'groupBy' || x.group === 'partitionByValues') && p.queries.some(t => /^\{/.test(queryOf(t))))

test('newest-per-subject panels ask Loki newest first, so past the line cap the oldest drop', () => {
  let count = 0
  for (const { d } of all()) {
    for (const p of newestPanels(d)) {
      count++
      // the records themselves; a figure joined to them is asked once, as of now
      const records = p.queries.filter(t => t.spec.queryType !== 'instant')
      assert.equal(records.length, 1, `${d.name} ${p.title}`)
      for (const t of records) {
        assert.equal(t.spec.queryType, 'range', `${d.name} ${p.title}`)
        assert.equal(t.spec.direction, 'backward', `${d.name} ${p.title}`)
      }
      // the lines come back newest first: put them in time order, so the last row is the newest
      const xs = p.transformations.map(x => x.group)
      const sort = p.transformations.findIndex(x => x.group === 'sortBy' && x.options.sort[0].field === 'Time')
      assert.ok(sort >= 0 && !p.transformations[sort].options.sort[0].desc, `${d.name} ${p.title} sorts by time, oldest first`)
      assert.ok(sort < Math.max(xs.indexOf('groupBy'), xs.indexOf('partitionByValues')), `${d.name} ${p.title} sorts before it groups`)
    }
  }
  // the usage dashboard's Workflow runs the twelfth
  assert.equal(count, 12)
})

test("a row is the newest record whole: an attribute it leaves out is blank, not an older one's", () => {
  for (const { d } of all()) {
    for (const p of newestPanels(d).filter(p => p.transformations.some(x => x.group === 'groupBy'))) {
      const fields = p.transformations.find(x => x.group === 'groupBy').options.fields
      for (const [name, f] of Object.entries(fields)) {
        if (f.operation === 'groupby') continue
        assert.deepEqual(f.aggregations, ['last'], `${d.name} ${p.title} ${name}`)
      }
    }
    assert.ok(!JSON.stringify(d).includes('lastNotNull)'), `${d.name}: no column named for lastNotNull`)
  }
})

test('two agents with one name are two rows and two bars', () => {
  const d = byUid('skyggn-session')
  const timeline = panelsOf(d).find(p => p.title === 'Agents over time')
  const split = timeline.transformations.find(x => x.group === 'partitionByValues').options
  assert.ok(split.fields.includes('agent_id'), 'one row per agent id')
  assert.ok(timeline.transformations.find(x => x.group === 'organize').options.includeByName.agent_id)
  assert.equal(timeline.fieldConfig.defaults.displayName, '${__field.labels.row} · $${__field.labels.dollars}', 'each row shows its name, then its cost')
  // two agents with no name sent read apart too: each by its own id's first eight
  assert.ok(timeline.queries[0].spec.expr.includes('{{if .agent_name}}{{.agent_name}}{{else}}{{substr 0 8 .agent_id}}{{end}}'))
  const bars = panelsOf(d).find(p => p.title === 'Cost by agent')
  assert.match(bars.queries[0].spec.expr, /^\(sum by \(agent_id\) \(/, 'one bar per agent id')
  assert.doesNotMatch(bars.queries[0].spec.expr, /by \(agent_name\)/)
  // each bar is named by its row's text fields: the id stays out of the name
  assert.ok(bars.transformations.find(x => x.group === 'organize').options.excludeByName.agent_id)
})

test('failed agents are those whose newest record says failed', () => {
  const panels = [
    ...['skyggn-overview', 'skyggn-session'].map(uid => panelsOf(byUid(uid)).find(p => p.title === 'Failed agents').queries[0]),
    panelsOf(byUid('skyggn-overview')).find(p => p.title === 'Sessions' && p.kind === 'table').queries.find(t => t.refId === 'D'),
  ]
  for (const t of panels) {
    // the time of an agent's newest failed record is the time of its newest record
    assert.match(bare(t.spec.expr), /max_over_time\(\{[^}]*event_name="agent"\} \| state="failed"[^[]*\| unwrap observed_timestamp \| __error__="" \[\$__range\]\)\) >= max by \([^)]*agent_id\) \(max_over_time\(\{[^}]*event_name="agent"\}(?! \| state=)[^[]*\| unwrap observed_timestamp \| __error__="" /, t.spec.expr)
    assert.doesNotMatch(bare(t.spec.expr), /count_over_time\(\{[^}]*\} \| state="failed"/)
  }
})

test("the session's tokens and cost say when the engine's export is missing, not 0", () => {
  const d = byUid('skyggn-session')
  for (const title of ['All tokens', COST]) assert.equal(panelsOf(d).find(p => p.title === title && p.kind === 'stat').fieldConfig.defaults.noValue, 'No engine export')
})

test('the bars over time keep a minute a bar up to a day', () => {
  const d = byUid('skyggn-overview')
  for (const title of ['Tokens by type', 'Cost by model']) {
    const p = panelsOf(d).find(x => x.title === title)
    assert.equal(p.queryOptions.interval, '1m')
    assert.ok(p.queryOptions.maxDataPoints >= 24 * 60, `${title}: a day's range at one point a minute`)
  }
})

const panel = (uid, title) => panelsOf(byUid(uid)).find(p => p.title === title && p.kind !== 'stat')
const ofRef = (p, ref) => p.transformations.filter(x => x.filter?.id === 'byRefId' && x.filter.options === ref).map(x => x.group)
// the columns a table shows, in order: its last organize's names, renamed
function columns(p) {
  const org = p.transformations.findLast(x => x.group === 'organize' && x.filter?.options !== 'Z').options
  const hidden = new Set(p.fieldConfig.overrides.filter(o => o.properties.some(x => x.id === 'custom.hidden' && x.value)).map(o => o.matcher.options))
  const shown = Object.keys(org.indexByName ?? {}).filter(k => !org.excludeByName?.[k] && !hidden.has(org.renameByName?.[k] ?? k))
  return shown.sort((a, b) => org.indexByName[a] - org.indexByName[b]).map(k => org.renameByName?.[k] ?? k)
}

test('cost comes first in the row of figures', () => {
  for (const { d } of all()) {
    const top = panelsOf(d).filter(p => p.place.y === 0)
    const cost = top.find(p => p.title === COST)
    const tokens = top.find(p => p.title === 'All tokens')
    assert.ok(cost.place.x < tokens.place.x, d.name)
    assert.equal(cost.place.x + cost.place.width, tokens.place.x, `${d.name}: side by side`)
  }
})

test("the session's bars are its cost by agent, the main session included, so they add up to Cost", () => {
  const d = byUid('skyggn-session')
  assert.ok(!panelsOf(d).some(p => p.title === 'Tokens by agent'))
  const bars = panel('skyggn-session', 'Cost by agent')
  assert.equal(bars.kind, 'bargauge')
  const q = chosen(bars.queries[0].spec.expr)
  // every request of the session counts: the records Cost sums, with the same filters and no filter on
  // agent_id before the sum (Cost keeps cost_usd alone, so its keep is left out of the comparison)
  const records = text => {
    const m = text.replace(' | keep cost_usd', '').match(/sum_over_time\((\{[^}]*\} \| event_name="api_request"[^[]*\| unwrap cost_usd \| __error__="" \[\$__range\])\)/)
    assert.ok(m, `the api_request records' cost_usd with the error filter: ${text}`)
    return m[1]
  }
  const cost = records(chosen(panelsOf(byUid('skyggn-session')).find(p => p.title === COST).queries[0].spec.expr))
  const sums = [...q.matchAll(/sum by \(agent_id\) \(sum_over_time\((\{[^}]*\} \| event_name="api_request"[^[]*\| unwrap cost_usd \| __error__="" \[\$__range\])\)\)/g)]
  assert.equal(sums.length, 2, q)
  for (const m of sums) assert.equal(m[1], cost)
  for (const m of sums) assert.doesNotMatch(m[1], /agent_id/)
  // named by skyggn's newest name for the agent, by its id's first eight where skyggn's record has no
  // name, by its id's first eight where skyggn sent no record of it too (ids cut alike), and the
  // requests with no agent are the main session
  assert.match(q, /\* on\(agent_id\) group_left\(agent_name\) \(0 \* \(topk by \(agent_id\) \(1, max by \(agent_id, agent_name\) \(max_over_time\(\{service_name="skyggn", service_instance_id=~"\$machine"\} \| event_name="agent"[^[]*\| label_format agent_name=`\{\{if \.agent_name\}\}\{\{\.agent_name\}\}\{\{else\}\}\{\{substr 0 8 \.agent_id\}\}\{\{end\}\}` \| unwrap observed_timestamp/)
  assert.match(q, /or on\(agent_id\) label_replace\(label_replace\(.*"agent_name", "\$1", "agent_id", "\(\.\{8\}\)\.\*"\), "agent_name", "main session", "agent_id", ""\)$/)
  assert.equal(bars.fieldConfig.defaults.unit, 'currencyUSD')
  assert.equal(bars.fieldConfig.defaults.noValue, 'No engine export')
})

test('a workflow run has one state: no halted column', () => {
  for (const uid of ['skyggn-overview', 'skyggn-session']) {
    const p = panel(uid, 'Workflow runs')
    assert.ok(!JSON.stringify(p).includes('halted'), uid)
    assert.ok(columns(p).includes('State'))
  }
})

// A read of the Run box, in any spelling: $run, ${run}, ${run:format}, [[run]], [[run:format]].
const RUN_READ = /\$\{?run\b|\[\[run\b/g
// How long a description says a last state lasts, in ms: `ends after 30 min`, `an hour`, `half an hour`.
function endsAfter(said) {
  const m = said.match(/\bends after (half an hour|an hour|(\d+(?:\.\d+)?)\s*(s|sec|seconds?|min|minutes?|h|hours?)\b)/i)
  if (!m) return undefined
  if (!m[2]) return /^half/i.test(m[1]) ? 1800000 : 3600000
  return Number(m[2]) * (/^s/i.test(m[3]) ? 1000 : /^m/i.test(m[3]) ? 60000 : 3600000)
}
// What the run's timeline misses: the Run filter, written so Grafana escapes it, each row's cost
// joined by the agent's id and carried as a label, the rows grouped by workflow, then start.
function timelineWrong(p) {
  const out = []
  const [a, b] = p.queries
  if (!a.spec.expr.includes(' | session_id!~"$sample" | workflow_run_id=~`${run:regex}.*` | label_format row=')) out.push('no Run filter before the row')
  // the Run box anywhere else, or in another spelling: raw (a typed quote breaks the query, a typed
  // regex sign matches other runs), or regex-escaped inside double quotes (LogQL reads its backslashes)
  if ((a.spec.expr.match(RUN_READ) ?? []).length !== 1) out.push('the Run box read otherwise')
  // the right edge: a state with no newer record ends half an hour after it, as Agents at work
  // counts an agent silent that long out; an agent's states once it is over are faint, at work strong
  const c = p.fieldConfig.defaults.custom
  if (c.insertNulls !== 1800000) out.push('a last state runs to the right edge')
  if (c.spanNulls) out.push('a state spans the half hour')
  const colors = p.fieldConfig.defaults.mappings[0]?.options ?? {}
  const faint = color => /^rgba\(.*, 0\.3\)$/.test(color ?? '')
  for (const state of ['done', 'failed', 'stopped', 'ended']) if (!faint(colors[state]?.color)) out.push(`${state} not faint`)
  for (const state of ['running', 'quiet', 'waiting', 'stopping']) if (!colors[state] || faint(colors[state].color)) out.push(`${state} not strong`)
  // the defaults are what is drawn: no override sets the states' colors or the half hour
  for (const o of p.fieldConfig.overrides ?? []) for (const x of o.properties ?? []) if (['mappings', 'color', 'custom.insertNulls', 'custom.spanNulls'].includes(x.id)) out.push(`an override sets ${x.id}`)
  // and the description says the half hour the panel holds
  const ends = endsAfter(p.description ?? '')
  if (ends === undefined) out.push('the description does not say when a last state ends')
  else if (typeof c.insertNulls === 'number' && ends !== c.insertNulls) out.push(`the description ends a last state after ${ends / 60000} min, the panel after ${c.insertNulls / 60000} min`)
  if (b?.refId !== 'B' || b.spec.queryType !== 'instant' || !/^sum by \(agent_id\) \(sum_over_time\(\{service_name=~"claude-code\.\*", service_instance_id=~"\$machine"\} \| event_name="api_request" \| session_id="\$session" \| session_id!~"\$sample" \| agent_id!="" \| keep agent_id, cost_usd \| unwrap cost_usd \| __error__="" \[\$__range\]\)\)$/.test(b.spec.expr)) out.push('no cost by agent id')
  const xs = p.transformations.map(x => (x.group === 'sortBy' ? `sortBy:${x.options.sort[0].field}` : x.group))
  const join = p.transformations.find(x => x.group === 'joinByField')
  if (join?.options.byField !== 'agent_id' || join.options.mode !== 'outerTabular') out.push('cost not joined by agent id onto every record row')
  if (!(xs.indexOf('joinByField') < xs.indexOf('partitionByValues'))) out.push('joined after the split')
  if (!(xs.indexOf('sortBy:Time') < xs.indexOf('sortBy:order') && xs.indexOf('sortBy:order') < xs.indexOf('partitionByValues'))) out.push('not sorted by time, then order, before the split')
  const split = p.transformations.find(x => x.group === 'partitionByValues')?.options
  if (JSON.stringify(split?.fields) !== JSON.stringify(['agent_id', 'row', 'order', 'Line', 'dollars']) || split?.naming?.asLabels !== true) out.push('the cost not a label of the row')
  // the cost in dollars to the cent: (cost * 100) rounded, / 100
  const calcs = p.transformations.filter(x => x.group === 'calculateField').map(x => x.options.mode === 'unary' ? `${x.options.unary.operator}(${x.options.unary.fieldName})>${x.options.alias}` : `${x.options.binary.left}${x.options.binary.operator}${x.options.binary.right}>${x.options.alias}`)
  if (JSON.stringify(calcs) !== JSON.stringify(['cost*100>cents', 'round(cents)>whole cents', 'whole cents/100>dollars'])) out.push(`the cost as ${calcs.join(', ')}`)
  if (p.fieldConfig.defaults.displayName !== '${__field.labels.row} · $${__field.labels.dollars}') out.push('the row does not read its cost')
  return out
}

test('the timeline groups agents by workflow, then start, names a workflow agent with its workflow, reads each row\'s cost, and draws one run alone', () => {
  const p = panel('skyggn-session', 'Agents over time')
  const q = p.queries[0].spec.expr
  // a name where it was sent, else the id's first eight, for the workflow and the agent alike
  assert.ok(q.includes(' | label_format row=`{{if .workflow_name}}{{.workflow_name}} · {{else if .workflow_run_id}}{{substr 0 8 .workflow_run_id}} · {{end}}{{if .agent_name}}{{.agent_name}}{{else}}{{substr 0 8 .agent_id}}{{end}}`'), q)
  // agents outside a workflow have an empty name there, so they come first
  assert.ok(q.includes('order=`{{.workflow_name}} {{.workflow_run_id}} {{.started_at}} {{.agent_id}}`'), q)
  assert.deepEqual(timelineWrong(p), [])
  // Run empty keeps every agent, those of no run too (an empty label matches .*); a run's id or its first
  // eight keeps that run's; Grafana's regex format escapes what is typed (Grafana 13.3.1's list of signs,
  // read in its code), so a typed sign matches itself alone, and a backtick string takes a typed quote
  // and a backslash as they are
  const escaped = run => run.replace(/[\\^$*+?.()|[\]{}/]/g, '\\$&')
  const keeps = (run, id) => new RegExp(`^(?:${escaped(run)}.*)$`).test(id)
  assert.ok(keeps('', '') && keeps('', 'run-aaaa-1111'))
  assert.ok(keeps('run-aaaa', 'run-aaaa-1111') && !keeps('run-aaaa', 'run-bbbb-2222') && !keeps('run-aaaa', ''))
  assert.ok(!keeps('a|b', 'abc') && !keeps('a|b', 'b-run') && !keeps('.', 'run-aaaa') && keeps('a|b', 'a|b'))
  assert.ok(!escaped('ab"c\\d').includes('`'), 'a typed quote or backslash cannot end the string')
  // what the cost steps make of a cost: to the cent, and a row with no request reads 0
  const cents = v => Math.round(v * 100) / 100
  assert.deepEqual([0.41234, 1.0051, 0.1 + 0.2, null * 1].map(cents).map(String), ['0.41', '1.01', '0.3', '0'])
  // planted, each alone: no Run filter (and one spelled without its .*); the cost joined by name; the cost not a label; the row without it
  const plant = f => { const c = structuredClone(p); f(c); return timelineWrong(c) }
  assert.deepEqual(plant(c => { c.queries[0].spec.expr = c.queries[0].spec.expr.replace(' | workflow_run_id=~`${run:regex}.*`', '') }), ['no Run filter before the row', 'the Run box read otherwise'])
  assert.deepEqual(plant(c => { c.queries[0].spec.expr = c.queries[0].spec.expr.replace('workflow_run_id=~`${run:regex}.*`', 'workflow_run_id=~`${run:regex}`') }), ['no Run filter before the row'])
  assert.deepEqual(plant(c => { c.queries[0].spec.expr = c.queries[0].spec.expr.replace('workflow_run_id=~`${run:regex}.*`', 'workflow_run_id=~"$run.*"') }), ['no Run filter before the row'])
  assert.deepEqual(plant(c => { c.queries[0].spec.expr = c.queries[0].spec.expr.replace('workflow_run_id=~`${run:regex}.*`', 'workflow_run_id=~"${run:regex}.*"') }), ['no Run filter before the row'])
  assert.deepEqual(plant(c => { c.queries[0].spec.expr = c.queries[0].spec.expr.replace('workflow_run_id=~`${run:regex}.*`', 'workflow_run_id=~`${run}.*`') }), ['no Run filter before the row'])
  assert.deepEqual(plant(c => { c.queries[0].spec.expr += ' | workflow_name=~"$run"' }), ['the Run box read otherwise'])
  assert.deepEqual(plant(c => { c.queries[0].spec.expr += ' | workflow_name=~"[[run]]"' }), ['the Run box read otherwise'])
  assert.deepEqual(plant(c => { c.queries[0].spec.expr += ' | workflow_name=~"${run:raw}"' }), ['the Run box read otherwise'])
  // planted, the right edge: no half hour; failed at full color; running faint
  assert.deepEqual(plant(c => { delete c.fieldConfig.defaults.custom.insertNulls }), ['a last state runs to the right edge'])
  assert.deepEqual(plant(c => { c.fieldConfig.defaults.mappings[0].options.failed.color = 'red' }), ['failed not faint'])
  assert.deepEqual(plant(c => { c.fieldConfig.defaults.mappings[0].options.running.color = 'rgba(115, 191, 105, 0.3)' }), ['running not strong'])
  // valid: another faint color for a state that is over
  assert.deepEqual(plant(c => { c.fieldConfig.defaults.mappings[0].options.stopped.color = 'rgba(255, 152, 48, 0.3)' }), [])
  // planted, each alone: an override of the states' colors, by every field or one, or of the half
  // hour; the description's half hour said otherwise, or not said
  const override = (matcher, properties) => plant(c => { c.fieldConfig.overrides.push({ matcher, properties }) })
  assert.deepEqual(override({ id: 'byRegexp', options: '.*' }, [{ id: 'mappings', value: [{ type: 'value', options: { failed: { color: 'red', index: 0 } } }] }]), ['an override sets mappings'])
  assert.deepEqual(override({ id: 'byName', options: 'state' }, [{ id: 'mappings', value: [] }]), ['an override sets mappings'])
  assert.deepEqual(override({ id: 'byType', options: 'string' }, [{ id: 'color', value: { mode: 'fixed', fixedColor: 'red' } }]), ['an override sets color'])
  assert.deepEqual(override({ id: 'byRegexp', options: '.*' }, [{ id: 'custom.insertNulls', value: false }]), ['an override sets custom.insertNulls'])
  for (const [said, words] of [['after an hour', 'after 60 min'], ['after 60 min', 'after 60 min'], ['after 1 h', 'after 60 min'], ['after 10 minutes', 'after 10 min']]) {
    assert.deepEqual(plant(c => { c.description = c.description.replace('after 30 min', said) }), [`the description ends a last state ${words}, the panel after 30 min`], said)
  }
  assert.deepEqual(plant(c => { c.description = c.description.replace('; a state with no newer one ends after 30 min', '') }), ['the description does not say when a last state ends'])
  assert.deepEqual(plant(c => { c.fieldConfig.defaults.custom.insertNulls = 3600000 }), ['a last state runs to the right edge', 'the description ends a last state after 30 min, the panel after 60 min'])
  // valid: the half hour in other words; an override of another property
  for (const said of ['after 30 minutes', 'after half an hour', 'after 30min']) assert.deepEqual(plant(c => { c.description = c.description.replace('after 30 min', said) }), [], said)
  assert.deepEqual(override({ id: 'byName', options: 'state' }, [{ id: 'custom.fillOpacity', value: 50 }]), [])
  assert.deepEqual(plant(c => { c.transformations.find(x => x.group === 'joinByField').options.byField = 'agent_name' }), ['cost not joined by agent id onto every record row'])
  assert.deepEqual(plant(c => { c.transformations.find(x => x.group === 'partitionByValues').options.fields.splice(4, 1) }), ['the cost not a label of the row'])
  assert.deepEqual(plant(c => { c.fieldConfig.defaults.displayName = '${__field.labels.row}' }), ['the row does not read its cost'])
  assert.deepEqual(plant(c => { c.queries.splice(1, 1) }), ['no cost by agent id'])
})

test('requests and tool results show agents by name, each row opening its trace', () => {
  assert.ok(!panelsOf(byUid('skyggn-session')).some(p => p.title === 'Traces'))
  for (const title of ['Requests', 'Tool results']) {
    const p = panel('skyggn-session', title)
    const names = p.queries.find(t => t.refId === 'B')
    assert.equal(names.spec.queryType, 'instant')
    assert.match(bare(names.spec.expr), /^topk by \(agent_id\) \(1, max by \(agent_id, agent_name\) \(max_over_time\(\{service_name="skyggn", event_name="agent"\}/)
    // skyggn's record with no name gives the id's first eight, before the name is taken
    assert.ok(names.spec.expr.includes(' | label_format agent_name=`{{if .agent_name}}{{.agent_name}}{{else}}{{substr 0 8 .agent_id}}{{end}}` | unwrap observed_timestamp'), title)
    assert.deepEqual(ofRef(p, 'B'), ['labelsToFields', 'merge', 'organize'])
    // skyggn's name is kept apart from the engine's own agent.name, which is the agent's type
    assert.equal(p.transformations.find(x => x.filter?.options === 'B' && x.group === 'organize').options.renameByName.agent_name, 'name')
    const join = p.transformations.find(x => x.group === 'joinByField').options
    assert.equal(join.byField, 'agent_id')
    assert.equal(join.mode, 'outerTabular', 'every row of a repeated id is kept')
    const cols = columns(p)
    assert.deepEqual(cols.slice(0, 2), ['Time', 'Agent'])
    assert.ok(!cols.includes('agent_id'))
    const link = p.fieldConfig.overrides.find(o => o.matcher.options === 'Time' && o.properties.some(x => x.id === 'links')).properties.find(x => x.id === 'links').value[0]
    // the Traces picked, so the link opens where the person's traces are
    assert.equal(link.internal.datasourceUid, SOURCES.tempo)
    assert.equal(link.internal.datasourceName, undefined)
    assert.equal(link.internal.query.query, '${__data.fields.trace_id}')
  }
})

test('the agents tables show cost, from the engine by agent id, and output, from skyggn', () => {
  // the usage dashboard's Agents asks the overview's cost by agent
  assert.equal(usagePanel(13).queries.find(t => t.refId === 'B').spec.expr, panel('skyggn-overview', 'Agents').queries.find(t => t.refId === 'B').spec.expr)
  assert.equal(usagePanel(13).transformations.find(x => x.group === 'joinByField').options.byField, 'agent_id')
  assert.deepEqual(columns(usagePanel(13)).slice(2, 4), ['Cost', 'Tokens'])
  for (const uid of ['skyggn-overview', 'skyggn-session']) {
    const p = panel(uid, 'Agents')
    const cost = p.queries.find(t => t.refId === 'B')
    assert.equal(cost.spec.queryType, 'instant')
    // a request whose cost cannot be read is dropped, not the answer
    assert.match(bare(cost.spec.expr), /^sum by \(agent_id\) \(sum_over_time\(\{service_name=~"claude-code\.\*", event_name="api_request"\}[^[]*\| unwrap cost_usd \| __error__="" \[\$__range\]\)\) and on\(agent_id\) /)
    assert.equal(p.transformations.find(x => x.group === 'joinByField').options.byField, 'agent_id')
    assert.ok(p.transformations.find(x => x.group === 'groupBy').options.fields.output_tokens)
    const cols = columns(p)
    assert.deepEqual(cols.slice(cols.indexOf('Cost'), cols.indexOf('Cost') + 3), ['Cost', 'Tokens', 'Output'], uid)
    // blank where the engine sent nothing, never 0
    assert.ok(p.fieldConfig.overrides.some(o => o.matcher.id === 'byRegexp' && o.properties.some(x => x.id === 'noValue' && x.value === ' ')))
  }
})

test('the overview sums workflows by name and agents by type, each from its newest record', () => {
  for (const [title, key, by, first] of [['Workflows', 'workflow_run_id', 'workflow_name', 'Runs'], ['Agent types', 'agent_id', 'agent_type', 'Agents']]) {
    const p = panel('skyggn-overview', title)
    const t = p.queries[0]
    assert.equal(t.spec.direction, 'backward')
    assert.ok(t.spec.expr.includes('| label_format failed=`{{if eq .state "failed"}}1{{else}}0{{end}}`'))
    const groups = p.transformations.filter(x => x.group === 'groupBy').map(x => x.options.fields)
    assert.equal(groups.length, 2)
    assert.equal(groups[0][key].operation, 'groupby')
    assert.deepEqual(groups[0].failed.aggregations, ['last'])
    assert.equal(groups[1][`${by} (last)`].operation, 'groupby')
    assert.deepEqual(groups[1][key].aggregations, ['count'])
    assert.deepEqual(groups[1]['failed (last)'].aggregations, ['sum'])
    assert.deepEqual(groups[1]['tokens (last)'].aggregations, ['median'])
    assert.deepEqual(groups[1]['duration_ms (last)'].aggregations, ['median'])
    assert.deepEqual(columns(p).slice(1), [first, 'Failed', 'Median time', 'Median tokens'])
  }
})

test("what the person was asked is the session's blocked_on_user spans longer than a second", () => {
  // `waiting` is an agent's state in skyggn; this panel is a permission prompt, and how long it was held
  assert.ok(!panelsOf(byUid('skyggn-session')).some(x => /wait/i.test(x.title)))
  const p = panel('skyggn-session', 'Asked you')
  const t = p.queries[0]
  assert.equal(t.spec.queryType, 'traceql')
  assert.equal(t.spec.tableType, 'spans')
  assert.ok(t.spec.query.includes('name = "claude_code.tool.blocked_on_user" && duration > 1s'), t.spec.query)
  assert.deepEqual(columns(p), ['Time', 'Held'])
  assert.ok(p.fieldConfig.overrides.some(o => o.matcher.options === 'Held' && o.properties.some(x => x.id === 'unit' && x.value === 'ns')))
  assert.ok(!JSON.stringify(p).includes('Waited'))
})

test('no table shows more columns than a wide window holds', () => {
  for (const { d } of all()) {
    for (const p of panelsOf(d).filter(x => x.kind === 'table' && x.transformations.some(t => t.group === 'organize'))) {
      const cols = columns(p).length
      // about 100 pixels a column at 1600 pixels across 24 grid units
      assert.ok(cols <= Math.floor((p.place.width / 24) * 1600 / 100), `${d.name} ${p.title}: ${cols} columns in ${p.place.width} units`)
    }
  }
})

test("the session's agents show what each found, last, in the room the others leave, whole on inspect", () => {
  const p = panel('skyggn-session', 'Agents')
  // the newest record's report, blank where it has none
  assert.deepEqual(p.transformations.find(x => x.group === 'groupBy').options.fields.found, { operation: 'aggregate', aggregations: ['last'] })
  const cols = columns(p)
  assert.equal(cols.at(-1), 'Found')
  const props = name => p.fieldConfig.overrides.filter(o => o.matcher.id === 'byName' && o.matcher.options === name).flatMap(o => o.properties)
  const found = props('Found')
  assert.ok(found.some(x => x.id === 'custom.inspect' && x.value === true), 'the whole text from the cell')
  assert.ok(!found.some(x => x.id === 'custom.width'), 'it takes what is left')
  assert.ok(!found.some(x => x.id === 'custom.cellOptions' && x.value.wrapText), 'one line')
  // every other column has its width, and with Found's least they fit 1600 pixels, less the panel's edges
  const width = name => props(name).find(x => x.id === 'custom.width')?.value
  for (const c of cols.slice(0, -1)) assert.ok(width(c) > 0, `${c} has a width`)
  const least = found.find(x => x.id === 'custom.minWidth').value
  assert.ok(least >= 200)
  assert.ok(cols.slice(0, -1).reduce((n, c) => n + width(c), 0) + least <= 1550, 'no sideways scroll at 1600 pixels')
})

test("the overview's agents table leaves the report out: its Why has the room", () => {
  const p = panel('skyggn-overview', 'Agents')
  assert.ok(!columns(p).includes('Found'))
  assert.ok(!JSON.stringify(p).includes('found'))
})

test("the headline counts every request as All tokens; Tokens is what an agent or a workflow used", () => {
  for (const { d } of all()) {
    const stat = panelsOf(d).find(p => p.id === 5)
    assert.equal(stat.kind, 'stat')
    assert.equal(stat.title, 'All tokens', d.name)
    assert.match(chosen(stat.queries[0].spec.expr), /^sum\(increase\(claude_code_token_usage_tokens_total\{/, d.name)
    assert.ok(!panelsOf(d).some(p => p.kind === 'stat' && p.title === 'Tokens'), d.name)
  }
  // the tables of agents and workflows keep Tokens: skyggn's count, as the pane counts
  for (const uid of ['skyggn-overview', 'skyggn-session']) assert.ok(columns(panel(uid, 'Agents')).includes('Tokens'), uid)
})

test("the overview's sessions with none in range say No sessions alone, with no Cost or Tokens header", () => {
  const p = panel('skyggn-overview', 'Sessions')
  // Prometheus asked for a table answers an empty one with its Value column, which the merge
  // carries to a header; as series it answers no field at all. Tokens come from the token counter,
  // Cost from the api_request records (Loki, instant, as series too)
  const tokens = p.queries.find(x => x.refId === 'E')
  assert.deepEqual([tokens.group, tokens.datasource], ['prometheus', { name: SOURCES.prometheus }])
  assert.equal(tokens.spec.format, 'time_series')
  assert.equal(tokens.spec.instant, true)
  const cost = p.queries.find(x => x.refId === 'F')
  assert.deepEqual([cost.group, cost.datasource], ['loki', { name: SOURCES.loki }])
  assert.equal(cost.spec.queryType, 'instant')
  for (const ref of ['E', 'F']) {
    // each series becomes rows by its session_id, its value named as the table's other columns are
    assert.deepEqual(ofRef(p, ref), ['labelsToFields', 'calculateField', 'organize'], ref)
    const [labels, calc, org] = p.transformations.filter(x => x.filter?.options === ref)
    assert.deepEqual(labels.options, { mode: 'columns' }, ref)
    assert.deepEqual(calc.options, { mode: 'binary', binary: { left: 'Value', operator: '*', right: '1' }, alias: `Value #${ref}`, replaceFields: false }, ref)
    assert.deepEqual(org.options.excludeByName, { Value: true }, ref)
    assert.ok(p.transformations.indexOf(org) < p.transformations.findIndex(x => x.group === 'merge'), `${ref} before the merge`)
  }
  assert.ok(!p.queries.some(t => t.spec.format === 'table'))
  const names = columns(p)
  assert.ok(names.includes('Cost') && names.includes('Tokens'))
})

// A session's start as its records say it: any record's session_started_at, else the started_at
// of its own record sent before every record carried the start, else the first record seen.
const startsFrom = (by, scope) => [
  `${by}(min_over_time({service_name="skyggn"}${scope} | session_id!~"$sample" | session_started_at!="" | unwrap session_started_at | __error__="" [$__range]))`,
  `${by}(min_over_time({service_name="skyggn", event_name="session"}${scope} | session_id!~"$sample" | unwrap started_at | __error__="" [$__range]))`,
  `(${by}(min_over_time({service_name=~"claude-code.*|skyggn"}${scope} | session_id!~"$sample" | unwrap observed_timestamp | __error__="" [$__range])) / 1000000)`,
].join(' or ')

test("a session's project and start come from any of its records, so a session at work longer than the range keeps them", () => {
  const sessions = panel('skyggn-overview', 'Sessions')
  const ref = r => bare(sessions.queries.find(t => t.refId === r).spec.expr)
  // Started: the start the records carry; a session known only from the engine's export starts at its first record
  assert.equal(ref('A'), startsFrom('min by (session_id) ', ''))
  // the link opens the session dashboard from that start, a minute before it
  assert.equal(ref('H'), `(${startsFrom('min by (session_id) ', '')}) - 60000`)
  // Project: the newest of skyggn's records of the session that names one, so a session renamed reads its new name
  assert.equal(ref('B'), 'topk by (session_id) (1, max by (session_id, project) (max_over_time({service_name="skyggn"} | session_id!~"$sample" | project!="" | unwrap observed_timestamp | __error__="" [$__range])))')
  for (const r of ['A', 'B', 'H']) assert.doesNotMatch(ref(r), /event_name="session"\}[^[]*\[\$__range\]\)\)$/, `${r} does not rest on the session's own record alone`)
  // the session dashboard's figures say the same
  const d = byUid('skyggn-session')
  assert.equal(chosen(bare(panelsOf(d).find(p => p.title === 'Started' && p.kind === 'stat').queries[0].spec.expr)), startsFrom('min', ' | session_id="$session"'))
  const project = chosen(bare(panelsOf(d).find(p => p.title === 'Project' && p.kind === 'stat').queries[0].spec.expr))
  assert.equal(project, 'label_replace(topk(1, max by (project) (max_over_time({service_name="skyggn"} | session_id="$session" | session_id!~"$sample" | unwrap observed_timestamp | __error__="" [$__range]))), "project", "No project", "project", "")')
  // nothing else of either dashboard reads a session's project or start from its own record alone
  for (const { d: board } of all()) {
    for (const { p, t } of targets(board)) {
      const q = queryOf(t)
      if (/event_name="session"/.test(q)) assert.ok(q.includes('| unwrap started_at') && q.includes(' or '), `${board.name} ${p.title} ${t.refId}: ${q}`)
    }
  }
})

// What each table opens sorted by, the arrow on that column: set in the table's own options, so
// a click on a header still sorts it another way.
const SORTS = {
  'skyggn-overview': {
    Sessions: { displayName: 'Last', desc: true },
    Workflows: { displayName: 'Median tokens', desc: true },
    'Agent types': { displayName: 'Agents', desc: true },
    Agents: { displayName: 'Started', desc: true },
    'Workflow runs': { displayName: 'Tokens', desc: true },
    'Background tasks': { displayName: 'Started', desc: true },
    Tools: { displayName: 'Calls', desc: true },
    Failures: { displayName: 'Time', desc: true },
    // the machine that sent last first
    'Groups sent': { displayName: 'Last sent', desc: true },
  },
  'skyggn-session': {
    Agents: { displayName: 'Started', desc: true },
    'Workflow runs': { displayName: 'Tokens', desc: true },
    'Background tasks': { displayName: 'Started', desc: true },
    Requests: { displayName: 'Time', desc: true },
    'Tool results': { displayName: 'Time', desc: true },
    Failures: { displayName: 'Time', desc: true },
    'Asked you': { displayName: 'Time', desc: true },
  },
  'skyggn-usage': {
    Workflows: { displayName: 'Tokens', desc: true },
    // the units of work by what they cost; the big writes by how much they wrote
    'Model and effort': { displayName: 'Cost', desc: true },
    'Big cache writes': { displayName: 'Written', desc: true },
    'Workflow runs': { displayName: 'Cost', desc: true },
    Agents: { displayName: 'Cost', desc: true },
  },
}

test('every table opens sorted by its own default, on a column it shows', () => {
  for (const { d } of all()) {
    const tables = panelsOf(d).filter(p => p.kind === 'table')
    assert.deepEqual(tables.map(p => p.title).sort(), Object.keys(SORTS[d.name]).sort(), `${d.name}: every table has a default, and no default is left without its table`)
    for (const p of tables) {
      assert.deepEqual(p.options.sortBy, [SORTS[d.name][p.title]], `${d.name} ${p.title}`)
      assert.ok(columns(p).includes(p.options.sortBy[0].displayName), `${d.name} ${p.title}: ${p.options.sortBy[0].displayName} is one of ${columns(p).join(', ')}`)
    }
  }
})

// Every panel of the session dashboard that would say the store holds nothing of the session, and
// how it says instead that no session is chosen: by the PROBE's row, which answers only then.
const NONE_CHOSEN_BY = {
  Project: 'label', Started: 'value', Agents: 'value', 'Failed agents': 'value', [COST]: 'value', 'All tokens': 'value',
  'Cost by agent': 'bar', 'Agents table': 'Z', 'Workflow runs': 'Z', 'Background tasks': 'Z', Requests: 'probe', 'Tool results': 'probe',
}
const sessionPanel = name => panelsOf(byUid('skyggn-session')).find(p => (name === 'Agents table' ? p.title === 'Agents' && p.kind === 'table' : p.title === name))
const probeWords = (p, refId) => p.fieldConfig.overrides.find(o => o.matcher.id === 'byFrameRefID' && o.matcher.options === refId)?.properties.find(x => x.id === 'mappings')?.value[0].options['-1']?.text

// What the PROBE answers, as Prometheus and Loki read it: label_replace(v, dst, replacement, src, regex)
// sets dst to the replacement when the whole of src matches the regex (anchored), else leaves v as it is.
function probeAnswers(probe, session) {
  const m = probe.split('$session').join(session).match(/^-1 \* \(label_replace\(label_replace\(vector\(1\), "c", "([^"]*)", "", ""\), "c", "([^"]*)", "c", "([^"]*)"\) and on\(c\) label_replace\(vector\(1\), "c", "([^"]*)", "", ""\)\)$/)
  if (!m) return undefined
  const c = new RegExp(`^(?:${m[3]})$`).test(m[1]) ? m[2] : m[1]
  return c === m[4]
}

test('the PROBE answers only with no session chosen: none, or All or .* from a URL', () => {
  // filled as Grafana fills it: the session's id as it is, or nothing
  for (const none of ['', 'All', '.*']) assert.equal(probeAnswers(PROBE, none), true, none)
  for (const id of ['0c0c0c0c-1111-4222-8333-0000000000c3', 'sample-1f2e3d4c', 'a(b', 'All.*', 'all', ' All', 'xAll', '..']) assert.equal(probeAnswers(PROBE, id), false, id)
  assert.equal(PROBE.split('$session').length, 2, 'the session once, as a replacement, never as a regex')
  // planted, each alone: the inner replace left out (All would read as a session); its regex
  // unanchored-looking or wider (any session would read as none)
  const outer = '-1 * (label_replace(label_replace(vector(1), "c", "x$session", "", ""), "c", "x", "c", "x") and on(c) label_replace(vector(1), "c", "x", "", ""))'
  assert.equal(probeAnswers(outer, 'All'), false)
  assert.equal(probeAnswers(PROBE.replace('x(All|[.][*])', 'x.*'), '0c0c0c0c-1111-4222-8333-0000000000c3'), true)
  assert.equal(probeAnswers(PROBE.replace('x(All|[.][*])', 'x(All|.*)'), 'abc'), true)
  // a text of another shape is not read as a probe at all
  assert.equal(probeAnswers('-1 * (label_replace(vector(1), "c", "x$session", "", "") and on(c) label_replace(vector(1), "c", "x", "", ""))', ''), undefined)
})

test('with no session chosen the session dashboard says so, and says where to go; with one chosen its words for empty are the panel\'s own', () => {
  const d = byUid('skyggn-session')
  // every panel whose words for empty are the store's, or whose Z says skyggn sent nothing, is here
  const saysStore = p => [NO_SKYGGN, 'No engine export'].includes(p.fieldConfig.defaults.noValue) || probeWords(p, 'Z') !== undefined
  const named = Object.keys(NONE_CHOSEN_BY).map(sessionPanel)
  assert.deepEqual(panelsOf(d).filter(saysStore).map(p => p.id).sort((a, b) => a - b), named.map(p => p.id).sort((a, b) => a - b))
  for (const [name, how] of Object.entries(NONE_CHOSEN_BY)) {
    const p = sessionPanel(name)
    const q = t => t.spec.expr ?? ''
    // the PROBE appears once in the panel, in one target
    assert.equal(p.queries.filter(t => q(t).includes(PROBE)).length, 1, name)
    assert.equal(p.queries.map(q).join('\n').split(PROBE).length, 2, name)
    if (how === 'label') {
      assert.ok(q(p.queries[0]).endsWith(` or on() label_replace(${PROBE}, "project", "${NONE_CHOSEN}", "", "")`), name)
    } else if (how === 'value') {
      // or on(): the PROBE's row joins only an empty answer, so a session's own figure is never beside it
      assert.equal(q(p.queries[0]), `(${chosen(q(p.queries[0]))}) or on() ${PROBE}`, name)
      assert.deepEqual(p.fieldConfig.defaults.mappings, [{ type: 'value', options: { '-1': { text: NONE_CHOSEN, index: 0 } } }], name)
    } else if (how === 'bar') {
      assert.ok(q(p.queries[0]).endsWith(` or on() label_replace(${PROBE}, "agent_name", " ", "", "")`), name)
      assert.ok(p.fieldConfig.defaults.mappings.some(m => m.options['-1']?.text === NONE_CHOSEN), name)
    } else if (how === 'Z') {
      const z = p.queries.find(t => t.refId === 'Z')
      assert.equal(z.spec.expr, `${PROBE} or on() ${chosen(z.spec.expr)}`, name)
      // the Agents table, full width under the timeline, says where to go: the menu, or the
      // overview's Sessions table, reached by the Overview link in the header
      assert.equal(probeWords(p, 'Z'), name === 'Agents table' ? WHERE_TO_GO : NONE_CHOSEN, name)
      assert.equal(nothingSent(p), NO_SKYGGN, name)
    } else {
      const z = p.queries.find(t => t.refId === 'Z')
      assert.deepEqual(z, { refId: 'Z', hidden: false, group: 'loki', datasource: { name: SOURCES.loki }, labels: { [EXPORT_LABEL]: LABELS.logs }, spec: { expr: PROBE, queryType: 'instant' } }, name)
      assert.equal(probeWords(p, 'Z'), NONE_CHOSEN, name)
      // nothing meant for the engine's rows reaches Z's frame, and the two come out as one frame
      for (const x of p.transformations.slice(0, -2)) assert.ok(['A', 'B', '/^(?!Z$)/'].includes(x.filter?.options), `${name} ${x.group}`)
      assert.deepEqual(p.transformations.slice(-2), [
        { group: 'organize', options: { includeByName: { 'Value #Z': true }, renameByName: { 'Value #Z': ' ' } }, filter: { id: 'byRefId', options: 'Z' } },
        { group: 'merge', options: {} },
      ], name)
    }
    // with a session chosen the words for empty are the panel's own: No skyggn records or No engine export
    if (how !== 'Z') assert.ok([NO_SKYGGN, 'No engine export'].includes(p.fieldConfig.defaults.noValue), name)
  }
  assert.ok(WHERE_TO_GO.includes('Session menu') && WHERE_TO_GO.includes("Overview's Sessions table"))
  assert.ok(headerOf(d).some(l => l.title === 'Overview' && l.url.startsWith('/d/skyggn-overview?')), 'the Overview the words name is the header link')
  // no other target of either dashboard holds it
  const overview = byUid('skyggn-overview')
  assert.ok(!JSON.stringify(overview).includes('label_replace(vector(1)'))
  assert.ok(!JSON.stringify(overview).includes(NONE_CHOSEN))
})

test("the Session and Machine menus' (i) say in one line what each lists and where the others are", () => {
  for (const { d } of all()) {
    const said = Object.fromEntries(vars(d).filter(x => x.spec.description).map(x => [x.name, x.spec.description]))
    assert.deepEqual(said, {
      machine: "Each forwarding machine's label, from the token counter's instance label; a machine that forwards with no label is not listed and All takes it in. Needs: usage.",
      session: "Sessions with skyggn's once-a-minute point (skyggn_session_info) in this range, the one at work most recently first; open others from the Overview's Sessions table. Needs: sessions.",
      ...(d.name === 'skyggn-session' ? { run: "A workflow run's id (or its first eight) to draw alone on Agents over time; empty draws every agent." } : {}),
    }, d.name)
    for (const words of Object.values(said)) assert.doesNotMatch(words, /\n/)
  }
})

// The session menu keeps Prometheus's order (newest point first, sort disabled), and where no pick was sent
// it reads the id's first eight: the picker tests above hold its regex's boundaries on the answer's
// two labels.

// The overview's two charts of skyggn's records: every session's agents, whether or not its engine
// exports. A session with no project yet goes by its id's first eight characters.
const BY_PROJECT = '| label_format project=`{{if .project}}{{.project}}{{else}}{{substr 0 8 .session_id}}{{end}}`'
const AGENT_RECORDS = `{service_name="skyggn", event_name="agent"} | session_id!~"$sample" ${BY_PROJECT}`
const TOTALS = `${AGENT_RECORDS} | unwrap tokens | __error__=""`
const PER_AGENT = 'by (project, session_id, agent_id)'

test("the overview's stats, then the two charts of skyggn's records, then the engine's two, then the machine's row, then the tables, then Groups sent", () => {
  const d = byUid('skyggn-overview')
  const at = title => panelsOf(d).find(p => p.title === title && p.kind === 'timeseries')
  const stats = panelsOf(d).filter(p => p.kind === 'stat' && p.title !== MARK_PANEL)
  assert.ok(stats.every(p => p.place.y === 0 && p.place.height === 4))
  const work = at('Agents at work')
  const used = at('Agent tokens')
  assert.deepEqual([work.id, used.id], [17, 18])
  assert.deepEqual([work.place, used.place], [{ x: 0, y: 4, width: 12, height: 8 }, { x: 12, y: 4, width: 12, height: 8 }])
  for (const title of ['Tokens by type', 'Cost by model']) assert.equal(at(title).place.y, 12, title)
  for (const title of Object.keys(MACHINE)) assert.equal(at(title).place.y, 20, title)
  assert.ok(panelsOf(d).filter(p => p.kind === 'table').every(p => p.place.y >= 28))
  assert.deepEqual(panelsOf(d).filter(p => p.kind === 'timeseries').map(p => p.title), ['Agents at work', 'Agent tokens', 'Tokens by type', 'Cost by model', ...Object.keys(MACHINE)])
  // Groups sent last, a table the whole width under every other panel, so no panel above it moves
  const mark = panelsOf(d).find(p => p.title === MARK_PANEL)
  const bottom = Math.max(...panelsOf(d).filter(p => p.id !== mark.id).map(p => p.place.y + p.place.height))
  assert.deepEqual([panelsOf(d).at(-1).title, mark.kind, mark.place], [MARK_PANEL, 'table', { x: 0, y: bottom, width: 24, height: 6 }])
  // every panel has an id of its own
  assert.equal(new Set(panelsOf(d).map(p => p.id)).size, panelsOf(d).length)
})

test("the two charts of skyggn's records read every session's agents, one series a project, a minute a bar up to a day", () => {
  for (const title of ['Agents at work', 'Agent tokens']) {
    const p = panelsOf(byUid('skyggn-overview')).find(x => x.title === title)
    assert.deepEqual(asks(p), [`loki ${SOURCES.loki}`], title)
    assert.equal(p.queries.length, 1, title)
    const [t] = p.queries
    assert.equal(t.spec.queryType, 'range', title)
    assert.equal(t.spec.legendFormat, '{{project}}', title)
    // a minimum interval, so a short range does not ask Loki for a window shorter than the records' 30 s
    assert.equal(p.queryOptions.interval, '1m', title)
    assert.ok(p.queryOptions.maxDataPoints >= 24 * 60, title)
    assert.equal(p.fieldConfig.defaults.noValue, NO_SKYGGN, title)
    assert.equal(p.fieldConfig.defaults.custom.drawStyle, 'bars', title)
    assert.equal(p.fieldConfig.defaults.custom.stacking.mode, 'normal', title)
    // the engine's export is in neither
    assert.ok(!/claude-code|claude_code/.test(t.spec.expr), title)
    assert.ok(bare(t.spec.expr).split(BY_PROJECT).length - 1 === selectors(t.spec.expr).length, `${title}: every selector names its project, or the id's first eight`)
  }
})

// The agent states that are over, as the mod sends them: an ended card says how (types' AgentState
// less running); a running one goes as running, quiet, waiting or stopping.
const OVER = 'done|failed|stopped'

test('Agents at work counts the agents not yet over in each interval, by project', () => {
  const p = panelsOf(byUid('skyggn-overview')).find(x => x.title === 'Agents at work')
  // An agent is at work from its first record to its end, which is always its last. One sends
  // nothing while its figures stand (a long tool call, quiet, held), so a running record in the
  // interval alone dropped it out and back: one with any record in the last half hour counts,
  // unless it has an end from before the interval. It counts in the interval it ends in, and an
  // agent whose one record is its end counts there too.
  const seen = `sum ${PER_AGENT} (count_over_time(${AGENT_RECORDS} [30m]))`
  const ended = `sum ${PER_AGENT} (count_over_time(${AGENT_RECORDS} | state=~"${OVER}" [30m] offset $__interval))`
  assert.equal(bare(p.queries[0].spec.expr), `count by (project) (${seen} unless ${ended})`)
  assert.equal(p.fieldConfig.defaults.decimals, 0)
  const states = /export type AgentState = ([^\n]+)/.exec(readFileSync(new URL('../../mod/types/index.d.ts', import.meta.url), 'utf8'))[1].match(/'(\w+)'/g).map(x => x.slice(1, -1))
  assert.deepEqual(states.filter(x => x !== 'running').sort(), OVER.split('|').sort())
  assert.match(readFileSync(new URL('../../mod/hooks/export.ts', import.meta.url), 'utf8'), /if \(c\.status !== 'running'\) return c\.status\n/)
})

test("Agent tokens adds each agent's growth from its last total before the interval, or from nothing", () => {
  const p = panelsOf(byUid('skyggn-overview')).find(x => x.title === 'Agent tokens')
  // an agent's tokens is a running total, sent on a change and about every 30 s: the growth in an
  // interval is its last total in it less its last before it, looked for over a day, so a quiet or
  // held agent is still found; an agent with none before started from nothing, and its last total
  // is its growth, also when its one record is its end
  const now = `last_over_time(${TOTALS} [$__interval]) ${PER_AGENT}`
  const before = `last_over_time(${TOTALS} [24h] offset $__interval) ${PER_AGENT}`
  assert.equal(bare(p.queries[0].spec.expr), `sum by (project) ((${now} - ${before}) or ${now})`)
  assert.equal(p.fieldConfig.defaults.unit, 'short')
})

test("the Sessions table says No engine export in Cost and Tokens for a session without it, not a blank", () => {
  const p = panel('skyggn-overview', 'Sessions')
  // a session known by its point and with no engine counter answers NaN, so its row and the
  // columns are there even when no session in range exports
  const noExport = ' or (NaN * group by (session_id) (max_over_time(skyggn_session_info{session_id!~"$sample"}[$__range])))'
  assert.ok(bare(p.queries.find(t => t.refId === 'E').spec.expr).endsWith(`(claude_code_token_usage_tokens_total{session_id!~"$sample"}[$__range] anchored))${noExport}`))
  // Cost from the api_request records; a session skyggn sent records of and with no request answers
  // NaN (0 * a count / 0), so it reads No engine export, not 0 (what Grafana Cloud's Loki answers for it is not checked)
  const records = '{service_name=~"claude-code.*", service_instance_id=~"$machine"} | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"'
  const skyggn = '{service_name="skyggn", service_instance_id=~"$machine"} | session_id=~"$session" | session_id!~"$sample"'
  assert.equal(p.queries.find(t => t.refId === 'F').spec.expr, `sum by (session_id) (sum_over_time(${records} | keep session_id, cost_usd | unwrap cost_usd | __error__="" [$__range])) or on(session_id) (0 * sum by (session_id) (count_over_time(${skyggn} [$__range])) / 0)`)
  const o = p.fieldConfig.overrides
  const words = o.findLast(x => x.matcher.id === 'byRegexp' && new RegExp(x.matcher.options).test('Cost'))
  assert.equal(words, o.findLast(x => x.matcher.id === 'byRegexp' && new RegExp(x.matcher.options).test('Tokens')), 'one rule for both')
  assert.ok(o.indexOf(words) > o.findIndex(x => x.matcher.options === '.*'), "after the blank every other cell takes")
  assert.equal(words.properties.find(x => x.id === 'noValue').value, 'No engine export')
  assert.deepEqual(words.properties.find(x => x.id === 'mappings').value, [{ type: 'special', options: { match: 'nan', result: { text: 'No engine export', index: 0 } } }])
  // the same words the session dashboard uses
  assert.equal(panelsOf(byUid('skyggn-session')).find(x => x.title === COST && x.kind === 'stat').fieldConfig.defaults.noValue, 'No engine export')
})

// The description rule: every panel of the four dashboards says in one line what it reads, in
// the contract's words. The engine's figures
// are named by what they read (the token counter, api_request records), as the rule's words hold.
const READS = ['api_request record', 'tool_result record', 'api_error record', "skyggn's agent record", "skyggn's workflow record", "skyggn's task record",
  "skyggn's session record", "skyggn's record", 'the token counter', 'skyggn_session_info', "skyggn's once-a-minute point", "the engine's spans", "the machine's own figures",
  'the mark skyggn_share']
const ID_LINE = 'shows the id where the name was not sent'
const TYPE_LINE = 'says type not sent where the type was not sent'
const NO_PROJECT = 'No project where none was sent'
// A project read with the session's first eight in its place (the overview's two charts of skyggn's
// records): the id it shows is the session's, so the words say whose.
const PROJECT_LINE = "a session with no project shows as its id's first eight"
// Words that tell how a panel was, not what it is: none of them is in a text that says what is.
const HISTORY = /\bused to\b|\bno longer\b|\bformerly\b|\bpreviously\b|\bbefore this\b|\bany ?more\b|\bnow reads?\b|\buntil now\b|\bin place of\b|\breplac(?:ed|es|ing)\b|\bearlier\b|\bsince (?:v(?:ersion)? ?)?\d+\.\d+/i
// A lines query with a cap reads the newest that many: the words say so.
const capWords = n => new RegExp(`\\bnewest (?:${n}|${n.toLocaleString('en-US')}) (?:[\\w'-]+ ){0,2}(?:records|lines)\\b`)
const isMoney = p => p.fieldConfig?.defaults?.unit === 'currencyUSD' || (p.fieldConfig?.overrides ?? []).some(o => o.properties.some(x => x.id === 'unit' && x.value === 'currencyUSD'))
// Whether a query reads an event: `event_name="x"`, or a regex of alternatives naming it.
const readsEvent = (q, ev) => [...q.matchAll(/event_name\s*(=~|=)\s*"([^"]*)"/g)].some(m => (m[1] === '=' ? m[2] === ev : m[2].split('|').includes(ev)))
const readsSkyggn = q => selectors(q).some(sel => matchers(sel).some(m => m.label === 'service_name' && (m.op === '=' ? m.value === 'skyggn' : m.value.split('|').includes('skyggn'))))
const readsEngine = q => selectors(q).some(sel => matchers(sel).some(m => m.label === 'service_name' && m.value.includes('claude-code')))
// What a description may name of what it reads, and the target that must then read it (`qs` the
// panel's queries, `p` the panel).
const READ_BY = [
  [/\bapi_request records?\b/i, qs => qs.some(q => readsEvent(q, 'api_request'))],
  [/\btool_result records?\b/i, qs => qs.some(q => readsEvent(q, 'tool_result'))],
  [/\bapi_error records?\b/i, qs => qs.some(q => readsEvent(q, 'api_error'))],
  ...['agent', 'workflow', 'task', 'session'].map(ev => [new RegExp(`\\bskyggn's ${ev} records?\\b`, 'i'), qs => qs.some(q => readsSkyggn(q) && readsEvent(q, ev))]),
  [/\bskyggn's records?\b/i, qs => qs.some(readsSkyggn)],
  [/\bClaude Code's records?\b/i, qs => qs.some(readsEngine)],
  [/\bthe token counter\b/i, qs => qs.some(q => /\bclaude_code_token_usage_tokens_total\b/.test(q))],
  [/\bskyggn_session_info\b|\bskyggn's once-a-minute point\b/i, qs => qs.some(q => /\bskyggn_session_info\b/.test(q))],
  [/\bthe engine's spans\b/i, (qs, p) => p.queries.some(t => storeOf(t) === 'tempo')],
  [/\bthe machine's own figures\b/i, qs => qs.some(q => /\bjob="machine"/.test(q))],
  [/\bskyggn_share\b/i, qs => qs.some(q => /\bskyggn_share\b/.test(q))],
]
// The units a panel draws in, and its threshold steps, from its defaults and its overrides.
const unitsOf = p => [p.fieldConfig?.defaults?.unit, ...(p.fieldConfig?.overrides ?? []).flatMap(o => o.properties.filter(x => x.id === 'unit').map(x => x.value))].filter(Boolean)
const stepsOf = p => [p.fieldConfig?.defaults?.thresholds, ...(p.fieldConfig?.overrides ?? []).flatMap(o => o.properties.filter(x => x.id === 'thresholds').map(x => x.value))].filter(t => t?.steps).map(t => t.steps)
const number = text => Number(text.replace(/,/g, ''))
// What a description names that its panel does not hold: a record or a metric no target reads, a
// share where the panel draws no percent, a percent or a line's place that is no threshold step,
// a color on the wrong side of one.
function readsWrong(p) {
  const said = p.description ?? ''
  const qs = p.queries.map(queryOf)
  const out = []
  for (const [words, reads] of READ_BY) {
    const m = said.match(words)
    if (m && !reads(qs, p)) out.push(`names ${m[0]}, which no target reads`)
  }
  for (const m of said.matchAll(/\bclaude_code_[a-zA-Z0-9_]+\b/g)) if (!qs.some(q => q.includes(m[0]))) out.push(`names ${m[0]}, which no target reads`)
  if (/\bshares?\b/i.test(said) && !unitsOf(p).includes('percentunit')) out.push(`a share, but its unit is ${unitsOf(p).join(', ') || 'none'}`)
  const steps = stepsOf(p)
  for (const m of said.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*%/g)) {
    if (!steps.some(st => st.some(x => x.value !== null && Math.abs(x.value - number(m[1]) / 100) < 1e-9))) out.push(`${m[1]}% is no threshold of the panel`)
  }
  for (const m of said.matchAll(/\b(red|orange|green|yellow|blue)\b[^.;]*?\b(under|below|from|over|above)\s+(\d[\d,]*(?:\.\d+)?)\s*%/gi)) {
    const at = number(m[3]) / 100
    const holds = steps.some(st => {
      const i = st.findIndex(x => x.value !== null && Math.abs(x.value - at) < 1e-9)
      const step = /under|below/i.test(m[2]) ? st[i - 1] : st[i]
      return i >= 0 && step?.color === m[1].toLowerCase()
    })
    if (!holds) out.push(`${m[0]}: not the panel's color there`)
  }
  const dashed = said.match(/\bdashed (?:lines? )?at ([^;.]*)/i)
  for (const n of dashed?.[1].match(/\d[\d,]*/g) ?? []) if (!steps.some(st => st.some(x => x.value === number(n)))) out.push(`dashed at ${n}: no threshold of the panel`)
  return out
}
// What is wrong with a panel's description, each in a few words. Its one line is at most 240
// characters before its Needs tail, which the Needs test holds.
function describedWrong(p) {
  const said = p.description
  if (typeof said !== 'string' || !bodyOf(said).trim()) return ['no description']
  const out = []
  if (said.includes('\n')) out.push('two lines')
  if (bodyOf(said).length > 240) out.push(`${bodyOf(said).length} characters`)
  if (HISTORY.test(said)) out.push(`tells history: ${said.match(HISTORY)[0]}`)
  if (p.kind === 'text') {
    if (!/^Words\b/.test(said)) out.push('a text panel not saying Words')
    if (HISTORY.test(p.options?.content ?? '')) out.push(`its words tell history: ${p.options.content.match(HISTORY)[0]}`)
    return out
  }
  if (!READS.some(w => said.toLowerCase().includes(w.toLowerCase()))) out.push('names no record it reads')
  if (isMoney(p) && !said.includes('estimate at API prices') && !said.includes('cost_usd')) out.push('money without estimate at API prices or cost_usd')
  if (p.title === COST && !(said.includes('estimate at API prices') && said.includes('cost_usd'))) out.push('the Cost stat without both estimate at API prices and cost_usd')
  const q = p.queries.map(queryOf).join('\n')
  const noProject = q.includes('"No project"')
  const bySession = q.includes('{{if .project}}{{.project}}{{else}}{{substr 0 8 .session_id}}{{end}}')
  if ((/\b(?:agent_name|workflow_name|task_name)\b/.test(q) || (/\bproject\b/.test(q) && !noProject && !bySession)) && !said.includes(ID_LINE)) out.push('a name without the id line')
  if (bySession && !said.includes(PROJECT_LINE)) out.push('a project without whose id it shows')
  for (const t of p.queries) if (t.spec.maxLines && !capWords(t.spec.maxLines).test(said)) out.push(`${t.refId} reads the newest ${t.spec.maxLines} without saying so`)
  if (noProject && !said.includes(NO_PROJECT)) out.push('No project without its line')
  if (/\bagent_type\b/.test(q) && !said.includes(TYPE_LINE)) out.push('a type without its line')
  out.push(...readsWrong(p))
  return out
}

test('every panel says in one line what it reads, in the contract\'s words', () => {
  let count = 0
  for (const { d } of four()) {
    for (const p of panelsOf(d)) {
      assert.deepEqual(describedWrong(p), [], `${d.name} ${p.title}`)
      count++
    }
    // the menus' (i) tell no history either
    for (const v of vars(d)) assert.doesNotMatch(v.spec.description ?? '', HISTORY, `${d.name} ${v.name}`)
  }
  assert.equal(count, 23 + 15 + 7 + 25)
  // the overview's two charts of skyggn's records say whose: the sessions picked (their targets
  // carry the session matcher, test above)
  const overview = byUid('skyggn-overview')
  for (const title of ['Agents at work', 'Agent tokens']) assert.match(panelsOf(overview).find(x => x.title === title).description, /from skyggn's agent records of the sessions picked; /, title)
  // planted, each alone: no description; two lines; a cost panel without the API prices words; Agents
  // without the id line; a type without its line; a text panel's words
  const cost = panelsOf(byUid('skyggn-usage')).find(x => x.id === 10)
  const agents = panel('skyggn-overview', 'Agents')
  const plant = (p, f) => { const c = structuredClone(p); f(c); return describedWrong(c) }
  assert.deepEqual(plant(agents, c => { delete c.description }), ['no description'])
  assert.deepEqual(plant(agents, c => { c.description = '  ' }), ['no description'])
  assert.deepEqual(plant(agents, c => { c.description = c.description.replace('; ', ';\n') }), ['two lines'])
  assert.deepEqual(plant(agents, c => { c.description = `${c.description} ${'x'.repeat(240)}` }).map(w => w.replace(/^\d+/, 'n')), ['n characters'])
  // the 240 are counted before the Needs tail: 241 before it fail, however long the tail; 240 before
  // a long tail pass; a text whose tail is cut short counts it whole
  const tail = ' Needs: usage, sessions, requests, agents, tools, prompts and machine.'
  for (const [body, end, n] of [['x'.repeat(240), tail, 0], ['x'.repeat(241), tail, 1], ['x'.repeat(241), ' Needs: usage.', 1], ['x'.repeat(230), ' Needs: usage, sessions and requests', 1]]) {
    assert.equal(plant(agents, c => { c.description = `${body}${end}` }).filter(w => /characters$/.test(w)).length, n, `${body.length} and ${end}`)
  }
  assert.deepEqual(plant(cost, c => { c.description = "Each api_request record's figure by who asked." }), ['money without estimate at API prices or cost_usd'])
  assert.deepEqual(plant(panelsOf(byUid('skyggn-usage')).find(x => x.id === 6), c => { c.description = "Each api_request record's cost_usd, summed." }), ['the Cost stat without both estimate at API prices and cost_usd'])
  assert.deepEqual(plant(agents, c => { c.description = c.description.replace(`${ID_LINE}, and `, '') }), ['a name without the id line'])
  assert.deepEqual(plant(agents, c => { c.description = c.description.replace(`, and ${TYPE_LINE}`, '') }), ['a type without its line'])
  assert.deepEqual(plant(panelsOf(byUid('skyggn-session')).find(x => x.id === 1), c => { c.description = "The session's project from skyggn's records." }), ['No project without its line'])
  const tools = panel('skyggn-overview', 'Tools')
  for (const other of ['the tool calls', 'tool_result', 'the tool_results']) assert.deepEqual(plant(tools, c => { c.description = c.description.replace('the tool_result records', other) }), ['names no record it reads'], other)
  assert.deepEqual(plant(tools, c => { c.description = c.description.replace('the tool_result records', 'The Tool_result Records') }), [])
  // history, spelled many ways
  for (const was of ['; it used to come from the cost counter', '; the cost counter is no longer read', '; formerly by type', '; it now reads the records',
    ', was the cost counter until now', '; in place of the cost counter', '; it replaced the counter it read', '; earlier it read the counter', '; since 0.12', '; since version 1.4']) {
    assert.match(plant(agents, c => { c.description = `${c.description.slice(0, 180)}${was}` }).join(' '), /tells history/, was)
  }
  // a project shown by the session's first eight says whose; a cap said, or not, spelled otherwise
  const atWork = panel('skyggn-overview', 'Agents at work')
  assert.deepEqual(plant(atWork, c => { c.description = c.description.replace(PROJECT_LINE, ID_LINE) }), ['a project without whose id it shows'])
  const requests = panel('skyggn-session', 'Requests')
  assert.deepEqual(plant(requests, c => { c.description = c.description.replace('the newest 1000 records', 'its records') }), ['A reads the newest 1000 without saying so'])
  assert.deepEqual(plant(requests, c => { c.description = c.description.replace('the newest 1000 records', 'the newest 500 records') }), ['A reads the newest 1000 without saying so'])
  assert.deepEqual(plant(requests, c => { c.description = c.description.replace('the newest 1000 records', 'the newest 10000 records') }), ['A reads the newest 1000 without saying so'])
  for (const fine of ['the newest 1,000 records', 'the newest 1000 api_request records', 'the newest 1000 lines']) {
    assert.deepEqual(plant(requests, c => { c.description = c.description.replace('the newest 1000 records', fine) }), [], fine)
  }
  const words = structuredClone(panelsOf(load(START))[0])
  const told = structuredClone(panelsOf(load(START))[4])
  told.options.content += '\n\nCost used to come from the cost counter.'
  assert.deepEqual(describedWrong(told), ['its words tell history: used to'])
  const replaced = structuredClone(panelsOf(load(START))[4])
  replaced.options.content += '\n\nThe records replaced the cost counter.'
  assert.deepEqual(describedWrong(replaced), ['its words tell history: replaced'])
  words.description = 'What the dashboards show.'
  assert.ok(describedWrong(words).includes('a text panel not saying Words'))
  // valid: the word all, a log's severity, every app, each on a panel that
  // reads what it names
  const usageP = id => panelsOf(byUid('skyggn-usage')).find(x => x.id === id)
  for (const [fine, p] of [['All tokens of the four kinds, from the token counter.', usageP(5)], ['From the token counter, since the range\'s start; label_replace keeps the id.', usageP(5)], ["skyggn's records carry a level; Grafana shows the engine's as unknown, all of them.", panelsOf(byUid('skyggn-overview')).find(x => x.id === 1)],
    ["The machine's own figures, every app together, at 30 s.", panel('skyggn-overview', 'Memory')], ["Share of the token counter's tokens; the shares of all tokens.", usageP(4)], ['From the token counter, in the hour before each point.', usageP(5)]]) {
    assert.deepEqual(plant(p, c => { c.description = fine }), [], fine)
  }
  // what a description names is what the panel holds: planted, each alone, the record or metric no
  // target reads, a share where the unit is not one, a percent or a line that is no threshold, a
  // color on the wrong side; each spelled another way too
  const sessionP = id => panelsOf(byUid('skyggn-session')).find(x => x.id === id)
  const said = (p, text) => plant(p, c => { c.description = text })
  assert.deepEqual(said(sessionP(13), "Each api_error record of the session, the newest 1000 records; a row opens its trace; shows the id where the name was not sent."), ['names api_error record, which no target reads'])
  assert.deepEqual(said(sessionP(13), "The session's API_ERROR Records, the newest 1000 records; a row opens its trace; shows the id where the name was not sent."), ['names API_ERROR Records, which no target reads'])
  assert.deepEqual(said(usageP(16), 'Cost (cost_usd) a million tokens of the four kinds, from the token counter: the blended price.'), ['names the token counter, which no target reads'])
  assert.deepEqual(said(usageP(16), 'Cost (cost_usd) a million tokens, from claude_code_token_usage_tokens_total and the api_request records.'), ['names claude_code_token_usage_tokens_total, which no target reads'])
  assert.deepEqual(said(usageP(5), "Tokens of the four kinds, from skyggn's agent records."), ["names skyggn's agent records, which no target reads"])
  assert.deepEqual(said(panel('skyggn-overview', 'Failures'), "The api_error records and skyggn's task records that say failed, from the newest 500 records; shows the id where the name was not sent."), ["names skyggn's task records, which no target reads"])
  assert.deepEqual(said(usageP(1), "Share of the token counter's tokens read from the cache. Red under 50%."), ['50% is no threshold of the panel', "Red under 50%: not the panel's color there"])
  assert.deepEqual(said(usageP(1), "Share of the token counter's tokens read from the cache. Green under 90%."), ["Green under 90%: not the panel's color there"])
  assert.deepEqual(said(usageP(1), "Share of the token counter's tokens read from the cache. Red from 90%."), ["Red from 90%: not the panel's color there"])
  assert.deepEqual(said(usageP(2), "Share of the token counter's tokens written to the cache. Orange from 5%, red from 20 %."), ['20% is no threshold of the panel', "red from 20 %: not the panel's color there"])
  assert.deepEqual(said(usageP(7), 'Tokens written to the cache as a share of all tokens, from the token counter, by its query_source.'), ['a share, but its unit is short'])
  assert.deepEqual(said(usageP(7), 'Each SHARE written to the cache, from the token counter.'), ['a share, but its unit is short'])
  assert.deepEqual(said(usageP(14), 'The whole prompt of each main-thread api_request record, a line a thread; dashed at 100,000 and 1,000,000 tokens.'), ['dashed at 100,000: no threshold of the panel'])
  // valid: the panels' own words, a color and a percent spelled otherwise, the cap's number (no percent)
  assert.deepEqual(said(usageP(1), "Share of the token counter's tokens read from the cache. red below 90 %."), [])
  assert.deepEqual(said(usageP(2), "Share of the token counter's tokens written to the cache. Orange from 5%, red from 10%."), [])
  assert.deepEqual(said(usageP(13), usageP(13).description.replace('Red: a cache read under 90%', 'Red: a cache read below 90%')), [])
  assert.deepEqual(said(usageP(14), usageP(14).description), [])
})

// The start-here dashboard: words alone, each text with its key words, and the three dashboards none.
const START_WORDS = {
  'The dashboards': ['skyggn overview', 'skyggn session', 'skyggn usage', 'Metrics', 'Logs', 'Traces', 'Machine', 'Session', 'Sample', 'Run', 'push', '`cloud push`', 'import'],
  'Reading a record': ['api_request', 'skyggn.agent', 'session_id', 'agent_id', 'cost_usd', 'unknown', "first eight"],
  'Do not deduplicate': ['Deduplication', 'None', 'Explore'],
  'What panels read': ['api_request', 'tool_result', 'api_error', 'the token counter', 'skyggn_session_info', 'system_', 'node_', 'hw_'],
  'What cost means': ['API prices', 'cost_usd', 'not what a plan bills', 'reset'],
  Machines: ['--label', 'All'],
  Changes: ['Changes', 'push', 'import'],
}
function startWrong(d) {
  const out = []
  if (d.name !== 'skyggn-start') out.push(`uid ${d.name}`)
  if (d.spec.variables?.length) out.push('a variable')
  if (d.spec.annotations?.length) out.push('an annotation')
  for (const p of panelsOf(d)) {
    if (p.kind !== 'text') out.push(`${p.title}: a ${p.kind} panel`)
    if (p.queries.length) out.push(`${p.title}: asks a store`)
    if (p.options?.mode !== 'markdown') out.push(`${p.title}: not markdown`)
    for (const w of START_WORDS[p.title] ?? ['(a text of no known title)']) if (!(p.options?.content ?? '').includes(w)) out.push(`${p.title}: no ${w}`)
  }
  const titles = panelsOf(d).map(p => p.title)
  for (const t of Object.keys(START_WORDS)) if (!titles.includes(t)) out.push(`no ${t}`)
  return out
}

// What a start-here text claims that the repo does not hold: a bold title that is no dashboard's, a
// bold word that is no menu's or overview panel's, a dashboard not named, where to begin not said,
// the doc it names for the push and the import not there or without that section, a cloud verb
// the command does not take, the deduplication not set at None, the label flag the command
// does not take, the Changes marks no annotation of the usage dashboard.
const REPO = new URL('../../', import.meta.url)
// The verbs of cloud, read off the command's help: each row under its line that begins `<verb> <context>` or
// `<verb> [<context>]`.
function cloudVerbs() {
  const rows = readFileSync(new URL('scripts/grafana.mjs', REPO), 'utf8').match(/^ {2}cloud [^\n]*\n((?: {18}[^\n]*\n)+)/m)?.[1] ?? ''
  return [...rows.matchAll(/^ {18}(\w+) \[?<context>/gm)].map(m => m[1])
}
function startClaimsWrong(d) {
  const out = []
  const text = title => panelsOf(d).find(p => p.title === title)?.options?.content ?? ''
  const titles = four().map(x => x.d.title)
  const menus = all().flatMap(x => vars(x.d).map(v => v.spec.label))
  const overviewPanels = panelsOf(byUid('skyggn-overview')).map(p => p.title)
  const dashboards = text('The dashboards')
  for (const [, bold] of dashboards.matchAll(/\*\*([^*]+)\*\*/g)) {
    if (/^skyggn /.test(bold)) { if (!titles.includes(bold)) out.push(`The dashboards: no dashboard titled ${bold}`) }
    else if (!menus.includes(bold) && !overviewPanels.includes(bold)) out.push(`The dashboards: no menu or panel ${bold}`)
  }
  for (const t of all().map(x => x.d.title)) if (!dashboards.includes(`**${t}**`)) out.push(`The dashboards: ${t} not named`)
  if (!dashboards.includes('Open **skyggn overview** first: a row of its **Sessions** table opens that session on **skyggn session**.')) out.push('The dashboards: where to begin not said')
  const [, doc, section] = dashboards.match(/is in (docs\/[\w-]+\.md) of skyggn's repository \("([^"]+)"\)/) ?? []
  if (!section || !existsSync(new URL(doc, REPO)) || !readFileSync(new URL(doc, REPO), 'utf8').split('\n').includes(`### ${section}`)) out.push('The dashboards: no section of the doc it names for the push, the import and the trace links')
  // every command of skyggn's it names in code is a verb of cloud the command takes, as its help says
  const verbs = cloudVerbs()
  for (const [, verb] of dashboards.matchAll(/`cloud (\S+)`/g)) if (!verbs.includes(verb)) out.push(`The dashboards: cloud ${verb} is no command of scripts/grafana.mjs`)
  if (!text('Do not deduplicate').includes('Leave **Deduplication** at **None**')) out.push('Do not deduplicate: not left at None')
  if (/\bat \*\*(?!None\*\*)/.test(text('Do not deduplicate'))) out.push('Do not deduplicate: set at another')
  // Grafana's other deduplication modes, named in any way
  for (const [mode] of text('Do not deduplicate').matchAll(/\b(?:exact|numbers|signature)\b/gi)) out.push(`Do not deduplicate: names the mode ${mode}`)
  const flag = text('Machines').match(/`start (--\w+) <name>`/)?.[1]
  if (!flag || !readFileSync(new URL('scripts/grafana.mjs', REPO), 'utf8').includes(`${flag} <name>`)) out.push('Machines: a flag the command does not take')
  const changes = text('Changes').match(/\*\*(\w+)\*\* marks/)?.[1]
  if (!annotationsOf(byUid('skyggn-usage')).some(a => a.name === changes && a.query?.spec?.tags?.includes('skyggn'))) out.push('Changes: no such marks on the usage dashboard')
  const record = text('Reading a record')
  if (!record.includes("Claude Code's records carry no level, so Grafana shows theirs as unknown; skyggn's carry one.") || !readFileSync(new URL('mod/hooks/export.ts', REPO), 'utf8').includes('severityText: rec.severity')) out.push('Reading a record: the level not as sent')
  return out
}

test('the start-here dashboard is words alone: the dashboards, reading a record, no deduplication, what panels read, cost, machines, changes', () => {
  const d = load(START)
  assert.deepEqual(startWrong(d), [])
  assert.deepEqual(startClaimsWrong(d), [])
  // planted, each alone, keeping the key words: a dashboard that does not exist; Deduplication set
  // to another with None still in the text; a picker that does not exist; where to begin left out;
  // a section that is not there, or a doc that does not hold it; a flag the command does not take; marks of another name
  const claim = (title, f) => { const c = structuredClone(d); const p = panelsOf(c).find(x => x.title === title); p.options.content = f(p.options.content); return startClaimsWrong(c) }
  assert.deepEqual(claim('The dashboards', t => t.replace('**skyggn usage**', '**skyggn costs**')), ['The dashboards: no dashboard titled skyggn costs', 'The dashboards: skyggn usage not named'])
  assert.deepEqual(claim('Do not deduplicate', t => t.replace('Leave **Deduplication** at **None**', 'Set **Deduplication** at **Exact** (not **None**)')), ['Do not deduplicate: not left at None', 'Do not deduplicate: set at another', 'Do not deduplicate: names the mode Exact'])
  // planted, each alone: another mode named beside None, spelled several ways
  for (const [more, mode] of [[' or set it to *Exact*', 'Exact'], [' (`signature` also works)', 'signature'], ['; NUMBERS hides fewer', 'NUMBERS']]) {
    assert.deepEqual(claim('Do not deduplicate', t => t.replace('Leave **Deduplication** at **None**', `Leave **Deduplication** at **None**${more}`)), [`Do not deduplicate: names the mode ${mode}`], more)
  }
  // valid: a line exactly equal, said in other words
  assert.deepEqual(claim('Do not deduplicate', t => t.replace('a line equal to the one before it', 'a line exactly like the one before it')), [])
  assert.deepEqual(claim('The dashboards', t => t.replace('**Sample**', '**Project**')), ['The dashboards: no menu or panel Project'])
  assert.deepEqual(claim('The dashboards', t => t.replace('Open **skyggn overview** first', 'Open any')), ['The dashboards: where to begin not said'])
  assert.deepEqual(claim('The dashboards', t => t.replace('("The dashboards in Grafana Cloud")', '("Importing")')), ['The dashboards: no section of the doc it names for the push, the import and the trace links'])
  assert.deepEqual(claim('The dashboards', t => t.replace('is in docs/grafana.md of', 'is in docs/guide.md of')), ['The dashboards: no section of the doc it names for the push, the import and the trace links'])
  assert.deepEqual(claim('The dashboards', t => t.replace('is in docs/grafana.md of', 'is in the README of')), ['The dashboards: no section of the doc it names for the push, the import and the trace links'])
  assert.deepEqual(claim('The dashboards', t => t.replace('is in docs/grafana.md of', 'is in docs/cloud.md of')), ['The dashboards: no section of the doc it names for the push, the import and the trace links'])
  assert.deepEqual(claim('Machines', t => t.replace('--label <name>', '--name <name>')), ['Machines: a flag the command does not take'])
  assert.deepEqual(cloudVerbs(), ['push', 'learn', 'files'])
  assert.deepEqual(claim('The dashboards', t => t.replace('`cloud push`', '`cloud send`')), ['The dashboards: cloud send is no command of scripts/grafana.mjs'])
  assert.deepEqual(claim('The dashboards', t => t.replace('`cloud push`', '`cloud files`')), [])
  assert.deepEqual(claim('Changes', t => t.replace('**Changes** marks', '**Notes** marks')), ['Changes: no such marks on the usage dashboard'])
  assert.deepEqual(claim('Reading a record', t => t.replace('shows theirs as unknown', 'shows theirs as info')), ['Reading a record: the level not as sent'])
  // valid: the pickers named in another order
  assert.deepEqual(claim('The dashboards', t => t.replace('**Metrics**, **Logs** and **Traces**', '**Traces**, **Logs** and **Metrics**')), [])
  assert.deepEqual(panelsOf(d).map(p => p.title), Object.keys(START_WORDS))
  // the three that ask the stores hold no text panel (test above), and none of them is the start
  for (const { d: other } of all()) assert.ok(startWrong(other).length > 0, other.name)
  // planted: a query on start; a panel of another kind; a word left out
  const target = structuredClone(d)
  elementOf(target, 1).data.spec.queries.push({ kind: 'PanelQuery', spec: { refId: 'A', hidden: false, query: { kind: 'DataQuery', group: 'prometheus', version: 'v0', datasource: { name: SOURCES.prometheus }, spec: { expr: 'q' } } } })
  assert.deepEqual(startWrong(target), ['The dashboards: asks a store'])
  const kind = structuredClone(d)
  elementBy(kind, 'Do not deduplicate').vizConfig.group = 'stat'
  assert.deepEqual(startWrong(kind), ['Do not deduplicate: a stat panel'])
  const dedup = structuredClone(d)
  panelsOf(dedup)[2].options.content = panelsOf(dedup)[2].options.content.replace('**None**', '**Off**')
  assert.deepEqual(startWrong(dedup), ['Do not deduplicate: no None'])
  const variable = structuredClone(d)
  variable.spec.variables.push({ kind: 'TextVariable', spec: { name: 'x', query: '' } })
  assert.deepEqual(startWrong(variable), ['a variable'])
  const annotation = structuredClone(d)
  annotation.spec.annotations.push({ kind: 'AnnotationQuery', spec: { name: 'x', query: { kind: 'DataQuery', group: 'grafana', version: 'v0', datasource: { name: '-- Grafana --' }, spec: {} } } })
  assert.deepEqual(startWrong(annotation), ['an annotation'])
})

// --- the usage dashboard ---

const usage = () => byUid('skyggn-usage')
const usagePanel = id => panelsOf(usage()).find(p => p.id === id)
// The engine's api_request events, every session's but the sample's.
const API = '{service_name=~"claude-code.*", event_name="api_request"} | session_id!~"$sample"'
// The same records as the usage dashboard asks them: the machine and the session picked.
const RECORDS = '{service_name=~"claude-code.*", service_instance_id=~"$machine"} | event_name="api_request" | session_id=~"$session" | session_id!~"$sample"'
// Who made a request, from its query_source: an agent:… value a subagent; sdk (the Desktop app's main
// conversation) or repl_main_thread… (a terminal's) the main conversation; any other value, one not
// seen yet among them, other, never main.
const MAIN = 'sdk|repl_main_thread.*'
const WHO = '| label_format who=`{{if hasPrefix "agent:" .query_source}}subagent{{else if or (eq .query_source "sdk") (hasPrefix "repl_main_thread" .query_source)}}main{{else}}other{{end}}`'
// What the template says, read the way Loki's text/template reads it, for the spec's own cases.
const whoOf = source => (source.startsWith('agent:') ? 'subagent' : source === 'sdk' || source.startsWith('repl_main_thread') ? 'main' : 'other')

test('the usage dashboard asks in the order a person does: what was spent and what is in it, its price, the cache, spend over time, on what, the big writes, the units of work, then the main context', () => {
  const rows = panelsOf(usage()).map(p => [p.place.y, p.id, p.title]).sort((a, b) => a[0] - b[0] || usagePanel(a[1]).place.x - usagePanel(b[1]).place.x)
  assert.deepEqual(rows.map(r => r[2]), [
    COST, 'All tokens', 'Cache reads', 'Cache writes', 'In the figures', 'Big writes',
    'Per M tokens', 'Per M output', 'Read per written',
    'Tokens by kind', 'Token share',
    'Cache writes by who', 'Writes by session', 'Written: 5 min, 1 h',
    'Spend so far', 'Spend an hour',
    'Cost by model', 'Cost by source', 'Avoidable spend',
    'Model and effort', 'Big cache writes',
    'Workflows', 'Workflow runs', 'Agents',
    'Main context',
  ])
  // each panel's id, in the order they stand
  assert.deepEqual(rows.map(r => r[1]), [6, 5, 1, 2, 15, 25, 16, 18, 19, 3, 4, 7, 8, 9, 10, 20, 11, 22, 23, 21, 24, 12, 26, 13, 14])
  // a row is one height across, with nothing beside it from another row
  const ys = [...new Set(panelsOf(usage()).map(p => p.place.y))].sort((a, b) => a - b)
  for (const y of ys) {
    const row = panelsOf(usage()).filter(p => p.place.y === y)
    assert.equal(new Set(row.map(p => p.place.height)).size, 1, `row at ${y}`)
    assert.equal(row.reduce((n, p) => n + p.place.width, 0), 24, `row at ${y} fills the width`)
  }
})

test("the usage dashboard shows Grafana's own annotations tagged skyggn, and holds no date or moment of its own", () => {
  const list = annotationsOf(usage())
  assert.equal(list.length, 1)
  const [a] = list
  assert.deepEqual([a.query.group, a.query.datasource], ['grafana', { name: '-- Grafana --' }])
  assert.equal(a.spec.enable, true)
  assert.deepEqual(a.query.spec, { type: 'tags', tags: ['skyggn'], matchAny: false, limit: 100 })
  // the moments are added in Grafana (by a person, or by a command), never written into the file
  const text = JSON.stringify(usage())
  assert.doesNotMatch(text, /20\d\d-\d\d-\d\d/)
  assert.doesNotMatch(text, /\b1[6-9]\d{8}(\d{3})?\b/)
  for (const d of [byUid('skyggn-overview'), byUid('skyggn-session')]) assert.deepEqual(annotationsOf(d), [], d.name)
})

test('tokens by kind come in the order asked, each by the name the headings give it; their share is of tokens, since the records carry no cost by kind', () => {
  // cache reads and cache writes, as the row of figures words them
  const kinds = [['cacheRead', 'cache reads'], ['cacheCreation', 'cache writes'], ['output', 'output'], ['input', 'input']]
  const over = usagePanel(3)
  assert.equal(over.kind, 'timeseries')
  assert.deepEqual(over.queries.map(t => [bare(t.spec.expr), t.spec.legendFormat]), kinds.map(([k, name]) =>
    [`sum(increase(claude_code_token_usage_tokens_total{type="${k}", session_id!~"$sample"}[$__interval] anchored))`, name]))
  assert.equal(over.fieldConfig.defaults.custom.stacking.mode, 'normal')
  assert.equal(over.queryOptions.interval, '1m')
  assert.ok(over.queryOptions.maxDataPoints >= 24 * 60)
  const share = usagePanel(4)
  assert.equal(share.kind, 'bargauge')
  const all = 'sum(increase(claude_code_token_usage_tokens_total{session_id!~"$sample"}[$__range] anchored))'
  assert.deepEqual(share.queries.map(t => [bare(t.spec.expr), t.spec.legendFormat, t.spec.instant]), kinds.map(([k, name]) =>
    [`sum(increase(claude_code_token_usage_tokens_total{type="${k}", session_id!~"$sample"}[$__range] anchored)) / (${all} > 0)`, name, true]))
  assert.equal(share.fieldConfig.defaults.unit, 'percentunit')
  assert.match(share.description, /one cost_usd a request, not one a kind, so no share of cost is drawn/)
  for (const id of [1, 2]) assert.match(usagePanel(id).title, new RegExp(`^${kinds[id - 1][1]}$`, 'i'))
  // nothing of the dashboard prices a kind: no query puts the engine's cost and its tokens together
  for (const { p, t } of targets(usage())) assert.ok(!(t.spec.expr.includes('claude_code_cost_') && t.spec.expr.includes('claude_code_token_')), p.title)
})

test('a share is asked only of what was sent: never 0 of 0, and a kind the engine did not send is no bar, not 0', () => {
  let count = 0
  for (const { p, t } of targets(usage()).filter(x => x.t.group === 'prometheus')) {
    const segments = bare(t.spec.expr).split(' / ')
    for (const [i, part] of segments.entries()) {
      if (i === 0) continue
      count++
      // the whole is kept only where it is above 0, and is over the same span as the part before it: a
      // share of the range divided by the last interval's tokens would read far too high
      const span = segments[i - 1].match(/\[\$__(range|interval)\] anchored\)\)$/)?.[1]
      assert.ok(span, `${p.title}: ${segments[i - 1]}`)
      assert.match(part, new RegExp(`^\\(sum(?: by \\([a-z_]+\\) )?\\(increase\\(claude_code_token_usage_tokens_total\\{session_id!~"\\$sample"\\}\\[\\$__${span}\\] anchored\\)\\) > 0\\)`), `${p.title}: ${part}`)
    }
    assert.doesNotMatch(t.spec.expr, /vector\(0\)|or 0\b|\* 0\b|0 \*/, p.title)
  }
  assert.ok(count >= 8)
  for (const id of [1, 2, 4, 8]) assert.equal(usagePanel(id).fieldConfig.defaults.unit, 'percentunit', usagePanel(id).title)
  // tokens, not a share
  assert.equal(usagePanel(7).fieldConfig.defaults.unit, 'short')
})

test('the row of figures: cost and all tokens over the range, and the shares of all tokens read from and written to the cache', () => {
  const all = 'sum(increase(claude_code_token_usage_tokens_total{session_id!~"$sample"}[$__range] anchored))'
  const kind = k => `sum(increase(claude_code_token_usage_tokens_total{type="${k}", session_id!~"$sample"}[$__range] anchored))`
  const want = {
    5: ['All tokens', all, 'short'],
    1: ['Cache reads', `${kind('cacheRead')} / (${all} > 0)`, 'percentunit'],
    2: ['Cache writes', `${kind('cacheCreation')} / (${all} > 0)`, 'percentunit'],
  }
  for (const [id, [title, expr, unit]] of Object.entries(want)) {
    const p = usagePanel(Number(id))
    assert.equal(p.kind, 'stat', title)
    assert.equal(p.title, title)
    assert.deepEqual(p.queries.map(t => [bare(t.spec.expr), t.spec.instant, t.spec.range]), [[expr, true, false]], title)
    assert.equal(p.fieldConfig.defaults.unit, unit, title)
  }
  // cost: the api_request records' cost_usd over the range, asked of Loki once, as of now
  const cost = usagePanel(6)
  assert.equal(cost.kind, 'stat')
  assert.deepEqual(cost.queries.map(t => [t.group, t.spec.queryType, t.spec.expr]), [['loki', 'instant', `sum(sum_over_time(${RECORDS} | keep cost_usd | unwrap cost_usd | __error__="" [$__range]))`]])
  assert.equal(cost.fieldConfig.defaults.unit, 'currencyUSD')
})

// Cache writes by who draw the written tokens themselves, not their share of all tokens, so the
// panel shows how much was written.
test("cache writes by who are the token counter's written tokens by its own query_source, ten minutes a point", () => {
  const p = usagePanel(7)
  assert.deepEqual(p.queries.map(t => [bare(t.spec.expr), t.spec.legendFormat]), [[
    'sum by (query_source) (increase(claude_code_token_usage_tokens_total{type="cacheCreation", session_id!~"$sample"}[$__interval] anchored))',
    '{{query_source}}',
  ]])
  assert.equal(p.fieldConfig.defaults.unit, 'short')
  assert.equal(p.queryOptions.interval, '10m')
  assert.equal(p.fieldConfig.defaults.custom.drawStyle, 'line')
  // planted: a share (written tokens over all tokens) reads as a share; the tokens do not
  const isShare = expr => / \/ \(?sum\b/.test(expr)
  assert.ok(!isShare(p.queries[0].spec.expr))
  assert.ok(isShare('sum by (query_source) (increase(x{type="cacheCreation"}[$__interval] anchored)) / (sum by (query_source) (increase(x[$__interval] anchored)) > 0)'))
  assert.ok(isShare('sum(a) / sum(b)'))
})

// The keys of Grafana's dashboard link other than title and url, each at its zero value: the
// dashboards write a field's data link through that type, and Grafana's data link reads title, url
// and targetBlank alone.
const DATA_LINK_ZERO = { type: '', icon: '', tooltip: '', tags: [], asDropdown: false, keepTime: false, includeVars: false, targetBlank: false }
// What is wrong with a field's data link: each a few words. A key the dashboard link has none of, a
// placement among them, is named.
function dataLinkWrong(link, title, url) {
  const out = []
  if (link?.title !== title) out.push(`title ${JSON.stringify(link?.title)}`)
  if (link?.url !== url) out.push('another url')
  for (const [k, v] of Object.entries(link ?? {})) {
    if (k === 'title' || k === 'url') continue
    if (!Object.hasOwn(DATA_LINK_ZERO, k)) out.push(k)
    else if (JSON.stringify(v) !== JSON.stringify(DATA_LINK_ZERO[k])) out.push(`${k} ${JSON.stringify(v)}`)
  }
  return out
}

test('the writes by session name each by its project and its first eight, as the picker does, and open it', () => {
  const p = usagePanel(8)
  const [t] = p.queries
  assert.equal(t.spec.instant, true)
  assert.equal(t.spec.legendFormat, '{{session}}')
  const share = 'sum by (session_id) (increase(claude_code_token_usage_tokens_total{type="cacheCreation", session_id!~"$sample"}[$__range] anchored)) / (sum by (session_id) (increase(claude_code_token_usage_tokens_total{session_id!~"$sample"}[$__range] anchored)) > 0)'
  // the project from the session's point when it has one (one, if it was renamed), else the share alone
  const named = `(${share} * on(session_id) group_left(project) topk by (session_id) (1, group by (session_id, project) (max_over_time(skyggn_session_info{session_id!~"$sample"}[$__range])))) or on(session_id) (${share})`
  assert.equal(bare(t.spec.expr), `sort_desc(label_replace(label_join(label_replace(${named}, "short", "$1", "session_id", "(.{8}).*"), "session", " | ", "project", "short"), "session", "$1", "session", " \\\\| (.*)"))`)
  // what the label steps make of a session with a project and of one with none
  const name = (project, id) => {
    const short = /^(.{8}).*$/.exec(id)?.[1] ?? ''
    const joined = `${project} | ${short}`
    return /^ \| (.*)$/.exec(joined)?.[1] ?? joined
  }
  assert.equal(name('shop', 'aaaaaaaa-1111-4111-8111-111111111111'), 'shop | aaaaaaaa')
  assert.equal(name('', '0b1c2d3e-0000-4000-8000-000000000001'), '0b1c2d3e')
  assert.equal(name('my shop | api', 'bbbbbbbb-2222-4222-8222-222222222222'), 'my shop | api | bbbbbbbb')
  // it opens on the same machine and the same stores, in the same tab
  const url = '/d/skyggn-session?var-session=${__field.labels.session_id}&var-sample=${sample}&var-machine=${machine}&var-metrics=${metrics}&var-logs=${logs}&var-traces=${traces}&${__url_time_range}'
  assert.equal(p.fieldConfig.defaults.links.length, 1)
  const [link] = p.fieldConfig.defaults.links
  assert.deepEqual(dataLinkWrong(link, 'Open session', url), [])
  // planted: a placement, however written; a key of a dashboard link off its zero value; a key that
  // is none of a dashboard link's
  assert.deepEqual(dataLinkWrong({ ...link, placement: 'inControlsMenu' }, 'Open session', url), ['placement'])
  assert.deepEqual(dataLinkWrong({ ...link, placement: '' }, 'Open session', url), ['placement'])
  assert.deepEqual(dataLinkWrong({ ...link, tooltip: 'Open it' }, 'Open session', url), ['tooltip "Open it"'])
  assert.deepEqual(dataLinkWrong({ ...link, targetBlank: true }, 'Open session', url), ['targetBlank true'])
  assert.deepEqual(dataLinkWrong({ ...link, keepTime: 0 }, 'Open session', url), ['keepTime 0'])
  assert.deepEqual(dataLinkWrong({ ...link, tags: ['skyggn'] }, 'Open session', url), ['tags ["skyggn"]'])
  assert.deepEqual(dataLinkWrong({ ...link, oneClick: true }, 'Open session', url), ['oneClick'])
  assert.deepEqual(dataLinkWrong({ ...link, url: '/d/skyggn-session' }, 'Open session', url), ['another url'])
  // valid: the title and url alone, and with every zero value written
  assert.deepEqual(dataLinkWrong({ title: 'Open session', url }, 'Open session', url), [])
  assert.deepEqual(dataLinkWrong({ title: 'Open session', url, ...DATA_LINK_ZERO }, 'Open session', url), [])
})

test('written tokens split five minutes against an hour, a kind with no tokens draws no series, and a request that does not say is drawn as written with no split', () => {
  const p = usagePanel(9)
  assert.deepEqual(asks(p), [`loki ${SOURCES.loki}`])
  assert.equal(p.fieldConfig.defaults.noValue, 'No engine export')
  const unwrap = (filter, field) => `sum by (who) (sum_over_time(${API} | ${filter} ${WHO} | keep who, ${field} | unwrap ${field} | __error__="" [$__interval]))`
  const want = [
    // a record that says 0 of a kind is no point of that kind: no line of zeros
    ['A', unwrap('cache_creation_5m_tokens!="" | cache_creation_5m_tokens!="0"', 'cache_creation_5m_tokens'), '{{who}}, 5 min', 'range'],
    ['B', unwrap('cache_creation_1h_tokens!="" | cache_creation_1h_tokens!="0"', 'cache_creation_1h_tokens'), '{{who}}, 1 h', 'range'],
    // a build that writes neither field (not known of 2.1.318) still shows what it wrote, as one kind
    ['C', unwrap('cache_creation_5m_tokens="" | cache_creation_1h_tokens=""', 'cache_creation_tokens'), '{{who}}, no split', 'range'],
  ]
  assert.deepEqual(p.queries.map(t => [t.refId, bare(t.spec.expr), t.spec.legendFormat, t.spec.queryType]), want)
  assert.match(p.description, /No split: a request that did not say\./)
  assert.match(p.description, /a kind with no tokens draws no series/)
  // a record is in a kind's series only where it wrote some of that kind, in the third where it carries
  // neither field: its write counts once whichever it is, and a 0 draws nothing
  const series = rec => ['A', 'B', 'C'].filter(r => (r === 'A' ? ![undefined, '0'].includes(rec.m5) : r === 'B' ? ![undefined, '0'].includes(rec.h1) : rec.m5 === undefined && rec.h1 === undefined))
  assert.deepEqual(series({ m5: '0', h1: '4000' }), ['B'])
  assert.deepEqual(series({ m5: '0', h1: '0' }), [])
  assert.deepEqual(series({}), ['C'])
  // planted: A without its !="0" filter, drawing zeros
  assert.notEqual(bare(p.queries[0].spec.expr).replace(' | cache_creation_5m_tokens!="0"', ''), want[0][1])
})

test('main is told from an agent by query_source, and a value not seen before falls under other, never main', () => {
  for (const id of [9]) for (const t of usagePanel(id).queries) assert.ok(t.spec.expr.includes(WHO), `${id} ${t.refId}`)
  // the template's main is the main context's filter: sdk, or repl_main_thread and what follows it
  const main = new RegExp(`^(?:${MAIN})$`)
  const seen = ['sdk', 'repl_main_thread', 'repl_main_thread:outputStyle:custom', 'agent:builtin:workflow-subagent', 'agent:builtin:general-purpose',
    'agent:builtin:claude-code-guide', 'web_fetch_apply', 'web_search_tool', 'prompt_suggestion', 'compact', 'sdk_side', 'a_new_source', '']
  for (const s of seen) assert.equal(main.test(s), whoOf(s) === 'main', s)
  assert.deepEqual(seen.map(whoOf), ['main', 'main', 'main', 'subagent', 'subagent', 'subagent', 'other', 'other', 'other', 'other', 'other', 'other', 'other'])
  // the template names exactly the values the filter names
  assert.deepEqual([...WHO.matchAll(/eq \.query_source "([^"]+)"/g)].map(m => m[1]), ['sdk'])
  assert.deepEqual([...WHO.matchAll(/hasPrefix "([^"]+)" \.query_source/g)].map(m => m[1]), ['agent:', 'repl_main_thread'])
  assert.equal(MAIN, 'sdk|repl_main_thread.*')
})

// Main context draws the whole prompt of each main request, the write inside it, not beside it.
// What is wrong with the main context: each a few words.
function contextWrong(p) {
  const out = []
  const c = p.fieldConfig.defaults.custom
  if (c.drawStyle !== 'line' || c.showPoints !== 'never') out.push('points, not a line')
  if (c.spanNulls !== true) out.push('a line broken between requests')
  const steps = p.fieldConfig.defaults.thresholds?.steps?.map(x => x.value)
  if (c.thresholdsStyle?.mode !== 'dashed' || JSON.stringify(steps) !== JSON.stringify([null, 200000, 1000000])) out.push('not the two window lines')
  if (p.queries.length !== 1) out.push(`${p.queries.length} series a thread`)
  const kinds = p.queries[0].spec.expr.match(/context=`\{\{add ((?:\.[a-z_]+ ?)+)\}\}`/)?.[1].trim().split(' ').sort()
  if (JSON.stringify(kinds) !== JSON.stringify(['.cache_creation_tokens', '.cache_read_tokens', '.input_tokens'])) out.push(`the prompt as ${kinds}`)
  return out
}

test("the main conversation's context is the whole prompt of each main request, the largest in each interval, a line a thread, with two window sizes marked", () => {
  const p = usagePanel(14)
  assert.deepEqual(asks(p), [`loki ${SOURCES.loki}`])
  assert.equal(p.fieldConfig.defaults.noValue, 'No engine export')
  const whole = `max by (session) (max_over_time(${RECORDS} | query_source=~"${MAIN}" | label_format session=\`{{substr 0 8 .session_id}}\`, context=\`{{add .input_tokens .cache_read_tokens .cache_creation_tokens}}\` | keep session, context | unwrap context | __error__="" [$__interval]))`
  assert.deepEqual(p.queries.map(t => [t.spec.expr, t.spec.legendFormat, t.spec.queryType]), [[whole, '{{session}}', 'range']])
  assert.deepEqual(contextWrong(p), [])
  assert.equal(p.queryOptions.interval, '1m')
  // 1m is the floor: past a day Grafana gives a point to more than a minute
  assert.match(p.description, /the largest in each interval/)
  assert.doesNotMatch(p.description, /a minute/)
  assert.match(p.description, /dashed at 200,000 and 1,000,000 tokens/)
  // planted, each alone: points; one window line; the prompt without its cache writes; valid: the kinds in another order
  const plant = f => { const c = structuredClone(p); f(c); return contextWrong(c) }
  assert.deepEqual(plant(c => { c.fieldConfig.defaults.custom.showPoints = 'always' }), ['points, not a line'])
  assert.deepEqual(plant(c => { c.fieldConfig.defaults.thresholds.steps.pop() }), ['not the two window lines'])
  assert.deepEqual(plant(c => { c.fieldConfig.defaults.custom.thresholdsStyle.mode = 'off' }), ['not the two window lines'])
  assert.deepEqual(plant(c => { c.queries[0].spec.expr = c.queries[0].spec.expr.replace(' .cache_creation_tokens}}', '}}') }), ['the prompt as .cache_read_tokens,.input_tokens'])
  assert.deepEqual(plant(c => { c.queries[0].spec.expr = c.queries[0].spec.expr.replace('add .input_tokens .cache_read_tokens', 'add .cache_read_tokens .input_tokens') }), [])
})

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

// A Cost by model target read as its dashboard's Cost: the model's grouping and its order taken out.
const asCost = (expr, range) => {
  let q = expr
  if (q.startsWith('sort_desc(') && q.endsWith(')')) q = q.slice('sort_desc('.length, -1)
  q = q.replace('sum by (model) (', 'sum(').replace('| keep model, cost_usd', '| keep cost_usd')
  return range ? q.replace('[$__interval]', '[$__range]') : q
}

test('Cost by model is Cost split by model: the same records and filters, so its bars add up to Cost', () => {
  assert.equal(asCost(usagePanel(11).queries[0].spec.expr), usagePanel(6).queries[0].spec.expr)
  const overview = byUid('skyggn-overview')
  assert.equal(asCost(panelsOf(overview).find(p => p.id === 8).queries[0].spec.expr, true), panelsOf(overview).find(p => p.id === 6).queries[0].spec.expr)
  // every model named: the gauge reads each row of the instant answer, largest first
  assert.equal(usagePanel(11).queries[0].spec.legendFormat, undefined)
  assert.equal(panelsOf(overview).find(p => p.id === 8).queries[0].spec.legendFormat, '{{model}}')
  // planted: an extra filter on usage 11; a model left out
  const extra = usagePanel(11).queries[0].spec.expr.replace('| session_id!~"$sample"', '| session_id!~"$sample" | model!=""')
  assert.notEqual(asCost(extra), usagePanel(6).queries[0].spec.expr)
  const left = usagePanel(11).queries[0].spec.expr.replace('| keep model', '| model!~"claude-haiku.*" | keep model')
  assert.notEqual(asCost(left), usagePanel(6).queries[0].spec.expr)
})

// A bargauge of a Loki instant answer reads every row of its one frame, by its value field; values
// false with lastNotNull draws one unnamed figure.
function gaugeWrong(p) {
  if (p.kind !== 'bargauge' || !p.queries.every(t => storeOf(t) === 'loki' && t.spec.queryType === 'instant')) return []
  const out = []
  const r = p.options.reduceOptions
  if (r.values !== true || r.fields !== '/^Value/' || r.calcs.length) out.push('not every row by its value')
  if (!p.transformations.some(x => x.group === 'sortBy' && /^Value/.test(x.options.sort[0].field) && x.options.sort[0].desc)) out.push('not sorted by its value')
  if (!p.transformations.some(x => x.group === 'organize')) out.push('no organize')
  return out
}

test('a gauge of a Loki instant answer draws every row, named, largest first', () => {
  const gauges = all().flatMap(({ d }) => panelsOf(d).filter(p => p.kind === 'bargauge' && p.queries.every(t => storeOf(t) === 'loki')).map(p => [d.name, p]))
  assert.deepEqual(gauges.map(([uid, p]) => `${uid} ${p.title}`), ['skyggn-session Cost by agent', 'skyggn-usage Cost by model', 'skyggn-usage Cost by source', 'skyggn-usage Avoidable spend'])
  for (const [uid, p] of gauges) assert.deepEqual(gaugeWrong(p), [], `${uid} ${p.title}`)
  // planted: the draft's fault
  const draft = structuredClone(usagePanel(11))
  draft.options.reduceOptions = { values: false, calcs: ['lastNotNull'], fields: '' }
  assert.deepEqual(gaugeWrong(draft), ['not every row by its value'])
})

// What a template says of a name the records may not carry: each {{.name}} shown with no else beside it.
const NAMED = ['agent_name', 'workflow_name', 'task_name', 'agent_type']
function templateWrong(expr) {
  const out = []
  // order= is a sort key, never shown
  const shown = expr.replace(/order=`[^`]*`/g, '')
  for (const m of shown.matchAll(/\{\{-?\s*\.(agent_name|workflow_name|task_name|agent_type)\s*-?\}\}/g)) {
    const before = shown.slice(0, m.index)
    const opened = new RegExp(`\\{\\{-?\\s*(?:else )?if\\s+\\.${m[1]}\\s*-?\\}\\}$`).test(before)
    const after = shown.slice(m.index + m[0].length)
    if (!opened || !/^[^`]*?\{\{-?\s*else\b/.test(after)) out.push(`{{.${m[1]}}} with no else`)
  }
  return out
}
// Each name a metric query keeps by its grouping (`by (…)` naming it, or `without (…)` not naming it)
// with no fallback set first: each selector of the grouped expression must set that label by its
// FALLBACK form in its own pipeline, or where the name was not sent every agent falls in one
// series with an empty name.
function groupedWrong(expr) {
  const out = []
  const blank = expr.replace(/"(?:[^"\\]|\\.)*"|`[^`]*`/g, m => `"${' '.repeat(m.length - 2)}"`)
  // the bracket that closes the one opened at `open`, or opens the one closed at `close`
  const closing = open => { let d = 0; for (let i = open; i < blank.length; i++) { if (blank[i] === '(') d++; else if (blank[i] === ')' && --d === 0) return i } return blank.length }
  const opening = close => { let d = 0; for (let i = close; i >= 0; i--) { if (blank[i] === ')') d++; else if (blank[i] === '(' && --d === 0) return i } return 0 }
  for (const m of blank.matchAll(/\b(by|without)\s*\(([^)]*)\)/gi)) {
    const listed = m[2].split(',').map(x => x.trim())
    const kept = NAMED.filter(n => (m[1].toLowerCase() === 'by' ? listed.includes(n) : !listed.includes(n)))
    if (!kept.length) continue
    const after = m.index + m[0].length
    const next = blank.slice(after).search(/\S/) + after
    // `sum by (x) (arg)`, or `sum (arg) by (x)`
    const [from, to] = blank[next] === '(' ? [next, closing(next)] : [opening(blank.lastIndexOf(')', m.index)), blank.lastIndexOf(')', m.index)]
    const arg = expr.slice(from, to + 1)
    const sels = selectors(arg)
    for (const n of kept) {
      let at = 0
      const bare = sels.length ? sels.filter((sel, i) => {
        const start = arg.indexOf(`{${sel}}`, at)
        at = start + sel.length + 2
        const end = i + 1 < sels.length ? arg.indexOf(`{${sels[i + 1]}}`, at) : arg.length
        return !arg.slice(at, end).includes(FALLBACK[n])
      }) : ['no selector']
      if (bare.length) out.push(`groups by ${n} with no fallback`)
    }
  }
  return out
}
// What a panel shows of a name with no fallback: a template, a table's field from its lines, a join's
// name, a grouping that keeps a name.
function fallbackWrong(p) {
  const out = []
  for (const t of p.queries) {
    out.push(...templateWrong(queryOf(t)))
    out.push(...groupedWrong(queryOf(t)).map(w => `${t.refId} ${w}`))
    if (NAMED.some(n => (t.spec.legendFormat ?? '').includes(n))) out.push(`${t.refId} legend ${t.spec.legendFormat}`)
    for (const m of queryOf(t).matchAll(/max by \(agent_id, agent_name\) \(max_over_time\(([^[]*)\[/g)) {
      if (!m[1].includes(`| label_format ${FALLBACK.agent_name} | unwrap`)) out.push(`${t.refId} joins agent_name with no fallback`)
    }
  }
  // the lines of skyggn's records a table's columns come from (the engine's carry no such name)
  const lines = p.queries.find(t => /^\{service_name="skyggn"/.test(queryOf(t)))
  const fields = JSON.stringify(p.transformations)
  if (lines) for (const n of NAMED) if (fields.includes(`"${n}"`) && !queryOf(lines).includes(FALLBACK[n])) out.push(`${n} shown with no fallback`)
  return out
}

test('a name shows where the records sent it, and the id\'s first eight where they did not; a type says it was not sent', () => {
  let count = 0
  for (const { d } of all()) {
    for (const p of panelsOf(d)) {
      assert.deepEqual(fallbackWrong(p), [], `${d.name} ${p.title}`)
      if (p.queries.some(t => NAMED.some(n => queryOf(t).includes(n)))) count++
    }
  }
  assert.ok(count >= 15, String(count))
  // the overview's tables group by the name or the run id, and by the type or "type not sent"
  for (const [title, label] of [['Workflows', 'workflow_name'], ['Workflow runs', 'workflow_name'], ['Agent types', 'agent_type'], ['Agents', 'agent_name'], ['Background tasks', 'task_name']]) {
    assert.ok(panel('skyggn-overview', title).queries[0].spec.expr.includes(FALLBACK[label]), title)
  }
  // planted: {{.agent_name}} alone, spelled three ways; a table's lines with no label_format; a join with none
  for (const line of ['{{.agent_name}}  {{.why}}', '{{ .agent_name }}  {{.why}}', '{{- .agent_name -}}']) assert.equal(templateWrong(`{a="b"} | line_format \`${line}\``).length, 1, line)
  assert.deepEqual(templateWrong('{a="b"} | line_format `{{if .agent_name}}{{.agent_name}}{{end}}`'), ['{{.agent_name}} with no else'])
  const agents = structuredClone(panel('skyggn-session', 'Agents'))
  agents.queries[0].spec.expr = agents.queries[0].spec.expr.replace(`${FALLBACK.agent_name}, `, '')
  assert.deepEqual(fallbackWrong(agents), ['agent_name shown with no fallback'])
  const bars = structuredClone(panel('skyggn-session', 'Cost by agent'))
  bars.queries[0].spec.expr = bars.queries[0].spec.expr.replace(` | label_format ${FALLBACK.agent_name}`, '')
  assert.deepEqual(fallbackWrong(bars), ['A groups by agent_name with no fallback', 'A joins agent_name with no fallback'])
  const failures = structuredClone(panel('skyggn-overview', 'Failures'))
  failures.queries[0].spec.expr = failures.queries[0].spec.expr.replace('{{if .agent_name}}{{.agent_name}}{{else}}{{substr 0 8 .agent_id}}{{end}}', '{{.agent_name}}')
  assert.deepEqual(fallbackWrong(failures), ['{{.agent_name}} with no else'])
  // valid: an else-if chain (usage's Workflows), the timeline's sort key, a name only filtered on
  assert.deepEqual(templateWrong('{a="b"} | label_format workflow=`{{if .workflow_name}}{{.workflow_name}}{{else if .workflow_run_id}}{{substr 0 8 .workflow_run_id}}{{else}}no workflow{{end}}`'), [])
  assert.deepEqual(templateWrong('{a="b"} | label_format order=`{{.workflow_name}} {{.agent_id}}`'), [])
  assert.deepEqual(templateWrong('{a="b"} | agent_name!=""'), [])
  // a metric query grouping by a name: planted, each with no fallback before its grouping
  const SKY = '{service_name="skyggn", service_instance_id=~"$machine"} | event_name="agent" | session_id=~"$session" | session_id!~"$sample"'
  for (const [expr, want] of [
    [`sum by (agent_name) (count_over_time(${SKY} [$__interval]))`, ['groups by agent_name with no fallback']],
    [`sum(count_over_time(${SKY} [$__interval])) by (workflow_name)`, ['groups by workflow_name with no fallback']],
    [`sum BY(agent_id,task_name) (count_over_time(${SKY} [$__interval]))`, ['groups by task_name with no fallback']],
    [`sum without (agent_id) (count_over_time(${SKY} | label_format ${FALLBACK.agent_name} [$__interval]))`, ['groups by workflow_name with no fallback', 'groups by task_name with no fallback', 'groups by agent_type with no fallback']],
    [`sum by (agent_type) (count_over_time(${SKY} | label_format ${FALLBACK.agent_name} [$__interval]))`, ['groups by agent_type with no fallback']],
    [`sum by (agent_name) (count_over_time(${SKY} | label_format ${FALLBACK.agent_name} [$__interval])) / sum by (agent_name) (count_over_time(${SKY} [$__interval]))`, ['groups by agent_name with no fallback']],
    [`max by (agent_id, agent_name) (max_over_time(${SKY} | label_format ${FALLBACK.agent_name} | unwrap x [1m]) or max_over_time(${SKY} | unwrap x [1m]))`, ['groups by agent_name with no fallback']],
  ]) assert.deepEqual(groupedWrong(expr), want, expr)
  // a panel of usage with a series an agent name, with its Z and words, and no fallback
  const named = structuredClone(usagePanel(12))
  named.kind = 'timeseries'
  named.queries[0] = { ...named.queries[0], spec: { ...named.queries[0].spec, queryType: 'range', expr: `sum by (agent_name) (count_over_time(${SKY} [$__interval]))` } }
  assert.deepEqual(fallbackWrong(named), ['A groups by agent_name with no fallback'])
  // valid: the fallback set first; a grouping by ids alone; a name in a template only; the joins as built
  for (const expr of [`sum by (agent_name) (count_over_time(${SKY} | label_format ${FALLBACK.agent_name} [$__interval]))`, `sum by (agent_id, workflow_run_id) (count_over_time(${SKY} [$__interval]))`,
    `sum(count_over_time(${SKY} | label_format ${FALLBACK.workflow_name} [$__interval])) by (workflow_name)`, `sum by (x) (count_over_time(${SKY} | label_format w=\`{{.agent_name}} by (agent_name)\` [1m]))`]) assert.deepEqual(groupedWrong(expr), [], expr)
  for (const id of [9, 12, 13]) for (const t of panelsOf(byUid('skyggn-session')).find(x => x.id === id).queries) assert.deepEqual(groupedWrong(t.spec.expr ?? ''), [], `session ${id} ${t.refId}`)
})

test('workflows and agents come from each agent\'s newest record: tokens, cache-read share, steps, tokens a step and time, a share under 90% in red', () => {
  const [flows, agents] = [12, 13].map(usagePanel)
  assert.deepEqual(columns(flows), ['Workflow', 'Agents', 'Tokens', 'Cache read', 'Steps', 'A step', 'Agent time'])
  assert.deepEqual(columns(agents), ['Agent', 'Workflow', 'Cost', 'Tokens', 'Cache read', 'Steps', 'A step', 'Time'])
  for (const p of [flows, agents]) {
    assert.ok(bare(p.queries[0].spec.expr).startsWith('{service_name="skyggn", event_name="agent"} | session_id!~"$sample"'), p.title)
    // Loki's own most lines a query: past it the oldest agents drop out, and the (i) says so
    assert.equal(p.queries[0].spec.maxLines, 5000, p.title)
    assert.match(p.description, /from the newest 5000 records\./, p.title)
    // a running total at the newest record: an agent begun before the range counts its whole run
    assert.match(p.description, /Tokens: an agent's whole run, not the range's\./, p.title)
    const g = p.transformations.find(x => x.group === 'groupBy').options.fields
    assert.equal(g.agent_id.operation, 'groupby', p.title)
    for (const f of ['tokens', 'cache_read_tokens', 'steps', 'duration_ms']) assert.deepEqual(g[f], { operation: 'aggregate', aggregations: ['last'] }, `${p.title} ${f}`)
    const calc = p.transformations.filter(x => x.group === 'calculateField').map(x => [x.options.alias, x.options.binary.left, x.options.binary.operator, x.options.binary.right])
    const sum = p === flows ? ' (sum)' : ''
    assert.deepEqual(calc, [['read share', `cache_read_tokens (last)${sum}`, '/', `tokens (last)${sum}`], ['per step', `tokens (last)${sum}`, '/', `steps (last)${sum}`]], p.title)
    const props = name => p.fieldConfig.overrides.filter(o => o.matcher.id === 'byName' && o.matcher.options === name).flatMap(o => o.properties)
    const read = props('Cache read')
    assert.equal(read.find(x => x.id === 'unit').value, 'percentunit')
    // the base step has no value: Grafana's own form of an override's first step
    assert.deepEqual(read.find(x => x.id === 'thresholds').value, { mode: 'absolute', steps: [{ color: 'red' }, { color: 'text', value: 0.9 }] }, p.title)
    assert.deepEqual(read.find(x => x.id === 'custom.cellOptions').value, { type: 'color-text' })
    // no tokens yet, or no step yet, is a blank cell, not NaN or Infinity
    for (const name of ['Cache read', 'A step']) {
      const maps = props(name).find(x => x.id === 'mappings').value
      assert.ok(maps.some(m => m.type === 'special' && m.options.match === 'null+nan' && m.options.result.text === ' '), `${p.title} ${name}`)
      assert.ok(maps.some(m => m.type === 'range' && m.options.from >= 1e12 && !('to' in m.options) && m.options.result.text === ' '), `${p.title} ${name}`)
    }
    assert.equal(props(p === flows ? 'Agent time' : 'Time').find(x => x.id === 'unit').value, 'ms')
  }
  // a workflow sums its agents' figures, by its name where it was sent, else its run id's first eight;
  // agents outside any workflow are one row of their own
  assert.ok(flows.queries[0].spec.expr.endsWith(' | label_format workflow=`{{if .workflow_name}}{{.workflow_name}}{{else if .workflow_run_id}}{{substr 0 8 .workflow_run_id}}{{else}}no workflow{{end}}`'))
  // an agent by its name where it was sent, else its id's first eight, and its workflow likewise
  assert.ok(agents.queries[0].spec.expr.endsWith(` | label_format ${FALLBACK.agent_name}, ${FALLBACK.workflow_name}`))
  const second = flows.transformations.filter(x => x.group === 'groupBy')[1].options.fields
  assert.equal(second['workflow (last)'].operation, 'groupby')
  assert.deepEqual(second.agent_id.aggregations, ['count'])
  for (const f of ['tokens', 'cache_read_tokens', 'steps', 'duration_ms']) assert.deepEqual(second[`${f} (last)`].aggregations, ['sum'], f)
  // the mark as Grafana draws it: a share's color is the last step at or under it
  const color = v => colorOf(read90(agents), v)
  assert.equal(color(0.85), 'red')
  assert.equal(color(0.9), 'text')
  assert.equal(color(0.99), 'text')
})
const read90 = p => p.fieldConfig.overrides.find(o => o.matcher.options === 'Cache read' && o.properties.some(x => x.id === 'thresholds')).properties.find(x => x.id === 'thresholds').value.steps

test("the usage dashboard's engine panels say No engine export, and its tables of agent records say when skyggn sent nothing", () => {
  for (const p of panelsOf(usage())) {
    const engine = p.queries.every(t => (t.group === 'prometheus' ? /claude_code_/.test(t.spec.expr) : t.spec.expr.includes('service_name=~"claude-code.*"')))
    if (engine) assert.equal(p.fieldConfig.defaults.noValue, 'No engine export', p.title)
    else assert.deepEqual([p.title, nothingSent(p)], [p.title, NO_SKYGGN])
  }
})

// --- the usage dashboard's figures from the records, and the session dashboard's run ---

// A share's color as Grafana draws it: the last step at or under the value. The base step, with
// a value of null or none, is under every value.
const colorOf = (steps, v) => steps.filter(s => (s.value ?? -Infinity) <= v).at(-1).color

test('the cache stats are colored by their marks: reads red under 90%, writes orange from 5% and red from 10%', () => {
  const marks = id => {
    const p = usagePanel(id)
    assert.equal(p.options.colorMode, 'value', p.title)
    assert.deepEqual(p.fieldConfig.defaults.color, { mode: 'thresholds' }, p.title)
    return p.fieldConfig.defaults.thresholds.steps
  }
  assert.deepEqual([0.85, 0.9, 0.99].map(v => colorOf(marks(1), v)), ['red', 'green', 'green'])
  assert.deepEqual([0.01, 0.05, 0.09, 0.1, 0.5].map(v => colorOf(marks(2), v)), ['green', 'orange', 'orange', 'red', 'red'])
  // planted: the marks taken out read every share alike
  assert.deepEqual([0.85, 0.99].map(v => colorOf([{ color: 'text', value: null }], v)), ['text', 'text'])
})

// What is wrong with the In the figures stat: it counts sessions by their id, machines by their label.
function figuresWrong(p) {
  const out = []
  const want = { A: ['session_id', 'sessions'], B: ['service_instance_id', 'machines'] }
  for (const t of p.queries) {
    const [key, name] = want[t.refId] ?? []
    if (t.spec.expr !== `count(sum by (${key}) (count_over_time(${RECORDS} [$__range])))`) out.push(`${t.refId} does not count ${name} by ${key}`)
    if (t.spec.legendFormat !== name || t.spec.queryType !== 'instant') out.push(`${t.refId} not named ${name}`)
  }
  if (p.queries.length !== 2) out.push(`${p.queries.length} figures`)
  if (p.options.textMode !== 'value_and_name') out.push('the figures not named')
  return out
}

test('In the figures counts the sessions and the machines whose requests the figures hold, after the pickers', () => {
  const p = usagePanel(15)
  assert.equal(p.kind, 'stat')
  assert.deepEqual(figuresWrong(p), [])
  // planted: machines counted by the session key; one figure; the names left out
  const plant = f => { const c = structuredClone(p); f(c); return figuresWrong(c) }
  assert.deepEqual(plant(c => { c.queries[1].spec.expr = c.queries[1].spec.expr.replace('by (service_instance_id)', 'by (session_id)') }), ['B does not count machines by service_instance_id'])
  assert.deepEqual(plant(c => { c.queries[0].spec.expr = c.queries[0].spec.expr.replace(' | session_id=~"$session"', '') }), ['A does not count sessions by session_id'])
  assert.deepEqual(plant(c => { c.options.textMode = 'value' }), ['the figures not named'])
  // a machine with no label is one empty label: counted once, as the description says
  assert.match(p.description, /a machine with no label counts as one/)
})

// What the count of big writes misses: a count of requests (not their tokens) at 100,000 written or
// more, and a 0 where requests exist.
const BIG = /\| cache_creation_tokens >= ?100000 \| __error__="" /
function bigWrong(expr) {
  const out = []
  const [count, zero] = expr.split(' or (0 * ')
  if (!/^sum\(count_over_time\(/.test(count) || /unwrap/.test(count)) out.push('not a count of requests')
  if (!count.includes(RECORDS) || !BIG.test(count)) out.push('not the requests that wrote 100,000 or more')
  if (zero !== `sum(count_over_time(${RECORDS} [$__range])))`) out.push('no 0 where requests exist')
  return out
}

test('Big writes counts the requests that wrote 100,000 tokens or more to the cache, 0 where there were requests and none', () => {
  const p = usagePanel(25)
  assert.equal(p.fieldConfig.defaults.unit, 'short')
  assert.equal(p.fieldConfig.defaults.decimals, 0)
  assert.deepEqual(bigWrong(p.queries[0].spec.expr), [])
  // the list of them reads the same filter
  assert.match(usagePanel(24).queries[0].spec.expr, BIG)
  for (const id of [24, 25]) assert.match(usagePanel(id).description, /100,000 tokens or more to the cache/)
  // planted: the tokens summed; no 0; a strict comparison; valid: the comparison with no space
  const e = p.queries[0].spec.expr
  assert.deepEqual(bigWrong(e.replace('sum(count_over_time(', 'sum(sum_over_time(').replace('>= 100000 | __error__="" [', '>= 100000 | __error__="" | unwrap cache_creation_tokens [')), ['not a count of requests'])
  assert.deepEqual(bigWrong(e.split(' or (0 * ')[0]), ['no 0 where requests exist'])
  assert.deepEqual(bigWrong(e.replace('>= 100000', '> 100000')), ['not the requests that wrote 100,000 or more'])
  assert.deepEqual(bigWrong(e.replace('>= 100000', '>=100000')), [])
})

// A price or a ratio read off its text: the numbers summed above and below the line, each a sum of
// the records over the range, none grouped, none from a counter.
function ratioOf(expr) {
  const [top, bottom, ...more] = expr.split(' / ')
  const fields = part => [...part.matchAll(/\| unwrap ([a-z_]+) \| __error__="" \[\$__range\]/g)].map(m => m[1]).sort()
  const sums = [...expr.matchAll(/sum\(sum_over_time\((\{[^}]*\}[^[]*?) \| keep ([a-z_]+) \| unwrap \2 \| __error__="" \[\$__range\]\)\)/g)]
  return {
    top: fields(top), bottom: fields(bottom ?? ''), parts: 2 + more.length,
    records: [...new Set(sums.map(m => m[1]))], sums: sums.length,
    grouped: /\b(?:by|without) \(/.test(expr), counter: /claude_code_/.test(expr),
    guarded: (bottom ?? '').endsWith(' > 0)'),
  }
}
const KINDS = ['cache_creation_tokens', 'cache_read_tokens', 'input_tokens', 'output_tokens']

test("the prices and the ratio: cost a million tokens, cost a million output tokens, tokens read for each written, from the requests' own records", () => {
  const want = {
    16: { top: ['cost_usd'], bottom: KINDS, unit: 'currencyUSD', scale: '1000000 * ' },
    18: { top: ['cost_usd'], bottom: ['output_tokens'], unit: 'currencyUSD', scale: '1000000 * ' },
    19: { top: ['cache_creation_tokens', 'cache_read_tokens', 'input_tokens'], bottom: ['output_tokens'], unit: 'none', scale: '' },
  }
  for (const [id, w] of Object.entries(want)) {
    const p = usagePanel(Number(id))
    const r = ratioOf(p.queries[0].spec.expr)
    assert.deepEqual({ top: r.top, bottom: r.bottom, parts: r.parts, records: r.records, sums: r.sums, grouped: r.grouped, counter: r.counter, guarded: r.guarded },
      { top: w.top, bottom: w.bottom, parts: 2, records: [RECORDS], sums: w.top.length + w.bottom.length, grouped: false, counter: false, guarded: true }, p.title)
    assert.ok(p.queries[0].spec.expr.startsWith(w.scale), p.title)
    assert.equal(p.fieldConfig.defaults.unit, w.unit, p.title)
    assert.equal(p.queries[0].spec.queryType, 'instant')
  }
  assert.equal(usagePanel(19).fieldConfig.defaults.decimals, 0)
  // what a price means, on two made-up groups of different sizes: the whole's cost over the whole's
  // tokens, not the mean of each group's price
  const groups = [{ cost: 3, tokens: 1e6 }, { cost: 1, tokens: 3e6 }]
  const blended = 1e6 * groups.reduce((n, g) => n + g.cost, 0) / groups.reduce((n, g) => n + g.tokens, 0)
  assert.equal(blended, 1)
  assert.notEqual(blended, groups.reduce((n, g) => n + 1e6 * g.cost / g.tokens, 0) / groups.length)
  // planted, each alone: the tokens from the counter; a price a session; the cache reads left out
  const e16 = usagePanel(16).queries[0].spec.expr
  assert.equal(ratioOf(e16.replace(/\(\(\(sum\(sum_over_time.*\) > 0\)$/, '(sum(increase(claude_code_token_usage_tokens_total{instance=~"$machine"}[$__range] anchored)) > 0)')).counter, true)
  assert.equal(ratioOf(`avg(${e16.replaceAll('sum(sum_over_time', 'sum by (session_id) (sum_over_time')})`).grouped, true)
  assert.deepEqual(ratioOf(usagePanel(19).queries[0].spec.expr.replace(/ \+ \(sum\(sum_over_time\([^[]*keep cache_read_tokens[^[]*\[\$__range\]\)\) or vector\(0\)\)/, '')).top, ['cache_creation_tokens', 'input_tokens'])
})

// What Spend so far misses: a line a who, each the running total of that who's cost from the range's start.
function spendWrong(p) {
  const out = []
  const c = p.fieldConfig.defaults.custom
  if (c.drawStyle !== 'line') out.push(`${c.drawStyle}, not lines`)
  const ids = p.transformations.map(x => x.group)
  if (JSON.stringify(ids) !== JSON.stringify(['labelsToFields', 'calculateField', 'organize', 'merge', 'partitionByValues'])) out.push(`transformations ${ids.join(', ')}`)
  const calc = p.transformations.find(x => x.group === 'calculateField')?.options
  if (calc?.mode !== 'cumulativeFunctions' || calc.cumulative?.reducer !== 'sum' || calc.replaceFields !== false || calc.alias) out.push('not a running total of each who')
  const keep = p.transformations.find(x => x.group === 'organize')?.options.includeByName ?? {}
  if (JSON.stringify(Object.keys(keep).sort()) !== JSON.stringify(['Time', 'cumulative sum', 'who'])) out.push('keeps other than the time, who and the total')
  const split = p.transformations.find(x => x.group === 'partitionByValues')?.options
  if (JSON.stringify(split?.fields) !== '["who"]' || !split.naming?.asLabels) out.push('not a line a who')
  if (p.fieldConfig.defaults.displayName !== '${__field.labels.who}') out.push('a line not named by its who')
  return out
}
// The running total Grafana's cumulative sum makes of a frame's values (a missing point adds nothing).
const runningTotal = values => values.reduce((out, v) => [...out, (out.at(-1) ?? 0) + (v ?? 0)], [])

test('Spend so far is each who\'s cost added up from the range\'s start, and Spend an hour the cost in the hour before each point', () => {
  const p = usagePanel(10)
  assert.equal(p.queries[0].spec.expr, `sum by (who) (sum_over_time(${RECORDS} ${WHO} | keep who, cost_usd | unwrap cost_usd | __error__="" [$__interval]))`)
  assert.deepEqual(spendWrong(p), [])
  assert.equal(p.fieldConfig.defaults.custom.lineInterpolation, 'stepAfter')
  assert.equal(p.fieldConfig.defaults.unit, 'currencyUSD')
  // two made-up whos of different sizes: each line ends at that who's whole spend
  assert.deepEqual(runningTotal([0.5, null, 1.25]), [0.5, 0.5, 1.75])
  assert.deepEqual(runningTotal([2]), [2])
  // planted, each alone: bars; no running total; a name given to every line alike
  const plant = f => { const c = structuredClone(p); f(c); return spendWrong(c) }
  assert.deepEqual(plant(c => { c.fieldConfig.defaults.custom.drawStyle = 'bars' }), ['bars, not lines'])
  assert.deepEqual(plant(c => { c.transformations.find(x => x.group === 'calculateField').options.mode = 'reduceRow' }), ['not a running total of each who'])
  assert.deepEqual(plant(c => { c.transformations.find(x => x.group === 'calculateField').options.alias = 'spent' }), ['not a running total of each who'])
  assert.ok(plant(c => { c.transformations = [] }).includes('transformations '))
  // the hour: the same records and who, each point the hour before it
  const h = usagePanel(20)
  assert.equal(h.queries[0].spec.expr, p.queries[0].spec.expr.replace('[$__interval]', '[1h]'))
  assert.equal(h.queries[0].spec.legendFormat, '{{who}}')
  assert.equal(h.queryOptions.interval, '5m')
  assert.equal(h.fieldConfig.defaults.custom.drawStyle, 'line')
  // planted: a range other than an hour
  assert.notEqual(h.queries[0].spec.expr.replace('[1h]', '[30m]'), p.queries[0].spec.expr.replace('[$__interval]', '[1h]'))
})

// Cost by source read as Cost: its grouping and order taken out.
const sourceAsCost = expr => expr.replace(/^sort_desc\((.*)\)$/, '$1').replace('sum by (query_source) (', 'sum(').replace('| keep query_source, cost_usd', '| keep cost_usd')

test("Cost by source is Cost split by the request's own query_source, as sent", () => {
  const p = usagePanel(22)
  assert.equal(p.queries[0].spec.expr, `sort_desc(sum by (query_source) (sum_over_time(${RECORDS} | keep query_source, cost_usd | unwrap cost_usd | __error__="" [$__range])))`)
  assert.equal(sourceAsCost(p.queries[0].spec.expr), usagePanel(6).queries[0].spec.expr)
  assert.ok(!p.queries[0].spec.expr.includes('label_format'), 'the raw query_source, not who')
  assert.equal(p.transformations.find(x => x.group === 'organize').options.indexByName.query_source, 0)
  // planted: by WHO
  const byWho = p.queries[0].spec.expr.replace('| keep query_source', `${WHO} | keep who`).replace('by (query_source)', 'by (who)')
  assert.notEqual(sourceAsCost(byWho), usagePanel(6).queries[0].spec.expr)
})

// The three causes of avoidable spend, each read off its part of the text.
const CAUSES = ['context written again', 'agents failed or stopped', 'prompt suggestions']
function causesOf(expr) {
  const marks = [...expr.matchAll(/, "cause", "([^"]+)", "", ""\)/g)]
  let from = 0
  return marks.map(m => {
    const text = expr.slice(from, m.index)
    from = m.index + m[0].length
    return [m[1], text]
  })
}
function avoidWrong(expr) {
  const out = []
  const causes = causesOf(expr)
  if (JSON.stringify(causes.map(c => c[0])) !== JSON.stringify(CAUSES)) out.push(`causes ${causes.map(c => c[0])}`)
  const part = Object.fromEntries(causes)
  const zero = ` or (0 * sum(count_over_time(${RECORDS} [$__range])))`
  for (const [name, text] of causes) {
    if (!text.endsWith(zero)) out.push(`${name}: no 0 where requests exist`)
    if (!text.includes(`(${RECORDS} | `)) out.push(`${name}: not the records picked`)
    if (!/\| unwrap cost_usd \| __error__="" \[\$__range\]/.test(text)) out.push(`${name}: not their cost_usd`)
  }
  const cold = part[CAUSES[0]] ?? ''
  if (!cold.includes(`| query_source=~"${MAIN}" | agent_id="" |`)) out.push('context written again: not the main thread alone')
  if (!/\| cache_creation_tokens >= ?100000 \|/.test(cold)) out.push('context written again: not a write of 100,000 or more')
  if (!cold.includes('| label_format cold=`{{if lt (add .cache_read_tokens 0) (add .cache_creation_tokens 0)}}yes{{end}}` | cold="yes" |')) out.push('context written again: not read less than written')
  const agents = part[CAUSES[1]] ?? ''
  if (!/sum_over_time\(\{[^}]*\}[^[]*\| agent_id!="" \|/.test(agents)) out.push('agents: the main thread\'s requests too')
  // a suggestion is the third cause's, whoever asked it, so an agent's own suggestion is not counted twice
  if (!/sum_over_time\(\{[^}]*\}[^[]*\| query_source!="prompt_suggestion" \|/.test(agents)) out.push('agents: prompt suggestions too')
  // an agent's newest record, not its first: its newest failed or stopped record is its newest record
  if (!/max by \(agent_id\) \(max_over_time\(\{service_name="skyggn"[^[]*\| state=~"failed\|stopped" \| unwrap observed_timestamp \| __error__="" \[\$__range\]\)\) >= max by \(agent_id\) \(max_over_time\(\{service_name="skyggn"[^[]*\| event_name="agent"[^[]*\| unwrap observed_timestamp \| __error__="" \[\$__range\]\)\)/.test(agents)) out.push('agents: not by their newest record')
  if (!(part[CAUSES[2]] ?? '').includes('| query_source="prompt_suggestion" |')) out.push('suggestions: not the prompt_suggestion requests')
  return out
}

test('Avoidable spend names three causes in money: a context written again by the main thread, agents that ended failed or stopped, prompt suggestions', () => {
  const p = usagePanel(23)
  assert.equal(p.kind, 'bargauge')
  assert.deepEqual(avoidWrong(p.queries[0].spec.expr), [])
  assert.equal(p.transformations.find(x => x.group === 'organize').options.indexByName.cause, 0)
  // no request under two causes: the first is the requests of no agent, the second those of an
  // agent; the first's main thread is never a suggestion; the second leaves suggestions to the third
  assert.ok(!new RegExp(`^(?:${MAIN})$`).test('prompt_suggestion'))
  assert.match(p.description, /each request under one/)
  // planted, each alone: a cause counted twice (the first takes agents' requests); failed agents read
  // from their first record; a cause with no 0; written again read as any big write
  const e = p.queries[0].spec.expr
  assert.deepEqual(avoidWrong(e.replace('| query_source=~"sdk|repl_main_thread.*" | agent_id="" |', '| query_source=~"sdk|repl_main_thread.*" |')), ['context written again: not the main thread alone'])
  assert.deepEqual(avoidWrong(e.replace('max by (agent_id) (max_over_time({service_name="skyggn", service_instance_id=~"$machine"} | event_name="agent" | session_id=~"$session" | session_id!~"$sample" | state=~"failed|stopped"', 'max by (agent_id) (min_over_time({service_name="skyggn", service_instance_id=~"$machine"} | event_name="agent" | session_id=~"$session" | session_id!~"$sample" | state=~"failed|stopped"')), ['agents: not by their newest record'])
  assert.deepEqual(avoidWrong(e.replace(` or (0 * sum(count_over_time(${RECORDS} [$__range]))), "cause", "prompt suggestions"`, '), "cause", "prompt suggestions"')), ['prompt suggestions: no 0 where requests exist'])
  assert.deepEqual(avoidWrong(e.replace('| cache_creation_tokens >= 100000 | label_format cold', '| cache_creation_tokens >= 10000 | label_format cold')), ['context written again: not a write of 100,000 or more'])
  assert.deepEqual(avoidWrong(e.replace(' | cold="yes"', '')), ['context written again: not read less than written'])
  // planted: an agent's prompt suggestion counted under its agent as well (two causes, one request)
  assert.deepEqual(avoidWrong(e.replace(' | query_source!="prompt_suggestion"', '')), ['agents: prompt suggestions too'])
  // valid: the same filter after another one of the agent's requests stays one cause each
  assert.deepEqual(avoidWrong(e.replace('| agent_id!="" | query_source!="prompt_suggestion" |', '| query_source!="prompt_suggestion" | agent_id!="" |')), [])
})

test('Model and effort: cost and requests by model, effort and who asked', () => {
  const p = usagePanel(21)
  assert.deepEqual(p.queries.map(t => [t.refId, t.spec.expr, t.spec.queryType]), [
    ['A', `sum by (model, effort, who) (sum_over_time(${RECORDS} ${WHO} | keep model, effort, who, cost_usd | unwrap cost_usd | __error__="" [$__range]))`, 'instant'],
    ['B', `sum by (model, effort, who) (count_over_time(${RECORDS} ${WHO} | keep model, effort, who [$__range]))`, 'instant'],
  ])
  assert.deepEqual(columns(p), ['Model', 'Effort', 'Who', 'Cost', 'Requests'])
  // planted: effort dropped
  const c = structuredClone(p)
  delete c.transformations.at(-1).options.indexByName.effort
  assert.ok(!columns(c).includes('Effort'))
})

test('Big cache writes lists each request that wrote 100,000 tokens or more, largest first, with its thread cut to first eights', () => {
  const p = usagePanel(24)
  const t = p.queries[0]
  assert.equal(t.spec.expr, `${RECORDS} | cache_creation_tokens >= 100000 | __error__="" ${WHO} | label_format session=\`{{substr 0 8 .session_id}}\`, agent=\`{{substr 0 8 .agent_id}}\``)
  assert.deepEqual([t.spec.queryType, t.spec.maxLines, t.spec.direction], ['range', 1000, 'backward'])
  assert.deepEqual(columns(p), ['Time', 'Session', 'Who', 'Agent', 'Written', 'Read', 'Cost'])
  // largest first, in the transformations and the arrow alike
  const sort = p.transformations.find(x => x.group === 'sortBy').options.sort[0]
  assert.deepEqual(sort, { field: 'cache_creation_tokens', desc: true })
  assert.equal(p.transformations.at(-1).options.renameByName.cache_creation_tokens, 'Written')
  // planted: sorted by time
  assert.notDeepEqual({ field: 'event_timestamp', desc: true }, sort)
})

// A run's cost and its cost an agent, as the table makes them, row by row.
function runsWrong(p) {
  const out = []
  const [a, b, z] = p.queries
  if (!a.spec.expr.startsWith('{service_name="skyggn", service_instance_id=~"$machine"} | event_name="workflow" | session_id=~"$session" | session_id!~"$sample"')) out.push('not the workflow records')
  if (b.spec.expr !== `sum by (workflow_run_id) (sum_over_time(${RECORDS} | workflow_run_id!="" | keep workflow_run_id, cost_usd | unwrap cost_usd | __error__="" [$__range]))`) out.push('not each run\'s cost by its run id')
  if (z.refId !== 'Z') out.push('no Z')
  if (p.transformations.find(x => x.group === 'joinByField')?.options.byField !== 'workflow_run_id') out.push('cost joined to another key than the run id')
  const calc = p.transformations.find(x => x.group === 'calculateField')?.options
  if (calc?.mode !== 'binary' || calc.binary.left !== 'Value #B' || calc.binary.operator !== '/' || calc.binary.right !== 'agents (last)') out.push('an agent\'s cost not the run\'s over its own agents')
  return out
}
// Grafana's binary calculation on rows: a field's value, or a number, per row.
const binaryRows = (b, rows) => rows.map(r => {
  const v = x => (x in r ? r[x] : Number(x))
  return { '+': (l, k) => l + k, '-': (l, k) => l - k, '*': (l, k) => l * k, '/': (l, k) => l / k }[b.operator](v(b.left), v(b.right))
})

test('Workflow runs on usage: each run\'s newest record, its cost from the requests that carry its run id, and its cost an agent', () => {
  const p = usagePanel(26)
  assert.deepEqual(runsWrong(p), [])
  assert.deepEqual(columns(p), ['Name', 'State', 'Agents', 'Cost', 'An agent', 'Tokens', 'Time'])
  assert.ok(p.queries[0].spec.expr.endsWith(` | label_format ${FALLBACK.workflow_name}`))
  // two made-up runs of different sizes: each its own cost over its own agents
  const rows = [{ 'Value #B': 6, 'agents (last)': 3 }, { 'Value #B': 1, 'agents (last)': 2 }]
  const calc = p.transformations.find(x => x.group === 'calculateField').options.binary
  assert.deepEqual(binaryRows(calc, rows), [2, 0.5])
  // planted: over every run's agents (a fixed whole); joined by name; the cost of every request
  assert.notDeepEqual(binaryRows({ ...calc, right: '5' }, rows), [2, 0.5])
  const plant = f => { const c = structuredClone(p); f(c); return runsWrong(c) }
  assert.deepEqual(plant(c => { c.transformations.find(x => x.group === 'calculateField').options.binary.right = '5' }), ['an agent\'s cost not the run\'s over its own agents'])
  assert.deepEqual(plant(c => { c.transformations.find(x => x.group === 'joinByField').options.byField = 'workflow_name (last)' }), ['cost joined to another key than the run id'])
  assert.deepEqual(plant(c => { c.queries[1].spec.expr = c.queries[1].spec.expr.replace(' | workflow_run_id!=""', '') }), ['not each run\'s cost by its run id'])
})

// Each read of the Run box on the session dashboard but the run timeline's own filter (panel 7 A):
// anywhere else a typed run would be read raw (a typed regex sign matching other runs) or narrow a
// panel the box does not say it narrows.
function runReadsWrong(d) {
  const c = structuredClone(d)
  const timeline = d.name === 'skyggn-session' ? c.spec.elements['panel-7']?.spec.data.spec.queries.find(q => q.spec.refId === 'A')?.spec.query.spec : undefined
  if (timeline) timeline.expr = timeline.expr.replace(RUN_READ, '')
  const out = []
  const walk = (x, at) => {
    if (typeof x === 'string') { for (const m of x.match(RUN_READ) ?? []) out.push(`${at}: reads ${m}`) } else if (Array.isArray(x)) x.forEach((y, i) => walk(y, `${at}[${i}]`))
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) walk(v, `${at}.${k}`)
  }
  walk(c, d.name)
  return out
}

test("the session's Workflow runs open a run alone, Run is a box that starts empty, and Requests show each request's effort", () => {
  const d = byUid('skyggn-session')
  // the Run box is read by the run timeline's filter alone, on the session dashboard and on the two others
  for (const { d: any } of all()) assert.deepEqual(runReadsWrong(any), [], any.name)
  // planted, each alone, each spelling: the Run box read on Workflow runs, on the timeline's own B,
  // in a link, in a description
  const reads = f => { const c = structuredClone(d); f(c); return runReadsWrong(c).map(w => w.replace(/^.*: /, '')) }
  const runsA = c => elementOf(c, 10).data.spec.queries[0].spec.query
  assert.deepEqual(reads(c => { runsA(c).spec.expr = runsA(c).spec.expr.replace(' | session_id!~"$sample"', ' | session_id!~"$sample" | workflow_run_id=~"$run.*"') }), ['reads $run'])
  assert.deepEqual(reads(c => { runsA(c).spec.expr = runsA(c).spec.expr.replace(' | session_id!~"$sample"', ' | session_id!~"$sample" | workflow_run_id=~"${run}.*"') }), ['reads ${run'])
  assert.deepEqual(reads(c => { runsA(c).spec.expr = runsA(c).spec.expr.replace(' | session_id!~"$sample"', ' | session_id!~"$sample" | workflow_run_id=~`${run:regex}.*`') }), ['reads ${run'])
  assert.deepEqual(reads(c => { runsA(c).spec.expr = runsA(c).spec.expr.replace(' | session_id!~"$sample"', ' | session_id!~"$sample" | workflow_run_id=~"[[run]].*"') }), ['reads [[run'])
  assert.deepEqual(reads(c => { const b = elementOf(c, 7).data.spec.queries[1].spec.query; b.spec.expr = b.spec.expr.replace(' | agent_id!=""', ' | agent_id!="" | workflow_run_id=~"$run.*"') }), ['reads $run'])
  assert.deepEqual(reads(c => { c.spec.links[0].url += '&var-run=${run}' }), ['reads ${run'])
  assert.deepEqual(reads(c => { elementOf(c, 10).description += ' Narrowed to [[run:regex]].' }), ['reads [[run'])
  // on another dashboard the timeline's place is no exemption
  const overview = structuredClone(byUid('skyggn-overview'))
  elementOf(overview, 7).data.spec.queries[0].spec.query.spec.expr += ' | x=~"$run"'
  assert.deepEqual(runReadsWrong(overview).map(w => w.replace(/^.*: /, '')), ['reads $run'])
  // valid: a run's id written into a link from a row, the variable's own name, a word with run in it
  assert.deepEqual(reads(c => { c.spec.links[0].url += '&var-run=${__data.fields.workflow_run_id}' }), [])
  assert.deepEqual(reads(c => { runsA(c).spec.expr = runsA(c).spec.expr.replace(' | session_id!~"$sample"', ' | session_id!~"$sample" | workflow_run_id=~"$running.*"') }), [])
  const runs = panel('skyggn-session', 'Workflow runs')
  const link = runs.fieldConfig.overrides.find(o => o.matcher.options === 'Name' && o.properties.some(x => x.id === 'links')).properties.find(x => x.id === 'links').value[0]
  assert.ok(link.url.startsWith('/d/skyggn-session?var-session=${session}&var-run=${__data.fields.workflow_run_id}&'), link.url)
  assert.deepEqual(linkWrong(link.url), [])
  // the run id is in the frame for the link, and hidden
  assert.ok(!runs.transformations.find(x => x.group === 'organize' && x.filter?.options !== 'Z').options.excludeByName.workflow_run_id)
  assert.ok(!columns(runs).includes('workflow_run_id'))
  const run = varOf(d, 'run')
  assert.deepEqual([run.kind, run.spec.label, run.spec.query, run.spec.current], ['TextVariable', 'Run', '', { text: '', value: '' }])
  const req = panel('skyggn-session', 'Requests')
  const cols = columns(req)
  assert.equal(cols[cols.indexOf('Model') + 1], 'Effort')
  // an agent of no skyggn record named by its id's first eight, in both tables beside the bars
  for (const title of ['Requests', 'Tool results']) assert.ok(panel('skyggn-session', title).queries.find(t => t.refId === 'B').spec.expr.endsWith('"agent_name", "$1", "agent_id", "(.{8}).*")'), title)
  // what the cut makes of an id
  assert.equal(/^(?:(.{8}).*)$/.exec('a1b2c3d4-0000-4000-8000-00000000000a')?.[1], 'a1b2c3d4')
})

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
