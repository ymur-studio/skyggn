// The pure part of `node scripts/grafana.mjs usage` and `note`: what the report asks the stack,
// read-only, as text; how each answer becomes rows; the lines it prints; and the annotation a note
// adds. The command does the asking. Nothing here names a person: the report reads only kinds,
// who (main, subagent, other), models, efforts, workflows and agents, and a session only as the
// person gave it. The questions the usage dashboard also asks are read from its file at each run
// (`usageDashboard`), never written here a second time.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { boardOf, panelsOf } from './dashboard-files.mjs'
import { hideSecrets } from './grafana.mjs'

export const DEFAULT_HOURS = 24
export const MAX_HOURS = 24 * 3650
// an agent reading less than this share of its tokens from the cache is marked
export const LOW_SHARE = 0.9
// Loki's own most entries a query, and how many pages of them the report reads at most
export const PAGE = 5000
export const MAX_PAGES = 40
export const SHOWN_AGENTS = 25

const HOURS_TEXT = /^\d+(\.\d+)?$/
// a whole id, or its first eight characters as the dashboards show it; nothing a query could read
// as more than a name
const SESSION_TEXT = /^[A-Za-z0-9_-]{8,128}$/

// `usage [hours] [session]`'s words: hours back (24 unless given) and a session id or its first
// eight characters ('' for every session). A session alone is taken as one. Throws one line.
export function usageArgs(words) {
  const said = words.filter(w => w !== '')
  if (said.length > 2) throw new Error('usage takes hours back and a session at most: node scripts/grafana.mjs usage [hours] [session]')
  let [h, session = ''] = said
  // one word that is not a number is a session, refused as a session is, never repeated as hours
  if (said.length === 1 && !Number.isFinite(Number(h))) [h, session] = [undefined, h]
  // two words, the first no number: a session first, perhaps, which is not repeated as hours
  if (said.length === 2 && !Number.isFinite(Number(h))) throw new Error('usage takes the hours first, then the session: node scripts/grafana.mjs usage [hours] [session]')
  let hours = DEFAULT_HOURS
  if (h !== undefined) {
    if (!HOURS_TEXT.test(h) || Number(h) <= 0 || Number(h) > MAX_HOURS) throw new Error(`usage takes hours back as a number above 0 and up to ${MAX_HOURS}, not "${h}"`)
    hours = Number(h)
  }
  // a wrong session is not repeated: it is whatever was typed
  if (session && !SESSION_TEXT.test(session)) throw new Error('a session is its id, or its first eight characters as the dashboards show them: letters, digits, - and _')
  return { hours, session }
}

// --- the usage dashboard's own questions ---

export const USAGE_FILE = fileURLToPath(new URL('../../grafana/dashboards/usage.json', import.meta.url))

// The usage dashboard as its file holds it, a board as scripts/lib/dashboard-files.mjs reads it.
// Throws one line.
export function usageDashboard(file = USAGE_FILE) {
  try {
    return boardOf(JSON.parse(readFileSync(file, 'utf8')), 'usage.json')
  } catch (err) {
    throw new Error(`the usage dashboard could not be read at ${file}: ${String(err.message).split('\n')[0]}`)
  }
}

// What the report takes from the dashboard: each panel by its id, each query by its refId, the
// store it must be asked of, and what its text must read for the heading the report prints over it.
// tokens: the token counter, one figure a kind, named by its legend; spend: the api_request
// records' cost_usd by who, model and effort; written: those records' cache writes by who, kept
// five minutes, one hour, or not said.
// Each is a range query (a figure each interval) or an instant one (one figure over the range): the
// report asks each once over its whole range, so an instant panel must ask over `$__range`, and a
// range panel over `$__interval` or `$__range`, which the report fills alike. Each adds up its field
// over the span (`sum_over_time`, the counter's `increase(… anchored)`) and does nothing more.
export const FROM_DASHBOARD = {
  kind: { panel: 3, refs: ['A', 'B', 'C', 'D'], store: 'prometheus', type: 'range', reads: /\bclaude_code_token_usage_tokens_total\b/, what: 'the token counter' },
  spend: { panel: 21, refs: ['A'], store: 'loki', type: 'instant', reads: /\|\s*unwrap\s+cost_usd\s*\|/, what: 'unwrap cost_usd', by: ['who', 'model', 'effort'] },
  m5: { panel: 9, refs: ['A'], store: 'loki', type: 'range', reads: /\|\s*unwrap\s+cache_creation_5m_tokens\s*\|/, what: 'unwrap cache_creation_5m_tokens', by: ['who'] },
  h1: { panel: 9, refs: ['B'], store: 'loki', type: 'range', reads: /\|\s*unwrap\s+cache_creation_1h_tokens\s*\|/, what: 'unwrap cache_creation_1h_tokens', by: ['who'] },
  none: { panel: 9, refs: ['C'], store: 'loki', type: 'range', reads: /\|\s*unwrap\s+cache_creation_tokens\s*\|/, what: 'unwrap cache_creation_tokens', by: ['who'] },
}

// The dashboard's variables as the report fills them: every machine; the session given (every id
// that starts with it) or every session; the sample left out unless a session is given; the
// panel's interval and range both the report's whole range, so each question is one figure over it.
export function usageVars({ session }, range) {
  return {
    machine: '.*',
    session: session ? `${session}.*` : '.*',
    sample: session ? '^$' : 'sample-.*',
    __interval: range,
    __range: range,
  }
}

// A target's text with the variables filled, as Grafana writes `$name` and `${name}`. A variable
// the report does not fill stops it, named, rather than being asked as text.
export function fillVars(text, vars, where) {
  const filled = text.replace(/\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))/g, (whole, braced, plain) => {
    const name = braced ?? plain
    if (!Object.hasOwn(vars, name)) throw new Error(`${where} asks $${name}, which the usage command does not fill`)
    return vars[name]
  })
  // what the pattern above does not take, `${name:format}` among them
  const left = /\$(?:\{[^}\s]*\}?|[A-Za-z_]\w*)/.exec(filled)
  if (left) throw new Error(`${where} asks ${left[0]}, which the usage command does not fill`)
  return filled
}

// Each `[…]` that holds a duration (`[90m]`, `[1h]`, a subquery's `[1h:1m]`), as written.
const SPANS = /\[\s*(\d+(?:ms|[smhdwy])(?:\s*:\s*\d*(?:ms|[smhdwy])?)?)\s*\]/g

// The labels a text opens summing by: `sum by (a, b) (` → ['a', 'b']; undefined if it opens otherwise.
const openingBy = text => {
  const m = /^\s*(?:sort(?:_desc)?\s*\(\s*)?sum\s+by\s*\(([^)]*)\)/.exec(text)
  return m ? m[1].split(',').map(k => k.trim()).filter(Boolean) : undefined
}

// A query's text with its quoted strings and templates blanked, so a word in a filter's value or a
// label_format is not read as a function.
const blanked = text => text.replace(/"(?:[^"\\]|\\.)*"|`[^`]*`/g, '""')
// How a target is asked: Loki's queryType, Prometheus's instant and range flags.
// `t`: a query's spec.
const typeOf = (t, store) => (store === 'loki' ? t.queryType ?? 'range' : t.instant === true && t.range !== true ? 'instant' : t.range === true && t.instant !== true ? 'range' : 'both or neither')
// The range functions of LogQL and PromQL: which one a query adds its field up with.
const RANGE_FNS = /\b(sum_over_time|avg_over_time|max_over_time|min_over_time|first_over_time|last_over_time|quantile_over_time|stddev_over_time|stdvar_over_time|count_over_time|absent_over_time|present_over_time|bytes_over_time|bytes_rate|rate_counter|rate|irate|increase|delta|idelta|deriv|resets|changes|predict_linear|holt_winters|double_exponential_smoothing)\s*\(/gi
// Whether a query is one sum and nothing after it: `sum[ by (…)] (…)` to its end, a sort around it.
function oneSum(text) {
  let t = blanked(text).trim()
  const sorted = /^sort(?:_desc)?\s*\(([\s\S]*)\)$/.exec(t)
  if (sorted) t = sorted[1].trim()
  const m = /^sum\s*(?:(?:by|without)\s*\([^)]*\)\s*)?\(/.exec(t)
  if (!m) return false
  let depth = 0
  for (let i = m[0].length - 1; i < t.length; i++) {
    if (t[i] === '(') depth++
    else if (t[i] === ')' && --depth === 0) return i === t.length - 1
  }
  return false
}

// Where the bracket opened at `open` closes in a blanked text, or -1.
const closing = (t, open) => {
  let depth = 0
  for (let i = open; i < t.length; i++) {
    if (t[i] === '(') depth++
    else if (t[i] === ')' && --depth === 0) return i
  }
  return -1
}
// What a question that is one sum holds inside that sum beyond its range function over the records:
// `around` what stands beside the function (a factor, a topk, a comparison, written with … for the
// function), `stage` a step of a Loki pipeline other than a label held to a quoted value, the who
// template, keep, the unwrap and its error filter (a number compared, a line filter, a parser), and
// `reads` a Prometheus range that is more than one series selector, its span and anchored. Each
// changes the figure from what the heading says. Empty when there is nothing. Quoted text and
// templates are masked to the same length, so what is found is shown as written.
function insideSum(text, adds, store) {
  const masked = text.replace(/"(?:[^"\\]|\\.)*"|`[^`]*`/g, q => `${q[0]}${'_'.repeat(q.length - 2)}${q[0]}`)
  const shown = (from, to) => text.slice(from, to).replace(/\s+/g, ' ').trim()
  let from = 0
  let to = masked.length
  const sorted = /^\s*sort(?:_desc)?\s*\(/.exec(masked)
  if (sorted) [from, to] = [sorted[0].length, closing(masked, sorted[0].length - 1)]
  const head = /^\s*sum\s*(?:(?:by|without)\s*\([^)]*\)\s*)?\(/.exec(masked.slice(from, to))
  const [start, end] = [from + head[0].length, closing(masked, from + head[0].length - 1)]
  const fn = new RegExp(`\\b${adds}\\s*\\(`, 'g')
  fn.lastIndex = start
  const call = fn.exec(masked)
  const open = call.index + call[0].length - 1
  const close = closing(masked, open)
  const around = `${shown(start, call.index)} … ${shown(close + 1, end)}`.replace(/\(\s+…/, '(…').replace(/…\s+\)/, '…)').trim()
  if (around !== '…') return { around }
  const body = masked.slice(open + 1, close)
  if (store === 'prometheus') {
    const m = /^\s*(?:[A-Za-z_:][\w:]*\s*)?\{([^{}]*)\}\s*\[[^\]]*\]\s*anchored\s*$/.exec(body)
    if (!m || !m[1].split(',').every(x => !x.trim() || /^\w+\s*(?:=~|!~|!=|=)\s*"_*"$/.test(x.trim()))) return { reads: shown(open + 1, close).replace(/\{[^{}]*\}/g, '{…}') }
    return {}
  }
  const m = /^\s*\{[^{}]*\}([\s\S]*?)\[[^\]]*\]\s*$/.exec(body)
  if (!m) return { reads: shown(open + 1, close).replace(/\{[^{}]*\}/g, '{…}') }
  const pipeline = m[1]
  const at = open + 1 + m.index + body.slice(m.index).indexOf('}') + 1
  const takes = [/^\w+\s*(?:=~|!~|!=|=)\s*"_*"$/, /^label_format\s+who\s*=\s*`_*`$/, /^keep\s+\w+(?:\s*,\s*\w+)*$/, /^unwrap\s+\w+$/]
  // a line filter written straight after the selector, then each step after a |
  const lead = pipeline.indexOf('|') < 0 ? pipeline.length : pipeline.indexOf('|')
  if (pipeline.slice(0, lead).trim()) return { stage: shown(at, at + lead) }
  let i = lead
  while (i < pipeline.length) {
    const next = pipeline.indexOf('|', i + 1) < 0 ? pipeline.length : pipeline.indexOf('|', i + 1)
    if (!takes.some(re => re.test(pipeline.slice(i + 1, next).trim()))) return { stage: shown(at + i, at + next) }
    i = next
  }
  return {}
}

// One question of the dashboard's, checked against what the report's heading says of it. Throws
// one line naming the panel and the ref.
function dashboardQuestion(dashboard, slot, ref, vars) {
  const want = FROM_DASHBOARD[slot]
  let panels
  try {
    panels = panelsOf(dashboard)
  } catch (err) {
    throw new Error(`the usage dashboard's panels could not be read: ${String(err.message).split('\n')[0]}`)
  }
  const panel = panels.find(p => p.id === want.panel)
  if (!panel) throw new Error(`the usage dashboard has no panel ${want.panel}: the usage command reads its questions there`)
  const q = panel.queries.find(x => x.refId === ref)
  const t = q?.spec ?? {}
  const where = `usage.json panel ${want.panel} (${panel.title}) ${ref}`
  if (!q || typeof t.expr !== 'string' || !t.expr.trim()) throw new Error(`${where} is missing: the usage command reads its question there`)
  const store = q.group
  if (store !== want.store) throw new Error(`${where} is asked of ${store ?? 'no store'}, not ${want.store}`)
  const query = fillVars(t.expr, vars, where)
  if (!want.reads.test(query)) throw new Error(`${where} does not read ${want.what}`)
  if (slot === 'kind' && /\bclaude_code_cost/.test(query)) throw new Error(`${where} reads the cost counter`)
  if (slot !== 'kind' && [...query.matchAll(/\|\s*unwrap\s/g)].length !== 1) throw new Error(`${where} unwraps more than one field`)
  for (const [, span] of query.matchAll(SPANS)) {
    if (span !== vars.__range) throw new Error(`${where} asks over [${span}], not the report's range [${vars.__range}]`)
  }
  if (want.by) {
    const by = openingBy(query)
    if (!by || by.length !== want.by.length || !want.by.every(k => by.includes(k))) throw new Error(`${where} sums by (${by?.join(', ') ?? 'nothing'}), not by ${want.by.join(', ')}`)
  }
  // asked as the heading takes it: an instant figure over the range, or a figure each interval
  const type = typeOf(t, store)
  if (type !== want.type) throw new Error(`${where} is asked as ${type === 'both or neither' ? 'both or neither of an instant and a range query' : `a ${type} query`}, not as the ${want.type} query the report reads it as`)
  // the span as the panel writes it: an instant figure over the whole range, never one interval
  for (const [, span] of blanked(t.expr).matchAll(/\[\s*\$\{?(\w+)\}?\s*\]/g)) {
    if (want.type === 'instant' ? span !== '__range' : span !== '__interval' && span !== '__range') throw new Error(`${where} asks over [$${span}], not over the range it says`)
  }
  // nothing moves the span off the report's range
  const moved = /\boffset\b|@\s*(?:[-+\d.]|start\b|end\b)/i.exec(blanked(query))
  if (moved) throw new Error(`${where} moves its span with ${moved[0].trim()}, off the report's range`)
  // each adds up its field over the span, and nothing more
  const fns = [...blanked(query).matchAll(RANGE_FNS)].map(m => m[1].toLowerCase())
  const adds = slot === 'kind' ? 'increase' : 'sum_over_time'
  if (fns.length !== 1 || fns[0] !== adds) throw new Error(`${where} reads its span with ${fns.join(', ') || 'no range function'}, not ${adds}`)
  if (slot === 'kind' && !/\]\s*anchored\s*\)/.test(blanked(query))) throw new Error(`${where} reads the counter with increase but not anchored`)
  if (!oneSum(query)) throw new Error(`${where} does more than sum its figures`)
  // inside the sum: the range function over the records alone
  const inside = insideSum(query, adds, store)
  if (inside.around) throw new Error(`${where} works on ${adds} inside its sum (${inside.around}), not on its records alone`)
  if (inside.stage) throw new Error(`${where} reads its records through ${inside.stage}, which the report does not take`)
  if (inside.reads) throw new Error(`${where} asks ${adds} of ${inside.reads}, not of one selector over its span`)
  return { ref, name: t.legendFormat || ref, store: want.store, query }
}

// Every query the report asks, as text. `range` is the hours in whole minutes. The questions the
// usage dashboard also asks are its own queries filled (`usageVars`); the report's own two (tokens
// by who and kind, and skyggn's ended agent records, which no panel asks as such) match a session
// by every id that starts with what was given, and with none leave the sample session out, as the
// dashboards leave it out unless asked.
export const rangeMinutes = hours => Math.max(1, Math.round(hours * 60))

export function usageQueries({ hours, session }, dashboard = usageDashboard()) {
  const range = `${rangeMinutes(hours)}m`
  const vars = usageVars({ session }, range)
  const ask = slot => FROM_DASHBOARD[slot].refs.map(ref => dashboardQuestion(dashboard, slot, ref, vars))
  const sel = session ? `session_id=~"${session}.*"` : 'session_id!~"sample-.*"'
  const tokens = `claude_code_token_usage_tokens_total{${sel}}`
  const whoKind = { title: 'tokens by who and kind, millions', store: 'prometheus', query: `sum by (query_source, type) (increase(${tokens}[${range}] anchored))`, keys: ['query_source', 'type'], unit: 'M', scale: 1e6 }
  const [spendQ] = ask('spend')
  const spend = { title: 'spend by who, model and effort, USD at API prices, from the api_request records', store: 'loki', query: spendQ.query, keys: FROM_DASHBOARD.spend.by, unit: '$', scale: 1 }
  const split = { m5: ask('m5')[0].query, h1: ask('h1')[0].query, none: ask('none')[0].query }
  const agents = `{service_name="skyggn", event_name="agent"} | ${sel} | state!="running"`
  return { range, kind: ask('kind'), whoKind, spend, split, agents }
}

// The address one question goes to. `now` in ms; a Loki range's ends in ns, as text.
export function askUrl(ports, q, now) {
  if (q.store === 'prometheus') return `http://127.0.0.1:${ports.prometheus}/api/v1/query?${new URLSearchParams({ query: q.query, time: String(now / 1000) })}`
  if (q.store === 'loki') return `http://127.0.0.1:${ports.loki}/loki/api/v1/query?${new URLSearchParams({ query: q.query, time: String(BigInt(Math.round(now)) * 1000000n) })}`
  return `http://127.0.0.1:${ports.loki}/loki/api/v1/query_range?${new URLSearchParams({ query: q.query, start: String(q.start), end: String(q.end), limit: String(q.limit), direction: 'backward' })}`
}

// A Loki range answer as one list of entries, each with its time in ns and its stream's labels.
export function entriesOf(result) {
  return (result ?? []).flatMap(s => (s.values ?? []).map(([ts, line]) => ({ ns: BigInt(ts), labels: s.stream ?? {}, key: `${ts}\n${JSON.stringify(s.stream ?? {})}\n${line}` })))
}

// The newest record of each agent, by time: Loki gives each set of labels as its own stream, in no
// order of time, so the first stream holding an agent is not its newest record.
export function newestAgents(entries) {
  const out = new Map()
  for (const e of [...entries].sort((a, b) => (a.ns < b.ns ? 1 : a.ns > b.ns ? -1 : 0))) {
    const id = e.labels.agent_id
    if (id && !out.has(id)) out.set(id, e.labels)
  }
  return [...out.values()]
}

// Asks every question through `ask` and returns the answers. `ask(q)` gives a store's
// data.result; `end` is the range's end in ns (a BigInt). Skyggn's agent records are read a page
// at a time, newest first, until a page is not full; `cut` says the oldest were left unread.
export async function gather(ask, queries, { hours, end, page = PAGE, maxPages = MAX_PAGES }) {
  const kind = []
  for (const k of queries.kind) kind.push({ name: k.name, result: await ask({ store: k.store, query: k.query }) })
  const whoKind = await ask({ store: queries.whoKind.store, query: queries.whoKind.query })
  const spend = await ask({ store: queries.spend.store, query: queries.spend.query })
  const split = {}
  for (const [k, query] of Object.entries(queries.split)) split[k] = await ask({ store: 'loki', query })
  // the same whole minutes the counters are asked over
  const start = end - BigInt(rangeMinutes(hours) * 60) * 1000000000n
  const seen = new Set()
  const entries = []
  let to = end
  let cut = false
  for (let n = 1; ; n++) {
    const got = entriesOf(await ask({ store: 'lokiRange', query: queries.agents, start, end: to, limit: page }))
    let fresh = 0
    for (const e of got) {
      if (seen.has(e.key)) continue
      seen.add(e.key)
      entries.push(e)
      fresh++
    }
    if (got.length < page || fresh === 0) break
    if (n >= maxPages) {
      cut = true
      break
    }
    // the oldest moment again, since more may share it; what was read is not counted twice
    to = got.reduce((m, e) => (e.ns < m ? e.ns : m), got[0].ns) + 1n
  }
  return { kind, whoKind, spend, split, agents: newestAgents(entries), cut }
}

const num = (v, scale = 1) => {
  if (v === undefined) return '-'
  const x = v / scale
  // a little is never printed as nothing
  return x > 0 && x < 0.05 ? '<0.1' : x.toFixed(1)
}
const valueOf = r => Number(r?.value?.[1])
const field = (m, k) => {
  const x = Number(m[k] ?? 0)
  return Number.isFinite(x) ? x : 0
}
const share = (part, whole) => (whole > 0 ? part / whole : undefined)
const shareText = s => (s === undefined ? '    -  ' : `${(100 * s).toFixed(1).padStart(5)}%${s < LOW_SHARE ? '*' : ' '}`)

// One answer by its labels (`p.keys`): largest first, a row under 0.1% of the whole left out, then
// the whole.
export function figureLines(p, result) {
  const rows = (result ?? []).map(r => ({ r, v: valueOf(r) })).filter(x => Number.isFinite(x.v)).sort((a, b) => b.v - a.v)
  const whole = rows.reduce((t, x) => t + x.v, 0)
  const out = [`--- ${p.title}`]
  if (!rows.length || whole <= 0) return [...out, '  none in the range']
  for (const { r, v } of rows) {
    if (v / whole < 0.001) continue
    const name = p.keys.map(k => String(r.metric?.[k] || '-').slice(0, 22)).join(' / ')
    out.push(`  ${name.padEnd(42)} ${num(v, p.scale).padStart(10)}${p.unit} ${(100 * v / whole).toFixed(1).padStart(5)}%`)
  }
  out.push(`  ${'total'.padEnd(42)} ${num(whole, p.scale).padStart(10)}${p.unit}`)
  return out
}

// The token counter by kind: one answer a kind of the dashboard's, each named by its legend
// (cache reads, cache writes, output, input), as rows of one answer.
export function kindRows(kind) {
  return (kind ?? []).flatMap(({ name, result }) => {
    const vs = (result ?? []).map(valueOf).filter(Number.isFinite)
    return vs.length ? [{ metric: { kind: name }, value: [0, String(vs.reduce((t, v) => t + v, 0))] }] : []
  })
}

export const KIND_LINES = { title: 'tokens by kind, millions', keys: ['kind'], unit: 'M', scale: 1e6 }

const WHO_ORDER = ['main', 'subagent', 'other']

// The written tokens by who: five minutes, one hour, and no split (requests that do not say).
// A column with no answer for that who reads -, never 0.
export function splitRows(split) {
  const by = new Map()
  for (const [col, result] of Object.entries(split ?? {})) {
    for (const r of result ?? []) {
      const v = valueOf(r)
      if (!Number.isFinite(v)) continue
      const who = r.metric?.who || 'other'
      if (!by.has(who)) by.set(who, {})
      by.get(who)[col] = (by.get(who)[col] ?? 0) + v
    }
  }
  const rank = w => (WHO_ORDER.includes(w) ? WHO_ORDER.indexOf(w) : WHO_ORDER.length)
  return [...by].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0])).map(([who, v]) => ({ who, ...v }))
}

export function splitLines(split) {
  const rows = splitRows(split)
  const out = ['--- written to the cache by who, millions: kept 5 min, kept 1 h, no split']
  if (!rows.length) return [...out, '  none written in the range']
  for (const r of rows) out.push(`  ${r.who.padEnd(12)} ${num(r.m5, 1e6).padStart(8)} ${num(r.h1, 1e6).padStart(8)} ${num(r.none, 1e6).padStart(8)}`)
  if (rows.every(r => r.m5 === undefined && r.h1 === undefined)) out.push('  no request here says how long its write is kept (a build that does not send it): all under no split')
  return out
}

// By workflow, then by agent, from each agent's newest ended record.
export function agentLines(agents, cut = false) {
  const out = [`--- agents that ended in the range: ${agents.length}${cut ? ` (only the newest ${PAGE * MAX_PAGES} records were read)` : ''}`]
  if (!agents.length) return out
  const by = new Map()
  for (const m of agents) {
    const w = m.workflow_name || '(no workflow)'
    const b = by.get(w) ?? { n: 0, tokens: 0, read: 0, steps: 0, ms: 0 }
    b.n += 1
    b.tokens += field(m, 'tokens')
    b.read += field(m, 'cache_read_tokens')
    b.steps += field(m, 'steps')
    b.ms += field(m, 'duration_ms')
    by.set(w, b)
  }
  out.push('--- by workflow: agents, tokens M (each agent\'s whole run), cache-read share, steps, agent-hours')
  for (const [w, b] of [...by].sort((a, c) => c[1].tokens - a[1].tokens || a[0].localeCompare(c[0]))) {
    out.push(`  ${w.slice(0, 34).padEnd(34)} ${String(b.n).padStart(3)} ${num(b.tokens, 1e6).padStart(8)} ${shareText(share(b.read, b.tokens))} ${String(Math.round(b.steps)).padStart(6)} ${num(b.ms, 3.6e6).padStart(6)}`)
  }
  const sorted = [...agents].sort((a, b) => field(b, 'tokens') - field(a, 'tokens'))
  const shown = sorted.slice(0, SHOWN_AGENTS)
  out.push(`--- by agent: tokens M (its whole run), cache-read share, steps, tokens a step K, hours, workflow / agent [state]${sorted.length > shown.length ? ` (the ${shown.length} with the most tokens)` : ''}`)
  for (const m of shown) {
    const t = field(m, 'tokens')
    const st = field(m, 'steps')
    const perStep = st > 0 ? (t > 0 && t / st < 500 ? '<1' : (t / st / 1e3).toFixed(0)) : '-'
    out.push(`  ${num(t, 1e6).padStart(7)} ${shareText(share(field(m, 'cache_read_tokens'), t))} ${String(Math.round(st)).padStart(5)} ${perStep.padStart(6)} ${num(field(m, 'duration_ms'), 3.6e6).padStart(5)}  ${(m.workflow_name || '').slice(0, 24)} / ${(m.agent_name || '').slice(0, 26)} [${m.state ?? '-'}]`)
  }
  if (agents.some(m => field(m, 'tokens') > 0 && field(m, 'cache_read_tokens') / field(m, 'tokens') < LOW_SHARE)) {
    out.push(`  * read under ${LOW_SHARE * 100}% of its tokens from the cache`)
  }
  return out
}

// The whole report, a line each.
export function usageReport({ hours, session }, queries, answers) {
  return [
    `range: the last ${hours} h; session: ${session || 'all'}; dollars are Claude Code's estimate at API prices`,
    ...figureLines(KIND_LINES, kindRows(answers.kind)),
    ...figureLines(queries.whoKind, answers.whoKind),
    ...figureLines(queries.spend, answers.spend),
    ...splitLines(answers.split),
    ...agentLines(answers.agents, answers.cut),
  ]
}

// --- note: an annotation in Grafana, tagged skyggn, which the usage dashboard shows ---

export const NOTE_TAG = 'skyggn'
export const NOTE_MAX = 500

// The forms `--at` takes after the time, as the help and docs/grafana.md name them.
export const AT_FORMS = '"2026-10-14 09:30" (this machine\'s time), "2026-10-14 09:30Z" or "2026-10-14 09:30+02:00"'

// `--at`'s value as ms: a date and a time, then nothing (this machine's zone), Z, or an offset
// +hh:mm or -hh:mm. Anything else after the time is refused: Date.parse reads some words as a
// month and would move the date without a word.
export function atTime(text) {
  const t = String(text ?? '').trim()
  const said = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(:\d{2}(\.\d+)?)?(.*)$/.exec(t)
  if (said && !/^(Z|[+-]([01]\d|2[0-3]):[0-5]\d)?$/.test(said[8])) throw new Error(`--at takes after the time nothing, Z or +hh:mm / -hh:mm: ${AT_FORMS}, not "${hideSecrets(t)}"`)
  const ms = said ? Date.parse(t) : NaN
  if (!Number.isFinite(ms)) throw new Error(`--at takes a date and a time: ${AT_FORMS}, not "${hideSecrets(t)}"`)
  // Date.parse moves a day or an hour that does not exist (30 February, 24:00, a year 0000, a time
  // the clocks skip) to another moment without a word: each part must be as it was typed
  const [y, mo, d, h, mi] = said.slice(1, 6).map(Number)
  const real = y >= 1970 && mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(y, mo, 0)).getUTCDate() && h <= 23 && mi <= 59
  const at = new Date(ms)
  const asTyped = said[8] !== '' || (at.getFullYear() === y && at.getMonth() + 1 === mo && at.getDate() === d && at.getHours() === h && at.getMinutes() === mi)
  if (!real || !asTyped) throw new Error(`--at "${t}" is not a moment that exists here: ${AT_FORMS}`)
  return ms
}

// What is posted to Grafana's /api/annotations: an organization's annotation (on no one
// dashboard), so every dashboard that shows the tag shows it.
export function noteBody(words, at, now = Date.now()) {
  const text = words.join(' ').trim()
  if (!text) throw new Error('note needs words: node scripts/grafana.mjs note "cache lifetime changed" [--at "2026-10-14 09:30"]')
  if (text.length > NOTE_MAX) throw new Error(`a note is ${NOTE_MAX} characters at most, not ${text.length}`)
  return { time: at === undefined ? now : atTime(at), tags: [NOTE_TAG], text }
}

const two = n => String(n).padStart(2, '0')
// A moment as this machine reads it: 2026-10-14 09:30
export const localStamp = ms => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}

// The line for Grafana's answer to a note.
export function noteAnswer(status, body, ms) {
  if (status >= 200 && status < 300) return { ok: true, line: `noted at ${localStamp(ms)} with the tag ${NOTE_TAG}: the usage dashboard shows it` }
  if (status === 401 || status === 403) return { ok: false, line: `Grafana refused the note (HTTP ${status}): its visitor with no login may not add one here (SKYGGN_GRAFANA_ANONYMOUS_ROLE is Viewer?); add it in Grafana by hand with the tag ${NOTE_TAG}` }
  return { ok: false, line: `Grafana refused the note: HTTP ${status} ${String(body ?? '').slice(0, 200).replace(/\s+/g, ' ').trim()}` }
}
