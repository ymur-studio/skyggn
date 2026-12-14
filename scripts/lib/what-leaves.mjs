// What leaves this machine for a remote, group by group, read from the contract, the model of what a
// list sends (scripts/lib/grafana-model.mjs) and the shipped dashboards: what each group sends, which
// panel or picker needs it to draw and which shows more with it, and the page docs/what-leaves.md
// made from them. Pure but for the reads of the repo's files.
//
//   readsOf(dashboards, usageQueries, contract)  each panel's, picker's and usage report query's
//                                 reads: the keys it reads, record by record, and its need
//   needOf(family, more, contract) a need from the ways a panel draws and the groups it reads more of:
//                                 { and } or { or } or both, and { more }
//   needsText(need, contract)     its tail: `Needs: sessions and requests. More with agents.`
//   withNeeds(text, need, contract), bodyOf(text)  a description with its tail, and without it
//   PANEL_NEEDS                   the need of every panel with a target and every picker that reads a
//                                 store, held by hand and checked against readsOf
//   drawnOf(needs, contract)      the groups some panel or picker reads, to draw or to show more
//   unreasoned(contract, reads)   every key a group carries that nothing reads and no reason explains
//   falseReasons(contract, reads) every reason that says no panel reads a key some query reads
//   sendsOf(contract)             what each group sends, from the model: its records with their keys,
//                                 and what it adds to the records of other groups
//   whatLeaves(contract, needs)   the text of docs/what-leaves.md
//   PROOFS                        the tests that hold each sentence of the page that claims for every case
//   usageReads(root)              the usage report's queries
//
// The dashboards are boards as scripts/lib/dashboard-files.mjs reads them (loadBoards): each
// panel's queries, transformations and field config, and each variable, by v2's own keys.
//
// A panel draws when one of its reads draws: a read draws from a record when the record's group, the
// groups it needs, and the place of every key the read filters on or splits its rows by are on. What
// the panel reads besides (a column, a link's hidden field, a name joined in, a key of a fallback that
// fills a zero) is what it shows more with.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { panelsOf, variablesOf } from './dashboard-files.mjs'
import { groupsOf, listRefusal } from './grafana.mjs'
import { expected } from './grafana-model.mjs'
import { usageQueries } from './grafana-usage.mjs'

export const PAGE = join('docs', 'what-leaves.md')

// The need of every panel with a target and every picker that reads a store, by
// `<dashboard uid>/<panel title>` (the panel's kind, its visualization, after its title where the
// title is on the dashboard twice) or `<dashboard uid>/$<variable>`. `and`: each group named must be
// on for the panel to draw; `or`: one of them is enough, beside `and` when both are given; `more`: the
// groups it shows more with. A group another group needs (sessions, for usage) is not named beside
// it. The dashboards spec holds each equal to what the panel's queries read (readsOf) and to the
// panel's own tail.
export const PANEL_NEEDS = {
  'skyggn-overview/$machine': { and: ['usage'] },
  'skyggn-overview/$session': { and: ['sessions'] },
  'skyggn-overview/Sessions stat': { and: ['sessions'] },
  'skyggn-overview/Agents stat': { and: ['agents'] },
  'skyggn-overview/Workflow runs stat': { and: ['agents'] },
  'skyggn-overview/Failed agents': { and: ['agents'], more: ['sessions'] },
  'skyggn-overview/Cost at API prices': { and: ['requests'] },
  'skyggn-overview/All tokens': { and: ['usage'] },
  'skyggn-overview/Agents at work': { and: ['sessions', 'agents'] },
  'skyggn-overview/Agent tokens': { and: ['sessions', 'agents'] },
  'skyggn-overview/Tokens by type': { and: ['usage'] },
  'skyggn-overview/Cost by model': { and: ['requests'] },
  'skyggn-overview/Memory': { and: ['machine'] },
  'skyggn-overview/Load': { and: ['machine'] },
  'skyggn-overview/GPU': { and: ['machine'] },
  'skyggn-overview/GPU heat and power': { and: ['machine'] },
  'skyggn-overview/Sessions table': { and: ['sessions'], more: ['usage', 'requests', 'agents'] },
  'skyggn-overview/Workflows': { and: ['agents'] },
  'skyggn-overview/Agent types': { and: ['agents'], more: ['names'] },
  'skyggn-overview/Agents table': { and: ['agents'], more: ['requests', 'names'] },
  'skyggn-overview/Workflow runs table': { and: ['agents'] },
  'skyggn-overview/Background tasks': { and: ['agents'] },
  'skyggn-overview/Tools': { and: ['tools'], more: ['names'] },
  'skyggn-overview/Failures': { or: ['requests', 'agents'] },
  'skyggn-overview/Groups sent': { or: ['sessions', 'requests', 'agents', 'tools', 'prompts', 'detail', 'machine'] },
  'skyggn-session/$machine': { and: ['usage'] },
  'skyggn-session/$session': { and: ['sessions'] },
  'skyggn-session/Project': { and: ['sessions'] },
  'skyggn-session/Started': { and: ['sessions'] },
  'skyggn-session/Agents stat': { and: ['sessions', 'agents'] },
  'skyggn-session/Failed agents': { and: ['sessions', 'agents'] },
  'skyggn-session/Cost at API prices': { and: ['sessions', 'requests'] },
  'skyggn-session/All tokens': { and: ['usage'] },
  'skyggn-session/Agents over time': { and: ['sessions', 'agents'], more: ['requests'] },
  'skyggn-session/Agents table': { and: ['sessions', 'agents'], more: ['requests', 'names'] },
  'skyggn-session/Workflow runs': { and: ['sessions', 'agents'] },
  'skyggn-session/Cost by agent': { and: ['sessions', 'requests', 'agents'] },
  'skyggn-session/Background tasks': { and: ['sessions', 'agents'] },
  'skyggn-session/Requests': { and: ['sessions', 'requests'], more: ['agents', 'prompts', 'names'] },
  'skyggn-session/Tool results': { and: ['sessions', 'tools'], more: ['requests', 'agents', 'prompts', 'names'] },
  'skyggn-session/Failures': { and: ['sessions'], or: ['requests', 'agents'] },
  'skyggn-session/Asked you': { and: ['sessions', 'prompts'] },
  'skyggn-usage/$machine': { and: ['usage'] },
  'skyggn-usage/$session': { and: ['sessions'] },
  'skyggn-usage/Cost at API prices': { and: ['requests'] },
  'skyggn-usage/All tokens': { and: ['usage'] },
  'skyggn-usage/Cache reads': { and: ['usage'] },
  'skyggn-usage/Cache writes': { and: ['usage'] },
  'skyggn-usage/In the figures': { and: ['requests'], more: ['sessions'] },
  'skyggn-usage/Big writes': { and: ['requests'] },
  'skyggn-usage/Per M tokens': { and: ['requests'] },
  'skyggn-usage/Per M output': { and: ['requests'] },
  'skyggn-usage/Read per written': { and: ['requests'] },
  'skyggn-usage/Tokens by kind': { and: ['usage'] },
  'skyggn-usage/Token share': { and: ['usage'] },
  'skyggn-usage/Cache writes by who': { and: ['usage'] },
  'skyggn-usage/Writes by session': { and: ['usage'] },
  'skyggn-usage/Written: 5 min, 1 h': { and: ['requests'] },
  'skyggn-usage/Spend so far': { and: ['requests'] },
  'skyggn-usage/Spend an hour': { and: ['requests'] },
  'skyggn-usage/Cost by model': { and: ['requests'] },
  'skyggn-usage/Cost by source': { and: ['requests'] },
  'skyggn-usage/Avoidable spend': { and: ['requests'], more: ['agents'] },
  'skyggn-usage/Model and effort': { and: ['requests'] },
  'skyggn-usage/Big cache writes': { and: ['requests'], more: ['sessions', 'agents'] },
  'skyggn-usage/Workflows': { and: ['agents'] },
  'skyggn-usage/Workflow runs': { and: ['agents'], more: ['requests'] },
  'skyggn-usage/Agents': { and: ['agents'], more: ['requests'] },
  'skyggn-usage/Main context': { and: ['sessions', 'requests'] },
}

// --- the contract: groups, what a group needs, and each record's keys as a store names them ---

const namesOf = contract => groupsOf(contract).map(g => g.name)
// A set of groups with every group each of them needs.
function closed(groups, contract) {
  const out = new Set(groups)
  for (let grew = true; grew;) {
    grew = false
    for (const g of [...out]) for (const n of contract.needs?.[g] ?? []) if (!out.has(n)) { out.add(n); grew = true }
  }
  return out
}
// The groups in the contract's order.
const ordered = (set, contract) => namesOf(contract).filter(g => set.has(g))
// A set of groups without those another of them needs: usage stands for usage and sessions.
function reduced(set, contract) {
  return new Set([...set].filter(g => ![...set].some(h => h !== g && closed([h], contract).has(g))))
}

// What a store calls a key: Loki and Prometheus write a dot as an underscore; Prometheus names the
// label `instance` and the sender's name `job`; Tempo reads `span.<key>` and `resource.<key>`.
function storedNames(key, signal, contract) {
  if (signal === 'traces') return [`span.${key}`, `resource.${key}`, key]
  const flat = key.replace(/\./g, '_')
  if (signal === 'metrics' && key === contract.label.key) return ['instance', flat]
  if (signal === 'metrics' && key === 'service.name') return ['job', flat]
  return [flat]
}

// Every record, with the keys it carries by their stored names: its own attributes first, then its
// service's shared and resource keys, the record's fields, the label and the mark.
function indexOf(contract) {
  const groups = namesOf(contract)
  const records = contract.records.map(r => {
    const svc = contract.services[r.service] ?? {}
    const keys = new Map()
    const add = (key, place, from, whole) => {
      for (const n of storedNames(key, r.signal, contract)) if (!keys.has(n)) keys.set(n, { key, place, from, whole })
    }
    for (const a of r.attributes ?? []) add(a.key, a.place, 'attribute', a.whole)
    for (const a of svc.shared?.[r.signal] ?? []) add(a.key, a.place, 'shared', a.whole)
    for (const a of svc.resource ?? []) add(a.key, a.place, 'resource')
    for (const f of contract.fields?.[r.signal] ?? []) add(f.field, f.place, 'field')
    add(contract.label.key, 'label', 'label')
    add(contract.mark.key, contract.mark.place, 'mark')
    return { id: `${r.service}/${r.name}`, service: r.service, name: r.name, signal: r.signal, group: r.group, needs: r.needs ?? [], keys }
  })
  return { groups, records }
}

// The groups a place names: none for a key that goes with its record, always, with the label or as
// words (the panels show an id or their own word where a word was not sent).
function groupsOfPlace(place, groups, what) {
  if (place === 'record' || place === 'always' || place === 'label' || place === 'words') return []
  if (place === 'never') throw new Error(`${what} reads a key that never leaves`)
  const named = place.split('+')
  if (!named.every(g => groups.includes(g))) throw new Error(`${what}: no group "${place}"`)
  return named
}

// --- reading a query ---

// A text with what is quoted blanked to spaces of the same length, so a place keeps its index.
const blank = text => text.replace(/"(?:[^"\\]|\\.)*"|`[^`]*`/g, m => `${m[0]}${' '.repeat(m.length - 2)}${m.at(-1)}`)
// Whether a matcher holds for a value: equal, a regex that matches it whole, or a number compared.
function holds(m, value) {
  if (m.number) return false
  if (m.op === '=' || m.op === '==') return m.value === value
  if (m.op === '!=') return m.value !== value
  const re = new RegExp(`^(?:${m.value})$`)
  return m.op === '=~' ? re.test(value) : !re.test(value)
}
// A sender's name as the contract has it: the engine's family by its own name.
const isService = (m, service) => holds(m, service) || (service === 'claude-code' && holds(m, 'claude-code-desktop'))

// The keys each picker matches by: a picker on another key is not read.
const PICKER_KEYS = { session: ['session_id', 'span.session.id'], sample: ['session_id', 'span.session.id'], machine: ['instance', 'service_instance_id'], run: ['workflow_run_id'] }
// What each picker holds as a dashboard opens: the value of All where All is the default, the value
// shown, or one value picked (an id) where the picker has no All.
function defaultsOf(d) {
  const out = new Map()
  for (const { kind, name, spec: v } of variablesOf(d)) {
    if (kind === 'DatasourceVariable') continue
    const current = v.current?.value
    if (kind === 'CustomVariable') out.set(name, current ?? v.options?.[0]?.value ?? String(v.query).split(',')[0].split(' : ').at(-1).trim())
    else if (kind === 'TextVariable') out.set(name, current ?? v.query ?? '')
    else if (v.includeAll && (current === undefined || current === '$__all' || (Array.isArray(current) && current.includes('$__all')))) {
      if (v.allValue === undefined) throw new Error(`${d.name}/$${name}: All with no value of its own`)
      out.set(name, v.allValue)
    } else out.set(name, 'x')
  }
  return out
}

// Each matcher in a text, the whole of which must be matchers joined by commas: `name op "value"`,
// `name op number`, or a picker in backticks. A value in backticks with no picker, `__name__`, or
// anything else in the text is refused.
function matchersIn(text, defaults, what) {
  const out = []
  const rest = text.replace(/([a-zA-Z_][\w.]*)\s*(=~|!~|!=|>=|<=|==|=|>|<)\s*(?:"((?:[^"\\]|\\.)*)"|`([^`]*)`|(-?\d+(?:\.\d+)?)(?![\w.]))/g, (all, name, op, dq, bq, num) => {
    if (name === '__name__') throw new Error(`${what}: cannot read a metric named by __name__`)
    let raw = dq !== undefined ? dq.replace(/\\(["\\])/g, '$1') : bq ?? num
    if (bq !== undefined && !/\$/.test(bq)) throw new Error(`${what}: cannot read a value in backticks that holds no picker: ${all}`)
    let picker = null
    const v = /\$\{?(\w+)/.exec(raw)
    if (v) {
      picker = v[1]
      if (!PICKER_KEYS[picker]?.includes(name)) throw new Error(`${what}: the picker $${picker} matches ${name}, not its own key`)
      if (!defaults.has(picker)) throw new Error(`${what}: no picker $${picker} on its dashboard`)
      raw = raw.replace(/\$\{?(\w+)(?::\w+)?\}?/g, (_, n) => defaults.get(n))
    }
    out.push({ name, op, value: raw, number: num !== undefined, picker })
    return ','
  })
  if (rest.replace(/[\s,]/g, '')) throw new Error(`${what}: cannot read ${JSON.stringify(text.trim())}`)
  return out
}
// The names a template reads: `.name` outside its quoted words, each with the records it is read
// on: a template that opens with `{{if eq .event_name "x"}}` reads its first branch on x's records
// alone and its else branch on the others.
const namesIn = template => [...template.replace(/"(?:[^"\\]|\\.)*"/g, ' ').matchAll(/(?<![\w.])\.([a-zA-Z_]\w*)/g)].map(m => m[1])
function refsOf(template) {
  const head = /^\{\{\s*if\s+eq\s+\.event_name\s+"([^"]+)"\s*\}\}/.exec(template)
  if (head) {
    let depth = 0
    let otherwise = -1
    for (const x of template.slice(head[0].length).matchAll(/\{\{\s*(if|else|end)\b[^}]*\}\}/g)) {
      const at = head[0].length + x.index
      if (x[1] === 'if') depth++
      else if (x[1] === 'else' && !depth && otherwise < 0 && !/^\{\{\s*else\s+if\b/.test(x[0])) otherwise = at
      else if (x[1] === 'end' && depth) depth--
      else if (x[1] === 'end' && at + x[0].length === template.length && otherwise > 0) {
        const name = head[1]
        const branch = template.slice(head[0].length, otherwise)
        const rest = template.slice(otherwise, at)
        return [...namesIn(branch).map(n => ({ name: n, on: r => r === name })), ...namesIn(rest).map(n => ({ name: n, on: r => r !== name }))]
      }
    }
  }
  return namesIn(template).map(n => ({ name: n }))
}

// One stage of a log pipeline: what it filters on, what it reads besides, what it makes.
function stageOf(stage, defaults, what) {
  if (/^__error__\s*=\s*""$/.test(stage)) return { conds: [] }
  let m
  if ((m = /^unwrap\s+(.*)$/s.exec(stage))) {
    const name = /^([a-zA-Z_]\w*)$/.exec(m[1].trim())?.[1]
    if (!name) throw new Error(`${what}: cannot read unwrap ${m[1].trim()}`)
    return { conds: [{ k: 'exists', name }] }
  }
  if ((m = /^keep\s+(.*)$/s.exec(stage))) {
    const names = m[1].split(',').map(s => s.trim())
    if (!names.every(n => /^[a-zA-Z_]\w*$/.test(n))) throw new Error(`${what}: cannot read keep ${m[1]}`)
    return { conds: [], more: names.map(name => ({ name })) }
  }
  if ((m = /^label_format\s+(.*)$/s.exec(stage))) {
    const made = new Map()
    const rest = m[1].replace(/([a-zA-Z_]\w*)\s*=\s*`([^`]*)`/g, (_, name, t) => { made.set(name, refsOf(t)); return ',' })
    if (rest.replace(/[\s,]/g, '')) throw new Error(`${what}: cannot read label_format ${m[1].trim()}`)
    return { conds: [], made: new Map([...made].map(([k, v]) => [k, v.map(x => x.name)])), more: [...made.values()].flat() }
  }
  if ((m = /^line_format\s+(.*)$/s.exec(stage))) {
    const t = /^`([^`]*)`$/.exec(m[1].trim())?.[1]
    if (t === undefined) throw new Error(`${what}: cannot read line_format ${m[1].trim()}`)
    return { conds: [], more: refsOf(t) }
  }
  if (/^[a-z_]+(?:\s|$)/.test(stage) && !/^[a-zA-Z_][\w.]*\s*(?:=~|!~|!=|>=|<=|==|=|>|<)/.test(stage)) throw new Error(`${what}: cannot read the stage ${stage}`)
  // a filter: matchers, or sides joined by or, each its matchers joined by and
  const b = blank(stage)
  const cut = (text, word) => {
    const parts = []
    let from = 0
    for (const x of blank(text).matchAll(new RegExp(`\\s${word}\\s`, 'g'))) { parts.push(text.slice(from, x.index)); from = x.index + x[0].length }
    parts.push(text.slice(from))
    return parts
  }
  const sides = cut(stage, 'or').map(side => cut(side, 'and').flatMap(part => matchersIn(part, defaults, what)))
  if (sides.length === 1) return { conds: sides[0].map(x => ({ k: 'm', ...x })) }
  if (/\(/.test(b)) throw new Error(`${what}: cannot read the stage ${stage}`)
  return { conds: [{ k: 'or', sides }] }
}

const PRECEDENCE = [['or'], ['and', 'unless'], ['==', '!=', '>=', '<=', '>', '<'], ['+', '-'], ['*', '/', '%'], ['^']]
const AFTER = new Set(['by', 'without', 'on', 'ignoring', 'group_left', 'group_right', 'bool', 'offset', 'and', 'or', 'unless', 'anchored'])
const WORD = /^[a-zA-Z_:][\w:]*/

// A PromQL or LogQL query as a tree: reads (a metric or a stream selector with its pipeline),
// calls with their by(), binary operators with their on() and group_left(), number literals and strings.
// What it cannot read, it refuses.
function parseQuery(text, store, what) {
  const b = blank(text)
  let i = 0
  const fail = said => { throw new Error(`${what}: cannot read ${said} at ${JSON.stringify(text.slice(i, i + 50))}`) }
  const ws = () => { while (/\s/.test(b[i] ?? '')) i++ }
  const word = () => { ws(); return WORD.exec(b.slice(i))?.[0] ?? null }
  const closing = (open, close) => {
    let depth = 0
    for (let j = i; j < b.length; j++) {
      if (b[j] === open) depth++
      else if (b[j] === close && --depth === 0) return j
    }
    return fail(`an unclosed ${open}`)
  }
  const labels = () => {
    ws()
    if (b[i] !== '(') fail('a list of labels')
    const j = closing('(', ')')
    const list = b.slice(i + 1, j).split(',').map(s => s.trim()).filter(Boolean)
    if (!list.every(n => /^[a-zA-Z_]\w*$/.test(n))) fail('a list of labels')
    i = j + 1
    return list
  }
  const opAt = rank => {
    ws()
    for (const op of PRECEDENCE[rank]) {
      if (!b.startsWith(op, i)) continue
      if (/^[a-z]/.test(op) ? /\w/.test(b[i + op.length] ?? '') : (op === '<' || op === '>') && b[i + 1] === '=') continue
      return op
    }
    return null
  }
  function expr(rank = 0) {
    if (rank === PRECEDENCE.length) return unary()
    let left = expr(rank + 1)
    for (let op = opAt(rank); op; op = opAt(rank)) {
      i += op.length
      if (word() === 'bool') i += 4
      let on = null
      let group = null
      const w = word()
      if (w === 'ignoring') fail('ignoring()')
      if (w === 'on') { i += 2; on = labels() }
      const g = word()
      let groupSide = null
      if (g === 'group_left' || g === 'group_right') { i += g.length; ws(); group = b[i] === '(' ? labels() : []; groupSide = g === 'group_left' ? 'left' : 'right' }
      left = { t: 'bin', op, left, right: expr(rank + 1), on, group, groupSide }
    }
    return left
  }
  function unary() {
    ws()
    if (b[i] === '-' && !/\d/.test(b[i + 1] ?? '')) { i++; return { t: 'neg', e: unary() } }
    let n = atom()
    for (;;) {
      ws()
      if (b[i] === '[') { i = closing('[', ']') + 1; continue }
      const w = word()
      if (w === 'anchored') { i += w.length; continue }
      if (w === 'offset') {
        i += w.length
        ws()
        const d = /^-?[\w$]+/.exec(b.slice(i))
        if (!d) fail('an offset')
        i += d[0].length
        continue
      }
      return n
    }
  }
  function atom() {
    ws()
    const c = b[i]
    if (c === '(') {
      i++
      const e = expr()
      ws()
      if (b[i] !== ')') fail('a closing parenthesis')
      i++
      return { t: 'paren', e }
    }
    if (c === '"' || c === '`') {
      const j = b.indexOf(c, i + 1)
      const s = text.slice(i + 1, j)
      i = j + 1
      return { t: 'str', s }
    }
    if (/[\d-]/.test(c ?? '')) {
      const m = /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/i.exec(b.slice(i))
      if (!m) fail('a number')
      i += m[0].length
      return { t: 'num', v: Number(m[0]) }
    }
    if (c === '$') {
      const m = /^\$\{?\w+(?::\w+)?\}?/.exec(b.slice(i))
      i += m[0].length
      return { t: 'num', v: NaN }
    }
    if (c === '{') {
      if (store !== 'loki') fail('a selector with no metric name')
      const j = closing('{', '}')
      const sel = text.slice(i + 1, j)
      i = j + 1
      const stages = []
      for (ws(); b[i] === '|'; ws()) {
        i++
        let j2 = i
        for (let depth = 0; j2 < b.length; j2++) {
          const x = b[j2]
          if (x === '(') depth++
          else if (x === ')') { if (!depth) break; depth-- } else if (!depth && (x === '|' || x === '[')) break
        }
        stages.push(text.slice(i, j2).trim())
        i = j2
      }
      return { t: 'read', store, sel, stages }
    }
    const w = WORD.exec(b.slice(i))?.[0]
    if (!w) fail('a term')
    if (/^(?:NaN|Inf)$/i.test(w)) { i += w.length; return { t: 'num', v: NaN } }
    if (AFTER.has(w)) fail(`${w} where a term stands`)
    i += w.length
    ws()
    if (b[i] === '{') {
      if (store !== 'prometheus') fail(`the name ${w} before a selector`)
      const j = closing('{', '}')
      const sel = text.slice(i + 1, j)
      i = j + 1
      return { t: 'read', store, name: w, sel }
    }
    let by = null
    const w2 = word()
    if (w2 === 'without') fail('without()')
    if (w2 === 'by') { i += 2; by = labels(); ws() }
    if (b[i] !== '(') fail(store === 'prometheus' ? `the metric ${w} with no braces` : `the name ${w} alone`)
    i++
    const args = []
    for (;;) {
      ws()
      if (b[i] === ')') { i++; break }
      const bare = WORD.exec(b.slice(i))?.[0]
      if (w === 'label_values' && args.length && bare && /^\s*\)/.test(b.slice(i + bare.length))) { args.push({ t: 'label', name: bare }); i += bare.length; continue }
      args.push(expr())
      ws()
      if (b[i] === ',') { i++; continue }
      if (b[i] !== ')') fail('an argument')
    }
    const w3 = word()
    if (w3 === 'without') fail('without()')
    if (w3 === 'by' && !by) { i += 2; by = labels() }
    return { t: 'call', fn: w, args, by }
  }
  const tree = expr()
  ws()
  if (i < b.length) fail('what follows the query')
  return tree
}

// A TraceQL query of conditions joined by &&: each a span's or resource's key, the span's name, or
// its duration, status or kind. An unscoped key, || and a pipeline are refused.
function parseTrace(text, defaults, what) {
  const b = blank(text).trim()
  if (!b.startsWith('{') || !b.endsWith('}') || /\|\||\}\s*[|>{]/.test(b)) throw new Error(`${what}: cannot read ${text}`)
  const body = text.trim().slice(1, -1)
  const conds = []
  let from = 0
  const parts = []
  for (const x of blank(body).matchAll(/&&/g)) { parts.push(body.slice(from, x.index)); from = x.index + 2 }
  parts.push(body.slice(from))
  for (const part of parts) {
    const m = /^\s*((?:span|resource)\.[\w.]+|name|duration|status|kind)\s*(=~|!~|!=|>=|<=|=|>|<)\s*(?:"((?:[^"\\]|\\.)*)"|(nil)|([\w.]+))\s*$/.exec(part)
    if (!m) throw new Error(`${what}: cannot read the condition ${part.trim()}`)
    const [, name, op, dq, nil] = m
    if (['duration', 'status', 'kind'].includes(name)) continue
    if (nil) {
      if (op !== '!=') throw new Error(`${what}: cannot read the condition ${part.trim()}`)
      conds.push({ k: 'exists', name })
      continue
    }
    if (dq === undefined) throw new Error(`${what}: cannot read the condition ${part.trim()}`)
    const [x] = matchersIn(`${name}${op}"${dq}"`, defaults, what)
    conds.push({ k: 'm', ...x })
  }
  return { t: 'read', store: 'tempo', conds }
}

const FALLBACK = 'fallback'
// An alternative of or that only fills where nothing else drew: a zero, a NaN or -1 times a query, or
// a marker of absence.
function isFallback(n) {
  while (n.t === 'paren') n = n.e
  if (n.t === 'call' && /^absent/.test(n.fn)) return true
  let x = n
  while (x.t === 'bin' && (x.op === '*' || x.op === '/')) { x = x.left; while (x.t === 'paren') x = x.e }
  return x.t === 'num' && (x.v === 0 || x.v === -1 || Number.isNaN(x.v)) && x !== n
}
// A family: the sets of groups each way to draw takes, none a superset of another; null where a
// term reads no store; FALLBACK where it only fills.
function minimal(sets) {
  const unique = [...new Map(sets.map(s => [[...s].sort().join(','), s])).values()]
  return unique.filter(s => !unique.some(o => o !== s && o.size < s.size && [...o].every(g => s.has(g))))
}
const either = (a, b) => (Array.isArray(a) && Array.isArray(b) ? minimal([...a, ...b]) : Array.isArray(a) ? a : Array.isArray(b) ? b : a === FALLBACK || b === FALLBACK ? FALLBACK : null)
const both = (a, b) => (Array.isArray(a) && Array.isArray(b) ? minimal(a.flatMap(x => b.map(y => new Set([...x, ...y])))) : Array.isArray(a) ? a : Array.isArray(b) ? b : a === FALLBACK || b === FALLBACK ? FALLBACK : null)

// One query's reads, record by record: its family (the groups each record it draws from takes,
// with the keys it filters on and splits by), the keys it reads, and the groups it reads more of.
function queryOf(text, store, ix, contract, defaults, what, silent = []) {
  const made = new Set()
  const keys = []
  const more = new Set()
  const names = new Set()
  const carried = new Set()
  const tree = store === 'tempo' ? parseTrace(text, defaults, what) : parseQuery(text, store, what)

  // A read: the records it draws from, and each record's groups.
  function read(n, ctx) {
    let records
    let conds
    // the sender's name a selector picks records by: read, though it filters no record out
    let byService = []
    const made2 = new Map()
    const extra = []
    if (n.store === 'loki') {
      const sel = matchersIn(n.sel, defaults, what)
      conds = sel.filter(m => m.name !== 'service_name' && m.name !== 'event_name').map(m => ({ k: 'm', ...m }))
      const events = sel.filter(m => m.name === 'event_name')
      for (const s of n.stages) {
        const st = stageOf(s, defaults, what)
        for (const c of st.conds) if (c.k === 'm' && c.name === 'event_name') events.push(c); else conds.push(c)
        for (const [k, v] of st.made ?? []) { made2.set(k, v); made.add(k) }
        extra.push(...(st.more ?? []))
      }
      const services = sel.filter(m => m.name === 'service_name')
      byService = services.map(m => m.name)
      records = ix.records.filter(r => r.signal === 'logs' && services.every(m => isService(m, r.service)) && events.every(m => holds(m, r.name)))
    } else if (n.store === 'prometheus') {
      conds = matchersIn(n.sel, defaults, what).map(m => ({ k: 'm', ...m }))
      const metrics = ix.records.filter(r => r.signal === 'metrics')
      if (n.name === 'target_info') records = metrics
      else {
        const hit = metrics.map(r => ({ r, p: r.name.replace(/\./g, '_') })).filter(({ p }) => n.name === p || n.name.startsWith(`${p}_`)).sort((x, y) => y.p.length - x.p.length)[0]
        records = hit ? [hit.r] : []
      }
    } else {
      const services = n.conds.filter(c => c.k === 'm' && c.name === 'resource.service.name')
      const spans = n.conds.filter(c => c.k === 'm' && c.name === 'name')
      conds = n.conds.filter(c => !services.includes(c) && !spans.includes(c))
      byService = services.map(m => m.name)
      records = ix.records.filter(r => r.signal === 'traces' && services.every(m => isService(m, r.service)) && spans.every(m => holds(m, r.name)))
    }
    if (!records.length) { names.add(`${n.name ?? n.sel.trim()}: no record of the contract`); return [] }
    // the names it reads: its conditions, its splits, its stages' and the query's other names; a
    // picker's matcher that holds for every record as the dashboard opens is the picker's own
    const picked = conds.filter(c => c.k === 'm' && c.picker && holds(c, '')).map(c => c.name)
    const condNames = conds.filter(c => !(c.k === 'm' && c.picker && holds(c, ''))).flatMap(c => (c.k === 'or' ? c.sides.flat().map(x => x.name) : [c.name]))
    const split = ctx.split.flatMap(s => (made2.has(s) ? [s, ...made2.get(s)] : [s]))
    const read = [...condNames, ...split, ...ctx.more]
    for (const x of [...read, ...picked, ...extra.map(x => x.name)]) names.add(x)
    const family = []
    for (const r of records) {
      for (const k of r.keys.keys()) carried.add(k)
      for (const k of new Set([...picked, ...byService])) if (r.keys.has(k)) keys.push({ record: r.id, key: r.keys.get(k).key, from: r.keys.get(k).from })
      for (const x of new Set([...read, ...extra.filter(e => !e.on || e.on(r.name)).map(e => e.name), ...ctx.silent])) {
        const k = r.keys.get(x)
        if (!k) continue
        keys.push({ record: r.id, key: k.key, from: k.from })
        for (const g of groupsOfPlace(k.place, ix.groups, `${what} (${r.id} ${k.key})`)) more.add(g)
        if (k.whole) for (const g of groupsOfPlace(k.whole, ix.groups, what)) more.add(g)
      }
      if (ctx.fallback) continue
      const need = new Set([r.group, ...r.needs])
      // the groups of a name the record needs to pass: false where it cannot pass at a remote
      const passes = (name, into) => {
        // a name the pipeline made passes on its sources where they are sent, and on its own words
        if (made2.has(name)) { for (const s of made2.get(name)) passes(s, into); return true }
        const k = r.keys.get(name)
        if (!k || k.place === 'words') return false
        for (const g of groupsOfPlace(k.place, ix.groups, `${what} (${r.id} ${k.key})`)) into.add(g)
        return true
      }
      const ok = conds.every(c => {
        if (c.k === 'exists') return passes(c.name, need)
        if (c.k === 'm') return holds(c, '') || passes(c.name, need)
        const viable = c.sides.map(side => {
          const into = new Set()
          return side.every(x => (x.name === 'event_name' ? holds(x, r.name) : holds(x, '') || passes(x.name, into))) ? into : null
        }).filter(Boolean)
        if (!viable.length) return false
        if (viable.some(s => !s.size)) return true
        const said = viable.map(s => [...s].sort().join(','))
        if (new Set(said).size > 1) throw new Error(`${what}: ${r.id} passes an or by sides of other groups`)
        for (const g of viable[0]) need.add(g)
        return true
      })
      if (!ok) continue
      for (const s of split) {
        const k = r.keys.get(s)
        if (k && k.place !== 'words') for (const g of groupsOfPlace(k.place, ix.groups, `${what} (${r.id} ${k.key})`)) need.add(g)
      }
      family.push(closed(need, contract))
    }
    if (ctx.fallback) return FALLBACK
    const own = minimal(family)
    for (const s of own) for (const g of s) more.add(g)
    return own
  }

  function walk(n, ctx) {
    switch (n.t) {
      case 'num': case 'str': case 'label': return null
      case 'paren': case 'neg': return walk(n.e, ctx)
      case 'read': return read(n, ctx)
      case 'call': {
        if (/^absent/.test(n.fn)) { for (const a of n.args) walk(a, { ...ctx, fallback: true }); return FALLBACK }
        const c = n.by ? { ...ctx, split: [...ctx.split, ...n.by] } : ctx
        if (n.fn === 'label_replace' || n.fn === 'label_join') {
          const s = n.args.slice(1).map(a => (a.t === 'str' ? a.s : null))
          if (s.some(x => x === null)) throw new Error(`${what}: cannot read ${n.fn} with no quoted names`)
          const dst = s[0]
          const srcs = (n.fn === 'label_replace' ? [s[2]] : s.slice(2)).filter(Boolean)
          made.add(dst)
          const swap = list => list.flatMap(x => (x === dst ? [x, ...srcs] : [x]))
          return walk(n.args[0], { ...c, split: swap(c.split), more: [...swap(c.more), ...srcs] })
        }
        if (n.fn === 'label_values') return walk(n.args[0], { ...c, split: [...c.split, ...n.args.slice(1).map(a => a.name)] })
        return n.args.reduce((f, a) => both(f, walk(a, c)), null)
      }
      case 'bin': {
        const on = n.on ?? []
        if (n.op === 'or') {
          const side = x => (isFallback(x) ? (walk(x, { ...ctx, fallback: true, more: [...ctx.more, ...on] }), FALLBACK) : walk(x, { ...ctx, more: [...ctx.more, ...on] }))
          return either(side(n.left), side(n.right))
        }
        // group_left(x) takes x from the right side's series, group_right(x) from the left's
        const c = { ...ctx, split: [...ctx.split, ...on] }
        const given = n.group ?? []
        if (n.op === 'unless') { walk(n.right, { ...c, fallback: true }); return walk(n.left, c) }
        return both(walk(n.left, n.group && n.groupSide === 'right' ? { ...c, more: [...c.more, ...given] } : c), walk(n.right, n.group && n.groupSide !== 'right' ? { ...c, more: [...c.more, ...given] } : c))
      }
    }
    throw new Error(`${what}: cannot read a ${n.t}`)
  }

  const family = walk(tree, { split: [], more: [], silent, fallback: false })
  const unknown = [...names].filter(x => /: no record of the contract$/.test(x) || (!carried.has(x) && !made.has(x)))
  return { family, keys, more, unknown, made }
}

// The field names each query's transformations, overrides and links name: a transformation
// filtered to some queries names fields of those alone.
function fieldsOf(p) {
  const refs = p.queries.map(q => q.refId)
  const out = Object.fromEntries(refs.map(r => [r, new Set()]))
  const to = filter => {
    if (filter?.id !== 'byRefId') return refs
    const f = filter.options
    return f.startsWith('/') ? refs.filter(r => new RegExp(f.slice(1, -1)).test(r)) : refs.filter(r => f.split('|').includes(r))
  }
  const names = o => {
    const got = new Set()
    const walk = x => {
      if (Array.isArray(x)) return x.forEach(walk)
      if (!x || typeof x !== 'object') return
      for (const k of ['includeByName', 'indexByName', 'renameByName']) for (const n of Object.keys(x[k] ?? {})) got.add(n)
      for (const [n, v] of Object.entries(x.excludeByName ?? {})) if (v === false) got.add(n)
      for (const k of ['targetField', 'byField', 'fieldName', 'field', 'left', 'right']) if (typeof x[k] === 'string') got.add(x[k])
      if (x.fields && !Array.isArray(x.fields) && typeof x.fields === 'object') for (const n of Object.keys(x.fields)) got.add(n)
      if (Array.isArray(x.fields)) for (const n of x.fields) if (typeof n === 'string') got.add(n)
      for (const v of Object.values(x)) walk(v)
    }
    walk(o)
    return got
  }
  for (const x of p.transformations) for (const r of to(x.filter)) for (const n of names(x.options)) out[r].add(n)
  const shown = new Set()
  for (const o of p.fieldConfig?.overrides ?? []) if (o.matcher?.id === 'byName') shown.add(o.matcher.options)
  for (const m of JSON.stringify(p.fieldConfig ?? {}).matchAll(/__data\.fields(?:\.([\w.]+)|\[\\?"([^"\\]+)\\?"\])/g)) shown.add(m[1] ?? m[2])
  for (const q of p.queries) for (const m of String(q.spec.legendFormat ?? '').matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)) out[q.refId].add(m[1])
  for (const r of refs) for (const n of shown) out[r].add(n)
  return out
}

// The queries whose rows a panel draws: the first alone where the others are joined to it and a
// row without its field is dropped (they fill its columns), else every query.
function drawingQueries(p, what) {
  const xs = p.transformations
  const join = xs.findIndex(x => x.group === 'joinByField')
  if (join < 0) return p.queries
  const drop = xs.slice(join + 1).find(x => x.group === 'filterByValue' && x.options?.type === 'exclude' && x.options.filters?.every(f => f.config?.id === 'isNull'))
  if (!drop) throw new Error(`${what}: cannot read a join that keeps every query's rows`)
  return p.queries.slice(0, 1)
}

// A query's store is its group; its text is its spec's expr (Prometheus, Loki) or query (Tempo, a
// query variable).
const queryText = q => q?.spec?.expr ?? q?.spec?.query ?? ''

// What each panel and picker reads and needs; and the keys the usage report's queries read.
// `dashboards`: the boards (loadBoards); `usageQueries`: [{ title, store, query, fields? }]. Each entry:
// { id, uid, kind, keys (each read key, by record), unknown (a name no record carries, a read of no
// record, a panel that draws nothing a remote is sent), need }. A query form it cannot read throws.
export function readsOf(dashboards, usageQueries, contract) {
  const ix = indexOf(contract)
  const entries = []
  const one = (id, uid, kind, parts, defaults) => {
    let family = null
    const keys = []
    const more = new Set()
    const unknown = new Set()
    for (const { store, text, fields = new Set(), draws = true } of parts) {
      const q = queryOf(text, store, ix, contract, defaults, id, [...fields])
      keys.push(...q.keys)
      for (const g of q.more) more.add(g)
      for (const u of q.unknown) unknown.add(u)
      if (draws) family = either(family, q.family)
    }
    let need = null
    if (Array.isArray(family) && family.length) need = needOf(family, more, contract)
    else unknown.add('draws nothing a remote is sent')
    entries.push({ id, uid, kind, keys, unknown: [...unknown], need })
  }
  for (const d of dashboards) {
    const defaults = defaultsOf(d)
    const panels = panelsOf(d)
    for (const p of panels.filter(x => x.queries.length)) {
      const twice = panels.filter(x => x.title === p.title).length > 1
      const id = `${d.name}/${p.title}${twice ? ` ${p.kind}` : ''}`
      const fields = fieldsOf(p)
      const rows = drawingQueries(p, id)
      one(id, d.name, 'panel', p.queries.map(q => ({ store: q.group, text: queryText(q), fields: fields[q.refId], draws: rows.includes(q) })), defaults)
    }
    for (const v of variablesOf(d)) {
      if (v.kind !== 'QueryVariable') continue
      one(`${d.name}/$${v.name}`, d.name, 'variable', [{ store: v.query?.group, text: queryText(v.query).replace(/^query_result\((.*)\)$/s, '$1') }], defaults)
    }
  }
  for (const q of usageQueries) one(`usage report/${q.title}`, 'usage report', 'usage', [{ store: q.store, text: q.query, fields: new Set(q.fields ?? []) }], new Map())
  return entries
}

// The need of a panel: from its family (the groups each way it draws takes) and the groups it reads
// more of. One way: { and }. Several: the groups they share in { and }, and one group more each in
// { or }; a need the tail cannot say throws. More: the groups read that the need does not bring.
export function needOf(family, more, contract) {
  const ways = minimal(family)
  if (!ways.length) throw new Error('no way to draw')
  const shared = new Set([...ways[0]].filter(g => ways.every(w => w.has(g))))
  let need
  if (ways.length === 1) need = { and: ordered(reduced(shared, contract), contract) }
  else {
    const rest = ways.map(w => reduced(new Set([...w].filter(g => !shared.has(g))), contract))
    if (rest.some(r => r.size !== 1)) throw new Error(`a need the tail cannot say: ${ways.map(w => [...w].join('+')).join(' or ')}`)
    const or = ordered(new Set(rest.flatMap(r => [...r])), contract)
    need = shared.size ? { and: ordered(reduced(shared, contract), contract), or } : { or }
  }
  const brought = closed([...(need.and ?? []), ...(need.or ?? [])], contract)
  const rest = ordered(new Set([...more].filter(g => !brought.has(g))), contract)
  if (rest.length) need.more = rest
  return need
}

// Whether an { or } alone takes any group: every group that sends alone is one of them or needs one.
const isAnyGroup = (need, contract) => !need.and && namesOf(contract).filter(g => !(contract.alone ?? []).includes(g)).every(g => [...closed([g], contract)].some(x => need.or.includes(x)))
const listed = (list, last) => (list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} ${last} ${list.at(-1)}`)

// The tail a description ends with: what the panel needs to draw, then what it shows more with.
export function needsText(need, contract) {
  let text
  if (need.or && isAnyGroup(need, contract)) text = 'Needs: any group.'
  else if (need.or && need.and) text = `Needs: ${need.and.join(', ')} and any of ${listed(need.or, 'or')}.`
  else if (need.or) text = `Needs: any of ${listed(need.or, 'or')}.`
  else text = `Needs: ${listed(need.and, 'and')}.`
  return need.more?.length ? `${text} More with ${listed(need.more, 'and')}.` : text
}

const TAIL = / Needs: [^.]*\.(?: More with [^.]*\.)?$/
// A description without its tail, and with it.
export const bodyOf = text => String(text ?? '').replace(TAIL, '')
export const withNeeds = (text, need, contract) => `${bodyOf(text)} ${needsText(need, contract)}`

// The groups some panel or picker reads, to draw (its Needs) or to show more (its More), and the
// groups they need: `any group` names none. The question at a first start lists these first.
export function drawnOf(needs, contract) {
  const named = new Set()
  for (const need of Object.values(needs)) {
    for (const g of [...(need.and ?? []), ...(need.more ?? [])]) named.add(g)
    if (need.or && !isAnyGroup(need, contract)) need.or.forEach(g => named.add(g))
  }
  return ordered(closed([...named], contract), contract)
}

// Every key a group carries (its place a group, two groups, record or always), as
// `<service>/<record>/<key>`, `<service>/<signal>/<key>` (shared) or `<service>/resource/<key>`, with
// its reason and whether some panel, picker or usage report query reads it (a picker's read too).
function keysCarried(contract, entries) {
  const read = new Set(entries.flatMap(e => e.keys.map(k => `${k.record}/${k.key}`)))
  const signalOf = id => contract.records.find(r => `${r.service}/${r.name}` === id)?.signal
  const readOn = (svc, key, signal) => [...read].some(x => {
    const [s, name, ...rest] = x.split('/')
    return s === svc && rest.join('/') === key && (!signal || signalOf(`${s}/${name}`) === signal)
  })
  const carries = place => typeof place === 'string' && !['words', 'never', 'label'].includes(place)
  const out = []
  for (const r of contract.records) for (const a of r.attributes ?? []) {
    if (carries(a.place)) out.push({ id: `${r.service}/${r.name}/${a.key}`, reason: a.reason, read: read.has(`${r.service}/${r.name}/${a.key}`) })
  }
  for (const [svc, s] of Object.entries(contract.services)) {
    for (const [signal, list] of Object.entries(s.shared ?? {})) for (const a of list) if (carries(a.place)) out.push({ id: `${svc}/${signal}/${a.key}`, reason: a.reason, read: readOn(svc, a.key, signal) })
    for (const a of s.resource ?? []) if (carries(a.place)) out.push({ id: `${svc}/resource/${a.key}`, reason: a.reason, read: readOn(svc, a.key) })
  }
  return out
}

// Every key a group carries that nothing reads and no reason explains.
export const unreasoned = (contract, entries) => keysCarried(contract, entries).filter(k => !k.read && !k.reason).map(k => k.id)

// Every reason that says no panel reads or draws a key, where a panel, picker or usage report
// query reads it.
export const falseReasons = (contract, entries) => keysCarried(contract, entries).filter(k => k.read && /\bno panel\b/i.test(k.reason ?? '')).map(k => `${k.id}: ${k.reason}`)

// --- what each group sends, from the model ---

const SIGNAL = { metrics: 'metric', logs: 'log', traces: 'span' }
const FIELD_OF = { resource: 'resource', scope: 'scope', logs: 'log', metrics: 'metric', traces: 'span' }
const MASK_WORD = { 'builtin-tools': 'tool mask', 'model-arn': 'arn mask' }

// What each group sends, read off the model's lists (expected): for each group, in the contract's
// order, { name, records: [{ record, signal, service, with, keys: [{ key, mask }], events, asks }],
// adds: [{ what, keys, also, on }] }; and what every list sends and what no list sends. A record's keys are
// those its smallest list sends (its group, what it needs, and what they need). What a group adds is
// what the list of every group sends that the list without it (and without the groups that need it)
// does not, each key with the other group it waits for, on the records named.
export function sendsOf(contract) {
  const all = namesOf(contract)
  const list = groups => ordered(closed(groups, contract), contract)
  const without = g => all.filter(h => !closed([h], contract).has(g))
  const idOf = r => `${r.service} ${r.name}`
  const sentOf = (m, r) => m.records[r.signal][idOf(r)]
  const everyOf = (ids, kind) => {
    // records by service and signal, each set said as every <signal> of <service> where it is whole
    const out = []
    for (const svc of Object.keys(contract.services)) for (const signal of ['metrics', 'logs', 'traces']) {
      const of = contract.records.filter(r => r.service === svc && r.signal === signal)
      const hit = of.filter(r => ids.has(`${r.service}/${r.name}`))
      if (!hit.length) continue
      if (hit.length === of.length && of.length > 1) out.push(`every ${SIGNAL[signal]} of \`${svc}\``)
      else out.push(...hit.map(r => `\`${r.name}\``))
    }
    return out
  }
  const mAll = expected(contract, all)
  const groups = []
  for (const g of all) {
    const records = contract.records.filter(r => r.group === g).map(r => {
      const l = list([g, ...(r.needs ?? [])])
      const m = expected(contract, l)
      const x = sentOf(m, r)
      if (!x) throw new Error(`${r.name}: the model sends it in no list of its group`)
      const masks = new Map([...x.masked.map(k => [k, 'builtin-tools']), ...x.arns.map(k => [k, 'model-arn'])])
      return {
        record: r.name, signal: r.signal, service: r.service, with: l,
        keys: x.keys.map(key => ({ key, mask: masks.get(key) })),
        events: Object.entries(x.events).map(([name, keys]) => ({ name, keys })),
        asks: m.asks.filter(a => a.service === r.service && a.record === r.name).map(a => ({ key: a.key, values: a.values, needs: contract.records.find(y => y.service === r.service && y.name === r.name).valueNeeds.find(v => v.key === a.key).needs })),
      }
    })
    // what the list of every group sends that the list without g does not
    const mWithout = expected(contract, without(g))
    const rows = new Map()
    const row = (what, key, also, id) => {
      const k = `${what}\n${key}\n${also.join(',')}`
      if (!rows.has(k)) rows.set(k, { what, key, also, ids: new Set() })
      rows.get(k).ids.add(id)
    }
    for (const r of contract.records) {
      const a = sentOf(mAll, r)
      const b = sentOf(mWithout, r)
      if (a && !b && r.group !== g) row('record', r.name, [], `${r.service}/${r.name}`)
      if (!a || !b) continue
      const base = [r.group, ...(r.needs ?? [])]
      // the group the key waits for: the least that brings it, so a group that brings in no other
      // is tried first (sessions, not usage, which needs sessions)
      const bySize = [...all].sort((x, y) => closed([x], contract).size - closed([y], contract).size)
      const alsoOf = (has, key) => {
        if (has(expected(contract, list([...base, g])), key)) return []
        const h = bySize.find(x => has(expected(contract, list([...base, g, x])), key))
        if (!h) throw new Error(`${r.name}: ${key} waits for more than one group beside ${g}`)
        return [h]
      }
      const keyIn = (m, key) => sentOf(m, r)?.keys.includes(key)
      const wholeIn = (m, key) => sentOf(m, r) && !sentOf(m, r).masked.includes(key)
      for (const key of a.keys.filter(k => !b.keys.includes(k))) row('key', key, alsoOf(keyIn, key), `${r.service}/${r.name}`)
      for (const key of b.masked.filter(k => !a.masked.includes(k))) row('whole', key, alsoOf(wholeIn, key), `${r.service}/${r.name}`)
      if (JSON.stringify(a.events) !== JSON.stringify(b.events)) throw new Error(`${r.name}: a span event ${g} adds, which the page cannot say`)
    }
    const adds = []
    // keys on the same records with the same other group stand in one row
    const byPlace = new Map()
    for (const x of rows.values()) {
      const on = x.what === 'record' ? [`\`${contract.records.find(r => r.name === x.key).group}\``] : everyOf(x.ids)
      const k = `${x.what}\n${x.also.join(',')}\n${on.join(', ')}`
      if (!byPlace.has(k)) byPlace.set(k, { what: x.what, keys: [], also: x.also, on })
      byPlace.get(k).keys.push(x.key)
    }
    adds.push(...byPlace.values())
    for (const svc of Object.keys(contract.services)) {
      const added = (mAll.resource[svc] ?? []).filter(k => mWithout.resource[svc] && !mWithout.resource[svc].includes(k))
      if (added.length) adds.push({ what: 'resource', keys: added, also: [], on: [`\`${svc}\``] })
    }
    for (const kind of Object.keys(contract.fields)) {
      const added = mWithout.cleared[kind].filter(f => !mAll.cleared[kind].includes(f))
      if (added.length) adds.push({ what: 'field', keys: added, also: [], on: [`every ${FIELD_OF[kind]}`] })
    }
    groups.push({ name: g, records, adds })
  }
  // what every list that sends a service's records sends of it, and the fields no list clears
  const mNone = expected(contract, [])
  const always = []
  for (const svc of Object.keys(contract.services)) {
    const lists = all.map(g => list([g])).filter(l => !refusedList(contract, l)).map(l => expected(contract, l)).filter(m => m.resource[svc])
    const keys = (mAll.resource[svc] ?? []).filter(k => lists.every(m => m.resource[svc].includes(k)))
    if (keys.length) always.push({ what: 'resource', keys, on: [`\`${svc}\``] })
  }
  for (const kind of Object.keys(contract.fields)) {
    const keys = contract.fields[kind].map(f => f.field).filter(f => !mNone.cleared[kind].includes(f))
    if (keys.length) always.push({ what: 'field', keys, on: [`every ${FIELD_OF[kind]}`] })
  }
  const never = []
  for (const kind of Object.keys(contract.fields)) if (mAll.cleared[kind].length) never.push({ what: 'field', keys: mAll.cleared[kind], on: [`every ${FIELD_OF[kind]}`] })
  return { groups, always, never }
}
// A one-group list the command refuses alone (names): none of its records go by it.
const refusedList = (contract, l) => l.length === 1 && (contract.alone ?? []).includes(l[0])

// --- the page ---

const code = list => list.map(x => `\`${x}\``).join(', ')
const cell = text => String(text).replace(/\|/g, '\\|')
const keyCell = keys => (keys.length ? keys.map(k => `\`${k.key}\`${k.mask ? ` (${MASK_WORD[k.mask]})` : ''}`).join(', ') : 'none')
const addWhat = x => ({ record: `the record ${code(x.keys)}`, key: code(x.keys), whole: `${code(x.keys)} whole`, resource: `resource ${code(x.keys)}`, field: `field ${code(x.keys)}` })[x.what] + (x.also.length ? `, with ${code(x.also)} too` : '')

// The groups that need the same groups, said once as the command refuses each alone: `usage and
// productivity need sessions: their totals add up per session`.
function needLinesOf(contract) {
  const by = new Map()
  for (const [g, need] of Object.entries(contract.needs ?? {})) by.set(JSON.stringify(need), [...(by.get(JSON.stringify(need)) ?? []), g])
  return [...by.values()].map(gs => {
    const said = listRefusal(contract, [gs[0]])
    return gs.length === 1 ? said : `${listed(gs, 'and')} need ${said.slice(`${gs[0]} needs `.length).replace(/: its /, ': their ')}`
  })
}

// The panels and pickers of each dashboard that need the same groups, one row each, in the map's
// order: { board, titles, draw, more }, read off each one's tail.
function panelRows(needs, contract) {
  const rows = new Map()
  for (const [id, n] of Object.entries(needs)) {
    const [board, title] = [id.slice(0, id.indexOf('/')), id.slice(id.indexOf('/') + 1)]
    const [draw, more] = needsText(n, contract).replace(/^Needs: /, '').replace(/\.$/, '').split('. More with ')
    const key = JSON.stringify([board, draw, more])
    if (!rows.has(key)) rows.set(key, { board, titles: [], draw, more })
    rows.get(key).titles.push(title)
  }
  return rows
}

// The tests that hold each sentence of the page that claims for every case (never, always, every,
// none, only, nothing, or no list, group, panel or remote), and a few that carry a mask or a mark, by
// an id: the words the sentence begins with on the page (a list item's mark taken off), and, by spec
// file under scripts/specs/, words of the titles of its tests that hold it. The page names none of
// them: scripts/specs/what-leaves.spec.mjs holds each such sentence to one entry here, each entry to
// one sentence, and each title to a test of its file. The Alloy check (scripts/grafana-alloy-check.mjs)
// backs three of them beside these: it runs a remote with no groups, sends a marked word and a
// prompt's text with every group on and looks for them at its remote, and asks the local stores for
// the mark.
export const PROOFS = {
  'a copy': { begins: 'A copy goes to a remote when one is set', specs: { 'grafana-groups': ['every one of the 1,024 lists'] } },
  'alloy alone': { begins: 'With Alloy alone (`start --stores off`) no store runs here', specs: { grafana: ['start --stores off runs alloy alone: one program fetched for, started and waited for, no store folder or stack config'] } },
  'until you pick': { begins: '**Nothing leaves until you pick.**', specs: { grafana: ['a remote with no list runs the local template'] } },
  'every key read': { begins: 'Every key a group carries is read by', specs: { 'grafana-dashboards': ['every key a group carries is read by a panel, a picker or the usage report, or has its reason'] } },
  'asked once': { begins: '**You are asked once, and an unattended start keeps your choice.**', specs: { grafana: ['a first start --to asks which groups'], 'grafana-collector': ['an unattended start never changes what goes'] } },
  'identity and words': { begins: '**Identity and words never go.**', specs: { 'grafana-groups': ['every one of the 1,024 lists', "agent ids need agents and the conversation id sessions too; the API's ids, words and identity never"] } },
  'share none': { begins: '`share` alone shows the list', specs: { grafana: ['share shows the list and what goes'] } },
  'names alone': { begins: 'Names alone sends nothing', specs: { 'grafana-groups': ['a masked name goes masked unless names is on; needs and names alone are refused'] } },
  'every key here': { begins: 'The tables hold every record and key', specs: { 'what-leaves': ['every record and key the model sends'] } },
  'a record goes': { begins: 'A record goes when its group', specs: { 'grafana-groups': ['a record goes only with its group; a key only when its place lets it'] } },
  'spans need prompts': { begins: 'Every span needs `prompts`', specs: { 'grafana-contract': ['every span needs prompts, and no trace or span id goes without prompts'], 'grafana-groups': ["without prompts every log's trace id and span id are cleared"] } },
  'arn mask': { begins: 'A key marked (arn mask)', specs: { 'grafana-groups': ["a model's cloud resource name goes as what follows its last slash, in every list that carries its record, masked before its keep"] } },
  'as they are': { begins: 'With any record a remote is sent', specs: { 'what-leaves': ['every record and key the model sends'], 'grafana-groups': ["a resource keeps its service's keys for the list: always keys always, machine keys with machine alone", 'a field the contract lets through, no other'] } },
  'no list sends': { begins: 'No list sends these', specs: { 'what-leaves': ['every record and key the model sends'], 'grafana-groups': ['a field the contract lets through, no other', "every list renders the identity step, the exemplar and link filter and the family's rename"] } },
  'resource rebuilt': { begins: 'Each resource is rebuilt from its attributes alone', specs: { 'grafana-groups': ['every list rebuilds each resource from its attributes right after the identity filter'] } },
  'counter grid': { begins: "On the remote's copy, a running total's point", specs: { 'grafana-groups': ['the counter grid stands once in every list', "the counter grid's arithmetic"] } },
  'the mark': { begins: "The remote's copy says which groups it holds", specs: { 'grafana-groups': ['a field the contract lets through, no other; an unknown statement fails the list; the wiring; the mark'] } },
  'descriptions': { begins: 'In Grafana, each panel and picker that reads a store', specs: { 'grafana-dashboards': ['every panel and picker that reads a store ends its description with the groups it needs'] } },
}

// The page: the three principles, a table of the groups, what each group sends, what every list
// sends and what no list sends, what any group shows besides, and what each panel needs.
export function whatLeaves(contract, needs) {
  const groups = groupsOf(contract)
  const sends = sendsOf(contract)
  // whether a shipped panel or picker reads a group: to draw (a group it needs, or one those need),
  // to show more alone, or not at all; `any group` names none
  const draws = closed(Object.values(needs).flatMap(n => [...(n.and ?? []), ...(n.or && !isAnyGroup(n, contract) ? n.or : [])]), contract)
  const shows = new Set(Object.values(needs).flatMap(n => n.more ?? []))
  const readBy = g => (draws.has(g) ? 'to draw' : shows.has(g) ? 'to show more' : 'no')
  const needLines = needLinesOf(contract)
  const aloneLines = (contract.alone ?? []).map(g => listRefusal(contract, [g]))
  const lines = [
    '# What leaves this machine',
    '',
    '<!-- Written by `node scripts/what-leaves.mjs` from `grafana/contract/records.v1.json`, the model of what a list sends in `scripts/lib/grafana-model.mjs` and the panels\' needs in `scripts/lib/what-leaves.mjs`; `scripts/specs/what-leaves.spec.mjs` holds this page equal to them. Do not edit it by hand. -->',
    '',
    'The local stack keeps what it is sent on this machine. A copy goes to a remote when one is set with `start --to`, and it carries only what the groups you pick carry.',
    '',
    'With Alloy alone (`start --stores off`) no store runs here: what those groups carry waits only in Alloy\'s queue on disk until the remote takes it, and the remote alone keeps it.',
    '',
    '## Three principles',
    '',
    '1. **Nothing leaves until you pick.** With no groups picked, a remote gets nothing. Every key a group carries is read by a panel, a picker or the usage report, or has its reason in the contract.',
    '2. **You are asked once, and an unattended start keeps your choice.** A first `start --to` in a terminal asks which groups to send; `--yes` without `--share` keeps the groups saved, or saves none.',
    '3. **Identity and words never go.** The account, email, organization and install keys, prompt text, project names, commands and tool details are in no group.',
    '',
    '## The groups',
    '',
    '`share` alone shows the list, `share <groups>` sets it, `share none` sends nothing.',
    '',
    `${[...needLines, ...aloneLines].map(l => `${l[0].toUpperCase()}${l.slice(1)}`).join('. ')}.`,
    '',
    'What each group sends is this version\'s: a newer skyggn can add a record or a key to a group you picked.',
    '',
    'Each group\'s line is the one `share` and a first `start --to` show. The last column says whether a dashboard reads the group, to draw a panel or to show more in one; [What each panel needs](#what-each-panel-needs) names the panels.',
    '',
    '| group | what it is | a dashboard reads it |',
    '|---|---|---|',
    ...groups.map(g => `| \`${g.name}\` | ${cell(g.line)} | ${readBy(g.name)} |`),
    '',
    '## What each group sends',
    '',
    'The tables hold every record and key a remote can be sent. To read them:',
    '',
    '- A record goes when its group, and every group it needs, is on (its "goes with" cell, the least list that sends it); a key on it goes when its own place lets it, and a key placed with its record goes with it.',
    '- What a group adds goes on records of the groups named, while they are on.',
    '- Every span needs `prompts`, and without `prompts` a log\'s trace and span ids are cleared.',
    '- A key marked (tool mask) goes as a built-in tool\'s own name, and any other tool as mcp or other, unless `names` is on.',
    '- A key marked (arn mask): a model named by a cloud provider\'s resource name (a value that begins `arn:`) goes as what follows its last slash, so the account number before it does not go; the local stores keep it whole.',
  ]
  const recordRow = r => {
    const asks = r.asks.map(a => `; with ${code(a.needs)} too when \`${a.key}\` is ${a.values.map(v => `\`${v}\``).join(' or ')}`).join('')
    const events = r.events.map(e => `; its event \`${e.name}\`${e.keys.length ? `: ${code(e.keys)}` : ''}`).join('')
    return `| \`${r.record}\`, a ${SIGNAL[r.signal]} of \`${r.service}\` | ${code(r.with)}${cell(asks)} | ${keyCell(r.keys)}${cell(events)} |`
  }
  for (const s of sends.groups) {
    lines.push('', `### \`${s.name}\``, '')
    if (s.records.length) lines.push('| record | goes with | its keys |', '|---|---|---|', ...s.records.map(recordRow))
    else lines.push('No records of its own.')
    if (s.adds.length) lines.push('', '| it adds | to |', '|---|---|', ...s.adds.map(x => `| ${addWhat(x)} | ${x.on.join(', ')} |`))
  }
  lines.push(
    '',
    '## Outside the groups',
    '',
    'With any record a remote is sent, these go as they are:',
    '',
    '| it sends | on |',
    '|---|---|',
    ...sends.always.map(x => `| ${addWhat({ ...x, also: [] })} | ${x.on.join(', ')} |`),
    '',
    'No list sends these:',
    '',
    '| it never sends | on |',
    '|---|---|',
    ...sends.never.map(x => `| ${addWhat({ ...x, also: [] })} | ${x.on.join(', ')} |`),
    '',
    'Each resource is rebuilt from its attributes alone, so a sender\'s entity refs (a type and ids beside the attributes) and its count of dropped attributes stay behind.',
    '',
    '## What any group shows besides',
    '',
    '- Any group with records shows when you worked: each record has its time.',
    '- With `requests`, each request\'s time and duration go, so the gap between one request\'s end and the next one\'s start shows how long each tool call, its permission wait and an answer to a question took.',
    '- The session id, in `sessions`, is Claude Code\'s own id for the session.',
    `- A label (\`label <name>\`, sent as \`${contract.label.key}\`), or the sender's name and version (\`service.name\`, \`service.version\`), makes the records a person's on a remote that others share.`,
    '- On the remote\'s copy, a running total\'s point below 1,048,576 is rounded to the nearest 2^-30, so it moves by 2^-31 at most, and points added in any order give one sum while it stays below 8,388,608.',
    `- The remote's copy says which groups it holds: skyggn sets \`${contract.mark.key}\`, the groups in the contract's order joined by commas, on every resource it sends, and never in the local stores. The overview's **Groups sent** reads it.`,
    '',
    '## What each panel needs',
    '',
    'A panel needs a group to draw when it reads that group\'s records, filters on its keys or splits its rows by them; it shows more with a group whose keys fill a column, a link or a name. ' +
    'In Grafana, each panel and picker that reads a store ends its description with the groups it needs to draw, then those it shows more with.',
    '',
    '| dashboard | panels and pickers | need to draw | more with |',
    '|---|---|---|---|',
    ...[...panelRows(needs, contract).values()].map(r => `| ${r.board} | ${cell(r.titles.join('; '))} | ${r.draw} | ${r.more ?? 'none'} |`),
    '',
  )
  return lines.join('\n')
}

// --- the repo's files ---

// The usage report's queries, as it asks them (the dashboard's own where it takes one), with the
// fields it prints of skyggn's agent records.
export function usageReads(root) {
  const q = usageQueries({ hours: 24, session: '' })
  const text = readFileSync(join(root, 'scripts', 'lib', 'grafana-usage.mjs'), 'utf8')
  const body = text.slice(text.indexOf('export function agentLines'), text.indexOf('export function usageReport'))
  const fields = [...new Set([...body.matchAll(/field\(m, '(\w+)'\)|\bm\.(\w+)/g)].map(m => m[1] ?? m[2]))]
  return [
    ...q.kind.map((x, i) => ({ title: `kind ${i}`, store: x.store, query: x.query })),
    { title: 'who and kind', store: q.whoKind.store, query: q.whoKind.query },
    { title: 'spend', store: q.spend.store, query: q.spend.query },
    ...Object.entries(q.split).map(([k, query]) => ({ title: k, store: 'loki', query })),
    { title: 'agents', store: 'loki', query: q.agents, fields },
  ]
}
