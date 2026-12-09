// What a remote is sent for a list of groups, by the rules alone: a model the every-list spec and the
// Alloy check hold the rendered branch to. Written from the rules, not from the code that renders
// the branch (scripts/lib/grafana.mjs), and sharing none of it: this file imports node's own
// modules alone, and the renderer never imports this file (the every-list spec holds both).
//
// The rules, as the contract (grafana/contract/records.v1.json) states them:
// - a record goes when its group, and every group it needs, is on;
// - a key on it goes when its record goes and its place allows: record and always, whenever the
//   record goes; a group, when that group is on; two groups joined by +, when both are on; words,
//   never and label, not at all (the label is set apart, by the person's choice);
// - a tool's name masked builtin-tools goes masked unless the place of its whole value is on;
// - a model's name masked model-arn goes masked whatever the list: a value that begins arn: goes
//   as what follows its last slash;
// - a span event goes by its place, its keys by theirs;
// - a resource key goes on the resource of a service with a record that goes, by its place;
// - a record field (a time, a trace id, a body) goes by its place, and one that does not go is
//   cleared, or kept back with what holds it (an exemplar, a span link), or left behind by the
//   rebuild of each resource (a resource's entity refs and its dropped count);
// - a value the record needs more groups for holds its record back while they are off;
// - the mark says the list, in the contract's order;
// - a list refused: a group that needs another without it, a group that sends nothing alone, a
//   name that is no group, a name twice.

const IS = (place, on, groups) => {
  if (place === 'record' || place === 'always') return true
  if (place === 'words' || place === 'never' || place === 'label') return false
  if (groups.includes(place)) return on.has(place)
  const both = typeof place === 'string' ? place.split('+') : []
  if (both.length === 2 && both.every(g => groups.includes(g))) return both.every(g => on.has(g))
  throw new Error(`no place ${JSON.stringify(place)}`)
}

// The line that refuses a list, or null.
export function refused(contract, list) {
  const groups = contract.groups.map(g => g.name)
  for (const name of list) if (!groups.includes(name)) return `no group "${name}": the groups are ${groups.join(', ')}`
  for (const name of groups) if (list.filter(x => x === name).length > 1) return `${name} is named twice`
  for (const name of groups) {
    const need = (contract.needs[name] ?? []).filter(n => !list.includes(n))
    if (list.includes(name) && need.length) return `${name} needs ${need.join(' and ')}: its totals add up per session`
  }
  if (list.length === 1 && contract.alone.includes(list[0])) {
    const line = contract.groups.find(g => g.name === list[0]).line
    return `${list[0]} alone sends nothing: it ${line.slice(0, line.indexOf(':'))}`
  }
  return null
}

// What a list sends: { records: { metrics|logs|traces: { "<service> <name>": { keys, masked, arns,
// events: { <name>: keys } } } }, resource: { <service>: keys }, cleared: { resource, scope,
// metrics, logs, traces: fields }, clearTrace, asks: [{ service, record, key, values }], mark: { key,
// value } }. Keys sorted, each once.
export function expected(contract, list) {
  const groups = contract.groups.map(g => g.name)
  const on = new Set(list)
  const is = p => IS(p, on, groups)
  const sorted = a => [...new Set(a)].sort()
  const out = { records: { metrics: {}, logs: {}, traces: {} }, resource: {}, cleared: {}, clearTrace: false, asks: [], mark: null }
  const sent = new Set()
  for (const r of contract.records) {
    if (!on.has(r.group) || !(r.needs ?? []).every(g => on.has(g))) continue
    sent.add(r.service)
    const attrs = [...(contract.services[r.service].shared[r.signal] ?? []), ...r.attributes]
    const keys = sorted(attrs.filter(a => is(a.place)).map(a => a.key))
    const masked = sorted(attrs.filter(a => a.mask === 'builtin-tools' && is(a.place) && !is(a.whole ?? 'never')).map(a => a.key))
    const arns = sorted(attrs.filter(a => a.mask === 'model-arn' && is(a.place)).map(a => a.key))
    for (const a of attrs) if (a.mask !== undefined && a.mask !== 'builtin-tools' && a.mask !== 'model-arn') throw new Error(`no mask ${JSON.stringify(a.mask)}`)
    const events = {}
    for (const e of r.events ?? []) if (is(e.place)) events[e.name] = sorted(e.attributes.filter(a => is(a.place)).map(a => a.key))
    out.records[r.signal][`${r.service} ${r.name}`] = { keys, masked, arns, events }
    for (const v of r.valueNeeds ?? []) {
      if (!v.needs.every(g => on.has(g))) out.asks.push({ service: r.service, record: r.name, key: v.key, values: [...v.is] })
    }
  }
  for (const [service, s] of Object.entries(contract.services)) {
    if (sent.has(service)) out.resource[service] = sorted(s.resource.filter(a => is(a.place)).map(a => a.key))
  }
  for (const [kind, fields] of Object.entries(contract.fields)) out.cleared[kind] = sorted(fields.filter(f => !is(f.place)).map(f => f.field))
  out.clearTrace = Object.keys(out.records.logs).length > 0 && (out.cleared.logs.includes('trace_id') || out.cleared.logs.includes('span_id'))
  out.mark = { key: contract.mark.key, value: groups.filter(g => on.has(g)).join(',') }
  return out
}
