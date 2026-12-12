import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { listRefusal, readContract } from '../lib/grafana.mjs'
import { expected } from '../lib/grafana-model.mjs'
import { loadBoards } from '../lib/dashboard-files.mjs'
import { needsText, PAGE, PANEL_NEEDS, PROOFS, readsOf, whatLeaves } from '../lib/what-leaves.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const CONTRACT = readContract(ROOT)
const SHIPPED = readFileSync(join(ROOT, PAGE), 'utf8')

// Where a page is not what the generator makes of the contract and the map: the first line that
// differs, with its number.
function pageWrong(text, contract = CONTRACT, needs = PANEL_NEEDS) {
  const want = whatLeaves(contract, needs).split('\n')
  const got = text.split('\n')
  for (let i = 0; i < Math.max(want.length, got.length); i++) if (want[i] !== got[i]) return [`line ${i + 1}: ${got[i] ?? '(none)'}`]
  return []
}

// The words that claim for every case, and what shows each: a sentence of the page holding one begins
// as one entry of PROOFS (scripts/lib/what-leaves.mjs) begins, and that entry names a spec file of this
// repo and a test of it. The page names no spec: the tests are in the map, not on the page.
// never, always, every, none, only, nothing, or no followed by a list, a group, a panel or a remote
const ABSOLUTE = /\b(?:never|always|every|none|only|nothing)\b|\bno (?:lists?|groups?|panels?|remotes?)\b/i
// The test titles of a spec file, as written in its test() calls.
const titlesOf = file => [...readFileSync(join(ROOT, file), 'utf8').matchAll(/^test\((['"`])((?:\\.|(?!\1).)*)\1/gm)].map(m => m[2].replace(/\\(.)/g, '$1'))
// The page's sentences: each line but a table row and the page's own note, cut where a sentence ends,
// a list item's mark taken off.
const sentencesOf = text => text.split('\n').filter(l => !l.startsWith('|') && !l.startsWith('<!--'))
  .flatMap(l => l.split(/(?<=[.!?])\s+(?=[A-Z`*])/)).map(x => x.replace(/^- /, ''))
// Where a page's words claim with no proof, or the map names a proof that is not there: a sentence of
// an absolute that no entry begins; an entry that begins no sentence of the page, or two; an entry
// with no test; a spec file that does not exist; a title its file has no test of; a spec named on the
// page. Table rows are the contract's lines, the model's and the map's, held by the generator and by
// sectionsWrong below; the comment is the page's own note.
function proofsWrong(text, proofs = PROOFS) {
  const out = []
  const sentences = sentencesOf(text)
  const entries = Object.entries(proofs)
  for (const sentence of sentences) if (ABSOLUTE.test(sentence) && !entries.some(([, p]) => sentence.startsWith(p.begins))) out.push(`no proof: ${sentence}`)
  for (const [id, { begins, specs }] of entries) {
    const n = sentences.filter(x => x.startsWith(begins)).length
    if (n !== 1) out.push(`${id}: begins ${n ? `${n} sentences` : 'no sentence'} of the page: ${begins}`)
    if (!Object.values(specs ?? {}).flat().length) out.push(`${id}: names no test`)
    for (const [name, titles] of Object.entries(specs ?? {})) {
      const file = `scripts/specs/${name}.spec.mjs`
      if (!existsSync(join(ROOT, file))) { out.push(`${id}: no such spec: ${file}`); continue }
      const have = titlesOf(file)
      for (const title of titles) if (!have.some(t => t.includes(title))) out.push(`${id}: ${file} has no test "${title}"`)
    }
  }
  for (const line of text.split('\n')) if (!line.startsWith('<!--') && /scripts\/specs\//.test(line)) out.push(`a spec named on the page: ${line}`)
  return out
}

// --- the group sections, read back and held to the model (scripts/lib/grafana-model.mjs) ---

const SIGNALS = { metric: 'metrics', log: 'logs', span: 'traces' }
const FIELD_KINDS = { resource: 'resource', scope: 'scope', log: 'logs', metric: 'metrics', span: 'traces' }
const ticked = text => [...text.matchAll(/`([^`]+)`/g)].map(m => m[1])

// The part of a page under a heading of two hashes, to the next one.
function partOf(text, heading) {
  const lines = text.split('\n')
  const at = lines.indexOf(`## ${heading}`)
  if (at < 0) return null
  const end = lines.findIndex((l, i) => i > at && l.startsWith('## '))
  return lines.slice(at + 1, end < 0 ? undefined : end)
}

// The rows of a table: the cells of each line that starts with a bar, past the head and its rule.
const rowsOf = lines => lines.filter(l => l.startsWith('| ') && !l.startsWith('|---')).map(l => l.slice(2, -2).split(' | '))

// The records a cell names: `name` or every <signal> of `service`.
function recordsNamed(contract, cell) {
  const out = []
  for (const part of cell.split(/, (?=`|every )/)) {
    const every = part.match(/^every (metric|log|span) of `([^`]+)`$/)
    if (every) out.push(...contract.records.filter(r => r.service === every[2] && r.signal === SIGNALS[every[1]]))
    else {
      const r = contract.records.find(x => `\`${x.name}\`` === part)
      if (!r) return null
      out.push(r)
    }
  }
  return out
}

// Where the page's sections of what each group sends are not what the model sends: a record's row
// (its least list, the values that hold it back, its keys and their masks, its span events), a key,
// a record, a resource key or a field a group adds and the records it says, and every key, record,
// resource key and field the list of every group sends, each in some row.
function sectionsWrong(text, contract = CONTRACT) {
  const out = []
  const all = contract.groups.map(g => g.name)
  const closedOf = list => all.filter(g => list.includes(g) || list.some(h => (function needs(x, seen = new Set()) {
    return (contract.needs[x] ?? []).some(n => n === g || (!seen.has(n) && needs(n, seen.add(n))))
  })(h)))
  const sendsIn = (m, r) => m.records[r.signal][`${r.service} ${r.name}`]
  const without = g => all.filter(h => !closedOf([h]).includes(g))
  const mAll = expected(contract, all)
  const part = partOf(text, 'What each group sends')
  if (!part) return ['no section: What each group sends']
  const sections = new Map()
  let at = null
  for (const line of part) {
    const h = line.match(/^### `([a-z]+)`$/)
    if (h) sections.set((at = h[1]), [])
    else if (at) sections.get(at).push(line)
  }
  if (JSON.stringify([...sections.keys()]) !== JSON.stringify(all)) out.push(`the sections are ${[...sections.keys()].join(', ')}, not the contract's groups in its order`)
  const own = new Map() // a record's keys as its row says
  const claims = [] // what each group says it adds: { g, what, key, records, also, service, kind }
  for (const [g, lines] of sections) {
    const recordRows = rowsOf(lines).filter(c => c.length === 3 && c[0] !== 'record')
    const addRows = rowsOf(lines).filter(c => c.length === 2 && c[0] !== 'it adds')
    for (const r of contract.records.filter(x => x.group === g)) {
      const name = `\`${r.name}\`, a ${Object.keys(SIGNALS).find(k => SIGNALS[k] === r.signal)} of \`${r.service}\``
      const row = recordRows.find(c => c[0] === name)
      if (!row) { out.push(`${g}: no row for ${r.name}`); continue }
      const [withCell, ...asks] = row[1].split('; ')
      const list = ticked(withCell)
      const m = expected(contract, list)
      const x = sendsIn(m, r)
      if (!x) { out.push(`${g}: ${r.name} goes with ${list.join(', ')}, a list that does not send it`); continue }
      if (JSON.stringify(closedOf(list)) !== JSON.stringify(list)) out.push(`${g}: ${r.name} goes with ${list.join(', ')}, not a list the command takes`)
      for (const h of list) if (sendsIn(expected(contract, list.filter(y => !closedOf([y]).includes(h))), r)) out.push(`${g}: ${r.name} goes with ${list.join(', ')}, but ${h} is not needed`)
      // the values that hold the record back in that list, and the groups each needs
      const said = asks.map(a => a.match(/^with (.+) too when `([^`]+)` is (.+)$/)).map(a => (a ? { needs: ticked(a[1]), key: a[2], values: ticked(a[3]) } : null))
      if (said.some(a => !a)) out.push(`${g}: ${r.name}: a part of its list the page cannot read`)
      const asked = m.asks.filter(a => a.service === r.service && a.record === r.name)
      for (const a of asked) {
        const s = said.find(y => y?.key === a.key && JSON.stringify(y.values) === JSON.stringify(a.values))
        if (!s) out.push(`${g}: ${r.name}: ${a.key} as ${a.values.join(' or ')} holds it back, and the page does not say`)
        else if (expected(contract, closedOf([...list, ...s.needs])).asks.some(y => y.record === r.name && y.key === a.key) || s.needs.some(n => !expected(contract, closedOf([...list, ...s.needs.filter(y => y !== n)])).asks.some(y => y.record === r.name && y.key === a.key))) out.push(`${g}: ${r.name}: ${a.key} as ${a.values.join(' or ')} needs other groups than ${s.needs.join(', ')}`)
      }
      for (const s of said.filter(y => y && !asked.some(a => a.key === y.key))) out.push(`${g}: ${r.name}: the page says ${s.key} holds it back, and the model does not`)
      // its keys, each with its mask, and its span events
      const [keyCell, ...events] = row[2].split('; its event ')
      const keys = keyCell === 'none' ? [] : keyCell.split(', ').map(k => k.match(/^`([^`]+)`(?: \((tool|arn) mask\))?$/))
      if (keys.some(k => !k)) { out.push(`${g}: ${r.name}: a key the page cannot read`); continue }
      own.set(`${r.service} ${r.name}`, keys.map(k => k[1]))
      const want = x.keys.filter(k => !keys.some(y => y[1] === k))
      const more = keys.filter(y => !x.keys.includes(y[1]))
      for (const k of want) out.push(`${g}: ${r.name}: ${k} goes, and the page does not say`)
      for (const k of more) out.push(`${g}: ${r.name}: the page says ${k[1]} goes, and it does not`)
      for (const [, k, mask] of keys) {
        const is = x.masked.includes(k) ? 'tool' : x.arns.includes(k) ? 'arn' : undefined
        if (is !== mask) out.push(`${g}: ${r.name}: ${k} ${is ? `goes with its ${is} mask` : 'goes whole'}, and the page marks ${mask ? `its ${mask} mask` : 'no mask'}`)
      }
      const shown = Object.fromEntries(events.map(e => e.match(/^`([^`]+)`(?:: (.+))?$/)).filter(Boolean).map(e => [e[1], e[2] ? ticked(e[2]) : []]))
      if (JSON.stringify(shown) !== JSON.stringify(x.events)) out.push(`${g}: ${r.name}: its span events are not the model's`)
    }
    for (const row of recordRows) if (!contract.records.some(r => r.group === g && row[0].startsWith(`\`${r.name}\`, `))) out.push(`${g}: a row for a record of another group: ${row[0]}`)
    for (const [whatCell, onCell] of addRows) {
      const also = whatCell.match(/, with `([^`]+)` too$/)
      const what = whatCell.replace(/, with `[^`]+` too$/, '')
      const kind = what.startsWith('the record ') ? 'record' : what.startsWith('resource ') ? 'resource' : what.startsWith('field ') ? 'field' : what.endsWith(' whole') ? 'whole' : 'key'
      if (kind === 'resource') { for (const key of ticked(what)) claims.push({ g, kind, key, service: ticked(onCell)[0] }); continue }
      if (kind === 'field') { for (const key of ticked(what)) claims.push({ g, kind, key, field: FIELD_KINDS[onCell.replace(/^every /, '')] }); continue }
      if (kind === 'record') { for (const key of ticked(what)) claims.push({ g, kind, key, group: ticked(onCell)[0] }); continue }
      const records = recordsNamed(contract, onCell)
      if (!records) { out.push(`${g}: a row the page cannot read: ${onCell}`); continue }
      for (const key of ticked(what)) claims.push({ g, kind, key, records, also: also ? [also[1]] : [] })
    }
  }
  // each claim is the model's: what the list of every group sends and the list without g does not
  for (const c of claims) {
    const mWithout = expected(contract, without(c.g))
    if (c.kind === 'record') {
      const r = contract.records.find(x => x.name === c.key)
      if (!r || r.group !== c.group || !sendsIn(mAll, r) || sendsIn(mWithout, r)) out.push(`${c.g}: the page says it adds the record ${c.key} to ${c.group}, and the model does not`)
    } else if (c.kind === 'resource') {
      if (!(mAll.resource[c.service] ?? []).includes(c.key) || (mWithout.resource[c.service] ?? []).includes(c.key)) out.push(`${c.g}: the page says it adds ${c.key} to ${c.service}'s resource, and the model does not`)
    } else if (c.kind === 'field') {
      if (mAll.cleared[c.field].includes(c.key) || !mWithout.cleared[c.field].includes(c.key)) out.push(`${c.g}: the page says it adds the field ${c.key}, and the model does not`)
    } else {
      for (const r of c.records) {
        const has = m => (c.kind === 'whole' ? sendsIn(m, r) && sendsIn(m, r).keys.includes(c.key) && !sendsIn(m, r).masked.includes(c.key) : sendsIn(m, r)?.keys.includes(c.key))
        const base = closedOf([r.group, ...(r.needs ?? []), c.g])
        if (!has(mAll) || has(mWithout) || !sendsIn(mWithout, r)) out.push(`${c.g}: the page says it adds ${c.key}${c.kind === 'whole' ? ' whole' : ''} to ${r.name}, and the model does not`)
        else if (has(expected(contract, base)) !== !c.also.length || (c.also.length && !has(expected(contract, closedOf([...base, ...c.also]))))) out.push(`${c.g}: ${c.key} on ${r.name} waits for ${c.also.length ? 'other groups than the page says' : 'another group, and the page does not say'}`)
        else if (c.also.length) {
          // the group named is the least that brings it: not one whose needs bring in the group it waits for
          const least = closedOf(c.also).filter(h => !c.also.includes(h) && !base.includes(h) && has(expected(contract, closedOf([...base, h]))))
          if (least.length) out.push(`${c.g}: ${c.key} on ${r.name} waits for ${least.join(', ')}, which the page names through ${c.also.join(', ')}`)
        }
      }
    }
  }
  // every key, record, resource key and field the list of every group sends is in some row
  for (const r of contract.records) {
    const a = sendsIn(mAll, r)
    if (!a) continue
    const mine = own.get(`${r.service} ${r.name}`) ?? []
    for (const key of a.keys.filter(k => !mine.includes(k))) if (!claims.some(c => c.kind === 'key' && c.key === key && c.records.includes(r))) out.push(`${r.name}: ${key} goes, and no group says it adds it`)
    const mineMasked = sendsIn(expected(contract, closedOf([r.group, ...(r.needs ?? [])])), r)?.masked ?? []
    for (const key of mineMasked.filter(k => !a.masked.includes(k))) if (!claims.some(c => c.kind === 'whole' && c.key === key && c.records.includes(r))) out.push(`${r.name}: ${key} goes whole, and no group says so`)
    for (const g of closedOf([r.group, ...(r.needs ?? [])]).filter(h => h !== r.group)) if (!sendsIn(expected(contract, without(g)), r) && !claims.some(c => c.kind === 'record' && c.g === g && c.key === r.name)) out.push(`${r.name}: it needs ${g}, and ${g} does not say it adds it`)
  }
  const every = partOf(text, 'Outside the groups') ?? []
  const tables = [[]]
  for (const l of every) if (l.startsWith('|')) tables.at(-1).push(l); else if (tables.at(-1).length) tables.push([])
  const always = rowsOf(tables[0] ?? [])
  const never = rowsOf(tables[1] ?? [])
  for (const [svc, keys] of Object.entries(mAll.resource)) for (const key of keys) {
    if (!always.some(([w, on]) => w.startsWith('resource ') && ticked(w).includes(key) && on === `\`${svc}\``) && !claims.some(c => c.kind === 'resource' && c.key === key && c.service === svc)) out.push(`${svc}: resource ${key} goes, and no row says so`)
  }
  for (const [kind, fields] of Object.entries(contract.fields)) for (const { field } of fields) {
    const on = `every ${Object.keys(FIELD_KINDS).find(k => FIELD_KINDS[k] === kind)}`
    const inAlways = always.some(([w, o]) => w.startsWith('field ') && ticked(w).includes(field) && o === on)
    const inNever = never.some(([w, o]) => w.startsWith('field ') && ticked(w).includes(field) && o === on)
    if (inAlways && expected(contract, []).cleared[kind].includes(field)) out.push(`${kind}: the page says ${field} goes in every list, and it does not`)
    if (inNever && !mAll.cleared[kind].includes(field)) out.push(`${kind}: the page says ${field} goes in no list, and it does`)
    if (!inAlways && !inNever && !claims.some(c => c.kind === 'field' && c.key === field && c.field === kind)) out.push(`${kind}: no row says when ${field} goes`)
  }
  return out
}

test('the page is what the generator makes of the contract and the map, byte for byte, and written again it changes nothing', () => {
  assert.deepEqual(pageWrong(SHIPPED), [])
  const dir = mkdtempSync(join(tmpdir(), 'what-leaves-'))
  try {
    const to = join(dir, 'page.md')
    const run = () => spawnSync(process.execPath, [join(ROOT, 'scripts', 'what-leaves.mjs'), '--to', to], { encoding: 'utf8' })
    const first = run()
    assert.equal(first.status, 0, first.stderr)
    assert.match(first.stdout, /: written\n$/)
    assert.equal(readFileSync(to, 'utf8'), SHIPPED)
    // valid: the generator run again changes nothing
    const second = run()
    assert.equal(second.status, 0, second.stderr)
    assert.match(second.stdout, /: unchanged\n$/)
    assert.equal(readFileSync(to, 'utf8'), SHIPPED)
    // a word that is no option, or --to with no file, is refused with the usage line
    for (const args of [['--check'], ['--to'], ['--to', to, 'x']]) {
      const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'what-leaves.mjs'), ...args], { encoding: 'utf8' })
      assert.deepEqual([r.status, r.stderr], [2, 'usage: node scripts/what-leaves.mjs [--to <file>]\n'], args.join(' '))
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  // planted, each alone: one cell changed by hand; a row dropped; the note that says it is written
  // dropped; the contract changed under the page (a group's line); the map changed under it
  const usageRow = SHIPPED.split('\n').find(l => l.startsWith('| `usage` |'))
  assert.deepEqual(pageWrong(SHIPPED.replace('| `usage` | running totals', '| `usage` | the running totals')), [`line ${SHIPPED.split('\n').indexOf(usageRow) + 1}: ${usageRow.replace('| `usage` | running totals', '| `usage` | the running totals')}`])
  assert.equal(pageWrong(SHIPPED.replace(`${usageRow}\n`, '')).length, 1)
  assert.equal(pageWrong(SHIPPED.replace(/<!--.*-->\n/, '')).length, 1)
  const contract = structuredClone(CONTRACT)
  contract.groups.find(g => g.name === 'tools').line = 'each tool call'
  assert.match(pageWrong(SHIPPED, contract)[0], /^line \d+: \| `tools` \| each tool call: which tool/)
  assert.match(pageWrong(SHIPPED, CONTRACT, { ...PANEL_NEEDS, 'skyggn-usage/Big writes': { and: ['requests', 'detail'] } })[0], /^line \d+: \| `detail` \|/)
  // the contract changed under the page: a key added to a record changes its row
  const more = structuredClone(CONTRACT)
  more.records.find(r => r.name === 'task').attributes.push({ key: 'task_rank', type: 'int', class: 'number', place: 'record', meaning: 'made up' })
  assert.match(pageWrong(SHIPPED, more)[0], /^line \d+: \| `task`, a log of `skyggn` \|/)
})

test('every record and key the model sends is in the page\'s sections of each group, with its least list, the values that hold it back and its masks', () => {
  assert.deepEqual(sectionsWrong(SHIPPED), [])
  const row = name => SHIPPED.split('\n').find(l => l.startsWith(`| \`${name}\`, a `))
  // planted, each alone, each failing in its own words: a key dropped from a record's row; a key
  // dropped from what a group adds; a record's need not shown (commit.count with sessions, the
  // tool span with prompts, a tool result's ask); a mask not marked
  const convo = SHIPPED.replace('| `gen_ai.conversation.id`, with `agents` too |', '| `gen_ai.conversation.id` |')
  for (const [planted, want] of [
    [SHIPPED.replace(row('task'), row('task').replace('`task_id`, ', '')), ['agents: task: task_id goes, and the page does not say', 'task: task_id goes, and no group says it adds it']],
    [SHIPPED.replace('| `parent_agent_id` | `api_request`, ', '| `parent_agent_id` | '), ['api_request: parent_agent_id goes, and no group says it adds it']],
    [SHIPPED.replace(row('claude_code.commit.count'), row('claude_code.commit.count').replace('| `sessions`, `detail` |', '| `detail` |')), ['detail: claude_code.commit.count goes with detail, a list that does not send it', 'claude_code.commit.count: session.id goes, and no group says it adds it']],
    [SHIPPED.replace(row('tool_result'), row('tool_result').replace(/; with `prompts` too when [^|]*\|/, ' |')), ['tools: tool_result: tool_name as AskUserQuestion or ExitPlanMode holds it back, and the page does not say']],
    [SHIPPED.replace(row('tool_result'), row('tool_result').replace('with `prompts` too', 'with `prompts`, `detail` too')), ['tools: tool_result: tool_name as AskUserQuestion or ExitPlanMode needs other groups than prompts, detail']],
    [SHIPPED.replace(row('api_request'), row('api_request').replace('`model` (arn mask)', '`model`')), ['requests: api_request: model goes with its arn mask, and the page marks no mask']],
    [SHIPPED.replace(row('tool_result'), row('tool_result').replace('`tool_name` (tool mask)', '`tool_name`')), ['tools: tool_result: tool_name goes with its tool mask, and the page marks no mask']],
    [SHIPPED.replace(row('agent'), row('agent').replace('`state`', '`state` (tool mask)')), ['agents: agent: state goes whole, and the page marks its tool mask']],
    [convo, ['claude_code.interaction', 'claude_code.llm_request', 'claude_code.tool', 'claude_code.tool.blocked_on_user', 'claude_code.tool.execution'].map(r => `sessions: gen_ai.conversation.id on ${r} waits for another group, and the page does not say`)],
    // the conversation id waits for sessions; usage brings sessions in only through its needs
    [SHIPPED.replace('| `gen_ai.conversation.id`, with `sessions` too |', '| `gen_ai.conversation.id`, with `usage` too |'), ['claude_code.interaction', 'claude_code.llm_request', 'claude_code.tool', 'claude_code.tool.blocked_on_user', 'claude_code.tool.execution'].map(r => `agents: gen_ai.conversation.id on ${r} waits for sessions, which the page names through usage`)],
    [SHIPPED.replace('| field `span_id`, `trace_id` | every log |\n', ''), ['logs: no row says when trace_id goes', 'logs: no row says when span_id goes']],
    [SHIPPED.replace('| field `links`, `trace_state` | every span |', '| field `links`, `trace_state`, `trace_id` | every span |'), ['traces: the page says trace_id goes in no list, and it does']],
  ]) {
    assert.notEqual(planted, SHIPPED)
    assert.deepEqual(sectionsWrong(planted), want)
  }
  // planted: the tool span's need of prompts not shown; a group's need shown where the model has none;
  // a section renamed: the first words of each
  const tool = sectionsWrong(SHIPPED.replace(row('claude_code.tool'), row('claude_code.tool').replace('| `tools`, `prompts` |', '| `tools` |')))
  assert.equal(tool[0], 'tools: claude_code.tool goes with tools, a list that does not send it')
  const task = sectionsWrong(SHIPPED.replace(row('task'), row('task').replace('| `agents` |', '| `sessions`, `agents` |')))
  assert.equal(task[0], 'agents: task goes with sessions, agents, but sessions is not needed')
  assert.match(sectionsWrong(SHIPPED.replace('### `machine`', '### `machines`'))[0], /^the sections are usage, .*, machines, names, not the contract's groups in its order$/)
  // the contract changed under the page: a key added to a record, unshown
  const more = structuredClone(CONTRACT)
  more.records.find(r => r.name === 'task').attributes.push({ key: 'task_rank', type: 'int', class: 'number', place: 'record', meaning: 'made up' })
  assert.deepEqual(sectionsWrong(SHIPPED, more), ['agents: task: task_rank goes, and the page does not say', 'task: task_rank goes, and no group says it adds it'])
  // valid: the page the generator makes of that contract
  assert.deepEqual(sectionsWrong(whatLeaves(more, PANEL_NEEDS), more), [])
  // valid: a key that waits for a group with needs of its own (usage, which brings sessions) is said
  // with usage, the group it waits for, and the page the generator makes of it passes
  const viaUsage = structuredClone(CONTRACT)
  viaUsage.records.find(r => r.name === 'task').attributes.push({ key: 'task_cost', type: 'double', class: 'number', place: 'usage+agents', meaning: 'made up', reason: 'made up' })
  const usagePage = whatLeaves(viaUsage, PANEL_NEEDS)
  assert.ok(usagePage.includes('| `task_cost`, with `usage` too |'), 'task_cost with usage')
  assert.deepEqual(sectionsWrong(usagePage, viaUsage), [])
})

test('every sentence of the page that says never, always, every, none, only, nothing or no list, group, panel or remote begins as an entry of PROOFS, and every test that entry names is there', () => {
  assert.deepEqual(proofsWrong(SHIPPED), [])
  assert.ok(Object.keys(PROOFS).length >= 15, `${Object.keys(PROOFS).length} entries`)
  assert.ok(sentencesOf(SHIPPED).filter(x => ABSOLUTE.test(x)).length >= 12, 'the page\'s absolutes are read')
  // planted, each alone and in another case: an absolute with no entry
  for (const said of ['Nothing leaves.', 'It is NEVER sent.', 'Every key goes.', 'Only usage goes.', 'None of it waits.', 'It always goes.']) {
    assert.deepEqual(proofsWrong(`${SHIPPED}\n${said}\n`), [`no proof: ${said}`], said)
  }
  // planted: an absolute spelled no list, no group, no panel or no remote
  for (const said of ['No group carries it.', 'It is read by no panel.', 'No remote gets it.', 'no lists hold it.']) assert.deepEqual(proofsWrong(`${SHIPPED}\n${said}\n`), [`no proof: ${said}`], said)
  // planted: the page's own sentences, each with its entry taken out of the map: it has no proof
  const noList = sentencesOf(SHIPPED).find(x => x.startsWith('No list sends these'))
  assert.ok(noList, 'the page says No list sends these')
  const { 'no list sends': gone, ...without } = PROOFS
  assert.ok(gone)
  assert.deepEqual(proofsWrong(SHIPPED, without), [`no proof: ${noList}`])
  for (const [id, p] of Object.entries(PROOFS)) {
    const { [id]: _, ...rest } = PROOFS
    const said = sentencesOf(SHIPPED).find(x => x.startsWith(p.begins))
    assert.deepEqual(proofsWrong(SHIPPED, rest), ABSOLUTE.test(said) ? [`no proof: ${said}`] : [], id)
  }
  // planted: a test its spec does not hold; a spec that is not there; this file's own test misnamed; an entry with no test
  const swapTitle = (id, file, from, to) => ({ ...PROOFS, [id]: { ...PROOFS[id], specs: { ...PROOFS[id].specs, [file]: PROOFS[id].specs[file].map(t => (t === from ? to : t)) } } })
  assert.deepEqual(proofsWrong(SHIPPED, swapTitle('share none', 'grafana', 'share shows the list and what goes', 'share shows nothing')), ['share none: scripts/specs/grafana.spec.mjs has no test "share shows nothing"'])
  const { 'grafana-contract': contractTitles, ...otherSpecs } = PROOFS['spans need prompts'].specs
  assert.deepEqual(proofsWrong(SHIPPED, { ...PROOFS, 'spans need prompts': { ...PROOFS['spans need prompts'], specs: { ...otherSpecs, 'grafana-places': contractTitles } } }), ['spans need prompts: no such spec: scripts/specs/grafana-places.spec.mjs'])
  assert.deepEqual(proofsWrong(SHIPPED, swapTitle('every key here', 'what-leaves', 'every record and key the model sends', 'every record the model sends twice')), ['every key here: scripts/specs/what-leaves.spec.mjs has no test "every record the model sends twice"'])
  assert.deepEqual(proofsWrong(SHIPPED, { ...PROOFS, 'share none': { ...PROOFS['share none'], specs: {} } }), ['share none: names no test'])
  // planted: an entry that begins no sentence of the page, and one that begins two
  assert.deepEqual(proofsWrong(SHIPPED, { ...PROOFS, 'made up': { begins: 'Every made-up key', specs: { 'what-leaves': ['every record and key the model sends'] } } }), ['made up: begins no sentence of the page: Every made-up key'])
  assert.deepEqual(proofsWrong(`${SHIPPED}\nNo list sends these either.\n`), ['no list sends: begins 2 sentences of the page: No list sends these'])
  // planted: a spec named on the page, as the page once named each
  assert.deepEqual(proofsWrong(SHIPPED.replace('No list sends these:', 'No list sends these (`scripts/specs/what-leaves.spec.mjs`: "every record and key the model sends"):')), ['a spec named on the page: No list sends these (`scripts/specs/what-leaves.spec.mjs`: "every record and key the model sends"):'])
  // valid: a sentence with no absolute, a row of a table; no in another sense (no other key, a list of none is a row,
  // no record of its own)
  for (const said of ['A key goes when its place lets it.', '| `x` | never |', 'It has no records of its own.', 'A key with no listed place.']) assert.deepEqual(proofsWrong(`${SHIPPED}\n${said}\n`), [], said)
})

test('the page says the three principles, a row for each group in the contract\'s order with its own line, what any group shows besides, and the mark skyggn sets', () => {
  const rows = partOf(SHIPPED, 'The groups').filter(l => /^\| `[a-z]+` \|/.test(l))
  assert.deepEqual(rows.map(l => l.match(/^\| `([a-z]+)`/)[1]), CONTRACT.groups.map(g => g.name))
  const readBy = {}
  for (const g of CONTRACT.groups) {
    const cells = rows.find(l => l.startsWith(`| \`${g.name}\` |`)).slice(2, -2).split(' | ')
    assert.equal(cells.length, 3, g.name)
    assert.equal(cells[1], g.line, g.name)
    // a group no dashboard reads says no, as the question at a first start --to does; a drawn one
    // says whether a panel needs it to draw or reads it to show more alone
    assert.equal(cells[2] === 'no', !g.drawn, g.name)
    readBy[g.name] = cells[2]
  }
  assert.deepEqual(readBy, { usage: 'to draw', sessions: 'to draw', requests: 'to draw', agents: 'to draw', tools: 'to draw', prompts: 'to draw', productivity: 'no', detail: 'no', machine: 'to draw', names: 'to show more' })
  // planted: the map changed under the page, names needed to draw by a panel: its row is the first
  // line that differs, and the page made of that map says to draw there
  const drawsNames = { ...PANEL_NEEDS, 'skyggn-overview/Tools': { and: ['tools', 'names'] } }
  assert.match(pageWrong(SHIPPED, CONTRACT, drawsNames)[0], /^line \d+: \| `names` \| .* \| to show more \|$/)
  assert.ok(whatLeaves(CONTRACT, drawsNames).split('\n').some(l => /^\| `names` \| .* \| to draw \|$/.test(l)))
  // the groups that need the same groups are said once, in the command's own words; groups that
  // need others are each said apart
  assert.ok(SHIPPED.includes(`Usage and productivity need sessions: their totals add up per session. ${listRefusal(CONTRACT, ['names']).replace(/^n/, 'N')}.\n`))
  const apart = structuredClone(CONTRACT)
  apart.needs.productivity = ['sessions', 'requests']
  assert.ok(whatLeaves(apart, PANEL_NEEDS).includes(`${listRefusal(apart, ['usage']).replace(/^u/, 'U')}. ${listRefusal(apart, ['productivity']).replace(/^p/, 'P')}. Names alone`))
  for (const words of ['1. **Nothing leaves until you pick.**', '2. **You are asked once, and an unattended start keeps your choice.**', '3. **Identity and words never go.**',
    'Any group with records shows when you worked', "- The session id, in `sessions`, is Claude Code's own id for the session.\n",
    'the gap between one request\'s end and the next one\'s start shows how long each tool call, its permission wait and an answer to a question took',
    "What each group sends is this version's: a newer skyggn can add a record or a key to a group you picked.",
    "makes the records a person's on a remote that others share",
    "- A key marked (arn mask): a model named by a cloud provider's resource name (a value that begins `arn:`) goes as what follows its last slash, so the account number before it does not go",
    "on every resource it sends, and never in the local stores. The overview's **Groups sent** reads it."]) assert.ok(SHIPPED.includes(words), words)
  // the page links no list of open items, and says nothing of what a remote does with the mark
  assert.doesNotMatch(SHIPPED, /not-checked|still-to-do|target_info|Anthropic/)
  // the item that reads the tables names the record tables' own column for a record's least list
  const listColumn = SHIPPED.split('\n').find(l => l.startsWith('| record | ')).split(' | ')[1]
  assert.ok(partOf(SHIPPED, 'What each group sends').some(l => l.startsWith('- A record goes when ') && l.includes(`(its "${listColumn}" cell, the least list that sends it)`)), listColumn)
  // the mark's key and the label's are the contract's
  assert.ok(SHIPPED.includes(`skyggn sets \`${CONTRACT.mark.key}\`, the groups in the contract's order joined by commas`))
  assert.ok(SHIPPED.includes(`sent as \`${CONTRACT.label.key}\``))
  // the sections, in order
  assert.deepEqual(SHIPPED.split('\n').filter(l => l.startsWith('## ')), ['## Three principles', '## The groups', '## What each group sends', '## Outside the groups', '## What any group shows besides', '## What each panel needs'])
})

// Where the table of what each panel needs, read back, is not the map: a panel or picker in no row
// or in two, one the map does not hold, or one whose row says another need than its tail.
function panelsWrong(text, needs = PANEL_NEEDS) {
  const out = []
  const seen = new Map()
  for (const [board, titles, draw, more] of rowsOf(partOf(text, 'What each panel needs') ?? []).filter(c => c[0] !== 'dashboard')) {
    for (const title of titles.split('; ')) {
      const id = `${board}/${title}`
      const said = `Needs: ${draw}.${more === 'none' ? '' : ` More with ${more}.`}`
      if (seen.has(id)) out.push(`${id}: in two rows`)
      seen.set(id, said)
      if (!needs[id]) out.push(`${id}: not in the map`)
      else if (needsText(needs[id], CONTRACT) !== said) out.push(`${id}: the page says ${said} where the map says ${needsText(needs[id], CONTRACT)}`)
    }
  }
  for (const id of Object.keys(needs)) if (!seen.has(id)) out.push(`${id}: in no row`)
  return out
}

test('the table of what each panel needs holds every panel and picker of the map once, each with its own need', () => {
  assert.deepEqual(panelsWrong(SHIPPED), [])
  assert.ok(rowsOf(partOf(SHIPPED, 'What each panel needs')).length < Object.keys(PANEL_NEEDS).length / 2, 'the panels of one dashboard with one need share a row')
  // planted, each alone: a panel dropped from its row; a panel moved to a row of another need; a
  // panel named twice; a title the map does not hold; a row's more taken off
  const row = SHIPPED.split('\n').find(l => l.startsWith('| skyggn-usage | Cost at API prices; '))
  for (const [planted, want] of [
    [SHIPPED.replace(row, row.replace('Big writes; ', '')), ['skyggn-usage/Big writes: in no row']],
    [SHIPPED.replace(row, row.replace('Big writes; ', 'Big writes; Workflows; ')), ['skyggn-usage/Workflows: the page says Needs: requests. where the map says Needs: agents.', 'skyggn-usage/Workflows: in two rows']],
    [SHIPPED.replace(row, row.replace('Big writes; ', 'Big writes; Big writes; ')), ['skyggn-usage/Big writes: in two rows']],
    [SHIPPED.replace(row, row.replace('Big writes; ', 'Big reads; ')), ['skyggn-usage/Big reads: not in the map', 'skyggn-usage/Big writes: in no row']],
    [SHIPPED.replace('| skyggn-usage | In the figures | requests | sessions |', '| skyggn-usage | In the figures | requests | none |'), ['skyggn-usage/In the figures: the page says Needs: requests. where the map says Needs: requests. More with sessions.']],
  ]) {
    assert.notEqual(planted, SHIPPED)
    assert.deepEqual(panelsWrong(planted), want)
  }
  // valid: the page the generator makes of a map with a panel's need changed
  const moved = { ...PANEL_NEEDS, 'skyggn-usage/Big writes': { and: ['requests'], more: ['agents'] } }
  assert.deepEqual(panelsWrong(whatLeaves(CONTRACT, moved), moved), [])
})

// The command's own help says what the page says share does.
// The options a line of help gives between a form and what it does, such as [--yes], are its own.
const SHARE_HELP = /share alone shows it, share <groups>(?: \[--[a-z]+\])* sets it, share none sends nothing/
const helpWrong = help => (SHARE_HELP.test(help) ? [] : ['the help does not say: share alone shows it, share <groups> sets it, share none sends nothing'])

test('what the page says of share is what the command\'s help says', () => {
  const help = readFileSync(join(ROOT, 'scripts', 'grafana.mjs'), 'utf8')
  assert.deepEqual(helpWrong(help), [])
  assert.ok(SHIPPED.includes('`share` alone shows the list, `share <groups>` sets it, `share none` sends nothing'))
  // planted: the help saying it otherwise, three ways
  const line = help.match(SHARE_HELP)[0]
  for (const [from, other] of [['share none sends nothing', 'share none turns all off'], ['share none sends nothing', 'share none sends none'], ['share alone shows it', 'share alone lists it'], [' sets it', ' adds it']]) {
    assert.equal(helpWrong(help.replace(line, line.replace(from, other))).length, 1, other)
  }
  // valid: the line with no option, and with one
  for (const valid of ['share alone shows it, share <groups> sets it, share none sends nothing', 'share alone shows it, share <groups> [--yes] sets it, share none sends nothing']) assert.deepEqual(helpWrong(valid), [], valid)
})

test('readsOf reads the dashboard files by v2\'s own keys: every panel with a query and every query picker, each need the map\'s', () => {
  const boards = loadBoards(ROOT)
  const entries = readsOf(boards, [], CONTRACT)
  // counted off the files themselves, not through the reader: each element with a query, each query variable
  const files = boards.map(b => JSON.parse(readFileSync(join(ROOT, 'grafana', 'dashboards', b.file), 'utf8')))
  const panels = files.flatMap(f => Object.values(f.spec.elements).filter(e => e.spec.data?.spec?.queries?.length))
  const pickers = files.flatMap(f => (f.spec.variables ?? []).filter(v => v.kind === 'QueryVariable'))
  assert.equal(entries.filter(e => e.kind === 'panel').length, panels.length)
  assert.equal(entries.filter(e => e.kind === 'variable').length, pickers.length)
  assert.ok(panels.length > 60 && pickers.length === 6, `${panels.length} panels, ${pickers.length} pickers`)
  // each read whole: no name it cannot place, and the need the map holds for it, by its id
  assert.deepEqual(entries.filter(e => e.unknown.length).map(e => `${e.id}: ${e.unknown.join(', ')}`), [])
  assert.deepEqual(Object.fromEntries(entries.map(e => [e.id, e.need])), PANEL_NEEDS)
})
