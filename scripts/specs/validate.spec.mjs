import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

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

// The report of `claude plugin validate --json` as the tested builds give it, cut to what the warnings are read from.
// The earlier build has no hosts and no module's uses; the later adds both, and its hosts are not declared.
const ROOT = '/repo'
const CATCHES = ['tool.call', 'prompt.submit', 'classic.Stop', 'agent.spawn'].map(hook => ({ module: './register.tsx', pattern: hook, hook, hasCatch: false }))
const ICON = { code: 'ICON_MISSING', title: 'No icon', severity: 'warning', blocking: false, file: '.claude-plugin/plugin.json', field: 'icon', message: 'No icon found in the plugin.' }
const ROOTED = 'CLAUDE.md at the plugin root is not loaded as project context. To ship context with your plugin, use a skill (skills/<name>/SKILL.md) instead.'
const report = later => ({
  success: true,
  target: `${ROOT}/.claude-plugin/plugin.json`,
  manifest: { file: `${ROOT}/.claude-plugin/plugin.json`, type: 'plugin', errors: [], warnings: [], notes: ['types ./types/index.d.ts declares on $: nothing'], gatingHooks: [], ...(later ? { wasm: [], modules: [] } : {}) },
  contents: [
    { file: `${ROOT}/CLAUDE.md`, type: 'plugin', errors: [], warnings: [{ path: 'root', message: ROOTED, code: null }], notes: [], gatingHooks: [], ...(later ? { wasm: [], modules: [] } : {}) },
    { file: `${ROOT}/hooks/hooks.json`, type: 'hooks', errors: [], warnings: [], notes: ['./register.tsx hooks: tool.call'], gatingHooks: CATCHES, ...(later ? { wasm: [], modules: [{ module: './register.tsx', uses: { events: ['tool.call'], calls: ['ui.toast'] } }] } : {}) },
  ],
  ...(later ? { hosts: { named: [], unread: ['process', 'url'].map(reason => ({ kind: 'modules', name: 'hooks/register.tsx', reason })), declared: { plugin: false, servers: [] } } } : {}),
  advice: [{ file: `${ROOT}/README.md`, message: 'This README has no line that installs "skyggn" from a marketplace.' }],
  directory: { findings: [ICON], undecided: [], incomplete: true, failure: null, notes: ['hooks/hooks.json names a hooks module.'] },
})
const KNOWN = readFileSync(new URL('../../tests/known-warnings.txt', import.meta.url), 'utf8')
const withAdded = (later, add) => {
  const it = structuredClone(report(later))
  add(it)
  return it
}

test('the warnings are read from the report\'s errors, warnings, gating hooks, hosts and directory findings, and nothing else is', () => {
  const earlier = [
    `CLAUDE.md: root: ${ROOTED}`,
    './register.tsx gating hook without .catch: tool.call', './register.tsx gating hook without .catch: prompt.submit',
    './register.tsx gating hook without .catch: classic.Stop', './register.tsx gating hook without .catch: agent.spawn',
    '.claude-plugin/plugin.json icon: No icon (ICON_MISSING)',
  ]
  assert.deepEqual(warningsOf(report(false)), earlier)
  assert.deepEqual(warningsOf(JSON.stringify(report(false))), earlier)
  assert.deepEqual(warningsOf(report(true)), [...earlier.slice(0, 5), 'Hosts not declared: hooks/register.tsx (process)', 'Hosts not declared: hooks/register.tsx (url)', earlier[5]])
  // Notes, a module's uses, the advice, a gating hook with a catch and declared hosts are not warnings.
  const quiet = withAdded(true, it => {
    it.contents[1].gatingHooks = CATCHES.map(hook => ({ ...hook, hasCatch: true }))
    it.hosts.declared.plugin = true
    it.contents[0].warnings = []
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
    it.contents[0].warnings.push({ path: 'commands', message: 'a command file with no description', code: null })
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
  })
  assert.deepEqual(judgeWarnings(warningsOf(more), KNOWN).filter(w => !w.known).map(w => w.warning), [
    '.claude-plugin/plugin.json: errors: name: name is missing (NAME_MISSING)',
    'CLAUDE.md: commands: a command file with no description',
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
  ])
})

test('a report of another shape is refused, never read as one with no warnings: the text validate prints among them', () => {
  const text = 'Validating plugin: /repo/CLAUDE.md\n\n⚠ Found 1 warning:\n\n  > root: CLAUDE.md at the plugin root is not loaded as project context.\n'
  for (const other of [text, '{}', '{"manifest":{}}', '{"contents":[]}', '{"manifest":[],"contents":[]}', 'null', '']) assert.throws(() => warningsOf(other), String(other).slice(0, 30))
  // A list of a file given as something else is refused too.
  assert.throws(() => warningsOf(withAdded(true, it => { it.contents[1].warnings = { a: { message: 'x' } } })))
})

test('CI reads the warnings from the report as data, which no terminal changes', () => {
  const ci = readFileSync(new URL('../ci.sh', import.meta.url), 'utf8')
  assert.match(ci, /^"\$CLAUDE" plugin validate --json \. > \.ci\/validate\.json 2> \.ci\/validate-json\.err$/m)
  assert.match(ci, /^if node scripts\/validate-warnings\.mjs \.ci\/validate\.json > \.ci\/warnings\.txt; then$/m)
  assert.equal(/validate-warnings\.mjs \.ci\/validate\.log/.test(ci), false)
})

test('the known list is kept sorted, one warning to a line', () => {
  const lines = KNOWN.trimEnd().split('\n')
  assert.deepEqual(lines, [...lines].sort())
  assert.equal(new Set(lines).size, lines.length)
  assert.equal(lines.some(line => !line.trim()), false)
})
