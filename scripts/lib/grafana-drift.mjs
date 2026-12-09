// The pure part of what `node scripts/grafana.mjs status` says of names the stack's own stores
// hold over the last day that the contract does not list: what it asks the stores (two rounds of
// label values, read-only), how it reads their answers, and the lines it prints. The command does
// the asking, on loopback, of the stores that are up.
//
// A name is judged by the contract alone, through `serviceOf` and `familyOf` in grafana.mjs: no
// name or prefix of a family is written here. A name a store hands back is printed only when it
// has the shape of the engine's own names (an event, a metric, a span, a service name of the
// family) and holds no run of digits, no address and no id; any other is counted, never shown, and
// a name a question would have to quote is never written into one.
//
//   DAY_MS, STORED_NAMES                  the window asked, the engine's metrics as Prometheus stores them
//   driftAsks(now)                        round one: the service names each store holds
//   heldNames(round), answering(round)    the names round one gave, the stores that answered it
//   driftDetails(contract, names, now, stores)  round two: the family's events, metrics and spans
//   gather(asks, results)                 the answers of a round, store by store
//   driftLines(contract, answers)         the lines status prints; none when all is known
//   lastClaudeSelector(contract)          the Loki selector of status's `last claude` line
import { familyMatcher, familyOf, safe, serviceOf } from './grafana.mjs'

export const DAY_MS = 86_400_000
// a store's clock a little ahead of this one's still answers
const AHEAD_MS = 60_000
const STORES = ['loki', 'prometheus', 'tempo']
const SHOWN_STORE = { loki: 'Loki', prometheus: 'Prometheus', tempo: 'Tempo' }
// the most names a line shows, and the longest name it shows (a metric's stored spelling adds its
// unit and _total, so it may be longer)
export const MOST = 4
export const LONGEST = 40
export const LONGEST_METRIC = 64
const pad = s => s.padEnd(13)

// The engine's metrics as Prometheus stores them: the contract's name to its one stored spelling
// (seen in the stores: the unit and _total are added by the store's translation, which the
// contract does not hold). The spec holds the keys to the contract's metrics of the family. A
// listed metric sent with another unit or kind is stored under another spelling of its stem.
export const STORED_NAMES = {
  'claude_code.cost.usage': 'claude_code_cost_usage_USD_total',
  'claude_code.token.usage': 'claude_code_token_usage_tokens_total',
  'claude_code.active_time.total': 'claude_code_active_time_seconds_total',
  'claude_code.session.count': 'claude_code_session_count_total',
  'claude_code.lines_of_code.count': 'claude_code_lines_of_code_count_total',
  'claude_code.code_edit_tool.decision': 'claude_code_code_edit_tool_decision_total',
  'claude_code.commit.count': 'claude_code_commit_count_total',
}
// A listed metric's stem as Prometheus writes it: dots as _, a name's own _total moved to the end
// (claude_code.active_time.total is stored claude_code_active_time_seconds_total).
const stemOf = name => name.replaceAll('.', '_').replace(/_total$/, '')
// every series Prometheus makes of a resource, whatever the sender
const RESOURCE_SERIES = 'target_info'

// A name that can be written into a question as it is: the characters the contract's own names
// may hold (grafana.mjs's safe()).
const askable = name => {
  if (typeof name !== 'string') return false
  try { return safe(name) === name } catch { return false }
}

// A name of plain words, the shape the engine's own names have: words split by `seps`, each lower-
// case letters ending in at most two digits (feedback_survey_v2), or with `units` a word of up to
// five capitals (a metric's USD); so a word all digits, a long run of digits, an address (10.0.0.5,
// 192_168_0_1) or an id that mixes letters and digits (9f8e7d6c) is counted, never shown.
const plain = (name, seps, { units = false } = {}) => typeof name === 'string' && name.length > 0 &&
  name.split(seps).every(w => /^[a-z]+[0-9]{0,2}$/.test(w) || (units && /^[A-Z]{1,5}$/.test(w)))

const lastDay = now => ({ from: now - DAY_MS, to: now + AHEAD_MS })
const nanos = ms => String(BigInt(Math.floor(ms)) * 1_000_000n)
const seconds = ms => String(Math.floor(ms / 1000))

// Round one: the service names each store holds over the last day. [{ store, path }]
export function driftAsks(now) {
  const { from, to } = lastDay(now)
  const s = new URLSearchParams({ start: seconds(from), end: seconds(to) })
  return [
    { store: 'loki', path: `/loki/api/v1/label/service_name/values?${new URLSearchParams({ start: nanos(from), end: nanos(to) })}` },
    { store: 'prometheus', path: `/api/v1/label/service_name/values?${s}` },
    { store: 'tempo', path: `/api/v2/search/tag/resource.service.name/values?${s}` },
  ]
}

// The values one answer holds, or undefined when it is not a store's answer of that kind: Loki's
// and Prometheus's `data`, an array of strings (a `status` other than success fails it); Tempo's
// `tagValues`, an array of `{ value }`. Loki asked of names it holds none of answers
// `{"status":"success"}` with no `data` at all (seen on Loki 3.7.10, on a fresh store and for a
// service it holds no records of): that is an empty list, not a store that did not answer.
function valuesOf(store, body) {
  if (!body || typeof body !== 'object') return undefined
  if (store === 'tempo') {
    const t = body.tagValues
    return Array.isArray(t) && t.every(v => v && typeof v.value === 'string') ? t.map(v => v.value) : undefined
  }
  if (Object.hasOwn(body, 'status') && body.status !== 'success') return undefined
  if (!Object.hasOwn(body, 'data')) return body.status === 'success' ? [] : undefined
  return Array.isArray(body.data) && body.data.every(v => typeof v === 'string') ? body.data : undefined
}

// A round's answers, store by store: { loki: [answer, …], … }, a store not asked left out.
// `results` are in the order of `asks`; an answer is the parsed body, or `{ failed }`.
export function gather(asks, results) {
  const out = {}
  asks.forEach((a, i) => { (out[a.store] ??= []).push(results[i]) })
  return out
}

// What one store said in a round: its values, undefined when it was not asked, null when any of
// its answers is not a store's answer.
function said(round, store) {
  const v = round?.[store]
  if (v === undefined) return undefined
  const all = []
  for (const body of Array.isArray(v) ? v : [v]) {
    const got = valuesOf(store, body)
    if (!got) return null
    all.push(...got)
  }
  return all
}

// The stores that were asked in a round and answered it.
export const answering = round => STORES.filter(s => Array.isArray(said(round, s)))

// Every service name round one gave, once.
export const heldNames = round => [...new Set(STORES.flatMap(s => said(round, s) ?? []))]

// The services whose family the contract names (today Claude Code alone).
const owners = contract => [...new Set(familyOf(contract).map(f => f.service))]

// The names of a family service that can be asked about: the key and every family name a store
// holds, each one a question can hold as it is.
function asked(contract, names) {
  const own = owners(contract)
  return [...new Set(names)].filter(n => own.includes(serviceOf(contract, n)) && askable(n)).sort()
}

// Round two: for the family's names, the event names Loki holds (one question a name), the metric
// names Prometheus holds and the span names Tempo holds (one question each), over the last day.
// Only of `stores` (those that answered round one); [] when no name of the family is held.
export function driftDetails(contract, names, now, stores = STORES) {
  const ask = asked(contract, names)
  if (!ask.length) return []
  const { from, to } = lastDay(now)
  const s = { start: seconds(from), end: seconds(to) }
  const out = []
  if (stores.includes('loki')) {
    for (const n of ask) out.push({ store: 'loki', path: `/loki/api/v1/label/event_name/values?${new URLSearchParams({ query: `{service_name="${n}"}`, start: nanos(from), end: nanos(to) })}` })
  }
  if (stores.includes('prometheus')) {
    const q = new URLSearchParams(ask.map(n => ['match[]', `{service_name="${n}"}`]))
    for (const [k, v] of Object.entries(s)) q.append(k, v)
    out.push({ store: 'prometheus', path: `/api/v1/label/__name__/values?${q}` })
  }
  if (stores.includes('tempo')) {
    const q = `{ ${ask.map(n => `resource.service.name = "${n}"`).join(' || ')} }`
    out.push({ store: 'tempo', path: `/api/v2/search/tag/name/values?${new URLSearchParams({ q, ...s })}` })
  }
  return out
}

// The first part of the engine's own metric and span names, read off the contract's records of
// the service (claude_code for claude-code); undefined when they do not share one.
function spaceOf(contract, service) {
  const firsts = new Set(contract.records.filter(r => r.service === service && r.signal !== 'logs').map(r => r.name.split('.')[0]))
  return firsts.size === 1 ? [...firsts][0] : undefined
}

// "a, b and 1 other", at most MOST names shown; a name `ok` refuses is counted, never shown.
function listed(names, ok) {
  const all = [...new Set(names)].sort()
  const shown = all.filter(ok)
  const first = shown.slice(0, MOST)
  const rest = all.length - first.length
  if (!first.length) return `${rest} not shown`
  if (!rest) return first.join(', ')
  return `${first.join(', ')} and ${rest} ${shown.length > MOST ? 'more' : rest > 1 ? 'others' : 'other'}`
}

const and = words => words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]

// The lines status prints of what the stores hold that the contract does not list, from
// `answers` = { names, details }, each a round as `gather` gives it (a store not asked left out,
// as a store that is down is): a family name other than the key held, each kind of the family's
// names the contract does not list (events, metrics, spans), metrics that begin as a listed one's
// stored name, service names outside the contract, and the stores that did not answer, in one
// line. [] when all is known and every store asked answered.
export function driftLines(contract, answers) {
  const own = owners(contract)
  const failed = STORES.filter(s => said(answers.names, s) === null || said(answers.details, s) === null)
  const held = heldNames(answers.names)
  const lines = []
  const families = familyOf(contract)
  for (const service of own) {
    const family = held.filter(n => n !== service && serviceOf(contract, n) === service)
    // a family name is shown when what follows its prefix is plain words joined by hyphens
    const tail = n => n.slice(families.find(f => f.service === service && n.startsWith(f.prefix)).prefix.length)
    const familyOk = n => askable(n) && n.length <= LONGEST && plain(tail(n), '-')
    if (family.length) lines.push(`${pad('claude names')}${listed(family, familyOk)}: Claude Code's, sent to a remote as ${service}`)
  }
  const outside = held.filter(n => serviceOf(contract, n) === undefined)
  // a service name outside the contract is shown only when it is plain words joined by hyphens,
  // the first a family service's first word (claude-desktop)
  const firstWords = own.map(s => s.split('-')[0])
  const outsideOk = n => n.length <= LONGEST && plain(n, '-') && firstWords.includes(n.split('-')[0])
  if (outside.length) lines.push(`${pad('unlisted')}names ${listed(outside, outsideOk)}: not in the contract, so no remote is sent their records`)
  const records = contract.records.filter(r => own.includes(r.service))
  const spaces = own.map(s => spaceOf(contract, s)).filter(Boolean)
  // a listed metric of the family under another spelling of its stem (another unit or kind):
  // a remote's filter reads the metric's name as sent, so it may well be sent
  const stems = Object.keys(STORED_NAMES).map(stemOf)
  const ofStem = n => stems.some(st => n === st || n.startsWith(`${st}_`))
  const NOT_SENT = ': Claude Code\'s, not in the contract, so no remote is sent them'
  const metricOk = n => n.length <= LONGEST_METRIC && spaces.some(p => n.startsWith(`${p}_`) && plain(n.slice(p.length + 1), '_', { units: true }))
  const kinds = [
    {
      kind: 'events', store: 'loki',
      known: new Set(records.filter(r => r.signal === 'logs').map(r => r.name)),
      ok: n => n.length <= LONGEST && plain(n, '_'), says: NOT_SENT,
    },
    {
      kind: 'metrics', store: 'prometheus', only: n => !ofStem(n),
      known: new Set([...Object.values(STORED_NAMES), RESOURCE_SERIES]),
      ok: metricOk, says: NOT_SENT,
    },
    {
      kind: 'spellings', store: 'prometheus', only: ofStem,
      known: new Set([...Object.values(STORED_NAMES), RESOURCE_SERIES]),
      ok: metricOk,
      says: ': Claude Code\'s, each begins as a listed metric\'s stored name: that metric under another unit or kind goes to a remote with its group, a metric not in the contract does not',
    },
    {
      kind: 'spans', store: 'tempo',
      known: new Set(records.filter(r => r.signal === 'traces').map(r => r.name)),
      ok: n => n.length <= LONGEST && spaces.some(p => n.startsWith(`${p}.`) && plain(n.slice(p.length + 1), /[._]/)), says: NOT_SENT,
    },
  ]
  for (const { kind, store, known, ok, only = () => true, says } of kinds) {
    const unknown = (said(answers.details, store) ?? []).filter(n => !known.has(n) && only(n))
    if (unknown.length) lines.push(`${pad('unlisted')}${kind} ${listed(unknown, ok)}${says}`)
  }
  if (failed.length) lines.push(`${pad('unlisted')}unknown: ${and(failed.map(s => SHOWN_STORE[s]))} did not answer`)
  return lines
}

// The Loki selector of status's `last claude` line: the family's services and every name of their
// families (grafana.mjs's familyMatcher, each `.` written [.] so it matches itself alone).
export const lastClaudeSelector = contract => `{${familyMatcher(contract)}}`
