// What the Grafana check asks of its stack, and how it reads Grafana's answers. The parts with
// no process or network in them, so a spec can test them directly.
import { WORKER } from './agents.mjs'
import { panelsOf, variablesOf } from './dashboard-files.mjs'
import { exportKeys } from './grafana.mjs'
import { MACHINE_SERVICE, gpuBody } from './grafana-gpu.mjs'

// What the fake model names the things it starts, so the records can be found by them.
export const NAMES = {
  agent: 'grafana worker',
  failing: 'grafana failing worker',
  workflow: 'grafana-flow',
  labeled: 'grafana labeled',
  shell: 'grafana shell',
}

// A word only the workflow agents' prompts hold. Claude Code names an agent given no label by
// its prompt's first 60 characters, so this word is in that name: no skyggn record may hold it.
export const ASKED = 'SKYGGN-ASKED'

// What each fake worker reports when it ends, two lines of it. With otlpReports on, the
// worker's newest record must carry it whole as `found`.
export const reportOf = who => `report from ${who}: the notes hold three items\nall of them in order`

// The workflow the fake model launches: two agents whose prompts hold ASKED early on, `one`
// given no label and `two` a label of its own, which must still go out.
export function workflowScript() {
  const prompt = who => `${WORKER} ${who} ${ASKED} customer acme: read the notes in the shared folder and say what they hold`
  return [
    `export const meta = { name: '${NAMES.workflow}', description: 'Two fake workers' }`,
    `await parallel([() => agent('${prompt('one')}'), () => agent('${prompt('two')}', { label: '${NAMES.labeled}' })])`,
  ].join('\n')
}

// The throwaway session's settings: what `on --reports` writes, pointed at the check's own
// stack, with export intervals short enough that a session of a minute or two sends everything.
export function settingsFor(otlpHttpPort, { identity = 'drop' } = {}) {
  const settings = {}
  for (const { path, value } of exportKeys(otlpHttpPort, { reports: true, identity })) {
    let at = settings
    for (const key of path.slice(0, -1)) at = at[key] ??= {}
    at[path.at(-1)] = value
  }
  Object.assign(settings.env, {
    OTEL_METRIC_EXPORT_INTERVAL: '2000',
    OTEL_LOGS_EXPORT_INTERVAL: '1000',
    OTEL_TRACES_EXPORT_INTERVAL: '1000',
    OTEL_BSP_SCHEDULE_DELAY: '1000',
  })
  return settings
}

// Where the check moves the session's shell, with a `cd` in a Bash call, before it reloads the
// mod: a folder of the repo, so the move holds, whose name is not the project's.
export const MOVED_TO = 'mod'

// Whether the answer to the move's Bash call printed a folder that ends with `/` and `folder`. The
// answer is text or a list of blocks; each line is read alone, so a folder under it, or one whose
// name only begins with it, is not the move.
export function movedInto(content, folder) {
  const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map(b => (typeof b?.text === 'string' ? b.text : '')).join('\n') : ''
  return text.split('\n').some(line => line.trim().endsWith(`/${folder}`))
}

// The throwaway settings once more, with one option changed: written while the session runs, it
// loads the mod again within about a second, as /reload-plugins does in a thread.
export function reloadSettings(settings) {
  const options = { ...settings.pluginConfigs.skyggn.options, refreshSeconds: 6 }
  return { ...settings, pluginConfigs: { ...settings.pluginConfigs, skyggn: { ...settings.pluginConfigs.skyggn, options } } }
}

// Whether loopback is the only network there is, by the names of the interfaces: `lo` on Linux, `lo0`
// on a Mac.
export const onlyLoopback = (names, platform = process.platform) => names.every(n => n === (platform === 'darwin' ? 'lo0' : 'lo'))

// What a reload after the shell moved must leave: the session's record as it first went, naming
// the folder the session was opened in, and every record, those sent after the reload among them,
// under that project. One line per thing wrong, none when all is so.
export function reloadWrong(records, project, reloadedAt) {
  const elsewhere = [...new Set(records.filter(r => r.project !== project).map(r => r.project))]
  return [
    ...records.filter(r => r.event_name === 'session' && !String(r.session_pick).includes(` ${project} | `)).map(r => `the session record's session_pick reads ${JSON.stringify(r.session_pick)}, not under the project ${project}`),
    elsewhere.length ? `skyggn's records name the project ${elsewhere.map(p => (p === undefined ? 'none' : JSON.stringify(p))).join(', ')} beside ${project}` : '',
    records.some(r => r.at > reloadedAt) ? '' : 'no record was sent after the reload',
  ].filter(Boolean)
}

// How many rows a query's answer holds, over all its frames.
export const rowsOf = result => (result?.frames ?? []).reduce((n, frame) => n + (frame.data?.values?.[0]?.length ?? 0), 0)

// The records of a Loki log query, oldest first: each one's labels and structured metadata,
// with `at`, its time in milliseconds.
export function recordsOf(result) {
  const out = []
  for (const frame of result?.frames ?? []) {
    const names = frame.schema?.fields?.map(f => f.name) ?? []
    const labels = frame.data?.values?.[names.indexOf('labels')] ?? []
    const times = frame.data?.values?.[names.indexOf('Time')] ?? []
    labels.forEach((l, i) => out.push({ ...(typeof l === 'string' ? JSON.parse(l) : l), at: times[i] }))
  }
  return out.sort((a, b) => a.at - b.at)
}

// The newest record of each subject, by the key that names it. Each record is a whole snapshot.
export function newest(records, key) {
  const by = new Map()
  for (const r of records) if (r[key] !== undefined) by.set(r[key], r)
  return [...by.values()]
}

// The uid of each store the local stack provisions, by its type (grafana/conf/provisioning/
// datasources/datasources.yaml; grafana-stack.spec holds that file to these). The check asks its stack
// through them alone, and a dashboard's data source variable of a type resolves to its store here.
export const LOCAL_UIDS = { prometheus: 'skyggn-prometheus', loki: 'skyggn-loki', tempo: 'skyggn-tempo' }

// A value written in Grafana's regex format (`${name:regex}`), as Grafana 13.3.1 writes a value
// typed or picked: a backslash before each of \ ^ $ * + ? . ( ) | [ ] { } /, so the value matches
// itself alone; empty stays empty.
export const regexFormat = value => String(value).replace(/[\\^$*+?.()|[\]{}/]/g, '\\$&')

// A variable as Grafana reads it in a query: `$name`, `${name}`, or `${name:regex}` for a value
// the check fills with a plain value. The All value (`.*`) in the regex format, any other format and
// the `[[name]]` spelling are not filled, since the check does not model how Grafana writes them, so
// `unfilled` names them.
const VARIABLE = /\$\{(\w+)(:regex)?\}|\$(\w+)/g
const sub = (text, vars) => text.replace(VARIABLE, (all, braced, regex, bare) => {
  const name = braced ?? bare
  if (!Object.hasOwn(vars, name)) return all
  if (!regex) return vars[name]
  return vars[name] === '.*' ? all : regexFormat(vars[name])
})

// A dashboard's data source pickers, each by the uid of the one local store of its plugin: what
// Grafana picks for a picker whose current value names no store it has. `dashboard` is a board as
// scripts/lib/dashboard-files.mjs reads it.
export const localSources = dashboard => Object.fromEntries(variablesOf(dashboard)
  .filter(v => v.kind === 'DatasourceVariable' && Object.hasOwn(LOCAL_UIDS, v.spec.pluginId)).map(v => [v.name, LOCAL_UIDS[v.spec.pluginId]]))

// A panel's query (one of the reader's `queries`) as the page sends it to /api/ds/query: its own
// spec, its ref, and its data source as `{ type, uid }`, the type its group and the uid the name v2
// gives it, which is a uid or a picker (`${logs}`), filled by `fill`.
export const requestOf = q => ({ ...q.spec, refId: q.refId, datasource: { type: q.group, uid: q.datasource?.name } })

// Fills the dashboards' variables into a request's query, as Grafana does before it sends one, and a
// request's data source written as a picker of the dashboard (`${logs}`) with that store's local
// uid. A fixed uid stays as it is; Grafana's own (`$__range` and the like) and a capture (`$1`) too.
export function fill(target, vars, dashboard) {
  const text = key => (typeof target[key] === 'string' ? { [key]: sub(target[key], vars) } : {})
  const ds = target.datasource
  const uid = typeof ds?.uid === 'string' ? sub(ds.uid, localSources(dashboard)) : undefined
  return { ...target, ...text('expr'), ...text('query'), ...(uid !== undefined && uid !== ds.uid ? { datasource: { ...ds, uid } } : {}) }
}

// Every variable still in a filled target, in its query or its data source, as written: one the
// dashboard does not define, or one written in a spelling `fill` does not take. Grafana's own
// (a name that starts with two underscores: `$__range`, `$__interval`, `$__rate_interval`, ...)
// and a capture reference (a name of digits: `$1`, `${1}`) are not variables of the dashboard.
const LEFT = /\$\{([\w.]+)(?::[^}]*)?\}|\$(\w+)|\[\[([\w.]+)(?::[^\]]*)?\]\]/g
export function unfilled(target) {
  const texts = [target.expr, target.query, target.datasource?.uid].filter(t => typeof t === 'string')
  const ours = name => !name.startsWith('__') && !/^\d+$/.test(name)
  return [...new Set(texts.flatMap(t => [...t.matchAll(LEFT)].filter(m => ours(m[1] ?? m[2] ?? m[3])).map(m => m[0])))]
}

// The session picker: a Prometheus query variable whose query_result asks, at the end of the
// dashboard's range, every session with a point of skyggn_session_info in that range, once, under its
// newest point; how each answer splits into the text shown and the session's id; and its sort
// (`disabled`: the answer's own order, newest point first; `alphabeticalDesc`: by text, descending).
// Its data source, written as a picker of the dashboard, is resolved to the local store; a fixed uid
// stays.
export function pickerOf(dashboard) {
  const v = variablesOf(dashboard).find(x => x.name === 'session')
  if (v?.kind !== 'QueryVariable' || !v.query) throw new Error(`${dashboard?.name ?? 'the dashboard'} has no session picker that asks a query`)
  return { uid: sub(String(v.query.datasource?.name ?? ''), localSources(dashboard)), query: String(v.query.spec.query ?? '').replace(/^query_result\((.+)\)\s*$/, '$1'), regex: new RegExp(String(v.spec.regex ?? '').replace(/^\/|\/$/g, '')), sort: v.spec.sort }
}

// What the page sends Grafana for the picker as it opens on a range (ms): the variables filled
// in as Grafana fills them (the sample hidden, every machine, the range in whole seconds) and an
// instant query at the range's end, rounded up to the second, POSTed to the datasource's resource.
// `unfilled` lists what is still a variable in the query or the uid: the check does not send it.
export function pickerRequest(picker, from, to) {
  const range = Math.round((to - from) / 1000)
  const query = fill({ expr: picker.query }, { ...SAMPLE_HIDDEN, ...ALL_MACHINES, __range: `${range}s`, __range_s: String(range) }).expr
  return {
    path: `/api/datasources/uid/${picker.uid}/resources/api/v1/query`,
    body: new URLSearchParams({ query, time: String(Math.ceil(to / 1000)) }),
    unfilled: unfilled({ expr: query, datasource: { uid: picker.uid } }),
  }
}

// What Prometheus answers to the picker's query for a point of skyggn_session_info: the two labels
// it keeps, `pick` (the point's session_pick where it was sent, else its session_id) and session_id.
export const pickerSeries = labels => ({ pick: labels.session_pick || labels.session_id, session_id: labels.session_id })

// The text Grafana 13's Prometheus variable makes of one series of a query_result answer: the
// metric's name, its labels in the order the answer holds them, the value and the time in ms.
export function seriesText({ metric, value }) {
  const { __name__ = '', ...labels } = metric
  return `${__name__}{${Object.entries(labels).map(([k, v]) => `${k}="${v}"`).join(',')}} ${value[1]} ${value[0] * 1000}`
}

// What the picker offers for the series Prometheus answered, in the order it shows them, as
// Grafana 13 makes them: the regex splits each series' text, a session id is kept once, at its
// first, then the sort (`disabled` keeps the answer's order). `pick` is the series' pick label (its
// session_pick where a series has no pick), to hold it to a record's. A sort the check does not model
// stops it, rather than be read as the answer's order.
export const SORTS = ['disabled', 'alphabeticalDesc']
export function offeredBy(picker, result) {
  if (![...SORTS, undefined].includes(picker.sort)) throw new Error(`the session picker's sort ${JSON.stringify(picker.sort)} is not one the check models (${SORTS.join(' or ')})`)
  const seen = new Set()
  const options = (result ?? []).map(series => ({ pick: series.metric.pick ?? series.metric.session_pick, ...(picker.regex.exec(seriesText(series))?.groups ?? {}) }))
    .filter(o => o.value && !seen.has(o.value) && seen.add(o.value))
  if (picker.sort === 'alphabeticalDesc') options.sort((a, b) => (a.text < b.text ? 1 : a.text > b.text ? -1 : 0))
  return options
}

// What the session's own points must hold, from the series Prometheus holds of its id: one
// series, under the pick, project and start its records carry, with the mod's name for them.
// One line per thing wrong, none when all is so.
export function pointWrong(result, own) {
  if (!own) return ['no session record to hold the points to']
  const series = (result ?? []).map(s => s.metric)
  if (!series.length) return [`Prometheus holds no skyggn_session_info of ${own.session_id}`]
  return [
    series.length !== 1 ? `${series.length} series of skyggn_session_info for one session, not 1: ${series.map(m => m.session_pick).join(', ')}` : '',
    ...series.flatMap(m => [
      m.__name__ !== undefined && m.__name__ !== 'skyggn_session_info' ? `the point is named ${m.__name__}` : '',
      m.service_name !== 'skyggn' ? `the point's service_name reads ${JSON.stringify(m.service_name)}, not skyggn` : '',
      m.session_pick !== own.session_pick ? `the point's session_pick reads ${JSON.stringify(m.session_pick)}, not its records' "${own.session_pick}"` : '',
      m.project !== own.project ? `the point's project reads ${JSON.stringify(m.project)}, not its records' ${JSON.stringify(own.project)}` : '',
      m.session_started_at !== own.session_started_at ? `the point's session_started_at reads ${JSON.stringify(m.session_started_at)}, not its records' ${JSON.stringify(own.session_started_at)}` : '',
    ]),
  ].filter(Boolean)
}

// Whether the picker offers a session by the pick its own record sent: '' when it does.
export function pickMissing(options, session, pick) {
  if (!pick) return `the session record of ${session} has no session_pick`
  const got = options.find(o => o.value === session)
  if (!got) return `the session picker does not offer ${session} (it offers ${options.length}: ${options.map(o => o.pick).join(', ') || 'none'})`
  if (got.pick !== pick) return `the session picker offers ${session} as "${got.pick}", not by its record's "${pick}"`
  return ''
}

// What every one of skyggn's records must carry to name its session alone: the session's pick
// and start as its own record has them. One line per thing wrong, none when all is so.
export function factsMissing(records) {
  const own = records.find(r => r.event_name === 'session')
  if (!own) return ['no session record to hold the others to']
  const others = records.filter(r => r.event_name !== 'session')
  return [
    others.length ? '' : 'no record other than the session\'s own',
    own.session_started_at !== own.started_at ? `the session record's session_started_at reads ${JSON.stringify(own.session_started_at)}, not its started_at ${JSON.stringify(own.started_at)}` : '',
    ...others.filter(r => r.session_pick !== own.session_pick).map(r => `a ${r.event_name} record at ${r.at} carries session_pick ${JSON.stringify(r.session_pick)}, not the session's "${own.session_pick}"`),
    ...others.filter(r => r.session_started_at !== own.started_at).map(r => `a ${r.event_name} record at ${r.at} carries session_started_at ${JSON.stringify(r.session_started_at)}, not the session's ${own.started_at}`),
  ].filter(Boolean)
}

// The check's stack's environment, from the one it runs in: the person's per-port variables would
// point it at their own stack's ports, so of the SKYGGN_GRAFANA_ ones only the cache, the config
// file (what `up` reads the retention from) and the settings file go through, and the offset is
// the check's own unless set.
export function stackEnvOf(env, cache) {
  const out = Object.fromEntries(Object.entries(env).filter(([k]) => !k.startsWith('SKYGGN_GRAFANA_')))
  out.SKYGGN_GRAFANA_OFFSET = env.SKYGGN_GRAFANA_OFFSET || '12000'
  out.SKYGGN_GRAFANA_CACHE = cache
  for (const k of ['SKYGGN_GRAFANA_CONFIG', 'SKYGGN_GRAFANA_SETTINGS']) if (env[k]) out[k] = env[k]
  return out
}

// The dashboards' `sample` variable as they open: the sample session hidden. The check fills it
// so, since a real session's panels must fill without the sample's help.
export const SAMPLE_HIDDEN = { sample: 'sample-.*' }

// The Machine picker as the dashboards open: All, which matches a series with no machine label too.
export const ALL_MACHINES = { machine: '.*' }

// The session dashboard's Run box as it opens: empty, so every agent is drawn.
export const NO_RUN = { run: '' }

// Every variable the check fills, as the dashboards open on one session: the session named, the
// sample hidden, every machine, no run.
export const openVars = session => ({ ...SAMPLE_HIDDEN, ...ALL_MACHINES, ...NO_RUN, session })

// Every query of every panel of a dashboard (a board, every panel the layout places) as it opens on
// one session, as the page sends it (`requestOf`; the reader refuses a hidden query, which the page
// would not send): its variables filled and its data source resolved
// to the local store. `vars` are the values filled, those of a dashboard opened on the session unless
// given. A variable still left in one is named by `unfilled`, and the check does not send that query.
export const targetsOf = (dashboard, session, vars = openVars(session)) =>
  panelsOf(dashboard).flatMap(panel => panel.queries.map(q => ({
    id: panel.id,
    panel: panel.title,
    target: fill(requestOf(q), vars, dashboard),
  })))

// Whether a query holds a branch that answers a figure of its own, whatever the records it reads:
// an `or` (with or without `on(…)` or `ignoring(…)`) whose other side multiplies by 0 or NaN, holds
// `vector(n)` (a zero, or the probe that answers only with no session chosen), or holds `absent(…)` or
// `absent_over_time(…)` (a 1 exactly where the records are missing). Such a target has a row
// wherever its other side does, so its rows show nothing of the records it is for; only a figure
// above 0 does. Quoted text and templates are left out, and the words are read in any case.
const CONSTANT = /(?:^|[^\w.])(?:0|NaN)\s*\*|\*\s*(?:0|NaN)(?![\w.])|\bvector\s*\(\s*[-+]?[\d.]+\s*\)|\babsent(?:_over_time)?\s*\(/i
export function answersAlone(text) {
  const bare = String(text ?? '').replace(/"(?:[^"\\]|\\.)*"|`[^`]*`|'(?:[^'\\]|\\.)*'/g, '""')
  for (const m of bare.matchAll(/\bor\b/gi)) {
    // the other side: from after the `or` to where its own bracket closes, or the text ends
    let depth = 0
    let end = bare.length
    for (let i = m.index + 2; i < bare.length; i++) {
      if (bare[i] === '(') depth++
      else if (bare[i] === ')' && --depth < 0) { end = i; break } else if (bare[i] === ',' && depth === 0) { end = i; break }
    }
    if (CONSTANT.test(bare.slice(m.index + 2, end))) return true
  }
  return false
}

// The panels a real session with skyggn's records on must fill, by dashboard, id and title, each
// with the targets (by ref) that must each have rows: a panel whose other targets answer would hide
// one that does not, so each target named is held on its own. A target that `answersAlone` must also
// add up to more than 0. A panel is found by its id, so a figure never stands in for a table of the
// same title, and its title must still be the one named, so a panel renamed or replaced is caught
// rather than let off. A Z, which answers only when skyggn sent nothing at all, is never named.
export const MUST_HAVE_DATA = {
  'skyggn-overview': [
    [1, 'Sessions', ['A']], [2, 'Agents', ['A']], [3, 'Workflow runs', ['A']],
    // the failing worker's newest record says failed: one
    [4, 'Failed agents', ['A']],
    [6, 'Cost at API prices', ['A']], [5, 'All tokens', ['A']],
    [17, 'Agents at work', ['A']], [18, 'Agent tokens', ['A']], [7, 'Tokens by type', ['A']], [8, 'Cost by model', ['A']],
    // start, project, agents, failed, tokens, last, the start and end its link opens on, and cost
    [9, 'Sessions', ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']],
    [15, 'Workflows', ['A']], [16, 'Agent types', ['A']],
    // the agents' records and the cost of their requests
    [10, 'Agents', ['A', 'B']], [11, 'Workflow runs', ['A']], [12, 'Background tasks', ['A']],
    // calls and time; failed calls (B) answer 0 where none failed, and none does
    [13, 'Tools', ['A', 'C']], [14, 'Failures', ['A']],
    // the machine's own figures, on by default with every stack: memory used and available (a
    // machine with no swap may send none), and the three load averages
    [19, 'Memory', ['A', 'B']], [20, 'Load', ['A', 'B', 'C']],
  ],
  'skyggn-session': [
    [1, 'Project', ['A']], [2, 'Started', ['A']], [3, 'Agents', ['A']], [4, 'Failed agents', ['A']], [6, 'Cost at API prices', ['A']], [5, 'All tokens', ['A']],
    // the agents' records (A), each row's cost from their requests (B): A alone draws the rows
    [7, 'Agents over time', ['A', 'B']], [8, 'Agents', ['A', 'B']], [10, 'Workflow runs', ['A']], [9, 'Cost by agent', ['A']], [11, 'Background tasks', ['A']],
    // the records, and the names of the agents that sent them
    [12, 'Requests', ['A', 'B']], [13, 'Tool results', ['A', 'B']], [15, 'Failures', ['A']],
  ],
  // the engine's input and output tokens and its cost, which every answer of the fake model has, and
  // skyggn's agent and workflow records; no cache is read or written (MAY_BE_EMPTY says why)
  'skyggn-usage': [
    [6, 'Cost at API prices', ['A']], [5, 'All tokens', ['A']], [15, 'In the figures', ['A', 'B']], [16, 'Per M tokens', ['A']], [18, 'Per M output', ['A']],
    [19, 'Read per written', ['A']],
    // output (C) and input (D); the cache's two kinds may not be sent at all
    [3, 'Tokens by kind', ['C', 'D']], [4, 'Token share', ['C', 'D']],
    [10, 'Spend so far', ['A']], [20, 'Spend an hour', ['A']], [11, 'Cost by model', ['A']],
    [22, 'Cost by source', ['A']], [21, 'Model and effort', ['A', 'B']],
    // the agents' records (A) and the cost of their requests (B); the runs' records and theirs
    [12, 'Workflows', ['A']], [26, 'Workflow runs', ['A', 'B']], [13, 'Agents', ['A', 'B']],
  ],
  // words alone: asked nothing, so nothing is needed of it
  'skyggn-start': [],
}

// The panels that session may leave empty, each with why. Every panel of every dashboard is in
// one list or the other, so a panel added is placed on purpose.
export const MAY_BE_EMPTY = {
  // The graphics card's figures come only with start --gpu on, which the checks do not ask for: the
  // specs hold the card's poller against a made-up nvidia-smi.
  // Groups sent reads the mark skyggn_share, which the collector sets on a remote's copy alone: the
  // local stores hold none, so here the panel says its words for none.
  'skyggn-overview': [[21, 'GPU'], [22, 'GPU heat and power'], [23, 'Groups sent']],
  // The fake model's permission prompts are answered in milliseconds; the panel lists those held
  // over a second.
  'skyggn-session': [[16, 'Asked you']],
  'skyggn-usage': [
    // The fake model's answers carry input and output tokens alone (scripts/lib/fake-model.mjs), so
    // nothing is read from or written to a cache, and the check does not count on the engine sending
    // a cache count of 0, which these shares need.
    [1, 'Cache reads'], [2, 'Cache writes'], [7, 'Cache writes by who'], [8, 'Writes by session'],
    // the same answers: an api_request with no cache write may leave its cache fields out, and the
    // PATH build may not write the five-minute and one-hour fields at all
    [9, 'Written: 5 min, 1 h'],
    // the check's claude runs in a terminal, whose main conversation's query_source is taken to be
    // repl_main_thread, and may be another
    [14, 'Main context'],
    // the fake model writes nothing to a cache, so no request reaches 100,000 tokens written: the
    // table has no row, and the count is its zero branch's 0, which shows the records and no write
    [24, 'Big cache writes'], [25, 'Big writes'],
    // each cause needs what the fake model does not make: a main request that writes 100,000 tokens
    // to the cache, a request of an agent that then fails (the failing worker's one request is
    // refused, so it sends an api_error, not an api_request), a prompt suggestion (which the check
    // does not count on a terminal asking for): each cause answers its zero branch's 0, which shows
    // the records alone
    [23, 'Avoidable spend'],
  ],
  // words, no query
  'skyggn-start': [
    [1, 'The dashboards'], [2, 'Reading a record'], [3, 'Do not deduplicate'], [4, 'What panels read'], [5, 'What cost means'],
    [6, 'Machines'], [7, 'Changes'],
  ],
}

// The panels whose figures must add up to more than nothing, not only have rows: a chart of zeros
// has rows. The check's stack holds the one session, so what they add up to is that session's. The
// fake model's agents end within the mod's first look at them, so each sends one record, its end,
// with its whole total.
export const MUST_ADD_UP = {
  'skyggn-overview': [[18, 'Agent tokens']],
}

// What the figures of an answer add up to: every frame's number field.
export const sumOf = result => (result?.frames ?? []).reduce((n, frame) => {
  const i = frame.schema?.fields?.findIndex(f => f.type === 'number') ?? -1
  return n + (i < 0 ? 0 : (frame.data?.values?.[i] ?? []).reduce((k, v) => k + (Number.isFinite(v) ? v : 0), 0))
}, 0)

// The target of a panel that answers only when skyggn sent nothing in its range, or when no
// session is chosen (the check always names one, so then it answers nothing).
export const NOTHING_SENT = 'Z'

// What every target's answer comes to: `answers` holds { id, panel, refId, error, unfilled, rows,
// sum, alone } per target (`alone`: the target `answersAlone`). Hands back each variable a target
// was left with, the targets in error, each panel that must have data and is not there, goes by
// another title or says skyggn sent nothing, each target it names that has no rows, or whose
// figures come to nothing where they must add up (a target that answers alone, or a panel of
// MUST_ADD_UP).
export function panelsWrong(uid, answers) {
  const left = answers.flatMap(a => (a.unfilled ?? []).map(name => `${uid} ${a.panel} ${a.refId}: ${name} left unfilled`))
  const errors = [...left, ...answers.filter(a => a.error).map(a => `${uid} ${a.panel} ${a.refId}: ${a.error}`)]
  const wrong = (MUST_HAVE_DATA[uid] ?? []).flatMap(([id, title, refs = []]) => {
    const got = answers.filter(a => a.id === id)
    const at = `${uid} ${title} (panel ${id})`
    if (!got.length) return [`${at}: not on the dashboard`]
    if (got[0].panel !== title) return [`${at}: now titled "${got[0].panel}"`]
    if (got.some(a => a.refId === NOTHING_SENT && a.rows > 0)) return [`${at}: says skyggn sent nothing`]
    const adds = (MUST_ADD_UP[uid] ?? []).some(([n]) => n === id)
    return refs.map(ref => {
      const a = got.find(x => x.refId === ref)
      if (!a) return `${at} ${ref}: no such target`
      if (!(a.rows > 0)) return `${at} ${ref}: no data`
      if (a.alone && !(a.sum > 0)) return `${at} ${ref}: no figure above 0, and its zero branch answers without the records`
      return adds && !(a.sum > 0) ? `${at} ${ref}: its figures add up to nothing` : ''
    })
  })
  return [...errors, ...wrong.filter(Boolean)]
}

// Asks every target of a dashboard as it opens on one session (`ask(target)` hands back { error,
// result }), but a target with a variable left in it, which is named and not sent. A dashboard of
// words alone (no targets) and one the tables do not name are asked nothing and need nothing.
// `results` keeps each answer whole, by panel id and ref, for a proof that reads what came back.
// ASKS_AT_ONCE targets are asked at a time, and the answers keep the targets' order.
export async function askDashboard(dashboard, session, ask) {
  const targets = targetsOf(dashboard, session)
  const got = await inOrder(targets, ASKS_AT_ONCE, ({ target }) => (unfilled(target).length ? {} : ask(target)))
  const answers = []
  const results = {}
  targets.forEach(({ id, panel, target }, i) => {
    results[`${id} ${target.refId}`] = got[i].result
    answers.push({ id, panel, refId: target.refId, error: got[i].error ?? '', unfilled: unfilled(target), rows: rowsOf(got[i].result), sum: sumOf(got[i].result), alone: answersAlone(target.expr ?? target.query) })
  })
  return { answers, results, wrong: panelsWrong(dashboard.name, answers), filled: (MUST_HAVE_DATA[dashboard.name] ?? []).length }
}

// The session dashboard's run timeline as it opens (Run empty) must draw an agent of no run: the
// check's plain worker, which no workflow started. `records` are what its agent records' target
// answered (`recordsOf`). '' when the worker is there with no run id.
export const TIMELINE = [7, 'Agents over time', 'A']
export function plainWorkerMissing(records, worker) {
  if (!worker?.agent_id) return `no agent record named "${NAMES.agent}" to look for on the run timeline`
  const own = records.filter(r => r.agent_id === worker.agent_id)
  const agents = new Set(records.map(r => r.agent_id)).size
  if (!own.length) return `with Run empty, the run timeline holds no record of "${NAMES.agent}", an agent of no run (it holds ${records.length} records of ${agents} agents)`
  const run = own.find(r => r.workflow_run_id)
  if (run) return `"${NAMES.agent}" carries the run id ${run.workflow_run_id}, so the run timeline shows no agent of no run`
  return ''
}

// The overview's Sessions row asked over a later range by the check: its start (A) and project (B)
// queries filled as `targetsOf` fills every query, with each variable still left named, so the
// check sends neither while one is left.
export function sessionsRow(overview, session) {
  const row = panelsOf(overview).find(p => p.id === 9 && p.title === 'Sessions')
  const query = ref => row?.queries.find(q => q.refId === ref)
  const targets = Object.fromEntries(['A', 'B'].map(ref => [ref, query(ref) ? fill(requestOf(query(ref)), openVars(session), overview) : undefined]))
  const left = Object.values(targets).flatMap(t => (t ? unfilled(t).map(name => `${t.refId} ${name}`) : []))
  const gone = Object.entries(targets).filter(([, t]) => !t).map(([ref]) => ref)
  return { targets, left: [...gone.map(ref => `${ref} is not on the Sessions row`), ...left.map(x => `${x} left unfilled`)] }
}

// What skyggn's own records must hold for the session the fake model drove: one line per thing
// missing, none when all is there.
export function skyggnMissing(records) {
  const agents = newest(records.filter(r => r.event_name === 'agent'), 'agent_id')
  const runs = newest(records.filter(r => r.event_name === 'workflow'), 'workflow_run_id')
  const tasks = newest(records.filter(r => r.event_name === 'task'), 'task_id')
  const sessions = records.filter(r => r.event_name === 'session')
  const worker = agents.find(a => a.agent_name === NAMES.agent)
  const failing = agents.find(a => a.agent_name === NAMES.failing)
  const run = runs.find(r => r.workflow_name === NAMES.workflow)
  const shell = tasks.find(t => t.task_name === NAMES.shell)
  const inRun = agents.filter(a => run && a.workflow_run_id === run.workflow_run_id)
  const labeled = inRun.find(a => a.agent_name === NAMES.labeled)
  const unlabeled = inRun.find(a => a !== labeled)
  const asked = records.filter(r => Object.values(r).some(v => String(v).includes(ASKED)))
  return [
    !worker ? `no agent record named "${NAMES.agent}"` : worker.state !== 'done' ? `"${NAMES.agent}" reads ${worker.state}, not done` : '',
    worker && worker.state === 'done' && worker.found !== reportOf('work') ? `"${NAMES.agent}" is done with ${worker.found === undefined ? 'no found' : `found ${JSON.stringify(worker.found)}`}, not its report` : '',
    !failing ? `no agent record named "${NAMES.failing}"` : failing.state !== 'failed' ? `"${NAMES.failing}" reads ${failing.state}, not failed` : !failing.why ? `"${NAMES.failing}" failed with no why` : '',
    !run ? `no workflow record named "${NAMES.workflow}"` : run.agents !== '2' || run.agents_ended !== '2' ? `"${NAMES.workflow}" counts ${run.agents_ended} of ${run.agents} agents, not 2 of 2` : run.state !== 'done' ? `"${NAMES.workflow}" reads ${run.state}, not done` : '',
    !shell ? `no task record named "${NAMES.shell}"` : shell.state !== 'done' ? `"${NAMES.shell}" reads ${shell.state}, not done` : '',
    sessions.length !== 1 ? `${sessions.length} session records, not 1` : '',
    sessions.length === 1 && !/^\d{4}-\d\d-\d\d \d\d:\d\dZ?(?: .+)? \| /.test(sessions[0].session_pick ?? '') ? `the session record's session_pick reads ${JSON.stringify(sessions[0].session_pick)}, not its start, project and id` : '',
    sessions.length === 1 && sessions[0].session_pick && !sessions[0].session_pick.endsWith(` | ${sessions[0].session_id}`) ? `the session record's session_pick does not end with its id` : '',
    inRun.length !== 2 ? `not 2 agent records in "${NAMES.workflow}"` : '',
    run && !labeled ? `no agent in "${NAMES.workflow}" goes by its label "${NAMES.labeled}"` : '',
    unlabeled && unlabeled.agent_name !== (unlabeled.agent_type || 'agent') ? `the workflow agent given no label goes out as "${unlabeled.agent_name}", not by its type "${unlabeled.agent_type || 'agent'}"` : '',
    asked.length ? `${asked.length} of skyggn's records hold what an agent was asked (${ASKED}, in ${[...new Set(asked.flatMap(r => Object.keys(r).filter(k => String(r[k]).includes(ASKED))))].join(', ')})` : '',
    new Set(records.map(r => r.session_id)).size !== 1 ? 'skyggn\'s records name more than one session' : '',
  ].filter(Boolean)
}

// --- what the stores carry a machine under, and the cost counter's resets: seen, not judged ---

// What the machine label proof saw, once the records are shown to be there: the label each store
// would carry a forwarding machine's under (Prometheus's `instance`, Loki's `service_instance_id`),
// on the token counter's series of the session and on its records in Loki, the engine's and
// skyggn's apart. `missing` when a set is empty, so nothing is said of a label on records not
// there; `seen` otherwise, which the check reports and never counts as a pass of its own.
export function machineLabelSeen(series, records) {
  const engine = records.filter(r => String(r.service_name).startsWith('claude-code'))
  const own = records.filter(r => r.service_name === 'skyggn')
  if (!series.length) return { missing: 'Prometheus holds no claude_code_token_usage_tokens_total of the session, so no label of it can be read' }
  if (!engine.length || !own.length) return { missing: `Loki holds ${engine.length} of the engine's and ${own.length} of skyggn's records of the session, so a stream's labels cannot be read of ${engine.length ? 'skyggn' : 'the engine'}` }
  const values = (list, key) => {
    const v = [...new Set(list.map(x => x[key]).filter(x => x !== undefined && x !== ''))].sort()
    return v.length ? v.map(x => JSON.stringify(x)).join(', ') : 'none'
  }
  return {
    seen: `the token counter's ${series.length} series of the session carry instance ${values(series, 'instance')}; in Loki the engine's ${engine.length} records carry service_instance_id ${values(engine, 'service_instance_id')}, skyggn's ${own.length} carry ${values(own, 'service_instance_id')}`,
  }
}

// What the cost counter proof saw: how many series of claude_code_cost_usage_USD_total the session
// has (none: its resets are not read) and how many resets Prometheus counts over the last hour.
export function costCounterSeen(count, resets) {
  if (!(count > 0)) return { missing: 'Prometheus holds no claude_code_cost_usage_USD_total of the session, so its resets cannot be read' }
  if (!Number.isFinite(resets)) return { missing: `the session has ${count} series of the cost counter, and their resets could not be read` }
  return { seen: `the session has ${count} series of the cost counter, and Prometheus counts ${resets} resets of them over the last hour (0: no jitter seen over this session's few minutes)` }
}

// --- the machine's own figures in the store ---

// The system a check runs on, as the contract names it on a figure that one system alone sends.
export const machineSystem = (platform = process.platform) => (platform === 'darwin' ? 'macos' : 'linux')
const SYSTEM_WORDS = { linux: 'Linux', macos: 'macOS' }

// The memory figure each collector sends, by system: the plain collector's host_metrics receiver
// (otelcol), or Alloy's unix exporter (alloy). On a Mac the plain collector has no available figure,
// only the memory's use by state, and Alloy's names are not Linux's.
export const MACHINE_MEMORY = {
  linux: { otelcol: 'system_memory_limit_bytes', alloy: 'node_memory_MemTotal_bytes' },
  macos: { otelcol: 'system_memory_usage_bytes', alloy: 'node_memory_total_bytes' },
}

// The machine's figures the contract says one system alone sends (its `system`), by that system, as
// the contract names them. The checks alone read it: to know what to wait for, and what must not be there.
export function systemFigures(contract) {
  const out = {}
  for (const r of contract?.records ?? []) if (r.system !== undefined) (out[r.system] ??= []).push(r.name)
  return out
}
// Whether Prometheus's name `stored` is the contract's `name`: dots read as underscores, and the unit's
// suffix after it.
const storedAs = (name, stored) => { const flat = name.replaceAll('.', '_'); return stored === flat || stored.startsWith(`${flat}_`) }

// What is wrong with the machine's series in Prometheus (`series`, /api/v1/series?match[]={job="machine"}'s
// data): none at all, no memory figure of this system's collector, a figure the contract says another
// system alone sends (`marked`, systemFigures's), or a label that names the host: a host name or id by
// its key (host_*, net_host_*, server_*, machine_id), or the machine's own name (`hostname`) as any
// value. `here` is { system, collector }: Linux's plain collector unless given. '' when all is so.
export function machineWrong(series, hostname, { system = 'linux', collector = 'otelcol', marked = {} } = {}) {
  const list = Array.isArray(series) ? series : []
  if (!list.length) return 'Prometheus holds no series with job="machine"'
  const names = [...new Set(list.map(s => s.__name__))].sort()
  const memory = MACHINE_MEMORY[system]?.[collector]
  if (!names.includes(memory)) return `no memory figure among the machine's series: ${memory ?? `no figure known for ${system} and ${collector}`} is not among ${names.join(', ')}`
  for (const [other, figures] of Object.entries(marked)) {
    if (other === system) continue
    const there = names.filter(n => figures.some(f => storedAs(f, n)))
    if (there.length) return `on ${SYSTEM_WORDS[system] ?? system} the machine's series hold ${there.join(', ')}, which ${SYSTEM_WORDS[other] ?? other} alone sends`
  }
  const keys = [...new Set(list.flatMap(s => Object.keys(s)))].filter(k => /^(host|net_host|server|machine_id|k8s|container)/i.test(k))
  if (keys.length) return `the machine's series carry ${keys.sort().join(', ')}`
  const name = String(hostname ?? '').trim().toLowerCase()
  const named = name ? list.flatMap(s => Object.entries(s)).filter(([, v]) => String(v).toLowerCase().includes(name)) : []
  if (named.length) return `the machine's series name the host: ${[...new Set(named.map(([k]) => k))].sort().join(', ')}`
  return ''
}

// --- two machines at a remote ---

const GIB = 1073741824
const MIB = 1048576

// Made-up machines, each by its label, with its system, its collector and the figures it sends: memory
// and swap in bytes, the load averages, and on Linux one card in nvidia-smi's units (%, MiB, °C, W); a
// Mac sends no card's. Two Linux machines and a Mac send Alloy's names, as a remote is sent them; the
// other Mac sends the plain collector's, which no remote holds (only Alloy forwards): it tests the
// queries alone, and sends no swap, as a Mac's plain collector does not. For each figure the overview
// draws, no machine's equals another's, nor two others' added. A label holds no regex sign, so it fills
// `$machine` as Grafana writes a value picked.
export const TWO_MACHINES = {
  'desk-a': { system: 'linux', collector: 'alloy', memTotal: 16 * GIB, memAvailable: 10 * GIB, swapTotal: 2 * GIB, swapFree: 1.5 * GIB, load1: 1.5, load5: 1.25, load15: 0.75, gpu: { utilization: 25, memoryUsed: 2048, memoryTotal: 8192, temperature: 51, power: 70 } },
  'desk-b': { system: 'linux', collector: 'alloy', memTotal: 32 * GIB, memAvailable: 20 * GIB, swapTotal: 4 * GIB, swapFree: 1 * GIB, load1: 3, load5: 2.5, load15: 2, gpu: { utilization: 50, memoryUsed: 6144, memoryTotal: 16384, temperature: 64, power: 150 } },
  'mac-a': { system: 'macos', collector: 'alloy', memTotal: 24 * GIB, memFree: 2.5 * GIB, memInactive: 5.25 * GIB, swapTotal: 2.5 * GIB, swapUsed: 1.25 * GIB, load1: 2.25, load5: 1.75, load15: 1.5 },
  'mac-b': { system: 'macos', collector: 'otelcol', memTotal: 8 * GIB, memFree: 0.75 * GIB, memInactive: 2.5 * GIB, load1: 0.5, load5: 0.625, load15: 0.875 },
}

// What a machine's figures send under each name, by system and collector, as a remote's copy (Alloy's)
// or a Mac's own stores (the plain collector's) hold them: [name, unit, points of one time], each
// point a figure and its attributes.
const one = figure => f => [[figure(f), []]]
const STATE = 'state'
const SENT_NAMES = {
  linux: {
    alloy: [
      ['node_memory_MemTotal_bytes', '', one(f => f.memTotal)],
      ['node_memory_MemAvailable_bytes', '', one(f => f.memAvailable)],
      ['node_memory_SwapTotal_bytes', '', one(f => f.swapTotal)],
      ['node_memory_SwapFree_bytes', '', one(f => f.swapFree)],
      ['node_load1', '', one(f => f.load1)],
      ['node_load5', '', one(f => f.load5)],
      ['node_load15', '', one(f => f.load15)],
    ],
  },
  macos: {
    alloy: [
      ['node_memory_total_bytes', '', one(f => f.memTotal)],
      ['node_memory_free_bytes', '', one(f => f.memFree)],
      ['node_memory_inactive_bytes', '', one(f => f.memInactive)],
      ['node_memory_swap_total_bytes', '', one(f => f.swapTotal)],
      ['node_memory_swap_used_bytes', '', one(f => f.swapUsed)],
      ['node_load1', '', one(f => f.load1)],
      ['node_load5', '', one(f => f.load5)],
      ['node_load15', '', one(f => f.load15)],
    ],
    // the units make Prometheus's names (By: _bytes); the load averages' own unit adds nothing; no swap,
    // which its config turns off there
    otelcol: [
      ['system.memory.limit', 'By', one(f => f.memTotal)],
      ['system.memory.usage', 'By', f => [[f.memTotal - f.memFree - f.memInactive, [[STATE, 'used']]], [f.memFree, [[STATE, 'free']]], [f.memInactive, [[STATE, 'inactive']]]]],
      ['system.cpu.load_average.1m', '', one(f => f.load1)],
      ['system.cpu.load_average.5m', '', one(f => f.load5)],
      ['system.cpu.load_average.15m', '', one(f => f.load15)],
    ],
  },
}
// The names a made-up machine sends, in order: its system's for its collector.
export const sentNames = f => (SENT_NAMES[f.system]?.[f.collector] ?? []).map(([name]) => name)

// What the overview's Memory draws of one machine: on Linux used is the whole less available, and
// swap used the whole less free; on a Mac available is free plus inactive, used the rest, and swap
// used is sent as it is, under Alloy alone (undefined: none).
const memoryOf = f => (f.system === 'macos'
  ? { used: f.memTotal - f.memFree - f.memInactive, available: f.memFree + f.memInactive, swapUsed: f.swapUsed }
  : { used: f.memTotal - f.memAvailable, available: f.memAvailable, swapUsed: f.swapTotal - f.swapFree })
// A card's figure of a machine, or undefined for one that sends none (a Mac).
const card = figure => f => (f.gpu ? figure(f.gpu) : undefined)

// The overview's panels of the machine's own figures, by id and title, each target (by ref) with what
// it reads of one machine's figures: undefined where that machine sends none.
export const MACHINE_PANELS = [
  [19, 'Memory', { A: f => memoryOf(f).used, B: f => memoryOf(f).available, C: f => memoryOf(f).swapUsed }],
  [20, 'Load', { A: f => f.load1, B: f => f.load5, C: f => f.load15 }],
  [21, 'GPU', { A: card(g => g.utilization / 100), B: card(g => g.memoryUsed * MIB), C: card(g => g.memoryTotal * MIB) }],
  [22, 'GPU heat and power', { A: card(g => g.temperature), B: card(g => g.power) }],
]

// Each Machine the proof picks: every label, then All.
export const MACHINE_PICKS = [...Object.keys(TWO_MACHINES), ALL_MACHINES.machine]

// The OTLP/JSON body of the machines' figures at each of `times` (ms), as a remote is sent them: one
// resource a machine, service.name machine and the label as service.instance.id and nothing else (the
// remote branch keeps service.name alone, then sets the label), its system's names for its collector,
// as gauges, and a card's figures as the GPU poller sends them (gpuBody) where it has one.
export function twoMachinesBody(times, machines = TWO_MACHINES) {
  const ns = t => String(BigInt(Math.round(t)) * 1000000n)
  const kv = (key, value) => ({ key, value: { stringValue: value } })
  return {
    resourceMetrics: Object.entries(machines).map(([label, f]) => {
      const metrics = (SENT_NAMES[f.system]?.[f.collector] ?? []).map(([name, unit, points]) => ({
        name, ...(unit ? { unit } : {}),
        gauge: { dataPoints: times.flatMap(t => points(f).map(([value, attrs]) => ({ timeUnixNano: ns(t), asDouble: value, ...(attrs.length ? { attributes: attrs.map(([k, v]) => kv(k, v)) } : {}) }))) },
      }))
      const cards = f.gpu ? times.map(t => gpuBody([{ index: '0', model: 'made-up card', ...f.gpu }], t).resourceMetrics[0].scopeMetrics[0]) : []
      return {
        resource: { attributes: [kv('service.name', MACHINE_SERVICE), kv('service.instance.id', label)] },
        scopeMetrics: [
          { scope: { name: 'check.machines' }, metrics },
          ...(cards.length ? [{ ...cards[0], metrics: cards[0].metrics.map((m, i) => ({ ...m, gauge: { dataPoints: cards.flatMap(c => c.metrics[i].gauge.dataPoints) } })) }] : []),
        ],
      }
    }),
  }
}

// What is wrong with the overview's machine panels as MACHINE_PANELS names them: a panel whose target
// reads job="machine" that it does not name, and one it names that is gone, titled otherwise or with
// other targets. One line per thing wrong, none when they agree.
export function machinePanelsWrong(overview) {
  const panels = panelsOf(overview)
  const reads = panels.filter(p => p.queries.some(q => String(q.spec?.expr ?? '').includes('job="machine"')))
  const wrong = reads.filter(p => !MACHINE_PANELS.some(([id]) => id === p.id)).map(p => `the overview's panel ${p.id} "${p.title}" reads the machine's figures and is not in MACHINE_PANELS`)
  for (const [id, title, figures] of MACHINE_PANELS) {
    const p = panels.find(x => x.id === id)
    const refs = p ? p.queries.map(q => q.refId).sort().join(', ') : ''
    if (!p) wrong.push(`the overview has no panel ${id} "${title}"`)
    else if (p.title !== title) wrong.push(`the overview's panel ${id} is titled "${p.title}", not "${title}"`)
    else if (refs !== Object.keys(figures).sort().join(', ')) wrong.push(`the overview's ${title} has the targets ${refs}, not ${Object.keys(figures).join(', ')}`)
    else if (!reads.includes(p)) wrong.push(`the overview's ${title} reads no job="machine"`)
  }
  return wrong
}

// The machine panels' targets as the overview sends them with Machine set to `machine` (a label, or
// All's `.*`), every other variable as it opens.
export const machineTargets = (overview, machine) =>
  targetsOf(overview, '', { ...openVars(''), machine }).filter(t => MACHINE_PANELS.some(([id]) => id === t.id))

// The series of a Prometheus answer as Grafana frames it: each frame's labels and its figures. An answer
// with no series is one frame with no label and no row, which is none.
export const seriesOf = result => (result?.frames ?? []).map(frame => {
  const i = frame.schema?.fields?.findIndex(f => f.type === 'number') ?? -1
  return { rows: frame.data?.values?.[0]?.length ?? 0, labels: i < 0 ? {} : frame.schema.fields[i].labels ?? {}, values: i < 0 ? [] : (frame.data?.values?.[i] ?? []).filter(Number.isFinite) }
}).filter(s => s.rows || Object.keys(s.labels).length).map(({ labels, values }) => ({ labels, values }))

// What is wrong with the machine panels' answers with Machine set to `machine`: `answers` holds
// { id, refId, error, unfilled, series } per target (series as seriesOf reads them). At a label each
// target answers that machine's one series alone, reading its own figure; at All one series of each
// machine, each its own figure, beside whatever else the stores hold. A machine that sends no such
// figure (a Mac's card) has no series of it. One line per thing wrong.
export function machinesWrong(machine, answers, machines = TWO_MACHINES) {
  const at = machine === ALL_MACHINES.machine ? 'at All' : `at Machine ${machine}`
  const wrong = []
  for (const [id, title, figures] of MACHINE_PANELS) {
    for (const [ref, figure] of Object.entries(figures)) {
      const name = `${title} ${ref} ${at}`
      const a = answers.find(x => x.id === id && x.refId === ref)
      if (!a) { wrong.push(`${name}: no such target`); continue }
      if (a.unfilled?.length) { wrong.push(`${name}: ${a.unfilled.join(', ')} left unfilled`); continue }
      if (a.error) { wrong.push(`${name}: ${a.error}`); continue }
      const series = a.series ?? []
      const own = label => {
        const want = figure(machines[label])
        const got = series.filter(s => (s.labels?.instance ?? '') === label)
        if (want === undefined) return got.length ? `${name} answers ${got.length} series of ${label}, which sends no such figure` : ''
        if (got.length !== 1) return `${name} answers ${got.length} series of ${label}, not 1`
        if (!got[0].values.length) return `${name}: the series of ${label} holds no figure`
        const off = got[0].values.find(v => Math.abs(v - want) > Math.abs(want) * 1e-9)
        return off === undefined ? '' : `${name} reads ${off} for ${label}, not its own ${want}`
      }
      if (machine === ALL_MACHINES.machine) wrong.push(...Object.keys(machines).map(own))
      else {
        const others = series.filter(s => (s.labels?.instance ?? '') !== machine)
        if (others.length) wrong.push(`${name} answers a series of ${others.map(s => `${s.labels?.instance || 'no machine'} reading ${s.values[0]}`).join(', ')}`)
        wrong.push(own(machine))
      }
    }
  }
  return wrong.filter(Boolean)
}

// --- identity in the stores ---

// What each store says it holds by name, read off its own answers: Prometheus's label names
// (/api/v1/labels), every key of Loki's streams (its labels and structured metadata, from a query
// over every service), and Tempo's tag names (/api/v2/search/tags, every scope).
export const promNames = body => (Array.isArray(body?.data) ? body.data : [])
export const lokiNames = body => [...new Set((body?.data?.result ?? []).flatMap(r => Object.keys(r.stream ?? {})))]
export const tempoNames = body => [...new Set((body?.scopes ?? []).flatMap(s => s.tags ?? []))]

// One line per store holding identity by name when `want` is 'none', or lacking it when `want` is
// 'some' (the stores were told to keep it, and the engine always sends user.id). '' when all is so.
export function identityWrong(found, want) {
  const held = Object.entries(found).filter(([, names]) => names.length)
  if (want === 'none') return held.map(([store, names]) => `${store} holds ${names.join(', ')}`).join('; ')
  const lacking = Object.entries(found).filter(([, names]) => !names.length).map(([store]) => store)
  return lacking.length ? `with identity kept, ${lacking.join(', ')} ${lacking.length > 1 ? 'hold' : 'holds'} none of it` : ''
}

// --- each dashboard file, as Grafana provisioned it ---

// Where two values first differ, as a path from `at` ('' when they are the same): an object's keys
// whatever their order, a list's items in order, and `{}` told from `[]`, 0 from false.
export function firstDifference(a, b, at = '$') {
  if (Array.isArray(a) !== Array.isArray(b) || typeof a !== typeof b || (a === null) !== (b === null)) return at
  if (Array.isArray(a)) {
    if (a.length !== b.length) return `${at} (${a.length} items, not ${b.length})`
    for (let i = 0; i < a.length; i++) {
      const d = firstDifference(a[i], b[i], `${at}[${i}]`)
      if (d) return d
    }
    return ''
  }
  if (a && typeof a === 'object') {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!Object.hasOwn(a, key) || !Object.hasOwn(b, key)) return `${at}.${key}`
      const d = firstDifference(a[key], b[key], `${at}.${key}`)
      if (d) return d
    }
    return ''
  }
  return Object.is(a, b) ? '' : at
}

// The provider of grafana/conf/provisioning/dashboards/dashboards.yaml, by its name, and the kind of
// manager Grafana 13.3.1 marks a dashboard provisioned from a file with: each dashboard it provisions
// carries both as annotations, `grafana.app/managerId` and `grafana.app/managedBy`, and the file's own
// path as `grafana.app/sourcePath`.
export const PROVIDER = 'skyggn'
export const FILE_MANAGER = 'classic-file-provisioning'

// Where Grafana answers for a dashboard by its name (the file's metadata.name), through the v2
// API, in the namespace of the stack's one org.
export const dashboardPath = name => `/apis/dashboard.grafana.app/v2/namespaces/default/dashboards/${encodeURIComponent(name)}`

// What is wrong with what Grafana answers for a dashboard file (`name`, its JSON `file`, a v2
// resource), asked for by the file's metadata.name at `dashboardPath`: `answer` is { status, body }
// or { error }. Right is a 200 holding a resource of the file's apiVersion, kind and name; marked as
// provisioned from a file by the provider skyggn, from a file of that very name; holding each
// annotation the file holds, as the file holds it; and whose spec is the file's key for key. The
// panels (their ids, kinds and titles, in the layout's order), the variables' names, the links'
// titles and the title are named apart, so what is wrong reads as what a person would see. A path
// is said by its file name alone. One line for each thing wrong, [] when nothing is.
export function provisionedWrong(name, file, answer) {
  const uid = file?.metadata?.name
  if (!uid) return [`${name}: the file names no metadata.name`]
  if (answer?.error) return [`${name}: Grafana was not asked for ${uid}: ${answer.error}`]
  if (answer?.status !== 200) return [`${name}: Grafana answered ${answer?.status} for ${uid}${answer?.body?.message ? ` (${answer.body.message})` : ''}`]
  const held = answer.body
  const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x)
  if (!isObject(held) || !isObject(held.spec)) return [`${name}: Grafana's answer for ${uid} holds no dashboard`]
  const notes = isObject(held.metadata?.annotations) ? held.metadata.annotations : {}
  const wrong = []
  for (const key of ['apiVersion', 'kind']) if (held[key] !== file[key]) wrong.push(`${name}: Grafana holds ${uid} as ${key} ${JSON.stringify(held[key])}, the file ${JSON.stringify(file[key])}`)
  if (held.metadata?.name !== uid) wrong.push(`${name}: Grafana answered for ${uid} with ${JSON.stringify(held.metadata?.name)}`)
  const from = typeof notes['grafana.app/sourcePath'] === 'string' ? notes['grafana.app/sourcePath'].split(/[\\/]/).at(-1) : undefined
  if (notes['grafana.app/managedBy'] !== FILE_MANAGER) wrong.push(`${name}: Grafana holds ${uid}, but not as provisioned from a file (managedBy ${JSON.stringify(notes['grafana.app/managedBy'])})`)
  else if (notes['grafana.app/managerId'] !== PROVIDER) wrong.push(`${name}: Grafana provisioned ${uid} by the provider ${JSON.stringify(notes['grafana.app/managerId'])}, not ${PROVIDER}`)
  else if (from !== name) wrong.push(`${name}: Grafana provisioned ${uid} from ${JSON.stringify(from)}, not from ${name}`)
  for (const [key, value] of Object.entries(isObject(file.metadata.annotations) ? file.metadata.annotations : {})) {
    if (notes[key] !== value) wrong.push(`${name}: Grafana holds the annotation ${key} as ${JSON.stringify(notes[key])}, the file as ${JSON.stringify(value)}`)
  }

  const before = wrong.length
  const spec = file.spec ?? {}
  if (held.spec.title !== spec.title) wrong.push(`${name}: Grafana holds the title ${JSON.stringify(held.spec.title)}, not ${JSON.stringify(spec.title)}`)
  const panels = d => {
    try {
      return { list: panelsOf(d) }
    } catch (err) {
      return { error: String(err.message).split('\n')[0] }
    }
  }
  const panel = p => (p ? `${p.id} ${p.kind} ${JSON.stringify(p.title)}` : 'none')
  const shown = panels({ name: uid, spec })
  const got = panels({ name: uid, spec: held.spec })
  if (shown.error || got.error) wrong.push(`${name}: the panels cannot be read: ${shown.error ? `the file's: ${shown.error}` : `Grafana's: ${got.error}`}`)
  else {
    for (let i = 0; i < Math.max(shown.list.length, got.list.length); i++) {
      if (panel(shown.list[i]) === panel(got.list[i])) continue
      wrong.push(`${name}: panel ${i + 1} of ${shown.list.length} is ${panel(got.list[i])} in Grafana, ${panel(shown.list[i])} in the file`)
      break
    }
  }
  const names = d => variablesOf(d).map(v => v.name)
  const differ = (what, a, b) => {
    if (firstDifference(a, b)) wrong.push(`${name}: Grafana holds the ${what} ${JSON.stringify(b)}, the file ${JSON.stringify(a)}`)
  }
  differ('variables', names({ spec }), names({ spec: held.spec }))
  differ('links', (Array.isArray(spec.links) ? spec.links : []).map(l => l?.title), (Array.isArray(held.spec.links) ? held.spec.links : []).map(l => l?.title))
  if (wrong.length > before) return wrong

  // the rest of the spec, key for key: Grafana 13.3.1 adds nothing to a provisioned v2 spec and
  // changes nothing in it
  const at = firstDifference(spec, held.spec, '$.spec')
  if (at) wrong.push(`${name}: Grafana holds ${at} otherwise than the file`)
  return wrong
}

// A web page of another site, as the check plays one: the Origin a browser sends for it, and the
// host name it asks under once it points its own name at 127.0.0.1.
export const FOREIGN = { origin: 'https://elsewhere.example', host: 'elsewhere.example' }

// A path each HTTP port of the stack answers, by its key in PORTS; the rest speak no HTTP a page
// can send (NOT_HTTP, with why).
export const ORIGIN_PATHS = { grafana: '/api/health', otlpHttp: '/v1/logs', prometheus: '/api/v1/query?query=up', loki: '/loki/api/v1/labels', tempo: '/api/echo' }
export const NOT_HTTP = { otlpGrpc: 'gRPC', lokiGrpc: 'gRPC', tempoGrpc: 'gRPC', tempoOtlp: 'gRPC', tempoMemberlist: "Tempo's memberlist" }

// How long a tail is read for, and how far before the check's start (`started`, ms) it asks from: the
// session's records are written after that start, so a tail from there would carry them.
export const TAIL_MS = 3000
export const TAIL_BEFORE_MS = 120000

// What the check asks as that page, at the stack's ports (`ports`, by key), each with the headers it is
// asked with: Loki's live tail of skyggn's records from TAIL_BEFORE_MS before `started` (ms), on Loki's
// port and through Grafana's data source proxy, each read for TAIL_MS, and each HTTP port with a GET and
// with a browser's question before a POST (OPTIONS). Every ask carries FOREIGN.origin.
export function originAsks(ports, started) {
  const at = key => `http://127.0.0.1:${ports[key]}`
  const since = Math.floor((started - TAIL_BEFORE_MS) / 1000)
  const tail = `/loki/api/v1/tail?${new URLSearchParams({ query: '{service_name="skyggn"}', start: `${since}000000000` })}`
  const headers = { Origin: FOREIGN.origin }
  const preflight = { ...headers, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' }
  return {
    tails: [
      { where: "on Loki's port", url: `${at('loki')}${tail}`, headers, ms: TAIL_MS },
      { where: "through Grafana's data source proxy", url: `${at('grafana')}/api/datasources/proxy/uid/${LOCAL_UIDS.loki}${tail}`, headers, ms: TAIL_MS },
    ],
    cors: Object.entries(ORIGIN_PATHS).flatMap(([key, path]) => ['GET', 'OPTIONS'].map(method => ({ where: `${method} ${key} (${ports[key]})`, method, url: `${at(key)}${path}`, headers: method === 'OPTIONS' ? preflight : headers }))),
  }
}

// The close Loki gives a tail its limit refuses (max_concurrent_tail_requests: 0).
const TAIL_REFUSED = /max concurrent tail requests limit exceeded/

// What a socket carries within `ms` after its upgrade: the text of each data frame, and the text of its
// close. `head` is what came in one packet with the 101, where a refusal sent at once may be; it is read first.
export function readSocket(sock, head, ms) {
  const frames = []
  let closed = ''
  let buf = Buffer.alloc(0)
  const take = bytes => {
    buf = Buffer.concat([buf, bytes])
    while (buf.length >= 2) {
      let len = buf[1] & 127
      let at = 2
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); at = 4 } else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); at = 10 }
      if (buf.length < at + len) return
      const [op, payload] = [buf[0] & 15, buf.subarray(at, at + len)]
      buf = buf.subarray(at + len)
      if (op === 1 || op === 2) frames.push(payload.toString())
      if (op === 8) closed = payload.subarray(2).toString()
    }
  }
  sock.on('error', () => {})
  take(head)
  sock.on('data', take)
  return new Promise(done => setTimeout(() => { sock.destroy(); done({ frames, closed }) }, ms))
}

// How many records a frame of Loki's tail carries: its streams' values; a frame that is not JSON
// and names streams counts as one.
export function tailRecords(text) {
  try {
    const body = JSON.parse(text)
    return (Array.isArray(body?.streams) ? body.streams : []).reduce((n, s) => n + (Array.isArray(s?.values) ? s.values.length : 0), 0)
  } catch {
    return /"streams"/.test(String(text)) ? 1 : 0
  }
}

// What a page of another site gets from the stack, judged once skyggn's records are shown to be in
// Loki (`seen`, how many). `tails`: the tails of originAsks, each { where, status, frames, closed, error }
// (frames: the text of every data frame; closed: the text of its close); a frame with a record is wrong,
// and so is a tail taken (101) that Loki did not close by its limit on tails. `cors`: each port asked,
// { where, status, allow, error } (allow: its Access-Control-Allow-Origin); one of any value is
// wrong. `host`: Grafana asked under FOREIGN.host, { status, location, error }; anything but a
// redirect to `grafana` (its own address) is wrong. `live`: Grafana Live's socket asked with
// FOREIGN.origin and with Grafana's own, { foreign: { status, error }, own: { status, error } }; an
// upgrade under the foreign one is wrong, and so is none under Grafana's own, which leaves the
// refusal saying nothing of the Origin. A thing not answered is wrong. One line per thing wrong,
// none when all is so.
export function originWrong({ seen, tails = [], cors = [], host, live, grafana }) {
  const wrong = []
  const unanswered = a => a?.error || typeof a?.status !== 'number'
  const why = a => (a?.error ? `: ${a.error}` : '')
  if (!(seen > 0)) wrong.push('no record of skyggn\'s was shown in Loki first, so a tail that carries none proves nothing')
  if (!tails.length) wrong.push('no tail was asked')
  for (const t of tails) {
    const n = (t.frames ?? []).reduce((sum, f) => sum + tailRecords(f), 0)
    if (unanswered(t)) wrong.push(`the tail ${t.where} did not answer${why(t)}`)
    else if (n > 0) wrong.push(`the tail ${t.where} sent a page of another site ${n} records`)
    else if (t.status === 101 && !TAIL_REFUSED.test(t.closed ?? '')) wrong.push(`the tail ${t.where} was taken and not closed by Loki's limit on tails${t.closed ? ` (closed: ${t.closed})` : ''}, so its carrying no record proves nothing`)
  }
  if (!cors.length) wrong.push('no port was asked with another Origin')
  for (const c of cors) {
    if (unanswered(c)) wrong.push(`${c.where} did not answer${why(c)}`)
    else if (c.allow !== undefined) wrong.push(`${c.where} answers ${FOREIGN.origin} with Access-Control-Allow-Origin: ${c.allow}`)
  }
  if (unanswered(host)) wrong.push(`Grafana did not answer under ${FOREIGN.host}${why(host)}`)
  else if (![301, 302, 307, 308].includes(host.status) || !String(host.location ?? '').startsWith(`${grafana}/`)) wrong.push(`Grafana answered ${host.status}${host.location ? ` to ${host.location}` : ''} under ${FOREIGN.host}, not a redirect to ${grafana}/`)
  if (unanswered(live?.own)) wrong.push(`Grafana Live did not answer its own origin${why(live?.own)}`)
  else if (live.own.status !== 101) wrong.push(`Grafana Live refused its own origin too (${live.own.status}), so its refusal says nothing of the Origin`)
  if (unanswered(live?.foreign)) wrong.push(`Grafana Live did not answer ${FOREIGN.origin}${why(live?.foreign)}`)
  else if (live.foreign.status === 101) wrong.push(`Grafana Live took a socket from ${FOREIGN.origin}`)
  return wrong
}

// --- how long each proof took, and how often a wait asks ---

// How long a wait between two asks of the stores lasts, in the Grafana and Alloy checks' polls. A
// poll ends at its first good answer, so this sets how late a result is seen, never a bound. The
// Alloy check's refused-token poll asks every 2 s instead: each pass runs `status` through
// spawnSync, which holds the event loop and with it the stand-in remotes that must answer.
export const POLL_MS = 500

// How many targets a pass over the dashboards asks at once, in the Grafana and Alloy checks. Each
// pass asks every target of every dashboard; a few at a time, it takes about as long as its slowest
// few, and the stores are never handed the whole pass at one time.
export const ASKS_AT_ONCE = 4

// `fn(item, index)` for each item, at most `limit` under way at once, each started in the items'
// order; hands back the results in that order. A rejection rejects the whole.
export async function inOrder(items, limit, fn) {
  const list = [...items]
  const out = new Array(list.length)
  let next = 0
  const worker = async () => {
    while (next < list.length) {
      const i = next++
      out[i] = await fn(list[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), list.length) }, worker))
  return out
}

// The forward batch's timeout in ms, read off grafana/alloy/forward.base.alloy as it is shipped: what
// a tick waits at most, once the door took it, before the remote's exporter is handed it.
export function forwardBatchMs(text) {
  const block = /otelcol\.processor\.batch "forward" \{([^}]*)\}/.exec(String(text))?.[1] ?? ''
  const m = /^\s*timeout\s*=\s*"(\d+)(ms|s)"\s*$/m.exec(block)
  if (!m) throw new Error('the forward batch names no timeout in ms or s')
  return Number(m[1]) * (m[2] === 's' ? 1000 : 1)
}

// Whether the collector has tried a remote that is away with everything sent until `at`: a
// connection to it came at `at` or later (`tries`, the times the stand-in dropped one), and the
// forward batch (`batchMs`) has had the time to hand on what came last. '' once both hold, else
// what is still awaited.
export function triedSince(tries, at, now, batchMs) {
  const tried = tries.some(t => t >= at)
  const flushed = now >= at + batchMs
  if (tried && flushed) return ''
  return [tried ? '' : 'no try at the remote yet', flushed ? '' : `the forward batch's ${batchMs} ms not passed`].filter(Boolean).join(', ')
}

// Each proof's time in a check's record. `record(name, entry)` writes the proof into `proofs` with
// `ms`, the time since the proof before it (the first's since `began`), and hands that back;
// `afterMs(at)` is the time from the last proof to `at`. A proof written twice adds the second span
// to its first. So with `at` the instant the record's seconds are taken, the proofs' ms and afterMs
// add up to the whole run, and seconds is that sum, rounded.
export function proofClock(proofs, began, now = Date.now) {
  let last = began
  return {
    record(name, entry) {
      const at = now()
      const ms = at - last
      last = at
      proofs[name] = { ...entry, ms: (proofs[name]?.ms ?? 0) + ms }
      return ms
    },
    afterMs: (at = now()) => at - last,
  }
}

// A check's record as it is written at `done`: `seconds`, the whole run since `began` rounded, and,
// beside proofs, `afterMs`, the time since the last of them, taken at that same instant.
export const timed = (r, { began, done, clock }) => ({ ...r, seconds: Math.round((done - began) / 1000), ...(r.proofs ? { afterMs: clock.afterMs(done) } : {}) })

// The end of a proof's printed line: its time in whole seconds.
export const tookSaid = ms => ` (${Math.round(ms / 1000)} s)`
