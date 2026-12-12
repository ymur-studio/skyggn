// Every list of groups, rendered and held to a model of its own: the remote's branch for each of the
// 1,024 lists of the ten groups (scripts/lib/grafana.mjs, remoteBranch and forwardText) against what
// scripts/lib/grafana-model.mjs says the rules send, key by key and field by field. The branch is read
// back by a strict reader: a statement of a form this file does not know fails the list. Each list is
// also rendered as Alloy runs it alone, the stores off (aloneText), and held to the --to text.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  BRANCH_END, BRANCH_ENTRY, BRANCH_START, FORWARD_BASE, IDENTITY_STATEMENT, MERGE_STATEMENTS, familyOf, forwardText, labelOf, listRefusal, readContract, remoteBranch,
  aloneText,
} from '../lib/grafana.mjs'
import { expected, refused } from '../lib/grafana-model.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = rel => readFileSync(join(ROOT, rel), 'utf8')
const contract = readContract(ROOT)
const GROUPS = contract.groups.map(g => g.name)
const BASE = read(`grafana/alloy/${FORWARD_BASE}`)
const LISTS = Array.from({ length: 1 << GROUPS.length }, (_, m) => GROUPS.filter((_, i) => m & (1 << i)))
const SIGNALS = ['metrics', 'logs', 'traces']
const KIND = { metric: 'metrics', log: 'logs', trace: 'traces' }
const PATH = { metrics: 'metric.name', logs: 'attributes["event.name"]', traces: 'name' }
const API_IDS = ['request_id', 'client_request_id', 'tool_use_id', 'gen_ai.tool.call.id']
const AGENT_IDS = ['agent_id', 'parent_agent_id', 'gen_ai.conversation.id']
// The holds that read no place, by the keys' own names: written here, not read from the contract, so
// a key misplaced in the contract (which the model and the renderer would both follow) still fails.
// The engine's id of a message, which finds a prompt's or a reply's text on this machine.
const MESSAGE_IDS = ['message.uuid']
// A real name: an MCP server's or tool's, a skill's, a plugin's or its marketplace's, an agent type,
// a language. Claude Code's agent.name is an agent's type; skyggn's is words, held by its class.
const NAME_KEYS = ['mcp_server_name', 'mcp_tool_name', 'skill_name', 'plugin.name', 'marketplace.name', 'plugin_id_hash', 'agent_type', 'language']
const NAME_KEYS_OF = { 'claude-code': ['agent.name'] }
// A session's: its id, its start, and the conversation id (the session's id on a span).
const SESSION_KEYS = ['session.id', 'session.started_at', 'gen_ai.conversation.id']
// A prompt's id: one prompt's records, joined.
const PROMPT_KEYS = ['prompt.id']
const MASK_STATEMENTS = ['maskMcp', 'maskOther', 'arnTail', 'arnOther']
const NEXT = 'otelcol.processor.batch.forward.input'

// --- the imports: the model shares nothing with the renderer ---

// '' when the model imports node's own modules alone and the renderer does not import the model,
// else what is wrong. Any import or require whose name is not a 'node:' string, however written.
function importsWrong(modelText, libText) {
  const wrong = []
  const specifiers = text => [
    ...[...text.matchAll(/\b(?:import|export)\b[^;'"`()]*?\bfrom\s*(['"`])([^'"`]*)\1/g)].map(m => m[2]),
    ...[...text.matchAll(/\bimport\s*(['"`])([^'"`]*)\1/g)].map(m => m[2]),
    ...[...text.matchAll(/\b(?:import|require)\s*\(\s*([^)]*)\)/g)].map(m => (/^(['"`])([^'"`$]*)\1$/.exec(m[1].trim())?.[2] ?? `(computed) ${m[1].trim()}`)),
  ]
  for (const s of specifiers(modelText)) if (!s.startsWith('node:')) wrong.push(`the model imports ${s}`)
  if (/\bcreateRequire\b/.test(modelText)) wrong.push('the model makes a require')
  for (const s of specifiers(libText)) if (/grafana-model/.test(s)) wrong.push(`the renderer imports ${s}`)
  if (/grafana-model/.test(libText.split('\n').filter(l => !l.trim().startsWith('//')).join('\n')) && !wrong.some(w => w.startsWith('the renderer'))) wrong.push('the renderer names the model')
  return wrong.join('; ')
}

test('the model imports node\'s own modules alone, and the renderer never imports the model', () => {
  const model = read('scripts/lib/grafana-model.mjs')
  const lib = read('scripts/lib/grafana.mjs')
  assert.equal(importsWrong(model, lib), '')
  // planted, each spelled another way: every one must be named
  for (const plant of [
    "import { carried } from './grafana.mjs'",
    'import { carried } from "./grafana.mjs"',
    "const lib = await import('./grafana.mjs')",
    'const lib = await import(`./grafana.mjs`)',
    "const lib = await import('./grafana' + '.mjs')",
    "import { carried } from './grafana.mjs?x'",
    "import { x } from './grafana-shared.mjs'",
    "export { carried } from './grafana.mjs'",
    "import './grafana.mjs'",
    "import { createRequire } from 'node:module'\nconst lib = createRequire(import.meta.url)('./grafana.mjs')",
  ]) assert.notEqual(importsWrong(`${model}\n${plant}\n`, lib), '', plant)
  assert.match(importsWrong(model, `${lib}\nimport { expected } from './grafana-model.mjs'\n`), /the renderer imports \.\/grafana-model\.mjs/)
  assert.match(importsWrong(model, `${lib}\nconst m = await import("./grafana-model.mjs")\n`), /the renderer imports/)
  // valid: another of node's own modules, and the model's name in a comment of the renderer
  assert.equal(importsWrong(`${model}\nimport { readFileSync } from 'node:fs'\nconst z = await import('node:zlib')\n`, `${lib}\n// scripts/lib/grafana-model.mjs is the model\n`), '')
})

// --- the strict reader ---

const KEYS = '((?:"[A-Za-z0-9_.-]+"(?:, )?)*)'
const NAME = '([A-Za-z0-9_.-]+)'
const keysOf = s => (s ? s.split(', ').map(k => JSON.parse(k)) : [])
const LABEL = labelOf(contract)
const LABEL_STATEMENT = `"set(attributes[\\"${LABEL.key}\\"], \\"" + sys.env("${LABEL.env}") + "\\") where \\"" + sys.env("${LABEL.env}") + "\\" != \\"\\""`
const IDENTITY = `"${IDENTITY_STATEMENT.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
const TOOLS = [...contract.builtinTools, 'mcp'].join('|')
const RENAME = familyOf(contract).map(f => `set(attributes["service.name"], "${f.service}") where IsString(attributes["service.name"]) and HasPrefix(attributes["service.name"], "${f.prefix}")`)
// the clears, each with the field it clears
const CLEARS = {
  'set(schema_url, "")': 'schema_url', 'set(name, "")': 'name', 'set(version, "")': 'version', 'keep_keys(attributes, [])': 'attributes',
  'set(description, "")': 'description', 'keep_keys(metadata, [])': 'metadata', 'set(event_name, "")': 'event_name',
  'set(trace_id, TraceID(0x00000000000000000000000000000000))': 'trace_id', 'set(span_id, SpanID(0x0000000000000000))': 'span_id',
  'set(status.message, "")': 'status.message', 'set(trace_state, "")': 'trace_state',
}
// The closed list of statement forms: [name, where it may stand (step:context), how it reads]. A
// statement of no form, or of a form out of its place, is an unknown statement.
const FORMS = [
  ['identity', /^remote_identity:/, s => (s === IDENTITY ? {} : null)],
  ['merge', /^(remote_identity|remote_groups):metric$/, s => (MERGE_STATEMENTS.map(m => `\`${m}\``).includes(s) ? {} : null)],
  // read wherever it stands, so gridWrong can say where it is and which part is not the one decided
  ['grid', /^remote_\w+:\w+$/, s => {
    const m = /^`set\(value_double, Double\(Int\(value_double \* ([0-9.]+) \+ 0\.5\)\) \/ ([0-9.]+)\) where (.+)`$/.exec(s)
    return m ? { times: m[1], over: m[2], terms: m[3].split(' and ') } : null
  }],
  ['rename', /^remote_name:resource$/, s => (RENAME.map(r => `\`${r}\``).includes(s) ? {} : null)],
  ['label', /^remote_label:resource$/, s => (s === LABEL_STATEMENT ? {} : null)],
  ['mark', /^remote_mark:resource$/, s => { const m = /^`set\(attributes\["([A-Za-z0-9_.]+)"\], "([a-z,]*)"\)`$/.exec(s); return m ? { key: m[1], value: m[2] } : null }],
  ['keepResource', /^remote_groups:resource$/, s => { const m = new RegExp(`^\`keep_keys\\(attributes, \\[${KEYS}\\]\\) where attributes\\["service\\.name"\\] == "${NAME}"\`$`).exec(s); return m ? { keys: keysOf(m[1]), service: m[2] } : null }],
  ['keepRecord', /^remote_groups:(datapoint|log|span)$/, s => {
    const m = new RegExp(`^\`keep_keys\\(attributes, \\[${KEYS}\\]\\) where resource\\.attributes\\["service\\.name"\\] == "${NAME}" and (metric\\.name|attributes\\["event\\.name"\\]|name) == "${NAME}"\`$`).exec(s)
    return m ? { keys: keysOf(m[1]), service: m[2], path: m[3], name: m[4] } : null
  }],
  ['keepEvent', /^remote_groups:spanevent$/, s => { const m = new RegExp(`^\`keep_keys\\(attributes, \\[${KEYS}\\]\\) where name == "${NAME}"\`$`).exec(s); return m ? { keys: keysOf(m[1]), name: m[2] } : null }],
  ['keepNoEvent', /^remote_groups:spanevent$/, s => (s === '`keep_keys(attributes, [])`' ? {} : null)],
  ['maskMcp', /^remote_groups:(datapoint|log|span)$/, s => { const m = /^`set\(attributes\["([A-Za-z0-9_.]+)"\], "mcp"\) where attributes\["([A-Za-z0-9_.]+)"\] != nil and IsMatch\(attributes\["([A-Za-z0-9_.]+)"\], "\^mcp__"\)`$/.exec(s); return m && m[1] === m[2] && m[2] === m[3] ? { key: m[1] } : null }],
  ['maskOther', /^remote_groups:(datapoint|log|span)$/, s => { const m = /^`set\(attributes\["([A-Za-z0-9_.]+)"\], "other"\) where attributes\["([A-Za-z0-9_.]+)"\] != nil and not IsMatch\(attributes\["([A-Za-z0-9_.]+)"\], "\^\(([A-Za-z|]+)\)\$"\)`$/.exec(s); return m && m[1] === m[2] && m[2] === m[3] && m[4] === TOOLS ? { key: m[1] } : null }],
  // a model's cloud resource name: what follows its last slash, then what still begins arn: as other
  ['arnTail', /^remote_groups:(datapoint|log|span)$/, s => { const m = /^`replace_pattern\(attributes\["([A-Za-z0-9_.]+)"\], "\^arn:\.\*\/", ""\) where attributes\["([A-Za-z0-9_.]+)"\] != nil and IsMatch\(attributes\["([A-Za-z0-9_.]+)"\], "\^arn:"\)`$/.exec(s); return m && m[1] === m[2] && m[2] === m[3] ? { key: m[1] } : null }],
  ['arnOther', /^remote_groups:(datapoint|log|span)$/, s => { const m = /^`set\(attributes\["([A-Za-z0-9_.]+)"\], "other"\) where attributes\["([A-Za-z0-9_.]+)"\] != nil and IsMatch\(attributes\["([A-Za-z0-9_.]+)"\], "\^arn:"\)`$/.exec(s); return m && m[1] === m[2] && m[2] === m[3] ? { key: m[1] } : null }],
  ['body', /^remote_groups:log$/, s => { const m = new RegExp(`^\`set\\(body, "${NAME}"\\) where resource\\.attributes\\["service\\.name"\\] == "${NAME}" and attributes\\["event\\.name"\\] == "${NAME}"\`$`).exec(s); return m ? { body: m[1], service: m[2], name: m[3] } : null }],
  ['clear', /^remote_groups:(resource|scope|metric|log|span)$/, s => { const c = /^`(.*)`$/.exec(s)?.[1]; return c !== undefined && CLEARS[c] ? { field: CLEARS[c] } : null }],
]
// The counter grid as decided, written here and not taken from the lib, so a changed statement there
// fails: each point of a monotonic double sum to the nearest 2^-30, before the remote's first merge.
const GRID = 'set(value_double, Double(Int(value_double * 1073741824.0 + 0.5)) / 1073741824.0) where metric.type == METRIC_DATA_TYPE_SUM and metric.is_monotonic == true and value_double > 0.0 and value_double < 1048576.0'
const GRID_FACTOR = '1073741824.0'
const GRID_TERMS = { sum: 'metric.type == METRIC_DATA_TYPE_SUM', monotonic: 'metric.is_monotonic == true', above: 'value_double > 0.0', bound: 'value_double < 1048576.0' }
const CLEAR_AT = { resource: ['schema_url'], scope: ['attributes', 'name', 'version', 'schema_url'], metric: ['description', 'metadata'], log: ['event_name', 'trace_id', 'span_id'], span: ['status.message', 'trace_state'] }

// A branch read back: its steps in order, each with its kind, label, outputs, and its blocks (a
// transform's statements by kind and context, each read into its form) or conditions (a filter's,
// by signal and path). Throws a line on any text it does not know.
function parsed(text, list = '?') {
  const fail = m => { throw new Error(`${list}: ${m}`) }
  const steps = []
  const re = /^otelcol\.processor\.(transform|filter|groupbyattrs) "([A-Za-z0-9_]+)" \{\n([\s\S]*?)^\}\n/gm
  let rest = text
  for (const m of text.matchAll(re)) {
    rest = rest.replace(m[0], '')
    const [, kind, label, body] = m
    const step = { kind, label, base: label.replace(/_g\d+$/, ''), outputs: {}, blocks: [], conditions: [] }
    const lines = body.split('\n')
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]
      if (l === '' || /^ {2}\/\//.test(l) || l === '  error_mode = "propagate"') continue
      if (l === '  output {') {
        for (i++; lines[i] !== '  }'; i++) {
          const o = /^ {4}(metrics|logs|traces)\s*= \[(.*)\]$/.exec(lines[i] ?? '')
          if (!o) fail(`${label}: unknown output line ${JSON.stringify(lines[i])}`)
          if (step.outputs[o[1]]) fail(`${label}: ${o[1]} output twice`)
          step.outputs[o[1]] = o[2].split(', ')
        }
        continue
      }
      const b = /^ {2}(metric|log|trace)_statements \{$/.exec(l)
      if (b && kind === 'transform') {
        const ctx = /^ {4}context {4}= "(\w+)"$/.exec(lines[++i] ?? '')
        if (!ctx) fail(`${label}: a block with no context`)
        const statements = []
        const one = /^ {4}statements = \[(.+)\]$/.exec(lines[++i] ?? '')
        if (one && !one[1].startsWith('`')) statements.push(one[1])
        else if (lines[i] === '    statements = [') {
          for (i++; lines[i] !== '    ]'; i++) {
            const s = /^ {6}(.+),$/.exec(lines[i] ?? '')
            if (!s) fail(`${label}: unknown statement line ${JSON.stringify(lines[i])}`)
            statements.push(s[1])
          }
        } else fail(`${label}: unknown statements line ${JSON.stringify(lines[i])}`)
        if (lines[++i] !== '  }') fail(`${label}: a block not closed`)
        if (!statements.length) fail(`${label}: an empty statements block`)
        const forms = statements.map(s => {
          const at = `${step.base}:${ctx[1]}`
          for (const [name, where, readIt] of FORMS) {
            if (!where.test(at)) continue
            const got = readIt(s)
            if (got) return { form: name, text: s, ...got }
          }
          return fail(`${label} ${b[1]} ${ctx[1]}: unknown statement ${s}`)
        })
        step.blocks.push({ kind: b[1], context: ctx[1], statements: forms })
        continue
      }
      // the rebuild's one argument: keys it would move from each record to its resource
      const k = /^ {2}keys\s*= \[(.*)\]$/.exec(l)
      if (k && kind === 'groupbyattrs') {
        if (step.keys) fail(`${label}: keys twice`)
        step.keys = k[1] ? k[1].split(/,\s*/) : []
        continue
      }
      const f = /^ {2}(metrics|logs|traces) \{$/.exec(l)
      if (f && kind === 'filter') {
        for (i++; lines[i] !== '  }'; i++) {
          const c = /^ {4}(metric|datapoint|log_record|span|spanevent)\s*= \[(.*)\]$/.exec(lines[i] ?? '')
          if (c && c[2]) { step.conditions.push({ signal: f[1], path: c[1], items: [c[2]] }); continue }
          if (c) fail(`${label}: an empty condition list`)
          const open = /^ {4}(metric|datapoint|log_record|span|spanevent) = \[$/.exec(lines[i] ?? '')
          if (!open) fail(`${label}: unknown condition line ${JSON.stringify(lines[i])}`)
          const items = []
          for (i++; lines[i] !== '    ]'; i++) {
            const s = /^ {6}(.+),$/.exec(lines[i] ?? '')
            if (!s) fail(`${label}: unknown condition line ${JSON.stringify(lines[i])}`)
            items.push(s[1])
          }
          step.conditions.push({ signal: f[1], path: open[1], items })
        }
        continue
      }
      fail(`${label}: unknown line ${JSON.stringify(l)}`)
    }
    steps.push(step)
  }
  // nothing but comments and blank lines between the steps
  for (const l of rest.split('\n')) if (l.trim() && !l.startsWith('//')) fail(`unknown text ${JSON.stringify(l)}`)
  return steps
}

// A filter's records, read back: a set of "<service> <name>" and whether it is `true`. Rebuilt and
// compared with the text, so a term added after it (or true, or another path) is no record.
function recordsOf(cond, signal, list) {
  if (cond === '`true`') return { dropsEvery: true, records: [] }
  const m = /^`not \((.*)\)`$/.exec(cond)
  if (!m) throw new Error(`${list}: ${signal} filter: unknown condition ${cond}`)
  const records = []
  const parts = []
  const path = PATH[signal].replace(/[[\].]/g, c => `\\${c}`)
  for (const p of m[1].matchAll(new RegExp(`\\(resource\\.attributes\\["service\\.name"\\] == "${NAME}" and (?:${path} == "${NAME}"|\\(((?:${path} == "[A-Za-z0-9_.-]+"(?: or )?)+)\\))\\)`, 'g'))) {
    const names = p[2] ? [p[2]] : [...p[3].matchAll(/== "([A-Za-z0-9_.-]+)"/g)].map(x => x[1])
    for (const n of names) records.push(`${p[1]} ${n}`)
    parts.push(`(resource.attributes["service.name"] == "${p[1]}" and ${names.length === 1 ? `${PATH[signal]} == "${names[0]}"` : `(${names.map(n => `${PATH[signal]} == "${n}"`).join(' or ')})`})`)
  }
  if (!parts.length || parts.join(' or ') !== m[1]) throw new Error(`${list}: ${signal} filter: unknown condition ${cond}`)
  return { dropsEvery: false, records }
}
function eventsOf(cond, list) {
  if (cond === '`true`') return { dropsEvery: true, events: [] }
  const m = /^`not \((?:name == "([A-Za-z0-9_.-]+)"|\(((?:name == "[A-Za-z0-9_.-]+"(?: or )?)+)\))\)`$/.exec(cond)
  if (!m) throw new Error(`${list}: span event filter: unknown condition ${cond}`)
  const events = m[1] ? [m[1]] : [...m[2].matchAll(/== "([^"]+)"/g)].map(x => x[1])
  if (!m[1] && m[2] !== events.map(e => `name == "${e}"`).join(' or ')) throw new Error(`${list}: span event filter: unknown condition ${cond}`)
  return { dropsEvery: false, events }
}
function askOf(cond, list) {
  const m = /^`resource\.attributes\["service\.name"\] == "([A-Za-z0-9_.-]+)" and attributes\["event\.name"\] == "([A-Za-z0-9_.-]+)" and (?:attributes\["([A-Za-z0-9_.]+)"\] == "([A-Za-z0-9_.-]+)"|\(((?:attributes\["[A-Za-z0-9_.]+"\] == "[A-Za-z0-9_.-]+"(?: or )?)+)\))`$/.exec(cond)
  if (!m) throw new Error(`${list}: logs filter: unknown condition ${cond}`)
  const pairs = m[3] ? [[m[3], m[4]]] : [...m[5].matchAll(/attributes\["([^"]+)"\] == "([^"]+)"/g)].map(x => [x[1], x[2]])
  if (!m[3] && m[5] !== pairs.map(([k, v]) => `attributes["${k}"] == "${v}"`).join(' or ')) throw new Error(`${list}: logs filter: unknown condition ${cond}`)
  if (new Set(pairs.map(p => p[0])).size !== 1) throw new Error(`${list}: logs filter: an ask condition reads two keys`)
  return `${m[1]} ${m[2]} ${pairs[0][0]}=${pairs.map(p => p[1]).sort().join('|')}`
}

const sameSet = (a, b) => a.length === b.length && [...a].sort().join('\0') === [...b].sort().join('\0')
const diff = (got, want) => [...got.filter(k => !want.includes(k)).map(k => `${k} sent, the list does not carry it`), ...want.filter(k => !got.includes(k)).map(k => `${k} not sent, the list carries it`)]
// a key's class on a record, read from the contract (not from any place)
const entryOn = (service, signal, name, key, c = contract) => {
  const r = c.records.find(x => x.service === service && x.signal === signal && x.name === name)
  return [...(c.services[service]?.shared?.[signal] ?? []), ...(r?.attributes ?? [])].find(a => a.key === key)
}
const classOn = (service, signal, name, key, c = contract) => entryOn(service, signal, name, key, c)?.class
const ORDER = [['transform', 'remote_identity'], ['filter', 'remote_identity'], ['groupbyattrs', 'remote_resource'], ['transform', 'remote_name'], ['filter', 'remote_groups'], ['transform', 'remote_groups'], ['transform', 'remote_label'], ['transform', 'remote_mark']]
const inputOf = (kind, label) => `otelcol.processor.${kind}.${label}.input`

// The counter grid, read in the branch's steps: once, in remote_identity's datapoint block after its
// identity delete, no summing merge before it, each part the one decided. [] when it is right.
function gridWrong(steps) {
  const flat = steps.flatMap((s, si) => s.blocks.flatMap((b, bi) => b.statements.map((x, ti) => ({ ...x, step: `${s.kind} ${s.base}`, block: `${b.kind} ${b.context}`, context: b.context, si, bi, ti }))))
  const at = flat.map((x, i) => [x, i]).filter(([x]) => x.form === 'grid')
  if (!at.length) return ['no counter grid: a counter that is a double can reach the remote as two values of one total']
  const out = []
  if (at.length > 1) out.push(`the counter grid is there ${at.length} times, not once`)
  for (const [x, i] of at) {
    if (x.step !== 'transform remote_identity' || x.block !== 'metric datapoint') out.push(`the counter grid stands in ${x.step} (${x.block}), not in remote_identity's datapoint block`)
    else if (!flat.some(y => y.si === x.si && y.bi === x.bi && y.ti < x.ti && y.form === 'identity')) out.push('the counter grid stands before the identity delete of its block')
    const merge = flat.slice(0, i).find(y => y.form === 'merge' && y.text.includes('aggregate_on_attributes("sum")'))
    if (merge) out.push(`a summing merge stands before the counter grid (${merge.step}, ${merge.block}): it adds the points unrounded`)
    if (x.times !== GRID_FACTOR) out.push(`the counter grid multiplies by ${x.times}, not ${GRID_FACTOR}`)
    if (x.over !== GRID_FACTOR) out.push(`the counter grid divides by ${x.over}, not ${GRID_FACTOR}`)
    if (!x.terms.includes(GRID_TERMS.sum)) out.push('the counter grid has no sum guard: a gauge would be moved')
    if (!x.terms.includes(GRID_TERMS.monotonic)) out.push('the counter grid has no monotonic guard: a sum that may go down would be moved')
    if (!x.terms.includes(GRID_TERMS.above)) out.push('the counter grid has no above-0 guard: an int point reads 0.0 there and would become a double')
    const bounds = x.terms.filter(t => t.startsWith('value_double < '))
    if (!bounds.length) out.push('the counter grid has no bound: a point past the grid\'s exact range would be moved')
    for (const b of bounds.filter(t => t !== GRID_TERMS.bound)) out.push(`the counter grid's bound is ${b.slice('value_double < '.length)}, not 1048576.0`)
    for (const t of x.terms.filter(t => !Object.values(GRID_TERMS).includes(t) && !t.startsWith('value_double < '))) out.push(`the counter grid has a term more: ${t}`)
    if (!out.length && x.text !== `\`${GRID}\``) out.push('the counter grid is not the statement decided')
  }
  return out
}

// The resource's fields the rebuild leaves behind, with the words a fault names each by: no list sends
// them (with the stack's Alloy (1.22.0), a resource's dropped count does not reach the remote).
const REBUILT = [['entity_refs', 'entity refs'], ['dropped_attributes_count', 'resource dropped count']]
// The rebuild of each resource from its attributes (DROPS' rebuild in the lib): once, right after the
// identity filter, no keys. [] when it is right.
function rebuildWrong(steps) {
  const at = steps.map((s, i) => [s, i]).filter(([s]) => s.kind === 'groupbyattrs')
  if (!at.length) return ['no resource rebuild (groupbyattrs remote_resource): a resource\'s entity refs would go']
  const out = []
  if (at.length > 1) out.push(`the resource rebuild is there ${at.length} times, not once`)
  for (const [s, i] of at) {
    if (s.base !== 'remote_resource') out.push(`the resource rebuild is named ${s.label}, not remote_resource`)
    const prev = steps[i - 1]
    if (!prev || `${prev.kind} ${prev.base}` !== 'filter remote_identity') out.push(`the resource rebuild stands after ${prev ? `${prev.kind} ${prev.base}` : 'nothing'}, not right after the identity filter`)
    if (s.keys) out.push(`the resource rebuild is given keys (${s.keys.join(', ') || 'an empty list'}): it would move them from each record to its resource`)
  }
  return out
}

// What is wrong with a rendered branch for `list`, held to the model's `exp`: each a line naming
// the list, the signal, the record and the key or field. [] when it is right.
function branchWrong(text, list, exp, { next = NEXT, c = contract } = {}) {
  const L = list.join(',') || 'none'
  const out = []
  const say = (signal, record, what) => out.push(`${L}: ${signal} ${record}: ${what}`)
  let steps
  try { steps = parsed(text, L) } catch (e) { return [e.message] }
  // the wiring: the steps in order, each feeding the next on all three signals and nothing else
  // the two holds that read the steps alone, each in its own words before the order's
  for (const w of rebuildWrong(steps)) say('every signal', '(resource rebuild)', w)
  for (const w of gridWrong(steps)) say('metrics', '(counter grid)', w)
  // what the rebuild of each resource leaves behind, which no list sends
  for (const [f, words] of REBUILT) if (!exp.cleared.resource.includes(f)) say('every signal', `(${words})`, 'the model lets it go')
  const ids = steps.map(s => `${s.kind} ${s.base}`)
  if (ids.join() !== ORDER.map(o => o.join(' ')).join()) return [...out, `${L}: the steps are ${ids.join(', ')}`]
  steps.forEach((s, i) => {
    const to = i + 1 < steps.length ? inputOf(steps[i + 1].kind, steps[i + 1].label) : next
    for (const sig of SIGNALS) if ((s.outputs[sig] ?? []).join() !== to) say(sig, `(${s.kind} ${s.label})`, `hands on to ${(s.outputs[sig] ?? []).join(', ') || 'nothing'}, not ${to}`)
    if (Object.keys(s.outputs).length !== 3) say('every signal', `(${s.kind} ${s.label})`, 'an output that is no signal')
  })
  const by = (kind, base) => steps.find(s => s.kind === kind && s.base === base)
  // the identity step, the exemplar and link filter and the family's rename: as the rules write them
  const identity = by('transform', 'remote_identity')
  const ctxs = identity.blocks.map(b => `${b.kind}:${b.context}`).join()
  if (ctxs !== 'metric:resource,metric:scope,metric:datapoint,metric:metric,log:resource,log:scope,log:log,trace:resource,trace:scope,trace:span,trace:spanevent') say('every signal', '(identity)', `its blocks are ${ctxs}`)
  // the counter grid in its datapoint block is gridWrong's
  for (const b of identity.blocks) if (!b.statements.filter(s => s.form !== 'grid').every(s => s.form === (b.context === 'metric' ? 'merge' : 'identity'))) say(KIND[b.kind], '(identity)', `a ${b.context} block that does not hold identity back`)
  const exl = by('filter', 'remote_identity').conditions.map(c => `${c.signal}.${c.path}=${c.items.join('|')}`).join()
  if (exl !== 'metrics.datapoint=`Len(exemplars) > 0`,traces.span=`Len(links) > 0`') say('every signal', '(exemplars and links)', `the filter reads ${exl}`)
  if (!exp.cleared.metrics.includes('exemplars') || !exp.cleared.traces.includes('links')) say('every signal', '(exemplars and links)', 'the model lets one go')
  const rename = by('transform', 'remote_name')
  if (rename.blocks.map(b => `${b.kind}:${b.context}:${b.statements.map(s => s.form).join('+')}`).join() !== 'metric:resource:rename,log:resource:rename,trace:resource:rename') say('every signal', '(family)', 'the rename is not one statement on each resource')
  // the label and the mark
  const label = by('transform', 'remote_label')
  if (label.blocks.map(b => `${b.kind}:${b.context}:${b.statements.map(s => s.form).join('+')}`).join() !== 'metric:resource:label,log:resource:label,trace:resource:label') say('every signal', '(label)', 'the label step is not one statement on each resource')
  const mark = by('transform', 'remote_mark')
  const marks = mark.blocks.flatMap(b => b.statements.map(s => `${b.kind}:${b.context}:${s.key}=${s.value}`))
  const wantMark = ['metric', 'log', 'trace'].map(k => `${k}:resource:${exp.mark.key}=${exp.mark.value}`)
  if (marks.join() !== wantMark.join()) say('every signal', '(mark)', `the mark is ${marks.join(', ')}, not ${exp.mark.key}=${exp.mark.value} on each resource`)

  // the groups' filter: each signal's records, the ask tools, the span events
  const filter = by('filter', 'remote_groups')
  const cond = (signal, path) => filter.conditions.filter(c => c.signal === signal && c.path === path)
  for (const signal of SIGNALS) {
    const path = { metrics: 'metric', logs: 'log_record', traces: 'span' }[signal]
    const cs = cond(signal, path)
    const want = Object.keys(exp.records[signal])
    if (cs.length !== 1) { say(signal, '(filter)', `${cs.length} condition lists`); continue }
    let got
    try { got = recordsOf(cs[0].items[0], signal, L) } catch (e) { out.push(e.message); continue }
    if (got.dropsEvery !== (want.length === 0)) say(signal, '(filter)', got.dropsEvery ? 'drops every record, the list carries some' : 'lets records through, the list carries none')
    for (const r of got.records.filter(x => !want.includes(x))) say(signal, r, 'let through, the list does not carry it')
    // a hold that reads no need: Claude Code's counters add up per session, so none goes without sessions
    if (signal === 'metrics' && !list.includes('sessions')) for (const r of got.records.filter(x => x.startsWith('claude-code '))) say(signal, r, 'a counter of Claude Code\'s without sessions')
    for (const r of want.filter(x => !got.records.includes(x))) say(signal, r, 'dropped, the list carries it')
    const asks = []
    for (const item of cs[0].items.slice(1)) { try { asks.push(askOf(item, L)) } catch (e) { out.push(e.message) } }
    if (signal !== 'logs' && cs[0].items.length > 1) say(signal, '(filter)', 'a second condition')
    if (signal === 'logs') {
      const wantAsks = exp.asks.map(a => `${a.service} ${a.record} ${a.key}=${[...a.values].sort().join('|')}`)
      for (const a of wantAsks.filter(x => !asks.includes(x))) say('logs', a.split(' ').slice(0, 2).join(' '), `the values ${a.split(' ')[2]} are not held back`)
      for (const a of asks.filter(x => !wantAsks.includes(x))) say('logs', a.split(' ').slice(0, 2).join(' '), `the values ${a.split(' ')[2]} are held back, the list sends them`)
    }
  }
  const spans = Object.keys(exp.records.traces).length > 0
  const ev = cond('traces', 'spanevent')
  const wantEvents = [...new Set(Object.values(exp.records.traces).flatMap(r => Object.keys(r.events)))]
  if (!spans && ev.length) say('traces', '(filter)', 'a span event condition with no span sent')
  if (spans) {
    if (ev.length !== 1) say('traces', '(filter)', 'no span event condition')
    else {
      try {
        const got = eventsOf(ev[0].items[0], L)
        if (got.dropsEvery !== (wantEvents.length === 0)) say('traces', '(span events)', got.dropsEvery ? 'every event dropped' : 'events let through, the list carries none')
        for (const e of diff(got.events, wantEvents)) say('traces', '(span events)', e)
      } catch (e) { out.push(e.message) }
    }
  }
  for (const c of filter.conditions) if (!['metrics.metric', 'logs.log_record', 'traces.span', 'traces.spanevent'].includes(`${c.signal}.${c.path}`)) say(c.signal, '(filter)', `a condition on ${c.path}`)

  // the groups' transform: per carried signal its blocks; no block for a signal not carried
  const t = by('transform', 'remote_groups')
  for (const kind of ['metric', 'log', 'trace']) {
    const signal = KIND[kind]
    const recs = exp.records[signal]
    const names = Object.keys(recs)
    const blocks = t.blocks.filter(b => b.kind === kind)
    if (!names.length) { if (blocks.length) say(signal, '(transform)', 'blocks for a signal the list does not send'); continue }
    const wantCtx = { metric: 'resource,scope,metric,datapoint,metric', log: 'resource,scope,log', trace: 'resource,scope,span,spanevent' }[kind]
    if (blocks.map(b => b.context).join() !== wantCtx) { say(signal, '(transform)', `its blocks are ${blocks.map(b => b.context).join(', ')}`); continue }
    const all = blocks.flatMap(b => b.statements.map(s => ({ ...s, context: b.context })))
    // the resource: one keep a carried service, its keys the model's
    const services = [...new Set(names.map(n => n.split(' ')[0]))]
    const keeps = all.filter(s => s.form === 'keepResource')
    for (const svc of services) {
      const k = keeps.filter(s => s.service === svc)
      if (k.length !== 1) { say(signal, `(resource of ${svc})`, `${k.length} keep_keys`); continue }
      for (const d of diff(k[0].keys, exp.resource[svc])) say(signal, `(resource of ${svc})`, `key ${d}`)
    }
    for (const k of keeps.filter(s => !services.includes(s.service))) say(signal, `(resource of ${k.service})`, 'a keep_keys for a service the list does not send')
    // each record: one keep, its keys the model's
    const rk = all.filter(s => s.form === 'keepRecord')
    for (const n of names) {
      const [svc, name] = n.split(' ')
      const k = rk.filter(s => s.service === svc && s.name === name && s.path === PATH[signal])
      if (k.length !== 1) { say(signal, n, `${k.length} keep_keys`); continue }
      for (const d of diff(k[0].keys, recs[n].keys)) say(signal, n, `key ${d}`)
    }
    for (const k of rk.filter(s => !names.includes(`${s.service} ${s.name}`) || s.path !== PATH[signal])) say(signal, `${k.service} ${k.name}`, 'a keep_keys for a record the list does not send')
    // masks: a tool's name masked, by key, unless names
    const masked = [...new Set(names.flatMap(n => recs[n].masked))]
    for (const form of ['maskMcp', 'maskOther']) {
      const got = all.filter(s => s.form === form).map(s => s.key)
      for (const d of diff(got, masked)) say(signal, `(masks)`, `${form === 'maskMcp' ? 'mcp' : 'other'} mask of ${d.replace(' sent, the list does not carry it', ': masked, the list sends it whole').replace(' not sent, the list carries it', ': not masked, the list masks it')}`)
      if (new Set(got).size !== got.length) say(signal, '(masks)', 'a mask twice')
    }
    // a model's resource name: masked in every list, by key, the two statements each
    const arns = [...new Set(names.flatMap(n => recs[n].arns))]
    for (const form of ['arnTail', 'arnOther']) {
      const got = all.filter(s => s.form === form).map(s => s.key)
      for (const d of diff(got, arns)) say(signal, '(model masks)', `${form === 'arnTail' ? 'slash' : 'other'} mask of ${d.replace(' sent, the list does not carry it', ': masked, the list does not mask it').replace(' not sent, the list carries it', ': not masked, the list masks it')}`)
      if (new Set(got).size !== got.length) say(signal, '(model masks)', 'a mask twice')
    }
    // every mask of a block stands before its first keep
    for (const b of blocks) {
      const forms = b.statements.map(s => s.form)
      const firstKeep = forms.findIndex(f => f.startsWith('keep'))
      const lastMask = forms.findLastIndex(f => MASK_STATEMENTS.includes(f))
      if (lastMask >= 0 && firstKeep >= 0 && lastMask > firstKeep) say(signal, `(${b.context} masks)`, 'a mask after a keep: the key is kept before it is masked')
    }
    // fields: each one the model holds back cleared in its context, and no other cleared
    const own = { metric: 'metric', log: 'log', trace: 'span' }[kind]
    for (const [ctx, held] of [['resource', exp.cleared.resource], ['scope', exp.cleared.scope], [own, [...exp.cleared[signal], ...(kind === 'trace' ? ['status.message'] : [])]]]) {
      const want = CLEAR_AT[ctx].filter(f => held.includes(f))
      const got = all.filter(s => s.form === 'clear' && s.context === ctx).map(s => s.field)
      for (const f of want.filter(x => !got.includes(x))) say(signal, `(${ctx} field)`, `${f} not cleared, the list holds it back`)
      for (const f of got.filter(x => !want.includes(x))) say(signal, `(${ctx} field)`, `${f} cleared, the list sends it`)
      if (new Set(got).size !== got.length) say(signal, `(${ctx} field)`, 'a field cleared twice')
    }
    for (const s of all.filter(x => x.form === 'clear' && !(CLEAR_AT[x.context] ?? []).includes(x.field))) say(signal, `(${s.context} field)`, `${s.field} cleared where it is no field`)
    if (kind === 'metric' && blocks[4].statements.map(s => s.form).join() !== 'merge,merge') say(signal, '(merge)', 'the points made alike are not made one after the keeps')
    if (kind === 'log') {
      for (const n of names) {
        const [svc, name] = n.split(' ')
        const body = all.filter(s => s.form === 'body' && s.service === svc && s.name === name)
        const want = c.records.find(r => r.signal === 'logs' && r.service === svc && r.name === name).body
        if (body.length !== 1 || body[0].body !== want) say(signal, n, `its body is not set to its fixed name ${want}`)
      }
      for (const b of all.filter(s => s.form === 'body' && !names.includes(`${s.service} ${s.name}`))) say(signal, `${b.service} ${b.name}`, 'a body for a record the list does not send')
    }
    if (kind === 'trace') {
      const ek = all.filter(s => s.form === 'keepEvent')
      for (const e of wantEvents) {
        const k = ek.filter(s => s.name === e)
        const keys = Object.values(recs).find(r => r.events[e])?.events[e]
        if (k.length !== 1) { say(signal, `(span event ${e})`, `${k.length} keep_keys`); continue }
        for (const d of diff(k[0].keys, keys)) say(signal, `(span event ${e})`, `key ${d}`)
      }
      for (const k of ek.filter(s => !wantEvents.includes(s.name))) say(signal, `(span event ${k.name})`, 'a keep_keys for an event the list does not send')
      if (!wantEvents.length && !all.some(s => s.form === 'keepNoEvent')) say(signal, '(span events)', 'their keys are not all cleared')
    }
    // the holds that read no place: words and identity by class, the ids, names, a session's keys and
    // a prompt's id by their own names, the label and the mark, the trace clears; and a model's name,
    // by its entry's mask and meaning
    const arnSet = new Set(all.filter(s => s.form === 'arnTail').map(s => s.key))
    const arnOther = new Set(all.filter(s => s.form === 'arnOther').map(s => s.key))
    for (const s of all.filter(x => x.form === 'keepRecord' || x.form === 'keepResource' || x.form === 'keepEvent')) {
      for (const key of s.keys) {
        const entry = s.form === 'keepResource' ? c.services[s.service].resource.find(a => a.key === key)
          : s.form === 'keepEvent' ? c.records.flatMap(r => r.events ?? []).find(e => e.name === s.name)?.attributes.find(a => a.key === key)
            : entryOn(s.service, signal, s.name, key, c)
        const cls = entry?.class
        const where = s.form === 'keepResource' ? `(resource of ${s.service})` : s.form === 'keepEvent' ? `(span event ${s.name})` : `${s.service} ${s.name}`
        if (cls === undefined) say(signal, where, `key ${key} is in no list of the contract there`)
        if (cls === 'words' || cls === 'identity') say(signal, where, `key ${key} is of class ${cls}`)
        if (API_IDS.includes(key)) say(signal, where, `key ${key} is an id Anthropic's API issued`)
        if (MESSAGE_IDS.includes(key)) say(signal, where, `key ${key} finds a prompt's or a reply's text on this machine`)
        if (AGENT_IDS.includes(key) && !list.includes('agents')) say(signal, where, `key ${key} is an agent id, without agents`)
        if ((NAME_KEYS.includes(key) || (NAME_KEYS_OF[s.service] ?? []).includes(key)) && !list.includes('names')) say(signal, where, `key ${key} is a real name, without names`)
        if (SESSION_KEYS.includes(key) && !list.includes('sessions')) say(signal, where, `key ${key} is a session's, without sessions`)
        if (PROMPT_KEYS.includes(key) && !list.includes('prompts')) say(signal, where, `key ${key} is a prompt's id, without prompts`)
        if (key === LABEL.key || key === exp.mark.key) say(signal, where, `key ${key} is the label's or the mark's`)
        if (entry?.mask === 'model-arn' && !(arnSet.has(key) && arnOther.has(key))) say(signal, where, `key ${key} is a model's name the contract masks, kept with no mask of its resource name`)
        if (entry?.class === 'name' && /\bmodel\b/.test(entry.meaning ?? '') && entry.mask !== 'model-arn') say(signal, where, `key ${key} names a model, and its entry has no model-arn mask`)
      }
    }
    if (kind === 'log' && !list.includes('prompts')) {
      for (const f of ['trace_id', 'span_id']) if (!all.some(s => s.form === 'clear' && s.field === f)) say(signal, '(log field)', `${f} kept without prompts`)
    }
  }
  if (Object.keys(exp.records.traces).length && !list.includes('prompts')) say('traces', Object.keys(exp.records.traces).join(', '), 'a span sent without prompts')
  return out
}

// What is wrong for one list of the 1,024, given the renderer and the refusal (the real ones, or a
// stand-in that plants a fault): a refused list must be refused with the model's line and rendered
// by nothing; the empty one rendered by nothing; every other rendered whole and held to the model.
function listWrong(list, { c = contract, render = l => forwardText(BASE, c, l), refusal = l => listRefusal(c, l) } = {}) {
  const L = list.join(',') || 'none'
  const line = refused(c, list)
  if (refusal(list) !== line) return [`${L}: refused as ${JSON.stringify(refusal(list))}, the model says ${JSON.stringify(line)}`]
  if (line || !list.length) {
    try { render(list) } catch { return [] }
    return [`${L}: rendered, though ${line ?? 'the empty list sends nothing'}`]
  }
  const text = render(list)
  // typed in another order, the list is the same list: the same text, its mark in the contract's order
  if (list.length > 1 && render([...list].reverse()) !== text) return [`${L}: typed in another order it renders another text`]
  const a = text.indexOf(BRANCH_START)
  const b = text.indexOf(BRANCH_END)
  const out = []
  if (a < 0 || b < a) return [`${L}: no branch between the two lines`]
  // the base around it as the file has it; its fan-out names the branch's entry alone; the batch is fed by the mark alone
  if (text.slice(0, a) !== BASE.slice(0, BASE.indexOf(BRANCH_START)) || text.slice(b) !== BASE.slice(BASE.indexOf(BRANCH_END))) out.push(`${L}: the base around the branch is not the base's`)
  const head = text.slice(0, a)
  if (head.split(BRANCH_ENTRY).length - 1 !== 3) out.push(`${L}: the fan-out names the branch's entry ${head.split(BRANCH_ENTRY).length - 1} times`)
  if (text.split(NEXT).length - 1 !== 3) out.push(`${L}: the batch is fed ${text.split(NEXT).length - 1} times, not by the mark alone`)
  return [...out, ...branchWrong(text.slice(a + BRANCH_START.length, b), list, expected(c, list), { c })]
}

test('every one of the 1,024 lists: refused with its need\'s line, the empty one rendered by nothing, every other sent what the rules carry, key by key and field by field', { timeout: 120_000 }, () => {
  const started = Date.now()
  const wrong = []
  let rendered = 0
  let refusals = 0
  for (const list of LISTS) {
    if (refused(contract, list)) refusals++
    else if (list.length) rendered++
    wrong.push(...listWrong(list))
  }
  const took = Date.now() - started
  assert.deepEqual(wrong.slice(0, 20), [])
  // the lists as the rules count them: 385 refused by a need or by names alone, one empty, 638 rendered
  assert.deepEqual([LISTS.length, refusals, rendered], [1024, 385, 638])
  assert.ok(took < 30_000, `the lists took ${took} ms`)
  console.log(`# every list: ${rendered} rendered, ${refusals} refused, in ${took} ms`)
})

test('golden lists, written out: what tools and usage with sessions send, and a tool result\'s keys under tools', () => {
  const names = list => Object.fromEntries(SIGNALS.map(s => [s, Object.keys(expected(contract, list).records[s]).sort()]))
  assert.deepEqual(names(['tools']), { metrics: [], logs: ['claude-code tool_result'], traces: [] })
  assert.deepEqual(names(['usage', 'sessions']), {
    metrics: ['claude-code claude_code.cost.usage', 'claude-code claude_code.token.usage', 'skyggn skyggn.session.info'],
    logs: ['skyggn session'], traces: [],
  })
  assert.deepEqual(expected(contract, ['tools']).records.logs['claude-code tool_result'].keys, ['duration_ms', 'event.name', 'event.timestamp', 'success', 'tool_name'])
  assert.deepEqual(expected(contract, ['tools']).records.logs['claude-code tool_result'].masked, ['tool_name'])
  assert.deepEqual(expected(contract, ['tools', 'names']).records.logs['claude-code tool_result'].masked, [])
  // detail's metrics: Claude Code's commit counter adds up per session, so detail alone sends no metric
  assert.deepEqual(names(['detail']).metrics, [])
  assert.deepEqual(names(['detail', 'sessions']).metrics, ['claude-code claude_code.commit.count', 'skyggn skyggn.session.info'])
  assert.deepEqual(names(['detail', 'machine']).metrics.filter(n => n.startsWith('claude-code ')), [])
  // and the renderer's own reading of the same lists
  const filter = list => { const t = remoteBranch(contract, list); return t.slice(t.indexOf('otelcol.processor.filter "remote_groups"')) }
  assert.match(filter(['tools']), /metric = \[`true`\]/)
  assert.match(filter(['tools']), /span {6}= \[`true`\]/)
  assert.match(filter(['usage', 'sessions']), /log_record = \[`not \(\(resource\.attributes\["service\.name"\] == "skyggn" and attributes\["event\.name"\] == "session"\)\)`\]/)
})

// --- the plants: each rule, a fault the comparator must name, and a valid form it must pass ---

const textOf = list => forwardText(BASE, contract, list)
const branchOf = text => text.slice(text.indexOf(BRANCH_START) + BRANCH_START.length, text.indexOf(BRANCH_END))
const judge = (list, text) => listWrong(list, { render: () => text })
// a text with `from` replaced (once, and it must be there) by `to`
const swap = (text, from, to) => { assert.ok(text.includes(from), from); return text.replace(from, to) }
// a statement line moved to just before another
const before = (text, line, anchor) => { assert.ok(text.includes(line) && text.includes(anchor)); return text.replace(line, '').replace(anchor, `${line}${anchor}`) }
const keepLine = (text, record, path = 'metric.name') => text.split('\n').find(l => l.includes('keep_keys(attributes, [') && l.endsWith(`and ${path} == "${record}"\`,`))

test('a record goes only with its group; a key only when its place lets it; the allow-list holds a record without its keep', () => {
  const us = textOf(['usage', 'sessions'])
  // a record let through the filter that the list does not carry
  const planted = swap(us, 'attributes["event.name"] == "session"))`', 'attributes["event.name"] == "session") or (resource.attributes["service.name"] == "claude-code" and attributes["event.name"] == "tool_result"))`')
  assert.ok(judge(['usage', 'sessions'], planted).some(l => l.startsWith('usage,sessions: logs claude-code tool_result: let through')), judge(['usage', 'sessions'], planted).join('\n'))
  // valid: the same filter's records in another order
  const metricsCond = us.split('\n').find(l => l.trim().startsWith('metric = [`not'))
  const parts = /`not \((.*)\)`/.exec(metricsCond)[1].split(' or (resource')
  const reordered = `not (${['(resource' + parts[1], parts[0].replace(/^\(resource/, '(resource')].join(' or ')})`
  assert.deepEqual(judge(['usage', 'sessions'], swap(us, /`not \((.*)\)`/.exec(metricsCond)[0], `\`${reordered}\``)), [])
  // a key kept that its place does not let go
  const cost = keepLine(us, 'claude_code.cost.usage')
  const skill = swap(us, cost, cost.replace('"query_source"]', '"query_source", "skill_name"]'))
  assert.ok(judge(['usage', 'sessions'], skill).includes('usage,sessions: metrics claude-code claude_code.cost.usage: key skill_name sent, the list does not carry it'), judge(['usage', 'sessions'], skill).join('\n'))
  // valid: that keep's keys in another order
  const keys = /\[([^\]]*)\]/.exec(cost)[1]
  assert.deepEqual(judge(['usage', 'sessions'], swap(us, cost, cost.replace(keys, keys.split(', ').reverse().join(', ')))), [])
  // a record's keep deleted: nothing would narrow it
  const gone = swap(us, `${cost}\n`, '')
  assert.ok(judge(['usage', 'sessions'], gone).includes('usage,sessions: metrics claude-code claude_code.cost.usage: 0 keep_keys'))
  // valid: the statements of a block in another order
  const token = keepLine(us, 'claude_code.token.usage')
  assert.deepEqual(judge(['usage', 'sessions'], before(us, `${token}\n`, cost)), [])
})

test('a resource keeps its service\'s keys for the list: always keys always, machine keys with machine alone', () => {
  const us = textOf(['usage', 'sessions'])
  const res = us.split('\n').find(l => l.includes('keep_keys(attributes, ["service.name", "service.version"]) where attributes["service.name"] == "claude-code"'))
  const os = swap(us, res, res.replace('"service.version"]', '"service.version", "os.type"]'))
  assert.ok(judge(['usage', 'sessions'], os).includes('usage,sessions: metrics (resource of claude-code): key os.type sent, the list does not carry it'), judge(['usage', 'sessions'], os).join('\n'))
  // valid: with machine on, os.type is the list's
  assert.deepEqual(judge(['usage', 'sessions', 'machine'], textOf(['usage', 'sessions', 'machine'])), [])
  assert.ok(textOf(['usage', 'sessions', 'machine']).includes('"os.type"'))
  // always: the sender's name and version go whatever the list
  const s = textOf(['sessions'])
  const sky = s.split('\n').find(l => l.includes('where attributes["service.name"] == "skyggn"') && l.includes('keep_keys'))
  assert.ok(judge(['sessions'], swap(s, sky, sky.replace(', "service.version"', ''))).includes('sessions: metrics (resource of skyggn): key service.version not sent, the list carries it'))
  assert.deepEqual(judge(['sessions'], swap(s, sky, sky.replace('"service.name", "service.version"', '"service.version", "service.name"'))), [])
})

test('a span event goes by its place, its keys by theirs; every span needs prompts', () => {
  const pr = textOf(['requests', 'prompts'])
  const ev = '`keep_keys(attributes, ["attempt"]) where name == "gen_ai.request.attempt"`'
  assert.ok(judge(['requests', 'prompts'], swap(pr, ev, '`keep_keys(attributes, []) where name == "gen_ai.request.attempt"`')).includes('requests,prompts: traces (span event gen_ai.request.attempt): key attempt not sent, the list carries it'))
  // a span sent under tools alone: its trace id is the prompt's
  const tools = textOf(['tools'])
  const planted = swap(tools, 'span      = [`true`]', 'span      = [`not ((resource.attributes["service.name"] == "claude-code" and name == "claude_code.tool"))`]')
  const said = judge(['tools'], planted)
  assert.ok(said.includes('tools: traces claude-code claude_code.tool: let through, the list does not carry it'), said.join('\n'))
  // valid: with prompts the spans go, and their order in the filter does not matter
  const pt = textOf(['prompts', 'tools'])
  const span = pt.split('\n').find(l => l.trim().startsWith('span      = [`not'))
  const names = [...span.matchAll(/name == "([^"]+)"/g)].map(m => m[1]).filter(n => n.startsWith('claude_code'))
  const turned = span.replace(names.map(n => `name == "${n}"`).join(' or '), [...names].reverse().map(n => `name == "${n}"`).join(' or '))
  assert.notEqual(turned, span)
  assert.deepEqual(judge(['prompts', 'tools'], swap(pt, span, turned)), [])
})

test('without prompts every log\'s trace id and span id are cleared, and the ask tools\' results are held back; a tool result\'s duration goes with it', () => {
  const r = textOf(['requests'])
  const trace = '      `set(trace_id, TraceID(0x00000000000000000000000000000000))`,\n'
  assert.ok(judge(['requests'], swap(r, trace, '')).includes('requests: logs (log field): trace_id not cleared, the list holds it back'))
  // valid: the two clears in the other order
  const spanClear = '      `set(span_id, SpanID(0x0000000000000000))`,\n'
  assert.deepEqual(judge(['requests'], before(r, spanClear, trace)), [])
  // the ask tools: their condition taken out of tools
  const t = textOf(['tools'])
  const ask = t.split('\n').find(l => l.includes('attributes["tool_name"] == "AskUserQuestion"'))
  assert.ok(judge(['tools'], swap(t, `${ask}\n`, '')).includes('tools: logs claude-code tool_result: the values tool_name=AskUserQuestion|ExitPlanMode are not held back'), judge(['tools'], swap(t, `${ask}\n`, '')).join('\n'))
  // valid: the two tool names in the other order
  assert.deepEqual(judge(['tools'], swap(t, ask, ask.replace('(attributes["tool_name"] == "AskUserQuestion" or attributes["tool_name"] == "ExitPlanMode")', '(attributes["tool_name"] == "ExitPlanMode" or attributes["tool_name"] == "AskUserQuestion")'))), [])
  // duration_ms goes with tool_result: taken out, the list misses it
  const keep = keepLine(t, 'tool_result', 'attributes["event.name"]')
  assert.ok(judge(['tools'], swap(t, keep, keep.replace(', "duration_ms"', ''))).includes('tools: logs claude-code tool_result: key duration_ms not sent, the list carries it'))
})

test('a masked name goes masked unless names is on; needs and names alone are refused', () => {
  const t = textOf(['tools'])
  const masks = t.split('\n').filter(l => l.includes('set(attributes["tool_name"], "mcp")') || l.includes('set(attributes["tool_name"], "other")'))
  assert.equal(masks.length, 2)
  let planted = t
  for (const m of masks) planted = swap(planted, `${m}\n`, '')
  assert.ok(judge(['tools'], planted).some(l => l.startsWith('tools: logs (masks): mcp mask of tool_name: not masked')), judge(['tools'], planted).join('\n'))
  // valid: tools with names has no mask, and passes
  assert.ok(!textOf(['tools', 'names']).includes('"mcp")'))
  assert.deepEqual(judge(['tools', 'names'], textOf(['tools', 'names'])), [])
  // a stand-in that renders a refused list
  const us = textOf(['usage', 'sessions'])
  assert.deepEqual(listWrong(['usage'], { render: () => us }), ['usage: rendered, though usage needs sessions: its totals add up per session'])
  assert.deepEqual(listWrong(['names'], { render: () => textOf(['tools', 'names']) }), ['names: rendered, though names alone sends nothing: it adds the real names to what other groups send'])
  // a stand-in refusal that lets the need through
  assert.match(listWrong(['usage'], { refusal: () => null }).join(), /refused as null, the model says "usage needs sessions/)
  // valid: the lists beside them render
  assert.deepEqual(listWrong(['usage', 'sessions']), [])
  assert.deepEqual(listWrong(['tools', 'names']), [])
  assert.equal(listRefusal(contract, ['usage']), 'usage needs sessions: its totals add up per session')
  assert.equal(listRefusal(contract, ['productivity']), 'productivity needs sessions: its totals add up per session')
  assert.equal(listRefusal(contract, ['names']), 'names alone sends nothing: it adds the real names to what other groups send')
  assert.throws(() => remoteBranch(contract, ['usage']), /usage needs sessions/)
  assert.throws(() => forwardText(BASE, contract, []), /an empty list sends nothing/)
})

test('agent ids need agents and the conversation id sessions too; the API\'s ids, words and identity never', () => {
  const pa = textOf(['prompts', 'agents'])
  const span = keepLine(pa, 'claude_code.interaction', 'name')
  const planted = swap(pa, span, span.replace('keep_keys(attributes, [', 'keep_keys(attributes, ["gen_ai.conversation.id", '))
  assert.ok(judge(['prompts', 'agents'], planted).includes('prompts,agents: traces claude-code claude_code.interaction: key gen_ai.conversation.id sent, the list does not carry it'))
  // valid: with sessions too it is the list's
  assert.ok(keepLine(textOf(['sessions', 'agents', 'prompts']), 'claude_code.interaction', 'name').includes('"gen_ai.conversation.id"'))
  assert.deepEqual(listWrong(['sessions', 'agents', 'prompts']), [])
  // the holds that read no place: an agent id in a list without agents
  const pr = textOf(['prompts'])
  const ip = keepLine(pr, 'user_prompt', 'attributes["event.name"]')
  assert.ok(judge(['prompts'], swap(pr, ip, ip.replace('keep_keys(attributes, [', 'keep_keys(attributes, ["agent_id", '))).includes('prompts: logs claude-code user_prompt: key agent_id is an agent id, without agents'))
  const every = GROUPS
  const all = textOf(every)
  const api = keepLine(all, 'api_request', 'attributes["event.name"]')
  const withId = judge(every, swap(all, api, api.replace('keep_keys(attributes, [', 'keep_keys(attributes, ["request_id", ')))
  assert.ok(withId.some(l => l.endsWith('api_request: key request_id is an id Anthropic\'s API issued')), withId.join('\n'))
  assert.ok(api.includes('"cost_usd"'))
  // words and identity, by class
  const sky = keepLine(all, 'session', 'attributes["event.name"]')
  const project = judge(every, swap(all, sky, sky.replace('keep_keys(attributes, [', 'keep_keys(attributes, ["project", ')))
  assert.ok(project.some(l => l.endsWith('skyggn session: key project is of class words')), project.join('\n'))
  assert.ok(sky.includes('"session.started_at"'))
  const res = all.split('\n').find(l => l.includes('keep_keys(attributes, ["service.name", "service.version", "host.arch"'))
  const email = judge(every, swap(all, res, res.replace('"host.arch"', '"host.arch", "user.email"')))
  assert.ok(email.some(l => l.includes('(resource of claude-code): key user.email is in no list of the contract there')) || email.some(l => l.includes('user.email sent')), email.join('\n'))
})

test('a field the contract lets through, no other; an unknown statement fails the list; the wiring; the mark', () => {
  const us = textOf(['usage', 'sessions'])
  // the resource's schema url, cleared in the logs' resource block alone of three
  const logRes = us.indexOf('  log_statements {\n    context    = "resource"', us.indexOf('otelcol.processor.transform "remote_groups"'))
  const clearAt = us.indexOf('`set(schema_url, "")`', logRes)
  const planted = us.slice(0, clearAt - 6) + us.slice(us.indexOf('\n', clearAt) + 1)
  assert.ok(judge(['usage', 'sessions'], planted).includes('usage,sessions: logs (resource field): schema_url not cleared, the list holds it back'), judge(['usage', 'sessions'], planted).join('\n'))
  // valid: the scope's clears in another order
  const scope = us.indexOf('  metric_statements {\n    context    = "scope"')
  const name = '      `set(name, "")`,\n'
  const version = '      `set(version, "")`,\n'
  const sc = us.slice(scope, us.indexOf('  }', scope))
  assert.deepEqual(judge(['usage', 'sessions'], us.replace(sc, sc.replace(name + version, version + name))), [])
  // an unknown statement, and a known one out of its place
  const cost = keepLine(us, 'claude_code.cost.usage')
  assert.match(judge(['usage', 'sessions'], swap(us, cost, `${cost}\n      \`set(attributes["x"], "y")\`,`)).join(), /unknown statement `set\(attributes\["x"\], "y"\)`/)
  assert.match(judge(['usage', 'sessions'], swap(us, cost, `${cost}\n      \`set(attributes["service.name"], "claude-code") where IsString(attributes["service.name"]) and HasPrefix(attributes["service.name"], "claude-code-")\`,`)).join(), /unknown statement/)
  assert.match(judge(['usage', 'sessions'], swap(us, cost, cost.replace('`,', ' or true`,'))).join(), /unknown statement/)
  // valid: a mask statement where masks stand
  const t = textOf(['tools'])
  assert.deepEqual(judge(['tools'], t), [])
  // the wiring: a step's logs output skipping ahead
  const idf = us.indexOf('otelcol.processor.filter "remote_identity"')
  const out = us.indexOf('    logs    = [otelcol.processor.groupbyattrs.remote_resource.input]', idf)
  const wired = us.slice(0, out) + '    logs    = [otelcol.processor.batch.forward.input]' + us.slice(out + '    logs    = [otelcol.processor.groupbyattrs.remote_resource.input]'.length)
  const said = judge(['usage', 'sessions'], wired)
  assert.ok(said.some(l => l.startsWith('usage,sessions: logs (filter remote_identity): hands on to otelcol.processor.batch.forward.input')), said.join('\n'))
  // valid: the outputs' lines in another order
  const outs = us.slice(idf, us.indexOf('\n}\n', idf))
  const lines = outs.split('\n').filter(l => /^ {4}(metrics|logs|traces)/.test(l))
  assert.deepEqual(judge(['usage', 'sessions'], us.replace(lines.join('\n'), [...lines].reverse().join('\n'))), [])
  // the mark: the list as typed, and the mark step feeding a store
  const mk = '`set(attributes["skyggn.share"], "usage,sessions")`'
  assert.equal(us.split(mk).length - 1, 3)
  assert.ok(judge(['usage', 'sessions'], us.replaceAll(mk, '`set(attributes["skyggn.share"], "sessions,usage")`')).some(l => l.startsWith('usage,sessions: every signal (mark): the mark is')))
  const mStep = us.indexOf('otelcol.processor.transform "remote_mark"')
  const mOut = us.indexOf('    metrics = [otelcol.processor.batch.forward.input]', mStep)
  const leak = us.slice(0, mOut) + '    metrics = [otelcol.processor.batch.forward.input, otelcol.exporter.otlphttp.prometheus.input]' + us.slice(mOut + '    metrics = [otelcol.processor.batch.forward.input]'.length)
  assert.ok(judge(['usage', 'sessions'], leak).some(l => l.startsWith('usage,sessions: metrics (transform remote_mark): hands on to otelcol.processor.batch.forward.input, otelcol.exporter.otlphttp.prometheus.input')))
  // valid: the value in the contract's order, which is what is rendered for the list typed the other way
  assert.equal(textOf(['sessions', 'usage']), us)
})

test('a signal with nothing carried is dropped by true, never by an empty not; no statements block is empty', () => {
  const m = textOf(['machine'])
  assert.ok(m.includes('    log_record = [`true`]'))
  assert.ok(judge(['machine'], swap(m, '    log_record = [`true`]', '    log_record = [`not ()`]')).some(l => /logs filter: unknown condition `not \(\)`/.test(l)))
  // a block with nothing in it
  const at = m.indexOf('  metric_statements {\n    context    = "scope"', m.indexOf('otelcol.processor.transform "remote_groups"'))
  const end = m.indexOf('  }\n', at) + 4
  const empty = m.slice(0, at) + '  metric_statements {\n    context    = "scope"\n    statements = [\n    ]\n  }\n' + m.slice(end)
  assert.match(judge(['machine'], empty).join(), /an empty statements block/)
  // valid: [machine] renders no log or span block at all
  const groupsStep = m.slice(m.indexOf('otelcol.processor.transform "remote_groups"'), m.indexOf('otelcol.processor.transform "remote_label"'))
  assert.ok(groupsStep.includes('metric_statements') && !groupsStep.includes('log_statements') && !groupsStep.includes('trace_statements'))
  assert.deepEqual(judge(['machine'], m), [])
  // and for every list the renderer never writes `not ()` or an empty block
  for (const list of LISTS.filter(l => l.length && !refused(contract, l)).slice(0, 64)) {
    const b = remoteBranch(contract, list)
    assert.ok(!b.includes('not ()') && !/statements = \[\n {4}\]/.test(b), list.join())
  }
})

test('every list renders the identity step, the exemplar and link filter and the family\'s rename as the rules write them; scope names, descriptions, trace state, status texts and schema urls cleared; log bodies their fixed names', () => {
  const every = GROUPS
  const all = textOf(every)
  assert.deepEqual(judge(every, all), [])
  // the rename without IsString, with HasPrefix first, and an identity block taken out
  const good = RENAME[0]
  assert.match(judge(every, all.replaceAll(good, good.replace('IsString(attributes["service.name"]) and ', ''))).join(), /unknown statement/)
  assert.match(judge(every, all.replaceAll(good, 'set(attributes["service.name"], "claude-code") where HasPrefix(attributes["service.name"], "claude-code-") and IsString(attributes["service.name"])')).join(), /unknown statement/)
  const idAt = all.indexOf('otelcol.processor.transform "remote_identity"')
  const span = all.indexOf('  trace_statements {\n    context    = "span"', idAt)
  const cut = all.slice(0, span) + all.slice(all.indexOf('  }\n', span) + 4)
  assert.ok(judge(every, cut).some(l => l.includes('(identity): its blocks are')), judge(every, cut).join('\n'))
  // the clears, each read in its own place, for the every-group list
  const b = branchOf(all)
  for (const s of ['set(name, "")', 'set(version, "")', 'set(description, "")', 'set(trace_state, "")', 'set(status.message, "")', 'set(schema_url, "")', 'keep_keys(metadata, [])', 'set(event_name, "")']) assert.ok(b.includes(`\`${s}\``), s)
  for (const r of contract.records.filter(x => x.signal === 'logs')) assert.ok(b.includes(`set(body, "${r.body}") where resource.attributes["service.name"] == "${r.service}" and attributes["event.name"] == "${r.name}"`), r.name)
  // a body changed
  const sb = 'set(body, "skyggn.session")'
  assert.ok(judge(every, swap(all, sb, 'set(body, "skyggn.sessions")')).some(l => l.endsWith('skyggn session: its body is not set to its fixed name skyggn.session')))
  // with every group on the log's ids go: no trace clear
  assert.ok(!b.includes('set(trace_id,'))
})

test('the base template is the door, the stores and the exporter with nothing between its branch\'s two lines; the stores\' feed is local.alloy\'s', () => {
  const local = read('grafana/alloy/local.alloy')
  const a = BASE.indexOf(BRANCH_START)
  const b = BASE.indexOf(BRANCH_END)
  assert.ok(a > 0 && b > a)
  assert.equal(BASE.slice(a + BRANCH_START.length, b), '\n')
  // the head is local.alloy's but for its header, the three fan-out lines and one blank line
  const head = BASE.slice(0, a).split('\n')
  const header = head.findIndex(l => !l.startsWith('//'))
  const lh = local.split('\n')
  const localHeader = lh.findIndex(l => !l.startsWith('//'))
  const body = head.slice(header).map(l => l.replace(`, ${BRANCH_ENTRY}`, ''))
  assert.deepEqual(body.slice(0, -2), lh.slice(localHeader).slice(0, body.length - 2))
  assert.equal(head.slice(header).filter(l => l.includes(BRANCH_ENTRY)).length, 3)
  assert.equal(BASE.split(BRANCH_ENTRY).length - 1, 3)
  // nothing rendered in the base: no step of the remote's branch
  assert.doesNotMatch(BASE, /remote_groups|remote_mark|keep_keys\(attributes, \["/)
  assert.ok(!BASE.includes('otelcol.processor.batch.forward.input'))
})

test('two branches stand side by side: a tag on every component, each to the next it is given', () => {
  const one = remoteBranch(contract, ['tools'], { tag: '_g1', next: 'otelcol.processor.batch.g1.input' })
  const steps = parsed(one, 'tools')
  assert.deepEqual(steps.map(s => s.label), ['remote_identity_g1', 'remote_identity_g1', 'remote_resource_g1', 'remote_name_g1', 'remote_groups_g1', 'remote_groups_g1', 'remote_label_g1', 'remote_mark_g1'])
  assert.deepEqual(branchWrong(one, ['tools'], expected(contract, ['tools']), { next: 'otelcol.processor.batch.g1.input' }), [])
  assert.ok(!one.includes(NEXT))
  assert.throws(() => remoteBranch(contract, ['tools'], { tag: '-x' }), /tag is letters/)
})

test('every list rebuilds each resource from its attributes right after the identity filter, with no keys, so a resource\'s entity refs and dropped count go in none', () => {
  const us = textOf(['usage', 'sessions'])
  assert.deepEqual(judge(['usage', 'sessions'], us), [])
  const head = 'otelcol.processor.groupbyattrs "remote_resource" {'
  // the step, once in every rendered list, with all three outputs to the name's step
  let n = 0
  for (const list of LISTS.filter(l => l.length && !refused(contract, l))) {
    const b = remoteBranch(contract, list)
    assert.equal(b.split(head).length - 1, 1, list.join())
    const own = b.slice(b.indexOf(head), b.indexOf('\n}\n', b.indexOf(head)))
    assert.equal(own.split('= [otelcol.processor.transform.remote_name.input]').length - 1, 3, list.join())
    assert.ok(!own.includes('keys'), list.join())
    n++
  }
  assert.equal(n, 638)
  const at = us.indexOf(head)
  const comments = us.lastIndexOf('\n\n', at) + 2
  const step = us.slice(comments, us.indexOf('\n}\n', at) + 3)
  const toName = sig => `    ${sig.padEnd(7)} = [otelcol.processor.transform.remote_name.input]`
  const toRebuild = sig => `    ${sig.padEnd(7)} = [otelcol.processor.groupbyattrs.remote_resource.input]`
  const L = 'usage,sessions: every signal (resource rebuild): '
  const has = (text, line) => { const got = judge(['usage', 'sessions'], text); assert.ok(got.includes(line), `${line}\n${got.join('\n')}`) }
  // planted: the step taken out, the identity filter wired to the name's step
  has(['metrics', 'logs', 'traces'].reduce((t, sig) => t.replace(toRebuild(sig), toName(sig)), us.replace(step, '')), `${L}no resource rebuild (groupbyattrs remote_resource): a resource's entity refs would go`)
  // planted: the step moved after the groups' transform, each step wired to the next
  const groupsT = us.indexOf('otelcol.processor.transform "remote_groups" {')
  const groupsEnd = us.indexOf('\n}\n', groupsT) + 3
  let moved = us.slice(0, groupsEnd) + '\n' + step + us.slice(groupsEnd)
  moved = moved.replace(step, '')
  // a line replaced at its first place after `from`
  const after = (text, from, line, to) => { const i = text.indexOf(line, text.indexOf(from)); assert.ok(i >= 0, line); return text.slice(0, i) + to + text.slice(i + line.length) }
  const toLabel = sig => `    ${sig.padEnd(7)} = [otelcol.processor.transform.remote_label.input]`
  for (const sig of ['metrics', 'logs', 'traces']) {
    moved = after(moved, 'otelcol.processor.filter "remote_identity" {', toRebuild(sig), toName(sig))
    moved = after(moved, 'otelcol.processor.transform "remote_groups" {', toLabel(sig), toRebuild(sig))
    moved = after(moved, head, toName(sig), toLabel(sig))
  }
  has(moved, `${L}the resource rebuild stands after transform remote_groups, not right after the identity filter`)
  // planted: one signal not wired through it, either way round
  const rebuildOwn = (text, from, to) => { const r = text.indexOf(head); const e = text.indexOf('\n}\n', r); return text.slice(0, r) + text.slice(r, e).replace(from, to) + text.slice(e) }
  has(rebuildOwn(us, toName('traces'), '    traces  = [otelcol.processor.filter.remote_groups.input]'), 'usage,sessions: traces (groupbyattrs remote_resource): hands on to otelcol.processor.filter.remote_groups.input, not otelcol.processor.transform.remote_name.input')
  const idf = us.indexOf('otelcol.processor.filter "remote_identity" {')
  const skip = us.slice(0, idf) + us.slice(idf).replace(toRebuild('metrics'), toName('metrics'))
  has(skip, 'usage,sessions: metrics (filter remote_identity): hands on to otelcol.processor.transform.remote_name.input, not otelcol.processor.groupbyattrs.remote_resource.input')
  // planted: a key given, and an empty key list written out
  has(us.replace(`${head}\n`, `${head}\n  keys = ["service.name"]\n`), `${L}the resource rebuild is given keys ("service.name"): it would move them from each record to its resource`)
  has(us.replace(`${head}\n`, `${head}\n  keys = []\n`), `${L}the resource rebuild is given keys (an empty list): it would move them from each record to its resource`)
  // planted: twice
  has(us.replace(step, step + '\n' + step.replace('"remote_resource"', '"remote_resource2"')), `${L}the resource rebuild is there 2 times, not once`)
  // valid: its outputs in another order; and with a tag, beside another branch (the side-by-side test)
  const own = us.slice(at, us.indexOf('\n}\n', at))
  assert.deepEqual(judge(['usage', 'sessions'], us.replace(own, own.replace(`${toName('metrics')}\n${toName('logs')}`, `${toName('logs')}\n${toName('metrics')}`))), [])
  // the contract: entity refs and the resource's dropped count at never, each saying the rebuilt
  // resource leaves it behind; a contract that lets one go, or names no place for it, is refused at
  // render, and no statement clears either
  const why = { entity_refs: /no statement can reach them/, dropped_attributes_count: /the rebuilt resource leaves it behind/ }
  for (const [f] of REBUILT) {
    const field = contract.fields.resource.find(x => x.field === f)
    assert.equal(field.place, 'never', f)
    assert.match(field.meaning, /leaves (them|it) behind/, f)
    for (const bad of [planted(c => { c.fields.resource.find(x => x.field === f).place = 'record' }), planted(c => { c.fields.resource = c.fields.resource.filter(x => x.field !== f) })]) {
      for (const list of [['tools'], ['usage', 'sessions'], GROUPS]) assert.throws(() => remoteBranch(bad, list), new RegExp(`the contract lets the resource field ${f} go: ${why[f].source}`), `${f} ${list.join()}`)
    }
  }
  assert.match(contract.fields.resource.find(f => f.field === 'entity_refs').meaning, /rebuilt from its attributes alone/)
  // valid: a field of the same shape the rebuild keeps (a scope's dropped count) may go
  assert.equal(contract.fields.scope.find(f => f.field === 'dropped_attributes_count').place, 'record')
  assert.ok(!us.includes('entity_refs') && !us.includes('entityRefs') && !/set\(dropped_attributes_count/.test(us))
  // the model holds each back in every list: planted, a model that lets one go
  const exp = expected(contract, ['usage', 'sessions'])
  for (const [f, words] of REBUILT) {
    assert.ok(exp.cleared.resource.includes(f), f)
    const loose = { ...exp, cleared: { ...exp.cleared, resource: exp.cleared.resource.filter(x => x !== f) } }
    assert.ok(branchWrong(branchOf(us), ['usage', 'sessions'], loose).includes(`usage,sessions: every signal (${words}): the model lets it go`), f)
  }
})

test('the counter grid stands once in every list, in remote_identity\'s datapoint block after the identity delete and before any merge, each part as decided', () => {
  const lit = `\`${GRID}\``
  // once in every rendered list
  let n = 0
  for (const list of LISTS.filter(l => l.length && !refused(contract, l))) {
    const b = remoteBranch(contract, list)
    assert.equal(b.split(lit).length - 1, 1, list.join())
    assert.deepEqual(gridWrong(parsed(b, list.join())), [], list.join())
    n++
  }
  assert.equal(n, 638)
  const us = textOf(['usage', 'sessions'])
  const line = `      ${lit},\n`
  assert.ok(us.includes(line))
  const L = 'usage,sessions: metrics (counter grid): '
  const has = (text, words, list = ['usage', 'sessions']) => { const got = judge(list, text); assert.ok(got.includes(`${L}${words}`), `${words}\n${got.join('\n')}`) }
  // planted: missing
  has(us.replace(line, ''), 'no counter grid: a counter that is a double can reach the remote as two values of one total')
  // planted: after the merge (moved into remote_identity's merge block)
  const max = '      `aggregate_on_attributes("max") where type == METRIC_DATA_TYPE_GAUGE`,\n'
  const after = us.replace(line, '').replace(max, max + line)
  has(after, 'the counter grid stands in transform remote_identity (metric metric), not in remote_identity\'s datapoint block')
  has(after, 'a summing merge stands before the counter grid (transform remote_identity, metric metric): it adds the points unrounded')
  // planted: in remote_groups instead, first in its datapoint block
  const g = us.replace(line, '')
  const gAt = g.indexOf('    context    = "datapoint"\n    statements = [\n', g.indexOf('otelcol.processor.transform "remote_groups" {'))
  const open = '    context    = "datapoint"\n    statements = [\n'.length
  const inGroups = g.slice(0, gAt + open) + line + g.slice(gAt + open)
  has(inGroups, 'the counter grid stands in transform remote_groups (metric datapoint), not in remote_identity\'s datapoint block')
  has(inGroups, 'a summing merge stands before the counter grid (transform remote_identity, metric metric): it adds the points unrounded')
  // planted: before the identity delete of its block
  const delAt = us.lastIndexOf('      "delete_matching_keys', us.indexOf(line))
  const del = us.slice(delAt, us.indexOf('\n', delAt) + 1)
  has(us.replace(del + line, line + del), 'the counter grid stands before the identity delete of its block')
  // planted: each guard taken out, the bound raised, the factor changed in one place, the statement twice
  has(us.replace(line, line.replace(' and metric.is_monotonic == true', '')), 'the counter grid has no monotonic guard: a sum that may go down would be moved')
  has(us.replace(line, line.replace(' and value_double > 0.0', '')), 'the counter grid has no above-0 guard: an int point reads 0.0 there and would become a double')
  has(us.replace(line, line.replace('metric.type == METRIC_DATA_TYPE_SUM and ', '')), 'the counter grid has no sum guard: a gauge would be moved')
  has(us.replace(line, line.replace(' and value_double < 1048576.0', '')), 'the counter grid has no bound: a point past the grid\'s exact range would be moved')
  has(us.replace(line, line.replace('value_double < 1048576.0', 'value_double < 100000000.0')), 'the counter grid\'s bound is 100000000.0, not 1048576.0')
  has(us.replace(line, line.replace('value_double * 1073741824.0', 'value_double * 2147483648.0')), 'the counter grid multiplies by 2147483648.0, not 1073741824.0')
  has(us.replace(line, line.replace(') / 1073741824.0)', ') / 1073741824)')), 'the counter grid divides by 1073741824, not 1073741824.0')
  has(us.replace(line, line + line), 'the counter grid is there 2 times, not once')
  has(us.replace(line, line.replace(' and value_double > 0.0', ' and value_double > 0.0 or true')), 'the counter grid has a term more: value_double > 0.0 or true')
  // the same parts in another order are not the statement decided: one text, as the Alloy check ran it
  has(us.replace(line, line.replace('metric.type == METRIC_DATA_TYPE_SUM and metric.is_monotonic == true', 'metric.is_monotonic == true and metric.type == METRIC_DATA_TYPE_SUM')), 'the counter grid is not the statement decided')
  // valid: a list that carries no metric still holds it (every point it could get is dropped later),
  // and a tagged branch beside another
  assert.deepEqual(judge(['tools'], textOf(['tools'])), [])
  assert.deepEqual(gridWrong(parsed(remoteBranch(contract, ['tools'], { tag: '_g3', next: 'otelcol.processor.batch.g3.input' }), 'tools')), [])
})

test('the counter grid\'s arithmetic: gridded addends add up to one double in every order, each moved by 2^-31 at most, a total under 8,388,608 exact', () => {
  // the grid as the literal states it, read back from it
  const [, times, over] = /\* ([0-9.]+) \+ 0\.5\)\) \/ ([0-9.]+)\)/.exec(GRID)
  const F = Number(times)
  assert.equal(F, 2 ** 30)
  assert.equal(Number(over), F)
  const bound = Number(/value_double < ([0-9.]+)/.exec(GRID)[1])
  assert.equal(bound, 2 ** 20)
  // the statement in JavaScript doubles: OTTL's Int cuts toward zero, as Math.trunc does
  const grid = (v, f = F) => (v > 0 && v < bound ? Math.trunc(v * f + 0.5) / f : v)
  // a made-up stream from a fixed seed (mulberry32)
  let seed = 0x2a5f19c3
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = seed
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (a, b) => a + Math.floor(rand() * (b - a + 1))
  const shuffled = a => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [x[i], x[j]] = [x[j], x[i]] } return x }
  const total = a => a.reduce((s, v) => s + v, 0)
  // a total is exact when it is the sum of its gridded addends counted in whole 2^-30s
  const exact = a => { const t = total(a) * F; return Number.isInteger(t) && BigInt(t) === a.reduce((s, v) => s + BigInt(v * F), 0n) }
  const totals = (a, orders) => new Set(orders.map(o => total(o.map(i => a[i]))))
  const wrong = []
  let swung = 0
  let groups = 0
  const one = addends => {
    groups++
    const g = addends.map(v => grid(v))
    for (const [i, v] of addends.entries()) if (Math.abs(g[i] - v) > 2 ** -31) wrong.push(`${v} moved to ${g[i]}`)
    const idx = addends.map((_, i) => i)
    const orders = [idx, ...Array.from({ length: 20 }, () => shuffled(idx))]
    const got = totals(g, orders)
    if (got.size !== 1) wrong.push(`gridded ${g.join(' ')} added up to ${[...got].join(' and ')}`)
    if (totals(addends, orders).size > 1) swung++
    if (!(total(g) < 8388608 && exact(g))) wrong.push(`gridded ${g.join(' ')} is not exact`)
  }
  // 2,000 groups of 3 to 20 addends, 6 to 15 decimals, from thousandths to thousands
  for (let k = 0; k < 2000; k++) one(Array.from({ length: int(3, 20) }, () => Number(((1 + rand() * 9) * 10 ** int(-3, 3)).toFixed(int(6, 15)))))
  // and 200 near the top: 2 to 8 addends below the bound, the total still under 8,388,608
  for (let k = 0; k < 200; k++) one(Array.from({ length: int(2, 8) }, () => Number((100000 + rand() * (bound - 100001)).toFixed(int(6, 15)))))
  assert.deepEqual(wrong.slice(0, 5), [])
  assert.equal(groups, 2200)
  // presence first: without the grid the same orders give some group two totals
  assert.ok(swung > 0, 'no group swung without the grid: the orders prove nothing')
  console.log(`# counter grid: ${swung} of ${groups} groups gave two totals or more without it, none with it`)
  // the judges, planted: a coarser grid moves an addend by more than 2^-31; a total of 8,388,608 or
  // more need not be exact; a point at the bound or above, and an int's 0.0, go as they came
  assert.ok([0.1, 0.3, 1.7, 1234.567891].some(v => Math.abs(grid(v, 2 ** 29) - v) > 2 ** -31))
  const over8 = [...Array(8).fill(1048575), 8, 2 ** -30].map(v => grid(v))
  assert.equal(grid(2 ** -30), 2 ** -30)
  assert.equal(exact(over8), false)
  for (const v of [bound, 2000000.123, 0]) assert.equal(grid(v), v)
})

// --- the holds that read no place, attacked through the contract: the model and the renderer both
// follow a misplaced key, so only these holds can name it ---

// The first lines wrong over every list, for a contract with one change made to it (stops at `stop`).
function everyWrong(c, stop = 3) {
  const out = []
  for (const list of LISTS) {
    out.push(...listWrong(list, { c }))
    if (out.length >= stop) break
  }
  return out
}
const planted = fn => { const x = structuredClone(contract); fn(x); return x }
const attrOf = (c, name, key) => [...(c.services[c.records.find(r => r.name === name).service].shared[c.records.find(r => r.name === name).signal] ?? []), ...c.records.find(r => r.name === name).attributes].find(a => a.key === key)
const sharedOf = (c, svc, signal, key) => c.services[svc].shared[signal].find(a => a.key === key)

test('the literal lists of the holds hold every key of their kind the contract has', () => {
  // every key the contract places with names, or whose whole value goes with names, is a name key or masked
  const all = []
  for (const [svc, s] of Object.entries(contract.services)) {
    for (const a of s.resource) all.push([svc, a])
    for (const l of Object.values(s.shared)) for (const a of l) all.push([svc, a])
  }
  for (const r of contract.records) {
    for (const a of r.attributes) all.push([r.service, a])
    for (const e of r.events ?? []) for (const a of e.attributes) all.push([r.service, a])
  }
  const kinds = c => ({
    names: all.filter(([, a]) => typeof a.place === 'string' && a.place.split('+').includes('names') && !a.mask).map(([svc, a]) => `${svc} ${a.key}`),
    never: all.filter(([, a]) => a.class === 'id' && a.place === 'never').map(([, a]) => a.key),
    sessions: all.filter(([, a]) => ['id', 'time'].includes(a.class) && typeof a.place === 'string' && a.place.split('+').includes('sessions')).map(([, a]) => a.key),
    prompts: all.filter(([, a]) => a.class === 'id' && typeof a.place === 'string' && a.place.split('+').includes('prompts')).map(([, a]) => a.key),
    c,
  })
  const wrong = k => [
    ...k.names.filter(n => { const [svc, key] = n.split(' '); return !NAME_KEYS.includes(key) && !(NAME_KEYS_OF[svc] ?? []).includes(key) }).map(n => `${n} is at names, in no hold`),
    ...k.never.filter(key => !API_IDS.includes(key) && !MESSAGE_IDS.includes(key)).map(key => `${key} is an id at never, in no hold`),
    ...k.sessions.filter(key => !SESSION_KEYS.includes(key)).map(key => `${key} is a session's, in no hold`),
    ...k.prompts.filter(key => !PROMPT_KEYS.includes(key)).map(key => `${key} is a prompt's id, in no hold`),
  ]
  assert.deepEqual(wrong(kinds()), [])
  // each literal key is in the contract
  const keys = new Set(all.map(([, a]) => a.key))
  for (const k of [...NAME_KEYS, ...Object.values(NAME_KEYS_OF).flat(), ...API_IDS, ...MESSAGE_IDS, ...SESSION_KEYS, ...PROMPT_KEYS]) assert.ok(keys.has(k), k)
  // planted: a new key at names, an id at never, a session's time, a prompt's id the lists do not name
  all.push(['claude-code', { key: 'hook_owner', class: 'name', place: 'names' }])
  all.push(['claude-code', { key: 'trace_seed', class: 'id', place: 'never' }])
  all.push(['skyggn', { key: 'session.ended_at', class: 'time', place: 'sessions' }])
  all.push(['claude-code', { key: 'turn.id', class: 'id', place: 'prompts+agents' }])
  assert.deepEqual(wrong(kinds()), ['claude-code hook_owner is at names, in no hold', 'trace_seed is an id at never, in no hold', 'session.ended_at is a session\'s, in no hold', 'turn.id is a prompt\'s id, in no hold'])
})

test('a real name, a session\'s keys, a prompt\'s id and the ids no list sends are held by their own names, whatever the contract places them at', { timeout: 120_000 }, () => {
  const fails = (c, words) => {
    const got = everyWrong(c)
    assert.ok(got.some(l => l.includes(words)), `${words}\n${got.join('\n')}`)
  }
  // planted: an MCP server's name on a request, a skill's on its event, at record
  fails(planted(c => { attrOf(c, 'api_request', 'mcp_server_name').place = 'record' }), 'api_request: key mcp_server_name is a real name, without names')
  fails(planted(c => { attrOf(c, 'skill_activated', 'skill_name').place = 'record' }), 'skill_activated: key skill_name is a real name, without names')
  // the same fault spelled another way: Claude Code's agent type at requests, a language at productivity
  fails(planted(c => { attrOf(c, 'api_request', 'agent.name').place = 'requests' }), 'api_request: key agent.name is a real name, without names')
  fails(planted(c => { attrOf(c, 'claude_code.code_edit_tool.decision', 'language').place = 'productivity' }), 'key language is a real name, without names')
  // planted: the session's id at record on Claude Code's spans, on its metrics; a prompt's id at record
  fails(planted(c => { sharedOf(c, 'claude-code', 'traces', 'session.id').place = 'record' }), 'key session.id is a session\'s, without sessions')
  // on Claude Code's metrics it shows only beside a counter that goes without sessions: no list without
  // sessions carries one (the counter's hold below), so the same text is rendered with it or without
  fails(planted(c => { sharedOf(c, 'claude-code', 'metrics', 'session.id').place = 'record'; delete c.records.find(r => r.name === 'claude_code.commit.count').needs }), 'claude_code.commit.count: key session.id is a session\'s, without sessions')
  assert.deepEqual(LISTS.filter(l => !refused(contract, l) && l.length && !l.includes('sessions')).filter(l => remoteBranch(planted(c => { sharedOf(c, 'claude-code', 'metrics', 'session.id').place = 'record' }), l) !== remoteBranch(contract, l)), [])
  fails(planted(c => { sharedOf(c, 'claude-code', 'logs', 'prompt.id').place = 'record' }), 'key prompt.id is a prompt\'s id, without prompts')
  // the same fault spelled another way: a session's start at agents, the conversation id at agents alone
  fails(planted(c => { sharedOf(c, 'skyggn', 'logs', 'session.started_at').place = 'agents' }), 'key session.started_at is a session\'s, without sessions')
  fails(planted(c => { sharedOf(c, 'claude-code', 'traces', 'gen_ai.conversation.id').place = 'agents' }), 'key gen_ai.conversation.id is a session\'s, without sessions')
  // planted: the ids no list sends, at record
  fails(planted(c => { attrOf(c, 'user_prompt', 'message.uuid').place = 'record' }), 'user_prompt: key message.uuid finds a prompt\'s or a reply\'s text on this machine')
  fails(planted(c => { attrOf(c, 'api_request', 'client_request_id').place = 'requests' }), 'api_request: key client_request_id is an id Anthropic\'s API issued')
  fails(planted(c => { attrOf(c, 'api_request', 'request_id').place = 'record' }), 'api_request: key request_id is an id Anthropic\'s API issued')
  // planted: the commit counter's need taken out
  fails(planted(c => { delete c.records.find(r => r.name === 'claude_code.commit.count').needs }), 'metrics claude-code claude_code.commit.count: a counter of Claude Code\'s without sessions')
  // valid forms of the same shape: each key at a place that holds the group it needs
  for (const c of [
    planted(c => { attrOf(c, 'api_request', 'mcp_server_name').place = 'requests+names' }),
    planted(c => { attrOf(c, 'skill_activated', 'skill_name').place = 'detail+names' }),
    planted(c => { sharedOf(c, 'claude-code', 'traces', 'session.id').place = 'sessions+prompts' }),
    planted(c => { sharedOf(c, 'claude-code', 'logs', 'prompt.id').place = 'prompts+agents' }),
    planted(c => { c.records.find(r => r.name === 'claude_code.commit.count').needs = ['sessions', 'detail'] }),
  ]) assert.deepEqual(everyWrong(c), [])
})

test('a model\'s cloud resource name goes as what follows its last slash, in every list that carries its record, masked before its keep', { timeout: 120_000 }, () => {
  // every model key of the contract is masked, and the two statements stand in the every-group list
  const models = contract.records.flatMap(r => [...(contract.services[r.service].shared[r.signal] ?? []), ...r.attributes].filter(a => a.mask === 'model-arn').map(a => `${r.name} ${a.key}`))
  assert.deepEqual(models, [
    'claude_code.cost.usage model', 'claude_code.token.usage model', 'claude_code.lines_of_code.count model', 'api_request model', 'api_error model', 'assistant_response model',
    'subagent_completed model', 'subagent_completed final_model', 'agent model', 'claude_code.llm_request model', 'claude_code.llm_request gen_ai.request.model',
  ])
  const all = textOf(GROUPS)
  for (const k of ['model', 'final_model', 'gen_ai.request.model']) {
    assert.ok(all.includes(`\`replace_pattern(attributes["${k}"], "^arn:.*/", "") where attributes["${k}"] != nil and IsMatch(attributes["${k}"], "^arn:")\``), k)
    assert.ok(all.includes(`\`set(attributes["${k}"], "other") where attributes["${k}"] != nil and IsMatch(attributes["${k}"], "^arn:")\``), k)
  }
  // with names on too: the mask has no whole value
  assert.deepEqual(expected(contract, ['requests', 'names']).records.logs['claude-code api_request'].arns, ['model'])
  // what the two statements do to a value, read as Alloy's OTTL reads them (Go's regular expressions
  // agree with JavaScript's on these two)
  const sent = v => { let x = v; if (/^arn:/.test(x)) x = x.replace(/^arn:.*\//, ''); if (/^arn:/.test(x)) x = 'other'; return x }
  assert.equal(sent('arn:aws:bedrock:us-east-1:000000000000:application-inference-profile/abc123'), 'abc123')
  assert.equal(sent('arn:aws:bedrock:us-east-1:000000000000:inference-profile/us.anthropic.claude-zeta-v1:0'), 'us.anthropic.claude-zeta-v1:0')
  assert.equal(sent('arn:aws:bedrock:us-east-1:000000000000:no-slash'), 'other')
  assert.equal(sent('claude-zeta'), 'claude-zeta')
  for (const v of ['arn:aws:bedrock:us-east-1:000000000000:application-inference-profile/abc123', 'arn:x:000000000000/arn:y:000000000000']) assert.ok(!sent(v).includes('000000000000'), v)
  // planted in the text: the two statements taken out of the logs' block, a mask after the keep
  const r = textOf(['requests'])
  const tail = '      `replace_pattern(attributes["model"], "^arn:.*/", "") where attributes["model"] != nil and IsMatch(attributes["model"], "^arn:")`,\n'
  const other = '      `set(attributes["model"], "other") where attributes["model"] != nil and IsMatch(attributes["model"], "^arn:")`,\n'
  const cut = swap(swap(r, tail, ''), other, '')
  const said = judge(['requests'], cut)
  assert.ok(said.includes('requests: logs (model masks): slash mask of model: not masked, the list masks it'), said.join('\n'))
  assert.ok(said.includes('requests: logs claude-code api_request: key model is a model\'s name the contract masks, kept with no mask of its resource name'), said.join('\n'))
  const keep = keepLine(r, 'api_request', 'attributes["event.name"]')
  const late = swap(swap(r, tail, ''), keep, `${keep}\n${tail.slice(0, -1)}`)
  assert.ok(judge(['requests'], late).some(l => l.includes('a mask after a keep')), judge(['requests'], late).join('\n'))
  // the same fault spelled another way: the pattern without its anchor, the pattern stopping at the first slash
  assert.match(judge(['requests'], swap(r, tail, tail.replace('"^arn:.*/"', '"arn:.*/"'))).join(), /unknown statement/)
  assert.match(judge(['requests'], swap(r, tail, tail.replace('"^arn:.*/"', '"^arn:.*?/"'))).join(), /unknown statement/)
  // planted in the contract: the mask taken off a request's model (the renderer and the model follow it)
  const bare = planted(c => { delete attrOf(c, 'api_request', 'model').mask })
  const got = everyWrong(bare)
  assert.ok(got.some(l => l.endsWith('api_request: key model names a model, and its entry has no model-arn mask')), got.join('\n'))
  // the same fault spelled another way: the mask taken off a span's model, given the tools' mask
  const span = everyWrong(planted(c => { delete attrOf(c, 'claude_code.llm_request', 'gen_ai.request.model').mask }))
  assert.ok(span.some(l => l.endsWith('claude_code.llm_request: key gen_ai.request.model names a model, and its entry has no model-arn mask')), span.join('\n'))
  assert.throws(() => remoteBranch(planted(c => { attrOf(c, 'api_request', 'model').mask = 'model' }), ['requests']), /masked as "model": no such mask/)
  // valid: a model key more, masked; a key whose meaning names a model but is no name (the GPU's), unmasked
  const more = planted(c => { c.records.find(x => x.name === 'claude_code.llm_request').attributes.push({ key: 'gen_ai.response.model', type: 'string', class: 'name', place: 'record', meaning: 'the model that answered', reason: 'made up', mask: 'model-arn' }) })
  assert.deepEqual(everyWrong(more), [])
  assert.ok(remoteBranch(more, ['requests', 'prompts']).includes('replace_pattern(attributes["gen_ai.response.model"]'))
  const gpu = contract.records.find(x => x.name === 'hw.power').attributes.find(a => a.key === 'hw.model')
  assert.ok(gpu.class === 'machine' && /\bmodel\b/.test(gpu.meaning) && gpu.mask === undefined)
  assert.deepEqual(listWrong(['machine']), [])
})

// --- the stores off: what Alloy runs alone ---

// Where the stores' three exporters begin in the --to text, and the identity filter's fan-out to each
// beside the remote's branch, then as Alloy alone has it: written out here, not read from aloneText.
const STORES_FROM = '// Prometheus\'s own OTLP receiver; the exporter appends /v1/metrics'
const STORE_HEADS = ['otelcol.exporter.otlphttp "prometheus" {', 'otelcol.exporter.otlphttp "loki" {', 'otelcol.exporter.otlp "tempo" {']
const FANNED = [
  ['    metrics = [otelcol.exporter.otlphttp.prometheus.input, otelcol.processor.transform.remote_identity.input]', '    metrics = [otelcol.processor.transform.remote_identity.input]'],
  ['    logs    = [otelcol.exporter.otlphttp.loki.input, otelcol.processor.transform.remote_identity.input]', '    logs    = [otelcol.processor.transform.remote_identity.input]'],
  ['    traces  = [otelcol.exporter.otlp.tempo.input, otelcol.processor.transform.remote_identity.input]', '    traces  = [otelcol.processor.transform.remote_identity.input]'],
]
// The comment lines the template says of the stores, by their line, as the file Alloy runs alone
// says them: the template keeps its own, so the --to text and its sum stay as they are.
const REWORDED = {
  1: '// skyggn\'s OTLP door under Alloy alone, the stores off (start --stores off): the plain collector\'s cleaning step',
  2: '// (grafana/conf/otelcol.yaml) and what goes to a remote OTLP/HTTP endpoint (such as Grafana Cloud\'s OTLP',
  6: '//   its 200 once the batch has the data, and what the remote\'s queue refuses is counted in',
  28: '// The machine\'s own figures, every 30 s, unless SKYGGN_GRAFANA_MACHINE says off, as it does with the stores off',
  29: '// unless the group machine is shared and start --machine is on: memory in all and available, swap in all and free, the load averages and the time the',
  105: '// The door\'s cleaning step, before the remote\'s branch sees a record: identity, every attribute whose key starts',
  110: '// after this step passes no span with a link while identity is held back. An exemplar\'s are not cleaned',
  111: '// either: a point with an exemplar does not go to the remote. Claude Code sends neither.',
  128: '  // Counters that only an identity key kept apart are one counter once it is gone, and the remote\'s store keeps',
  176: '// Passes no span with a link while identity is held back (its attributes cannot be cleaned).',
}
// What names a store outside a comment: its exporter, a reference to one, or a variable of its address.
const STORE_NAMED = /^\s*otelcol\.exporter\.\S+ "(prometheus|loki|tempo)"|otelcol\.exporter\.otlphttp\.(prometheus|loki)\.|otelcol\.exporter\.otlp\.tempo\.|SKYGGN_GRAFANA_(PROMETHEUS|LOKI|TEMPO)_/
const codeOf = text => text.split('\n').filter(l => !l.trim().startsWith('//'))

// What is wrong with Alloy's text alone for one list that renders: from the --to text, the lines from
// the stores' first comment up to the remote's branch go, the three fan-out lines name the branch
// alone, the reworded comment lines say what is true alone, and every other byte is the --to text's.
// No store is named outside a comment, and every component referred to is defined in the text.
function aloneWrong(list, { alone = aloneText } = {}) {
  const L = list.join(',')
  const full = forwardText(BASE, contract, list)
  let text
  try { text = alone(full) } catch (err) { return [`${L}: ${err.message}`] }
  const f = full.split('\n')
  const from = f.indexOf(STORES_FROM)
  const to = f.indexOf(BRANCH_START)
  if (from < 0 || to < from) return [`${L}: the --to text has no stores before its branch`]
  const out = []
  // what goes is the three stores' blocks and their comments, nothing else
  const cut = f.slice(from, to).filter(l => /^\S/.test(l) && !l.startsWith('//') && l !== '}')
  if (cut.join('\n') !== STORE_HEADS.join('\n')) out.push(`${L}: the part cut holds ${cut.join(' | ')}`)
  const want = [...f.slice(0, from), ...f.slice(to)].map(l => FANNED.find(([was]) => was === l)?.[1] ?? l)
  for (const [n, line] of Object.entries(REWORDED)) {
    if (!want[n - 1].trim().startsWith('//') || n - 1 >= from) out.push(`${L}: line ${n} is no comment before the stores`)
    want[n - 1] = line
  }
  const got = text.split('\n')
  const at = want.findIndex((l, i) => l !== got[i])
  if (at >= 0 || got.length !== want.length) out.push(`${L}: line ${at < 0 ? want.length + 1 : at + 1} is ${JSON.stringify(got[at < 0 ? want.length : at])}, not ${JSON.stringify(want[at])}`)
  const code = codeOf(text)
  for (const l of code) if (STORE_NAMED.test(l)) out.push(`${L}: a store is named: ${l.trim()}`)
  // every component referred to by its export is defined: `kind.name "label" {` at a line's start
  const defined = new Set(code.map(l => /^([a-z_]+(?:\.[a-z_]+)+) "([a-z_]+)" \{$/.exec(l)).filter(Boolean).map(m => `${m[1]}.${m[2]}`))
  for (const l of code) {
    for (const [, ref] of l.matchAll(/\b([a-z_]+(?:\.[a-z_]+){2,})\.(input|receiver|targets|output|handler|content)\b/g)) {
      if (!defined.has(ref)) out.push(`${L}: ${ref} is referred to and not defined`)
    }
  }
  return out
}

test('every one of the 1,024 lists alone: what --to renders but for the stores cut out, the fan-out to the branch alone and the reworded comment lines; no store named, every component referred to defined', { timeout: 120_000 }, () => {
  const wrong = []
  let rendered = 0
  for (const list of LISTS) {
    if (refused(contract, list) || !list.length) continue
    rendered++
    wrong.push(...aloneWrong(list))
  }
  assert.deepEqual(wrong.slice(0, 20), [])
  assert.equal(rendered, 638)
  // the template's own lines are the four the alone text rewords, and the stores' fan-out
  const base = BASE.split('\n')
  for (const n of Object.keys(REWORDED)) assert.notEqual(base[n - 1], REWORDED[n], n)
  for (const [was] of FANNED) assert.equal(base.filter(l => l === was).length, 1, was)
  // the reader of references finds them: a block the text needs, cut out, is named
  const tools = forwardText(BASE, contract, ['tools'])
  assert.ok(aloneWrong(['tools'], { alone: t => aloneText(t).replace('otelcol.processor.batch "forward" {', 'otelcol.processor.batch "elsewhere" {') }).includes('tools: otelcol.processor.batch.forward is referred to and not defined'))
  // and so are a store left in, and a fan-out line and a comment line each left as the template has it
  assert.ok(aloneWrong(['tools'], { alone: () => tools }).some(l => l.startsWith('tools: a store is named:')))
  assert.ok(aloneWrong(['tools'], { alone: t => aloneText(t).replace(FANNED[1][1], FANNED[1][0]) }).includes('tools: otelcol.exporter.otlphttp.loki is referred to and not defined'))
  assert.match(aloneWrong(['tools'], { alone: t => aloneText(t).replace(REWORDED[6], base[5]) }).join(), /^tools: line 6 is /)
})

test('alone, the text for usage,sessions is the one Alloy 1.22.0 loads and delivers from, its reworded comment lines aside', () => {
  // seen to load, ready in under a second, and deliver to a stand-in remote with nothing of the
  // stores: a change of this sum is a change to that text
  const full = forwardText(BASE, contract, ['usage', 'sessions']).split('\n')
  const alone = aloneText(full.join('\n')).split('\n').map((l, i) => (REWORDED[i + 1] ? full[i] : l)).join('\n')
  assert.equal(createHash('sha256').update(alone).digest('hex').slice(0, 16), 'ec3bec99acb5d7d7')
})

test('aloneText refuses in one line a text it cannot cut as it expects: no branch, an empty one, a store missing or out of place, something else beside them, a fan-out line or a comment moved, a store still named', () => {
  const t = forwardText(BASE, contract, ['usage', 'sessions'])
  const moved = 'the forward template has moved: '
  for (const [text, line] of [
    [t.replace(BRANCH_START, '// the branch'), 'the forward template has no remote\'s branch to render'],
    [BASE, 'an empty list sends nothing: with the stores off there is nothing to run'],
    [t.replace(STORE_HEADS[2], 'otelcol.exporter.otlp "tempo2" {'), `${moved}the stores' three exporters are not where aloneText cuts them`],
    [t.replace(`\n${STORE_HEADS[0]}\n`, '\notelcol.exporter.otlphttp "prom" {\n').replace(`\n${STORE_HEADS[1]}\n`, `\n${STORE_HEADS[0]}\n`).replace('otelcol.exporter.otlphttp "prom" {', STORE_HEADS[1]), `${moved}the stores' three exporters are not where aloneText cuts them`],
    [t.replace(`\n${STORE_HEADS[2]}\n`, `\notelcol.processor.batch "between" {\n}\n\n${STORE_HEADS[2]}\n`), `${moved}something other than the stores stands between them and the remote's branch`],
    [t.replace(`${FANNED[2][0]}\n`, `${FANNED[2][0]}  \n`), `${moved}the identity filter's traces fan-out is not where aloneText narrows it`],
    [t.replace('(grafana/conf/otelcol.yaml), the stores, and a copy', '(grafana/conf/otelcol.yaml), the stores and a copy'), `${moved}its comment "(grafana/conf/otelcol.yaml), the stor…" is not where aloneText rewords it`],
    [t.replace(BRANCH_END, `${BRANCH_END}\nlocal.file "stray" {\n  filename = sys.env("SKYGGN_GRAFANA_LOKI_HOST")\n}`), `${moved}a store is still named once the stores are cut out`],
  ]) assert.throws(() => aloneText(text), { message: line }, line)
})
