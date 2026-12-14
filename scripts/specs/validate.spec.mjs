import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { hooksOf, judgeWarnings, warningsOf } from '../lib/validate.mjs'

// One mod's registrations as two engine builds print them. The later build adds notes.
const HOOKS = 'session.start, tool.call, classic.Stop, command.run{command=skyggn}, command.run{command=skyggn-clear}, ui.render{component=AbovePrompt}'
const PANE = 'ui.render{component=Pane, requestId=skyggn}'
const NOTE = ' (default matcher key: plugin)'
const EARLIER = `Validating hooks: /repo/hooks/hooks.json\n\n  ❯ ./register.tsx hooks: ${HOOKS}, ${PANE}\n  ❯ ./register.tsx answers its own command: command.run{command=skyggn}\n`
const LATER = `Validating hooks: /repo/hooks/hooks.json\n\n  ❯ ./register.tsx hooks: ${HOOKS}${NOTE}, ${PANE}${NOTE}\n  ❯ ./register.tsx answers its own command: command.run{command=skyggn}\n`

test('each hook is one entry, and a comma inside a matcher does not split it', () => {
  assert.deepEqual(hooksOf(EARLIER), [
    'classic.Stop', 'command.run{command=skyggn-clear}', 'command.run{command=skyggn}', 'session.start', 'tool.call',
    'ui.render{component=AbovePrompt}', 'ui.render{component=Pane, requestId=skyggn}',
  ])
})

test('a build that adds notes gives the same list', () => {
  assert.deepEqual(hooksOf(LATER), hooksOf(EARLIER))
  assert.equal(hooksOf(LATER).some(hook => hook.includes('default matcher')), false)
})

test('only the line that lists the hooks is read', () => {
  assert.deepEqual(hooksOf('Validating hooks: /repo/hooks/hooks.json\n  ❯ ./register.tsx calls: $.ui.open, $.ui.toast (via perform)\n'), [])
  assert.deepEqual(hooksOf(''), [])
})

test('a second module adds its hooks to the list', () => {
  assert.deepEqual(hooksOf('  ❯ ./register.tsx hooks: tool.call\n  ❯ ./more.ts hooks: agent.spawn, tool.call\n'), ['agent.spawn', 'tool.call', 'tool.call'])
})

test('colored output reads the same', () => {
  assert.deepEqual(hooksOf('  \u001b[2m❯\u001b[0m ./register.tsx hooks: \u001b[36mtool.call\u001b[0m, agent.spawn\n'), ['agent.spawn', 'tool.call'])
})

test('the approved list is kept in the order the check sorts by, so a diff shows only what changed', () => {
  const approved = readFileSync(new URL('../../tests/allowed-hooks.txt', import.meta.url), 'utf8').trimEnd().split('\n')
  assert.deepEqual(approved, [...approved].sort())
  assert.equal(new Set(approved).size, approved.length)
})

// The report of `claude plugin validate --json mod/.claude-plugin/plugin.json` as the tested builds give it, cut to what the
// warnings are read from, its top keys in their order. ROOT stands for the plugin's folder, mod/. The earlier build (2.1.318) has no hosts, no module's uses and
// nothing of what the mod provides or runs; the later (2.1.335 and on) adds them all, and its hosts are not declared.
const ROOT = '/repo'
const CATCHES = ['tool.call', 'prompt.submit', 'classic.Stop', 'agent.spawn'].map(hook => ({ module: './register.tsx', pattern: hook, hook, hasCatch: false }))
const ICON = { code: 'ICON_MISSING', title: 'No icon', severity: 'warning', blocking: false, file: '.claude-plugin/plugin.json', field: 'icon', message: 'No icon found in the plugin.' }
const ROOTED = 'CLAUDE.md at the plugin root is not loaded as project context. To ship context with your plugin, use a skill (skills/<name>/SKILL.md) instead.'
const PROVIDES = { modules: [{ path: 'hooks/register.tsx' }], hooks: [], mcpServers: [], lspServers: [], monitors: [], skills: [], commands: [], agents: [], outputStyles: [], themes: [], workflows: [], bin: [] }
const RUNS = { mcpServerEnv: [], mcpHeadersHelpers: [], mcpBundlesNotListed: [], lspServerEnv: [], skillHooks: [], inlineShell: [], subagentStatusLine: [], optionDefaults: [] }
const report = later => ({
  success: true,
  strict: false,
  target: `${ROOT}/.claude-plugin/plugin.json`,
  manifest: { file: `${ROOT}/.claude-plugin/plugin.json`, type: 'plugin', errors: [], warnings: [], notes: ['types ./types/index.d.ts declares on $: nothing'], gatingHooks: [], ...(later ? { wasm: [], modules: [] } : {}) },
  contents: [
    { file: `${ROOT}/hooks/hooks.json`, type: 'hooks', errors: [], warnings: [], notes: ['./register.tsx hooks: tool.call'], gatingHooks: CATCHES, ...(later ? { wasm: [], modules: [{ module: './register.tsx', uses: { events: ['tool.call'], calls: ['ui.toast'] } }] } : {}) },
  ],
  ...(later ? {
    provides: structuredClone(PROVIDES),
    hosts: { named: [], unread: ['process', 'url'].map(reason => ({ kind: 'modules', name: 'hooks/register.tsx', reason })), declared: { plugin: false, servers: [] } },
    runs: structuredClone(RUNS),
  } : {}),
  advice: [{ file: `${ROOT}/README.md`, message: 'This README has no line that installs "skyggn" from a marketplace.' }],
  directory: { findings: [ICON], undecided: [], incomplete: true, failure: null, notes: ['hooks/hooks.json names a hooks module.'] },
})
const KNOWN = readFileSync(new URL('../../tests/known-warnings.txt', import.meta.url), 'utf8')
const withAdded = (later, add, of = report) => {
  const it = structuredClone(of(later))
  add(it)
  return it
}

// The report of `claude plugin validate --json .claude-plugin/marketplace.json`, the same on each tested build but for
// the later's empty lists: no contents, nothing provided, no hosts, no directory.
const MARKET = `${ROOT}/.claude-plugin/marketplace.json`
const market = later => ({
  success: true,
  strict: false,
  target: MARKET,
  manifest: { file: MARKET, type: 'marketplace', errors: [], warnings: [], notes: [], gatingHooks: [], ...(later ? { wasm: [], modules: [] } : {}) },
  contents: [],
  ...(later ? { provides: null, hosts: null, runs: { ...structuredClone(RUNS), entries: [] } } : {}),
  advice: [],
  directory: null,
})

test('the warnings are read from the report\'s errors, warnings, gating hooks, hosts and directory findings, and nothing else is', () => {
  const earlier = [
    './register.tsx gating hook without .catch: tool.call', './register.tsx gating hook without .catch: prompt.submit',
    './register.tsx gating hook without .catch: classic.Stop', './register.tsx gating hook without .catch: agent.spawn',
    '.claude-plugin/plugin.json icon: No icon (ICON_MISSING)',
  ]
  assert.deepEqual(warningsOf(report(false)), earlier)
  assert.deepEqual(warningsOf(JSON.stringify(report(false))), earlier)
  assert.deepEqual(warningsOf(report(true)), [...earlier.slice(0, 4), 'Hosts not declared: hooks/register.tsx (process)', 'Hosts not declared: hooks/register.tsx (url)', earlier[4]])
  // Notes, a module's uses, the advice, a gating hook with a catch and declared hosts are not warnings.
  const quiet = withAdded(true, it => {
    it.contents[0].gatingHooks = CATCHES.map(hook => ({ ...hook, hasCatch: true }))
    it.hosts.declared.plugin = true
    it.directory.findings = []
  })
  assert.deepEqual(warningsOf(quiet), [])
})

test('each tested build\'s warnings are on the known list, and every line of the list is one of them', () => {
  for (const later of [false, true]) assert.deepEqual(judgeWarnings(warningsOf(report(later)), KNOWN).filter(w => !w.known), [], String(later))
  const used = new Set(judgeWarnings(warningsOf(report(true)), KNOWN).map(w => w.known))
  assert.deepEqual(KNOWN.trimEnd().split('\n').filter(line => !used.has(line)), [])
})

test('a new warning, an error, a fifth gating hook, one with a matcher or in another module, a new host, a new finding or a list this reader does not know is new, though the rest are known', () => {
  const more = withAdded(true, it => {
    // mod/ holds no CLAUDE.md, so a CLAUDE.md at its top gives new warnings, the root one among them
    it.contents.unshift({ file: `${ROOT}/CLAUDE.md`, type: 'plugin', errors: [], warnings: [{ path: 'commands', message: 'a command file with no description', code: null }, { path: 'root', message: ROOTED, code: null }], notes: [], gatingHooks: [] })
    it.manifest.errors.push({ path: 'name', message: 'name is missing', code: 'NAME_MISSING' })
    it.contents[1].gatingHooks.push({ module: './register.tsx', pattern: 'turn.step', hook: 'turn.step', hasCatch: false })
    it.contents[1].gatingHooks.push({ module: './register.tsx', pattern: 'tool.call{tool=Bash}', hook: 'tool.call{tool=Bash}', hasCatch: false })
    it.contents[1].gatingHooks.push({ module: './other.tsx', pattern: 'tool.call', hook: 'tool.call', hasCatch: false })
    it.hosts.named.push({ host: 'elsewhere.example', sources: [{ type: 'module', path: 'hooks/register.tsx' }] })
    it.hosts.unread.push({ kind: 'skills', name: 'skyggn:probe', reason: 'process' })
    it.directory.findings.push({ code: 'NO_README', title: 'No README', severity: 'warning', file: 'README.md' })
    it.contents[1].cautions = [{ path: 'hooks', message: 'a list a later build adds' }]
    it.directory.undecided.push('a check it could not decide')
    it.hosts.declared.servers.push({ name: 'probe', declared: false })
    it.contents[1].gatingHooks.push({ module: './register.tsx', pattern: 'tool.call', hook: 'tool.call', hasCatch: false })
    it.contents.push({ file: `${ROOT}/skills/a/CLAUDE.md`, type: 'plugin', errors: [], warnings: [{ path: 'root', message: ROOTED, code: null }], notes: [], gatingHooks: [] })
    it.contents[0].warnings.push({ path: 'root', message: `Something else. ${ROOTED}`, code: null })
    it.provides.skills.push({ path: 'skills/probe' })
    it.provides.modules.push({ path: 'hooks/other.tsx' })
    it.runs.inlineShell.push({ path: 'skills/probe/SKILL.md', message: 'a shell line' })
  })
  assert.deepEqual(judgeWarnings(warningsOf(more), KNOWN).filter(w => !w.known).map(w => w.warning), [
    '.claude-plugin/plugin.json: errors: name: name is missing (NAME_MISSING)',
    'CLAUDE.md: commands: a command file with no description',
    `CLAUDE.md: root: ${ROOTED}`,
    `CLAUDE.md: root: Something else. ${ROOTED}`,
    './register.tsx gating hook without .catch: turn.step',
    './register.tsx gating hook without .catch: tool.call{tool=Bash}',
    './other.tsx gating hook without .catch: tool.call',
    './register.tsx gating hook without .catch: tool.call',
    'hooks/hooks.json: cautions: hooks: a list a later build adds',
    `skills/a/CLAUDE.md: root: ${ROOTED}`,
    'Hosts not declared: elsewhere.example',
    'Hosts not declared: skyggn:probe (process)',
    'Hosts not declared for a server: probe',
    'README.md: No README (NO_README)',
    'directory undecided: a check it could not decide',
    'provides modules: hooks/other.tsx',
    'provides skills: skills/probe',
    'runs inlineShell: skills/probe/SKILL.md: a shell line',
  ])
})

test('the mod provides its one module and nothing else, and nothing runs beside it, whatever list a build adds', () => {
  const judgedNew = it => judgeWarnings(warningsOf(it), KNOWN).filter(w => !w.known).map(w => w.warning)
  assert.deepEqual(judgedNew(withAdded(true, it => { it.provides.modules = [] })), ['provides modules: hooks/register.tsx is missing'])
  assert.deepEqual(judgedNew(withAdded(true, it => { delete it.provides.modules })), ['provides modules: hooks/register.tsx is missing'])
  assert.deepEqual(judgedNew(withAdded(true, it => { it.provides.modules = [{ path: 'hooks/other.tsx' }] })), ['provides modules: hooks/other.tsx', 'provides modules: hooks/register.tsx is missing'])
  assert.deepEqual(judgedNew(withAdded(true, it => { it.provides.modules.push({ path: 'hooks/register.tsx' }) })), ['provides modules: hooks/register.tsx'])
  assert.deepEqual(judgedNew(withAdded(true, it => { it.provides.panels = ['a panel'] })), ['provides panels: a panel'])
  assert.deepEqual(judgedNew(withAdded(true, it => { it.runs.optionDefaults.push({ path: 'userConfig.palette', message: 'a default that runs' }) })), ['runs optionDefaults: userConfig.palette: a default that runs'])
  assert.deepEqual(judgedNew(withAdded(true, it => { it.runs.entries = ['an entry'] })), ['runs entries: an entry'])
  // The earlier build gives neither, and its warnings are its five alone.
  assert.equal(warningsOf(report(false)).length, 5)
})

test('a report whose top holds a key this reader does not know, or whose provides or runs is of another shape, is refused', () => {
  const refused = [
    withAdded(true, it => { it.warnings = [{ message: 'x' }] }),
    withAdded(false, it => { it.findings = [] }),
    withAdded(true, it => { it.provides = [] }),
    withAdded(true, it => { it.provides = null }),
    withAdded(true, it => { it.runs = null }),
    withAdded(true, it => { it.runs = ['x'] }),
    withAdded(true, it => { it.runs.inlineShell = {} }),
    withAdded(true, it => { it.provides.skills = 'skills/probe' }),
  ]
  for (const it of refused) assert.throws(() => warningsOf(it), /not a report/, JSON.stringify(it).slice(-120))
  // A new top key is named, so the reader can be taught it.
  assert.throws(() => warningsOf(withAdded(true, it => { it.warnings = [] })), /^Error: not a report this reader knows: its top holds warnings$/)
})

test('each report is held to its own manifest: the plugin\'s known warnings never pass a marketplace report, nor the other way round', () => {
  for (const later of [false, true]) {
    assert.throws(() => warningsOf(market(later)), /not a report of the plugin manifest/)
    assert.throws(() => warningsOf(report(later), 'marketplace'), /not a report of the marketplace manifest/)
    // the folder given in place of the file: its manifest is the marketplace's, and the plugin's results are among its contents
    assert.throws(() => warningsOf({ ...market(later), contents: report(later).contents }), /not a report of the plugin manifest/)
  }
})

test('the marketplace report of each tested build gives no warning, and any warning of it is new, named by its file', () => {
  for (const later of [false, true]) assert.deepEqual(warningsOf(market(later), 'marketplace'), [], String(later))
  // a marketplace provides nothing, so no module is missing from it
  assert.deepEqual(warningsOf(withAdded(true, it => { it.provides = { skills: [] } }, market), 'marketplace'), [])
  const more = withAdded(true, it => {
    it.manifest.warnings.push({ path: 'description', message: 'No marketplace description provided. Adding a description helps users understand what this marketplace offers', code: null })
    it.manifest.errors.push({ path: 'owner', message: 'Invalid input: expected object, received undefined', code: null })
    it.runs.entries.push({ path: 'plugins[0]', message: 'an entry that runs' })
    it.provides = { modules: [{ path: 'hooks/register.tsx' }], skills: [] }
  }, market)
  assert.deepEqual(judgeWarnings(warningsOf(more, 'marketplace'), '').filter(w => !w.known).map(w => w.warning), [
    '.claude-plugin/marketplace.json: errors: owner: Invalid input: expected object, received undefined',
    '.claude-plugin/marketplace.json: description: No marketplace description provided. Adding a description helps users understand what this marketplace offers',
    'provides modules: hooks/register.tsx',
    'runs entries: plugins[0]: an entry that runs',
  ])
  // a file validate cannot read: its runs are null, and its error is the warning
  const gone = withAdded(true, it => {
    it.success = false
    it.runs = null
    it.manifest.errors.push({ path: 'file', message: `File not found: ${MARKET}`, code: null })
  }, market)
  assert.deepEqual(warningsOf(gone, 'marketplace'), [`.claude-plugin/marketplace.json: errors: file: File not found: ${MARKET}`])
})

// scripts/validate-warnings.mjs on a report written to a file: its output and exit code.
function judgeFile(args, it) {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-validate-spec-'))
  try {
    const file = join(dir, 'report.json')
    writeFileSync(file, typeof it === 'string' ? it : JSON.stringify(it))
    const run = spawnSync(process.execPath, [fileURLToPath(new URL('../validate-warnings.mjs', import.meta.url)), ...args, file], { encoding: 'utf8' })
    return { code: run.status, out: run.stdout.trimEnd().split('\n').filter(Boolean) }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('validate-warnings.mjs holds the plugin report to the known list, and with --marketplace the marketplace report to none', () => {
  assert.equal(judgeFile([], report(true)).code, 0)
  const plain = judgeFile([], report(true))
  assert.equal(plain.out.length, 7)
  assert.deepEqual(judgeFile(['--marketplace'], market(true)), { code: 0, out: [] })
  // a warning on the plugin's known list is new in the marketplace's report
  const gating = withAdded(true, it => { it.contents.push({ file: `${ROOT}/hooks/hooks.json`, type: 'hooks', errors: [], warnings: [], notes: [], gatingHooks: [CATCHES[0]] }) }, market)
  assert.deepEqual(judgeFile(['--marketplace'], gating), { code: 1, out: ['new: ./register.tsx gating hook without .catch: tool.call'] })
  // a CLAUDE.md at the plugin's top is new in the plugin's report, since mod/ holds none
  const rooted = withAdded(true, it => { it.contents.unshift({ file: `${ROOT}/CLAUDE.md`, type: 'plugin', errors: [], warnings: [{ path: 'root', message: ROOTED, code: null }], notes: [], gatingHooks: [] }) })
  assert.deepEqual(judgeFile([], rooted), { code: 1, out: [`new: CLAUDE.md: root: ${ROOTED}`, ...plain.out] })
  // a report of the other file, or of another shape, is unread: exit 2
  assert.equal(judgeFile([], market(true)).code, 2)
  assert.equal(judgeFile(['--marketplace'], report(true)).code, 2)
  assert.deepEqual(judgeFile(['--marketplace'], withAdded(true, it => { it.warnings = [] }, market)), { code: 2, out: ['unread: not a report this reader knows: its top holds warnings'] })
  assert.equal(judgeFile(['--marketplace'], '').code, 2)
})

test('a report of another shape is refused, never read as one with no warnings: the text validate prints among them', () => {
  const text = 'Validating plugin: /repo/CLAUDE.md\n\n⚠ Found 1 warning:\n\n  > root: CLAUDE.md at the plugin root is not loaded as project context.\n'
  for (const other of [text, '{}', '{"manifest":{}}', '{"contents":[]}', '{"manifest":[],"contents":[]}', 'null', '']) assert.throws(() => warningsOf(other), String(other).slice(0, 30))
  // A list of a file given as something else is refused too.
  assert.throws(() => warningsOf(withAdded(true, it => { it.contents[0].warnings = { a: { message: 'x' } } })), /hooks\/hooks\.json holds warnings as no list/)
})

test('CI validates each file by its path, and reads the warnings from the reports as data, which no terminal changes', () => {
  // the head of a run, scripts/ci/head.sh, holds the lines at its top level
  const ci = readFileSync(new URL('../ci/head.sh', import.meta.url), 'utf8')
  // mod/'s manifest first: it is the one an install ships, so its report gives the lists and the warnings.
  // The root's, which a clone loads, must pass too.
  const lines = [
    '"$CLAUDE" plugin validate mod/.claude-plugin/plugin.json > .ci/validate.log 2>&1; VALIDATED=$?',
    '"$CLAUDE" plugin validate .claude-plugin/plugin.json > .ci/validate-root.log 2>&1 || VALIDATED=1',
    '"$CLAUDE" plugin validate --json .claude-plugin/marketplace.json > .ci/marketplace.json 2> .ci/marketplace-json.err || VALIDATED=1',
    'node scripts/validate-warnings.mjs --marketplace .ci/marketplace.json > .ci/marketplace.txt || VALIDATED=1',
    "if [ \"$VALIDATED\" = 0 ]; then stage validate passed; else stage validate failed 'see .ci/validate.log, .ci/validate-root.log and .ci/marketplace.txt'; fi",
    '"$CLAUDE" plugin validate --json mod/.claude-plugin/plugin.json > .ci/validate.json 2> .ci/validate-json.err',
  ]
  const code = ci.split('\n').filter(line => !line.startsWith('#'))
  const at = code.indexOf(lines[0])
  assert.ok(at > 0, 'head.sh validates plugin.json by its path')
  assert.deepEqual(code.slice(at, at + lines.length), lines)
  assert.match(ci, /^if node scripts\/validate-warnings\.mjs \.ci\/validate\.json > \.ci\/warnings\.txt; then$/m)
  assert.equal(/validate-warnings\.mjs \.ci\/validate\.log/.test(ci), false)
  // the folder is never what validate is given: its report would be the marketplace file's
  assert.doesNotMatch(ci, /plugin validate (--json )?\.( |$)/m)
  // the stage is written once
  assert.equal(ci.match(/stage validate /g).length, 2)
  // the reports the lists and the warnings are read from are written once each, so no later line puts the
  // root's in mod/'s place: a redirect is counted with a space or none, a quote or none, ./ or none
  const writes = name => code.filter(line => new RegExp(`>\\s*["']?(\\./)?\\.ci/${name.replaceAll('.', '\\.')}(?![\\w.-])`).test(line)).length
  assert.equal(writes('validate.json'), 1)
  assert.equal(writes('validate.log'), 1)
  // from the block on, the lines that run claude are the block's own four
  assert.deepEqual(code.slice(at).filter(line => line.includes('CLAUDE')), lines.filter(line => line.includes('CLAUDE')))
})

test('the marketplace file lists the mod alone, from the repo\'s mod/ folder, under the name the install takes', () => {
  const plugin = JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8'))
  const file = JSON.parse(readFileSync(new URL('../../.claude-plugin/marketplace.json', import.meta.url), 'utf8'))
  // skyggn@skyggn: the plugin's name, then the marketplace's
  assert.equal(file.name, 'skyggn')
  assert.equal(typeof file.description, 'string')
  assert.ok(file.description.trim().length > 0 && !file.description.includes('\n'), 'a one-line description, else validate warns')
  assert.equal(typeof file.owner?.name, 'string')
  assert.equal(file.plugins.length, 1)
  const [entry] = file.plugins
  assert.equal(entry.name, plugin.name)
  assert.equal(entry.source, './mod')
  // plugin.json alone holds the version: an entry's version is ignored at install, and validate warns only when it differs
  assert.equal('version' in entry, false)
  assert.equal('version' in file, false)
  // the words a search of the marketplace finds the mod by
  assert.deepEqual(plugin.keywords, ['mod', 'agents', 'workflows', 'observability', 'grafana'])
})

test('the known list is kept sorted, one warning to a line', () => {
  const lines = KNOWN.trimEnd().split('\n')
  assert.deepEqual(lines, [...lines].sort())
  assert.equal(new Set(lines).size, lines.length)
  assert.equal(lines.some(line => !line.trim()), false)
})
