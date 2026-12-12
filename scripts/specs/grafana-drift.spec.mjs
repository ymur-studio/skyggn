// What `status` says of names the stores hold that the contract does not list
// (scripts/lib/grafana-drift.mjs), on planted answers of the three stores: no stack is started.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  DAY_MS, LONGEST, STORED_NAMES, answering, driftAsks, driftDetails, driftLines, gather, heldNames, lastClaudeSelector,
} from '../lib/grafana-drift.mjs'
import { readContract, serviceOf } from '../lib/grafana.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const contract = readContract(ROOT)
const NOW = Date.UTC(2026, 0, 2, 3, 4, 5)

const of = (signal, service = 'claude-code') => contract.records.filter(r => r.signal === signal && r.service === service).map(r => r.name)
const EVENTS = of('logs')
const SPANS = of('traces')
const METRICS = Object.values(STORED_NAMES)

// a store's answer as it sends one
const body = {
  loki: data => ({ status: 'success', data }),
  prometheus: data => ({ status: 'success', data }),
  tempo: values => ({ tagValues: values.map(value => ({ type: 'string', value })), metrics: {} }),
}
// both rounds from plain lists, each store answering as it does; a store left out was not asked
function answers({ names = {}, details = {} } = {}) {
  const round = lists => Object.fromEntries(Object.entries(lists).map(([s, v]) => [s, Array.isArray(v) ? body[s](v) : v]))
  return { names: round(names), details: round(details) }
}
// a stack where every name is one the contract lists
const KNOWN = {
  names: { loki: ['claude-code', 'skyggn'], prometheus: ['claude-code', 'skyggn', 'machine'], tempo: ['claude-code'] },
  details: { loki: EVENTS, prometheus: [...METRICS, 'target_info'], tempo: SPANS },
}
const withHeld = (over = {}) => answers({ names: { ...KNOWN.names, ...over.names }, details: { ...KNOWN.details, ...over.details } })
const lines = (over, c = contract) => driftLines(c, withHeld(over))
const NOT_SENT = ": Claude Code's, not in the contract, so no remote is sent them"
const MAY_BE_SENT = ": Claude Code's, each begins as a listed metric's stored name: that metric under another unit or kind goes to a remote with its group, a metric not in the contract does not"

test('status names what the stores hold that the contract does not list, Claude Code\'s family by name, and nothing when all is known', () => {
  // nothing when all is known; feedback_survey is listed (at all), so it is known
  assert.ok(EVENTS.includes('feedback_survey'))
  assert.deepEqual(lines(), [])
  // a family name other than the key: known, and said once, with where it goes
  assert.deepEqual(lines({ names: { tempo: ['claude-code', 'claude-code-desktop'] } }),
    ['claude names claude-code-desktop: Claude Code\'s, sent to a remote as claude-code'])
  // service names outside the contract: one shown, one counted
  assert.deepEqual(lines({ names: { loki: ['claude-code', 'claude-desktop', 'other-app'] } }),
    ['unlisted     names claude-desktop and 1 other: not in the contract, so no remote is sent their records'])
  // each kind of the engine's names the contract does not list, named
  assert.deepEqual(lines({ names: { loki: ['claude-code-desktop'] }, details: { loki: [...EVENTS, 'feedback_x'] } }), [
    'claude names claude-code-desktop: Claude Code\'s, sent to a remote as claude-code',
    `unlisted     events feedback_x${NOT_SENT}`,
  ])
  assert.deepEqual(lines({ details: { prometheus: [...METRICS, 'claude_code_token_usage_cache_tokens_total', 'claude_code_session_count_seconds_total', 'claude_code_feedback_count', 'target_info'] } }), [
    `unlisted     metrics claude_code_feedback_count${NOT_SENT}`,
    `unlisted     spellings claude_code_session_count_seconds_total, claude_code_token_usage_cache_tokens_total${MAY_BE_SENT}`,
  ])
  // a listed metric sent with another unit or kind is stored under another spelling of its stem
  // (as the stack's Prometheus (3.16.0) stores one sent with unit usd, as a gauge or with unit count): a
  // remote's filter reads the name as sent, so the line does not say it is not sent
  assert.deepEqual(lines({ details: { prometheus: [...METRICS, 'claude_code_cost_usage_usd_total', 'claude_code_session_count', 'claude_code_code_edit_tool_decision_count_total'] } }),
    [`unlisted     spellings claude_code_code_edit_tool_decision_count_total, claude_code_cost_usage_usd_total, claude_code_session_count${MAY_BE_SENT}`])
  // a stem's first letters alone are not its stem
  assert.deepEqual(lines({ details: { prometheus: [...METRICS, 'claude_code_session_counter_total', 'claude_code_cost_usages_total'] } }),
    [`unlisted     metrics claude_code_cost_usages_total, claude_code_session_counter_total${NOT_SENT}`])
  assert.deepEqual(lines({ details: { tempo: [...SPANS, 'claude_code.new'] } }), [`unlisted     spans claude_code.new${NOT_SENT}`])
  // the seven stored spellings and target_info alone: nothing (claude_code.commit.count is listed)
  assert.ok(METRICS.includes('claude_code_commit_count_total'))
  assert.deepEqual(lines({ details: { prometheus: [...METRICS, 'target_info'] } }), [])
  // at most four a line, then how many more
  const five = ['a_one', 'a_two', 'a_three', 'a_four', 'a_five']
  assert.deepEqual(lines({ details: { loki: [...EVENTS, ...five] } }), [`unlisted     events a_five, a_four, a_one, a_three and 1 more${NOT_SENT}`])
  // the known events are the contract's: without feedback_survey's record it is named
  const without = structuredClone(contract)
  without.records = without.records.filter(r => r.name !== 'feedback_survey')
  assert.deepEqual(lines({}, without), [`unlisted     events feedback_survey${NOT_SENT}`])
  // every kind at once, in this order
  assert.deepEqual(lines({
    names: { prometheus: ['claude-code', 'claude-code-desktop', 'claude-desktop'] },
    details: { loki: [...EVENTS, 'feedback_x'], prometheus: [...METRICS, 'claude_code_new_total'], tempo: [...SPANS, 'claude_code.new'] },
  }).map(l => l.split(':')[0]), ['claude names claude-code-desktop', 'unlisted     names claude-desktop', 'unlisted     events feedback_x', 'unlisted     metrics claude_code_new_total', 'unlisted     spans claude_code.new'])
})

test('a name of another shape is counted, never shown, and never written into a question', () => {
  const long = 'x'.repeat(500)
  const faults = [
    ['events', { details: { loki: [...EVENTS, 'Feedback Survey'] } }, 'Feedback Survey'],
    ['events', { details: { loki: [...EVENTS, 'feedback"x'] } }, 'feedback"x'],
    ['events', { details: { loki: [...EVENTS, 'f'.repeat(LONGEST + 1)] } }, 'f'.repeat(LONGEST + 1)],
    ['events', { details: { loki: [...EVENTS, long] } }, long],
    ['events', { details: { loki: [...EVENTS, 'line\nbreak'] } }, 'line\nbreak'],
    ['metrics', { details: { prometheus: [...METRICS, 'claude_code new'] } }, 'claude_code new'],
    ['metrics', { details: { prometheus: [...METRICS, 'other_total'] } }, 'other_total'],
    ['spans', { details: { tempo: [...SPANS, 'my span'] } }, 'my span'],
    ['spans', { details: { tempo: [...SPANS, 'claude_code.Tool "x"'] } }, 'claude_code.Tool "x"'],
    ['names', { names: { loki: ['claude-code', 'my-project'] } }, 'my-project'],
    ['names', { names: { loki: ['claude-code', 'claude "x"'] } }, 'claude "x"'],
    ['names', { names: { loki: ['claude-code', `claude-${long}`] } }, `claude-${long}`],
    // made up, each standing for an address, an id or a person's words: the shapes of the engine's
    // own names hold no run of digits, no address and no id (a word that mixes letters and digits)
    ...['claude.example.org', 'claude-192.168.0.10', 'Claude-My-Secret-Plan', 'claude_9f8e7d6c5b4a3f2e', 'Claude-Desktop', 'claude-desk42x', 'claude--desktop', 'claude-desktop-']
      .map(n => ['names', { names: { loki: ['claude-code', n] } }, n]),
    ...['a3f9c2e1b7d4e5f6a7b8c9d0e1f2a3b4', '192_168_0_1', '9f8e7d6c_5b4a_3f2e', 'feedback_survey_123', 'feedback_x123', 'feedback__x', '_feedback']
      .map(n => ['events', { details: { loki: [...EVENTS, n] } }, n]),
    ...['claude_code_9f8e7d6c5b4a3f2e_total', 'claude_code_10_0_0_5_total', 'claude_code_x_ABCDEF_total']
      .map(n => ['metrics', { details: { prometheus: [...METRICS, n] } }, n]),
    ...['claude_code.10.0.0.5', 'claude_code.9f8e7d6c5b4a', 'claude_code.tool..new', 'claude_code.tool123.run']
      .map(n => ['spans', { details: { tempo: [...SPANS, n] } }, n]),
  ]
  for (const [kind, over, raw] of faults) {
    const out = lines(over)
    assert.equal(out.length, 1, `${kind} ${JSON.stringify(raw)}: ${JSON.stringify(out)}`)
    assert.ok(out[0].startsWith(`unlisted     ${kind} 1 not shown: `), out[0])
    assert.ok(!out.join('\n').includes(raw), `${JSON.stringify(raw)} printed: ${out[0]}`)
  }
  // a family name with a quote is the family's (the contract's rule), counted, and asked nothing
  const quoted = 'claude-code-de"sk'
  assert.equal(serviceOf(contract, quoted), 'claude-code')
  assert.deepEqual(lines({ names: { loki: ['claude-code', quoted] } }),
    ['claude names 1 not shown: Claude Code\'s, sent to a remote as claude-code'])
  assert.deepEqual(lines({ names: { loki: ['claude-code', 'claude-code-desktop', quoted] } }),
    ['claude names claude-code-desktop and 1 other: Claude Code\'s, sent to a remote as claude-code'])
  for (const a of driftDetails(contract, ['claude-code', quoted, 'claude-code-x y'], NOW)) {
    const asked = decodeURIComponent(a.path)
    assert.ok(!asked.includes('de"sk') && !asked.includes('x y'), asked)
  }
  // a family name whose tail holds an address or an id is the family's, counted on its line
  for (const n of ['claude-code-10.0.0.5', 'claude-code-9f8e7d6c', 'claude-code-host.example.org', 'claude-code-Desk', 'claude-code-', 'claude-code-desk2025']) {
    assert.deepEqual(lines({ names: { loki: ['claude-code', n] } }), ['claude names 1 not shown: Claude Code\'s, sent to a remote as claude-code'], n)
  }
  // valid forms of the same kinds still print
  assert.deepEqual(lines({ details: { loki: [...EVENTS, 'feedback_survey_v2'] } }), [`unlisted     events feedback_survey_v2${NOT_SENT}`])
  assert.deepEqual(lines({ details: { loki: [...EVENTS, 'f'.repeat(LONGEST)] } }), [`unlisted     events ${'f'.repeat(LONGEST)}${NOT_SENT}`])
  assert.deepEqual(lines({ details: { tempo: [...SPANS, 'claude_code.tool.new'] } }), [`unlisted     spans claude_code.tool.new${NOT_SENT}`])
  assert.deepEqual(lines({ details: { tempo: [...SPANS, 'claude_code.tool_v2.run'] } }), [`unlisted     spans claude_code.tool_v2.run${NOT_SENT}`])
  assert.deepEqual(lines({ details: { prometheus: [...METRICS, 'claude_code_feedback_count_EUR_total'] } }), [`unlisted     metrics claude_code_feedback_count_EUR_total${NOT_SENT}`])
  // three more shapes: a listed metric under another unit is a spelling (it may be sent); a span's
  // word split by a hyphen, and an event with a word of capitals, are no shapes of the engine's own
  assert.deepEqual(lines({ details: { prometheus: [...METRICS, 'claude_code_active_time_minutes_total'] } }), [`unlisted     spellings claude_code_active_time_minutes_total${MAY_BE_SENT}`])
  for (const [kind, store, held, raw] of [['spans', 'tempo', SPANS, 'claude_code.my-secret'], ['events', 'loki', EVENTS, 'feedback_EUR'], ['events', 'loki', EVENTS, 'feedback_SURVEY_shown']]) {
    const out = lines({ details: { [store]: [...held, raw] } })
    assert.deepEqual(out, [`unlisted     ${kind} 1 not shown${NOT_SENT}`], raw)
  }
  for (const n of ['claude-code-desktop', 'claude-code-vs-code2']) {
    assert.deepEqual(lines({ names: { loki: ['claude-code', n] } }), [`claude names ${n}: Claude Code's, sent to a remote as claude-code`], n)
  }
  for (const n of ['claude-desktop', 'claude', 'claude-web-app']) {
    assert.deepEqual(lines({ names: { loki: ['claude-code', n] } }), [`unlisted     names ${n}: not in the contract, so no remote is sent their records`], n)
  }
})

test('a store that does not answer costs one line, and one that is down none', () => {
  const bad = {
    loki: [{ failed: 'HTTP 500' }, {}, '<html>not here</html>', { data: 'x' }, { data: [7] }, body.tempo(['claude-code']), { status: 'error' }, { status: 'error', data: ['claude-code'] }, { status: 'error', data: [] }, { status: 'success', data: null }, { status: 'success', data: 'x' }],
    prometheus: [{ failed: 'HTTP 500' }, {}, '<html>not here</html>', { data: 'x' }, { data: [null] }, body.tempo(['claude-code']), { status: 'error' }, { status: 'error', data: ['claude-code'] }, { status: 'error', data: [] }, { status: 'success', data: null }, { status: 'success', data: 'x' }],
    tempo: [{ failed: 'HTTP 500' }, {}, '<html>not here</html>', { tagValues: 'x' }, { metrics: {} }, { tagValues: ['claude-code'] }, body.loki(['claude-code'])],
  }
  const shown = { loki: 'Loki', prometheus: 'Prometheus', tempo: 'Tempo' }
  for (const [store, answers] of Object.entries(bad)) {
    for (const a of answers) {
      for (const round of ['names', 'details']) {
        const over = { [round]: { [store]: a } }
        assert.deepEqual(lines(over), [`unlisted     unknown: ${shown[store]} did not answer`], `${store} ${round} ${JSON.stringify(a)}`)
      }
    }
  }
  // The stack's Loki (3.7.10), asked of names it holds none of, answers status success and no data
  // at all: an empty list, in each round, and Prometheus's the same way
  const none = { status: 'success' }
  for (const store of ['loki', 'prometheus']) {
    for (const round of ['names', 'details']) assert.deepEqual(lines({ [round]: { [store]: none } }), [], `${store} ${round}`)
  }
  assert.deepEqual(driftLines(contract, { names: { loki: [none] }, details: {} }), [])
  // a list with no status beside it is still read as the list (Prometheus's and Loki's own bodies carry one)
  for (const store of ['loki', 'prometheus']) assert.deepEqual(lines({ names: { [store]: { data: ['claude-code', 'claude-code-desktop'] } } }), ['claude names claude-code-desktop: Claude Code\'s, sent to a remote as claude-code'], store)
  // round two of two family names, one holding no event: the other's unlisted event is still named
  const mixed = withHeld({ names: { loki: ['claude-code', 'claude-code-zeta'] } })
  mixed.details.loki = [none, body.loki(['made_up_event'])]
  assert.deepEqual(driftLines(contract, mixed), [
    'claude names claude-code-zeta: Claude Code\'s, sent to a remote as claude-code',
    `unlisted     events made_up_event${NOT_SENT}`,
  ])
  const mixedOther = withHeld({ names: { loki: ['claude-code', 'claude-code-zeta'] } })
  mixedOther.details.loki = [body.loki(['made_up_event']), none]
  assert.deepEqual(driftLines(contract, mixedOther).at(-1), `unlisted     events made_up_event${NOT_SENT}`)
  // one of several answers of a round is enough (Loki is asked once a name in round two)
  const two = withHeld()
  two.details.loki = [body.loki(EVENTS), { failed: 'timed out' }]
  assert.deepEqual(driftLines(contract, two), ['unlisted     unknown: Loki did not answer'])
  // two at once, in one line; and what the others hold is still said
  assert.deepEqual(lines({ names: { loki: { failed: 'HTTP 500' }, prometheus: ['claude-code', 'claude-code-desktop'], tempo: {} } }), [
    'claude names claude-code-desktop: Claude Code\'s, sent to a remote as claude-code',
    'unlisted     unknown: Loki and Tempo did not answer',
  ])
  assert.deepEqual(lines({ names: { loki: {}, prometheus: {}, tempo: {} } }), ['unlisted     unknown: Loki, Prometheus and Tempo did not answer'])
  // a store that is down is not asked: no line of its own
  const down = withHeld()
  delete down.names.tempo
  delete down.details.tempo
  assert.deepEqual(driftLines(contract, down), [])
  assert.deepEqual(driftLines(contract, { names: {}, details: {} }), [])
  // the stores that answered round one are the ones round two asks
  assert.deepEqual(answering(answers({ names: { loki: {}, prometheus: ['skyggn'], tempo: ['claude-code'] } }).names), ['prometheus', 'tempo'])
  assert.deepEqual(answering({}), [])
})

test('the questions ask the last day, of the family\'s names only', () => {
  const day = (store, start, end) => {
    const scale = store === 'loki' ? 1e6 : 1e-3
    assert.equal(Number(start), Math.floor((NOW - DAY_MS) * scale), `${store} start`)
    assert.equal(Number(end), Math.floor((NOW + 60_000) * scale), `${store} end`)
  }
  const one = driftAsks(NOW)
  assert.deepEqual(one.map(a => [a.store, a.path.split('?')[0]]), [
    ['loki', '/loki/api/v1/label/service_name/values'],
    ['prometheus', '/api/v1/label/service_name/values'],
    ['tempo', '/api/v2/search/tag/resource.service.name/values'],
  ])
  for (const a of one) {
    const q = new URL(a.path, 'http://x').searchParams
    day(a.store, q.get('start'), q.get('end'))
  }
  // the day is a day, whatever the clock
  assert.equal(DAY_MS, 24 * 3600 * 1000)
  const held = ['claude-code', 'claude-code-desktop', 'skyggn', 'machine', 'claude-desktop', 'claude-codex', 'my-claude-code-zeta']
  const two = driftDetails(contract, held, NOW)
  const read = two.map(a => ({ store: a.store, path: a.path.split('?')[0], q: new URL(a.path, 'http://x').searchParams }))
  assert.deepEqual(read.map(a => [a.store, a.path]), [
    ['loki', '/loki/api/v1/label/event_name/values'],
    ['loki', '/loki/api/v1/label/event_name/values'],
    ['prometheus', '/api/v1/label/__name__/values'],
    ['tempo', '/api/v2/search/tag/name/values'],
  ])
  assert.deepEqual(read.filter(a => a.store === 'loki').map(a => a.q.get('query')), ['{service_name="claude-code"}', '{service_name="claude-code-desktop"}'])
  assert.deepEqual(read[2].q.getAll('match[]'), ['{service_name="claude-code"}', '{service_name="claude-code-desktop"}'])
  assert.equal(read[3].q.get('q'), '{ resource.service.name = "claude-code" || resource.service.name = "claude-code-desktop" }')
  for (const a of read) day(a.store, a.q.get('start'), a.q.get('end'))
  // no name outside the family is asked about
  for (const a of two) for (const n of ['skyggn', 'machine', 'claude-desktop', 'claude-codex', 'my-claude-code-zeta']) assert.ok(!decodeURIComponent(a.path).includes(`"${n}"`), `${n} in ${a.path}`)
  // only of the stores that answered round one, and nothing when no name of the family is held
  assert.deepEqual(driftDetails(contract, held, NOW, ['prometheus']).map(a => a.store), ['prometheus'])
  assert.deepEqual(driftDetails(contract, ['skyggn', 'claude-desktop'], NOW), [])
  // round one's names, once, from the stores that answered
  assert.deepEqual(heldNames(answers({ names: { loki: ['skyggn', 'claude-code'], prometheus: ['claude-code'], tempo: {} } }).names), ['skyggn', 'claude-code'])
  assert.deepEqual(gather([{ store: 'loki' }, { store: 'prometheus' }, { store: 'loki' }], [1, 2, 3]), { loki: [1, 3], prometheus: [2] })
})

test('the family is the contract\'s: its rule, read through serviceOf, decides what is known', () => {
  // the same names under a contract whose family is another: the line follows the contract
  const other = structuredClone(contract)
  other.services['claude-code'].family.prefix = 'claude-code-z'
  assert.deepEqual(driftLines(other, withHeld({ names: { loki: ['claude-code', 'claude-code-desktop', 'claude-code-zeta'] } })), [
    'claude names claude-code-zeta: Claude Code\'s, sent to a remote as claude-code',
    'unlisted     names claude-code-desktop: not in the contract, so no remote is sent their records',
  ])
  // a contract the rule refuses stops the line (status prints the error on one line of its own)
  const broken = structuredClone(contract)
  broken.services['claude-code'].family.prefix = 'claude-code'
  assert.throws(() => driftLines(broken, withHeld()))
  // the module writes no prefix of a family: it asks the contract
  const source = readFileSync(join(ROOT, 'scripts', 'lib', 'grafana-drift.mjs'), 'utf8')
  for (const { prefix } of [contract.services['claude-code'].family]) assert.ok(!source.includes(prefix), `the prefix ${prefix} is written in grafana-drift.mjs`)
  // the family, the names' characters and the selector all come from grafana.mjs: no copy here
  assert.match(source, /import \{ familyMatcher, familyOf, safe, serviceOf \} from '\.\/grafana\.mjs'/)
  assert.ok(!/\/\^\[A-Za-z0-9_\.-\]\+\$\//.test(source) && !source.includes('service_name=~'), 'a second copy of safe() or of the family selector')
  // the stored spellings are of the contract's metrics of the family, every one
  assert.deepEqual(Object.keys(STORED_NAMES).sort(), of('metrics').sort())
  // the store's translation: dots as underscores (a name's own _total moved to the end), a unit, _total
  for (const [name, stored] of Object.entries(STORED_NAMES)) assert.ok(stored.startsWith(name.replaceAll('.', '_').replace(/_total$/, '')) && stored.endsWith('_total'), stored)
})

test('status\'s last claude line reads the family alone', () => {
  const selector = lastClaudeSelector(contract)
  assert.equal(selector, '{service_name=~"claude-code|claude-code-.*"}')
  // Loki's regular expressions match the whole value
  const matches = s => name => new RegExp(`^(?:${/=~"(.*)"\}$/.exec(s)[1]})$`).test(name)
  for (const name of ['claude-code', 'claude-code-desktop', 'claude-code-zeta']) assert.ok(matches(selector)(name), name)
  for (const name of ['claude-codex', 'my-claude-code-zeta', 'claude-code.desktop', 'skyggn']) assert.ok(!matches(selector)(name), name)
  const dotted = structuredClone(contract)
  dotted.services['claude-code'].family.prefix = 'claude-code-de.'
  assert.equal(lastClaudeSelector(dotted), '{service_name=~"claude-code|claude-code-de[.].*"}')
  assert.ok(!matches(lastClaudeSelector(dotted))('claude-code-deXsk'))
  const none = structuredClone(contract)
  delete none.services['claude-code'].family
  assert.throws(() => lastClaudeSelector(none), /no family/)
})
