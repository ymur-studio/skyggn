// The contract (grafana/contract/records.v1.json): what the stack takes in, record by record, the
// group each record belongs to and the place of each attribute and field; the remote's branch for a
// list of groups, read from it; and the lines that tell a person what a list sends.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  BRANCH_END, BRANCH_START, FORWARD_BASE, IDENTITY_KEYS, carried, familyMatcher, familyOf, forwardText, labelOf, readContract,
  remoteBranch, serviceOf, shareList,
} from '../lib/grafana.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = rel => readFileSync(join(ROOT, rel), 'utf8')
const contract = readContract(ROOT)
const CLASSES = ['number', 'state', 'time', 'id', 'name', 'words', 'machine', 'identity', 'label']
// every attribute of a record: its service's shared ones for its signal, then its own
const attrsOf = (r, c = contract) => [...(c.services[r.service].shared[r.signal] ?? []), ...r.attributes]
const recordOf = (signal, service, name) => contract.records.find(r => r.signal === signal && r.service === service && r.name === name)
// a copy of the contract with one change made to it
const changed = (fn, c = contract) => { const x = structuredClone(c); fn(x); return x }
const named = (c, name) => c.records.find(r => r.name === name)
// every entry that is an attribute, with where it stands
function entries(c) {
  const out = []
  for (const [svc, s] of Object.entries(c.services)) {
    for (const a of s.resource) out.push([`resource of ${svc}`, a])
    for (const [signal, list] of Object.entries(s.shared)) for (const a of list) out.push([`${signal} of ${svc}`, a])
  }
  for (const r of c.records) {
    for (const a of r.attributes) out.push([`${r.signal} ${r.service} ${r.name}`, a])
    for (const e of r.events ?? []) for (const a of e.attributes) out.push([`span event ${e.name}`, a])
  }
  return out
}
// a few lists a test reads the branch of: two groups, one, the machine's, and every group
const EVERY = contract.groups.map(g => g.name)
const LISTS = [['usage', 'sessions'], ['tools'], ['machine'], EVERY]

// The groups, in the table's order, with the line each one is said with: one line each, printed at
// the question in a terminal and on the page, so none is longer than LINE_MAX.
const LINE_MAX = 210
const GROUPS = [
  ['usage', "running totals of tokens and cost by model, effort and what asked for them, so how much went to agents"],
  ['sessions', "each session's id, start and skyggn's version, and a point a minute while it is at work: spend per session, the session picker, and the join back to this machine's transcripts"],
  ['requests', "each model request: its cost (the dashboards' cost), tokens, model, effort, time, errors and retries, and what asked for it: the main thread, a subagent or a built-in agent's type"],
  ['agents', "skyggn's agents, workflows and tasks, Claude Code's subagents as they end, and which agent each request, tool call and event came from"],
  ['tools', "each tool call: which tool (others shown as mcp or other), success, time"],
  ['prompts', "when you typed and how much, each reply's length, model and what asked for it, each permission answer and mode, the results of the tools that ask you, and the trace of each prompt; never the text"],
  ['productivity', "active time, lines of code and the model that wrote them, edits accepted or rejected by tool, and sessions started"],
  ['detail', "Claude Code's own events (hooks, plugins, MCP servers, skills, settings, compaction, cleanup, the survey) and commits; on other records error and shell command kinds, sizes, speeds, event order, exact cost"],
  ['machine', "the machine: memory, CPU, GPU, OS, terminal, plan, how Claude Code was started and reaches the API, and where plugins and managed settings come from"],
  ['names', "adds the real names to what other groups send: each tool's own name, MCP servers and tools, skills, plugins and their marketplaces, agent types, languages"],
]
// The record fields that are no attribute, by where they stand.
const FIELDS = {
  resource: ['dropped_attributes_count', 'schema_url', 'entity_refs'],
  scope: ['name', 'version', 'attributes', 'schema_url', 'dropped_attributes_count'],
  logs: ['timestamp', 'observed_timestamp', 'severity_number', 'severity_text', 'flags', 'dropped_attributes_count', 'body', 'trace_id', 'span_id', 'event_name'],
  traces: ['start_time', 'end_time', 'kind', 'status_code', 'flags', 'dropped_attributes_count', 'dropped_events_count', 'dropped_links_count', 'trace_id', 'span_id', 'parent_span_id', 'trace_state', 'links'],
  metrics: ['time', 'start_time', 'unit', 'value', 'flags', 'description', 'exemplars', 'metadata'],
}
const MARK = 'skyggn.share'
const LABEL_KEY = 'service.instance.id'
const LABEL_ENV = 'SKYGGN_GRAFANA_FORWARD_LABEL'

// Every key the real engine and the mod sent, read off the wire by scripts/probes/wire-capture.mjs
// on 2.1.318 and 2.1.330, with a fake key and with a made-up signed-in account, with and without
// OTEL_METRICS_INCLUDE_ACCOUNT_UUID=false (six captures): by signal, service and record.
const WIRE = {
  "logs claude-code (resource)": "host.arch os.type os.version service.name service.version wsl.version",
  "logs claude-code api_error": "agent.name agent_id anthropic.custom_base_url anthropic.provider app.entrypoint attempt duration_ms effort error event.name event.sequence event.timestamp model organization.id prompt.id query_source session.id speed status_code terminal.type user.account_id user.account_uuid user.email user.id",
  "logs claude-code api_request": "agent.name agent_id anthropic.custom_base_url anthropic.provider app.entrypoint cache_creation_1h_tokens cache_creation_5m_tokens cache_creation_tokens cache_read_tokens cost_usd cost_usd_micros duration_ms effort event.name event.sequence event.timestamp input_tokens model organization.id output_tokens prompt.id query_source session.id speed terminal.type ttft_ms user.account_id user.account_uuid user.email user.id workflow.name workflow.run_id",
  "logs claude-code assistant_response": "agent_id anthropic.custom_base_url anthropic.provider app.entrypoint event.name event.sequence event.timestamp message.uuid model organization.id prompt.id query_source response response_length session.id terminal.type user.account_id user.account_uuid user.email user.id workflow.name workflow.run_id",
  "logs claude-code hook_execution_complete": "additional_context_chars agent_id anthropic.custom_base_url anthropic.provider app.entrypoint event.name event.sequence event.timestamp hook_event hook_name hook_source initial_user_message_chars managed_only num_blocking num_cancelled num_hooks num_non_blocking_error num_outputs_persisted num_success organization.id prompt.id safe_mode session.id stdout_chars system_message_chars terminal.type total_duration_ms user.account_id user.account_uuid user.email user.id workflow.name workflow.run_id",
  "logs claude-code hook_execution_start": "agent_id anthropic.custom_base_url anthropic.provider app.entrypoint event.name event.sequence event.timestamp hook_event hook_name hook_source managed_only num_hooks organization.id prompt.id safe_mode session.id terminal.type user.account_id user.account_uuid user.email user.id workflow.name workflow.run_id",
  "logs claude-code hook_registered": "anthropic.custom_base_url anthropic.provider app.entrypoint event.name event.sequence event.timestamp hook_event hook_source hook_type organization.id safe_mode session.id terminal.type user.account_id user.account_uuid user.email user.id",
  "logs claude-code managed_settings_resolved": "anthropic.custom_base_url anthropic.provider app.entrypoint event.name event.sequence event.timestamp managed_settings.helper.applied managed_settings.helper.state managed_settings.source_behavior managed_settings.sources managed_settings.trigger organization.id session.id terminal.type user.account_id user.account_uuid user.email user.id",
  "logs claude-code plugin_loaded": "agent_path_count anthropic.custom_base_url anthropic.provider app.entrypoint command_path_count enabled_via event.name event.sequence event.timestamp has_hooks has_mcp host_owned_mcp marketplace.name organization.id plugin.name plugin.scope plugin_id_hash safe_mode session.id skill_path_count terminal.type user.account_id user.account_uuid user.email user.id",
  "logs claude-code subagent_completed": "agent.source agent_id agent_type anthropic.custom_base_url anthropic.provider app.entrypoint duration_ms event.name event.sequence event.timestamp final_model is_async is_built_in model model_swapped organization.id prompt.id session.id terminal.type total_tokens total_tool_uses user.account_id user.account_uuid user.email user.id",
  "logs claude-code tool_decision": "agent_id anthropic.custom_base_url anthropic.provider app.entrypoint decision event.name event.sequence event.timestamp organization.id permission_mode prompt.id session.id source terminal.type tool_name tool_source tool_use_id user.account_id user.account_uuid user.email user.id workflow.name workflow.run_id",
  "logs claude-code tool_result": "agent_id anthropic.custom_base_url anthropic.provider app.entrypoint decision_source decision_type duration_ms error_type event.name event.sequence event.timestamp organization.id prompt.id session.id success terminal.type tool_input_size_bytes tool_name tool_result_size_bytes tool_use_id user.account_id user.account_uuid user.email user.id workflow.name workflow.run_id",
  "logs claude-code user_prompt": "anthropic.custom_base_url anthropic.provider app.entrypoint command_name command_source event.name event.sequence event.timestamp message.uuid organization.id prompt prompt.id prompt_length prompt_text session.id terminal.type user.account_id user.account_uuid user.email user.id",
  "logs skyggn (resource)": "service.name service.version",
  "logs skyggn agent": "agent.name agent_id agent_type background cache_creation_tokens cache_read_tokens duration_ms ended_at event.name found input_tokens model output_tokens project session.id session.pick session.started_at started_at state steps tokens tool_calls why workflow.name workflow.run_id",
  "logs skyggn session": "event.name project session.id session.pick session.started_at skyggn.version started_at surface",
  "logs skyggn task": "duration_ms ended_at event.name project session.id session.pick session.started_at started_at state task.name task_id task_kind",
  "logs skyggn workflow": "agents agents_ended agents_failed duration_ms ended_at event.name project session.id session.pick session.started_at started_at state tokens workflow.name workflow.run_id",
  "metrics claude-code (resource)": "host.arch os.type os.version service.name service.version wsl.version",
  "metrics claude-code claude_code.active_time.total": "anthropic.custom_base_url anthropic.provider app.entrypoint organization.id session.id terminal.type type user.account_id user.account_uuid user.email user.id",
  "metrics claude-code claude_code.cost.usage": "agent.name anthropic.custom_base_url anthropic.provider app.entrypoint effort model organization.id query_source session.id terminal.type user.account_id user.account_uuid user.email user.id",
  "metrics claude-code claude_code.session.count": "anthropic.custom_base_url anthropic.provider app.entrypoint organization.id session.id start_type terminal.type user.account_id user.account_uuid user.email user.id",
  "metrics claude-code claude_code.token.usage": "agent.name anthropic.custom_base_url anthropic.provider app.entrypoint effort model organization.id query_source session.id terminal.type type user.account_id user.account_uuid user.email user.id",
  "metrics skyggn (resource)": "service.name service.version",
  "metrics skyggn skyggn.session.info": "project session.id session.pick session.started_at",
  "traces claude-code (resource)": "host.arch os.type os.version service.name service.version wsl.version",
  "traces claude-code claude_code.interaction": "anthropic.custom_base_url anthropic.provider app.entrypoint gen_ai.conversation.id gen_ai.operation.name gen_ai.provider.name interaction.duration_ms interaction.sequence organization.id parent.source queued_sends session.id span.type terminal.type user.account_id user.account_uuid user.email user.id user_prompt user_prompt_length",
  "traces claude-code claude_code.llm_request": "agent_id anthropic.custom_base_url anthropic.provider app.entrypoint attempt cache_creation_tokens cache_read_tokens duration_ms effort error error_class first_content_ms gen_ai.conversation.id gen_ai.provider.name gen_ai.request.model gen_ai.response.finish_reasons gen_ai.system input_tokens llm_request.context model organization.id output_tokens query_source_safe session.id span.type speed status_code stop_reason success terminal.type ttft_ms user.account_id user.account_uuid user.email user.id workflow.name workflow.run_id",
  "traces claude-code claude_code.tool": "agent_id anthropic.custom_base_url anthropic.provider app.entrypoint bash_argv0 bash_command_class duration_ms gen_ai.conversation.id gen_ai.operation.name gen_ai.provider.name gen_ai.tool.call.id gen_ai.tool.name organization.id session.id span.type terminal.type tool_name tool_name_safe tool_use_id user.account_id user.account_uuid user.email user.id workflow.name workflow.run_id",
  "traces claude-code claude_code.tool.blocked_on_user": "anthropic.custom_base_url anthropic.provider app.entrypoint decision duration_ms gen_ai.conversation.id gen_ai.provider.name organization.id session.id source span.type terminal.type user.account_id user.account_uuid user.email user.id",
  "traces claude-code claude_code.tool.execution": "anthropic.custom_base_url anthropic.provider app.entrypoint duration_ms error error.type error_class gen_ai.conversation.id gen_ai.provider.name gen_ai.tool.call.id organization.id session.id span.type success terminal.type tool_use_id user.account_id user.account_uuid user.email user.id",
  "traces claude-code event claude_code.llm_request": "attempt",
}

test('every key the real engine and the mod were seen to send is in the contract, on its record', () => {
  const missing = []
  for (const [id, keys] of Object.entries(WIRE)) {
    const [signal, service, ...rest] = id.split(' ')
    const svc = contract.services[service]
    assert.ok(svc, id)
    for (const key of keys.split(' ')) {
      if (rest[0] === '(resource)') { if (!svc.resource.some(a => a.key === key)) missing.push(`${id} ${key}`); continue }
      // a span event's keys, under the span it was on
      if (rest[0] === 'event') {
        const events = recordOf('traces', service, rest[1])?.events ?? []
        if (!events.some(e => e.attributes.some(a => a.key === key))) missing.push(`${id} ${key}`)
        continue
      }
      const r = recordOf(signal, service, rest[0])
      if (!r || !attrsOf(r).some(a => a.key === key)) missing.push(`${id} ${key}`)
    }
  }
  assert.deepEqual(missing, [])
})

// The contract's groups, needs, alone and mark, as the table gives them: '' when so, else the first
// thing wrong.
function groupsWrong(c) {
  if (c.version !== 1) return `version ${c.version}`
  const names = (c.groups ?? []).map(g => g.name)
  if (names.join() !== GROUPS.map(([n]) => n).join()) return `the groups are ${names.join(', ')}`
  for (const g of c.groups) if (g.line.length > LINE_MAX || /\n/.test(g.line)) return `${g.name}'s line is ${g.line.length} characters or more than one line`
  for (const [i, [name, line]] of GROUPS.entries()) if (c.groups[i].line !== line) return `${name} is said "${c.groups[i].line}"`
  for (const g of c.groups) if (typeof g.drawn !== 'boolean') return `${g.name} does not say whether a dashboard reads it`
  const needs = Object.entries(c.needs ?? {}).map(([g, n]) => `${g}:${[...n].sort().join('+')}`).sort()
  for (const [g, n] of Object.entries(c.needs ?? {})) for (const x of [g, ...n]) if (!names.includes(x)) return `needs names "${x}", no group`
  if (needs.join() !== 'productivity:sessions,usage:sessions') return `the needs are ${needs.join(' ')}`
  for (const g of c.alone ?? []) if (!names.includes(g)) return `alone names "${g}", no group`
  if ((c.alone ?? []).join() !== 'names') return `alone is ${(c.alone ?? []).join(', ')}`
  const m = c.mark ?? {}
  if (m.key !== MARK || m.type !== 'string' || m.class !== 'state' || m.place !== 'always' || !(m.meaning?.length > 20)) return `the mark is ${JSON.stringify(m)}`
  if (Object.keys(c.classes ?? {}).join() !== CLASSES.join()) return `the classes are ${Object.keys(c.classes ?? {}).join(', ')}`
  const top = ['contract', 'version', 'about', 'groups', 'needs', 'alone', 'classes', 'label', 'mark', 'fields', 'builtinTools', 'services', 'records']
  if (Object.keys(c).join() !== top.join()) return `the contract's fields are ${Object.keys(c).join(' ')}`
  return ''
}

test('the contract names ten groups in the table\'s order, each with its line; needs, alone and the mark', () => {
  assert.equal(groupsWrong(contract), '')
  assert.deepEqual(contract.groups.map(g => g.name), EVERY)
  // planted: a group missing, a line changed, needs naming an unknown group, alone naming one
  assert.match(groupsWrong(changed(c => { c.groups.splice(7, 1) })), /the groups are usage, sessions, requests, agents, tools, prompts, productivity, machine, names/)
  assert.match(groupsWrong(changed(c => { c.groups[1].line = c.groups[1].line.replace('a point a minute', 'a point an hour') }), ), /sessions is said "each session's id, start and skyggn's version, and a point an hour/)
  assert.match(groupsWrong(changed(c => { c.needs.usage = ['sessionz'] })), /needs names "sessionz", no group/)
  assert.match(groupsWrong(changed(c => { c.alone = ['namez'] })), /alone names "namez", no group/)
  // the same faults spelled another way: a needs dropped, a need changed for another group, names not alone
  assert.match(groupsWrong(changed(c => { delete c.needs.productivity })), /the needs are usage:sessions/)
  assert.match(groupsWrong(changed(c => { c.needs.usage = ['requests'] })), /the needs are productivity:sessions usage:requests/)
  assert.match(groupsWrong(changed(c => { c.alone = [] })), /alone is $/)
  assert.match(groupsWrong(changed(c => { c.mark.place = 'usage' })), /the mark is/)
  // valid: needs with its keys in another order
  assert.equal(groupsWrong(changed(c => { c.needs = Object.fromEntries(Object.entries(c.needs).reverse()) })), '')
  // planted: a line past LINE_MAX, a line of two; valid: every line as it is, the longest under it
  assert.match(groupsWrong(changed(c => { c.groups[7].line += ', and the names of every hook and every plugin that ran'.repeat(1) })), /detail's line is 2\d\d characters or more than one line/)
  assert.match(groupsWrong(changed(c => { c.groups[4].line = c.groups[4].line.replace(': which', ':\nwhich') })), /tools's line is \d+ characters or more than one line/)
  assert.ok(Math.max(...contract.groups.map(g => g.line.length)) <= LINE_MAX)
})

// Every entry's place: '' when each attribute, span event and field has one known place, else the
// first thing wrong.
const WORDS = ['record', 'always', 'words', 'never']
// the fields an attribute's entry may have
const ENTRY = ['key', 'type', 'class', 'place', 'whole', 'reason', 'meaning', 'seen', 'mask']
function placeKnown(c, place) {
  const names = c.groups.map(g => g.name)
  if (typeof place !== 'string') return false
  if (names.includes(place) || WORDS.includes(place)) return true
  const two = place.split('+')
  return two.length === 2 && two[0] !== two[1] && two.every(g => names.includes(g))
}
function entriesWrong(c) {
  for (const [where, a] of entries(c)) {
    const id = `${where}: ${a.key}`
    if (!/^[A-Za-z0-9_.]+$/.test(a.key)) return `${id}: a key that cannot be written`
    if (!['string', 'int', 'double', 'bool', 'array'].includes(a.type)) return `${id}: type ${a.type}`
    if (!CLASSES.includes(a.class) || a.class === 'label') return `${id}: class ${a.class}`
    if (!(a.meaning?.length > 2)) return `${id}: no meaning`
    if (!placeKnown(c, a.place)) return `${id}: no known place (${JSON.stringify(a.place)})`
    const extra = Object.keys(a).filter(k => !ENTRY.includes(k))
    if (extra.length) return `${id}: ${extra.join(' ')}, no field of an entry`
  }
  for (const r of c.records) {
    for (const e of r.events ?? []) if (!placeKnown(c, e.place)) return `span event ${e.name}: no known place (${JSON.stringify(e.place)})`
    const id = `${r.signal} ${r.service} ${r.name}`
    if (!['metrics', 'logs', 'traces'].includes(r.signal) || !(r.service in c.services) || !r.meaning) return `${id}: its signal, service or meaning`
    if (!c.groups.some(g => g.name === r.group)) return `${id}: in no group (${JSON.stringify(r.group)})`
    for (const n of r.needs ?? []) if (!c.groups.some(g => g.name === n)) return `${id}: needs "${n}", no group`
    // a log record's body is its fixed name, a span's status message an error's text
    if (r.signal === 'logs' && r.body !== `${r.service === 'skyggn' ? 'skyggn' : 'claude_code'}.${r.name}`) return `${id}: its body`
    if (r.signal === 'traces' && r.status !== 'words') return `${id}: its status message`
    const keys = attrsOf(r, c).map(a => a.key)
    if (keys.length !== new Set(keys).size) return `${id}: a key twice`
  }
  const ids = c.records.map(r => `${r.signal} ${r.service} ${r.name}`)
  if (ids.length !== new Set(ids).size) return 'a record twice'
  for (const [kind, want] of Object.entries(FIELDS)) {
    const have = (c.fields?.[kind] ?? []).map(f => f.field)
    if (have.join() !== want.join()) return `the ${kind} fields are ${have.join(' ')}`
    for (const f of c.fields[kind]) if (!placeKnown(c, f.place) || !(f.meaning?.length > 2)) return `the ${kind} field ${f.field}: no known place (${JSON.stringify(f.place)}) or no meaning`
  }
  if (Object.keys(c.fields).join() !== Object.keys(FIELDS).join()) return `fields of ${Object.keys(c.fields).join(' ')}`
  return ''
}

test('every entry has one known place, and every field of a record that is no attribute is an entry', () => {
  assert.equal(entriesWrong(contract), '')
  const tool = c => named(c, 'tool_result')
  const key = (c, k) => tool(c).attributes.find(a => a.key === k)
  // planted: an attribute with no place, an unknown place, two groups one of them unknown, a field gone
  assert.match(entriesWrong(changed(c => { delete key(c, 'success').place })), /tool_result: success: no known place \(undefined\)/)
  assert.match(entriesWrong(changed(c => { key(c, 'success').place = 'numbersX' })), /success: no known place \("numbersX"\)/)
  assert.match(entriesWrong(changed(c => { key(c, 'success').place = 'usage+bogus' })), /success: no known place \("usage\+bogus"\)/)
  assert.match(entriesWrong(changed(c => { c.fields.logs = c.fields.logs.filter(f => f.field !== 'trace_id') })), /the logs fields are timestamp .* body span_id event_name/)
  assert.match(entriesWrong(changed(c => { c.fields.resource = c.fields.resource.filter(f => f.field !== 'schema_url') })), /the resource fields are dropped_attributes_count entity_refs$/)
  assert.match(entriesWrong(changed(c => { c.fields.resource = c.fields.resource.filter(f => f.field !== 'entity_refs') })), /the resource fields are dropped_attributes_count schema_url$/)
  // the same faults spelled another way: one group joined to itself, a place in capitals, a span event
  // with no place, a field at no place
  assert.match(entriesWrong(changed(c => { key(c, 'success').place = 'tools+tools' })), /no known place \("tools\+tools"\)/)
  assert.match(entriesWrong(changed(c => { key(c, 'success').place = 'Record' })), /no known place \("Record"\)/)
  assert.match(entriesWrong(changed(c => { delete named(c, 'claude_code.llm_request').events[0].place })), /span event gen_ai\.request\.attempt: no known place/)
  assert.match(entriesWrong(changed(c => { c.fields.metrics.find(f => f.field === 'exemplars').place = 'label' })), /the metrics field exemplars: no known place \("label"\)/)
  // an entry or a contract with a field of no known shape
  assert.match(entriesWrong(changed(c => { key(c, 'success').tier = 'record' })), /tool_result: success: tier, no field of an entry/)
  assert.match(groupsWrong(changed(c => { c.tiers = {} })), /the contract's fields are contract version .* records tiers/)
  // valid: two groups joined, as the conversation id is
  assert.ok(entries(contract).some(([, a]) => a.key === 'gen_ai.conversation.id' && a.place === 'sessions+agents'))
  assert.equal(entriesWrong(changed(c => { key(c, 'success').place = 'sessions+agents' })), '')
})

// The span rule and the trace ids: '' when every span needs prompts and no trace or span id goes
// without it, else the first thing wrong. Reads the contract, then what carried makes of it.
const TRACE_FIELDS = ['trace_id', 'span_id', 'parent_span_id']
function spansWrong(c) {
  for (const r of c.records.filter(x => x.signal === 'traces')) {
    if (r.group !== 'prompts' && !(r.needs ?? []).includes('prompts')) return `the span ${r.name} goes without prompts`
  }
  for (const kind of ['logs', 'traces']) {
    for (const f of c.fields[kind].filter(x => TRACE_FIELDS.includes(x.field))) {
      if (!['prompts', 'never'].includes(f.place)) return `a ${kind === 'logs' ? 'log' : 'span'}'s ${f.field} goes without prompts (at ${f.place})`
    }
  }
  // what goes, for each group alone and for every group but prompts
  const lists = [...EVERY.filter(g => g !== 'prompts').map(g => [g]), EVERY.filter(g => g !== 'prompts'), ['usage', 'sessions', 'tools', 'requests']]
  for (const list of lists) {
    let k
    try { k = carried(c, list) } catch (e) { if (/needs|alone sends nothing/.test(e.message)) continue; throw e }
    const span = k.records.find(r => r.signal === 'traces')
    if (span) return `${list.join(',')} carries the span ${span.name}`
    if (k.records.some(r => r.signal === 'logs') && !k.clearTrace) return `${list.join(',')} lets a log's trace id go`
  }
  return ''
}

test('every span needs prompts, and no trace or span id goes without prompts', () => {
  assert.equal(spansWrong(contract), '')
  // planted: a tool span with no needs, a log's trace id at record
  assert.match(spansWrong(changed(c => { delete named(c, 'claude_code.tool').needs })), /the span claude_code\.tool goes without prompts/)
  assert.match(spansWrong(changed(c => { c.fields.logs.find(f => f.field === 'trace_id').place = 'record' })), /a log's trace_id goes without prompts \(at record\)/)
  // the same faults spelled another way: needs that name another group, the span id at sessions, a
  // span's parent at always
  assert.match(spansWrong(changed(c => { named(c, 'claude_code.llm_request').needs = ['sessions'] })), /the span claude_code\.llm_request goes without prompts/)
  assert.match(spansWrong(changed(c => { c.fields.logs.find(f => f.field === 'span_id').place = 'sessions' })), /a log's span_id goes without prompts \(at sessions\)/)
  assert.match(spansWrong(changed(c => { c.fields.traces.find(f => f.field === 'parent_span_id').place = 'always' })), /a span's parent_span_id goes without prompts/)
  // valid: a span whose group is prompts needs nothing more
  assert.equal(named(contract, 'claude_code.interaction').group, 'prompts')
  assert.equal(spansWrong(changed(c => { delete named(c, 'claude_code.interaction').needs })), '')
})

// The ids: '' when no agent id goes without agents, the conversation id needs sessions too, and the
// API's ids never go; else the first thing wrong.
const AGENT_IDS = ['agent_id', 'parent_agent_id']
const API_IDS = ['request_id', 'client_request_id', 'tool_use_id', 'gen_ai.tool.call.id']
// the engine's id of a message: it finds a prompt's or a reply's text in this machine's transcript
const MESSAGE_IDS = ['message.uuid']
function idsWrong(c) {
  const seen = new Set()
  for (const [where, a] of entries(c)) {
    seen.add(a.key)
    if (AGENT_IDS.includes(a.key) && a.place !== 'agents') return `${where}: ${a.key} at ${a.place}, an agent id without agents`
    if (a.key === 'gen_ai.conversation.id' && a.place !== 'sessions+agents') return `${where}: gen_ai.conversation.id at ${a.place}, not with sessions and agents`
    if (API_IDS.includes(a.key) && a.place !== 'never') return `${where}: ${a.key} at ${a.place}, an id Anthropic's API issued`
    if (MESSAGE_IDS.includes(a.key) && (a.place !== 'never' || !a.reason)) return `${where}: ${a.key} at ${a.place}${a.reason ? '' : ' with no reason'}, an id that finds a prompt's or a reply's text`
  }
  for (const k of [...AGENT_IDS, 'gen_ai.conversation.id', ...API_IDS, ...MESSAGE_IDS]) if (!seen.has(k)) return `${k} is not in the contract`
  return ''
}

test('no agent id without agents; the conversation id needs sessions too; the API\'s ids never', () => {
  assert.equal(idsWrong(contract), '')
  const at = (record, key, place) => changed(c => { attrsOf(named(c, record), c).find(a => a.key === key).place = place })
  // planted: an agent id at record, the conversation id at agents, a tool's API id at tools
  assert.match(idsWrong(at('agent', 'agent_id', 'record')), /logs skyggn agent: agent_id at record, an agent id without agents/)
  assert.match(idsWrong(at('claude_code.interaction', 'gen_ai.conversation.id', 'agents')), /gen_ai\.conversation\.id at agents, not with sessions and agents/)
  assert.match(idsWrong(at('tool_result', 'tool_use_id', 'tools')), /tool_result: tool_use_id at tools, an id Anthropic's API issued/)
  // the same faults spelled another way: the parent's id at always, the conversation id at sessions
  // and agents the other way round, the request's id at detail
  assert.match(idsWrong(at('agent', 'parent_agent_id', 'always')), /parent_agent_id at always/)
  assert.match(idsWrong(at('claude_code.interaction', 'gen_ai.conversation.id', 'agents+sessions')), /gen_ai\.conversation\.id at agents\+sessions/)
  const req = entries(contract).find(([, a]) => a.key === 'request_id')[0].split(' ').at(-1)
  assert.match(idsWrong(at(req, 'request_id', 'detail')), /request_id at detail, an id Anthropic's API issued/)
  // planted: a message's id at record on a prompt; the same fault spelled another way: at prompts on a
  // reply, and at never with its reason gone
  assert.match(idsWrong(at('user_prompt', 'message.uuid', 'record')), /user_prompt: message\.uuid at record, an id that finds a prompt's or a reply's text/)
  assert.match(idsWrong(at('assistant_response', 'message.uuid', 'prompts')), /assistant_response: message\.uuid at prompts/)
  assert.match(idsWrong(changed(c => { delete attrsOf(named(c, 'user_prompt'), c).find(a => a.key === 'message.uuid').reason })), /message\.uuid at never with no reason/)
  // valid: a workflow's run id at agents
  assert.equal(attrsOf(named(contract, 'workflow')).find(a => a.key === 'workflow.run_id').place, 'agents')
  assert.equal(idsWrong(at('workflow', 'workflow.run_id', 'agents')), '')
})

// The keys held to a group by their own names: '' when each is placed where that group is on, else
// the first thing wrong. A real name with names; a session's keys with sessions; a prompt's id with
// prompts. The every-list spec holds the same keys out of every list without their group.
const HELD = {
  names: ['mcp_server_name', 'mcp_tool_name', 'skill_name', 'plugin.name', 'marketplace.name', 'plugin_id_hash', 'agent_type', 'language'],
  sessions: ['session.id', 'session.started_at', 'gen_ai.conversation.id'],
  prompts: ['prompt.id'],
}
function heldWrong(c) {
  for (const [where, a] of entries(c)) {
    for (const [group, keys] of Object.entries(HELD)) {
      const mine = keys.includes(a.key) || (group === 'names' && a.key === 'agent.name' && where.includes('claude-code'))
      if (mine && !(typeof a.place === 'string' && a.place.split('+').includes(group))) return `${where}: ${a.key} at ${a.place}, without ${group}`
    }
  }
  return ''
}

test('a real name goes with names, a session\'s keys with sessions, a prompt\'s id with prompts', () => {
  assert.equal(heldWrong(contract), '')
  const at = (fn) => changed(c => fn(c))
  const shared = (c, svc, signal, key) => c.services[svc].shared[signal].find(a => a.key === key)
  // planted: an MCP server's name on a request at record, a skill's on its event, the session's id on
  // Claude Code's spans and on its metrics, a prompt's id on its logs
  assert.match(heldWrong(at(c => { attrsOf(named(c, 'api_request'), c).find(a => a.key === 'mcp_server_name').place = 'record' })), /api_request: mcp_server_name at record, without names/)
  assert.match(heldWrong(at(c => { attrsOf(named(c, 'skill_activated'), c).find(a => a.key === 'skill_name').place = 'record' })), /skill_activated: skill_name at record, without names/)
  assert.match(heldWrong(at(c => { shared(c, 'claude-code', 'traces', 'session.id').place = 'record' })), /traces of claude-code: session\.id at record, without sessions/)
  assert.match(heldWrong(at(c => { shared(c, 'claude-code', 'metrics', 'session.id').place = 'record' })), /metrics of claude-code: session\.id at record, without sessions/)
  assert.match(heldWrong(at(c => { shared(c, 'claude-code', 'logs', 'prompt.id').place = 'record' })), /logs of claude-code: prompt\.id at record, without prompts/)
  // the same fault spelled another way: Claude Code's agent type at requests, a session's start at agents
  assert.match(heldWrong(at(c => { attrsOf(named(c, 'api_error'), c).find(a => a.key === 'agent.name').place = 'requests' })), /api_error: agent\.name at requests, without names/)
  assert.match(heldWrong(at(c => { shared(c, 'skyggn', 'logs', 'session.started_at').place = 'agents' })), /logs of skyggn: session\.started_at at agents, without sessions/)
  // valid: a name with a group joined to names; skyggn's agent.name, which is words
  assert.equal(heldWrong(at(c => { attrsOf(named(c, 'api_request'), c).find(a => a.key === 'mcp_server_name').place = 'requests+names' })), '')
  assert.equal(attrsOf(named(contract, 'agent')).find(a => a.key === 'agent.name').place, 'words')
})

// Identity and words by class: '' when identity is never and words are words, both ways, else the
// first thing wrong.
function classesWrong(c) {
  for (const [where, a] of entries(c)) {
    const id = `${where}: ${a.key}`
    if (a.class === 'identity' && a.place !== 'never') return `${id} is identity, at ${a.place}`
    if (IDENTITY_KEYS.test(a.key) !== (a.class === 'identity')) return `${id} is of class ${a.class}, its name says otherwise`
    if (a.class === 'words' && a.place !== 'words') return `${id} is of class words, at ${a.place}`
    if (a.place === 'words' && a.class !== 'words') return `${id} is at words, of class ${a.class}`
  }
  return ''
}

test('identity is never and words are words, by class', () => {
  assert.equal(classesWrong(contract), '')
  const at = (record, key, fn) => changed(c => fn(attrsOf(named(c, record), c).find(a => a.key === key)))
  // planted: an identity key at machine, a words key at detail
  assert.match(classesWrong(at('api_request', 'user.email', a => { a.place = 'machine' })), /user\.email is identity, at machine/)
  assert.match(classesWrong(at('agent', 'why', a => { a.place = 'detail' })), /logs skyggn agent: why is of class words, at detail/)
  // the same faults spelled another way: an identity key classed a state at record, a words key
  // classed a name, a word's place given to a number
  assert.match(classesWrong(at('api_request', 'user.account_uuid', a => { a.class = 'state'; a.place = 'record' })), /user\.account_uuid is of class state, its name says otherwise/)
  assert.match(classesWrong(at('task', 'task.name', a => { a.class = 'name' })), /task\.name is at words, of class name/)
  assert.match(classesWrong(at('task', 'duration_ms', a => { a.place = 'words' })), /duration_ms is at words, of class number/)
  // valid: a number whose name begins user_
  const len = entries(contract).find(([, a]) => a.key === 'user_prompt_length')[1]
  assert.equal(len.class, 'number')
  assert.equal(IDENTITY_KEYS.test('user_prompt_length'), false)
  assert.equal(classesWrong(at('claude_code.interaction', 'user_prompt_length', a => { a.place = 'prompts' })), '')
})

// Masks: '' when every tool's name masked builtin-tools goes masked with its record and its whole
// value with names, and every name whose meaning says model is masked model-arn (with no whole value:
// masked in every list); else the first thing wrong.
const isModel = a => a.class === 'name' && /\bmodel\b/.test(a.meaning ?? '')
function masksWrong(c) {
  let n = 0
  for (const [where, a] of entries(c)) {
    if (isModel(a) && a.mask !== 'model-arn') return `${where}: ${a.key} names a model, masked as ${JSON.stringify(a.mask)}`
    if (a.mask === undefined && a.whole === undefined) continue
    n += 1
    if (a.mask === 'model-arn') {
      if (!isModel(a)) return `${where}: ${a.key} is masked model-arn, and is no model's name`
      if (a.whole !== undefined) return `${where}: ${a.key}'s whole value goes with ${JSON.stringify(a.whole)}: a model's resource name goes in no list`
      continue
    }
    if (a.mask !== 'builtin-tools') return `${where}: ${a.key} is masked as ${JSON.stringify(a.mask)}`
    if (a.whole !== 'names') return `${where}: ${a.key}'s whole value goes with ${JSON.stringify(a.whole)}, not names`
    if (a.place === 'names' || !placeKnown(c, a.place)) return `${where}: ${a.key}, masked, at ${a.place}`
  }
  return n ? '' : 'no name is masked'
}

test('a masked name goes masked with its record, its whole value with names', () => {
  assert.equal(masksWrong(contract), '')
  const masked = entries(contract).filter(([, a]) => a.mask === 'builtin-tools')
  assert.deepEqual([...new Set(masked.map(([, a]) => a.key))].sort(), ['gen_ai.tool.name', 'tool_name', 'tool_name_safe'])
  assert.deepEqual([...new Set(entries(contract).filter(([, a]) => a.mask === 'model-arn').map(([, a]) => a.key))].sort(), ['final_model', 'gen_ai.request.model', 'model'])
  const at = fn => changed(c => fn(attrsOf(named(c, 'tool_result'), c).find(a => a.key === 'tool_name')))
  // planted: the whole value with tools
  assert.match(masksWrong(at(a => { a.whole = 'tools' })), /tool_result: tool_name's whole value goes with "tools", not names/)
  // the same fault spelled another way: no whole, a whole with no mask, the masked key itself at names
  assert.match(masksWrong(at(a => { delete a.whole })), /tool_name's whole value goes with undefined/)
  assert.match(masksWrong(at(a => { delete a.mask })), /tool_name is masked as undefined/)
  assert.match(masksWrong(at(a => { a.place = 'names' })), /tool_name, masked, at names/)
  // valid: every masked key, as it is, and one more at a group
  for (const [where, a] of masked) assert.equal(a.whole, 'names', `${where} ${a.key}`)
  assert.equal(masksWrong(at(a => { a.place = 'tools' })), '')
  // a model's name: planted, the mask taken off a request's model
  const model = (record, key, fn) => changed(c => fn(attrsOf(named(c, record), c).find(a => a.key === key)))
  assert.match(masksWrong(model('api_request', 'model', a => { delete a.mask })), /api_request: model names a model, masked as undefined/)
  // the same fault spelled another way: a span's model given the tools' mask, a model's mask with a
  // whole value, the mask on a key that names no model
  assert.match(masksWrong(model('claude_code.llm_request', 'gen_ai.request.model', a => { a.mask = 'builtin-tools' })), /gen_ai\.request\.model names a model, masked as "builtin-tools"/)
  assert.match(masksWrong(model('agent', 'model', a => { a.whole = 'names' })), /logs skyggn agent: model's whole value goes with "names": a model's resource name goes in no list/)
  assert.match(masksWrong(model('api_request', 'effort', a => { a.mask = 'model-arn' })), /effort is masked model-arn, and is no model's name/)
  // valid: the GPU's model (a machine fact, no name) unmasked, and a model key more with the mask
  assert.ok(entries(contract).some(([, a]) => a.key === 'hw.model' && a.class === 'machine' && a.mask === undefined))
  assert.equal(masksWrong(changed(c => { named(c, 'subagent_completed').attributes.push({ key: 'gen_ai.response.model', type: 'string', class: 'name', place: 'record', meaning: 'the model that answered', mask: 'model-arn' }) })), '')
})

// The keys mod/hooks/export.ts can write, read off its source: each record's fields, what every record
// carries, the session's point and the resource.
function mine() {
  const src = read('mod/hooks/export.ts')
  const fn = name => { const at = src.indexOf(`export function ${name}(`); return src.slice(at, src.indexOf('\nexport ', at + 1)) }
  const fields = text => [...text.matchAll(/\['([A-Za-z0-9_.]+)', /g)].map(m => m[1])
  const attrs = text => [...text.matchAll(/attr\('([A-Za-z0-9_.]+)'/g)].map(m => m[1])
  const body = fn('bodyOf')
  const point = fn('pointBody')
  return {
    agent: fields(fn('agentRecord')), workflow: fields(fn('runRecord')), task: fields(fn('taskRecord')), session: fields(fn('sessionRecord')),
    shared: attrs(body.slice(body.indexOf('attributes: ['), body.indexOf('resourceLogs'))),
    resource: attrs(body.slice(body.indexOf('resourceLogs'))),
    point: attrs(point.slice(point.indexOf('dataPoints'))),
    pointResource: attrs(point.slice(0, point.indexOf('dataPoints'))),
    metric: /name: '(skyggn\.[a-z.]+)'/.exec(point)?.[1],
  }
}

test('every attribute the mod\'s own sender can write is in the contract, on its record', () => {
  const m = mine()
  // what the source holds, so a reading of it that found nothing cannot pass
  assert.ok(m.agent.includes('found') && m.agent.includes('agent.name') && m.agent.length >= 20, m.agent.join(' '))
  assert.ok(m.task.includes('task.name') && m.workflow.includes('workflow.name') && m.session.includes('surface'))
  assert.deepEqual(m.shared, ['event.name', 'session.id', 'project', 'session.pick', 'session.started_at'])
  assert.equal(m.metric, 'skyggn.session.info')
  const sky = contract.services.skyggn
  assert.deepEqual(sky.shared.logs.map(a => a.key), m.shared)
  for (const key of [...m.resource, ...m.pointResource]) assert.ok(sky.resource.some(a => a.key === key), key)
  for (const kind of ['agent', 'workflow', 'task', 'session']) {
    const r = recordOf('logs', 'skyggn', kind)
    for (const key of m[kind]) assert.ok(r.attributes.some(a => a.key === key), `${kind} ${key}`)
    // and nothing the sender cannot write
    for (const a of r.attributes) assert.ok(m[kind].includes(a.key), `${kind} ${a.key} is in the contract, not in mod/hooks/export.ts`)
  }
  const point = recordOf('metrics', 'skyggn', 'skyggn.session.info')
  assert.deepEqual(point.attributes.map(a => a.key).sort(), [...m.point].sort())
  // a person's words, by the contract: the folder, the labels, the names, the reports
  for (const key of ['project', 'session.pick']) assert.equal(sky.shared.logs.find(a => a.key === key).class, 'words')
  for (const [kind, key] of [['agent', 'agent.name'], ['agent', 'workflow.name'], ['agent', 'found'], ['agent', 'why'], ['workflow', 'workflow.name'], ['task', 'task.name']]) {
    assert.equal(recordOf('logs', 'skyggn', kind).attributes.find(a => a.key === key).place, 'words', `${kind} ${key}`)
  }
})

test('a key or a name that could not be written into a statement as it is stops the writing', () => {
  const bad = changed(c => { c.records[0].attributes.push({ key: 'x"]) or true or (["', type: 'string', class: 'state', place: 'record', meaning: 'bad' }) })
  assert.equal(contract.records[0].group, 'usage')
  assert.throws(() => remoteBranch(bad, ['usage', 'sessions']), /only letters, digits, _ \. and - can be written/)
  const tool = changed(c => { c.builtinTools.push('Bash|.*') })
  assert.throws(() => remoteBranch(tool, ['tools']), /names the tool "Bash\|\.\*"/)
  // valid: the same lists from the contract as it is
  for (const list of [['usage', 'sessions'], ['tools']]) assert.ok(remoteBranch(contract, list).includes('otelcol.processor.transform "remote_groups"'), list.join())
})

// The label and the mark: '' when neither is in a service's resource or on a record, and each is
// set apart in the contract as the rules write it; else the first thing wrong.
function apartWrong(c) {
  for (const [where, a] of entries(c)) {
    if (a.key === c.mark?.key) return `${where} holds the mark's key ${a.key}`
    if (a.key === c.label?.key) return `${where} holds the label's key ${a.key}`
  }
  if (c.label?.key !== LABEL_KEY || c.label.place !== 'label' || c.label.class !== 'label' || c.label.type !== 'string') return `the label is ${JSON.stringify(c.label)}`
  if (c.mark?.key !== MARK || c.mark.place !== 'always') return `the mark is ${JSON.stringify(c.mark)}`
  for (const list of LISTS) {
    const k = carried(c, list)
    for (const [svc, keys] of Object.entries(k.resource)) if (keys.includes(LABEL_KEY) || keys.includes(MARK)) return `${list.join(',')} keeps the label or the mark on the resource of ${svc}`
    if (k.label.key !== LABEL_KEY || k.mark.key !== MARK) return `${list.join(',')} carries ${JSON.stringify([k.label, k.mark])}`
  }
  return ''
}

test('the label and the mark are in no service\'s resource and on no record', () => {
  assert.equal(apartWrong(contract), '')
  assert.deepEqual(labelOf(contract), { key: LABEL_KEY, env: LABEL_ENV })
  assert.ok(contract.label.meaning.length > 20)
  assert.equal(IDENTITY_KEYS.test(LABEL_KEY), false)
  const res = (svc, key) => changed(c => { c.services[svc].resource.push({ key, type: 'string', class: 'state', place: 'always', meaning: 'made up' }) })
  // planted: the mark's key in claude-code's resource
  assert.match(apartWrong(res('claude-code', MARK)), /resource of claude-code holds the mark's key skyggn\.share/)
  // the same fault spelled another way: the label's key in skyggn's resource, the mark on a record
  assert.match(apartWrong(res('skyggn', LABEL_KEY)), /resource of skyggn holds the label's key service\.instance\.id/)
  assert.match(apartWrong(changed(c => { named(c, 'api_request').attributes.push({ key: MARK, type: 'string', class: 'state', place: 'requests', meaning: 'made up' }) })), /api_request holds the mark's key/)
  // valid: the label's key only as label.key, and a resource key that only begins like it
  assert.equal(apartWrong(res('claude-code', 'service.instance')), '')
  // a contract without a label, or with a variable that is not the stack's, writes no branch
  const none = changed(c => { delete c.label })
  assert.throws(() => remoteBranch(none, EVERY), /names no label/)
  assert.throws(() => remoteBranch(changed(c => { c.label.env = 'PATH' }), ['usage', 'sessions']), /names the variable "PATH"/)
  assert.throws(() => remoteBranch(changed(c => { c.label.key = 'a"b' }), ['tools']), /only letters, digits, _ \. and - can be written/)
})

// The steps of a branch, in order: each component's kind and name, and where each signal goes.
function stepsOf(text) {
  return [...text.matchAll(/^otelcol\.processor\.(\w+) "(\w+)" \{([\s\S]*?)^\}/gm)].map(m => ({
    id: `${m[1]}.${m[2]}`, body: m[3],
    out: Object.fromEntries([...m[3].matchAll(/^ {4}(metrics|logs|traces)\s*= \[([^\]]*)\]/gm)].map(o => [o[1], o[2]])),
  }))
}
const CHAIN = ['transform.remote_identity', 'filter.remote_identity', 'groupbyattrs.remote_resource', 'transform.remote_name', 'filter.remote_groups', 'transform.remote_groups', 'transform.remote_label', 'transform.remote_mark']

test('the label step comes before the mark\'s, the last, for every list: every signal of every service, set from its variable only when that is not empty', () => {
  const set = `"set(attributes[\\"${LABEL_KEY}\\"], \\"" + sys.env("${LABEL_ENV}") + "\\") where \\"" + sys.env("${LABEL_ENV}") + "\\" != \\"\\""`
  const base = read(`grafana/alloy/${FORWARD_BASE}`)
  for (const list of LISTS) {
    const L = list.join(',')
    const steps = stepsOf(remoteBranch(contract, list))
    assert.deepEqual(steps.map(s => s.id), CHAIN, L)
    // each step hands all three signals to the next, the last to the batch, and no other step reaches it
    steps.forEach((s, i) => {
      const next = i + 1 < steps.length ? `otelcol.processor.${steps[i + 1].id}.input` : 'otelcol.processor.batch.forward.input'
      assert.deepEqual(s.out, { metrics: next, logs: next, traces: next }, `${L} ${s.id}`)
    })
    const label = steps.at(-2).body
    assert.match(label, /error_mode = "propagate"/)
    // one resource block a signal, with no condition on a service or a record: every record of every source
    const blocks = [...label.matchAll(/ {2}(metric|log|trace)_statements \{\s*context {4}= "(\w+)"\s*statements = \[(.*)\]\s*\}/g)].map(m => [m[1], m[2], m[3]])
    assert.deepEqual(blocks, ['metric', 'log', 'trace'].map(k => [k, 'resource', set]), L)
    assert.doesNotMatch(label, /service\.name|keep_keys|delete/)
    // nothing but the label's step reads its variable or sets its key
    const others = steps.filter(s => s.id !== 'transform.remote_label').map(s => s.body).join('\n')
    assert.ok(!others.includes(LABEL_ENV) && !others.includes(LABEL_KEY), L)
    // the mark, last: the list in the contract's order, on every resource
    const mark = steps.at(-1).body
    const marks = [...mark.matchAll(/`set\(attributes\["skyggn\.share"\], "([a-z,]+)"\)`/g)].map(m => m[1])
    assert.deepEqual(marks, Array(3).fill(EVERY.filter(g => list.includes(g)).join(',')), L)
    // in the rendered file, the batch is fed by the mark's step alone, and the variable is read in the branch alone
    const text = forwardText(base, contract, list)
    const branch = text.slice(text.indexOf(BRANCH_START), text.indexOf(BRANCH_END))
    assert.equal(text.split('= [otelcol.processor.batch.forward.input]').length - 1, 3, L)
    assert.equal(branch.split('= [otelcol.processor.batch.forward.input]').length - 1, 3, L)
    assert.equal(text.split(LABEL_ENV).length, branch.split(LABEL_ENV).length, L)
    assert.equal(branch.split(LABEL_ENV).length - 1, 6, L)
  }
  assert.ok(!base.slice(0, base.indexOf(BRANCH_START)).includes(LABEL_KEY))
})

test('no list\'s keep_keys keeps the label\'s key or the mark\'s, so a sender\'s own value of them never survives', () => {
  for (const list of LISTS) {
    const text = remoteBranch(contract, list)
    const keeps = [...text.matchAll(/keep_keys\(attributes, \[([^\]]*)\]\)/g)].map(m => (m[1] ? m[1].split(', ').map(k => JSON.parse(k)) : []))
    assert.ok(keeps.length > 2, list.join())
    for (const k of keeps) assert.ok(!k.includes(LABEL_KEY) && !k.includes(MARK), `${list.join()} keeps ${k.join(' ')}`)
  }
})

test('share says the label on every record when one is set, and that it is optional when not', () => {
  for (const list of LISTS) {
    const none = shareList(contract, list)
    assert.ok(none.includes('  label on every record: none (a label is optional: label <name> sets one)'), list.join())
    const set = shareList(contract, list, 'desk')
    const line = `  label on every record: ${LABEL_KEY} = desk`
    assert.ok(set.includes(line), list.join())
    // under goes, after the resources
    assert.ok(set.indexOf(line) > set.indexOf('goes:') && set.indexOf(line) < set.indexOf('does not go:'), list.join())
    assert.ok(set.indexOf(line) > set.findLastIndex(l => l.startsWith('  resource of ')), list.join())
  }
})

// --- Claude Code's family: a build's longer name ---

// Names that serviceOf must put under claude-code, and names it must put under no service. Made up
// beside the one seen (claude-code-desktop); the empty tail is in the family by the rule's words.
const FAMILY_IN = ['claude-code', 'claude-code-desktop', 'claude-code-zeta', 'claude-code-', 'claude-code-de.sk', 'claude-code-de"sk']
const FAMILY_OUT = [
  'claude-codex', 'claude-code.desktop', 'claude_code-desktop', 'Claude-Code-Desktop', 'CLAUDE-CODE', 'x-claude-code-y', 'skyggn-claude-code-desktop',
  'my-claude-code-zeta', ' claude-code-desktop', ' claude-code', 'claude-code ', '', 'constructor', '__proto__', 'toString',
]
const NAME = 'attributes["service.name"]'
// a contract whose claude-code family is `family` (undefined: none at all)
const withFamily = family => changed(c => {
  if (family === undefined) delete c.services['claude-code'].family
  else c.services['claude-code'].family = family
})
// The name's step, read back out of a rendered file or a branch: '' when it is as the contract
// writes it, else the first thing wrong. Reads the text itself, so a step spelled another way (the
// other quote, the terms swapped, two statements, another function) fails it.
function renameWrong(text, c = contract) {
  const fams = familyOf(c)
  const step = 'otelcol.processor.transform "remote_name" {'
  const at = text.indexOf(step)
  if (text.split(step).length - 1 !== 1) return `the name's step is there ${text.split(step).length - 1} times`
  const own = text.slice(at, text.indexOf('\n}\n', at) + 2)
  // between the identity filter and the groups' filter, in the remote's branch
  const idf = text.indexOf('otelcol.processor.filter "remote_identity" {')
  const rebuild = text.indexOf('otelcol.processor.groupbyattrs "remote_resource" {')
  const grp = text.indexOf('otelcol.processor.filter "remote_groups" {')
  if (!(idf >= 0 && idf < at && at < grp)) return 'the name\'s step is not between the identity filter and the groups\' filter'
  if (text.includes(BRANCH_START) && !(text.indexOf(BRANCH_START) < at && at < text.indexOf(BRANCH_END))) return 'the name\'s step is outside the remote\'s branch'
  if (!/^ {2}error_mode = "propagate"$/m.test(own)) return 'the name\'s step does not propagate a failure'
  const want = fams.map(f => `set(${NAME}, "${f.service}") where IsString(${NAME}) and HasPrefix(${NAME}, "${f.prefix}")`)
  const blocks = [...own.matchAll(/^ {2}(\w+)_statements \{\n {4}context {4}= "(\w+)"\n {4}statements = \[\n((?: {6}`[^`]*`,\n)*) {4}\]\n {2}\}$/gm)]
    .map(m => [m[1], m[2], [...m[3].matchAll(/`([^`]*)`/g)].map(s => s[1])])
  const expected = ['metric', 'log', 'trace'].map(k => [k, 'resource', want])
  if (JSON.stringify(blocks) !== JSON.stringify(expected)) return `the name's statements are not the contract's: ${JSON.stringify(blocks)}`
  if (own.split('_statements {').length - 1 !== 3 || own.split('`').length - 1 !== 6 * want.length) return 'the name\'s step holds more than its three statements'
  const outs = [...own.matchAll(/^ {4}(metrics|logs|traces)\s*= \[([^\]]*)\]$/gm)].map(m => `${m[1]}=${m[2]}`)
  if (outs.join() !== ['metrics', 'logs', 'traces'].map(s => `${s}=otelcol.processor.filter.remote_groups.input`).join()) return `the name's step hands on to ${outs.join(', ')}`
  // the rebuild of each resource, right after the identity filter, hands every signal to the name's
  // step, and nothing else is fed by it
  if (!(idf < rebuild && rebuild < at)) return 'the name\'s step does not follow the rebuild of each resource'
  const rebuildOwn = text.slice(rebuild, text.indexOf('\n}\n', rebuild) + 2)
  const fed = [...rebuildOwn.matchAll(/^ {4}(metrics|logs|traces)\s*= \[([^\]]*)\]$/gm)].map(m => m[2])
  if (fed.join() !== Array(3).fill('otelcol.processor.transform.remote_name.input').join()) return `the rebuild hands on to ${fed.join(', ')}`
  if (text.split('otelcol.processor.transform.remote_name.input').length - 1 !== 3) return 'something else feeds the name\'s step'
  // no other step sets the name
  if (text.split(`set(${NAME}`).length - 1 !== 3 * want.length) return 'another step sets service.name'
  return ''
}

test('a name of Claude Code\'s family goes to a remote as claude-code, key for key as claude-code itself, whatever the list; a name outside it goes nowhere', () => {
  // the one rule, from the contract
  assert.deepEqual(familyOf(contract), [{ service: 'claude-code', prefix: 'claude-code-' }])
  for (const name of FAMILY_IN) assert.equal(serviceOf(contract, name), 'claude-code', JSON.stringify(name))
  for (const name of ['skyggn', 'machine']) assert.equal(serviceOf(contract, name), name)
  for (const name of [...FAMILY_OUT, undefined, null, 7, ['claude-code']]) assert.equal(serviceOf(contract, name), undefined, JSON.stringify(name))
  // a contract whose family reaches past its service, or that could not be written, writes nothing
  for (const [family, words] of [
    [{ prefix: 'claude-code' }, /begins "claude-code": a family's prefix begins with its service and a hyphen/],
    [{ prefix: 'claude-code.' }, /begins "claude-code\."/],
    [{ prefix: 'skyggn-' }, /begins "skyggn-"/],
    [{ prefix: 'claude-code-"' }, /only letters, digits, _ \. and - can be written/],
    [{ prefix: 'claude-code-x y' }, /only letters, digits, _ \. and - can be written/],
    [{ prefix: 7 }, /family of claude-code names no prefix/],
    [{}, /family of claude-code names no prefix/],
    [7, /family of claude-code names no prefix/],
  ]) {
    const bad = withFamily(family)
    assert.throws(() => familyOf(bad), words, JSON.stringify(family))
    assert.throws(() => serviceOf(bad, 'claude-code-desktop'), words, JSON.stringify(family))
    for (const list of LISTS) assert.throws(() => remoteBranch(bad, list), words, `${list.join()} ${JSON.stringify(family)}`)
  }
  // a family that takes another service's key, or another family's names: serviceOf and the step's
  // statements (run one after another) would answer two ways, so neither is written
  const machineLike = () => structuredClone(contract.services.machine)
  const keyInside = changed(c => { c.services['claude-code-desktop'] = machineLike() })
  const chained = changed(c => {
    c.services.skyggn.family = { prefix: 'skyggn-x-' }
    c.services['skyggn-x'] = { ...machineLike(), family: { prefix: 'skyggn-x-y' } }
  })
  const chainedOther = changed(c => { c.services = Object.fromEntries(Object.entries(c.services).reverse()) }, chained)
  for (const [bad, words] of [
    [keyInside, /family of claude-code begins "claude-code-", which takes the service claude-code-desktop/],
    [chained, /family of skyggn begins "skyggn-x-", which takes the family of skyggn-x \("skyggn-x-y"\)/],
    [chainedOther, /family of skyggn begins "skyggn-x-", which takes the family of skyggn-x \("skyggn-x-y"\)/],
  ]) {
    assert.throws(() => familyOf(bad), words)
    assert.throws(() => serviceOf(bad, 'claude-code-desktop'), words)
    for (const list of LISTS) assert.throws(() => remoteBranch(bad, list), words, list.join())
    assert.throws(() => shareList(bad, ['tools']), words)
  }
  // valid forms of the same shape: a service whose key only begins like the family's service
  // (claude-codex, no hyphen), and a family whose prefix only shares its first letters with another's
  const beside = changed(c => { c.services['claude-codex'] = machineLike() })
  assert.deepEqual(familyOf(beside), [{ service: 'claude-code', prefix: 'claude-code-' }])
  assert.equal(serviceOf(beside, 'claude-codex'), 'claude-codex')
  assert.equal(serviceOf(beside, 'claude-code-desktop'), 'claude-code')
  const near = changed(c => {
    c.services.skyggn.family = { prefix: 'skyggn-x-' }
    c.services['skyggn-y'] = { ...machineLike(), family: { prefix: 'skyggn-y-' } }
  })
  assert.deepEqual(familyOf(near).map(f => f.prefix), ['claude-code-', 'skyggn-x-', 'skyggn-y-'])
  assert.equal(serviceOf(near, 'skyggn-y-z'), 'skyggn-y')
  assert.equal(renameWrong(remoteBranch(near, ['tools']), near), '')
  // a longer prefix of its own service's is a family still
  assert.equal(serviceOf(withFamily({ prefix: 'claude-code-de' }), 'claude-code-desk'), 'claude-code')
  assert.equal(serviceOf(withFamily({ prefix: 'claude-code-de' }), 'claude-code-zeta'), undefined)
  // valid forms of the same shape still write a step the check takes: a prefix with a dot (HasPrefix
  // reads it as it is), and two services with a family each (one statement a family, in each block)
  const dotted = withFamily({ prefix: 'claude-code-de.' })
  assert.equal(serviceOf(dotted, 'claude-code-de.sk'), 'claude-code')
  assert.equal(serviceOf(dotted, 'claude-code-desk'), undefined)
  assert.equal(renameWrong(remoteBranch(dotted, ['tools']), dotted), '')
  const two = changed(c => { c.services.skyggn.family = { prefix: 'skyggn-' } })
  assert.deepEqual(familyOf(two).map(f => f.service), ['claude-code', 'skyggn'])
  assert.equal(serviceOf(two, 'skyggn-zeta'), 'skyggn')
  for (const list of LISTS) assert.equal(renameWrong(remoteBranch(two, list), two), '', list.join())
  // a contract with no family: the exact names alone
  const none = withFamily(undefined)
  assert.deepEqual(familyOf(none), [])
  assert.equal(serviceOf(none, 'claude-code'), 'claude-code')
  assert.equal(serviceOf(none, 'claude-code-desktop'), undefined)

  const base = read(`grafana/alloy/${FORWARD_BASE}`)
  for (const list of LISTS) {
    const L = list.join(',')
    const text = remoteBranch(contract, list)
    // the step, as the contract writes it, in the branch and in the file the list runs
    assert.equal(renameWrong(text), '', L)
    assert.equal(renameWrong(forwardText(base, contract, list)), '', `the rendered file of ${L}`)
    // key for key: without the step the branch is the one a contract with no family writes, so every
    // later statement reads a family's record as it reads claude-code's
    const at = text.indexOf('otelcol.processor.groupbyattrs "remote_resource" {')
    const stepEnd = text.indexOf('\n}\n', text.indexOf('otelcol.processor.transform "remote_name" {')) + 3
    const cut = (text.slice(0, text.indexOf('\n}\n', at) + 3) + text.slice(stepEnd)).replaceAll('otelcol.processor.transform.remote_name.input', 'otelcol.processor.filter.remote_groups.input')
    assert.equal(cut, remoteBranch(none, list), L)
    // after the step service.name is read only as equal to a service's key
    const after = text.slice(stepEnd)
    const reads = after.split('attributes["service.name"]').length - 1
    const keyed = [...after.matchAll(/attributes\["service\.name"\] == "([^"]+)"/g)].map(m => m[1])
    assert.ok(keyed.length > 0, L)
    assert.equal(keyed.length, reads, `${L}: service.name is read otherwise than as equal to a key`)
    for (const k of keyed) assert.ok(Object.hasOwn(contract.services, k), `${L} reads service.name == ${k}`)
    // the rule in step with the text: the rendered step and serviceOf agree on every name
    const [, prefix] = /HasPrefix\(attributes\["service\.name"\], "([^"]*)"\)/.exec(text)
    const sentAs = name => (typeof name === 'string' && name.startsWith(prefix) ? 'claude-code' : name)
    for (const name of [...FAMILY_IN, ...FAMILY_OUT, 'skyggn', 'machine']) {
      const s = sentAs(name)
      assert.equal(Object.hasOwn(contract.services, s) ? s : undefined, serviceOf(contract, name), `${L} ${JSON.stringify(name)}`)
    }
  }

  // the step's check read back, attacked with the same fault spelled another way: each must fail it
  const rendered = forwardText(base, contract, ['usage', 'sessions'])
  const good = `set(${NAME}, "claude-code") where IsString(${NAME}) and HasPrefix(${NAME}, "claude-code-")`
  // a fault planted inside the name's step alone
  const stepAt = rendered.indexOf('otelcol.processor.transform "remote_name" {')
  const stepTo = rendered.indexOf('\n}\n', stepAt)
  const plant = (from, to) => {
    const own = rendered.slice(stepAt, stepTo)
    assert.ok(own.includes(from), from)
    return rendered.slice(0, stepAt) + own.replace(from, to) + rendered.slice(stepTo)
  }
  for (const [planted, why] of [
    [plant(good, `set(${NAME}, "claude-code") where IsString(${NAME}) and HasPrefix(${NAME}, "claude-code")`), 'no hyphen'],
    [plant(good, `set(${NAME}, "claude-code") where HasPrefix(${NAME}, "claude-code-") and IsString(${NAME})`), 'the terms swapped'],
    [plant(good, `set(attributes['service.name'], 'claude-code') where IsString(attributes['service.name']) and HasPrefix(attributes['service.name'], 'claude-code-')`), 'single quotes'],
    [plant(`\`${good}\`,`, `\`set(${NAME}, "claude-code") where HasPrefix(${NAME}, "claude-code-")\`,\n      \`set(${NAME}, "claude-code") where IsString(${NAME})\`,`), 'split in two'],
    [plant(good, good.replace('HasPrefix', 'hasprefix')), 'hasprefix in lower case'],
    [plant(good, `set(${NAME}, "claude-code") where IsMatch(${NAME}, "claude-code-")`), 'IsMatch with no anchor'],
    [plant(good, `set(${NAME}, "claude-code") where IsString(${NAME}) and HasPrefix(${NAME}, "claude-code-") or true`), 'a term after it'],
    [plant(good, `${good}\`,\n      \`set(${NAME}, "claude-codex")`), 'a statement more in one block'],
    [plant('  log_statements {\n    context    = "resource"', '  log_statements {\n    context    = "log"'), 'logs at another context'],
    [plant('    traces  = [otelcol.processor.filter.remote_groups.input]', '    traces  = [otelcol.processor.transform.remote_groups.input]'), 'spans past the filter'],
    [plant('  error_mode = "propagate"', '  error_mode = "ignore"'), 'a failure ignored'],
  ]) assert.notEqual(renameWrong(planted), '', why)
  // the step moved after the groups' filter, or onto the local path, or twice
  const step = rendered.slice(rendered.indexOf('// claude-code\'s records under'), rendered.indexOf('\n}\n', rendered.indexOf('otelcol.processor.transform "remote_name" {')) + 3)
  const without = rendered.replace(step, '')
  const grpAt = without.lastIndexOf('\n// ', without.indexOf('otelcol.processor.transform "remote_groups" {')) + 1
  assert.match(renameWrong(without.slice(0, grpAt) + step + without.slice(grpAt)), /not between the identity filter and the groups' filter/)
  assert.match(renameWrong(without.replace(BRANCH_START, `${step}${BRANCH_START}`)), /not between|outside the remote's branch/)
  assert.match(renameWrong(rendered.replace(BRANCH_END, `${step}${BRANCH_END}`)), /there 2 times/)
  assert.match(renameWrong(rendered.replace('otelcol.processor.transform "identity" {', `otelcol.processor.transform "identity" {\n  // ${good}\n  statements = [\`${good}\`]`)), /another step sets service\.name/)
  // the rebuild of each resource handing spans past the name's step, or the name's step before it
  const rb = rendered.indexOf('otelcol.processor.groupbyattrs "remote_resource" {')
  const rbEnd = rendered.indexOf('\n}\n', rb)
  const past = rendered.slice(0, rb) + rendered.slice(rb, rbEnd).replace('    traces  = [otelcol.processor.transform.remote_name.input]', '    traces  = [otelcol.processor.filter.remote_groups.input]') + rendered.slice(rbEnd)
  assert.equal(renameWrong(past), 'the rebuild hands on to otelcol.processor.transform.remote_name.input, otelcol.processor.transform.remote_name.input, otelcol.processor.filter.remote_groups.input')
  const rbStep = rendered.slice(rendered.lastIndexOf('\n\n', rb) + 2, rbEnd + 3)
  assert.equal(renameWrong(rendered.replace(rbStep, '').replace(BRANCH_END, `${rbStep}${BRANCH_END}`)), 'the name\'s step does not follow the rebuild of each resource')
  // valid: the step as rendered for the machine's list alone, where no record of claude-code goes
  assert.equal(renameWrong(forwardText(base, contract, ['machine'])), '')

  // share: one line under the resource of each service with a family whose records go, read from
  // the contract (a dotted prefix, a second family)
  for (const [c, want] of [
    [contract, { 'claude-code': '  claude-code\'s family: a name beginning claude-code- goes as claude-code' }],
    [dotted, { 'claude-code': '  claude-code\'s family: a name beginning claude-code-de. goes as claude-code' }],
    [two, { 'claude-code': '  claude-code\'s family: a name beginning claude-code- goes as claude-code', skyggn: '  skyggn\'s family: a name beginning skyggn- goes as skyggn' }],
  ]) {
    for (const list of LISTS) {
      const lines = shareList(c, list)
      const sent = Object.keys(carried(c, list).resource)
      const mine = Object.entries(want).filter(([svc]) => sent.includes(svc))
      assert.deepEqual(lines.filter(l => l.includes('family')), mine.map(([, l]) => l), list.join())
      for (const [svc, line] of mine) {
        assert.ok(lines[lines.indexOf(line) - 1].startsWith(`  resource of ${svc}: `), `${list.join()} ${svc}`)
        assert.ok(lines.indexOf(line) < lines.indexOf('does not go:'), `${list.join()} ${svc}`)
      }
    }
  }
})

// A store's selector of Claude Code's names written in a script: every one is familyMatcher's,
// '' when so, else the selectors written with their own text. The usage report's question is held
// to the usage dashboard's own text by its spec, and the dashboards select claude-code.* too.
const OWN_TEXT_ALLOWED = ['scripts/lib/grafana-usage.mjs']
function selectorsWrong(files) {
  const wrong = []
  for (const [file, text] of Object.entries(files)) {
    if (OWN_TEXT_ALLOWED.includes(file)) continue
    for (const m of text.matchAll(/service_name\s*=~\s*\\?["'`][^"'`\n]*claude[^"'`\n]*/gi)) if (!text.slice(Math.max(0, text.lastIndexOf('\n', m.index)), m.index).includes('//')) wrong.push(`${file}: ${m[0]}`)
  }
  return wrong.join('; ')
}

test('a store\'s selector of Claude Code\'s names is familyMatcher\'s, from the contract, in every script', () => {
  assert.equal(familyMatcher(contract, 'claude-code'), 'service_name=~"claude-code|claude-code-.*"')
  assert.equal(familyMatcher(contract), familyMatcher(contract, 'claude-code'))
  assert.throws(() => familyMatcher(contract, 'skyggn'), /no family of skyggn/)
  // a store's regular expression matches the whole value: the family alone
  const re = new RegExp(`^(?:${/=~"(.*)"$/.exec(familyMatcher(contract))[1]})$`)
  for (const name of ['claude-code', 'claude-code-desktop', 'claude-code-zeta']) assert.ok(re.test(name), name)
  for (const name of ['claude-codex', 'claude-code.desktop', 'my-claude-code-zeta', 'skyggn']) assert.ok(!re.test(name), name)
  const dotted = structuredClone(contract)
  dotted.services['claude-code'].family = { prefix: 'claude-code-de.' }
  assert.equal(familyMatcher(dotted), 'service_name=~"claude-code|claude-code-de[.].*"')
  // every script's selector of the name is built from it
  const files = {}
  for (const dir of ['scripts', 'scripts/lib']) {
    for (const f of readdirSync(join(ROOT, dir)).filter(x => x.endsWith('.mjs'))) files[`${dir}/${f}`] = read(`${dir}/${f}`)
  }
  assert.ok(files['scripts/grafana-check.mjs'].includes("familyMatcher(readContract(ROOT), 'claude-code')"))
  assert.equal(selectorsWrong(files), '')
  // planted: a selector of the family written out in a script, or a quote of another kind, is named
  assert.match(selectorsWrong({ 'scripts/x.mjs': 'const q = `{service_name=~"claude-code.*", event_name="api_request"}`' }), /scripts\/x\.mjs/)
  assert.match(selectorsWrong({ 'scripts/x.mjs': "const q = \"{service_name =~ 'claude.*'}\"" }), /scripts\/x\.mjs/)
  assert.match(selectorsWrong({ 'scripts/x.mjs': 'const q = "{service_name=~\\"Claude-code|x\\"}"' }), /scripts\/x\.mjs/)
  // valid forms: an exact name, a comment, and another service's selector
  assert.equal(selectorsWrong({ 'scripts/x.mjs': 'const q = `{service_name="claude-code-zeta"}`\n// service_name=~"claude-code|claude-code-.*"\nconst r = `{service_name=~"skyggn|x"}`' }), '')
})

// Claude Code's counters: '' when every metric of claude-code goes only with sessions (its group is
// sessions, or its group or the record itself needs it), else the first one that goes without.
function countersWrong(c) {
  for (const r of c.records.filter(x => x.signal === 'metrics' && x.service === 'claude-code')) {
    const need = new Set([r.group, ...(c.needs[r.group] ?? []), ...(r.needs ?? [])])
    if (!need.has('sessions')) return `${r.name} goes without sessions`
  }
  return ''
}

test('every counter of Claude Code\'s goes only with sessions: each adds up per session', () => {
  assert.equal(countersWrong(contract), '')
  assert.ok(contract.records.filter(x => x.signal === 'metrics' && x.service === 'claude-code').length >= 7)
  const r = (c, name) => c.records.find(x => x.name === name)
  // planted: the commit counter's need taken out
  assert.match(countersWrong(changed(c => { delete r(c, 'claude_code.commit.count').needs })), /claude_code\.commit\.count goes without sessions/)
  // the same fault spelled another way: usage needing nothing, a cost counter moved to detail
  assert.match(countersWrong(changed(c => { delete c.needs.usage })), /claude_code\.cost\.usage goes without sessions/)
  assert.match(countersWrong(changed(c => { r(c, 'claude_code.cost.usage').group = 'detail' })), /claude_code\.cost\.usage goes without sessions/)
  // valid: a counter in sessions itself, needing nothing of its own; a machine figure needing nothing
  assert.equal(countersWrong(changed(c => { r(c, 'claude_code.commit.count').group = 'sessions'; delete r(c, 'claude_code.commit.count').needs })), '')
  assert.equal(countersWrong(changed(c => { delete r(c, 'node_load1').needs })), '')
})

// The lists a record of detail must not reach: each group but detail alone where it may stand alone,
// and every group but detail.
const WITHOUT_DETAIL = [['usage', 'sessions'], ['tools'], ['prompts'], ['requests'], ['machine'], EVERY.filter(g => g !== 'detail')]
// A record of detail, as the rules list it: '' when it is in detail, needs the groups given and no
// other, goes with detail and those and with no list without detail, and has the keys given; else the
// first thing wrong. Reads what the rules do with it, not only its group.
function detailWrong(c, signal, name, keys, needs = []) {
  const r = c.records.find(x => x.signal === signal && x.service === 'claude-code' && x.name === name)
  if (!r) return `${name} is not listed`
  if (r.group !== 'detail' || [...(r.needs ?? [])].sort().join() !== [...needs].sort().join()) return `${name} is in ${r.group}, needing ${(r.needs ?? []).join(' and ') || 'nothing more'}`
  if (r.seen !== 'stores') return `${name} is not marked as seen in the stores`
  const have = r.attributes.map(a => `${a.key}:${a.type}:${a.class}:${a.place}:${a.seen}`)
  if (have.join() !== keys.join()) return `its keys are ${have.join(' ') || 'none'}`
  const without = changed(x => { x.records = x.records.filter(y => !(y.signal === signal && y.name === name)) }, c)
  for (const list of WITHOUT_DETAIL) {
    if (carried(c, list).records.some(x => x.name === name)) return `${list.join(',')} carries ${name}`
    if (remoteBranch(c, list) !== remoteBranch(without, list)) return `the branch of ${list.join(',')} names ${name}`
    const lines = shareList(c, list)
    if (lines.slice(lines.indexOf('goes:'), lines.indexOf('does not go:')).some(l => l.includes(name))) return `share of ${list.join(',')} says ${name} goes`
    if (!lines.some(l => l.startsWith(`  ${signal}, whole: `) && l.split(': ')[1].split(', ').includes(name))) return `share of ${list.join(',')} does not name ${name} whole`
  }
  for (const list of [['detail', ...needs], EVERY]) if (!carried(c, list).records.some(x => x.name === name)) return `${list.join(',')} does not carry ${name}`
  // and no list of detail without one it needs
  for (const n of needs) {
    const list = EVERY.filter(g => g !== n && !(c.needs[g] ?? []).includes(n))
    if (carried(c, list).records.some(x => x.name === name)) return `${list.join(',')} carries ${name}, without ${n}`
  }
  return ''
}
const SURVEY = ['event_type:string:state', 'survey_type:string:state', 'appearance_id:string:id', 'enabled_via_override:string:state', 'flags:string:machine'].map(k => `${k}:detail:stores`)
const surveyWrong = c => detailWrong(c, 'logs', 'feedback_survey', SURVEY)
// Claude Code's commit counter adds up per session, as its other counters do: it needs sessions
const commitsWrong = c => detailWrong(c, 'metrics', 'claude_code.commit.count', [], ['sessions'])

test('feedback_survey and claude_code.commit.count are in detail with their keys', () => {
  assert.equal(surveyWrong(contract), '')
  assert.equal(commitsWrong(contract), '')
  assert.ok(/answered/.test(named(contract, 'feedback_survey').meaning) && named(contract, 'feedback_survey').body === 'claude_code.feedback_survey')
  const survey = fn => changed(c => fn(named(c, 'feedback_survey')))
  const commits = fn => changed(c => fn(named(c, 'claude_code.commit.count')))
  // planted: the survey at prompts
  assert.match(surveyWrong(survey(r => { r.group = 'prompts' })), /feedback_survey is in prompts/)
  // the same fault spelled another way: the survey in detail with a key at prompts, in detail needing
  // prompts, a key less, a key of another class; the counter at productivity, a key of its own
  assert.match(surveyWrong(survey(r => { r.attributes[1].place = 'prompts' })), /its keys are .*survey_type:string:state:prompts:stores/)
  assert.match(surveyWrong(survey(r => { r.needs = ['prompts'] })), /feedback_survey is in detail, needing prompts/)
  assert.match(surveyWrong(survey(r => { r.attributes.pop() })), /its keys are/)
  assert.match(surveyWrong(survey(r => { r.attributes[2].class = 'state' })), /its keys are/)
  assert.match(surveyWrong(survey(r => { r.name = 'feedback_surveys' })), /not listed/)
  assert.match(commitsWrong(commits(r => { r.group = 'productivity' })), /claude_code\.commit\.count is in productivity/)
  assert.match(commitsWrong(commits(r => { r.attributes.push({ key: 'model', type: 'string', class: 'name', place: 'record', meaning: 'made up' }) })), /its keys are model:string:name:record:undefined/)
  assert.match(commitsWrong(commits(r => { delete r.seen })), /not marked as seen/)
  // planted: the counter's need taken out; the same fault spelled another way: a need of prompts for it
  assert.match(commitsWrong(commits(r => { delete r.needs })), /claude_code\.commit\.count is in detail, needing nothing more/)
  assert.match(commitsWrong(commits(r => { r.needs = ['prompts'] })), /claude_code\.commit\.count is in detail, needing prompts/)
  // valid: the need written twice over in another order is the same need
  assert.equal(detailWrong(commits(r => { r.needs = ['sessions'] }), 'metrics', 'claude_code.commit.count', [], ['sessions']), '')
  // valid: the survey's keys at detail, and one of them at record, which goes only with its record
  assert.equal(surveyWrong(survey(r => { for (const a of r.attributes) a.place = 'detail' })), '')
  assert.equal(detailWrong(survey(r => { r.attributes[0].place = 'record' }), 'logs', 'feedback_survey', SURVEY.map((k, i) => (i ? k : k.replace(':detail:', ':record:')))), '')
})

// The contract's words say what is: no reason or meaning holds yet as a word of time (a later plan),
// and none says where its author's machine stands. Yet as a conjunction (", yet never", "and yet")
// is no time word.
function timeWordsWrong(c) {
  const out = []
  const walk = (x, at) => {
    if (Array.isArray(x)) x.forEach((y, i) => walk(y, `${at}[${i}]`))
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) {
      if ((k === 'reason' || k === 'meaning') && typeof v === 'string') {
        const said = v.replace(/(?:,|\band) yet (?!to\b)(?=\w)/gi, ' ')
        if (/\byet\b/i.test(said)) out.push(`${at}.${k}: yet as a word of time: ${v}`)
        if (/\bhere the\b|\bon this machine\b/i.test(v)) out.push(`${at}.${k}: says where its author's machine stands: ${v}`)
      } else walk(v, `${at}.${k}`)
    }
  }
  walk(c, 'contract')
  return out
}

test('no reason or meaning of the contract uses yet as a word of time, or says where its author\'s machine stands', () => {
  assert.deepEqual(timeWordsWrong(contract), [])
  const speed = c => c.records.find(r => r.name === 'api_request').attributes.find(a => a.key === 'speed')
  const at = (change, ...want) => { const c = structuredClone(contract); change(c); const got = timeWordsWrong(c); assert.equal(got.length, want.length, got.join('\n')); want.forEach((w, i) => assert.match(got[i], w)) }
  // planted, each alone: the speed's reason with a later plan in it, in three forms; a meaning that
  // says this machine
  at(c => { speed(c).reason = 'normal or fast: no panel splits by it yet' }, /\.reason: yet as a word of time: normal or fast: no panel splits by it yet$/)
  at(c => { speed(c).reason = 'not yet read by a panel' }, /yet as a word of time/)
  at(c => { speed(c).meaning = 'a speed, Yet to be drawn' }, /\.meaning: yet as a word of time/)
  at(c => { speed(c).meaning = 'the terminal, here the WSL distribution and its release' }, /\.meaning: says where its author's machine stands/)
  // valid: yet as a conjunction; the word here of a record's own kind
  at(c => { speed(c).reason = 'normal or fast, yet never read by a panel' })
  at(c => { speed(c).meaning = 'how fast it was, and yet not a duration' })
  at(c => { speed(c).reason = 'the device kind (gpu here): no panel filters by it' })
  // the terminal's meaning, on each record that carries it
  const terminal = contract.records.flatMap(r => r.attributes ?? []).concat(...Object.values(contract.services).flatMap(s => Object.values(s.shared ?? {}).flat())).filter(a => a.key === 'terminal.type')
  assert.ok(terminal.length >= 1)
  for (const a of terminal) assert.equal(a.meaning, 'the terminal (under WSL, the distribution and its release)')
})
